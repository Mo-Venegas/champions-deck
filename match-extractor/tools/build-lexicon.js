#!/usr/bin/env node
/* Builds app/data/lexicon.json from the Champions Deck team builder HTML.
   The builder already embeds the exact roster, Champions legality, moves, items, abilities,
   Mega Stones and usage that the battle history uses, so pulling from it keeps species ids
   identical between the two apps (the whole point of the battle-history export).

   Usage: node tools/build-lexicon.js [path/to/champions_deck_vX.html]
   With no argument, it reads builderHtml from config.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const cfg = require('./config').load();
const src = process.argv[2] || cfg.builderHtml;
if (!src || !fs.existsSync(src)) {
  console.error(`Team builder HTML not found: ${src || '(none configured)'}\nPass it as an argument or set builderHtml in config.json.`);
  process.exit(1);
}
const html = fs.readFileSync(src, 'utf8');

/* Reads one balanced JS literal starting at `start` (which must be at { or [).
   Skips strings, template strings and comments, so brackets inside them do not count. */
function literalAt(text, start) {
  const open = text[start], close = open === '{' ? '}' : ']';
  if (open !== '{' && open !== '[') throw new Error('not a literal at ' + start);
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; continue; }
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); continue; }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unbalanced literal at ' + start);
}
function grab(marker, { js = false, optional = false } = {}) {
  const at = html.indexOf(marker);
  if (at < 0) { if (optional) return null; throw new Error('missing ' + marker); }
  let s = at + marker.length;
  while (/\s/.test(html[s])) s++;
  const lit = literalAt(html, s);
  return js ? vm.runInNewContext('(' + lit + ')') : JSON.parse(lit);
}

const ROSTER = grab('window.__ROSTER__=');
const DEX = grab('window.__DEX__=');
const MOVES = grab('window.__MOVES__=');
const ITEMS = grab('window.__ITEMS__=');
const ABILITIES = grab('window.__ABILITIES__=');
const STONES = grab('window.__MEGASTONES__=');
const LEARN = grab('window.__LEARNSETS__=');
const USAGE = grab('window.__USAGE__=', { optional: true }) || {};
const USAGE_META = grab('window.__USAGE_META__=', { optional: true }) || {};
const MC = grab('const CHAMPIONS_MC=', { js: true, optional: true }) || [];
const EXTRA = grab('const CHAMPIONS_EXTRA=', { js: true, optional: true }) || {};
const ZMEGAS = grab('const CHAMPIONS_Z_MEGAS=', { js: true, optional: true }) || [];
const NOT_IN_GAME = grab('const CHAMPIONS_NOT_IN_GAME=', { js: true, optional: true }) || {};
const TRANSFORM = grab('const CHAMPIONS_TRANSFORM=', { js: true, optional: true }) || {};
const verMatch = path.basename(src).match(/v(\d+(?:_\d+)*)/);

const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/* ---- species ---- */
const byId = new Map();
for (const r of ROSTER) byId.set(r.id, r);
for (const z of ZMEGAS) if (!byId.has(z.id)) byId.set(z.id, { ...z, mg: 1, championsLegal: true });
const legalSet = new Set();
for (const r of byId.values()) if (r.championsLegal) legalSet.add(r.id);
for (const k of Object.keys(EXTRA)) legalSet.add(k);
for (const k of MC) legalSet.add(k);
for (const z of ZMEGAS) legalSet.add(z.id);
for (const k of Object.keys(NOT_IN_GAME)) legalSet.delete(k);
/* Additions after the roster snapshot (all of M-C, e.g. Rillaboom) exist only in the dex; the
   builder's applyDex() invents their rows the same way. */
