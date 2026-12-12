#!/usr/bin/env node
/* Local server for Champions Match Extract. No dependencies beyond Node itself.

   Serves the app, the OCR engine files from node_modules, and a small JSON API that keeps
   everything you extract on disk inside the app folder. In data/ (dataDir in config.json):
     matches/<id>.json          one game (id like 2026-09-27_050351: when it started)
     matches/<id>/...           its team screen frames and icon crops
     icons/<species>/<hash>.png learned team-preview icons (the recognition library)
     profiles.json              screen layouts learned per device / resolution
     settings.json              app preferences
     trash/                     deleted or replaced games and exports, never destroyed
   Exports are kept up to date by themselves in exportDir (tools/exports.js): the two
   all-games files, Individual-Games/ and Showdown-Replays/.

   Binds to 127.0.0.1 only: nothing on your network can reach it. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const config = require('./tools/config');
const UTIL = require('./app/js/core/util');

const cfg = config.load();
const ROOT = __dirname;
const VERSION = require('./package.json').version;
/* The live Champions Deck site: its newest Pokémon data, and extract.json (the newest Match
   Extract and where to download it). */
const SITE = 'https://champions-deck.com';
const APP = path.join(ROOT, 'app');
const DATA = cfg.dataDir;
const NM = path.join(ROOT, 'node_modules');
const MOUNTS = {
  '/vendor/tesseract/': path.join(NM, 'tesseract.js', 'dist'),
  '/vendor/core/': path.join(NM, 'tesseract.js-core'),
  '/vendor/lang/': path.join(NM, '@tesseract.js-data', 'eng', '4.0.0_best_int'),
  '/vendor/mp4box/': path.join(NM, 'mp4box', 'dist'),
  '/data/': path.join(APP, 'data'),
  '/userdata/': DATA,
  /* Your recordings folder (config recordingsDir; /upload/ kept for the dev tools). */
  '/recordings/': cfg.recordingsDir,
  '/upload/': cfg.recordingsDir,
};
/* Other recording folders (config moreRecordings) as /recordings-1/, /recordings-2/...:
   worked out per request, since folders can be added and removed while the app runs. */
const mountsNow = () => [...Object.entries(MOUNTS), ...cfg.moreRecordings.map((d, i) => [`/recordings-${i + 1}/`, d]), ['/', APP]];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
};

for (const d of ['matches', 'icons', 'trash', 'logs']) fs.mkdirSync(path.join(DATA, d), { recursive: true });
fs.mkdirSync(cfg.recordingsDir, { recursive: true });
autoUpdate();
migrateIds();
rereadOld();

/* Games built by an older reader are rebuilt from the reads stored in them (no video needed),
   so improvements to reading apply to every saved game. Corrections made by hand are kept. */
function rereadOld() {
  const { core, rebuild } = require('./tools/core');
  const C = core();
  const M = path.join(DATA, 'matches');
  let n = 0;
  for (const f of fs.readdirSync(M)) {
    if (!f.endsWith('.json')) continue;
    const file = path.join(M, f);
    const m = readJsonFile(file);
    if (!m || !m.raw || (m.readerVersion || 0) >= C.READER_VERSION) continue;
    try { writeJsonAtomic(file, rebuild(m)); n++; }
    catch (e) { console.log(`Could not re-read ${f}: ${e.message}`); }
  }
  if (n) console.log(`Re-read ${n} saved game${n === 1 ? '' : 's'} with the current reader.`);
}

/* A newer Champions Deck in ../champions-deck, the folder config.json names, or Downloads (new
   Pokémon, moves, items, a new regulation) means the app's Pokémon data is rebuilt from it
   before anything else. The live site is checked too, after start-up (checkSite). */
function autoUpdate() {
  const src = cfg.builderHtml, lexFile = path.join(APP, 'data', 'lexicon.json');
  if (!src || !fs.existsSync(src)) return;
  let lex = null;
  try { lex = JSON.parse(fs.readFileSync(lexFile, 'utf8')); } catch { }
  const built = lex && lex.source ? Date.parse(lex.source.builtAt) || 0 : 0;
  const stale = !lex || !lex.source || lex.source.file !== path.basename(src) || fs.statSync(src).mtimeMs > built;
  if (!stale) return;
  /* An older local Deck never replaces data already built from a newer one (the live site). */
  const have = lex && lex.source && lex.source.builderVersion, v = (path.basename(src).match(/v(\d+)_(\d+)_(\d+)/) || []).slice(1).join('.');
  if (have && v && cmpVer(v, have) < 0) return;
  rebuildFrom(src, true);
}
/* Pokémon data from a Champions Deck file, then icons for anything new (in the background;
   only missing files are downloaded). At start-up it waits (the page needs the data); later it
   doesn't, and a reload of the page picks the new data up. */
