#!/usr/bin/env node
/* Champions data pack builder (REBUILD.md phase 1).
   Reads Pokémon Showdown's data (MIT) at a pinned commit, applies its Champions mod the way the
   simulator does (inherit:true merges over Gen 9; PP capped at 20 by scripts.ts init), and writes
   one JSON pack the apps read. No hand-typed Champions tables: legality, learnsets, move and item
   changes all come from data/mods/champions.

   node pack/build.mjs [--commit <sha>|--latest] [--out pack/out]
   The Showdown checkout is cached in pack/.cache (git-ignored). */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, '.cache');
const PS = path.join(CACHE, 'pokemon-showdown');
const JS = path.join(CACHE, 'js');
const ESBUILD = path.join(HERE, '..', 'champions-deck', 'deploy', 'node_modules', '.bin', 'esbuild');
const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : (args[i + 1] ?? true); };
const OUT = path.resolve(arg('--out', path.join(HERE, 'out')));
const PIN_FILE = path.join(HERE, 'showdown-commit.txt');

const git = (...a) => execFileSync('git', a, { cwd: PS, encoding: 'utf8' }).trim();

function checkout() {
  fs.mkdirSync(CACHE, { recursive: true });
  if (!fs.existsSync(path.join(PS, '.git'))) {
    execFileSync('git', ['clone', '-q', '--filter=blob:none', '--sparse',
      'https://github.com/smogon/pokemon-showdown.git', PS]);
    git('sparse-checkout', 'set', 'data', 'config');
  }
  let want = arg('--commit', null);
  if (args.includes('--latest') || (!want && !fs.existsSync(PIN_FILE))) {
    git('fetch', '-q', 'origin', 'master');
    want = git('rev-parse', 'origin/master');
  } else if (!want) want = fs.readFileSync(PIN_FILE, 'utf8').trim();
  try { git('cat-file', '-e', want + '^{commit}'); } catch { git('fetch', '-q', 'origin', 'master'); }
  git('checkout', '-q', want);
  fs.writeFileSync(PIN_FILE, want + '\n');
  return { sha: want, date: git('show', '-s', '--format=%cI', want) };
}

/* Showdown's data files are TypeScript with type-only imports; esbuild turns each into CommonJS. */
function load(rel, key) {
  const out = path.join(JS, rel.replace(/[\\/]/g, '_') + '.cjs');
  fs.mkdirSync(JS, { recursive: true });
  execFileSync(ESBUILD, [path.join(PS, rel + '.ts'), '--format=cjs', '--platform=node',
    '--log-level=error', '--outfile=' + out]);
  delete require.cache[out];
  const mod = require(out);
  if (!mod[key]) throw new Error(`${rel}: no export ${key}`);
  return mod[key];
}

/* The simulator's rule: a mod entry with inherit:true is merged over the base entry; without it,
   the mod entry replaces it. A key set to null clears the base value (isNonstandard: null = legal). */
function applyMod(base, mod) {
  const out = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(mod)])) {
    const m = mod[k];
    if (!m) { out[k] = { ...base[k] }; continue; }
    const merged = m.inherit ? { ...base[k], ...m } : { ...m };
    delete merged.inherit;
    for (const f in merged) if (merged[f] === null) delete merged[f];
    out[k] = merged;
  }
  return out;
}

/* Keep only plain data: functions (battle code) and long descriptions are not the apps' business. */
const KEEP = {
  move: ['num', 'name', 'type', 'category', 'basePower', 'accuracy', 'pp', 'priority', 'target',
    'flags', 'shortDesc', 'secondary', 'secondaries', 'drain', 'recoil', 'multihit', 'critRatio',
    'willCrit', 'ohko', 'selfdestruct', 'overrideOffensiveStat', 'overrideDefensiveStat',
    'overrideOffensivePokemon', 'ignoreDefensive', 'ignoreAbility', 'breaksProtect', 'isZ', 'isMax',
    'status', 'volatileStatus', 'sideCondition', 'weather', 'terrain', 'pseudoWeather', 'boosts',
    'self', 'heal', 'isNonstandard'],
  item: ['num', 'name', 'shortDesc', 'megaStone', 'megaEvolves', 'fling', 'naturalGift', 'onPlate',
    'onMemory', 'onDrive', 'itemUser', 'isBerry', 'isGem', 'isPokeball', 'isChoice', 'boosts',
    'isNonstandard'],
  ability: ['num', 'name', 'shortDesc', 'isNonstandard', 'flags'],
  species: ['num', 'name', 'baseSpecies', 'forme', 'types', 'gender', 'baseStats', 'abilities',
    'heightm', 'weightkg', 'prevo', 'evos', 'evoLevel', 'otherFormes', 'formeOrder', 'requiredItem',
    'requiredItems', 'changesFrom', 'battleOnly', 'cosmeticFormes', 'tags', 'cannotDynamax'],
};
const pick = (o, keys) => {
  const r = {};
  for (const k of keys) if (o[k] !== undefined && typeof o[k] !== 'function') r[k] = o[k];
  return r;
};

