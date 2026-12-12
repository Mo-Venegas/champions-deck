#!/usr/bin/env node
/* Writes a data pack into the v6 apps (REBUILD.md phase 2): the desktop Deck's inline data blobs and
   the phone's DATA block, plus the Champions move table both apps re-apply over a live Gen 9 load.
   Keeps what Showdown has no data for (curated role flags, origins, the phone's plain-language move
   text, sprites). Only adds legality, never removes it: the four ids v6 spells differently from
   Showdown are mapped, and anything else that would turn illegal is listed in the report instead.

   node pack/to-v6.mjs --desktop <in.html> --desktop-out <out.html> [--version 6.1.0]
                       --mobile <in.html> --mobile-out <out.html> [--mobile-version 6.1.0]
                       [--calc <champcalc.min.js>] [--pack <pack.json>] [--report <file.md>] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const packFile = arg('--pack', path.join(HERE, 'out', fs.readFileSync(path.join(HERE, 'out', 'latest.txt'), 'utf8').trim()));
const P = JSON.parse(fs.readFileSync(packFile, 'utf8'));
const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const report = [];
const note = s => report.push(s);

/* v6 roster id -> Showdown id, where they differ. */
const SD = { taurospaldea: 'taurospaldeacombat', meowsticmega: 'meowsticmmega' };
const sdId = id => SD[id] || id;
/* Learnsets only: Floette-Mega evolves from Floette-Eternal, so it takes Eternal's list (5.9.2). Plain
   Floette's row keeps its own stats; it is marked not-in-game in the app. */
const LS_SD = { ...SD, floette: 'floetteeternal' };
const V6 = Object.fromEntries(Object.entries(SD).map(([a, b]) => [b, a]));
/* Showdown forms the v6 apps already show through another row (Meowstic-F's Mega shares one card). */
const SKIP_NEW = new Set(['meowsticfmega', 'floetteeternal']);

/* ---------- text helpers: find a JSON value after a marker and replace it in place ---------- */
function jsonEnd(t, s) {
  let depth = 0, str = false, esc = false;
  for (let i = s; i < t.length; i++) {
    const c = t[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return i + 1; }
  }
  throw new Error('unterminated JSON at ' + s);
}
function getBlob(t, marker) {
  const at = t.indexOf(marker);
  if (at < 0) throw new Error('missing ' + marker);
  let s = at + marker.length;
  while (/\s|=/.test(t[s])) s++;
  const e = jsonEnd(t, s);
  return { s, e, v: JSON.parse(t.slice(s, e)) };
}
function setBlob(t, marker, value) {
  const b = getBlob(t, marker);
  return t.slice(0, b.s) + JSON.stringify(value) + t.slice(b.e);
}
function replaceOnce(t, from, to, what) {
  const n = t.split(from).length - 1;
  if (n !== 1) throw new Error(`${what}: expected 1 match, found ${n}`);
  return t.split(from).join(to);
}

/* ---------- what the pack says ---------- */
const legalSpecies = Object.entries(P.species).filter(([, s]) => s.legal).map(([id]) => id);
const isLegal = id => !!(P.species[sdId(id)] && P.species[sdId(id)].legal);
const champMoves = {};
for (const [id, m] of Object.entries(P.moves)) if (m.champ && m.legal) {
  champMoves[id] = {};
  for (const f of Object.keys(m.champ)) if (f !== 'secondaryChance') champMoves[id][f] = m[f];
  champMoves[id].shortDesc = m.shortDesc;
}
function learnsetOf(id, bs) {
  const own = P.learnsets[LS_SD[id] || id];
  if (own) return own;
  const b = toId(bs);
  return P.learnsets[LS_SD[b] || b] || null;
}
const isMega = s => /Mega/.test(s.forme || '');
/* picture sources (pack/sprites.mjs), when that has been run */
const SPR_FILE = path.join(HERE, 'out', 'sprites.json');
const SPR = fs.existsSync(SPR_FILE) ? JSON.parse(fs.readFileSync(SPR_FILE, 'utf8')) : null;
const sdSprite = s => { const b = toId(s.baseSpecies || s.name), f = toId(s.forme); return f ? `${b}-${f}` : b; };

