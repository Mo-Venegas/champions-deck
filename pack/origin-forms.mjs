#!/usr/bin/env node
/* Origin games, checked per FORM (2026-12-24). The owner found regular Samurott and Zoroark counted under
   Legends: Arceus in the Collection ("so I have only 73 of 75"): __ORIGINS__ was derived per species, and
   Arceus only has their Hisuian forms. Same flaw for every regional form in every game.

   The fix is a veto, never an addition: for the five Switch games whose game files say which species-forms
   exist at all (PKHeX's personal tables, IsPresentInGame), a game is removed from a Pokémon's origins when
   its exact form does not exist there. A form that exists but can't be caught (HOME-only) is not removed:
   presence is a necessary condition, not proof. Older games' tables carry no presence flag, so they are not
   checked here.

   Form numbers: the game's form index is the position in Showdown's formeOrder (Showdown keeps game order;
   spot-checked on Arcanine, Tauros, Gourgeist, Floette, Basculin, Lycanroc). Megas are judged by their
   base form (you catch the base, then Mega Evolve), battle-only forms by Showdown's battleOnly form.

   Writes champions-deck/source/desktop/data/__ORIGINS__.json and the og field of
   champions-deck/source/mobile/data/DATA.json, and fills legal entries __ORIGINS__ lacked from the
   desktop's ORIGINS_MC_FILL so they get the same check. Prints every removal.
   node pack/origin-forms.mjs [--dry] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CACHE = path.join(HERE, '.cache', 'pkhex');
const dry = process.argv.includes('--dry');
const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/* PKHeX's personal tables: entry size, form-table index offset, form-count offset, presence test */
const GAMES = {
  SV:   { file: 'personal_sv',   size: 0x50, fsi: 0x18, fc: 0x1A, has: e => e[0x1C] !== 0 },
  SWSH: { file: 'personal_swsh', size: 0xB0, fsi: 0x1E, fc: 0x20, has: e => (e[0x21] >> 6) & 1 },
  BDSP: { file: 'personal_bdsp', size: 0x44, fsi: 0x1E, fc: 0x20, has: e => (e[0x21] >> 6) & 1 },
  PLA:  { file: 'personal_la',   size: 0xB0, fsi: 0x1E, fc: 0x20, has: e => (e[0x21] >> 6) & 1 },
  ZA:   { file: 'personal_za',   size: 0x50, fsi: 0x18, fc: 0x1A, has: e => e[0x1C] !== 0 },
};
fs.mkdirSync(CACHE, { recursive: true });
for (const g of Object.values(GAMES)) {
  const f = path.join(CACHE, g.file);
  if (!fs.existsSync(f)) {
    const r = await fetch(`https://raw.githubusercontent.com/kwsch/PKHeX/master/PKHeX.Core/Resources/byte/personal/${g.file}`);
    if (!r.ok) throw Error(`${g.file}: ${r.status}`);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  const b = fs.readFileSync(f), n = b.length / g.size;
  const at = i => (i >= 0 && i < n) ? b.subarray(i * g.size, (i + 1) * g.size) : null;
  g.present = (num, form) => {
    let e = at(num); if (!e) return false;
    if (form) { if (form >= e[g.fc]) return false; const i = e.readUInt16LE(g.fsi); if (!i) return false; e = at(i + form - 1); if (!e) return false; }
    return !!g.has(e);
  };
}

const OUT = path.join(HERE, 'out');
const pack = JSON.parse(fs.readFileSync(path.join(OUT, fs.readFileSync(path.join(OUT, 'latest.txt'), 'utf8').trim()), 'utf8'));
const S = pack.species;
/* the form whose presence decides: [national number, form index] or null when it can't be placed */
function gameForm(id) {
  const s = S[id]; if (!s) return null;
  const base = S[toId(s.baseSpecies || s.name)] || s;
  let name = s.name;
  if (s.battleOnly) name = Array.isArray(s.battleOnly) ? s.battleOnly[0] : s.battleOnly;
  else if (/(^|-)Mega/.test(s.forme || '')) name = base.name;
  if (name === base.name) return [s.num, 0];
  const i = (base.formeOrder || []).indexOf(name);
  return i > 0 ? [s.num, i] : null;
}

const DESK = path.join(ROOT, 'champions-deck/source/desktop');
const fO = path.join(DESK, 'data/__ORIGINS__.json');
const O = JSON.parse(fs.readFileSync(fO, 'utf8'));
const shell = fs.readFileSync(path.join(DESK, 'shell.html'), 'utf8');
const fill = JSON.parse(shell.match(/var ORIGINS_MC_FILL=(\{.*?\});/)[1]);
for (const k in fill) if (!O[k] || !O[k].length) O[k] = fill[k];

const removed = [], unplaced = [];
const vet = (id, codes) => {
  const f = gameForm(id); if (!f) { if (codes.some(c => GAMES[c])) unplaced.push(id); return codes; }
  return codes.filter(c => { if (!GAMES[c] || GAMES[c].present(...f)) return true; removed.push(`${id} -${c}`); return false; });
};
for (const k in O) O[k] = vet(k, O[k]);

const fM = path.join(ROOT, 'champions-deck/source/mobile/data/DATA.json');
const M = JSON.parse(fs.readFileSync(fM, 'utf8'));
let mChanged = 0;
for (const m of M.mons) { const want = O[m.id] ?? vet(m.id, m.og); if (JSON.stringify(want) !== JSON.stringify(m.og)) { m.og = want; mChanged++; } }

console.log(`removed ${removed.length}:\n  ${[...new Set(removed)].join('\n  ')}`);
if (unplaced.length) console.log(`not checked (form not placed): ${[...new Set(unplaced)].join(', ')}`);
console.log(`mobile entries changed: ${mChanged}`);
if (!dry) { fs.writeFileSync(fO, JSON.stringify(O)); fs.writeFileSync(fM, JSON.stringify(M)); console.log('written'); }
