/* Your saved teams from Google Drive (2026-10-26).

   Champions Deck saves to Google Drive (its CDDrive, since 5.8.0): numbered full saves in
   Champions_Deck/deck/save-NNNN.json (Champions_Deck/dev/deck/ for the dev site). Match Extract
   signs in with the same Google registration (client id below), so Google lets it see the files
   the Deck made there, and only those; it never writes or deletes any.

   0.7.0 (website only): your games go to Drive too, in Champions_Deck/extract/ (games/, one file per game;
   pictures/, one per picture; settings.json; trash/ for every version replaced there). sync.js decides
   what to send and fetch; this file only talks to Drive. Nothing here deletes anything on Drive. On the
   dev site (CDEnv.dev) everything is under Champions_Deck/dev/, as the Deck does.

   The newest save is handed to the server (/api/deck-drive), which keeps it as the teams source
   (config.json teamsFrom "drive"), so extractions keep working when the sign-in has expired.
   A refresh needs a click (Google's sign-in window can only open from one); a token from the
   last hour is reused without one. Google needs http://localhost:5178 among the registration's
   Authorized JavaScript origins (The owner added it, 2026-10-26), and each website address that runs it. */
(function (root) {
  'use strict';
  const CME = root.CME = root.CME || {};
  const CLIENT_ID = '501898492229-uqu7l442skbpuurbo43cb76aen4a73du.apps.googleusercontent.com';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const API = 'https://www.googleapis.com/drive/v3';
  const FOLDER = 'application/vnd.google-apps.folder';
  let token = null, tokenUntil = 0, client = null, waiting = null, gis = null;

  function loadGis() {
    if (root.google && root.google.accounts && root.google.accounts.oauth2) return Promise.resolve();
    if (!gis) gis = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => ok(); s.onerror = () => { gis = null; no(new Error('Could not reach Google (offline?).')); };
      document.head.appendChild(s);
    });
    return gis;
  }
  /* Call from a click. Resolves to a token; reuses one from the last hour. */
  async function signIn() {
    if (token && Date.now() < tokenUntil) return token;
    await loadGis();
    return new Promise((ok, no) => {
      waiting = { ok, no };
      if (!client) client = root.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPE,
        callback: r => {
          const w = waiting; waiting = null; if (!w) return;
          if (!r || r.error || !r.access_token) return w.no(new Error(r && r.error === 'access_denied' ? 'Google access was not allowed.' : 'Google sign-in did not finish.'));
          token = r.access_token; tokenUntil = Date.now() + ((+r.expires_in || 3600) - 120) * 1000; w.ok(token);
        },
        error_callback: e => { const w = waiting; waiting = null; if (w) w.no(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in did not open (' + (e && e.type || 'error') + ').')); },
      });
      client.requestAccessToken({ prompt: token ? '' : 'consent' });
    });
  }
  const lit = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  async function api(url, opts = {}) {
    for (let tries = 0; ; tries++) {
      const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
      if (r.status === 401) { token = null; throw new Error('The Google sign-in expired; press the button again.'); }
      /* Drive asks callers to slow down with 403 (rate limit) or 429; wait and try again, a few times */
      if ((r.status === 429 || r.status === 403 || r.status >= 500) && tries < 4) { await new Promise(ok => setTimeout(ok, 800 * 2 ** tries)); continue; }
      if (!r.ok) throw new Error('Google Drive said ' + r.status);
      return r;
    }
  }
  async function find(q, fields = 'id,name,createdTime') {
    const r = await api(`${API}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(' + fields + ')')}&pageSize=100`);
    return (await r.json()).files || [];
  }
  /* every file in a folder, past Drive's 1000-a-page limit */
  async function listAll(parent, fields = 'id,name,appProperties,modifiedTime') {
    const out = []; let page = '';
    do {
      const r = await api(`${API}/files?q=${encodeURIComponent(`'${lit(parent)}' in parents and trashed=false`)}&fields=${encodeURIComponent('nextPageToken,files(' + fields + ')')}&pageSize=1000${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
      const j = await r.json(); out.push(...(j.files || [])); page = j.nextPageToken || '';
    } while (page);
    return out;
  }
  async function makeFolder(name, parent) {
    const r = await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) });
    return (await r.json()).id;
  }
  const ensure = async (name, parent) => (await folder(name, parent)) || makeFolder(name, parent);
  /* one request: the file's details and its content (Drive's "multipart" upload) */
  function multipart(meta, body, type) {
    const b = 'cme' + Math.random().toString(36).slice(2);
    return { headers: { 'Content-Type': 'multipart/related; boundary=' + b },
      body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, body, `\r\n--${b}--`]) };
  }
  const UP = 'https://www.googleapis.com/upload/drive/v3/files';
  async function create(parent, name, body, type, appProperties) {
    const m = multipart({ name, parents: [parent], appProperties }, body, type);
    return (await api(`${UP}?uploadType=multipart&fields=id`, { method: 'POST', ...m })).json();
  }
  async function update(id, body, type, appProperties) {
    const m = multipart({ appProperties }, body, type);
    return (await api(`${UP}/${encodeURIComponent(id)}?uploadType=multipart&fields=id`, { method: 'PATCH', ...m })).json();
  }
  async function copy(id, name, parent) {
    return (await api(`${API}/files/${encodeURIComponent(id)}/copy?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, parents: [parent] }) })).json();
  }
  const download = async (id, as = 'json') => { const r = await api(`${API}/files/${encodeURIComponent(id)}?alt=media`); return as === 'blob' ? r.blob() : as === 'text' ? r.text() : r.json(); };
  /* CDEnv is a top-level const in its own script (shared/CDEnv.js, web build only): not on window, so test it by name */
  const devSite = () => !!(root.CME_WEB && typeof CDEnv !== 'undefined' && CDEnv.dev);
  /* Champions_Deck[/dev]/extract and its folders, made the first time */
  async function extractFolders() {
    if (!token || Date.now() >= tokenUntil) throw new Error('Sign in to Google Drive first.');
    let top = await ensure('Champions_Deck', 'root');
    if (devSite()) top = await ensure('dev', top);
    const ex = await ensure('extract', top);
    const [games, pictures, trash] = await Promise.all(['games', 'pictures', 'trash'].map(n => ensure(n, ex)));
    return { root: ex, games, pictures, trash, path: `Champions_Deck/${devSite() ? 'dev/' : ''}extract` };
  }
  async function folder(name, parent) {
    const hit = await find(`name='${lit(name)}' and mimeType='${FOLDER}' and trashed=false and '${lit(parent)}' in parents`);
    return hit.length ? hit.sort((a, b) => String(a.createdTime).localeCompare(String(b.createdTime)))[0].id : null;
  }
  /* The newest save in Champions_Deck/deck (or dev/deck): {name, n, savedAt, device, teams} plus the save itself. */
  async function newest({ dev = devSite() } = {}) {
    if (!token || Date.now() >= tokenUntil) throw new Error('Sign in to Google Drive first.');
    const top = await folder('Champions_Deck', 'root');
    if (!top) throw new Error('No Champions_Deck folder on this Google Drive yet: save once from Champions Deck → Data.');
    const base = dev ? await folder('dev', top) : top;
    const deck = base && await folder('deck', base);
    if (!deck) throw new Error('Champions Deck has no saves on this Google Drive yet.');
    const files = await find(`'${lit(deck)}' in parents and trashed=false and mimeType!='${FOLDER}'`, 'id,name,createdTime,appProperties');
    const saves = files.map(f => ({ f, n: +((f.appProperties || {}).n) || +((f.name.match(/(\d+)\.json$/) || [])[1]) || 0 })).filter(x => x.n).sort((a, b) => b.n - a.n);
    if (!saves.length) throw new Error('Champions Deck has no saves on this Google Drive yet.');
    const { f, n } = saves[0], p = f.appProperties || {};
    const save = await (await api(`${API}/files/${encodeURIComponent(f.id)}?alt=media`)).json();
    return { name: f.name, n, savedAt: p.at || f.createdTime, device: p.device || '', save };
  }
  /* Sign in if needed (from a click), fetch the newest save, hand it to the server. */
  async function refresh(opts) {
    await signIn();
    const x = await newest(opts);
    const r = await fetch('/api/deck-drive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ save: x.save, name: x.name, n: x.n, savedAt: x.savedAt }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not keep the save');
    return x;
  }
  /* Before a read: refresh quietly if a sign-in from the last hour is still good. */
  async function refreshIfSignedIn(opts) {
    if (!token || Date.now() >= tokenUntil) return null;
    try { return await refresh(opts); } catch { return null; }
  }
  CME.drive = { signIn, newest, refresh, refreshIfSignedIn, extractFolders, listAll, create, update, copy, download, get signedIn() { return !!token && Date.now() < tokenUntil; } };
})(typeof window !== 'undefined' ? window : globalThis);