function rebuildFrom(src, wait) {
  const { spawnSync, spawn } = require('child_process');
  const icons = () => { for (const tool of ['fetch-champions-icons.js', 'fetch-sprites.js']) {
    const p = spawn(process.execPath, [path.join(ROOT, 'tools', tool)], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
    p.on('exit', code => console.log(`${tool}: ${code === 0 ? 'icons up to date' : 'could not finish (offline?)'}`));
  } };
  console.log(`Updating Pokémon data from ${path.basename(src)}...`);
  const args = [path.join(ROOT, 'tools', 'build-lexicon.js'), src];
  if (wait) {
    const r = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) { console.log('Could not rebuild the Pokémon data; keeping the previous version.'); return; }
    icons();
  } else {
    const p = spawn(process.execPath, args, { cwd: ROOT, stdio: 'ignore', windowsHide: true });
    p.on('exit', code => { if (code === 0) icons(); else console.log('Could not rebuild the Pokémon data; keeping the previous version.'); });
  }
}
/* The export folder follows the saved games by itself (tools/exports.js). */
const exportsLib = require('./tools/exports');
const EXP = exportsLib.layout(cfg.exportDir);
/* Where your saved teams come from: a Champions Deck backup file, or (teamsFrom "drive") the
   newest Champions Deck save on Google Drive, which the page fetches and caches here. */
const DRIVE_DECK = path.join(DATA, 'deck-from-drive.json');
const deckFile = () => cfg.teamsFrom === 'drive' ? DRIVE_DECK : cfg.deckBackup;
/* Folders changed in Settings this session: they apply after a restart. */
const PENDING = {};
function saveSetting(key, value) {
  let user = {};
  try { user = JSON.parse(fs.readFileSync(config.FILE, 'utf8').replace(/^﻿/, '')); } catch { }
  user[key] = value;
  fs.mkdirSync(path.dirname(config.FILE), { recursive: true });
  fs.writeFileSync(config.FILE, JSON.stringify(user, null, 2) + '\n');
}
function cmpVer(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; }

/* Once after starting and every 6 hours, from the live Champions Deck site:
   - extract.json: the newest Match Extract and its download, so Settings can say an update is
     out (Claude updates it with each release);
   - the Deck itself: when it is newer than the Deck this copy's Pokémon data was built from,
     it is kept in <data>/deck-live/ and the data rebuilt from it (new Pokémon, moves, items).
   Offline, both simply wait for the next try. */
