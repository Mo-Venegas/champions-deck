// Builds what the connector (/mcp, mcp/server.js) knows into mcp/gen/, from the same sources the apps use:
//   gen/data.json  the data pack (Champions-legal species, moves, items, abilities, learnsets, Mega stones),
//                  the Deck's derived role tags, and Champions Meta's snapshot (in-game ladder, Showdown usage,
//                  top-cut tournament teams) from the newest Meta file
//   gen/calc.js    the damage calc bundle the Deck runs (pack/calc), as an ES module
// Run by deploy.mjs before every upload (dev and prod), so the connector always matches the apps it ships with.
//   node mcp/build-data.mjs

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');            // the suite folder (pokemon/)
const OUT = join(HERE, 'gen');
const toID = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/* ---- the data pack ---- */
const PACK_DIR = join(ROOT, 'pack', 'out');
const packFile = readFileSync(join(PACK_DIR, 'latest.txt'), 'utf8').trim();
const P = JSON.parse(readFileSync(join(PACK_DIR, packFile), 'utf8'));

const species = {};
for (const [id, s] of Object.entries(P.species)) {
  if (!s.legal) continue;
  const x = { name: s.name, num: s.num, types: s.types, bs: [s.baseStats.hp, s.baseStats.atk, s.baseStats.def, s.baseStats.spa, s.baseStats.spd, s.baseStats.spe],
    ab: Object.values(s.abilities || {}), w: s.weightkg };
  if (s.baseSpecies) x.base = toID(s.baseSpecies);
  if (s.forme) x.forme = s.forme;
  if (s.requiredItem) x.item = s.requiredItem;
  if (s.otherFormes) x.forms = s.otherFormes.map(toID).filter(f => P.species[f] && P.species[f].legal);
  if (s.prevo) x.prevo = s.prevo;
  if (s.evos) x.evos = s.evos;
  species[id] = x;
}
/* Megas and other forms share their base's movepool unless the pack lists their own */
const learnsets = {};
for (const id of Object.keys(species)) {
  const own = P.learnsets[id] || (species[id].base && P.learnsets[species[id].base]);
  if (own) learnsets[id] = own;
}
const slimMove = m => {
  const x = { name: m.name, type: m.type, cat: m.category, bp: m.basePower || 0, acc: m.accuracy === true ? null : m.accuracy, pp: m.pp, pri: m.priority || 0, target: m.target, desc: m.shortDesc || '' };
  if (m.multihit) x.hits = m.multihit;
  if (m.flags && m.flags.contact) x.contact = 1;
  if (m.flags && m.flags.sound) x.sound = 1;
  return x;
};
const moves = {}, items = {}, abilities = {};
for (const [id, m] of Object.entries(P.moves)) if (m.legal) moves[id] = slimMove(m);
for (const [id, m] of Object.entries(P.items)) if (m.legal) items[id] = { name: m.name, desc: m.shortDesc || '' , ...(m.megaStone ? { mega: m.megaStone } : {}) };
for (const [id, m] of Object.entries(P.abilities)) if (m.legal) abilities[id] = { name: m.name, desc: m.shortDesc || '' };

/* ---- the Deck's derived tags (roles), same table the Box and Info pages show ---- */
const shell = readFileSync(join(ROOT, 'champions-deck', 'source', 'desktop', 'shell.html'), 'utf8');
const roleLabel = Function('return ' + shell.match(/const ROLE_LABEL=(\{[^}]*\})/)[1])();
const FLAGS = JSON.parse(readFileSync(join(ROOT, 'champions-deck', 'source', 'desktop', 'data', '__FLAGS__.json'), 'utf8'));
const roles = {};
for (const [id, f] of Object.entries(FLAGS)) if (species[id] && f.r) roles[id] = f.r.map(r => roleLabel[r] || r);

/* ---- Champions Meta's snapshot ---- */
const META_DIR = join(ROOT, 'meta-analyzer');
const metaFile = readdirSync(META_DIR).filter(f => /^champions_meta_v\d+_\d+_\d+\.html$/.test(f))
  .sort((a, b) => { const v = f => f.match(/\d+/g).map(Number); const x = v(a), y = v(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; }).pop();
const html = readFileSync(join(META_DIR, metaFile), 'utf8');
const start = html.indexOf('window.__META__=') + 16;
let depth = 0, j = start, inS = false, esc = false;
for (; j < html.length; j++) {
  const c = html[j];
  if (inS) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inS = false; continue; }
  if (c === '"') inS = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { j++; break; } }
}
const M = JSON.parse(html.slice(start, j));
const T = M.tab;
/* Top-cut teams only (the rest is thousands of early drops): event, player, record, mons */
const evIndex = new Map(), events = [], teams = [];
for (const r of M.teams) {
  const e = M.events[r[0]];
  const k = r[0];
  if (!(r[8] & 1)) continue;
  if (!evIndex.has(k)) { evIndex.set(k, events.length); events.push({ name: e.name, date: (e.date || '').slice(0, 10), players: e.players, kind: e.kind, url: e.url }); }
  teams.push({ e: evIndex.get(k), p: T[r[3]] || '', w: r[5], l: r[6],
    mons: r[9].map(m => ({ s: T[m[0]], ...(m[1] >= 0 ? { m: T[m[1]] } : {}), i: T[m[2]] || '', a: T[m[3]] || '', n: T[m[4]] || '', mv: m[5].map(x => T[x]) })) });
}
const meta = { reg: M.reg, at: M.generatedAt, ladder: { at: M.ladder.cbd.generatedAt, Doubles: M.ladder.cbd.Doubles, Singles: M.ladder.cbd.Singles },
  showdown: M.ladder.smogon, events, teams, file: metaFile };

