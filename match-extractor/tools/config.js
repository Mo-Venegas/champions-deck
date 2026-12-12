'use strict';
/* config.json is created on first run with local defaults. Paths may be absolute, or relative
   to the folder config.json is in.
   - A copied or cloned folder keeps config.json and its data next to package.json.
   - An installed copy (the installer writes install.json beside package.json, 2026-10-26) keeps
     them in the folder install.json names (Documents\Champions Match Extract), so updating or
     uninstalling the app never touches settings or games. */
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const INSTALL = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'install.json'), 'utf8').replace(/^﻿/, '')); } catch { return null; } })();
/* CME_HOME (tests): another folder for config.json and the data, so a test never touches the
   real settings. */
const BASE = process.env.CME_HOME || (INSTALL && INSTALL.dataHome ? INSTALL.dataHome : ROOT);
const FILE = path.join(BASE, 'config.json');
const HOME = os.homedir();

const DEFAULTS = {
  port: 5178,
  /* Out of the box everything lives inside the app's own folder, so the folder can be copied
     or shared and just works wherever it is put:
       data/        saved games, learned icons, screen regions, trash, logs, recordings/
       exports/     the all-games files, Individual-Games/ and Showdown-Replays/, kept up to date automatically
     Relative paths are relative to the app folder; config.json can point elsewhere. */
  dataDir: 'data',
  exportDir: 'exports',
  /* Where recordings to read are kept (listed on the New game page). Default: <dataDir>/recordings. */
  recordingsDir: null,
  /* Other folders whose recordings are listed too (e.g. where your phone uploads them). */
  moreRecordings: [],
  /* Team builder HTML the lexicon is built from (species ids must match its battle history).
     "latest" = the newest champions_deck_v*.html in Downloads, so a version bump needs no edit. */
  builderHtml: 'latest',
  /* Your Champions Deck backup (read-only): your saved teams and builds. Optional. */
  deckBackup: '',
  /* Where saved teams come from: "file" (deckBackup) or "drive" (the newest Champions Deck
     save on Google Drive, fetched by the page after you sign in on Settings). */
  teamsFrom: 'file',
  openBrowser: true,
};

function resolve(p) { return p && !path.isAbsolute(p) ? path.join(BASE, p) : p; }

/* Newest champions_deck_v<major>_<minor>_<patch>[_n].html, by version number, from a
   champions-deck folder next to the app folder (where new versions are kept since 4.3.1), a
   folder named in config.json's builderHtml, or Downloads. */
function latestBuilder(extra) {
  const dirs = [extra, path.join(ROOT, '..', 'champions-deck'), path.join(HOME, 'Downloads')].filter(Boolean);
  const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; };
  let best = null, bestV = null;
  for (const dir of dirs) {
    let files = [];
    try { files = fs.readdirSync(dir); } catch { continue; }
    for (const f of files) {
      const m = /^champions_deck_v(\d+(?:_\d+)*)\.html$/i.exec(f);
      if (!m) continue;
      const v = m[1].split('_').map(Number);
      if (!bestV || cmp(v, bestV) > 0) { best = path.join(dir, f); bestV = v; }
    }
  }
  return best;
}

function load() {
  let user = {};
  if (fs.existsSync(FILE)) {
    /* Notepad and PowerShell like to add a byte-order mark; JSON.parse does not. */
    try { user = JSON.parse(fs.readFileSync(FILE, 'utf8').replace(/^﻿/, '')); }
    catch (e) { console.warn(`config.json is not valid JSON (${e.message}); using defaults.`); }
  } else {
    fs.mkdirSync(BASE, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(DEFAULTS, null, 2));
  }
  const cfg = { ...DEFAULTS, ...user };
  /* For testing against a throwaway folder without touching config.json. */
  if (process.env.CME_DATA_DIR) {
    cfg.dataDir = process.env.CME_DATA_DIR;
    /* A throwaway data folder never writes into the real export folder. */
    cfg.exportDir = process.env.CME_EXPORT_DIR || path.join(process.env.CME_DATA_DIR, 'Battle-Exports');
  }
  if (process.env.CME_PORT) cfg.port = +process.env.CME_PORT;
  /* An explicit path that has since been replaced by a newer download falls back to latest. */
  /* builderHtml may also name a folder: the newest Champions Deck in it. */
  const bh = cfg.builderHtml && cfg.builderHtml !== 'latest' ? resolve(cfg.builderHtml) : null;
  if (bh && fs.existsSync(bh) && fs.statSync(bh).isDirectory()) cfg.builderHtml = latestBuilder(bh);
  else if (!bh || !fs.existsSync(bh)) cfg.builderHtml = latestBuilder();
  for (const k of ['dataDir', 'exportDir', 'recordingsDir', 'builderHtml', 'deckBackup']) cfg[k] = resolve(cfg[k]);
  /* A copy of the app taken to another computer may carry a config.json whose folders don't
     exist there (someone else's synced folder): fall back to the folders inside the app. */
  /* "Belongs on this computer" = its nearest existing folder is at least three levels deep
     (C:\Users\you\Something): a folder that just hasn't been created yet is fine, but
     D:\Sync on a computer without that drive is not. */
  const parentExists = p => {
    if (!p) return false;
    let d = p;
    while (!fs.existsSync(d)) { const up = path.dirname(d); if (up === d) return false; d = up; }
    return path.relative(path.parse(d).root, d).split(path.sep).filter(Boolean).length >= 3;
  };
  if (!process.env.CME_DATA_DIR) for (const k of ['dataDir', 'exportDir']) if (!parentExists(cfg[k])) { cfg.fellBack = [...(cfg.fellBack || []), k]; cfg[k] = resolve(DEFAULTS[k]); }
  if (cfg.recordingsDir && !parentExists(cfg.recordingsDir)) cfg.recordingsDir = null;
  cfg.recordingsDir = cfg.recordingsDir || path.join(cfg.dataDir, 'recordings');
  if (cfg.deckBackup && !fs.existsSync(cfg.deckBackup)) cfg.deckBackup = '';
  cfg.moreRecordings = (Array.isArray(cfg.moreRecordings) ? cfg.moreRecordings : []).map(resolve).filter(p => p && fs.existsSync(p));
  return cfg;
}

module.exports = { load, ROOT, BASE, FILE, DEFAULTS, INSTALL };
