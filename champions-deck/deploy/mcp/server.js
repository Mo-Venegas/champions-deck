/* Champions Deck connector: a read-only MCP server at /mcp (Streamable HTTP, JSON responses, stateless).
   Added 2026-12-16 at the owner's request: "being able to use our stuff from a connector would be cool", so
   Claude answers Pokémon Champions questions from the same data and math the apps use instead of memory.

   What it knows comes from gen/ (mcp/build-data.mjs, run by deploy.mjs): the data pack (Showdown's
   Champions mod), the Deck's role tags, the damage calc bundle the Deck runs, and Champions Meta's
   snapshot (in-game ladder, Showdown usage, top-cut tournament teams). The ladder detail for one
   Pokémon is read live from championsbattledata.com when it answers, with the snapshot as the fallback.

   Nothing here reads or writes anyone's saves. Numbers are Champions numbers: Level 50, 31 IVs,
   Stat Points (SP) 0 to 32 per stat and 66 in total, and an alignment (nature) of +10% / -10%. */

import DATA from './gen/data.json';
import SmogonCalc from './gen/calc.js';

const VERSION = '1.0.0';
const SITE = 'https://champions-deck.com';
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const SHORT = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
const toID = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const pct = v => (v == null ? '?' : (Math.round(v * 10) / 10) + '%');

/* ---------- names ---------- */
const NATURES = { Hardy: [], Docile: [], Serious: [], Bashful: [], Quirky: [],
  Lonely: ['atk', 'def'], Brave: ['atk', 'spe'], Adamant: ['atk', 'spa'], Naughty: ['atk', 'spd'],
  Bold: ['def', 'atk'], Relaxed: ['def', 'spe'], Impish: ['def', 'spa'], Lax: ['def', 'spd'],
  Timid: ['spe', 'atk'], Hasty: ['spe', 'def'], Jolly: ['spe', 'spa'], Naive: ['spe', 'spd'],
  Modest: ['spa', 'atk'], Mild: ['spa', 'def'], Quiet: ['spa', 'spe'], Rash: ['spa', 'spd'],
  Calm: ['spd', 'atk'], Gentle: ['spd', 'def'], Sassy: ['spd', 'spe'], Careful: ['spd', 'spa'] };
const REGION_WORD = { alolan: 'alola', galarian: 'galar', hisuian: 'hisui', paldean: 'paldea', female: 'f', male: 'm' };
const ALIAS = { floette: 'floetteeternal', aegislash: 'aegislash', meowsticmega: 'meowsticmmega' };
const tokKey = s => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(w => REGION_WORD[w] || w).sort().join(' ');
const SP_INDEX = new Map();
for (const [id, s] of Object.entries(DATA.species)) { SP_INDEX.set(id, id); SP_INDEX.set('k:' + tokKey(s.name), id); }
function editDist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? d[i - 2][j - 2] + 1 : 99);
  return d[a.length][b.length];
}
function suggest(map, q) {
  const id = toID(q); if (!id) return [];
  const names = Object.entries(map).map(([k, v]) => [k, v.name]);
  const sub = names.filter(([k]) => k.includes(id) || id.includes(k));
  const near = names.map(([k, n]) => [k, n, editDist(id, k)]).filter(x => x[2] <= Math.max(2, Math.floor(id.length / 4))).sort((a, b) => a[2] - b[2]);
  return [...new Set([...near.map(x => x[1]), ...sub.map(x => x[1])])].slice(0, 6);
}
function findSpecies(q) {
  const id = toID(q);
  return SP_INDEX.get(ALIAS[id] || id) || SP_INDEX.get('k:' + tokKey(q)) || null;
}
function needSpecies(q) {
  const id = findSpecies(q);
  if (!id) { const s = suggest(DATA.species, q); throw new Error(`No Champions-legal Pokémon called "${q}".` + (s.length ? ` Did you mean: ${s.join(', ')}?` : '')); }
  return id;
}
function needIn(map, kind, q) {
  const id = toID(q);
  if (map[id]) return id;
  const s = suggest(map, q);
  throw new Error(`No Champions-legal ${kind} called "${q}".` + (s.length ? ` Did you mean: ${s.join(', ')}?` : ''));
}

/* ---------- stats (the Deck's calcStat: L50, 31 IV, 1 SP = +1) ---------- */
const lv50 = (base, i, sp = 0, mult = 1) => Math.floor(((i === 0 ? base + 75 : base + 20) + sp) * (i === 0 ? 1 : mult));
const mults = nat => { const n = NATURES[nat] || []; return STATS.map(k => (k === n[0] ? 1.1 : k === n[1] ? 0.9 : 1)); };
function natureFrom(x) {
  if (!x) return null;
  const key = Object.keys(NATURES).find(n => n.toLowerCase() === String(x).toLowerCase().replace(/\s*nature$/, ''));
  if (key) return key;
  throw new Error(`Unknown nature (alignment) "${x}". Use a nature name such as Jolly, Adamant, Modest or Timid.`);
}
function parseSP(x) {
  if (x == null || x === '') return null;
  let a = [0, 0, 0, 0, 0, 0];
  if (Array.isArray(x)) a = x.map(v => +v || 0);
  else if (typeof x === 'object') a = STATS.map(k => +x[k] || 0);
  else {
    const s = String(x).trim();
    if (/^\d+(\s*\/\s*\d+){5}$/.test(s)) a = s.split('/').map(v => +v.trim());
    else for (const part of s.replace(/^(EVs|SPs?):/i, '').split('/')) {
      const m = part.trim().match(/^(\d+)\s+(\w+)/); if (!m) continue;
      const k = STATS.find(k => SHORT[k].toLowerCase() === m[2].toLowerCase() || k === m[2].toLowerCase());
      if (k) a[STATS.indexOf(k)] = +m[1];
    }
  }
  if (a.length !== 6 || a.some(v => v < 0 || v > 32)) throw new Error('SP must be six numbers from 0 to 32 (HP/Atk/Def/SpA/SpD/Spe), e.g. "2/32/0/0/0/32".');
  if (a.reduce((p, v) => p + v, 0) > 66) throw new Error('SP total is over 66, the Champions limit.');
  return a;
}
const spText = sp => sp.join('/');

