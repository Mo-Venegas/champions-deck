/* Champions Match Extract on the web (v7, 2026-12-05). This service worker answers the requests the
   app makes to its laptop server (server.js), from this browser's own storage (IndexedDB), so the same
   app runs from the website with nothing installed. Contract: plans/extract-web-api.md.
   What it keeps: games (matches), their pictures and learned icons (assets), screen layouts, the
   Champions Deck save used for your teams, and a trash for everything deleted or replaced: nothing is
   ever destroyed, as on the laptop. Windows-only requests (folders, Explorer, quit) answer harmlessly. */
'use strict';
const CORE = ['util', 'lexicon', 'messages', 'model', 'export', 'reads', 'transfer', 'showdown', 'showdown-import'];
importScripts(...CORE.map(f => `js/core/${f}.js`));
const CME = self.CME;
const VERSION = '1.3.2-web';
/* 0.8.1: web/build.mjs writes a hash of every other file it built here, so each release gets its own file cache */
const BUILD = 'dev';
const FILES = 'cme-files-' + BUILD;
const READER_VERSION = CME.READER_VERSION || 10;

self.addEventListener('install', e => self.skipWaiting());
/* the file caches of earlier releases are only copies of files on the site: they go when a new release starts */
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cme-files-') && k !== FILES).map(k => caches.delete(k)))).catch(() => { }).then(() => self.clients.claim()).then(() => writeLink()).catch(() => { })));

/* ---------- IndexedDB ---------- */
const STORES = ['matches', 'assets', 'kv', 'trash'];
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok, no) => {
    const r = indexedDB.open('cme-web', 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  return dbp;
}
const done = rq => new Promise((ok, no) => { rq.onsuccess = () => ok(rq.result); rq.onerror = () => no(rq.error); });
async function tx(stores, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(stores, mode);
    let out;
    Promise.resolve(fn(Object.fromEntries([].concat(stores).map(s => [s, t.objectStore(s)])))).then(v => { out = v; }, no);
    t.oncomplete = () => { ok(out); if (mode === 'readwrite' && [].concat(stores).includes('matches')) bumpGen(); }; t.onerror = () => no(t.error); t.onabort = () => no(t.error);
  });
}
/* 0.8.1 (The owner, 2026-12-07: "loads a bit slow"): All games read every full game (raw reads included) on each visit,
   about 0.7 s for 53 games. The list is now kept in kv with a counter that every write to the games raises, so it is
   rebuilt only after a game changes. */
let genP = Promise.resolve();
function bumpGen() { const p = tx('kv', 'readwrite', async o => { const g = (await done(o.kv.get('matchesGen'))) || 0; o.kv.put(g + 1, 'matchesGen'); }).catch(() => { }); genP = genP.then(() => p); p.then(linkSoon); }
async function savedList() {
  const [g, c] = await Promise.all([kvGet('matchesGen', 0), kvGet('matchSummaries', null)]);
  return c && c.gen === g && c.rv === READER_VERSION && c.v === VERSION && Array.isArray(c.list) ? c.list : null;
}
const get = (s, k) => tx(s, 'readonly', o => done(o[s].get(k)));
const put = (s, k, v) => tx(s, 'readwrite', o => done(o[s].put(v, k)));
const all = s => tx(s, 'readonly', async o => { const [keys, vals] = await Promise.all([done(o[s].getAllKeys()), done(o[s].getAll())]); return keys.map((k, i) => [k, vals[i]]); });
const kvGet = async (k, d) => { const v = await get('kv', k); return v === undefined ? d : v; };

/* ---------- helpers ---------- */
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const safeId = s => /^[A-Za-z0-9_-]{1,80}$/.test(s || '');
const stamp = (d = new Date()) => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
function dataUrlBlob(u) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(u || '');
  if (!m) return null;
  const bin = atob(m[2]), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return { ext: m[1] === 'jpeg' ? 'jpg' : m[1], type: 'image/' + m[1], buf };
}
const sha1 = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-1', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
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
    /* 1.0.0, for Clean up: the recording's length, whether a team screen was read, whether reads are kept (joinable) */
    recDuration: m.source && m.source.duration != null ? m.source.duration : null,
    screen: !!(m.frames && (m.frames.preview || m.frames.standby)), joinable: !!(m.raw && m.source && m.source.kind === 'video'),
    joined: m.source && m.source.joined ? m.source.joined.length : 0,
  };
}