let LATEST = null;
async function checkSite() {
  try {
    const r = await fetch(SITE + '/extract.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (r.ok) { const j = await r.json(); if (j && j.version) LATEST = { version: String(j.version), download: String(j.download || ''), newer: cmpVer(j.version, VERSION) > 0 }; }
  } catch { }
  try {
    const r = await fetch(SITE + '/', { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!r.ok) return;
    const html = await r.text();
    const v = (html.match(/APP_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/) || [])[1];
    const lex = readJsonFile(path.join(APP, 'data', 'lexicon.json'), null);
    const have = lex && lex.source && lex.source.builderVersion;
    if (!v || (have && cmpVer(v, have) <= 0)) return;
    const dir = path.join(DATA, 'deck-live');
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `champions_deck_v${v.replace(/\./g, '_')}.html`);
    fs.writeFileSync(f, html);
    console.log(`The live Champions Deck is ${v} (this copy's Pokémon data: ${have || 'none'}); updating from it.`);
    rebuildFrom(f, false);
  } catch { }
}
const syncExports = exportsLib.scheduler({ dataDir: DATA, exportDir: cfg.exportDir, get deckBackup() { return deckFile(); } }, msg => console.log(msg));
syncExports();

/* Games saved before readable names (random ids like "mmuiycdcnufxbg") are renamed once to
   2026-09-26_1745_vs-Wuicho style ids: file, frames folder, and the links inside. Their
   Champions Deck import id is kept (deckId) so re-importing never duplicates them. */
function migrateIds() {
  const M = path.join(DATA, 'matches');
  if (!fs.existsSync(M)) return;
  const p = n => String(n).padStart(2, '0');
  for (const f of fs.readdirSync(M)) {
    const old = f.replace(/\.json$/, '');
    if (!f.endsWith('.json') || !/^m[a-z0-9]{10,}$/.test(old)) continue;
    const m = readJsonFile(path.join(M, f));
    if (!m) continue;
    const d = new Date(m.playedAt || m.createdAt || Date.now());
    const opp = String(m.opponent && m.opponent.name || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '').slice(0, 20);
    let id = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${opp ? '_vs-' + opp : ''}`;
    for (let k = 2; fs.existsSync(path.join(M, id + '.json')); k++) id = id.replace(/(-\d+)?$/, '') + '-' + k;
    const text = JSON.stringify(m).split(`/matches/${old}/`).join(`/matches/${id}/`);
    const nm = JSON.parse(text);
    nm.deckId = nm.deckId || 'b' + old.replace(/^m/, '');
    nm.id = id;
    writeJsonAtomic(path.join(M, id + '.json'), nm);
    fs.unlinkSync(path.join(M, f));
    if (fs.existsSync(path.join(M, old))) fs.renameSync(path.join(M, old), path.join(M, id));
    console.log(`Renamed saved game ${old} -> ${id}`);
  }
}

/* The Windows "choose a folder" / "choose a file" dialogs, shown on this computer (the page
   can't ask the browser for a path). Resolve to the chosen path, or null if cancelled. */
function runDialog(lines) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const ps = ['Add-Type -AssemblyName System.Windows.Forms',
    '$f = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false; WindowState="Minimized"}', ...lines].join('; ');
  return new Promise(resolve => {
    exec(`powershell -NoProfile -STA -Command "${ps.replace(/"/g, '\\"')}"`, { windowsHide: true, timeout: 10 * 60 * 1000 }, (err, out) => resolve(!err && out && out.trim() ? out.trim() : null));
  });
}
const psText = s => String(s).replace(/["$`]/g, '');
function pickFolder(title = 'Choose a folder of Pokemon Champions recordings', allowNew = false) {
  return runDialog(['$d = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$d.Description = "' + psText(title) + '"',
    '$d.ShowNewFolderButton = ' + (allowNew ? '$true' : '$false'),
    'if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }']);
}
function pickFile(title = 'Choose your Champions Deck backup') {
  return runDialog(['$d = New-Object System.Windows.Forms.OpenFileDialog',
    '$d.Title = "' + psText(title) + '"',
    '$d.Filter = "Champions Deck backup (*.json)|*.json"',
    'if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.FileName) }']);
}

/* ---------- helpers ---------- */
const safeId = s => /^[A-Za-z0-9_-]{1,80}$/.test(s || '') ? s : null;
function within(base, p) { const r = path.resolve(p); return r === path.resolve(base) || r.startsWith(path.resolve(base) + path.sep); }
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) { const b = await readBody(req); return b.length ? JSON.parse(b.toString('utf8')) : null; }
function readJsonFile(f, fallback) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } }
function writeJsonAtomic(f, obj) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 1));
  fs.renameSync(tmp, f);
}
/* 2026-09-27_0503 in local time, for readable file names. */
function stampNow(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
function dataUrlToBuffer(u) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(u || '');
  return m ? { ext: m[1] === 'jpeg' ? 'jpg' : m[1], buf: Buffer.from(m[2], 'base64') } : null;
}
/* Champions Deck ids of games deleted here (data/retired.json). The All-Games Champions Deck
   file lists them, and Champions Deck 5.0.2+ removes those matches on import. An id that comes
   back (the same game read again) is taken off the list by the export. */
function retire(deckId) {
  if (!deckId) return;
  const f = path.join(DATA, 'retired.json');
  const j = readJsonFile(f) || { ids: {} };
  j.ids = j.ids || {};
  j.ids[deckId] = new Date().toISOString();
  writeJsonAtomic(f, j);
}

function summary(m) {
  return {
    id: m.id, deckId: m.deckId || null, createdAt: m.createdAt, playedAt: m.playedAt, format: m.format, mode: m.mode, result: m.result,
    opponent: m.opponent && m.opponent.name, teamName: m.teamName, turnCount: m.turnCount,
    you: (m.you && m.you.preview || []).map(p => p.id), opp: (m.opp && m.opp.preview || []).map(p => p.id),
    youBrought: m.you && m.you.brought, oppBrought: m.opp && m.opp.brought,
    youLeads: m.you && m.you.leads, oppLeads: m.opp && m.opp.leads,
    issues: (m.review && m.review.issues || []).filter(i => i.level === 'warn').length,
    confirmed: !!(m.review && m.review.confirmed), source: m.source && m.source.kind,
    sourceFile: (m.source && m.source.file) || null, sourceStart: m.source && m.source.start != null ? m.source.start : null,
    seconds: m.source && m.source.end != null && m.source.start != null ? m.source.end - m.source.start : null,
  };
}