/* ================================ desktop ================================ */
function desktop(inFile, outFile, version) {
  let t = fs.readFileSync(inFile, 'utf8');
  const ROSTER = getBlob(t, 'window.__ROSTER__').v;
  const DEX = getBlob(t, 'window.__DEX__').v;
  const MOVES = getBlob(t, 'window.__MOVES__').v;
  const ITEMS = getBlob(t, 'window.__ITEMS__').v;
  const ABIL = getBlob(t, 'window.__ABILITIES__').v;
  const LEARN = getBlob(t, 'window.__LEARNSETS__').v;
  const STONES = getBlob(t, 'window.__MEGASTONES__').v;

  /* roster: legality added, stats refreshed for legal rows, new legal species appended */
  const have = new Set(ROSTER.map(m => m.id));
  let flipped = [], kept = [], refreshed = 0;
  for (const m of ROSTER) {
    const s = P.species[sdId(m.id)];
    if (!m.championsLegal && isLegal(m.id)) { m.championsLegal = true; flipped.push(m.id); }
    if (m.championsLegal && !isLegal(m.id)) kept.push(m.id);
    if (m.championsLegal && s) {
      const st = [s.baseStats.hp, s.baseStats.atk, s.baseStats.def, s.baseStats.spa, s.baseStats.spd, s.baseStats.spe];
      if (JSON.stringify(st) !== JSON.stringify(m.s) || JSON.stringify(s.types) !== JSON.stringify(m.t)) {
        note(`- stats/types refreshed: ${m.id} ${JSON.stringify(m.s)} ${m.t} -> ${JSON.stringify(st)} ${s.types}`);
        m.s = st; m.t = s.types; refreshed++;
      }
    }
  }
  const runtime = runtimeIds(t);
  const added = [];
  for (const sid of legalSpecies) {
    const id = V6[sid] || sid;
    if (have.has(id) || SKIP_NEW.has(sid) || runtime.has(id)) continue;
    const s = P.species[sid], b = s.baseStats;
    const pre = s.prevo ? P.species[toId(s.prevo)] : null;
    ROSTER.push({ id, num: s.num, name: s.name, bs: s.baseSpecies || s.name, fo: s.forme || '', t: s.types,
      s: [b.hp, b.atk, b.def, b.spa, b.spd, b.spe], ab: Object.values(s.abilities || {}),
      h: s.heightm || 0, w: s.weightkg || 0, pv: pre ? pre.name : '', ev: (s.evos || []).slice(),
      mg: isMega(s) ? 1 : 0, championsLegal: true });
    added.push(id);
  }
  ROSTER.sort((a, c) => a.num - c.num || (a.mg - c.mg) || a.id.localeCompare(c.id));
  note(`\n## Desktop roster\n- newly legal rows already in v6: ${flipped.length} ${flipped.join(' ')}`);
  note(`- new rows: ${added.length} ${added.join(' ')}`);
  note(`- v6-legal rows Showdown doesn't list (kept legal; check): ${kept.join(' ') || 'none'}`);
  note(`- legal rows with stats/types refreshed from Showdown: ${refreshed}`);

  /* dex: Showdown pokedex shape, refreshed and extended */
  const dexFields = ['num', 'name', 'baseSpecies', 'forme', 'types', 'gender', 'baseStats', 'abilities',
    'heightm', 'weightkg', 'prevo', 'evos', 'evoLevel', 'otherFormes', 'formeOrder', 'requiredItem',
    'requiredItems', 'changesFrom', 'battleOnly', 'cosmeticFormes', 'isNonstandard', 'tags'];
  const dexOf = s => Object.fromEntries(dexFields.filter(f => s[f] !== undefined).map(f => [f, s[f]]));
  let dexNew = 0;
  for (const id of Object.keys(DEX)) if (P.species[id]) DEX[id] = dexOf(P.species[id]);
  for (const sid of legalSpecies) if (!DEX[sid]) { DEX[sid] = dexOf(P.species[sid]); dexNew++; }
  note(`- dex entries: ${Object.keys(DEX).length} (${dexNew} new)`);

  /* learnsets: every legal row gets Showdown's Champions list (its own, else its base form's) */
  let lsChanged = 0, lsNew = 0;
  for (const m of ROSTER) {
    if (!m.championsLegal) continue;
    const L = learnsetOf(m.id, m.bs);
    if (!L) continue;
    if (!P.learnsets[sdId(m.id)] && LEARN[m.id] === undefined && m.mg) continue; // Megas fall back to base at runtime
    const before = LEARN[m.id];
    if (!before) { if (P.learnsets[sdId(m.id)]) { LEARN[m.id] = L; lsNew++; } continue; }
    if (JSON.stringify(before) !== JSON.stringify(L)) {
      const a = new Set(before), b = new Set(L);
      note(`- learnset ${m.id}: +${L.filter(x => !a.has(x)).join(',')} -${before.filter(x => !b.has(x)).join(',')}`);
      LEARN[m.id] = L; lsChanged++;
    }
  }
  note(`\n## Learnsets\n- changed: ${lsChanged}, new: ${lsNew}`);

  /* moves, items, abilities: Champions values, new entries added */
  let mvChanged = 0, mvNew = 0;
  const mvOf = (id, m) => ({ name: m.name, type: m.type, category: m.category, basePower: m.basePower,
    accuracy: m.accuracy, pp: m.pp, priority: m.priority, target: m.target, shortDesc: m.shortDesc });
  for (const [id, m] of Object.entries(P.moves)) {
    if (!MOVES[id] && !m.legal) continue;
    const v = mvOf(id, m);
    if (!MOVES[id]) { MOVES[id] = v; mvNew++; continue; }
    const before = JSON.stringify(MOVES[id]);
    MOVES[id] = { ...MOVES[id], ...v };
    if (JSON.stringify(MOVES[id]) !== before) mvChanged++;
  }
  let itNew = 0, abNew = 0;
  for (const [id, it] of Object.entries(P.items)) {
    if (!ITEMS[id] && !it.legal) continue;
    if (!ITEMS[id]) itNew++;
    ITEMS[id] = { name: it.name, shortDesc: it.shortDesc || (ITEMS[id] && ITEMS[id].shortDesc) || '' };
  }
  /* 6.9.0: an ability belongs in the apps when a legal Pokémon can have it, whatever Showdown's own flag says.
     Mega Tatsugiri's Special Order is marked Future there, so it was skipped and Info showed no text for it. */
  const tidA = x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
  const heldByLegal = new Set(Object.values(P.species).filter(s => s.legal).flatMap(s => Object.values(s.abilities || {}).map(tidA)));
  for (const [id, a] of Object.entries(P.abilities)) {
    if (!ABIL[id] && !a.legal && !heldByLegal.has(id)) continue;
    if (!ABIL[id]) abNew++;
    ABIL[id] = { name: a.name, shortDesc: a.shortDesc || (ABIL[id] && ABIL[id].shortDesc) || '' };
  }
  let stNew = [];
  for (const [mid, st] of Object.entries(P.megaStones)) {
    const id = V6[mid] || mid;
    if (!P.species[mid] || !P.species[mid].legal || SKIP_NEW.has(mid)) continue;
    if (STONES[id] !== st.item) { if (!STONES[id]) stNew.push(id); STONES[id] = st.item; }
  }
  note(`\n## Moves, items, abilities\n- moves changed: ${mvChanged}, new: ${mvNew}; Champions move table: ${Object.keys(champMoves).length}`);
  note(`- items new: ${itNew}; abilities new: ${abNew}; Mega Stones new: ${stNew.join(' ') || 'none'}`);

  t = setBlob(t, 'window.__ROSTER__', ROSTER);
  t = setBlob(t, 'window.__DEX__', DEX);
  t = setBlob(t, 'window.__MOVES__', MOVES);
  t = setBlob(t, 'window.__ITEMS__', ITEMS);
  t = setBlob(t, 'window.__ABILITIES__', ABIL);
  t = setBlob(t, 'window.__LEARNSETS__', LEARN);
  t = setBlob(t, 'window.__MEGASTONES__', STONES);
  t = addChampMoves(t, 'window.__MEGASTONES__');
  if (SPR && t.includes('window.__SPRITES__=')) {
    const noGen5 = Object.fromEntries([...Object.keys(SPR.deckPixel), ...SPR.deckNoGen5].map(k => [k, 1]));
    t = setBlob(t, 'window.__SPRITES__', { pixel: SPR.deckPixel, noGen5, alias: SPR.alias || {}, checked: SPR.checked });
    note(`- pictures: ${Object.keys(SPR.deckPixel).length} PokeAPI pixel fallbacks, ${SPR.deckNoGen5.length} with none (checked ${SPR.checked})`);
  }
  /* the regulation's own count: species, not their cosmetic forms (Tatsugiri's three are one Pokémon) */
  const intake = added.filter(id => { const s = P.species[sdId(id)] || {}; const b = toId(s.baseSpecies);
    return !isMega(s) && !(b !== id && added.includes(b) && !/Bond/.test(s.forme || '')); });
  note(`- regulation intake (species): ${intake.length} ${intake.join(' ')}`);
  t = desktopCode(t, version, intake);
  const calc = arg('--calc');
  if (calc) t = swapCalc(t, fs.readFileSync(calc, 'utf8'));
  fs.writeFileSync(outFile, t);
  console.log('desktop ->', outFile);
}

