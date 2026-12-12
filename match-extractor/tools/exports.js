'use strict';
/* Keeps the export folder in step with the saved games, so there is nothing to remember to
   export. Layout (exportDir in config.json, default exports\ in the app folder):

     All-Games_champions-deck.json                     every game, for Champions Deck → Battles → Import
     All-Games_full-game.md                            every game's full log, oldest first
     Individual-Games/<date>_<RESULT>-vs-<Opponent>_champions-deck.json   one game
     Individual-Games/<date>_<RESULT>-vs-<Opponent>_game.md
     Showdown-Replays/<date>_<RESULT>-vs-<Opponent>_replay.html          open to watch the game

   (Until 2026-10-04 the two kinds sat in Champions-Deck/ and Full-Game/, each with an
   Individual/ folder; the owner: "It's really just one file right?")
   Runs at startup and shortly after any game is saved, changed, imported or deleted. A file is
   only rewritten when its content changed (so a sync app doesn't re-upload everything). Only files
   this app wrote are ever taken away (listed in data/exports-index.json), and they are moved to
   data/trash/exports/, never deleted; a folder this app emptied that way is removed. */
const fs = require('fs');
const path = require('path');

const { core } = require('./core');

const DIRS = { games: 'Individual-Games', replay: 'Showdown-Replays' };
const ALL = { deck: 'All-Games_champions-deck.json', game: 'All-Games_full-game.md' };

function layout(exportDir) {
  return { root: exportDir, games: path.join(exportDir, DIRS.games), replay: path.join(exportDir, DIRS.replay) };
}

function writeIfChanged(file, text) {
  try { if (fs.readFileSync(file, 'utf8') === text) return false; } catch { }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return true;
}

/* A file the app no longer writes goes to the trash (same relative path, under one stamp), and
   the folders it leaves empty go too, up to the export folder itself. */
function retire(file, exportDir, trashDir) {
  const rel = path.relative(exportDir, file);
  const to = path.join(trashDir, rel.startsWith('..') ? path.basename(file) : rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(file, to); } catch { fs.copyFileSync(file, to); fs.unlinkSync(file); }   /* another drive: copy, then remove the original */
  for (let d = path.dirname(file); d.startsWith(exportDir) && d !== exportDir; d = path.dirname(d)) {
    try { if (fs.readdirSync(d).length) break; fs.rmdirSync(d); } catch { break; }
  }
}

function sync({ dataDir, exportDir, deckBackup }) {
  const C = core();
  /* Your Champions Deck teams, so a game bound to one exports in that team's order. */
  try { C.deckTeams = (JSON.parse(fs.readFileSync(deckBackup, 'utf8')).state || {}).teams || []; } catch { C.deckTeams = C.deckTeams || []; }
  const L = layout(exportDir);
  const M = path.join(dataDir, 'matches');
  const matches = [];
  for (const f of fs.existsSync(M) ? fs.readdirSync(M) : []) {
    if (!f.endsWith('.json')) continue;
    try { matches.push(JSON.parse(fs.readFileSync(path.join(M, f), 'utf8'))); } catch { }
  }
  const byTime = (a, b) => (Date.parse(a.playedAt || a.createdAt) || 0) - (Date.parse(b.playedAt || b.createdAt) || 0);
  matches.sort(byTime);
  /* "exported at" = the newest save, so an unchanged set of games gives an unchanged file. */
  const at = matches.reduce((a, m) => (String(m.savedAt || '') > a ? String(m.savedAt) : a), '') || null;

  /* Champions Deck records a result as win or loss only; a game whose result is unknown
     would count as a win there, so it stays out of the Champions Deck files (it still gets
     its full log). Setting the result on the game page brings it in. */
  const decided = matches.filter(m => m.result === 'win' || m.result === 'loss');
  const wrote = [], keep = new Set();
  const put = (file, text) => { keep.add(file); if (writeIfChanged(file, text)) wrote.push(file); };
  const names = new Map();
  for (const m of matches) {
    let base = C.exportBaseName(m);
    /* Two games in the same minute against the same name: number them. */
    for (let k = 2; names.has(base); k++) base = `${C.exportBaseName(m)}-${k}`;
    names.set(base, m.id);
    if (decided.includes(m)) put(path.join(L.games, `${base}_champions-deck.json`), JSON.stringify(C.toDeckExport([m], at), null, 2));
    put(path.join(L.games, `${base}_game.md`), C.toGameFile(m));
    /* A game with no battle read (a Champions Deck import) has nothing to replay. */
    if ((m.turns || []).some(t => t.events && t.events.length)) put(path.join(L.replay, `${base}_replay.html`), C.toShowdownReplay(m));
  }
  /* Games deleted here (data/retired.json, written by the server) are listed as `retired` in
     the All-Games file; Champions Deck 5.0.4+ only counts them (it never deletes a match). */
  const all = C.toDeckExport(decided, at);
  let retired = {};
  try { retired = JSON.parse(fs.readFileSync(path.join(dataDir, 'retired.json'), 'utf8')).ids || {}; } catch { }
  const live = new Set(all.battles.map(b => b.id));
  const gone = Object.keys(retired).filter(id => !live.has(id)).sort();
  if (gone.length) all.retired = gone;
  put(path.join(L.root, ALL.deck), JSON.stringify(all, null, 2));
  put(path.join(L.root, ALL.game), matches.length ? matches.map(m => C.toGameFile(m)).join('\n\n') : '');

  /* Files this app wrote earlier that no longer belong (a game deleted or renamed, or the old
     layout) go to the trash. */
  const idxFile = path.join(dataDir, 'exports-index.json');
  let prev = [];
  try { prev = JSON.parse(fs.readFileSync(idxFile, 'utf8')).files || []; } catch { }
  const stale = prev.filter(f => !keep.has(f) && fs.existsSync(f));
  const trashDir = path.join(dataDir, 'trash', 'exports', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
  const removed = [];
  for (const f of stale) { try { retire(f, exportDir, trashDir); removed.push(f); } catch { } }
  fs.writeFileSync(idxFile, JSON.stringify({ exportDir, files: [...keep].sort() }, null, 1));
  return { games: matches.length, wrote: wrote.length, removed: removed.length, dirs: L };
}

/* Several saves in a row (an import of many games) make one sync. */
function scheduler(opts, log = () => {}) {
  let timer = null;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { const r = sync(opts); if (r.wrote || r.removed) log(`Exports updated: ${r.wrote} written, ${r.removed} moved to trash (${r.games} games)`); }
      catch (e) { log('Exports could not be updated: ' + e.message); }
    }, 800);
  };
}

module.exports = { sync, scheduler, layout, DIRS, ALL };