mkdirSync(OUT, { recursive: true });
const data = { built: new Date().toISOString(), pack: packFile, source: P.source, formats: P.formats, species, learnsets, moves, items, abilities, megaStones: P.megaStones, roles, meta };
writeFileSync(join(OUT, 'data.json'), JSON.stringify(data));

/* ---- gen/builds.json: common builds per Pokémon for the Deck's damage tab (served at /data/builds.json) ----
   2026-12-17, the owner: "maybe we can use the data from meta analyzer to have like general builds and presets to fill in".
   Three kinds, each labelled with where it comes from:
     tour    top-cut tournament teams (Doubles only): one build per common item, with that group's own nature,
             ability and four most common moves. Team lists don't publish SP, so the spread is borrowed: Showdown's
             most common spread with the same nature, else the ladder's spread that fits the nature and attack side.
     ladder  the in-game ladder's most common item, nature, ability, spread and four moves (each the top pick on
             its own, so the whole is a typical build rather than one real one)
     sd      Showdown's usage stats (spread and nature are a real pair there)
   Keyed by the base species; a build holding a Mega Stone targets the Mega (its id is in "id"). */
const NAT = { Lonely: [1, 2], Brave: [1, 5], Adamant: [1, 3], Naughty: [1, 4], Bold: [2, 1], Relaxed: [2, 5], Impish: [2, 3], Lax: [2, 4],
  Timid: [5, 1], Hasty: [5, 2], Jolly: [5, 3], Naive: [5, 4], Modest: [3, 1], Mild: [3, 2], Quiet: [3, 5], Rash: [3, 4],
  Calm: [4, 1], Gentle: [4, 2], Sassy: [4, 5], Careful: [4, 3] };
