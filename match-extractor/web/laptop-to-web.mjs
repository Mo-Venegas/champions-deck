#!/usr/bin/env node
/* Turns a laptop Match Extract data folder (Documents\Champions Match Extract\data, or a copy) into a
   backup file the website version restores (Settings → Restore a backup): games, their pictures,
   learned icons, screen layouts, the retired list and the cached Google Drive Deck save. The laptop
   folder is only read. Its trash is left out (it stays on the laptop).
   node web/laptop-to-web.mjs --data <folder> --out <file.json> */
import fs from 'node:fs';
import path from 'node:path';

const a = process.argv.slice(2), opt = k => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; };
const DATA = opt('--data'), OUT = opt('--out');
if (!DATA || !OUT) { console.error('give --data <folder> --out <file.json>'); process.exit(1); }
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const asset = f => { const ext = path.extname(f).slice(1).toLowerCase(); const st = fs.statSync(f);
  return { type: TYPES[ext], t: Math.round(st.mtimeMs), data: `data:${TYPES[ext]};base64,${fs.readFileSync(f).toString('base64')}` }; };

const out = { kind: 'cme-web-backup', v: 1, at: new Date().toISOString(), version: 'laptop data folder', matches: {}, kv: {}, assets: {} };
const M = path.join(DATA, 'matches');
let skipped = 0;
for (const f of fs.readdirSync(M)) {
  const p = path.join(M, f);
  if (f.endsWith('.json')) { const m = readJson(p); if (m && m.id) out.matches[m.id] = m; else skipped++; continue; }
  if (fs.statSync(p).isDirectory()) for (const g of fs.readdirSync(p)) if (TYPES[path.extname(g).slice(1).toLowerCase()]) out.assets[`matches/${f}/${g}`] = asset(path.join(p, g));
}
const I = path.join(DATA, 'icons');
if (fs.existsSync(I)) for (const sp of fs.readdirSync(I)) {
  const d = path.join(I, sp);
  if (!fs.statSync(d).isDirectory()) continue;
  for (const g of fs.readdirSync(d)) if (TYPES[path.extname(g).slice(1).toLowerCase()]) out.assets[`icons/${sp}/${g}`] = asset(path.join(d, g));
}
for (const [file, key] of [['profiles.json', 'profiles'], ['retired.json', 'retired'], ['deck-from-drive.json', 'deckDrive']]) {
  const j = readJson(path.join(DATA, file)); if (j) out.kv[key] = j;
}
if (out.kv.deckDrive) out.kv.teamsFrom = 'drive';
/* every picture a game points to must be in the file */
let missing = 0;
for (const m of Object.values(out.matches)) {
  const urls = [...Object.values(m.frames || {}), ...['you', 'opp'].flatMap(s => (m[s] && m[s].preview || []).map(p => p.crop))].filter(u => typeof u === 'string' && u.startsWith('/userdata/'));
  for (const u of urls) if (!out.assets[u.slice('/userdata/'.length)]) missing++;
}
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`${Object.keys(out.matches).length} games, ${Object.keys(out.assets).length} pictures, kv: ${Object.keys(out.kv).join(', ')}; ` +
  `${skipped} unreadable, ${missing} pictures referenced but missing -> ${OUT} (${(fs.statSync(OUT).size / 1048576).toFixed(1)} MB)`);
