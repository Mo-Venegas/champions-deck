#!/usr/bin/env node
/* Picture sources for every Champions-legal Pokémon (2026-12-05, the owner: "a system where we make icons when
   they're not available ... and then phase them out ... as normal ones become available").
   For each one it checks, in order, the sources the apps use:
     Deck (small pixel sprites): Showdown gen5 -> PokeAPI's pixel sprite -> (app: plain Mega, then base)
     Match Extract references:   Showdown HOME render -> PokeAPI's HOME render -> Showdown gen5 -> base
   and writes pack/out/sprites.json. A fallback is used only while the preferred source lacks the
   picture: every run re-checks the fallbacks (and anything older than 30 days), so once Showdown adds
   a sprite the fallback drops out by itself. Showdown (MIT site, art (c) The Pokémon Company) and the
   PokeAPI sprite repository (CC0 collection, art (c) The Pokémon Company), as the apps already use.
   node pack/sprites.mjs [--full] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
const CACHE = path.join(HERE, '.cache', 'sprites-check.json');
const SD = 'https://play.pokemonshowdown.com/sprites/';
const PA = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const full = process.argv.includes('--full');
const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const SD_ALIAS = { 'tauros-paldea': 'tauros-paldeacombat' };
/* the Deck's own file name where its row id differs from Showdown's (v6 row meowsticmega) */
const DECK_NAME = { 'meowstic-mmega': 'meowstic-mega' };

const pack = JSON.parse(fs.readFileSync(path.join(OUT, fs.readFileSync(path.join(OUT, 'latest.txt'), 'utf8').trim()), 'utf8'));
const legal = Object.entries(pack.species).filter(([, s]) => s.legal);
const spriteId = s => { const b = toId(s.baseSpecies || s.name), f = toId(s.forme); const id = f ? `${b}-${f}` : b; return SD_ALIAS[id] || id; };

async function exists(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { method: 'HEAD', headers: { 'user-agent': 'ChampionsDeck-pack (+https://champions-deck.com/about)' } }); if (r.status === 200) return true; if (r.status === 404) return false; }
    catch { }
    await new Promise(r => setTimeout(r, 800 * (i + 1)));
  }
  return false;
}

const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
/* PokeAPI's ids (Megas and forms have their own, 10001+), matched by name */
let pids = cache._pids;
if (!pids || full) {
  const j = await (await fetch('https://pokeapi.co/api/v2/pokemon?limit=3000')).json();
  pids = Object.fromEntries(j.results.map(r => [toId(r.name), +r.url.match(/\/(\d+)\/$/)[1]]));
}
const ids = Object.fromEntries(Object.entries(pids).map(([k, v]) => [k, v]));
const pidFor = (id, s) => ids[id] || ids[toId(s.name)] || null;

const now = Date.now(), MONTH = 30 * 864e5;
const todo = legal.filter(([id]) => { const c = cache[id]; return full || !c || !c.gen5 || !c.home || now - c.at > MONTH; });
let i = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < todo.length) {
    const [id, s] = todo[i++];
    const sid = spriteId(s), pid = pidFor(id, s);
    const c = { sid, pid, at: now };
    c.gen5 = await exists(`${SD}gen5/${sid}.png`);
    c.home = await exists(`${SD}home/${sid}.png`);
    c.paPixel = pid && !c.gen5 ? await exists(`${PA}${pid}.png`) : false;
    c.paHome = pid && !c.home ? await exists(`${PA}other/home/${pid}.png`) : false;
    cache[id] = c;
  }
}));
cache._pids = pids;
fs.mkdirSync(path.dirname(CACHE), { recursive: true });
fs.writeFileSync(CACHE, JSON.stringify(cache));

/* What the apps read */
const out = { kind: 'champions-sprites', v: 1, alias: Object.fromEntries(Object.entries(DECK_NAME).map(([sd, deck]) => [deck, sd])), checked: new Date(now).toISOString(), pack: pack.source.commit.slice(0, 8),
  deckPixel: {}, deckNoGen5: [], extract: {}, fallbacks: [] };
for (const [id] of legal) {
  const c = cache[id]; if (!c) continue;
  if (!c.gen5 && c.paPixel) { out.deckPixel[c.sid] = c.pid; if (DECK_NAME[c.sid]) out.deckPixel[DECK_NAME[c.sid]] = c.pid; out.fallbacks.push(`${id}: Deck uses PokeAPI pixel #${c.pid}`); }
  else if (!c.gen5) { out.deckNoGen5.push(c.sid); out.fallbacks.push(`${id}: no pixel sprite anywhere, Deck shows its Mega or base form`); }
  out.extract[id] = c.home ? `${SD}home/${c.sid}.png` : c.paHome ? `${PA}other/home/${c.pid}.png` : c.gen5 ? `${SD}gen5/${c.sid}.png` : null;
  if (!c.home && c.paHome) out.fallbacks.push(`${id}: Match Extract uses PokeAPI HOME #${c.pid}`);
}
fs.writeFileSync(path.join(OUT, 'sprites.json'), JSON.stringify(out, null, 1));
console.log(`sprites: ${legal.length} legal, ${todo.length} checked now; Deck pixel fallbacks ${Object.keys(out.deckPixel).length}, ` +
  `no pixel sprite ${out.deckNoGen5.length}, Extract without a HOME render ${Object.values(out.extract).filter(u => u && !u.includes('/home/')).length}`);
for (const f of out.fallbacks) console.log('  ' + f);