/* ---------- meta helpers ---------- */
const META = DATA.meta;
const FMT = f => (String(f || 'doubles').toLowerCase().startsWith('s') ? 'Singles' : 'Doubles');
/* The in-game ladder counts a Mega under its base species, so a Mega reads its base's entry. */
const isMega = id => ((DATA.species[id] || {}).forme || '').startsWith('Mega');
const ladderId = id => (isMega(id) ? DATA.species[id].base : id);
function ladderOf(id, fmt) { const L = META.ladder[fmt] || {}; return L[ladderId(id)] || null; }
function ladderRank(id, fmt = 'Doubles') { const l = ladderOf(id, fmt); return l && l.rank; }
const SHOWDOWN_KEY = { Doubles: 'vgc-bo1', Singles: 'bss' };
function showdownOf(id, fmt) { const s = META.showdown && META.showdown[SHOWDOWN_KEY[fmt]]; return s && s.mons && s.mons[id] ? { ...s.mons[id], label: s.label, month: s.month } : null; }
const nameOfAny = id => (DATA.moves[id] || DATA.items[id] || DATA.species[id] || DATA.abilities[id] || {}).name || (Object.keys(NATURES).find(n => toID(n) === id)) || id;

/* The in-game ladder for one Pokémon, live (cached an hour at the edge), else the snapshot. */
const CBD_CATS = { move: 'moves', held_item: 'items', ability: 'abilities', stat_alignment: 'natures', teammate: 'mates', stat_points: 'spreads' };   /* Meta's MX_CBD_CATS */
async function ladderLive(id, fmt) {
  const snap = ladderOf(id, fmt);
  try {
    const r = await fetch(`https://championsbattledata.com/api/battle/${fmt}/${ladderId(id)}?days=1`, { cf: { cacheTtl: 3600, cacheEverything: true }, headers: { 'user-agent': 'ChampionsDeck-connector/1 (+https://champions-deck.com/about)' } });
    if (!r.ok) throw 0;
    const j = await r.json();
    const day = (j.daily || []).find(d => d.rows && d.rows.length);
    if (!day) throw 0;
    const out = { rank: day.rows[0].column_position || null, date: day.date, moves: [], items: [], abilities: [], natures: [], mates: [], spreads: [], live: true };
    for (const row of day.rows) {
      const k = CBD_CATS[String(row.category).toLowerCase()]; if (!k) continue;
      const p = row.percentage_value != null ? row.percentage_value : parseFloat(row.percentage) || null;
      if (k === 'spreads') out.spreads.push([[row.hp_points, row.attack_points, row.defense_points, row.sp_atk_points, row.sp_def_points, row.speed_points].map(x => +x || 0), p]);
      else if (k === 'mates') out.mates.push(row.name);
      else out[k].push([row.name, p]);
    }
    if (!out.spreads.length && snap) out.spreads = snap.spreads || [];
    return out;
  } catch (e) { return snap ? { ...snap, live: false } : null; }
}
const dateDMY = d => { const [dd, mm, yy] = String(d || '').split('_'); return yy ? `${yy}-${mm}-${dd}` : d; };

/* The Mega form a held stone gives this Pokémon, or null (stones are keyed by the exact form, e.g. Floette-Eternal) */
function megaFromStone(item, id) {
  const it = item && DATA.items[toID(item)];
  if (!it || !it.mega) return null;
  const S = DATA.species[id] || {};
  for (const [from, to] of Object.entries(it.mega)) if ([id, S.base].includes(toID(from)) && DATA.species[toID(to)]) return toID(to);
  return null;
}
/* ---------- the calc ---------- */
let _gen = null;
const gen = () => _gen || (_gen = SmogonCalc.Generations.get(0));
const ENGINE_ALIAS = { aegislash: 'aegislashshield', taurospaldea: 'taurospaldeacombat', floette: 'floetteeternal', meowsticmega: 'meowsticmmega' };
function engineName(id) {
  const g = gen(), s = DATA.species[id];
  const k = [id, ENGINE_ALIAS[id], s.base].find(x => x && g.species.get(x));
  return k ? g.species.get(k).name : 'Clefable';
}
/* A side's build: what was given, else the most common one on the in-game ladder, else 0 SP neutral */
function buildSide(x, fmt, label) {
  if (!x || !x.pokemon) throw new Error(`${label}.pokemon is required.`);
  let id = needSpecies(x.pokemon);
  const S = DATA.species[id];
  const lad = ladderOf(id, fmt);
  const assumed = [];
  let sp = parseSP(x.sp);
  if (!sp) { sp = lad && lad.spreads && lad.spreads[0] ? lad.spreads[0][0].slice() : [0, 0, 0, 0, 0, 0]; assumed.push(`SP ${spText(sp)}`); }
  let nature = natureFrom(x.nature);
  if (!nature) { nature = (lad && lad.natures && lad.natures[0] && Object.keys(NATURES).find(n => toID(n) === toID(lad.natures[0][0]))) || 'Serious'; assumed.push(nature); }
  let item = x.item === '' || x.item === 'none' ? '' : x.item;
  if (item == null) { item = lad && lad.items && lad.items[0] ? lad.items[0][0] : ''; if (item) assumed.push(item); }
  if (item) item = DATA.items[toID(item)] ? DATA.items[toID(item)].name : item;
  /* holding its own Mega Stone means the Mega form is what fights */
  const mf = isMega(id) ? null : megaFromStone(item, id);
  if (mf) id = mf;
  const SS = DATA.species[id];
  let ability = x.ability;
  if (!ability) { ability = SS.forme === 'Mega' || SS.forme?.startsWith('Mega') ? SS.ab[0] : (lad && lad.abilities && lad.abilities[0] ? lad.abilities[0][0] : SS.ab[0]); assumed.push(ability); }
  const boosts = {};
  for (const k of STATS.slice(1)) if (x.boosts && x.boosts[k]) boosts[k] = Math.max(-6, Math.min(6, +x.boosts[k] || 0));
  return { id, S: SS, sp, nature, item, ability, boosts, status: x.status || '', assumed, curHP: x.hp_percent, mega: !!mf };
}
function engineMon(b) {
  const g = gen(), C = SmogonCalc;
  const evs = {}; STATS.forEach((k, i) => (evs[k] = b.sp[i]));
  const ov = { baseStats: Object.fromEntries(STATS.map((k, i) => [k, b.S.bs[i]])), types: b.S.types.slice() };
  if (b.S.w) ov.weightkg = b.S.w;
  const opt = { ability: b.ability, item: b.item || undefined, nature: b.nature, evs, boosts: b.boosts, overrides: ov };
  if (b.status) opt.status = b.status;
  const mon = new C.Pokemon(g, engineName(b.id), opt);
  if (b.curHP != null && b.curHP < 100) { const m2 = new C.Pokemon(g, engineName(b.id), { ...opt, curHP: Math.max(1, Math.round(mon.maxHP() * b.curHP / 100)) }); return m2; }
  return mon;
}
function calcOne(A, D, moveName, field, fmt) {
  const g = gen(), C = SmogonCalc;
  const mid = needIn(DATA.moves, 'move', moveName);
  const mv = DATA.moves[mid];
  if (mv.cat === 'Status') return `${mv.name}: a status move, no damage.`;
  if (!g.moves.get(mid)) return `${mv.name}: not in the calc's Champions data.`;
  const P = engineMon(A), Q = engineMon(D);
  const f = field || {};
  const F = new C.Field({ gameType: fmt === 'Singles' ? 'Singles' : 'Doubles',
    weather: f.weather && f.weather !== 'none' ? f.weather[0].toUpperCase() + f.weather.slice(1).toLowerCase() : undefined,
    terrain: f.terrain && f.terrain !== 'none' ? f.terrain[0].toUpperCase() + f.terrain.slice(1).toLowerCase() : undefined,
    attackerSide: { isHelpingHand: !!f.helping_hand },
    defenderSide: { isReflect: !!f.reflect, isLightScreen: !!f.light_screen, isAuroraVeil: !!f.aurora_veil, isFriendGuard: !!f.friend_guard } });
  const mOpt = { ability: P.ability, item: P.item, species: P.name, isCrit: !!f.crit };
  if (f.single_target) mOpt.overrides = { target: 'normal' };
  const M = new C.Move(g, mv.name, mOpt);
  const r = C.calculate(g, P, Q, M, F);
  const dmg = r.damage;
  const flat = Array.isArray(dmg) ? (Array.isArray(dmg[0]) ? dmg.map(h => h) : dmg) : [dmg];
  let lo, hi;
  if (Array.isArray(dmg) && Array.isArray(dmg[0])) { lo = dmg.reduce((s, h) => s + h[0], 0); hi = dmg.reduce((s, h) => s + h[h.length - 1], 0); }
  else { lo = Math.min(...flat); hi = Math.max(...flat); }
  const max = Q.maxHP();
  let ko = '';
  try { ko = r.kochance().text || ''; } catch (e) { /* no KO text for 0 damage */ }
  let desc = '';
  try { desc = r.desc(); } catch (e) { desc = `${mv.name}: ${lo}-${hi}`; }
  return `- ${desc}${ko && !desc.includes(ko) ? ' -- ' + ko : ''}${desc.includes(' HP') ? '' : ` (${lo}-${hi} of ${max} HP)`}`;
}
function typeMult(atkType, defTypes) {
  const T = gen().types.get(toID(atkType)); if (!T) return 1;
  return defTypes.reduce((p, t) => p * (T.effectiveness[t] != null ? T.effectiveness[t] : 1), 1);
}
const TYPES = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'];