/* Ids the desktop already makes legal at load: CHAMPIONS_MC, CHAMPIONS_EXTRA, CHAMPIONS_Z_MEGAS. */
function runtimeIds(t) {
  const ids = new Set();
  const mc = t.match(/const CHAMPIONS_MC=(\[[^\]]*\])/); if (mc) JSON.parse(mc[1]).forEach(x => ids.add(x));
  const ex = t.slice(t.indexOf('const CHAMPIONS_EXTRA={'), t.indexOf('};', t.indexOf('const CHAMPIONS_EXTRA={')));
  for (const m of ex.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([a-z0-9]+):1/g)) ids.add(m[1]);
  const z = t.slice(t.indexOf('const CHAMPIONS_Z_MEGAS=['), t.indexOf('];', t.indexOf('const CHAMPIONS_Z_MEGAS=[')));
  for (const m of z.matchAll(/id:'([a-z0-9]+)'/g)) ids.add(m[1]);
  return ids;
}

/* The Champions move table rides next to the other blobs, as its own assignment. */
function addChampMoves(t, after) {
  const b = getBlob(t, after);
  const semi = t.indexOf(';', b.e) + 1;
  const ins = `\n/* ${new Date().toISOString().slice(0, 10)}: Champions' own numbers for moves it changed (accuracy, PP, power, type...), from the data pack (pack/build.mjs, Showdown ${P.source.commit.slice(0, 8)}). Re-applied over a live Gen 9 load by championsMovePatch(). */\nwindow.__CHAMP_MOVES__=${JSON.stringify(champMoves)};`;
  if (t.includes('window.__CHAMP_MOVES__=')) return setBlob(t, 'window.__CHAMP_MOVES__', champMoves);
  return t.slice(0, semi) + ins + t.slice(semi);
}

