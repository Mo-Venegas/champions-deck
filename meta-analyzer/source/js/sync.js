/* ===== Sync: the app keeps itself current, from the browser =====
   Every source is read straight from the page, so the one HTML file is the whole app:
     Limitless Play, championsbattledata, Showdown replays, pkmn.github.io (Smogon's stats)
       allow any origin, a file:// page included;
     standings.limitlessvgc.com and Victory Road do not, so they go through a public relay
       (since 2.3.0 the site's own relay, /api/fetch) - switchable off in Sources.
   What is read is kept in IndexedDB (database championsMeta, store live, one key per source)
   and merged over the data baked into the file. "Save a copy" writes a new file with all of
   it baked in, which is how the app is shared. */
const MX_SYNC = { busy: false, msg: '', cur: '', stop: false };
const MX_HOUR = 3600000, MX_DAY = 86400000;
const MX_PACE = { 'play.limitlesstcg.com': 6200, 'championsbattledata.com': 0, 'replay.pokemonshowdown.com': 300, 'pkmn.github.io': 200, [new URL(CDEnv.site).host]: 150 };
/* 2.3.0: one relay, the site's own (champions-deck Worker, /api/fetch: an allowlist of these sources, a shared
   cached copy, and the last good copy of the index lists when a source is down). Replaces the public relays
   cors.eu.org and allorigins. Absolute, so a saved copy of this file uses it too. */
const MX_RELAY_API = CDEnv.site + '/api/fetch?u=';
const MX_RELAYS = [u => MX_RELAY_API + encodeURIComponent(u)];
const mxHostNext = {};
const mxSleep = ms => new Promise(r => setTimeout(r, ms));