/* ---------- the reader's own data, and re-reading old games (server.js rereadOld) ---------- */
let lexReady = null;
function lexicon() {
  if (!lexReady) lexReady = fetch('data/lexicon.json').then(r => r.json()).then(j => { CME.lexicon = new CME.Lexicon(j); }).catch(() => { lexReady = null; });
  return lexReady;
}
function rebuild(m) {
  const builder = new CME.MatchBuilder(CME.lexicon);
  const raw = m.raw || {};
  if (Array.isArray(raw.reads) && raw.reads.length && !(raw.messages || []).some(x => x.edited || x.deleted)) raw.messages = CME.mergeReads(raw.reads, builder.parser);
  const nm = builder.fromRaw(raw, { you: m.you.preview, opp: m.opp.preview }, m, m.overrides);
  for (const k of ['frames', 'createdAt', 'extraction', 'savedAt']) if (m[k] != null) nm[k] = m[k];
  return nm;
}
/* Pieces in play order, each with its reads timed from the start of its own recording. When each recording started
   comes from its name (iPhone and OBS-style names carry it), else from when the game was played; the later pieces'
   reads are moved onto the first piece's clock and the game is built again from all of them. */
function joinGames(ms) {
  const abs = m => { const f = m.source && m.source.file, n = f && CME.recordingStart(f); if (n) return n.getTime();
    const p = Date.parse(m.playedAt || m.createdAt); return isFinite(p) ? p - ((m.source && m.source.start) || 0) * 1000 : 0; };
  ms = ms.slice().sort((a, b) => (Date.parse(a.playedAt || a.createdAt) || 0) - (Date.parse(b.playedAt || b.createdAt) || 0));
  const base = ms[0], t0 = abs(base), raw = JSON.parse(JSON.stringify(base.raw || {}));
  const shift = (v, off) => typeof v === 'number' ? +(v + off).toFixed(2) : v && typeof v === 'object' && typeof v.t === 'number' ? { ...v, t: +(v.t + off).toFixed(2) } : v;
  for (const m of ms.slice(1)) {
    const off = (abs(m) - t0) / 1000, r = m.raw || {};
    for (const [k, v] of Object.entries(r)) {
      if (Array.isArray(v) && (k !== 'picks' || !(raw.picks && raw.picks.length))) raw[k] = (raw[k] || []).concat(v.map(x => shift(x, off)));
      else if (raw[k] == null) raw[k] = v;
    }
  }
  if (Array.isArray(raw.reads) && raw.reads.length) raw.reads.sort((a, b) => a.t - b.t);
  const pv = side => { for (const m of ms) if (m[side] && m[side].preview && m[side].preview.length) return m[side].preview; return []; };
  const builder = new CME.MatchBuilder(CME.lexicon);
  if (Array.isArray(raw.reads) && raw.reads.length && !(raw.messages || []).some(x => x.edited || x.deleted)) raw.messages = CME.mergeReads(raw.reads, builder.parser);
  const nm = builder.fromRaw(raw, { you: pv('you'), opp: pv('opp') }, base, base.overrides);
  for (const k of ['frames', 'createdAt', 'extraction']) if (base[k] != null) nm[k] = base[k];
  const last = ms[ms.length - 1];
  nm.source = { ...(base.source || {}), joined: ms.map(m => ({ id: m.id, file: m.source && m.source.file || null })),
    end: ((abs(last) - t0) / 1000) + ((last.source && last.source.end) || 0) };
  return nm;
}
let reread = null;
function rereadOld() {
  if (!reread) reread = (async () => {
    if (await savedList()) return;   /* listed since the last change at this reader version: nothing old is left */
    await lexicon();
    if (!CME.lexicon) return;
    for (const [id, m] of await all('matches')) {
      if (!m || !m.raw || (m.readerVersion || 0) >= READER_VERSION) continue;
      try { await put('matches', id, rebuild(m)); } catch (e) { /* kept as it was */ }
    }
  })();
  return reread;
}

/* ---------- your teams: from the Champions Deck in this browser, Google Drive or a backup file ---------- */
async function deckView() {
  const from = await kvGet('teamsFrom', 'drive');
  const j = await kvGet(from === 'drive' ? 'deckDrive' : from === 'browser' ? 'deckBrowser' : 'deckFile', null);
  const path = from === 'drive' ? 'Google Drive' : from === 'browser' ? 'Champions Deck in this browser' : await kvGet('deckFileName', '');
  if (!j) return { ok: false, reason: 'not-found', path, from };
  const st = j.state || {}, sets = {};
  for (const [sid, s] of Object.entries(st.sets || {})) if (s && s.cur) sets[sid] = { moves: s.cur.moves || [], item: s.cur.item || '', ability: s.cur.ability || '' };
  return { ok: true, from, path, drive: j.fromDrive || null, browser: j.fromBrowser || null, savedAt: j.createdAt, teams: st.teams || [], team: st.team || [], teamName: st._teamName || '', sets, box: st.box || [] };
}

/* ---------- the link to Champions Deck (0.9.0) ----------
   The owner, 2026-12-08: "can you make this automatic both for connecting the apps and the data they have and use and
   generate like these extracted games?" After any change to the games, the Deck-ready games file (the same one
   Export → All games for Champions Deck makes) is written to IndexedDB 'cd-link' on this site. Champions Deck, on the
   same site in the same browser, reads it when it starts and whenever its window comes back to the front, and merges
   the games into Battles (never removing one; your edits there win). Games made from Deck records are left out: they
   came from the Deck. */