function desktopCode(t, version, newBase) {
  const was = (t.match(/const APP_VERSION='([^']*)'/) || [])[1];
  t = t.replace(/const APP_VERSION='[^']*'/, `const APP_VERSION='${version}'`);
  if (was !== version) t = t.replace(/const APP_BUILD=(\d+);/, (m, n) => `const APP_BUILD=${+n + 1};`);
  /* The one-time 6.1.0 code changes below are skipped once applied; a later patch only moves data
     (and the regulation, with --reg <id> <fromISO> <toISO>). */
  if (t.includes('const CM=window.__CHAMP_MOVES__||{};')) return regOnly(t, newBase);
  /* Regulation M-D: dates from the official schedule (2026-12-02 02:00 UTC to 2027-03-03 01:59 UTC). */
  t = replaceOnce(t, "complete:'M-C',", "complete:'M-D',", 'reg complete');
  t = replaceOnce(t, "  next:'M-C',\n  nextFrom:Date.parse('2026-09-09T02:00:00Z'),\n  nextTo:Date.parse('2026-12-02T01:59:00Z'),",
    "  next:'M-D',\n  nextFrom:Date.parse('2026-12-02T02:00:00Z'),\n  nextTo:Date.parse('2027-03-03T01:59:00Z'),", 'reg window');
  t = replaceOnce(t, '  nextPartial:CHAMPIONS_MC,', `  /* 6.1.0: the M-D intake, derived from the data pack (Showdown's Champions mod) rather than typed. */\n  nextPartial:${JSON.stringify(newBase)},`, 'reg partial');
  t = replaceOnce(t, '  nextTotalAdditions:28\n', `  nextTotalAdditions:${newBase.length}\n`, 'reg total');
  /* Live Gen 9 data must not undo Champions' own move numbers (accuracy, PP...), only power and type
     came back from the engine before. */
  t = replaceOnce(t,
    "    if(mv.type&&t.type!==mv.type){changed.push([mv.id,'type',t.type,mv.type]);t.type=mv.type;}\n  }\n  return changed;",
    "    if(mv.type&&t.type!==mv.type){changed.push([mv.id,'type',t.type,mv.type]);t.type=mv.type;}\n  }\n" +
    "  /* 6.1.0: Champions' accuracy, PP, priority, category and description too, from the data pack's move table. */\n" +
    "  const CM=window.__CHAMP_MOVES__||{};\n" +
    "  for(const id in CM){const t=target[id];if(!t)continue;for(const f in CM[id]){\n" +
    "    if(JSON.stringify(t[f])!==JSON.stringify(CM[id][f])){changed.push([id,f,t[f],CM[id][f]]);t[f]=CM[id][f];}}}\n" +
    "  return changed;", 'championsMovePatch');
  return t;
}