/* ---------- running without a window ----------
   "Champions Match Extract.vbs" starts the server hidden with --auto-exit (2026-10-18, the owner:
   "it keeps that terminal open... is that necessary? I just want the app"). The app pings
   /api/alive every 30 s (a hidden tab still manages one a minute); 3 minutes without an open
   tab and the server stops. After the laptop sleeps the clock jumps, so a long gap between
   checks starts the wait over instead of counting as silence. */
/* 0.5.0, the owner 2026-10-30: "have the app close to the background like in the taskbar overflow".
   With --tray (the .vbs since 0.5.0) it keeps running after its tab closes, with an icon by the
   clock (tools/tray.ps1) to open or quit it; --auto-exit stays for anything else that wants it. */
const TRAY = process.argv.includes('--tray');
const AUTO_EXIT = !TRAY && process.argv.includes('--auto-exit');
let lastSeen = Date.now(), lastCheck = Date.now(), siteWaiting = false;
/* Open app tabs: each pings /api/alive?tab=<id> (every 30 s; a hidden tab may manage only one a
   minute) and says bye when it closes. One unheard of for 150 s counts as gone. */
const appTabs = new Map();
function tabOpen() { const now = Date.now(); for (const [t, at] of appTabs) if (now - at > 150e3) appTabs.delete(t); return appTabs.size > 0; }
function pngOf(w, h) {
  const zlib = require('zlib'), T = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.alloc((w + 1) * h))), chunk('IEND', Buffer.alloc(0))]);
}
const STATE_PNG = { none: pngOf(1, 1), tab: pngOf(2, 1) };
if (AUTO_EXIT) setInterval(() => {
  const now = Date.now();
  if (now - lastCheck > 90e3) lastSeen = now;
  lastCheck = now;
  if (now - lastSeen > 180e3) { console.log('No app tab open for 3 minutes: stopping.'); process.exit(0); }
}, 30e3);