function linkDb() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('cd-link', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function deckFileNow() {
  await lexicon();
  const d = await deckView().catch(() => null); CME.deckTeams = d && d.ok ? d.teams || [] : [];
  /* 1.0.0 (The owner, 2026-12-08: breaks in the stream "made tiny video files that don't register but they still like made games
     of the one Pokemon it saw"): a game with no result read is not a finished game, and the Deck has no "unknown" (it
     filed them as wins). It goes to the Deck once it has a result (read, or set by hand on the game). */
  const ms = (await all('matches')).map(([, m]) => m).filter(m => m && m.id && m.result && !(m.source && m.source.kind === 'champions-deck'));
  ms.sort((a, b) => (Date.parse(a.playedAt || a.createdAt) || 0) - (Date.parse(b.playedAt || b.createdAt) || 0));
  const f = CME.toDeckExport(ms);
  const ret = await kvGet('retired', null); if (ret && ret.ids) f.retired = Object.keys(ret.ids);
  /* games Clean up removed: the Deck removes its copies too, if it hasn't changed them since (CDMerge.cleaned) */
  if (ret && ret.cleaned) f.cleaned = { ...ret.cleaned };
  /* 1.1.0: games put back from Recently deleted: the Deck takes them back even over its own deletion, when put back later */
  if (ret && ret.back) f.restored = { ...ret.back };
  return f;
}
async function writeLink() {
  const gen = await kvGet('matchesGen', 0);
  const d = await linkDb();
  const old = await new Promise(ok => { const r = d.transaction('kv').objectStore('kv').get('extract'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
  if (old && old.gen === gen && old.v === VERSION) { d.close(); return old; }
  const file = await deckFileNow();
  const v = { gen, v: VERSION, at: new Date().toISOString(), n: file.battles.length, file };
  await new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, 'extract'); t.oncomplete = ok; t.onerror = () => no(t.error); });
  d.close();
  return v;
}
let linkP = null;
function linkSoon() {
  if (!linkP) linkP = new Promise(ok => setTimeout(ok, 1200)).then(() => { linkP = null; return writeLink(); }).catch(e => { linkP = null; console.warn('cd-link', e); });
  return linkP;
}

/* ---------- the API ---------- */
async function api(req, url) {
  const [what, id, sub] = url.pathname.split('/').filter(Boolean).slice(1);
  const body = async () => { try { return await req.json(); } catch { return null; } };

  if (what === 'alive' || what === 'bye') return json(200, { ok: true, autoExit: false, version: VERSION });
  if (what === 'state.png') return new Response(null, { status: 204 });
  if (what === 'quit' || what === 'restart' || what === 'reveal') return json(200, { ok: true, web: true });
  if (what === 'log') { try { console.debug('cme log', await body()); } catch { } return json(200, { ok: true }); }

  /* 1.1.0: Recently deleted. The owner, 2026-12-11: "figure and build a way to delete stuff if the Google Drive connection is meant
     to protect from things being deleted". Deleting already travels (a deletion newer than the game's last save wins on
     every browser); this lists what was deleted, here or from another browser, and Put back saves the game again, which
     is newer than the deletion, so it comes back everywhere, Champions Deck included. */
  if (what === 'trash' && !id && req.method === 'GET') {
    const rows = [];
    for (const [k, v] of await all('trash')) {
      if (!v || !v.value || !['deleted', 'deleted-elsewhere'].includes(v.kind)) continue;
      const m = v.value; if (!m.id) continue;
      rows.push({ key: k, at: v.at, kind: v.kind, id: m.id, opponent: (m.opponent && m.opponent.name) || '', result: m.result || '', playedAt: m.playedAt || m.createdAt || '', turns: m.turnCount || 0,
        you: (m.you && m.you.brought) || [], opp: (m.opp && m.opp.brought) || [], live: false });
    }
    rows.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    const live = new Set((await all('matches')).map(([k]) => k));
    for (const r of rows) r.live = live.has(r.id);
    return json(200, rows.slice(0, 150));
  }
  if (what === 'trash' && id === 'restore' && req.method === 'POST') {
    const b = await body() || {}; const key = String(b.key || '');
    let back = null;
    await tx(['matches', 'assets', 'trash', 'kv'], 'readwrite', async o => {
      const t = await done(o.trash.get(key)); if (!t || !t.value || !t.value.id) return;
      const m = t.value, now = new Date().toISOString(), suffix = key.slice(key.indexOf('.', m.id.length));
      const cur = await done(o.matches.get(m.id));
      if (cur) o.trash.put({ at: now, kind: 'replaced', value: cur }, `${m.id}_replaced-${stamp()}`);
      m.savedAt = now; o.matches.put(m, m.id); o.trash.delete(key);
      /* its pictures, deleted with it under the same stamp */
      const pk = await done(o.trash.getAllKeys(IDBKeyRange.bound(`matches/${m.id}/`, `matches/${m.id}/\uffff`)));
      for (const k of pk) if (k.endsWith(suffix)) { const a = await done(o.trash.get(k)); if (a && a.key && a.value) o.assets.put(a.value, a.key); o.trash.delete(k); }
      const dk = m.deckId || 'b' + m.id, ret = (await done(o.kv.get('retired'))) || { ids: {} };
      delete ret.ids[dk]; if (ret.cleaned) delete ret.cleaned[dk];
      (ret.back = ret.back || {})[dk] = now; o.kv.put(ret, 'retired');
      back = { id: m.id, savedAt: now };
    });
    return back ? json(200, { ok: true, ...back }) : json(404, { error: 'not in trash any more' });
  }

  if (what === 'config') {
    return json(200, { web: true, dataDir: 'this browser', exportDir: 'your Downloads', recordingsDir: 'files you add', fellBack: [],
      exportDirs: { root: '', games: '', replay: '' }, allFiles: { deck: '', game: '' }, appDir: '', deckBackup: await kvGet('deckFileName', ''),
      builderHtml: '', port: 0, configFile: 'this browser', version: VERSION, latest: null, installed: false, tray: false, autoExit: false,
      teamsFrom: await kvGet('teamsFrom', 'drive'), pending: {} });
  }
  if (what === 'setting' && req.method === 'POST') {
    const b = await body() || {};
    if (b.key === 'teamsFrom') { const v = ['drive', 'browser'].includes(b.value) ? b.value : 'file'; await put('kv', 'teamsFrom', v); await put('kv', 'teamsFromSet', true); return json(200, { changed: true, key: b.key, value: v, restart: false }); }
    if (b.key === 'deckBackup' && b.save) { await put('kv', 'deckFile', b.save); await put('kv', 'deckFileName', b.name || 'backup file'); await put('kv', 'teamsFrom', 'file');
      return json(200, { changed: true, key: b.key, value: b.name || 'backup file', restart: false }); }
    return json(200, { changed: false, web: true });
  }
  if (what === 'deck-drive' && req.method === 'POST') {
    const b = await body();
    if (!b || !b.save || !(b.save.state || b.save.teams)) return json(400, { error: 'not a Champions Deck save' });
    await put('kv', 'deckDrive', { ...b.save, fromDrive: { name: b.name || '', n: b.n || null, savedAt: b.savedAt || null, fetchedAt: new Date().toISOString() } });
    return json(200, { ok: true });
  }
  /* 0.9.0: the Champions Deck open in this same browser hands its save over (the page reads it on start) */
  if (what === 'deck-browser' && req.method === 'POST') {
    const b = await body();
    if (!b || !b.save || !b.save.state) return json(400, { error: 'not a Champions Deck save' });
    await put('kv', 'deckBrowser', { ...b.save, fromBrowser: { at: b.at || null, fetchedAt: new Date().toISOString() } });
    /* once, when it first arrives: your teams come from it from now on (Settings can switch back) */
    if (!(await kvGet('teamsFromBrowser', false)) && (b.save.state.teams || []).length) { await put('kv', 'teamsFrom', 'browser'); await put('kv', 'teamsFromBrowser', true); }
    return json(200, { ok: true, teamsFrom: await kvGet('teamsFrom', 'drive') });
  }
  if (what === 'deck') return json(200, await deckView());

  if (what === 'matches') {
    if (!id && req.method === 'GET') {
      const kept = await savedList(); if (kept) return json(200, kept);
      reread = null; await rereadOld();
      const g = await kvGet('matchesGen', 0);
      const list = (await all('matches')).map(([, m]) => summary(m));
      list.sort((a, b) => String(b.playedAt || b.createdAt).localeCompare(String(a.playedAt || a.createdAt)));
      await put('kv', 'matchSummaries', { gen: g, rv: READER_VERSION, v: VERSION, list }).catch(() => { });
      return json(200, list);
    }
    /* 1.0.0: join pieces of one game (a stream that broke up into several recordings) back into one game */
    if (id === 'join' && req.method === 'POST') {
      const b = await body() || {}, ids = (b.ids || []).filter(safeId);
      if (ids.length < 2) return json(400, { error: 'pick at least two pieces' });
      await lexicon();
      const ms = []; for (const k of ids) { const m = await get('matches', k); if (!m || !m.raw) return json(400, { error: `${k}: no reads kept, can't be joined` }); ms.push(m); }
      const nm = joinGames(ms);
      await tx(['matches', 'trash'], 'readwrite', async o => {
        const old = await done(o.matches.get(nm.id));
        if (old) o.trash.put({ at: new Date().toISOString(), kind: 'replaced', value: old }, `${nm.id}_joined-${stamp()}`);
        nm.savedAt = new Date().toISOString(); o.matches.put(nm, nm.id);
      });
      /* the later pieces: to trash, and off Champions Deck too */
      for (const m of ms.slice(1)) await api(new Request(`${location.origin}/api/matches/${encodeURIComponent(m.id)}?clean=1`, { method: 'DELETE' }), new URL(`${location.origin}/api/matches/${encodeURIComponent(m.id)}?clean=1`));
      return json(200, { ok: true, id: nm.id, result: nm.result || null, turns: nm.turnCount || 0 });
    }
    if (!safeId(id)) return json(400, { error: 'bad id' });
    if (!sub && req.method === 'GET') { await rereadOld(); const m = await get('matches', id); return m ? json(200, m) : json(404, { error: 'not found' }); }
    if (!sub && req.method === 'PUT') {
      const m = await body();
      if (!m || m.id !== id) return json(400, { error: 'id mismatch' });
      const fresh = url.searchParams.get('fresh');
      let refused = null;
      await tx(['matches', 'trash'], 'readwrite', async o => {
        const old = await done(o.matches.get(id));
        if (fresh && old) {
          const oldFile = old.source && old.source.file, newFile = m.source && m.source.file;
          const sameGame = old.playedAt && m.playedAt && Math.abs(Date.parse(old.playedAt) - Date.parse(m.playedAt)) < 30e3;
          if (oldFile && newFile && oldFile !== newFile && !sameGame) { refused = `id ${id} is taken by a game from ${oldFile}`; return; }
          o.trash.put({ at: new Date().toISOString(), kind: 'replaced', value: old }, `${id}_replaced-${stamp()}`);
        }
        m.savedAt = new Date().toISOString();
        o.matches.put(m, id);
      });
      /* a game Clean up removed, read or saved again: it is a game again (off the list the Deck removes by) */
      const ret = await kvGet('retired', null), dk = m.deckId || 'b' + m.id;
      if (ret && ((ret.cleaned && ret.cleaned[dk]) || (ret.ids && ret.ids[dk]))) { if (ret.cleaned) delete ret.cleaned[dk]; if (ret.ids) delete ret.ids[dk]; await put('kv', 'retired', ret); }
      if (refused) return json(409, { error: refused });
      return json(200, { ok: true, savedAt: m.savedAt, file: id });
    }
    if (!sub && req.method === 'DELETE') {
      const st = 'deleted-' + stamp();
      await tx(['matches', 'assets', 'trash', 'kv'], 'readwrite', async o => {
        const old = await done(o.matches.get(id));
        if (old) {
          const ret = (await done(o.kv.get('retired'))) || { ids: {} };
          /* 1.1.0: ?elsewhere=<time>: a sync carrying out a deletion made on another computer, at that computer's time */
          const els = url.searchParams.get('elsewhere');
          ret.ids[old.deckId || 'b' + old.id] = els || new Date().toISOString();
          if (url.searchParams.get('clean')) (ret.cleaned = ret.cleaned || {})[old.deckId || 'b' + old.id] = new Date().toISOString();
          o.kv.put(ret, 'retired');
          o.trash.put({ at: new Date().toISOString(), kind: url.searchParams.get('elsewhere') ? 'deleted-elsewhere' : 'deleted', value: old }, `${id}.${st}`);
          o.matches.delete(id);
        }
        const keys = await done(o.assets.getAllKeys(IDBKeyRange.bound(`matches/${id}/`, `matches/${id}/￿`)));
        for (const k of keys) { const v = await done(o.assets.get(k)); o.trash.put({ at: new Date().toISOString(), kind: 'asset', key: k, value: v }, `${k}.${st}`); o.assets.delete(k); }
      });
      return json(200, { ok: true });
    }
    if (sub === 'asset' && req.method === 'POST') {
      const b = await body();
      const img = dataUrlBlob(b && b.dataUrl);
      const name = b && /^[A-Za-z0-9_.-]{1,80}$/.test(b.name) ? b.name.replace(/\.[a-z]+$/i, '') : null;
      if (!img || !name) return json(400, { error: 'need name and image dataUrl' });
      const key = `matches/${id}/${name}.${img.ext}`;
      await put('assets', key, { blob: new Blob([img.buf], { type: img.type }), type: img.type, t: Date.now() });
      return json(200, { url: '/userdata/' + key });
    }
  }

  if (what === 'icons') {
    if (req.method === 'GET') {
      const lib = {};
      for (const [k] of await all('assets')) { const m = /^icons\/([^/]+)\/([^/]+)$/.exec(k); if (m) (lib[m[1]] = lib[m[1]] || []).push('/userdata/' + k); }
      return json(200, lib);
    }
    if (req.method === 'POST') {
      const b = await body();
      const img = dataUrlBlob(b && b.dataUrl);
      if (!img || !safeId(b.species)) return json(400, { error: 'need species and image dataUrl' });
      const hash = await sha1(img.buf), key = `icons/${b.species}/${hash}.${img.ext}`;
      let existed = false;
      await tx(['assets', 'trash'], 'readwrite', async o => {
        existed = !!(await done(o.assets.get(key)));
        if (!existed) o.assets.put({ blob: new Blob([img.buf], { type: img.type }), type: img.type, t: Date.now() }, key);
        /* at most 12 per species, the oldest to trash (server.js does the same) */
        const pre = `icons/${b.species}/`;
        const keys = await done(o.assets.getAllKeys(IDBKeyRange.bound(pre, pre + '￿')));
        const items = [];
        for (const k of keys) items.push({ k, v: k === key && !existed ? { t: Date.now() } : await done(o.assets.get(k)) });
        items.sort((a, c) => (c.v.t || 0) - (a.v.t || 0));
        for (const old of items.slice(12)) { const v = await done(o.assets.get(old.k)); o.trash.put({ at: new Date().toISOString(), kind: 'icon', key: old.k, value: v }, `icon-${b.species}-${old.k.split('/').pop()}`); o.assets.delete(old.k); }
      });
      return json(200, { ok: true, url: '/userdata/' + key, existed });
    }
    if (req.method === 'DELETE' && safeId(id) && sub && /^[a-f0-9]{12}\.(png|jpg|webp)$/.test(sub)) {
      const key = `icons/${id}/${sub}`;
      await tx(['assets', 'trash'], 'readwrite', async o => { const v = await done(o.assets.get(key)); if (v) { o.trash.put({ at: new Date().toISOString(), kind: 'icon', key, value: v }, `icon-${id}-${sub}`); o.assets.delete(key); } });
      return json(200, { ok: true });
    }
  }

  if (what === 'profiles' || what === 'settings') {
    if (req.method === 'GET') return json(200, await kvGet(what, {}));
    if (req.method === 'PUT') { await put('kv', what, (await body()) || {}); return json(200, { ok: true }); }
  }
  /* recordings and folders live in the page on the web (files you add); the laptop's folders don't exist here */
  if (what === 'recordings' || what === 'recording-folders') return req.method === 'GET' ? json(200, []) : json(200, { added: null, folders: [] });

  /* Web only: everything in one file, and back. */
  if (what === 'web-backup' && req.method === 'GET') {
    const out = { kind: 'cme-web-backup', v: 1, at: new Date().toISOString(), version: VERSION, matches: {}, kv: {}, assets: {} };
    for (const [k, v] of await all('matches')) out.matches[k] = v;
    for (const [k, v] of await all('kv')) out.kv[k] = v;
    for (const [k, v] of await all('assets')) out.assets[k] = { type: v.type, t: v.t, data: await blobToDataUrl(v.blob) };
    return json(200, out);
  }
  if (what === 'web-restore' && req.method === 'POST') {
    const b = await body();
    if (!b || b.kind !== 'cme-web-backup') return json(400, { error: 'not a Match Extract web backup' });
    return json(200, { ok: true, ...await mergeIn(b) });
  }

  /* 0.7.0: Google Drive. The page does the Drive part (sync.js); these give it the games exactly as
     stored, with a fingerprint each, and take games from Drive back in by the same rules as Restore. */
  if (what === 'sync') {
    if (id === 'manifest' && req.method === 'GET') {
      await rereadOld();
      const games = [];
      for (const [k, m] of await all('matches')) {
        const text = JSON.stringify(m);
        games.push({ id: k, h: await sha1(new TextEncoder().encode(text)), savedAt: m.savedAt || m.createdAt || null, playedAt: m.playedAt || null,
          opp: (m.opponent && m.opponent.name) || '', result: m.result || '', turns: m.turnCount || 0, deckKey: m.deckId || 'b' + m.id, src: (m.source && m.source.kind) || '',
          pics: [...new Set((text.match(/\/userdata\/[^"\\]+/g) || []).map(u => u.slice(10)))] });
      }
      const assets = await tx('assets', 'readonly', o => done(o.assets.getAllKeys()));
      const st = await syncSettings();
      return json(200, { games, assets, settings: { h: await sha1(new TextEncoder().encode(JSON.stringify(st))) }, lastSync: await kvGet('driveSync', null) });
    }
    if (id === 'game' && req.method === 'GET') {
      const k = url.searchParams.get('id'); const m = safeId(k) && await get('matches', k);
      return m ? new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } }) : json(404, { error: 'not found' });
    }
    if (id === 'status' && req.method === 'GET') {
      /* 1.0.0: what the save indicator says (where the games are saved, and whether that copy is current) */
      let link = null;
      try { const d = await linkDb(); link = await new Promise(ok => { const r = d.transaction('kv').objectStore('kv').get('extract'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); d.close(); } catch { }
      return json(200, { lastSync: await kvGet('driveSync', null), gen: await kvGet('matchesGen', 0), link: link ? { gen: link.gen, at: link.at, n: link.n, v: link.v } : null, linking: !!linkP, held: ((await savedList()) || []).filter(x => !x.result && x.source !== 'champions-deck').length, deckSeen: !!(await kvGet('deckBrowser', null)) });
    }
    /* 0.9.0: the games file for Champions Deck, which Sync also leaves on Drive (extract/for-deck.json) */
    if (id === 'deck-file' && req.method === 'GET') return json(200, await deckFileNow());
    if (id === 'settings' && req.method === 'GET') return json(200, await syncSettings());
    if (id === 'import' && req.method === 'POST') {
      const b = await body();
      if (!b) return json(400, { error: 'nothing to import' });
      return json(200, { ok: true, ...await mergeIn({ matches: b.games || {}, assets: b.assets || {} }, { unretire: true, settings: b.settings || null }) });
    }
    if (id === 'done' && req.method === 'POST') { const b = await body() || {}; await genP; await put('kv', 'driveSync', { at: new Date().toISOString(), saved: b.saved || 0, got: b.got || 0, folder: b.folder || '', gen: await kvGet('matchesGen', 0) }); return json(200, { ok: true }); }
  }
  return json(404, { error: 'no such endpoint' });
}
/* Games (and their pictures, and settings) coming in from a backup or from Google Drive. A game here
   under another name that came from the same Champions Deck record (deckId, or "b" + its id; export.js)
   is replaced too, so nothing doubles (0.6.2). Everything replaced goes to trash. From Drive (unretire),
   a game you chose to bring back is no longer marked deleted; settings merge instead of overwriting. */
async function mergeIn(b, { unretire = false, settings = null } = {}) {
  let n = 0, merged = 0, dropped = 0;
  const deckKey = m => m && (m.deckId || 'b' + m.id);
  const now = await all('matches');
  const here = new Map(now.map(([k, m]) => [deckKey(m), k]));
  /* games here that were made from a Champions Deck record (Import of a Deck file), not read from a recording */
  const copies = now.filter(([, m]) => m && m.source && m.source.kind === 'champions-deck').map(([k, m]) => [k, deckKey(m)]);
  await tx(['matches', 'kv', 'assets', 'trash'], 'readwrite', async o => {
    for (const [k, m] of Object.entries(b.matches || {})) {
      if (!safeId(k) || !m || m.id !== k) continue;
      const twin = here.get(deckKey(m));
      if (twin && twin !== k) {
        const copy = await done(o.matches.get(twin));
        if (copy) { o.trash.put({ at: new Date().toISOString(), kind: 'restored-over', value: copy }, `${twin}_restored-over-${stamp()}`); o.matches.delete(twin); merged++; }
      }
      const old = await done(o.matches.get(k));
      if (old && JSON.stringify(old) !== JSON.stringify(m)) o.trash.put({ at: new Date().toISOString(), kind: 'restored-over', value: old }, `${k}_restored-over-${stamp()}`);
      o.matches.put(m, k); n++;
    }
    /* 0.9.0: this browser's own bookkeeping (where teams come from, the Deck save handed over here, list caches, last sync)
       stays this browser's; a backup from another device doesn't overwrite it */
    const own = ['teamsFrom', 'teamsFromSet', 'teamsFromBrowser', 'deckBrowser', 'matchesGen', 'matchSummaries', 'driveSync'];
    for (const [k, v] of Object.entries(b.kv || {})) if (!own.includes(k)) o.kv.put(v, k);
    if (settings) {
      /* screen layouts: Drive's join these, Drive's winning for a screen both have (the old set goes to trash);
         deleted-game marks: both lists kept */
      if (settings.profiles) { const old = await done(o.kv.get('profiles')); if (old) o.trash.put({ at: new Date().toISOString(), kind: 'settings', key: 'profiles', value: old }, `profiles_from-drive-${stamp()}`); o.kv.put({ ...(old || {}), ...settings.profiles }, 'profiles'); }
      if (settings.retired && settings.retired.ids) { const ret = (await done(o.kv.get('retired'))) || { ids: {} }; o.kv.put(joinRetired(ret, settings.retired), 'retired'); }
    }
    /* after the settings, so Drive's list of deleted games can't re-mark one you just chose to bring back */
    if (unretire) {
      const ret = await done(o.kv.get('retired'));
      if (ret && ret.ids) { for (const m of Object.values(b.matches || {})) if (m) { delete ret.ids[deckKey(m)]; if (ret.cleaned) delete ret.cleaned[deckKey(m)]; } o.kv.put(ret, 'retired'); }
    }
    /* 0.7.0: deleted games stay deleted. A copy here made from a Champions Deck record of a game deleted in
       Match Extract (its Deck id is on the deleted list, which may just have arrived with a backup or from
       Drive) only came back because the Deck still had the record: it goes to trash. */
    const ret = await done(o.kv.get('retired'));
    if (ret && ret.ids) for (const [k, dk] of copies) {
      if (!ret.ids[dk] || (b.matches || {})[k]) continue;
      const m = await done(o.matches.get(k));
      if (m && m.savedAt && m.savedAt > ret.ids[dk]) continue;
      if (m) { o.trash.put({ at: new Date().toISOString(), kind: 'deleted-elsewhere', value: m }, `${k}.deleted-elsewhere-${stamp()}`); o.matches.delete(k); dropped++; }
    }
    for (const [k, a] of Object.entries(b.assets || {})) { const img = dataUrlBlob(a.data); if (img) o.assets.put({ blob: new Blob([img.buf], { type: img.type }), type: img.type, t: a.t || Date.now() }, k); }
  });
  reread = null;
  return { games: n, merged, dropped };
}
/* What of the settings travels with Drive: screen layouts and which games were deleted. Not the
   Champions Deck save (Drive has the Deck's own) or which source your teams come from (per device). */
/* 1.1.0: two browsers' deleted-game lists joined game by game: the later of a deletion and a put back wins (ISO times
   compare as text). The same function is in sync.js (joinSettings), for what is sent to Drive. */
function joinRetired(a, b) {
  a = a || {}; b = b || {};
  const out = { ids: { ...(b.ids || {}) }, cleaned: { ...(b.cleaned || {}) }, back: { ...(b.back || {}) } };
  for (const [k, t] of Object.entries(a.ids || {})) if (!out.ids[k] || t > out.ids[k]) out.ids[k] = t;
  for (const [k, t] of Object.entries(a.cleaned || {})) if (!out.cleaned[k] || t > out.cleaned[k]) out.cleaned[k] = t;
  for (const [k, t] of Object.entries(a.back || {})) if (!out.back[k] || t > out.back[k]) out.back[k] = t;
  for (const [k, t] of Object.entries(out.back)) { if (out.ids[k] && out.ids[k] < t) delete out.ids[k]; if (out.cleaned[k] && out.cleaned[k] < t) delete out.cleaned[k]; }
  for (const [k, t] of Object.entries(out.ids)) if (out.back[k] && out.back[k] < t) delete out.back[k];
  if (!Object.keys(out.cleaned).length) delete out.cleaned; if (!Object.keys(out.back).length) delete out.back;
  return out;
}
async function syncSettings() { return { profiles: await kvGet('profiles', null), retired: await kvGet('retired', null) }; }
function blobToDataUrl(b) {
  return b.arrayBuffer().then(buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return `data:${b.type};base64,${btoa(s)}`; });
}

async function userdata(path) {
  const v = await get('assets', decodeURIComponent(path.replace(/^\/userdata\//, '')));
  return v ? new Response(v.blob, { headers: { 'Content-Type': v.type || 'application/octet-stream', 'Cache-Control': 'no-store' } }) : new Response('not found', { status: 404 });
}
async function replay(path) {
  const id = decodeURIComponent(path.split('/').pop());
  const m = await get('matches', id);
  if (!m) return new Response('No such game', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  await lexicon();
  return new Response(CME.toShowdownReplay(m), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function fromFiles(req) {
  const c = await caches.open(FILES).catch(() => null);
  const hit = c && await c.match(req).catch(() => null);
  if (hit) return hit;
  const r = await fetch(req);
  if (c && r.status === 200) c.put(req, r.clone()).catch(() => { });
  return r;
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (p.startsWith('/extract/replay/')) return e.respondWith(replay(p));
  if (e.request.mode === 'navigate') return;
  /* 0.8.1: the app's own files (code, pictures, the reader's data) come from this release's cache after the first
     visit, instead of asking the site about each of the ~650 files every time */
  if (BUILD !== 'dev' && e.request.method === 'GET' && /^\/extract\/(data|vendor|js|css)\//.test(p)) return e.respondWith(fromFiles(e.request));
  if (p === '/api/fetch' || p === '/api/health') return;           // the site's own Worker
  if (p.startsWith('/api/')) {
    const r = api(e.request, url).catch(err => json(500, { error: String(err && err.message || err) }));
    /* a change to the games: keep the worker alive until the Deck's copy is written (linkSoon, 0.9.0) */
    if (e.request.method !== 'GET') e.waitUntil(r.then(() => new Promise(ok => setTimeout(ok, 100))).then(() => linkP));
    return e.respondWith(r);
  }
  if (p.startsWith('/userdata/')) return e.respondWith(userdata(p));
});
