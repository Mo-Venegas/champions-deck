#!/usr/bin/env node
/* Downloads one reference picture per species in the lexicon into app/data/sprites/.
   These only BOOTSTRAP icon recognition: the first time a species is seen at team preview the
   app ranks candidates by similarity to these, and once you confirm it, the real in-game crop
   is stored in the learned icon library and used instead. HOME renders come first because they
   are the closest in style to Champions' 3D art; gen5 and the base species are fallbacks. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'app', 'data', 'sprites');
const LEX = require(path.join(ROOT, 'app', 'data', 'lexicon.json'));
const SD = 'https://play.pokemonshowdown.com/sprites/';
const force = process.argv.includes('--force');

fs.mkdirSync(DIR, { recursive: true });

async function tryGet(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'champions-match-extract (local tool)' } });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 200 ? buf : null;
  } catch { return null; }
}

/* 2026-12-05: the suite's picture check (pack/sprites.mjs) names the best reference picture for each
   Champions-legal Pokémon, PokeAPI's HOME render where Showdown has none. Used when present (the repo);
   a picture fetched from a fallback is fetched again on every run, so it is replaced once the
   preferred source has one. */
const PACK_SPRITES = (() => { try { return require(path.join(ROOT, '..', 'pack', 'out', 'sprites.json')).extract || {}; } catch { return {}; } })();
const PREV = (() => { try { return JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8')); } catch { return {}; } })();
const isFallback = src => !src || src === 'cached' || !/^home\//.test(src) || /PokeAPI/.test(src);
async function one(sp) {
  const dest = path.join(DIR, sp.id + '.png');
  if (!force && fs.existsSync(dest) && !(PACK_SPRITES[sp.id] && isFallback(PREV[sp.id]) && PREV[sp.id] !== PACK_SPRITES[sp.id])) return { id: sp.id, source: 'cached' };
  if (PACK_SPRITES[sp.id]) {
    const buf = await tryGet(PACK_SPRITES[sp.id]);
    if (buf) { fs.writeFileSync(dest, buf); const u = PACK_SPRITES[sp.id]; return { id: sp.id, source: /showdown\.com\/sprites\/home\//.test(u) ? 'home/' + path.basename(u, '.png') : u, exact: true }; }
  }
  const base = sp.base.toLowerCase().replace(/[^a-z0-9]/g, '');
  /* Z Megas and a few new Megas have no art anywhere yet: plain Mega, then base species. */
  const stems = [sp.sprite];
  if (sp.mega && sp.sprite !== base + '-mega') stems.push(base + '-mega');
  stems.push(base);
  for (const stem of stems) for (const set of ['home', 'dex', 'gen5']) {
    const buf = await tryGet(`${SD}${set}/${stem}.png`);
    if (buf) { fs.writeFileSync(dest, buf); return { id: sp.id, source: `${set}/${stem}`, exact: stem === sp.sprite }; }
  }
  return { id: sp.id, source: null };
}

(async () => {
  const list = LEX.species;
  const results = [];
  const queue = list.slice();
  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const sp = queue.shift();
      const r = await one(sp);
      results.push(r);
      if (results.length % 25 === 0) process.stdout.write(`  ${results.length}/${list.length}\n`);
    }
  });
  await Promise.all(workers);
  const manifest = {};
  const prev = fs.existsSync(path.join(DIR, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8')) : {};
  for (const r of results) manifest[r.id] = r.source === 'cached' ? (prev[r.id] || 'cached') : r.source;
  fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest, null, 1));
  const missing = results.filter(r => !r.source).map(r => r.id);
  const approx = results.filter(r => r.exact === false).map(r => r.id);
  console.log(`Sprites: ${results.length - missing.length}/${list.length} available.`);
  if (approx.length) console.log(`Using a stand-in picture for: ${approx.join(', ')}`);
  if (missing.length) console.log(`No picture found for: ${missing.join(', ')}`);
})();