const natName = n => { const k = Object.keys(NAT).concat(['Hardy', 'Docile', 'Serious', 'Bashful', 'Quirky']).find(x => x.toLowerCase() === String(n || '').toLowerCase()); return k || ''; };
const stoneToMega = {};
for (const [mid, st] of Object.entries(P.megaStones || {})) if (species[mid]) stoneToMega[toID(st.item)] = mid;
const moveName = x => (P.moves[toID(x)] || {}).name || x;
const itemName = x => (P.items[toID(x)] || {}).name || x;
const physical = mvs => { let p = 0, s = 0; for (const m of mvs) { const c = (P.moves[toID(m)] || {}).category; if (c === 'Physical') p++; else if (c === 'Special') s++; } return p >= s; };
const mode = arr => { const c = new Map(); for (const x of arr) if (x) c.set(x, (c.get(x) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
const topMoves = lists => { const c = new Map(); for (const l of lists) for (const m of l) c.set(m, (c.get(m) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => moveName(x[0])); };
function spreadFor(base, nature, isPhys, fmt) {
  const sd = ((M.ladder.smogon || {})[fmt === 'Singles' ? 'bss' : 'vgc-bo1'] || {}).mons || {};
  const sdS = (sd[base] && sd[base].spreads) || [];
  const exact = sdS.find(([k]) => k.split(':')[0].toLowerCase() === nature.toLowerCase());
  if (exact) return { sp: exact[0].split(':')[1].split('/').map(Number), from: 'Showdown' };
  const lad = ((M.ladder.cbd[fmt] || {})[base] || {}).spreads || [];
  if (lad.length) {
    const plus = (NAT[nature] || [])[0], atk = isPhys ? 1 : 3;
    const bulky = plus === 2 || plus === 4;   /* a defensive nature wants HP and that defence, not the attack stat */
    const score = sp => (plus != null && sp[plus] >= 20 ? 2 : 0) + (bulky ? (sp[0] >= 28 ? 1 : 0) - (sp[1] >= 28 || sp[3] >= 28 ? 1 : 0) : (sp[atk] >= 28 ? 1 : 0));
    const best = lad.map((x, i) => ({ sp: x[0], sc: score(x[0]) * 1000 - i })).sort((a, b) => b.sc - a.sc)[0];
    return { sp: best.sp, from: 'ladder' };
  }
  if (sdS.length) return { sp: sdS[0][0].split(':')[1].split('/').map(Number), from: 'Showdown' };
  return { sp: [0, 0, 0, 0, 0, 0], from: '' };
}
const builds = { Doubles: {}, Singles: {} };
const push = (fmt, base, b) => { if (!species[b.id]) return; (builds[fmt][base] = builds[fmt][base] || []).push(b); };
/* tournaments */
const byBase = new Map();
for (const t of teams) for (const m of t.mons) { if (!species[m.s]) continue; if (!byBase.has(m.s)) byBase.set(m.s, []); byBase.get(m.s).push(m); }
for (const [base, list] of byBase) {
  const groups = new Map();
  for (const m of list) { const k = m.i || '(no item)'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
  const top = [...groups].sort((a, b) => b[1].length - a[1].length).filter(([, g]) => g.length >= 3 && g.length / list.length >= 0.08).slice(0, 3);
  for (const [item, g] of top) {
    const nature = natName(mode(g.map(m => m.n))) || 'Serious', moves = topMoves(g.map(m => m.mv));
    const target = mode(g.map(m => m.m)) || stoneToMega[toID(item)] || base;
    const sp = spreadFor(base, nature, physical(moves), 'Doubles');
    push('Doubles', base, { id: target, src: 'tour', label: `${item === '(no item)' ? 'No item' : itemName(item)}`, share: Math.round(g.length / list.length * 100), n: g.length, of: list.length,
      sp: sp.sp, spFrom: sp.from, nature, item: item === '(no item)' ? '' : itemName(item), ability: mode(g.map(m => m.a)), moves });
  }
}
/* ladder and Showdown */
for (const fmt of ['Doubles', 'Singles']) {
  for (const [base, l] of Object.entries(M.ladder.cbd[fmt] || {})) {
    if (!species[base]) continue;
    const item = (l.items || [])[0]?.[0] || '', nature = natName((l.natures || [])[0]?.[0]) || 'Serious', moves = (l.moves || []).slice(0, 4).map(x => moveName(x[0]));
    const sp = spreadFor(base, nature, physical(moves), fmt);
    push(fmt, base, { id: stoneToMega[toID(item)] || base, src: 'ladder', label: 'Most common picks', rank: l.rank, sp: sp.sp, spFrom: sp.from, nature, item: itemName(item), ability: (l.abilities || [])[0]?.[0] || '', moves });
  }
  const sd = ((M.ladder.smogon || {})[fmt === 'Singles' ? 'bss' : 'vgc-bo1'] || {}).mons || {};
  for (const [id, x] of Object.entries(sd)) {
    const base = species[id] && species[id].base && (species[id].forme || '').startsWith('Mega') ? species[id].base : id;
    if (!species[base]) continue;
    const top = (x.spreads || [])[0]; if (!top || !(x.usage >= 1)) continue;
    const [nat, spr] = top[0].split(':'), item = itemName((x.items || [])[0]?.[0] || '');
    push(fmt, base, { id: species[id] ? id : base, src: 'sd', label: 'Showdown usage', share: Math.round(x.usage), sp: spr.split('/').map(Number), spFrom: 'Showdown', nature: natName(nat) || 'Serious',
      item, ability: (x.abilities || [])[0]?.[0] || '', moves: (x.moves || []).slice(0, 4).map(m => moveName(m[0])) });
  }
}
const topIds = fmt => Object.entries(M.ladder.cbd[fmt] || {}).filter(([k, l]) => l.rank && species[k]).sort((a, b) => a[1].rank - b[1].rank).map(([k]) => k);
writeFileSync(join(OUT, 'builds.json'), JSON.stringify({ v: 1, reg: M.reg, at: M.generatedAt, ladderAt: M.ladder.cbd.generatedAt, top: { Doubles: topIds('Doubles'), Singles: topIds('Singles') }, b: builds }));

/* ---- the calc bundle (an IIFE that sets var SmogonCalc) as a module ---- */
const calcName = readFileSync(join(ROOT, 'champions-deck', 'source', 'desktop', 'calc.txt'), 'utf8').trim();
writeFileSync(join(OUT, 'calc.js'), readFileSync(join(ROOT, 'pack', 'calc', calcName), 'utf8') + '\nexport default SmogonCalc;\n');

console.log(`mcp data: ${Object.keys(species).length} species, ${Object.keys(moves).length} moves, ${Object.keys(items).length} items, ${teams.length} top-cut teams from ${events.length} events (${metaFile}), ${(JSON.stringify(data).length / 1e6).toFixed(2)} MB; calc ${calcName}`);