/* ---- storage ---- */
function mxIdb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no IndexedDB'));
    const rq = indexedDB.open('championsMeta', 1);
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore('live'); } catch (e) { mxWarn('idb upgrade', e); } };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
async function mxIdbGet(key) {
  try { const db = await mxIdb(); return await new Promise(res => { const rq = db.transaction('live', 'readonly').objectStore('live').get(key); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => res(null); }); }
  catch (e) { mxWarn('read ' + key, e); return null; }
}
async function mxIdbPut(key, val) {
  try { const db = await mxIdb(); await new Promise((res, rej) => { const tx = db.transaction('live', 'readwrite'); tx.objectStore('live').put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  catch (e) { mxWarn('write ' + key, e); }
}
const MX_STORE_KEYS = ['lp', 'vgc', 'cbd', 'smogon', 'replays', 'vr', 'dex'];
async function mxLoadStored() {
  const out = {};
  for (const k of MX_STORE_KEYS) out[k] = await mxIdbGet(k);
  /* 1.0.0 kept online events under one key. */
  const old = await mxIdbGet('data');
  if (old && !out.lp && old.events) out.lp = { events: old.events, teams: old.teams, matches: old.matches, at: old.at };
  return out;
}

/* ---- network: paced per host, a 429 waits for the window to pass ---- */
async function mxGet(url, { json = true, relay = false } = {}) {
  /* direct first where the source allows it; the site's relay when it doesn't, or when the direct read fails */
  const urls = relay ? MX_RELAYS.map(f => f(url)) : [url, ...MX_RELAYS.map(f => f(url))];
  let lastErr;
  for (const u of urls) {
    const host = new URL(u).host;
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = (mxHostNext[host] || 0) - Date.now();
      if (wait > 0) await mxSleep(wait);
      mxHostNext[host] = Date.now() + (MX_PACE[host] || 300);
      try {
        const r = await fetch(u);
        if (r.status === 429) { MX_SYNC.msg = 'waiting for ' + host; mxPill(); await mxSleep(65000); continue; }
        if (!r.ok) throw new Error(r.status + ' from ' + host);
        return json ? await r.json() : await r.text();
      } catch (e) { lastErr = e; if (/^4\d\d /.test(e.message)) break; await mxSleep(1500 * (attempt + 1)); }
    }
  }
  throw lastErr || new Error('could not read ' + url);
}
/* Fetch a list of URLs a few at a time (sources with no published rate limit). */
async function mxGetMany(urls, n, onEach) {
  let i = 0;
  const worker = async () => { while (i < urls.length && !MX_SYNC.stop) { const k = i++; try { await onEach(await mxGet(urls[k]), k); } catch (e) { /* one miss is not fatal */ } } };
  await Promise.all(Array.from({ length: n }, worker));
}

function mxRegCode() { return String(MX.reg || 'M-C').toLowerCase().replace('-', ''); }
function mxSyncSay(msg) { MX_SYNC.msg = msg; mxPill(); }
/* partial: progress saved mid-run. It keeps the last finished time, so a run cut short (the tab
   closed) is picked up on the next open instead of waiting out the source's interval (1.3.0 fix). */
function mxSyncDone(key, patch, partial = false) {
  const prev = MX.stored[key] || {};
  const s = MX.stored[key] = { ...prev, ...patch, at: partial ? (prev.at || null) : new Date().toISOString(), partial, ok: true, error: null };
  return mxIdbPut(key, s);
}
let mxRefreshT = 0;
function mxRefresh() { clearTimeout(mxRefreshT); mxRefreshT = setTimeout(() => { mxLoad(); render(); }, 400); }

/* ---- Limitless Play: online events with open team sheets and pairings ---- */
async function mxSyncLimitless() {
  const API = 'https://play.limitlesstcg.com/api';
  mxSyncSay('online events: listing');
  /* The newest events say which regulation is current; a new one starts a new season of data. */
  const head = await mxGet(`${API}/tournaments?game=VGC&limit=20`);
  const fmts = head.map(mxRowReg).filter(Boolean);   /* 2.6.1: CUSTOM events named for a regulation count */
  if (fmts.length && fmts[0] !== MX.reg && !MX_REGS.some(r => r.id === fmts[0] && r.to < Date.now())) mxSetReg(fmts[0], head);
  const reg = MX_REGS.find(r => r.id === MX.reg) || { from: Date.now() - 90 * MX_DAY };
  const st = MX.stored.lp && MX.stored.lp.reg === MX.reg ? MX.stored.lp : { reg: MX.reg, events: [], teams: [], matches: [] };
  const known = new Map();
  for (const e of MX.baked.events || []) if (e.src === 'lp') known.set(e.id, { final: Date.parse(MX.baked.generatedAt || 0) - Date.parse(e.date) > 2 * MX_DAY });
  for (const e of st.events) known.set(e.id, { final: !!e.final });
  const rows = [];
  /* 2.6.1: the regulation's own format, and CUSTOM events whose name says the regulation */
  for (const fmt of [MX.reg, 'CUSTOM']) for (let page = 1; page < 40; page++) {
    const list = await mxGet(`${API}/tournaments?game=VGC&format=${encodeURIComponent(fmt)}&limit=100&page=${page}`);
    if (!list.length) break;
    rows.push(...list.filter(r => mxRowReg(r) === MX.reg && !rows.some(x => x.id === r.id)));
    const oldest = Date.parse(list[list.length - 1].date);
    /* Stop once a whole page is older than the regulation, or is known and final. */
    if (oldest < reg.from || list.every(r => mxRowReg(r) !== MX.reg || (known.get('lp:' + r.id) || {}).final)) break;
  }
  const todo = rows.filter(r => r.players >= 8 && Date.parse(r.date) < Date.now() - 6 * MX_HOUR && Date.parse(r.date) >= reg.from && !(known.get('lp:' + r.id) || {}).final);
  const R = mxR();
  let n = 0;
  for (const row of todo) {
    if (MX_SYNC.stop) break;
    mxSyncSay(`online events ${++n}/${todo.length}`);
    const standings = await mxGet(`${API}/tournaments/${row.id}/standings`);
    const id = 'lp:' + row.id;
    st.events = st.events.filter(e => e.id !== id); st.teams = st.teams.filter(t => t.ev !== id); st.matches = st.matches.filter(m => m.ev !== id);
    if (standings.some(s => s.decklist)) {
      let pairings = [];
      try { pairings = await mxGet(`${API}/tournaments/${row.id}/pairings`); } catch (e) { /* none published */ }
      const part = mxNormLimitless({ ...row, format: MX.reg }, standings, pairings, R);
      part.event.final = Date.now() - Date.parse(row.date) > 2 * MX_DAY ? 1 : 0;
      st.events.push(part.event); st.teams.push(...part.teams); st.matches.push(...part.matches);
    } else st.events.push({ id, src: 'lp', name: row.name, date: row.date, players: row.players, fmt: MX.reg, kind: 'online', final: 1, noLists: 1 });
    if (n % 3 === 0 || n === todo.length) { await mxSyncDone('lp', st, true); mxRefresh(); }
  }
  await mxSyncDone('lp', { ...st, events: st.events, checked: todo.length });
}
function mxSetReg(id, rows) {
  const first = Math.min(...rows.filter(r => mxRowReg(r) === id).map(r => Date.parse(r.date)));
  const prev = MX_REGS[MX_REGS.length - 1];
  if (!MX_REGS.some(r => r.id === id)) { if (prev) prev.to = Math.min(prev.to, first); MX_REGS.push({ id, from: first, to: first + 120 * MX_DAY }); }
  MX.reg = id;
}

/* ---- championsbattledata: the in-game ladder, once per new day of data ---- */
async function mxSyncCbd() {
  mxSyncSay('in-game ladder: checking');
  const idx = await mxGet('https://championsbattledata.com/data/pokemon-index.json');
  const have = (MX.stored.cbd && MX.stored.cbd.version) || (MX.baked.ladder && MX.baked.ladder.cbd && MX.baked.ladder.cbd.version);
  if (idx.dataVersion === have) return mxSyncDone('cbd', {});
  const R = mxR();
  const out = { version: idx.dataVersion, generatedAt: idx.generatedAt, Doubles: {}, Singles: {} };
  const jobs = [];
  for (const p of idx.pokemon || []) {
    const cur = p.summary && p.summary.battleSummary && p.summary.battleSummary.Current;
    if (!cur) continue;
    for (const fmt of ['Doubles', 'Singles']) if (cur[fmt]) jobs.push({ id: R.resolve(p.showdownId || p.name), fmt, url: `https://championsbattledata.com/api/battle/${fmt}/${p.showdownId}?days=21` });
  }
  let done = 0;
  await mxGetMany(jobs.map(j => j.url), 3, (j, k) => { const s = mxCbdSpecies(j); if (s) out[jobs[k].fmt][jobs[k].id] = s; if (++done % 40 === 0) mxSyncSay(`in-game ladder ${done}/${jobs.length}`); });
  if (MX_SYNC.stop) return;
  await mxSyncDone('cbd', out);
  mxRefresh();
}

/* ---- Smogon's monthly Showdown usage, mirrored by pkmn.github.io ---- */
async function mxSyncSmogon() {
  mxSyncSay('Showdown usage: checking');
  const idx = await mxGet('https://pkmn.github.io/smogon/data/stats/index.json');
  const files = { 'vgc-bo1': ['gen9championsvgc2026.json', 'Showdown doubles, 1760+'], 'bss': ['gen9championsbattlestadiumsingles.json', 'Showdown singles, 1760+'] };
  const prev = MX.stored.smogon || {};
  const out = { ...prev };
  let changed = false;
  for (const [key, [file, label]] of Object.entries(files)) {
    const size = (idx[file] || [])[0];
    if (!size || (prev[key] && prev[key].size === size)) continue;
    mxSyncSay('Showdown usage: ' + label);
    const j = await mxGet('https://pkmn.github.io/smogon/data/stats/' + file);
    out[key] = { label, size, month: new Date().toISOString().slice(0, 7), ...mxCompactPkmn(j, mxR()) };
    changed = true;
  }
  await mxSyncDone('smogon', out);
  if (changed) mxRefresh();
}

/* ---- the highest-rated public Showdown games ---- */
async function mxSyncReplays() {
  const fmt = 'gen9championsvgc2026reg' + mxRegCode();
  const prev = MX.stored.replays && MX.stored.replays.fmt === fmt ? MX.stored.replays : { fmt, list: [] };
  const have = new Set([...(MX.baked.replays || []).map(r => r.id), ...prev.list.map(r => r.id)]);
  const ids = [];
  for (let p = 1; p <= 10; p++) {
    mxSyncSay('Showdown replays: listing');
    let rows;
    try { rows = await mxGet(`https://replay.pokemonshowdown.com/search.json?format=${fmt}&sort=rating&page=${p}`); } catch (e) { break; }
    for (const r of rows.slice(0, 50)) if (!have.has(r.id) && !ids.includes(r.id)) ids.push(r.id);
    if (rows.length <= 50) break;
  }
  const R = mxR();
  let n = 0;
  for (const id of ids.slice(0, 400)) {
    if (MX_SYNC.stop) break;
    if (++n % 25 === 0) mxSyncSay(`Showdown replays ${n}/${Math.min(ids.length, 400)}`);
    try {
      const j = await mxGet(`https://replay.pokemonshowdown.com/${id}.json`);
      const r = mxNormReplay({ id: j.id, uploadtime: j.uploadtime, rating: j.rating, format: j.formatid, ...mxParseReplayLog(j.log) }, R);
      if (r.p1.team.length && r.p2.team.length) prev.list.push(r);
    } catch (e) { /* deleted replay */ }
  }
  await mxSyncDone('replays', prev);
  if (ids.length) mxRefresh();
}

/* ---- official events, through the relay ---- */
async function mxSyncOfficial() {
  const SITE = 'https://standings.limitlessvgc.com';
  mxSyncSay('official events: listing');
  const home = mxParseEmbedded(await mxGet(SITE + '/', { json: false, relay: true }));
  const evs = mxOfficialEvents(home.tournaments).filter(e => e.completed && mxRegAt(e.start) === MX.reg);
  const st = MX.stored.vgc && MX.stored.vgc.reg === MX.reg ? MX.stored.vgc : { reg: MX.reg, events: [], teams: [], matches: [] };
  const have = new Set([...(MX.baked.events || []).filter(e => e.src === 'vgc').map(e => e.id), ...st.events.map(e => e.id)]);
  const R = mxR();
  for (const ev of evs.filter(e => !have.has('vgc:' + e.id))) {
    if (MX_SYNC.stop) break;
    mxSyncSay(`${ev.name}: standings`);
    const page = mxParseEmbedded(await mxGet(`${SITE}/${ev.id}/standings`, { json: false, relay: true }));
    const standings = page.standings || [], info = page.tournament || {};
    /* The site shows the top 256; their lists are the ones worth reading. */
    const withList = standings.filter(s => s.teamlist && s.placement && s.placement <= 256);
    const lists = {};
    let n = 0;
    for (const s of withList) {
      if (MX_SYNC.stop) break;
      if (++n % 10 === 0) mxSyncSay(`${ev.name}: team lists ${n}/${withList.length}`);
      const pid = String(s.tp_id).padStart(4, '0');
      try { const p = mxParseEmbedded(await mxGet(`${SITE}/${ev.id}/player/${pid}/teamlist`, { json: false, relay: true })); if (p.teamlist) lists[pid] = p.teamlist; } catch (e) { /* skip one */ }
    }
    const pairings = {};
    for (let r = 1; r <= (info.round || 0); r++) {
      if (MX_SYNC.stop) break;
      mxSyncSay(`${ev.name}: round ${r}/${info.round}`);
      try { const p = mxParseEmbedded(await mxGet(`${SITE}/${ev.id}/pairings?round=${r}`, { json: false, relay: true })); pairings[r] = p.pairings || []; } catch (e) { /* skip one */ }
    }
    if (MX_SYNC.stop) break;
    const part = mxNormOfficialJson(ev, info, standings.filter(s => s.placement && s.placement <= 256), lists, pairings, R);
    st.events.push(part.event); st.teams.push(...part.teams); st.matches.push(...part.matches);
    await mxSyncDone('vgc', st, true);
    mxRefresh();
  }
  await mxSyncDone('vgc', st);
}

/* ---- Victory Road rental codes, through the relay ---- */
async function mxSyncVR() {
  mxSyncSay('rental codes');
  const rows = mxParseVR(await mxGet('https://victoryroad.pro/champions-replica/', { json: false, relay: true }), MX.reg);
  const R = mxR();
  await mxSyncDone('vr', { reg: MX.reg, list: rows.map(r => ({ ...r, ids: mxVrIds(r.mons, R) })) });
  mxRefresh();
}

const MX_JOBS = [
  { key: 'lp', label: 'Online tournaments', site: 'play.limitlesstcg.com', every: 3 * MX_HOUR, run: mxSyncLimitless },
  { key: 'cbd', label: 'In-game ranked ladder', site: 'championsbattledata.com', every: 6 * MX_HOUR, run: mxSyncCbd },
  { key: 'smogon', label: 'Showdown usage', site: 'pkmn.github.io (Smogon stats)', every: MX_DAY, run: mxSyncSmogon },
  { key: 'replays', label: 'Top Showdown replays', site: 'replay.pokemonshowdown.com', every: 12 * MX_HOUR, run: mxSyncReplays },
  { key: 'vgc', label: 'Official events', site: 'standings.limitlessvgc.com', every: 12 * MX_HOUR, relay: true, run: mxSyncOfficial },
  { key: 'vr', label: 'Rental codes', site: 'victoryroad.pro', every: MX_DAY, relay: true, run: mxSyncVR },
];
function mxJobStale(j) { const s = MX.stored[j.key]; return !s || !s.at || s.partial || Date.now() - Date.parse(s.at) > j.every || s.ok === false; }

/* Runs the stale sources (or all, when forced). Limitless is slow by its rate limit, so it runs
   beside the others instead of before them. */
async function mxSyncAll({ force = false } = {}) {
  if (MX_SYNC.busy) return;
  MX_SYNC.busy = true; MX_SYNC.stop = false; mxPill();
  const run = async j => {
    if (!force && !mxJobStale(j)) return;
    if (j.relay && !S.sync.relay) return;
    MX_SYNC.cur = j.key;
    try { await j.run(); }
    catch (e) { MX.stored[j.key] = { ...(MX.stored[j.key] || {}), ok: false, error: e.message, at: new Date().toISOString() }; await mxIdbPut(j.key, MX.stored[j.key]); mxWarn('sync ' + j.key, e); }
  };
  await Promise.all([run(MX_JOBS[0]), (async () => { for (const j of MX_JOBS.slice(1)) await run(j); })()]);
  MX_SYNC.busy = false; MX_SYNC.msg = ''; MX_SYNC.cur = '';
  mxLoad(); render();
}

/* ---- Pokémon data from a newer Champions Deck file ---- */
function mxLoadDeckFile(file) {
  if (!file) return;
  file.text().then(async html => {
    const dex = mxDexFromDeck(html, file.name);
    await mxIdbPut('dex', dex);
    MX.stored.dex = dex;
    MX._R = null;
    mxLoad(); render();
    toast(`Pokémon data from ${file.name}: ${Object.keys(dex.species).length} Pokémon`);
  }).catch(e => toast('Could not read it: ' + e.message, 5000));
}

/* ---- Save a copy: this file again, with everything known baked in ---- */
const MX_SELF = (() => {
  /* Captured while the main script runs, before the first render touches the page. */
  try {
    const body = document.body.cloneNode(true);
    body.querySelectorAll('script').forEach(s => s.remove());
    return { head: document.head.outerHTML, body: body.innerHTML.trim(), main: document.currentScript ? document.currentScript.text : '' };
  } catch (e) { return null; }
})();
function mxSnapshotNow() {
  const clean = t => ({ id: t.id, ev: t.ev, pl: t.pl, pn: t.pn, cc: t.cc, w: t.w, l: t.l, t: t.t, cut: t.cut, day2: t.day2, open: t.open, drop: t.drop, mons: t.mons.map(m => ({ s: m.s, m: m.m, i: m.i, a: m.a, n: m.n, mv: m.mv })) });
  /* 2.9.0: the copy keeps the newest regulation and the one before it, so a new season's first days can show the old meta */
  const K = MX.keep && MX.keep.length ? MX.keep : [{ events: MX.events, teams: MX.teams, matches: MX.matches }];
  const events = K.flatMap(k => Object.values(k.events)).map(e => { const o = { ...e }; delete o.t; delete o.live; return o; });
  return {
    v: 1, reg: MX.reg, generatedAt: new Date().toISOString(), sources: mxSourceStatus(),
    events, teams: K.flatMap(k => k.teams).map(clean), matches: K.flatMap(k => k.matches).map(m => ({ ev: m.ev, r: m.r, ph: m.ph, a: m.a, b: m.b, w: m.w })),
    ladder: MX.snap.ladder, replays: MX.replays, replicas: MX.snap.replicas, dex: MX.dex.source,
  };
}
function mxCopyHTML() {
  const js = (name, obj) => `window.${name}=${JSON.stringify(obj).replace(/<\//g, '<\\/')};`;
    /* The tags are built from pieces: a literal one would end this script block. */
  const open = '<scr' + 'ipt>', close = '<' + '/script>';
  const html = '<!DOCTYPE html>\n<html lang="en">' + MX_SELF.head + '\n<body>\n' + MX_SELF.body + '\n' + open + '\n' + js('__MX_DEX__', MX.dex) + '\n' + js('__META__', mxPackSnap(mxSnapshotNow())) + '\n' + close + '\n' + open + MX_SELF.main + close + '\n</body></html>';
  return html;
}
function mxSaveCopy() {
  if (!MX_SELF || !MX_SELF.main) { toast('This browser did not keep the app\'s own text; cannot save a copy'); return; }
  const html = mxCopyHTML();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = `champions_meta_v${APP_VERSION.replace(/\./g, '_')}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Saved: open it anywhere, or share it');
}

