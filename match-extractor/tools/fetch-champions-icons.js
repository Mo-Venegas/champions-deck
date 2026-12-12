#!/usr/bin/env node
/* Downloads Pokémon Champions' own menu icons (the pictures on the team select screen) from the
   Bulbagarden Archives category "Champions menu sprites" into app/data/icons-champs/, and maps
   each file to the lexicon's species ids. These are what team preview icons are matched against;
   HOME sprites (tools/fetch-sprites.js) are only the fallback for anything missing here.

   File names look like "Menu Champs 0006-Mega X.png": national dex number + optional form.
   Cosmetic variants (Vivillon patterns, Alcremie flavours...) all map to their one species. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'app', 'data', 'icons-champs');
const LEX = require(path.join(ROOT, 'app', 'data', 'lexicon.json'));
const API = 'https://archives.bulbagarden.net/w/api.php';
const UA = 'Mozilla/5.0 champions-match-extract/0.2 (personal local tool; one-time icon download)';
/* The archive's bot filter turns Node's own fetch away but accepts curl (built into Windows 10+). */
const curl = (url, out) => execFileSync(process.platform === 'win32' ? 'curl.exe' : 'curl', ['-s', '-f', '-L', '-A', UA, ...(out ? ['-o', out] : []), url], { maxBuffer: 32 * 1024 * 1024 });
const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = { female: 'f', jumbo: 'super', lowkey: 'lowkey' };

fs.mkdirSync(DIR, { recursive: true });

async function listFiles() {
  const out = [];
  let cont = null;
  do {
    const u = `${API}?action=query&generator=categorymembers&gcmtitle=Category:Champions_menu_sprites&gcmlimit=200&gcmtype=file&prop=imageinfo&iiprop=url&format=json${cont ? '&gcmcontinue=' + encodeURIComponent(cont) : ''}`;
    const j = JSON.parse(curl(u).toString('utf8'));
    for (const p of Object.values(j.query.pages)) out.push({ title: p.title, url: p.imageinfo[0].url });
    cont = j.continue && j.continue.gcmcontinue;
  } while (cont);
  return out;
}

function speciesFor(num, form) {
  const cands = LEX.species.filter(s => s.num === num);
  if (!cands.length) return { id: null };
  if (!form) return { id: (cands.find(s => !s.forme) || cands[0]).id };
  const f = ALIAS[toId(form)] || toId(form);
  const hit = cands.find(s => toId(s.forme) === f) || cands.find(s => toId(s.forme).startsWith(f)) || cands.find(s => f.startsWith(toId(s.forme)) && s.forme);
  if (hit) return { id: hit.id };
  /* Not a form the roster tracks: a cosmetic variant of the base species. */
  return { id: (cands.find(s => !s.forme) || cands[0]).id, variant: form };
}

(async () => {
  const files = await listFiles();
  const manifest = {};
  let got = 0, skipped = 0;
  for (const f of files) {
    const m = /Menu Champs (\d{4})(?:-(.+))?\.png$/i.exec(f.title);
    if (!m) { skipped++; continue; }
    const { id, variant } = speciesFor(+m[1], m[2] || null);
    if (!id) { skipped++; continue; }
    const file = `${id}${variant ? '--' + toId(variant) : ''}.png`;
    const dest = path.join(DIR, file);
    if (!fs.existsSync(dest)) {
      try { curl(f.url, dest); } catch { skipped++; continue; }
      if ((got + 1) % 50 === 0) console.log(`  ${got + 1}/${files.length}`);
    }
    (manifest[id] = manifest[id] || []).push(file);
    got++;
  }
  for (const k of Object.keys(manifest)) manifest[k].sort();
  fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest, null, 1));
  const legal = LEX.species.filter(s => s.legal && !s.transform);
  const missing = legal.filter(s => !manifest[s.id]).map(s => s.id);
  console.log(`Champions icons: ${got} files for ${Object.keys(manifest).length} species (${skipped} skipped).`);
  if (missing.length) console.log(`Legal species with no Champions icon (HOME sprite used instead): ${missing.join(', ')}`);
})().catch(e => { console.error('Could not fetch Champions icons:', e.message); process.exit(1); });