function regOnly(t, newBase) {
  const i = args.indexOf('--reg');
  if (i < 0) return t;
  const [id, from, to] = args.slice(i + 1, i + 4);
  t = t.replace(/complete:'[^']*',/, `complete:'${id}',`).replace(/  next:'[^']*',/, `  next:'${id}',`)
    .replace(/nextFrom:Date\.parse\('[^']*'\)/, `nextFrom:Date.parse('${from}')`).replace(/nextTo:Date\.parse\('[^']*'\)/, `nextTo:Date.parse('${to}')`)
    .replace(/  nextPartial:\[[^\]]*\],/, `  nextPartial:${JSON.stringify(newBase)},`).replace(/  nextTotalAdditions:\d+\n/, `  nextTotalAdditions:${newBase.length}\n`);
  return t;
}

function swapCalc(t, js) {
  const open = t.indexOf('/* @smogon/calc master');
  if (open < 0) throw new Error('calc script tag not found');
  const bodyStart = t.indexOf('*/', open) + 2;
  const end = t.indexOf('</script>', bodyStart);
  const head = t.slice(open, bodyStart).replace('@smogon/calc master', `@smogon/calc master (${new Date().toISOString().slice(0, 10)}, Support Champions M-D)`);
  return t.slice(0, open) + head + '\n' + js.trim() + '\n' + t.slice(end);
}