function build() {
  const pin = checkout();
  const base = {
    Pokedex: load('data/pokedex', 'Pokedex'),
    Moves: load('data/moves', 'Moves'),
    Items: load('data/items', 'Items'),
    Abilities: load('data/abilities', 'Abilities'),
  };
  const text = {
    Moves: load('data/text/moves', 'MovesText'),
    Items: load('data/text/items', 'ItemsText'),
    Abilities: load('data/text/abilities', 'AbilitiesText'),
  };
  const champ = {
    FormatsData: load('data/mods/champions/formats-data', 'FormatsData'),
    Moves: load('data/mods/champions/moves', 'Moves'),
    Items: load('data/mods/champions/items', 'Items'),
    Abilities: load('data/mods/champions/abilities', 'Abilities'),
    Learnsets: load('data/mods/champions/learnsets', 'Learnsets'),
  };

  const moves = applyMod(base.Moves, champ.Moves);
  for (const id in moves) if (moves[id].pp > 20) moves[id].pp = 20; // champions scripts.ts init()
  const items = applyMod(base.Items, champ.Items);
  const abilities = applyMod(base.Abilities, champ.Abilities);
  /* 2026-12-05: Showdown keeps the Champions wording of a changed move, item or ability under the entry's
     'champions' key (Toxic Boost 2x, Stalwart, Rage Fist, Rock Slide...). It comes first; before this the
     pack carried the main games' text for those 24 entries. Only the short text: where Champions has only a
     long one (Knock Off, Trick: Mega Stones can't be taken), the short card text stays the main games'. */
  const champText = (t, id) => { const c = t[id] && t[id].champions; return (c && c.shortDesc) || undefined; };
  const desc = (t, id) => (t[id] && (t[id].shortDesc || t[id].desc)) || undefined;

  const pack = {
    kind: 'champions-data-pack', v: 1,
    built: pin.date, // the Showdown commit's date, so a rebuild of the same commit is byte-identical
    source: { showdown: 'https://github.com/smogon/pokemon-showdown', commit: pin.sha,
      commitDate: pin.date, license: 'MIT', mod: 'data/mods/champions' },
    formats: [], species: {}, learnsets: {}, moves: {}, items: {}, abilities: {}, megaStones: {},
  };

  const cfg = fs.readFileSync(path.join(PS, 'config/formats.ts'), 'utf8');
  for (const m of cfg.matchAll(/name: "(\[Gen 9 Champions\][^"]+)"/g)) pack.formats.push(m[1]);

  for (const id in base.Pokedex) {
    const s = base.Pokedex[id], fd = champ.FormatsData[id] || {};
    const e = pick(s, KEEP.species);
    e.legal = !!champ.FormatsData[id] && !fd.isNonstandard && fd.tier !== 'Illegal';
    if (fd.tier) e.tier = fd.tier;
    if (fd.doublesTier) e.doublesTier = fd.doublesTier;
    if (s.isNonstandard) e.isNonstandard = s.isNonstandard;
    pack.species[id] = e;
  }
  for (const id in champ.Learnsets) {
    const ls = champ.Learnsets[id] && champ.Learnsets[id].learnset;
    if (ls) pack.learnsets[id] = Object.keys(ls).sort();
  }
  const CMP = ['basePower', 'type', 'accuracy', 'pp', 'priority', 'category', 'target'];
  for (const id in moves) {
    const e = pick(moves[id], KEEP.move);
    /* What Champions changed against Gen 9, so apps can re-apply it over a live Gen 9 load and a
       report can list it. secondary chance included (Rock Slide's flinch 30 -> 20 in v1.3.0). */
    const b = base.Moves[id] || {}, ch = {};
    for (const f of CMP) if (b[f] !== undefined && JSON.stringify(b[f]) !== JSON.stringify(moves[id][f])) ch[f] = [b[f], moves[id][f]];
    const sc = o => o && o.secondary ? o.secondary.chance : undefined;
    if (sc(b) !== sc(moves[id])) ch.secondaryChance = [sc(b), sc(moves[id])];
    if (Object.keys(ch).length) e.champ = ch;
    if (champText(text.Moves, id)) e.champText = 1;   /* the phone keeps its own wording except where Champions differs */
    e.shortDesc = champText(text.Moves, id) || e.shortDesc || desc(text.Moves, id);
    /* Showdown's text is Gen 9's; Champions changes no text. Keep the chance in it true. */
    if ((e.champ||{}).secondaryChance && e.shortDesc && e.champ.secondaryChance[0] != null)
      e.shortDesc = e.shortDesc.replace((e.champ||{}).secondaryChance[0] + '%', (e.champ||{}).secondaryChance[1] + '%');
    e.legal = !moves[id].isNonstandard;
    pack.moves[id] = e;
  }
  for (const id in items) {
    const e = pick(items[id], KEEP.item);
    if (champText(text.Items, id)) e.champText = 1;   /* the phone keeps its own wording except where Champions differs */
    e.shortDesc = champText(text.Items, id) || e.shortDesc || desc(text.Items, id);
    e.legal = !items[id].isNonstandard;
    pack.items[id] = e;
    if (e.megaStone && typeof e.megaStone === 'object')
      for (const [from, to] of Object.entries(e.megaStone)) pack.megaStones[toId(to)] = { item: e.name, from };
    else if (typeof e.megaStone === 'string') pack.megaStones[toId(e.megaStone)] = { item: e.name, from: e.megaEvolves };
  }
  for (const id in abilities) {
    const e = pick(abilities[id], KEEP.ability);
    if (champText(text.Abilities, id)) e.champText = 1;   /* the phone keeps its own wording except where Champions differs */
    e.shortDesc = champText(text.Abilities, id) || e.shortDesc || desc(text.Abilities, id);
    e.legal = !abilities[id].isNonstandard;
    pack.abilities[id] = e;
  }

  const day = pin.date.slice(0, 10);
  const name = `champions-${day}-${pin.sha.slice(0, 8)}.json`;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(pack));
  fs.writeFileSync(path.join(OUT, 'latest.txt'), name + '\n');
  const n = o => Object.values(o).filter(x => x.legal).length;
  console.log(`${name}: ${n(pack.species)} legal species, ${Object.keys(pack.learnsets).length} learnsets, ` +
    `${n(pack.moves)} legal moves, ${n(pack.items)} legal items, ${n(pack.abilities)} abilities, ` +
    `formats: ${pack.formats.length}`);
  return path.join(OUT, name);
}

function toId(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }

build();