/* ---------- API ---------- */
async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); /* drop 'api' */
  const [what, id, sub] = parts;
  const M = path.join(DATA, 'matches');
  lastSeen = Date.now();

  if (what === 'alive') {
    if (url.searchParams.get('site')) siteWaiting = true;
    const tab = url.searchParams.get('tab'); if (tab) appTabs.set(tab, Date.now());
    return send(res, 200, { ok: true, autoExit: AUTO_EXIT, version: VERSION });
  }
  /* An app tab closing (sendBeacon on pagehide). */
  if (what === 'bye') { const tab = url.searchParams.get('tab'); if (tab) appTabs.delete(tab); return send(res, 200, { ok: true }); }
  /* 0.5.1: what the Extract button in Champions Deck and Meta may know. The owner, 2026-10-30: pressed
     with the app's tab open, it should go to that tab, not open a new one and close the old. A
     website can't read our answers (no-cors) but can read an image's size: 2×1 = running with a
     tab open, 1×1 = running with none. The button then says "already open" instead of opening. */
  if (what === 'state.png') {
    if (url.searchParams.get('site')) siteWaiting = true;
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    return res.end(tabOpen() ? STATE_PNG.tab : STATE_PNG.none);
  }
  /* Settings → Close the app. */
  if (what === 'quit' && req.method === 'POST') { send(res, 200, { ok: true }); setTimeout(() => process.exit(0), 300); return; }
  /* After a folder change: start a fresh copy with the same options (it opens no new tab; the
     page waits for it and reloads), then leave. */
  if (what === 'restart' && req.method === 'POST') {
    send(res, 200, { ok: true });
    server.close();
    setTimeout(() => {
      const args = process.argv.slice(1).filter(a => a !== '--no-open').concat('--no-open');
      require('child_process').spawn(process.execPath, args, { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
      process.exit(0);
    }, 300);
    return;
  }

  if (what === 'config' && req.method === 'GET') {
    return send(res, 200, { dataDir: DATA, exportDir: cfg.exportDir, recordingsDir: cfg.recordingsDir, fellBack: cfg.fellBack || [], exportDirs: EXP, allFiles: {
      deck: path.join(EXP.root, exportsLib.ALL.deck), game: path.join(EXP.root, exportsLib.ALL.game) }, appDir: ROOT, deckBackup: cfg.deckBackup, builderHtml: cfg.builderHtml, port: cfg.port, configFile: config.FILE,
      version: VERSION, latest: LATEST, installed: !!config.INSTALL, tray: TRAY, autoExit: AUTO_EXIT, teamsFrom: cfg.teamsFrom === 'drive' ? 'drive' : 'file', pending: PENDING });
  }

  /* Change one setting from the Settings page, saved to config.json. The data, export and
     recordings folders take effect after a restart (they are fixed while the server runs);
     the teams source at once.
       POST {key, pick: true}  opens the Windows picker on this computer
       POST {key, value}       sets it directly */
  if (what === 'setting' && req.method === 'POST') {
    const b = await readJson(req) || {};
    const FOLDERS = { dataDir: 'Choose where Match Extract keeps your games', exportDir: 'Choose where the exports go (the Champions Deck file and the game logs)', recordingsDir: 'Choose your main recordings folder' };
    let v = b.value;
    if (FOLDERS[b.key]) {
      if (b.pick) v = await pickFolder(FOLDERS[b.key], true);
      if (!v) return send(res, 200, { changed: false });
      v = path.resolve(String(v));
      fs.mkdirSync(v, { recursive: true });
      PENDING[b.key] = v;
    } else if (b.key === 'deckBackup') {
      if (b.pick) v = await pickFile();
      if (!v) return send(res, 200, { changed: false });
      v = path.resolve(String(v));
      if (!fs.existsSync(v)) return send(res, 400, { error: 'no such file: ' + v });
      cfg.deckBackup = v; cfg.teamsFrom = 'file';
      saveSetting('teamsFrom', 'file');
    } else if (b.key === 'teamsFrom') {
      v = v === 'drive' ? 'drive' : 'file';
      cfg.teamsFrom = v;
    } else return send(res, 400, { error: 'not a setting: ' + b.key });
    saveSetting(b.key, v);
    syncExports();
    return send(res, 200, { changed: true, key: b.key, value: v, restart: !!FOLDERS[b.key] });
  }

  /* The newest Champions Deck save from Google Drive, fetched by the page (it holds the Google
     sign-in) and kept here as the teams source. */
  if (what === 'deck-drive' && req.method === 'POST') {
    const b = await readJson(req);
    if (!b || !b.save || !(b.save.state || b.save.teams)) return send(res, 400, { error: 'not a Champions Deck save' });
    writeJsonAtomic(DRIVE_DECK, { ...b.save, fromDrive: { name: b.name || '', n: b.n || null, savedAt: b.savedAt || null, fetchedAt: new Date().toISOString() } });
    syncExports();
    return send(res, 200, { ok: true });
  }

  /* Your saved teams and sets (read-only): from the Champions Deck backup file, or the cached
     Google Drive save. */
  if (what === 'deck' && req.method === 'GET') {
    const file = deckFile(), from = cfg.teamsFrom === 'drive' ? 'drive' : 'file';
    if (!file || !fs.existsSync(file)) return send(res, 200, { ok: false, reason: 'not-found', path: file, from });
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      const st = j.state || {};
      const sets = {};
      for (const [sid, s] of Object.entries(st.sets || {})) if (s && s.cur) sets[sid] = { moves: s.cur.moves || [], item: s.cur.item || '', ability: s.cur.ability || '' };
      return send(res, 200, { ok: true, from, path: file, drive: j.fromDrive || null, savedAt: j.createdAt, teams: st.teams || [], team: st.team || [], teamName: st._teamName || '', sets, box: st.box || [] });
    } catch (e) { return send(res, 200, { ok: false, reason: e.message, path: file, from }); }
  }

  if (what === 'matches') {
    if (!id && req.method === 'GET') {
      const list = [];
      for (const f of fs.readdirSync(M)) if (f.endsWith('.json')) { const m = readJsonFile(path.join(M, f)); if (m) list.push(summary(m)); }
      list.sort((a, b) => String(b.playedAt || b.createdAt).localeCompare(String(a.playedAt || a.createdAt)));
      return send(res, 200, list);
    }
    if (!safeId(id)) return send(res, 400, { error: 'bad id' });
    const file = path.join(M, id + '.json');
    if (!sub && req.method === 'GET') return fs.existsSync(file) ? send(res, 200, fs.readFileSync(file)) : send(res, 404, { error: 'not found' });
    if (!sub && req.method === 'PUT') {
      const m = await readJson(req);
      if (!m || m.id !== id) return send(res, 400, { error: 'id mismatch' });
      /* ?fresh=1: a new extraction of a game already saved (same recording, same start time).
         The earlier version, with any edits, goes to trash instead of being overwritten.
         Only the same game may replace it: a read of the same file, or a game that started at
         the same time (within 30 s) read from another file, such as the whole session after its
         cut pieces. A different game with the same id is refused, so it can never silently
         take the saved game's place (2026-10-03, seven cut pieces of one recording replacing
         each other). The page gives such a game its own id before saving; this is the backstop. */
      if (url.searchParams.get('fresh') && fs.existsSync(file)) {
        const old = readJsonFile(file);
        const oldFile = old && old.source && old.source.file, newFile = m.source && m.source.file;
        const sameGame = old && old.playedAt && m.playedAt && Math.abs(Date.parse(old.playedAt) - Date.parse(m.playedAt)) < 30e3;
        if (oldFile && newFile && oldFile !== newFile && !sameGame) return send(res, 409, { error: `id ${id} is taken by a game from ${oldFile}` });
        const stamp = stampNow();
        fs.renameSync(file, path.join(DATA, 'trash', `${id}_replaced-${stamp}.json`));
      }
      m.savedAt = new Date().toISOString();
      writeJsonAtomic(file, m);
      syncExports();
      return send(res, 200, { ok: true, savedAt: m.savedAt, file });
    }
    if (!sub && req.method === 'DELETE') {
      /* Moved to trash, never destroyed. Its Champions Deck id is retired, so the next import of
         the All-Games file there removes it too (unless it was edited there). */
      const stamp = 'deleted-' + stampNow();
      if (fs.existsSync(file)) { const old = readJsonFile(file); retire(old && (old.deckId || 'b' + old.id)); }
      if (fs.existsSync(file)) fs.renameSync(file, path.join(DATA, 'trash', `${id}.${stamp}.json`));
      const dir = path.join(M, id);
      if (fs.existsSync(dir)) fs.renameSync(dir, path.join(DATA, 'trash', `${id}.${stamp}`));
      syncExports();
      return send(res, 200, { ok: true });
    }
    /* POST /api/matches/<id>/asset {name, dataUrl} -> stored image, returns its URL */
    if (sub === 'asset' && req.method === 'POST') {
      const b = await readJson(req);
      const img = dataUrlToBuffer(b && b.dataUrl);
      const name = b && /^[A-Za-z0-9_.-]{1,80}$/.test(b.name) ? b.name.replace(/\.[a-z]+$/i, '') : null;
      if (!img || !name) return send(res, 400, { error: 'need name and image dataUrl' });
      const dir = path.join(M, id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${name}.${img.ext}`), img.buf);
      return send(res, 200, { url: `/userdata/matches/${id}/${name}.${img.ext}` });
    }
  }

  /* Learned icon library. GET -> {species: [urls]}; POST {species, dataUrl} adds one. */
  if (what === 'icons') {
    const I = path.join(DATA, 'icons');
    if (req.method === 'GET') {
      const lib = {};
      for (const sp of fs.readdirSync(I)) {
        const d = path.join(I, sp);
        if (!fs.statSync(d).isDirectory()) continue;
        lib[sp] = fs.readdirSync(d).filter(f => /\.(png|jpg|webp)$/.test(f)).map(f => `/userdata/icons/${sp}/${f}`);
      }
      return send(res, 200, lib);
    }
    if (req.method === 'POST') {
      const b = await readJson(req);
      const img = dataUrlToBuffer(b && b.dataUrl);
      if (!img || !safeId(b.species)) return send(res, 400, { error: 'need species and image dataUrl' });
      const d = path.join(I, b.species);
      fs.mkdirSync(d, { recursive: true });
      const hash = crypto.createHash('sha1').update(img.buf).digest('hex').slice(0, 12);
      const f = path.join(d, `${hash}.${img.ext}`);
      const existed = fs.existsSync(f);
      if (!existed) fs.writeFileSync(f, img.buf);
      /* Cap per species so the library stays fast to load; oldest go to trash. */
      const files = fs.readdirSync(d).map(x => ({ x, t: fs.statSync(path.join(d, x)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const old of files.slice(12)) fs.renameSync(path.join(d, old.x), path.join(DATA, 'trash', `icon-${b.species}-${old.x}`));
      return send(res, 200, { ok: true, url: `/userdata/icons/${b.species}/${hash}.${img.ext}`, existed });
    }
    if (req.method === 'DELETE' && safeId(id) && sub && /^[a-f0-9]{12}\.(png|jpg|webp)$/.test(sub)) {
      const f = path.join(I, id, sub);
      if (fs.existsSync(f)) fs.renameSync(f, path.join(DATA, 'trash', `icon-${id}-${sub}`));
      return send(res, 200, { ok: true });
    }
  }

  /* Open Explorer at a file or folder the app writes to. */
  if (what === 'reveal' && req.method === 'POST') {
    const b = await readJson(req);
    const p = path.resolve(String(b && b.path || DATA));
    if (![DATA, cfg.exportDir, cfg.recordingsDir, ...cfg.moreRecordings].some(d => within(d, p))) return send(res, 400, { error: 'outside the app folders' });
    fs.mkdirSync(fs.existsSync(p) ? path.dirname(p) : p, { recursive: true });
    exec(fs.existsSync(p) && fs.statSync(p).isFile() ? `explorer /select,"${p}"` : `explorer "${p}"`);
    return send(res, 200, { ok: true });
  }

  /* Recordings in your recordings folder(s), newest first, each marked if a saved game was
     already read from it, with its games' results (W/L/? in play order) so the list shows what a
     recording gave without opening it. */
  if (what === 'recordings' && req.method === 'GET') {
    const read = new Set(), games = new Map();
    for (const f of fs.readdirSync(M)) if (f.endsWith('.json')) {
      const m = readJsonFile(path.join(M, f));
      if (!m || !m.source || !m.source.file) continue;
      read.add(m.source.file);
      const g = games.get(m.source.file) || [];
      g.push({ at: m.playedAt || '', r: m.result === 'win' ? 'W' : m.result === 'loss' ? 'L' : '?', id: m.id });
      games.set(m.source.file, g);
    }
    const dirs = [[cfg.recordingsDir, '/recordings/'], ...cfg.moreRecordings.map((d, i) => [d, `/recordings-${i + 1}/`])];
    const list = [];
    for (const [dir, url] of dirs) {
      let files = [];
      try { files = fs.readdirSync(dir); } catch { }
      for (const f of files) {
        if (!/\.(mp4|mov|m4v|webm|mkv)$/i.test(f)) continue;
        const st = fs.statSync(path.join(dir, f));
        /* When it was recorded: from the name (iPhone: ScreenRecording_09-28-2026 06-37-32,
           plus a cut piece's offset), else the file's time. Syncing (A file-sync folder) resets file
           times, the name doesn't. */
        const when = UTIL.recordingStart(f) || st.mtime;
        const g = (games.get(f) || []).sort((a, b) => a.at.localeCompare(b.at));
        list.push({ name: f, dir, url: url + encodeURIComponent(f), size: st.size, modified: when.toISOString(), read: read.has(f),
          results: g.map(x => x.r).join(''), gameIds: g.map(x => x.id) });
      }
    }
    list.sort((a, b) => b.modified.localeCompare(a.modified));
    return send(res, 200, list);
  }

  /* The folders recordings are listed from: the recordings folder (always), plus any added
     here. Added folders are saved to config.json (moreRecordings), nothing else in it changes.
       GET                    -> [{path, label, main}]
       POST {pick: true}      -> opens the Windows folder picker on this computer
       POST {path}            -> adds that folder
       DELETE {path}          -> stops listing it (the folder itself is untouched) */
  if (what === 'recording-folders') {
    const list = () => [{ path: cfg.recordingsDir, label: 'Recordings folder', main: true },
      ...cfg.moreRecordings.map(p => ({ path: p, label: p.split(/[\\/]/).filter(Boolean).slice(-2).join('\\'), main: false }))];
    const persist = () => {
      let user = {};
      try { user = JSON.parse(fs.readFileSync(config.FILE, 'utf8').replace(/^﻿/, '')); } catch { }
      user.moreRecordings = cfg.moreRecordings.slice();
      fs.writeFileSync(config.FILE, JSON.stringify(user, null, 2) + '\n');
    };
    if (req.method === 'GET') return send(res, 200, list());
    const b = await readJson(req) || {};
    if (req.method === 'POST') {
      let p = b.path ? String(b.path) : null;
      if (b.pick) p = await pickFolder();
      if (!p) return send(res, 200, { added: null, folders: list() });
      p = path.resolve(p);
      if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) return send(res, 400, { error: 'no such folder: ' + p });
      if (path.resolve(cfg.recordingsDir) !== p && !cfg.moreRecordings.some(d => path.resolve(d) === p)) { cfg.moreRecordings.push(p); persist(); }
      return send(res, 200, { added: p, folders: list() });
    }
    if (req.method === 'DELETE') {
      const p = path.resolve(String(b.path || ''));
      cfg.moreRecordings = cfg.moreRecordings.filter(d => path.resolve(d) !== p);
      persist();
      return send(res, 200, { folders: list() });
    }
  }

  /* Diagnostics from the page (which decoder a run used, and why): one dated file per day in
     the project's logs/ folder, so a run that went wrong can be explained afterwards. */
  if (what === 'log' && req.method === 'POST') {
    const b = await readJson(req);
    const f = path.join(DATA, 'logs', stampNow().slice(0, 10) + '.log');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, JSON.stringify({ at: new Date().toISOString(), ...(b || {}) }).slice(0, 20000) + '\n');
    return send(res, 200, { ok: true });
  }
  if (what === 'profiles' || what === 'settings') {
    const f = path.join(DATA, what + '.json');
    if (req.method === 'GET') return send(res, 200, readJsonFile(f, {}));
    if (req.method === 'PUT') { writeJsonAtomic(f, await readJson(req) || {}); return send(res, 200, { ok: true }); }
  }

  return send(res, 404, { error: 'no such endpoint' });
}

/* ---------- static ---------- */
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  for (const [prefix, base] of mountsNow()) {
    if (!p.startsWith(prefix)) continue;
    const file = path.join(base, p.slice(prefix.length));
    if (!within(base, file)) return send(res, 403, { error: 'forbidden' });
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) continue;
    const size = fs.statSync(file).size;
    const headers = {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': prefix === '/vendor/lang/' || prefix === '/vendor/core/' ? 'max-age=86400' : 'no-cache',
      'Accept-Ranges': 'bytes',
    };
    /* Range requests, so a video served from here can be seeked without downloading it all. */
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      let start = range[1] ? +range[1] : size - +range[2];
      let end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
      if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': size });
    return fs.createReadStream(file).pipe(res);
  }
  send(res, 404, 'Not found', 'text/plain');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    /* /replay/<game id>: the game as a Showdown replay page (app/js/core/showdown.js). */
    const rp = /^\/replay\/([^/]+)$/.exec(url.pathname);
    if (rp) {
      const id = decodeURIComponent(rp[1]);
      const file = path.join(DATA, 'matches', id + '.json');
      if (!safeId(id) || !fs.existsSync(file)) return send(res, 404, 'No such game', 'text/plain');
      const C = require('./tools/core').core();
      return send(res, 200, C.toShowdownReplay(JSON.parse(fs.readFileSync(file, 'utf8'))), 'text/html; charset=utf-8');
    }
    return serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

server.listen(cfg.port, '127.0.0.1', () => {
  const u = `http://localhost:${cfg.port}/`;
  console.log(`Champions Match Extract running at ${u}`);
  console.log(`Data folder: ${DATA}`);
  console.log(`Exports (kept up to date automatically): ${cfg.exportDir}`);
  console.log(`Recordings: ${cfg.recordingsDir}`);
  if (cfg.fellBack) console.log(`(config.json named folders that don't exist on this computer: ${cfg.fellBack.join(', ')}; using the app's own folders instead.)`);
  console.log(TRAY ? 'Runs in the background: its icon by the clock opens or quits it.' : AUTO_EXIT ? 'Stops by itself 3 minutes after the app\'s tab is closed.' : 'Close this window (or press Ctrl+C) to stop.');
  if (TRAY) startTray();
  /* 0.4.1: the Extract button's card checks /api/alive?site=1 while the owner opens the app, then its
     Next opens the tab. A check in the first 3 s means that card is waiting, so no tab of our own. */
  if (cfg.openBrowser && !process.argv.includes('--no-open')) setTimeout(() => { if (!siteWaiting) exec(`start "" "${u}"`); }, 3000);
  setTimeout(checkSite, 3000);
  setInterval(checkSite, 6 * 3600e3).unref();
});
/* The tray icon: Windows PowerShell with WinForms, which every Windows has, so nothing to
   install. Hidden; it leaves by itself when this process ends. The first time it says where
   the app went (a marker beside config.json). */
function startTray() {
  if (process.platform !== 'win32') return;
  const ps1 = path.join(ROOT, 'tools', 'tray.ps1');
  const icon = [path.join(ROOT, 'icon.ico'), path.join(ROOT, 'installer', 'icon.ico')].find(f => fs.existsSync(f)) || '';
  const mark = path.join(config.BASE, '.tray-intro');
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-WindowStyle', 'Hidden', '-File', ps1,
    '-Port', String(cfg.port), '-NodePid', String(process.pid), '-Icon', icon];
  if (!fs.existsSync(mark)) { args.push('-Intro'); try { fs.writeFileSync(mark, new Date().toISOString() + '\n'); } catch { } }
  try { require('child_process').spawn('powershell.exe', args, { cwd: ROOT, stdio: 'ignore', windowsHide: true }).on('error', e => console.error('tray:', e.message)); }
  catch (e) { console.error('tray:', e.message); }
}
server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    /* Opened again (the shortcut, or the Extract button's link) while it runs: open a tab on
       the running one and leave. */
    console.log(`Port ${cfg.port} is busy - the app is probably already running. Opening it.`);
    if (cfg.openBrowser && !process.argv.includes('--no-open')) exec(`start "" "http://localhost:${cfg.port}/"`, () => process.exit(0));
    else process.exit(0);
  } else console.error(e);
});