/* ================================ mobile ================================ */
function mobile(inFile, outFile, version) {
  let t = fs.readFileSync(inFile, 'utf8');
  const D = getBlob(t, 'const DATA').v;
  const have = new Map(D.mons.map(m => [m.id, m]));
  const added = [], lsChanged = [];
  for (const m of D.mons) {
    const s = P.species[sdId(m.id)];
    if (s) { const b = s.baseStats; m.s = [b.hp, b.atk, b.def, b.spa, b.spd, b.spe]; m.t = s.types; }
    const L = learnsetOf(m.id, m.b);
    if (L && typeof m.L === 'string') {
      const now = JSON.stringify(L).replace(/"/g, "'").replace(/,/g, ', ');
      if (m.L !== now) { m.L = now; lsChanged.push(m.id); }
    } else if (L && Array.isArray(m.L)) {
      if (JSON.stringify(m.L) !== JSON.stringify(L)) { m.L = L; lsChanged.push(m.id); }
    }
  }
  /* pictures: a fallback only while Showdown lacks the sprite; back to Showdown's once it has one */
  if (SPR) {
    const PA = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/', G5 = 'https://play.pokemonshowdown.com/sprites/gen5/';
    let moved = [];
    for (const m of D.mons) {
      const s = P.species[sdId(m.id)]; if (!s) continue;
      const deckName = m.id === 'meowsticmega' ? 'meowstic-mega' : sdSprite(s);
      const file = (SPR.alias || {})[deckName] || deckName;
      const pid = SPR.deckPixel[deckName] || SPR.deckPixel[file];
      if (pid && !/PokeAPI\/sprites/.test(m.sp || '')) { m.sp = `${PA}${pid}.png`; moved.push(m.id + ' to PokeAPI'); }
      else if (!pid && /PokeAPI\/sprites/.test(m.sp || '')) { m.sp = `${G5}${file}.png`; moved.push(m.id + ' back to Showdown'); }
    }
    if (moved.length) note(`- phone pictures: ${moved.join(', ')}`);
  }
  const tmpl = D.mons[0];
  for (const sid of legalSpecies) {
    const id = V6[sid] || sid;
    if (have.has(id) || SKIP_NEW.has(sid)) continue;
    const s = P.species[sid], b = s.baseStats, mega = isMega(s);
    const baseId = toId(s.baseSpecies || s.name);
    const L = learnsetOf(id, s.baseSpecies);
    const row = { id, n: s.name, num: s.num, b: baseId, t: s.types, s: [b.hp, b.atk, b.def, b.spa, b.spd, b.spe],
      ab: Object.values(s.abilities || {}), mg: mega ? 1 : 0,
      sp: `https://play.pokemonshowdown.com/sprites/gen5/${spriteName(s)}.png`, u: 0, og: [], ol: [] };
    if ('L' in tmpl) row.L = L ? (typeof tmpl.L === 'string' ? JSON.stringify(L).replace(/"/g, "'").replace(/,/g, ', ') : L) : (typeof tmpl.L === 'string' ? '[]' : []);
    for (const k of Object.keys(tmpl)) if (!(k in row)) row[k] = Array.isArray(tmpl[k]) ? [] : (typeof tmpl[k] === 'number' ? 0 : (typeof tmpl[k] === 'string' ? '' : null));
    D.mons.push(row); added.push(id);
  }
  D.mons.sort((a, c) => a.num - c.num || (a.mg - c.mg) || a.id.localeCompare(c.id));
  /* moves: Champions numbers; keep the phone's own plain-language text where it has one */
  const cat = { Physical: 'P', Special: 'S', Status: 'St' };
  let mvNew = 0, mvChanged = 0;
  const tg = D.moves[Object.keys(D.moves)[0]];
  for (const [id, m] of Object.entries(P.moves)) {
    if (!m.legal) continue;
    const cur = D.moves[id];
    const v = { n: m.name, t: m.type, bp: m.basePower, c: cat[m.category] || m.category,
      /* always-hit moves: keep whatever the phone already uses for them */
      a: m.accuracy === true ? (cur ? cur.a : true) : m.accuracy,
      p: m.priority, tg: cur ? cur.tg : m.target, d: cur && !m.champText ? cur.d : (m.shortDesc || '') };
    /* the phone's own text names the old chance (Rock Slide's flinch 30% -> 20%) */
    const sc = m.champ && m.champ.secondaryChance;
    if (sc && sc[0] != null && v.d) v.d = v.d.replace(sc[0] + '%', sc[1] + '%');
    if (!cur) { D.moves[id] = v; mvNew++; continue; }
    const before = JSON.stringify(cur);
    D.moves[id] = { ...cur, ...v };
    if (JSON.stringify(D.moves[id]) !== before) mvChanged++;
  }
  /* abilities are keyed by name here; only ones a phone row can have are added */
  let abNew = [];
  const used = new Set(D.mons.flatMap(m => m.ab || []));
  for (const a of Object.values(P.abilities)) if (used.has(a.name) && !(a.name in D.abil)) { D.abil[a.name] = a.shortDesc || ''; abNew.push(a.name); }
  /* Champions' own wording (Toxic Boost 2x, Stalwart...) replaces the phone's main-games text */
  for (const a of Object.values(P.abilities)) if (a.champText && a.name in D.abil && D.abil[a.name] !== a.shortDesc) D.abil[a.name] = a.shortDesc;
  /* the phone's item list is its own short list of held items, not a legality list: left as it is */
  const itNew = [];
  /* Mega Stones for the new Megas */
  const ms = getBlob(t, 'const MEGA_STONE');
  const stones = ms.v, stNew = [];
  for (const id of added) { const st = P.megaStones[sdId(id)]; if (st && !stones[id]) { stones[id] = st.item; stNew.push(id); } }
  t = setBlob(t, 'const MEGA_STONE', stones);
  D.asof = D.asof.replace(/learnsets from [^.]*\./, `learnsets and M-D roster from the data pack (Showdown's Champions data, ${P.source.commitDate.slice(0, 10)}).`);
  t = setBlob(t, 'const DATA', D);
  t = t.replace(/MOBILE_VERSION='[^']*'/, `MOBILE_VERSION='${version}'`);
  fs.writeFileSync(outFile, t);
  note(`\n## Phone\n- new rows: ${added.length} ${added.join(' ')}\n- learnsets changed: ${lsChanged.length}\n- moves changed: ${mvChanged}, new: ${mvNew}\n- abilities new: ${abNew.join(', ') || 'none'}; Mega Stones new: ${stNew.join(' ') || 'none'}`);
  console.log('mobile ->', outFile);
}
function spriteName(s) {
  const base = toId(s.baseSpecies || s.name);
  const f = toId(s.forme);  // Showdown's sprite id: base + '-' + toID(forme), e.g. tatsugiri-curlymega
  return f ? `${base}-${f}` : base;
}

/* ---------- run ---------- */
note(`# Data pack ${path.basename(packFile)} into v6\n\nShowdown ${P.source.commit} (${P.source.commitDate}).`);
if (arg('--desktop')) desktop(arg('--desktop'), arg('--desktop-out'), arg('--version', '6.1.0'));
if (arg('--mobile')) mobile(arg('--mobile'), arg('--mobile-out'), arg('--mobile-version', '6.1.0'));
const rep = arg('--report');
if (rep) { fs.writeFileSync(rep, report.join('\n') + '\n'); console.log('report ->', rep); }
else console.log(report.join('\n'));