const fromDex = id => {
  const d = DEX[id];
  if (!d) return null;
  const bs = d.baseSpecies || d.name.split('-')[0];
  const fo = d.forme || (d.name.includes('-') && !d.baseSpecies ? d.name.slice(d.name.indexOf('-') + 1) : '');
  return { id, num: d.num, name: d.name, bs, fo, t: d.types, mg: /mega/i.test(fo) ? 1 : 0, championsLegal: true };
};
const dexMissing = [];
for (const id of legalSet) if (!byId.has(id)) { const r = fromDex(id); if (r) byId.set(id, r); else dexMissing.push(id); }
/* A Mega's base must be matchable too ("Baxcalibur" before it Mega Evolves). */
for (const r of [...byId.values()]) if (r.mg) {
  const b = toId(r.bs);
  if (!byId.has(b)) { const d = fromDex(b); if (d) { byId.set(b, d); legalSet.add(b); } }
}
if (dexMissing.length) console.warn('Legal ids with no dex entry (skipped):', dexMissing.join(', '));
/* A Mega is legal when its base is, provided the builder lists it at all. */
for (const r of byId.values()) if (r.mg && legalSet.has(toId(r.bs))) legalSet.add(r.id);

const species = [...byId.values()].map(r => ({
  id: r.id,
  name: r.name,
  num: r.num,
  base: r.bs || r.name,
  forme: r.fo || '',
  types: r.t || [],
  mega: !!r.mg,
  transform: !!TRANSFORM[r.id],
  legal: legalSet.has(r.id),
  usage: USAGE[r.id] || 0,
  stone: STONES[r.id] || null,
  /* Possible abilities (a Mega has its own), so an ability shown on screen can be tied to
     the Pokémon that has it. */
  abilities: Object.values((DEX[r.id] || DEX[toId(r.bs)] || {}).abilities || {}),
  /* Showdown sprite file stem, e.g. "swampert-mega". Same rule as the builder's sdName(). */
  sprite: toId(r.bs || r.name) + (r.fo ? '-' + toId(r.fo) : ''),
})).sort((a, b) => a.num - b.num || a.id.localeCompare(b.id));

/* ---- moves: everything a legal species can learn, plus anything in the usage data ---- */
const legalMoves = new Set();
for (const id of legalSet) {
  const base = byId.get(id);
  for (const key of [id, base && toId(base.bs)]) for (const m of (LEARN[key] || [])) legalMoves.add(m);
}
const moves = Object.entries(MOVES)
  .filter(([id, m]) => !m.isZ && !m.isMax)
  /* target: "normal", "self", "allySide", "allAdjacentFoes"... (who a move can hit); pp: its
     base PP, so PP left on screen says how often it was used. */
  .map(([id, m]) => ({ id, name: m.name, type: m.type, category: m.category, bp: m.basePower || 0, target: m.target || null, pp: m.pp || null, legal: legalMoves.has(id) }))
  .sort((a, b) => a.name.localeCompare(b.name));

const items = Object.entries(ITEMS)
  .map(([id, it]) => ({ id, name: it.name, stone: !!it.megaStone, legal: !it.isNonstandard || !!it.megaStone }))
  .sort((a, b) => a.name.localeCompare(b.name));

const abilities = Object.entries(ABILITIES)
  .filter(([id]) => id !== 'noability')
  .map(([id, a]) => ({ id, name: a.name }))
  .sort((a, b) => a.name.localeCompare(b.name));

/* Learnsets of legal species (move ids), so a move menu can only be credited to a Pokémon
   that can actually know those moves. A Mega shares its base form's learnset. */
const learnsets = {};
for (const s of species) {
  if (!s.legal) continue;
  const own = LEARN[s.id] || LEARN[toId(s.base)] || [];
  if (own.length) learnsets[s.id] = own;
}

const out = {
  source: {
    file: path.basename(src),
    builderVersion: verMatch ? verMatch[1].replace(/_/g, '.') : null,
    usageFormat: USAGE_META.format || null,
    builtAt: new Date().toISOString(),
  },
  counts: {
    species: species.length, legalSpecies: species.filter(s => s.legal).length,
    moves: moves.length, legalMoves: moves.filter(m => m.legal).length,
    items: items.length, abilities: abilities.length,
  },
  species, moves, items, abilities, learnsets,
};
const dest = path.join(ROOT, 'app', 'data', 'lexicon.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`Wrote ${path.relative(ROOT, dest)} from ${out.source.file}`);
console.log(out.counts);