/* ---------- tools ---------- */
const lines = a => a.filter(x => x != null && x !== false).join('\n');
function statBlock(S) {
  const bst = S.bs.reduce((a, b) => a + b, 0);
  return lines([
    `Base stats: ${STATS.map((k, i) => `${SHORT[k]} ${S.bs[i]}`).join(' / ')} (BST ${bst})`,
    `Level 50, 0 SP: ${STATS.map((k, i) => `${SHORT[k]} ${lv50(S.bs[i], i)}`).join(' / ')}`,
    `Level 50, 32 SP: ${STATS.map((k, i) => `${SHORT[k]} ${lv50(S.bs[i], i, 32)}`).join(' / ')}  (+10% alignment: ${STATS.slice(1).map((k, j) => `${SHORT[k]} ${lv50(S.bs[j + 1], j + 1, 32, 1.1)}`).join(' / ')})`,
  ]);
}
function pokemonInfo({ name, format }) {
  const id = needSpecies(name), S = DATA.species[id], fmt = FMT(format);
  const forms = [...new Set([...(S.forms || []), ...(S.base ? [S.base, ...((DATA.species[S.base] || {}).forms || [])] : [])])].filter(f => f !== id && DATA.species[f]);
  const lad = ladderOf(id, fmt), sd = showdownOf(id, fmt);
  return lines([
    `${S.name}  (#${S.num})  ${S.types.join('/')}`,
    S.item ? `Mega Evolves from ${DATA.species[S.base] ? DATA.species[S.base].name : S.base} holding ${S.item}.` : null,
    statBlock(S),
    `Abilities: ${S.ab.map(a => { const A = DATA.abilities[toID(a)]; return A ? `${a} (${A.desc})` : a; }).join('; ')}`,
    S.w ? `Weight: ${S.w} kg` : null,
    DATA.roles[id] ? `Roles (the Deck's tags, derived from its movepool and stats): ${DATA.roles[id].join(', ')}` : null,
    forms.length ? `Other forms: ${forms.map(f => DATA.species[f].name).join(', ')}` : null,
    S.evos ? `Evolves into: ${S.evos.join(', ')}` : null,
    `Movepool: ${(DATA.learnsets[id] || []).length} Champions moves (use the learnset tool).`,
    lad ? `In-game ${fmt} ladder (snapshot ${META.ladder.at.slice(0, 10)}${isMega(id) ? `, counted with ${DATA.species[ladderId(id)].name}: the ladder doesn't split Megas` : ''}): rank #${lad.rank}. Top items: ${(lad.items || []).slice(0, 3).map(x => `${x[0]} ${pct(x[1])}`).join(', ')}. Top moves: ${(lad.moves || []).slice(0, 5).map(x => `${x[0]} ${pct(x[1])}`).join(', ')}.` : `Not ranked on the in-game ${fmt} ladder snapshot.`,
    sd ? `Showdown ${sd.label} (${sd.month}): ${pct(sd.usage)} usage.` : null,
    `Open in Champions Deck: ${SITE}/`,
  ]);
}
function learnset({ pokemon, type, category, search }) {
  const id = needSpecies(pokemon), S = DATA.species[id];
  let list = (DATA.learnsets[id] || []).map(m => DATA.moves[m]).filter(Boolean);
  if (type) list = list.filter(m => m.type.toLowerCase() === String(type).toLowerCase());
  if (category) list = list.filter(m => m.cat.toLowerCase() === String(category).toLowerCase());
  if (search) { const q = String(search).toLowerCase(); list = list.filter(m => (m.name + ' ' + m.desc).toLowerCase().includes(q)); }
  list.sort((a, b) => a.type.localeCompare(b.type) || b.bp - a.bp || a.name.localeCompare(b.name));
  return lines([`${S.name}: ${list.length} Champions moves${type || category || search ? ' matching' : ''}.`,
    ...list.map(m => `- ${m.name} | ${m.type} ${m.cat} | ${m.bp || '-'} BP | ${m.acc == null ? '--' : m.acc + '%'} | ${m.pp} PP${m.pri ? ` | priority ${m.pri > 0 ? '+' : ''}${m.pri}` : ''}${m.target === 'allAdjacentFoes' || m.target === 'allAdjacent' ? ' | spread' : ''} | ${m.desc}`)]);
}
function lookup({ kind, name }) {
  const k = String(kind || '').toLowerCase();
  if (k.startsWith('move')) {
    const id = needIn(DATA.moves, 'move', name), m = DATA.moves[id];
    const who = Object.keys(DATA.learnsets).filter(s => DATA.learnsets[s].includes(id) && !DATA.species[s].item).map(s => DATA.species[s].name);
    return lines([`${m.name}: ${m.type} ${m.cat}, ${m.bp || '-'} BP, ${m.acc == null ? 'never misses' : m.acc + '% accuracy'}, ${m.pp} PP${m.pri ? `, priority ${m.pri}` : ''}, target: ${m.target}${m.contact ? ', contact' : ''}${m.sound ? ', sound' : ''}.`,
      m.desc, `Learned by ${who.length} Champions Pokémon (Megas share their base form's moves): ${who.join(', ')}`]);
  }
  if (k.startsWith('abil')) {
    const id = needIn(DATA.abilities, 'ability', name), a = DATA.abilities[id];
    const who = Object.values(DATA.species).filter(s => s.ab.some(x => toID(x) === id)).map(s => s.name);
    return lines([`${a.name}: ${a.desc}`, `Champions Pokémon with it: ${who.join(', ') || 'none'}`]);
  }
  if (k.startsWith('item')) {
    const id = needIn(DATA.items, 'item', name), it = DATA.items[id];
    let users = '';
    for (const fmt of ['Doubles']) {
      const u = Object.entries(META.ladder[fmt] || {}).map(([s, l]) => [s, ((l.items || []).find(x => toID(x[0]) === id) || [])[1]]).filter(x => x[1] > 5).sort((a, b) => b[1] - a[1]).slice(0, 12);
      if (u.length) users = `Most often on (in-game Doubles ladder, share of that Pokémon's sets): ${u.map(([s, p]) => `${nameOfAny(s)} ${pct(p)}`).join(', ')}`;
    }
    return lines([`${it.name}: ${it.desc}`, it.mega ? `Mega Stone: ${Object.entries(it.mega).map(([a, b]) => `${a} -> ${b}`).join(', ')}` : null, users || null]);
  }
  throw new Error('kind must be "move", "ability" or "item".');
}
function findPokemon(a) {
  let list = Object.entries(DATA.species).map(([id, s]) => ({ id, s }));
  const types = (a.types || []).map(t => String(t).toLowerCase());
  if (types.length) list = list.filter(({ s }) => a.types_mode === 'any' ? types.some(t => s.types.some(x => x.toLowerCase() === t)) : types.every(t => s.types.some(x => x.toLowerCase() === t)));
  if (a.not_types && a.not_types.length) { const nt = a.not_types.map(t => String(t).toLowerCase()); list = list.filter(({ s }) => !s.types.some(x => nt.includes(x.toLowerCase()))); }
  if (a.learns && a.learns.length) { const ms = a.learns.map(m => needIn(DATA.moves, 'move', m)); list = list.filter(({ id }) => ms.every(m => (DATA.learnsets[id] || []).includes(m))); }
  if (a.ability) { const ab = needIn(DATA.abilities, 'ability', a.ability); list = list.filter(({ s }) => s.ab.some(x => toID(x) === ab)); }
  if (a.role) { const r = String(a.role).toLowerCase(); list = list.filter(({ id }) => (DATA.roles[id] || []).some(x => x.toLowerCase().includes(r))); }
  const megas = a.megas || 'all';
  if (megas === 'base') list = list.filter(({ s }) => !(s.forme || '').startsWith('Mega'));
  if (megas === 'mega') list = list.filter(({ s }) => (s.forme || '').startsWith('Mega'));
  for (const [k, v] of Object.entries(a.min_base || {})) { const i = STATS.indexOf(k); if (i >= 0) list = list.filter(({ s }) => s.bs[i] >= v); }
  for (const [k, v] of Object.entries(a.max_base || {})) { const i = STATS.indexOf(k); if (i >= 0) list = list.filter(({ s }) => s.bs[i] <= v); }
  const fmt = FMT(a.format);
  const sort = a.sort_by || 'bst';
  const key = ({ id, s }) => sort === 'usage' ? -(ladderRank(id, fmt) || 9999) : sort === 'bst' ? s.bs.reduce((p, v) => p + v, 0) : sort === 'name' ? 0 : s.bs[STATS.indexOf(sort)] ?? 0;
  list.sort((x, y) => sort === 'name' ? x.s.name.localeCompare(y.s.name) : key(y) - key(x) || x.s.name.localeCompare(y.s.name));
  if (a.ascending) list.reverse();
  const limit = Math.min(100, a.limit || 30);
  return lines([`${list.length} Champions Pokémon match${list.length > limit ? ` (showing ${limit})` : ''}. Columns: types | base stats HP/Atk/Def/SpA/SpD/Spe (BST) | Lv50 Speed at 0 SP / 32 SP / 32 SP +10% | ${fmt} ladder rank.`,
    ...list.slice(0, limit).map(({ id, s }) => `- ${s.name} | ${s.types.join('/')} | ${s.bs.join('/')} (${s.bs.reduce((p, v) => p + v, 0)}) | Spe ${lv50(s.bs[5], 5)}/${lv50(s.bs[5], 5, 32)}/${lv50(s.bs[5], 5, 32, 1.1)} | ${ladderRank(id, fmt) ? '#' + ladderRank(id, fmt) : '-'}`)]);
}
function speedTiers(a) {
  const mod = (a.scarf ? 1.5 : 1) * (a.tailwind ? 2 : 1) * (a.paralyzed ? 0.5 : 1);
  const stage = Math.max(-6, Math.min(6, +a.stage || 0)), sm = stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
  let target, label;
  if (a.pokemon) {
    const id = needSpecies(a.pokemon), S = DATA.species[id];
    const sp = a.sp == null ? 32 : +a.sp, nat = a.nature ? natureFrom(a.nature) : null;
    const m = nat ? mults(nat)[5] : (a.alignment === 'plus' ? 1.1 : a.alignment === 'minus' ? 0.9 : 1);
    target = Math.floor(Math.floor(lv50(S.bs[5], 5, sp, m) * sm) * mod);
    label = `${S.name} at ${sp} SP${m !== 1 ? (m > 1 ? ' +Spe' : ' -Spe') : ''}${stage ? ` ${stage > 0 ? '+' : ''}${stage}` : ''}${a.scarf ? ' Scarf' : ''}${a.tailwind ? ' Tailwind' : ''}${a.paralyzed ? ' paralyzed' : ''}`;
  } else if (a.speed) { target = +a.speed; label = `Speed ${target}`; }
  else throw new Error('Give pokemon (with optional sp, nature, scarf, tailwind, stage) or a speed number.');
  const vs = a.compare_to || 'max';
  const spd = s => vs === 'zero' ? lv50(s.bs[5], 5) : vs === 'min' ? lv50(s.bs[5], 5, 0, 0.9) : vs === 'neutral' ? lv50(s.bs[5], 5, 32) : lv50(s.bs[5], 5, 32, 1.1);
  let list = Object.entries(DATA.species).map(([id, s]) => ({ id, s, v: spd(s) }));
  if (a.megas === 'base') list = list.filter(({ s }) => !(s.forme || '').startsWith('Mega'));
  if (a.megas === 'mega') list = list.filter(({ s }) => (s.forme || '').startsWith('Mega'));
  const fmt = FMT(a.format);
  if (a.meta_only) list = list.filter(({ id }) => (ladderRank(id, fmt) || 999) <= (+a.meta_only > 1 ? +a.meta_only : 60));
  list.sort((x, y) => y.v - x.v);
  const faster = list.filter(x => x.v > target), tie = list.filter(x => x.v === target), slower = list.filter(x => x.v < target);
  const n = Math.min(40, a.limit || 12);
  const row = x => `- ${x.s.name}: ${x.v}${ladderRank(x.id, fmt) ? ` (ladder #${ladderRank(x.id, fmt)})` : ''}`;
  const basis = { max: '32 SP +Spe (fastest possible)', neutral: '32 SP neutral', zero: '0 SP neutral', min: '0 SP -Spe (slowest, for Trick Room)' }[vs];
  return lines([`${label} = ${target} Speed. Compared with every ${a.meta_only ? 'top-ladder ' : ''}Champions Pokémon at ${basis}, no items or boosts:`,
    `${faster.length} faster, ${tie.length} tie, ${slower.length} slower.`,
    `Just faster:`, ...faster.slice(-n).map(row), tie.length ? `Ties: ${tie.map(x => x.s.name).join(', ')}` : null, `Just slower:`, ...slower.slice(0, n).map(row)]);
}
function parsePaste(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(b => b.split('\n').map(l => l.trim()).filter(Boolean)).filter(b => b.length);
  return blocks.map(b => {
    let first = b[0].replace(/\s*\((M|F)\)\s*/g, ' ').trim();
    const nick = first.match(/^(.+?)\s*\((.+?)\)\s*(@.*)?$/); if (nick) first = nick[2] + (nick[3] ? ' ' + nick[3] : '');
    const at = first.match(/^(.+?)\s*@\s*(.+)$/);
    const set = { speciesRaw: (at ? at[1] : first).trim(), item: at ? at[2].trim() : '', ability: '', sp: [0, 0, 0, 0, 0, 0], nature: '', moves: [], spRaw: '' };
    for (const l of b.slice(1)) {
      if (/^Ability:/i.test(l)) set.ability = l.replace(/^Ability:/i, '').trim();
      else if (/^(EVs|SPs?):/i.test(l)) { set.spRaw = l; for (const p of l.replace(/^(EVs|SPs?):/i, '').split('/')) { const m = p.trim().match(/^(\d+)\s+(\w+)/); if (!m) continue; const k = STATS.find(k => SHORT[k].toLowerCase() === m[2].toLowerCase()); if (k) set.sp[STATS.indexOf(k)] = +m[1]; } }
      else if (/Nature$/i.test(l)) set.nature = l.replace(/\s*Nature$/i, '').trim();
      else if (/^-\s*/.test(l)) set.moves.push(l.replace(/^-\s*/, '').replace(/\s*\[.*\]$/, '').trim());
    }
    return set;
  });
}
function checkTeam({ paste, format }) {
  const fmt = FMT(format);
  const sets = parsePaste(paste);
  if (!sets.length) throw new Error('Paste a team in Showdown format (blank line between Pokémon).');
  const out = [], issues = [], mons = [];
  const seenSpecies = new Map(), seenItems = new Map();
  for (const st of sets) {
    const id = findSpecies(st.speciesRaw);
    if (!id) { issues.push(`${st.speciesRaw}: not a Champions-legal Pokémon.`); continue; }
    let S = DATA.species[id], fid = id;
    const it = st.item ? DATA.items[toID(st.item)] : null;
    if (st.item && !it) issues.push(`${S.name}: item "${st.item}" isn't available in Champions.`);
    if (it && it.mega) { const f = megaFromStone(it.name, id); if (f) fid = f; else issues.push(`${S.name}: ${it.name} is another Pokémon's Mega Stone.`); }
    const dex = S.base || id;
    if (seenSpecies.has(dex)) issues.push(`${S.name}: two of the same species (Species Clause).`); seenSpecies.set(dex, 1);
    if (it) { if (seenItems.has(it.name)) issues.push(`${S.name}: ${it.name} is on another Pokémon too (Item Clause in VGC).`); seenItems.set(it.name, 1); }
    if (st.ability && !S.ab.some(a => toID(a) === toID(st.ability))) issues.push(`${S.name}: ability ${st.ability} isn't one of ${S.ab.join(', ')}.`);
    if (st.sp.some(v => v > 32)) issues.push(`${S.name}: an SP value is over 32 (${st.spRaw}). Champions uses Stat Points 0-32, not EVs.`);
    const tot = st.sp.reduce((p, v) => p + v, 0); if (tot > 66) issues.push(`${S.name}: SP total ${tot} is over 66.`);
    const ls = DATA.learnsets[id] || [];
    for (const mvn of st.moves) { const mid = toID(mvn); if (!DATA.moves[mid]) issues.push(`${S.name}: ${mvn} isn't a Champions move.`); else if (!ls.includes(mid)) issues.push(`${S.name}: can't learn ${DATA.moves[mid].name} in Champions.`); }
    if (st.moves.length > 4) issues.push(`${S.name}: more than four moves.`);
    let nat = null; try { nat = st.nature ? natureFrom(st.nature) : null; } catch (e) { issues.push(`${S.name}: unknown nature ${st.nature}.`); }
    const F = DATA.species[fid], mul = mults(nat || 'Serious');
    const stats = STATS.map((k, i) => lv50(F.bs[i], i, Math.min(32, st.sp[i]), mul[i]));
    mons.push({ id, fid, S, F, st, stats, moves: st.moves.map(m => DATA.moves[toID(m)]).filter(Boolean) });
    out.push(`- ${F.name}${fid !== id ? ' (Mega)' : ''} @ ${it ? it.name : st.item || 'no item'} | ${F.types.join('/')} | ${st.ability || '?'} | ${nat || 'neutral'} | SP ${spText(st.sp)} | Lv50: ${STATS.map((k, i) => `${SHORT[k]} ${stats[i]}`).join(' ')}${ladderRank(fid, fmt) || ladderRank(id, fmt) ? ` | ladder #${ladderRank(fid, fmt) || ladderRank(id, fmt)}` : ''}`);
  }
  const megaCount = mons.filter(m => m.fid !== m.id).length;
  /* defence: per attacking type, how many are weak / resist / immune (Mega forms where a stone is held) */
  const def = TYPES.map(t => { const ms = mons.map(m => typeMult(t, m.F.types)); return { t, weak: ms.filter(x => x > 1).length, x4: ms.filter(x => x >= 4).length, res: ms.filter(x => x > 0 && x < 1).length, imm: ms.filter(x => x === 0).length }; });
  const holes = def.filter(d => d.weak >= 3 && d.weak > d.res + d.imm);
  /* offence: best super-effective coverage from the damaging moves */
  const atkTypes = new Set(mons.flatMap(m => m.moves.filter(x => x.cat !== 'Status').map(x => x.type)));
  const notHit = TYPES.filter(dt => ![...atkTypes].some(at => typeMult(at, [dt]) > 1));
  const has = name => mons.filter(m => m.moves.some(x => x.name === name)).map(m => m.F.name);
  const tools = ['Fake Out', 'Tailwind', 'Trick Room', 'Follow Me', 'Rage Powder', 'Protect', 'Detect', 'Helping Hand', 'Icy Wind', 'Electroweb', 'Wide Guard', 'Spore', 'Will-O-Wisp', 'Taunt', 'Encore', 'Parting Shot', 'U-turn'].map(n => [n, has(n)]).filter(x => x[1].length);
  const intim = mons.filter(m => toID(m.st.ability) === 'intimidate').map(m => m.F.name);
  const speed = mons.slice().sort((a, b) => b.stats[5] - a.stats[5]).map(m => `${m.F.name} ${m.stats[5]}`);
  return lines([`Team check (${fmt}, Level 50):`, ...out, '',
    issues.length ? `Problems (${issues.length}):\n${issues.map(x => '- ' + x).join('\n')}` : 'Legality: no problems found (species, items, abilities, moves, SP).',
    megaCount > 1 ? `Note: ${megaCount} Mega Stones; only one Pokémon can Mega Evolve per battle.` : null, '',
    `Speed order: ${speed.join(' > ')}`,
    `Weak spots (3+ weak, fewer resist): ${holes.length ? holes.map(d => `${d.t} (${d.weak} weak${d.x4 ? `, ${d.x4} 4x` : ''}, ${d.res} resist, ${d.imm} immune)`).join('; ') : 'none'}`,
    `Defence by type: ${def.map(d => `${d.t} ${d.weak}w/${d.res + d.imm}r`).join(', ')}`,
    `No super-effective move against: ${notHit.length ? notHit.join(', ') : 'nothing; every type is covered'}`,
    `Support: ${tools.map(([n, w]) => `${n} (${w.join(', ')})`).join('; ') || 'none of the common support moves'}${intim.length ? `; Intimidate (${intim.join(', ')})` : ''}`]);
}
async function metaUsage(a) {
  const fmt = FMT(a.format);
  if (a.pokemon) {
    const id = needSpecies(a.pokemon), S = DATA.species[id];
    const lad = await ladderLive(id, fmt);
    const sd = showdownOf(id, fmt);
    const L = (arr, n = 8) => (arr || []).slice(0, n).map(x => `${nameOfAny(toID(x[0]))} ${pct(x[1])}`).join(', ');
    return lines([`${S.name}, ${fmt}:`,
      lad ? lines([`In-game ladder (championsbattledata.com${isMega(id) ? `, counted with ${DATA.species[ladderId(id)].name}: the ladder doesn't split Megas` : ''}, ${lad.live ? 'live, ' + dateDMY(lad.date) : 'snapshot ' + META.ladder.at.slice(0, 10)}): rank #${lad.rank}`,
        `  Moves: ${L(lad.moves, 10)}`, `  Items: ${L(lad.items)}`, `  Abilities: ${L(lad.abilities, 3)}`, `  Natures: ${L(lad.natures, 5)}`,
        `  SP spreads (HP/Atk/Def/SpA/SpD/Spe): ${(lad.spreads || []).slice(0, 5).map(x => `${spText(x[0])} ${pct(x[1])}`).join(', ')}`,
        `  Teammates: ${(lad.mates || []).slice(0, 10).join(', ')}`]) : `Not on the in-game ${fmt} ladder data.`,
      sd ? lines([`Showdown ${sd.label} (${sd.month}): ${pct(sd.usage)} usage${sd.lead ? `, leads ${pct(sd.lead)}` : ''}`,
        `  Moves: ${L(sd.moves, 10)}`, `  Items: ${L(sd.items)}`, `  Spreads (nature:SP): ${(sd.spreads || []).slice(0, 5).map(x => `${x[0]} ${pct(x[1])}`).join(', ')}`,
        `  Teammates: ${L(sd.mates, 10)}`]) : null]);
  }
  const n = Math.min(100, a.limit || 30);
  const lad = Object.entries(META.ladder[fmt] || {}).filter(([, l]) => l.rank).sort((x, y) => x[1].rank - y[1].rank).slice(0, n);
  const sdAll = META.showdown && META.showdown[SHOWDOWN_KEY[fmt]];
  const sdTop = sdAll ? Object.entries(sdAll.mons).sort((x, y) => y[1].usage - x[1].usage).slice(0, n) : [];
  return lines([`Most used in ${fmt} (regulation ${META.reg}).`,
    `In-game ladder (championsbattledata.com, snapshot ${META.ladder.at.slice(0, 10)}): ${lad.map(([id, l]) => `#${l.rank} ${nameOfAny(id)}`).join(', ')}`,
    sdTop.length ? `Showdown ${sdAll.label} (${sdAll.month}): ${sdTop.map(([id, m]) => `${nameOfAny(id)} ${pct(m.usage)}`).join(', ')}` : null,
    'Ask with a pokemon for its moves, items, spreads and teammates (read live from the ladder).']);
}
function tournamentTeams(a) {
  const want = (a.pokemon || []).map(p => needSpecies(p));
  let list = META.teams.filter(t => want.every(w => t.mons.some(m => m.s === w || m.m === w)));
  if (a.event) { const q = String(a.event).toLowerCase(); list = list.filter(t => META.events[t.e].name.toLowerCase().includes(q)); }
  if (a.min_players) list = list.filter(t => (META.events[t.e].players || 0) >= a.min_players);
  list.sort((x, y) => META.events[y.e].date.localeCompare(META.events[x.e].date) || y.w - x.w || x.l - y.l);
  const n = Math.min(20, a.limit || 5);
  const mon = m => lines([`${nameOfAny(m.s)} @ ${m.i || 'no item'}`, m.a ? `Ability: ${m.a}` : null, m.n ? `${m.n} Nature` : null, ...m.mv.map(x => `- ${x}`)]);
  const usage = {};
  for (const t of list) for (const m of t.mons) usage[m.s] = (usage[m.s] || 0) + 1;
  const mates = Object.entries(usage).filter(([s]) => !want.includes(s)).sort((x, y) => y[1] - x[1]).slice(0, 10);
  return lines([`${list.length} top-cut teams${want.length ? ' with ' + want.map(w => DATA.species[w].name).join(' + ') : ''} (regulation ${META.reg}, events up to ${META.at.slice(0, 10)}; SP spreads aren't published in team lists).`,
    want.length && mates.length ? `Most common partners: ${mates.map(([s, c]) => `${nameOfAny(s)} ${Math.round(c / list.length * 100)}%`).join(', ')}` : null, '',
    ...list.slice(0, n).map(t => { const e = META.events[t.e]; return `### ${e.name} (${e.date}, ${e.players} players): made top cut, ${t.w}-${t.l}${t.p ? ', ' + t.p : ''}\n${e.url || ''}\n\n${t.mons.map(mon).join('\n\n')}\n`; })]);
}
function damage(a) {
  const fmt = FMT(a.format);
  const A = buildSide(a.attacker, fmt, 'attacker'), D = buildSide(a.defender, fmt, 'defender');
  const movesIn = a.moves && a.moves.length ? a.moves : a.move ? [a.move] : [];
  if (!movesIn.length) throw new Error('Give move (or moves, up to 4).');
  const side = (b, who) => `${who}: ${b.S.name}${b.mega ? ' (Mega Evolved by its stone)' : ''} @ ${b.item || 'no item'}, ${b.ability}, ${b.nature}, SP ${spText(b.sp)}${Object.keys(b.boosts).length ? `, boosts ${JSON.stringify(b.boosts)}` : ''}${b.assumed.length ? `  [assumed from the in-game ladder's most common build: ${b.assumed.join(', ')}]` : ''}`;
  return lines([`${fmt} damage, Level 50 (the calc Champions Deck uses):`, side(A, 'Attacker'), side(D, 'Defender'), '',
    ...movesIn.slice(0, 4).map(m => { try { return calcOne(A, D, m, a.field, fmt); } catch (e) { return `${m}: ${e.message}`; } })]);
}

const TOOLS = [
  { name: 'pokemon_info', title: 'Pokémon card', run: pokemonInfo,
    description: 'Everything about one Champions-legal Pokémon: types, base stats, Level 50 stats at 0 and 32 SP (and +10% alignment), abilities with effects, Mega forms and stones, the Deck\'s role tags, and its in-game ladder rank and top items/moves. Names are flexible ("mega garchomp z", "Alolan Ninetales", "Floette").',
    schema: { type: 'object', properties: { name: { type: 'string', description: 'Pokémon name' }, format: { type: 'string', enum: ['doubles', 'singles'], description: 'Ladder to quote (default doubles)' } }, required: ['name'] } },
  { name: 'learnset', title: 'Movepool', run: learnset,
    description: 'The Pokémon\'s Champions movepool (only moves usable in Pokémon Champions), with type, category, power, accuracy, PP, priority and effect. Filter by type, category or a word in the name or effect.',
    schema: { type: 'object', properties: { pokemon: { type: 'string' }, type: { type: 'string', description: 'e.g. Ground' }, category: { type: 'string', enum: ['Physical', 'Special', 'Status'] }, search: { type: 'string', description: 'word in the move name or effect, e.g. "priority", "flinch", "Speed"' } }, required: ['pokemon'] } },
  { name: 'lookup', title: 'Move, ability or item', run: lookup,
    description: 'Details of a move (and every Champions Pokémon that learns it), an ability (and who has it) or an item (its effect, the Mega Stone target, and who uses it most on the ladder).',
    schema: { type: 'object', properties: { kind: { type: 'string', enum: ['move', 'ability', 'item'] }, name: { type: 'string' } }, required: ['kind', 'name'] } },
  { name: 'find_pokemon', title: 'Search the roster', run: findPokemon,
    description: 'Search Champions-legal Pokémon by type, moves they can learn (all listed), ability, role tag, Mega or not, and base-stat ranges; sorted by a stat, BST, ladder usage or name. Answers questions like "Fairy types that learn Follow Me" or "who has base Speed 100 or more and learns Fake Out".',
    schema: { type: 'object', properties: {
      types: { type: 'array', items: { type: 'string' } }, types_mode: { type: 'string', enum: ['all', 'any'], description: 'all (default): every listed type; any: at least one' },
      not_types: { type: 'array', items: { type: 'string' } }, learns: { type: 'array', items: { type: 'string' } }, ability: { type: 'string' },
      role: { type: 'string', description: 'a Deck role tag, e.g. Fake Out, Tailwind, Trick Room, Redirection, Intimidate, Wallbreaker, Speed control' },
      megas: { type: 'string', enum: ['all', 'base', 'mega'] },
      min_base: { type: 'object', description: 'species base stats, e.g. {"spe": 100}', properties: Object.fromEntries(STATS.map(k => [k, { type: 'number' }])) },
      max_base: { type: 'object', properties: Object.fromEntries(STATS.map(k => [k, { type: 'number' }])) },
      sort_by: { type: 'string', enum: ['bst', 'hp', 'atk', 'def', 'spa', 'spd', 'spe', 'usage', 'name'] }, ascending: { type: 'boolean' },
      format: { type: 'string', enum: ['doubles', 'singles'] }, limit: { type: 'number', description: 'default 30, max 100' } } } },
  { name: 'speed_tiers', title: 'Speed tiers', run: speedTiers,
    description: 'Where a Speed stat lands against the whole roster at Level 50: who is just faster, ties, and just slower. Give a pokemon (with SP, nature, Choice Scarf, Tailwind, stat stage, paralysis) or a raw speed number. compare_to picks the roster\'s build: max (32 SP +Spe), neutral (32 SP), zero (0 SP) or min (0 SP -Spe, for Trick Room).',
    schema: { type: 'object', properties: { pokemon: { type: 'string' }, speed: { type: 'number' }, sp: { type: 'number', description: 'Speed SP 0-32, default 32' }, nature: { type: 'string' }, alignment: { type: 'string', enum: ['plus', 'neutral', 'minus'] },
      scarf: { type: 'boolean' }, tailwind: { type: 'boolean' }, paralyzed: { type: 'boolean' }, stage: { type: 'number', description: '-6 to +6' },
      compare_to: { type: 'string', enum: ['max', 'neutral', 'zero', 'min'] }, megas: { type: 'string', enum: ['all', 'base', 'mega'] },
      meta_only: { type: ['boolean', 'number'], description: 'only Pokémon in the top 60 of the ladder (or the top N)' }, format: { type: 'string', enum: ['doubles', 'singles'] }, limit: { type: 'number' } } } },
  { name: 'damage_calc', title: 'Damage calc', run: damage,
    description: 'Damage from up to four moves with Champions Deck\'s calc (Smogon\'s damage calc with Champions data, Level 50, SP). Any build detail left out (SP, nature, item, ability) is filled with the most common build on the in-game ladder, and the answer says so. A held Mega Stone means the Mega form fights.',
    schema: { type: 'object', properties: {
      attacker: { $ref: '#/$defs/side' }, defender: { $ref: '#/$defs/side' },
      move: { type: 'string' }, moves: { type: 'array', items: { type: 'string' }, maxItems: 4 },
      format: { type: 'string', enum: ['doubles', 'singles'], description: 'doubles (default) applies the spread-move reduction' },
      field: { type: 'object', properties: { weather: { type: 'string', enum: ['none', 'sun', 'rain', 'sand', 'snow'] }, terrain: { type: 'string', enum: ['none', 'electric', 'grassy', 'psychic', 'misty'] },
        reflect: { type: 'boolean' }, light_screen: { type: 'boolean' }, aurora_veil: { type: 'boolean' }, friend_guard: { type: 'boolean' }, helping_hand: { type: 'boolean' }, crit: { type: 'boolean' },
        single_target: { type: 'boolean', description: 'a spread move hitting only one target (no 0.75x)' } } } },
      required: ['attacker', 'defender'],
      $defs: { side: { type: 'object', properties: { pokemon: { type: 'string' }, sp: { type: 'string', description: 'HP/Atk/Def/SpA/SpD/Spe, e.g. "2/32/0/0/0/32" or "32 Atk / 32 Spe"' }, nature: { type: 'string' }, item: { type: 'string', description: '"none" for no item' }, ability: { type: 'string' },
        boosts: { type: 'object', properties: Object.fromEntries(STATS.slice(1).map(k => [k, { type: 'number' }])) }, status: { type: 'string', enum: ['', 'brn', 'par', 'psn', 'tox', 'slp', 'frz'] }, hp_percent: { type: 'number' } }, required: ['pokemon'] } } } },
  { name: 'check_team', title: 'Team check', run: checkTeam,
    description: 'Check a team pasted in Showdown format (as Champions Deck exports it; "EVs:" lines are read as SP): legality in Champions (species, items, abilities, moves, SP limits, Species and Item Clause), Level 50 stats, speed order, shared weaknesses, types no move hits super-effectively, and the support moves on the team.',
    schema: { type: 'object', properties: { paste: { type: 'string' }, format: { type: 'string', enum: ['doubles', 'singles'] } }, required: ['paste'] } },
  { name: 'meta_usage', title: 'Meta usage', run: metaUsage,
    description: 'What people use. Without pokemon: the most used Pokémon on the in-game ladder and on Showdown. With pokemon: its moves, items, abilities, natures, SP spreads and teammates, read live from the in-game ladder (championsbattledata.com) plus Showdown\'s usage stats.',
    schema: { type: 'object', properties: { pokemon: { type: 'string' }, format: { type: 'string', enum: ['doubles', 'singles'] }, limit: { type: 'number' } } } },
  { name: 'tournament_teams', title: 'Tournament teams', run: tournamentTeams,
    description: 'Top-cut teams from tournaments in the current regulation (Limitless and others, as Champions Meta collects them), newest first, as Showdown pastes with event, standing and record. Filter by Pokémon that must all be on the team, event name, or minimum players. Also lists the most common partners.',
    schema: { type: 'object', properties: { pokemon: { type: 'array', items: { type: 'string' } }, event: { type: 'string' }, min_players: { type: 'number' }, limit: { type: 'number', description: 'teams to print, default 5, max 20' } } } },
];

const INSTRUCTIONS = `Champions Deck (${SITE}) data for Pokémon Champions: the Champions-legal roster, movepools, moves, abilities, items, a damage calc, speed tiers, a team checker, ladder and Showdown usage, and top-cut tournament teams. Data: Pokémon Showdown's Champions data (pack ${DATA.pack}); meta snapshot ${META.at.slice(0, 10)}, regulation ${META.reg}. Champions rules: Level 50, Stat Points (SP) 0-32 per stat and 66 total instead of EVs, and an alignment (nature) of +10%/-10%. Prefer these tools over memory for Champions facts; say when an answer used assumed builds. Read-only: it cannot see or change anyone's saved teams or box.`;

/* ---------- MCP over HTTP (JSON-RPC 2.0, JSON responses, no sessions) ---------- */
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'mcp-session-id', 'x-robots-tag': 'noindex' } });
async function rpc(msg) {
  const { id, method, params = {} } = msg || {};
  const ok = result => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof method !== 'string') return err(-32600, 'Invalid request');
  if (id === undefined) return null;   // a notification: nothing to answer
  if (method === 'initialize') return ok({ protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
    capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'champions-deck', title: 'Champions Deck', version: VERSION, websiteUrl: SITE }, instructions: INSTRUCTIONS });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.schema, annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: t.name === 'meta_usage' } })) });
  if (method === 'tools/call') {
    const t = TOOLS.find(x => x.name === params.name);
    if (!t) return err(-32602, `Unknown tool: ${params.name}`);
    try { const text = await t.run(params.arguments || {}); return ok({ content: [{ type: 'text', text }] }); }
    catch (e) { return ok({ content: [{ type: 'text', text: e && e.message ? e.message : String(e) }], isError: true }); }
  }
  if (method === 'resources/list') return ok({ resources: [] });
  if (method === 'prompts/list') return ok({ prompts: [] });
  return err(-32601, `Method not found: ${method}`);
}
export async function handleMcp(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': '*', 'access-control-max-age': '86400' } });
  if (request.method === 'GET' || request.method === 'DELETE') return new Response(`Champions Deck connector (MCP). Add ${SITE}/mcp as a custom connector in Claude; it answers POST only.\n`, { status: 405, headers: { allow: 'POST, OPTIONS', 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' } });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS' } });
  let body;
  try { body = await request.json(); } catch (e) { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(rpc))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const r = await rpc(body);
  return r ? json(r) : new Response(null, { status: 202 });
}
