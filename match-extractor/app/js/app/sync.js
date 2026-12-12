/* Your games on Google Drive (0.7.0, website only). The owner, 2026-12-06: Settings should give Google Drive
   "an update button and a compare/import button"; he picked games in Drive over teams only.

   Drive holds Champions_Deck/extract/ (dev site: Champions_Deck/dev/extract/), one file per game, so a save
   sends only what changed and Compare can show game by game what differs:
     games/<id>.json      the game exactly as this browser keeps it; appProperties: h (fingerprint), at (saved),
                          p (played), o (opponent), r (result), t (turns), d (its Champions Deck id)
     pictures/<key>       one per picture (team screens, crops, learned icons); appProperties k = the key
     settings.json        screen layouts and which games were deleted
     trash/               every version replaced on Drive, copied there first
   Save never overwrites a game that is newer on Drive (changed on another computer): Compare shows it.
   Nothing on Drive is ever deleted. drive.js talks to Drive; the service worker (sw.js /api/sync/*) hands
   over the games and takes them back in by Restore's rules (a copy made from a Deck record is replaced
   by the full game, and anything replaced goes to trash). */
(function (root) {
  'use strict';
  const CME = root.CME, A = CME.app, { esc } = CME;
  if (!root.CME_WEB) return;
  const S = A.sync = { busy: false, msg: '', cmp: null, pick: new Set(), pickSettings: false, last: null };
  const sw = async (path, opts) => { const r = await fetch('/api/sync/' + path, opts); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; };
  const picName = k => k.replace(/\//g, '__');
  const say = msg => { S.msg = msg; const el = A.$('#syncMsg'); if (el) el.textContent = msg; };
  /* a few requests at a time: quick, and well inside Drive's limits */
  async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } })); }
  const blobToDataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  const short = (s, n) => String(s || '').slice(0, n);

  /* Drive and this browser side by side */
  async function look() {
    await CME.drive.signIn();
    const f = await CME.drive.extractFolders();
    say('Reading your Drive…');
    const [man, games, pics, top] = await Promise.all([sw('manifest'), CME.drive.listAll(f.games), CME.drive.listAll(f.pictures, 'id,name,appProperties'), CME.drive.listAll(f.root, 'id,name,appProperties,modifiedTime')]);
    const drive = new Map(), dpics = new Map();
    for (const g of games) { const p = g.appProperties || {}; const id = p.id || g.name.replace(/\.json$/, ''); if (!drive.has(id)) drive.set(id, { fid: g.id, h: p.h || '', at: p.at || g.modifiedTime, p: p.p || '', o: p.o || '', r: p.r || '', t: +p.t || 0, d: p.d || 'b' + id }); }
    for (const x of pics) { const k = (x.appProperties || {}).k; if (k && !dpics.has(k)) dpics.set(k, x.id); }
    const settings = top.find(x => x.name === 'settings.json') || null;
    const [mine, theirs] = await Promise.all([sw('settings'), settings ? CME.drive.download(settings.id) : null]);
    /* a game here made from a Champions Deck record whose full game is on Drive under its own name */
    const fullOnDrive = new Map(); for (const [id, d] of drive) fullOnDrive.set(d.d, id);
    const gone = (mine.retired && mine.retired.ids) || {};
    /* deleted on another computer: a copy here made from a Deck record of such a game isn't a game to keep */
    const goneThere = (theirs && theirs.retired && theirs.retired.ids) || {};
    const deletedThere = g => g.src === 'champions-deck' && !!goneThere[g.deckKey] && !drive.has(g.id);
    return { f, man, drive, dpics, settings, mine, theirs, fullOnDrive, gone, deletedThere };
  }
  /* Settings on Drive are everyone's: screen layouts join (this browser's win for a screen both have),
     deleted-game lists join. So the last computer to save never wipes another's layouts.
     1.1.0: the deleted-game lists join game by game, the later of a deletion and a put back winning (the same function
     as joinRetired in web/sw.js), so a game put back on one computer isn't deleted again by another's older list. */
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
  const joinSettings = (drive, mine) => ({
    profiles: { ...((drive && drive.profiles) || {}), ...((mine && mine.profiles) || {}) },
    retired: joinRetired(mine && mine.retired, drive && drive.retired),
  });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* would importing Drive's settings change anything here? new or different layouts, deleted games not known here */
  function settingsNews(L) {
    const t = L.theirs || {}, m = L.mine || {};
    const prof = Object.entries(t.profiles || {}).filter(([k, v]) => !same(v, (m.profiles || {})[k])).length;
    const del = Object.keys((t.retired && t.retired.ids) || {}).filter(k => !L.gone[k]).length;
    const icons = [...L.dpics.keys()].filter(k => k.startsWith('icons/') && !L.man.assets.includes(k)).length;
    return { prof, del, icons, any: !!(prof || del || icons) };
  }

  /* ---------------- Save to Google Drive ---------------- */
  A.act.syncSave = async () => {
    if (S.busy) return; S.busy = true; S.cmp = null; A.rerender();
    try {
      const { f, man, drive, dpics, settings, theirs, mine, fullOnDrive, deletedThere } = await look();
      const st = stamp();
      let sent = 0, kept = 0, pics = 0, copies = 0, deleted = 0;
      const todo = man.games.filter(g => { const d = drive.get(g.id);
        if (!d) { const full = fullOnDrive.get(g.deckKey); if (full && full !== g.id) { copies++; return false; } if (deletedThere(g)) { deleted++; return false; } return true; }
        if (d.h === g.h) return false;
        if (d.at && g.savedAt && d.at > g.savedAt) { kept++; return false; } return true; });
      say(`Saving ${todo.length} game${todo.length === 1 ? '' : 's'}…`);
      await pool(todo, 4, async g => {
        const text = await (await fetch('/api/sync/game?id=' + encodeURIComponent(g.id), { cache: 'no-store' })).text();
        const props = { id: g.id, h: g.h, at: g.savedAt || '', p: g.playedAt || '', o: short(g.opp, 40), r: g.result || '', t: String(g.turns || 0), d: short(g.deckKey, 60) };
        const d = drive.get(g.id);
        if (d) { await CME.drive.copy(d.fid, `${g.id}_replaced-${st}.json`, f.trash); await CME.drive.update(d.fid, text, 'application/json', props); }
        else await CME.drive.create(f.games, g.id + '.json', text, 'application/json', props);
        sent++; say(`Saving games: ${sent} of ${todo.length}…`);
      });
      const missing = man.assets.filter(k => !dpics.has(k));
      await pool(missing, 4, async k => {
        const r = await fetch('/userdata/' + k.split('/').map(encodeURIComponent).join('/'));
        if (!r.ok) return;
        const b = await r.blob();
        await CME.drive.create(f.pictures, picName(k), b, b.type || 'image/png', { k });
        pics++; if (pics % 10 === 0 || pics === missing.length) say(`Saving pictures: ${pics} of ${missing.length}…`);
      });
      const joined = joinSettings(theirs, mine);
      if (!theirs || !same(joined, theirs)) {
        const text = JSON.stringify(joined);
        if (settings) { await CME.drive.copy(settings.id, `settings_replaced-${st}.json`, f.trash); await CME.drive.update(settings.id, text, 'application/json', {}); }
        else await CME.drive.create(f.root, 'settings.json', text, 'application/json', {});
      }
      await sw('done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved: sent, folder: f.path }) });
      S.last = null;
      say(`Saved to ${f.path}: ${sent ? `${sent} game${sent === 1 ? '' : 's'}` : 'no games'} changed${pics ? `, ${pics} picture${pics === 1 ? '' : 's'}` : ''}.` +
        (kept ? ` ${kept} game${kept === 1 ? ' is' : 's are'} newer on Drive and stayed as they are: Compare shows ${kept === 1 ? 'it' : 'them'}.` : '') +
        (deleted ? ` ${deleted} game${deleted === 1 ? '' : 's'} deleted on another computer (here only as Champions Deck record copies) weren't sent: Compare, then Import with Settings ticked, moves ${deleted === 1 ? 'it' : 'them'} to trash.` : '') +
        (copies ? ` ${copies} cop${copies === 1 ? 'y' : 'ies'} made from Champions Deck records stayed here: Drive has the full game${copies === 1 ? '' : 's'} (Compare, then Import, replaces ${copies === 1 ? 'it' : 'them'}).` : ''));
    } catch (e) { say('Not saved: ' + e.message); }
    S.busy = false; A.rerender();
  };

  /* ---------------- Sync with Google Drive (0.9.0) ----------------
     The owner, 2026-12-08: "update in a take the most up to date version of what's there instead of like matching or mirroring
     to where not seeing a file in one place could delete it in another, I'd rather just merge to the most up to date or
     accurate thing". One button, both ways, no ticking: games only here or newer here go up; games only on Drive or newer
     there come in (not ones deleted here); screen layouts and deleted-game lists join. A game deleted on another computer
     after its last change here goes to trash here too; missing from one side never deletes anything. Every version
     replaced, here or on Drive, is copied to trash first. Recordings never leave the device: a game is its reads and
     pictures. It also leaves the games file for Champions Deck on Drive (for-deck.json), which the Deck's Sync takes in. */
  A.act.syncNow = async quiet => {
    quiet = quiet === true;
    if (S.busy) return; if (quiet && !(CME.drive && CME.drive.signedIn)) return;
    S.busy = true; S.cmp = null; if (!quiet) A.rerender();
    try {
      const L = await look();
      const { f, man, drive, dpics, settings, theirs, mine, fullOnDrive, deletedThere } = L;
      const st = stamp(), joined = joinSettings(theirs, mine), goneAll = joined.retired.ids, goneHere = (mine.retired && mine.retired.ids) || {};
      /* deleted on another computer after its last change here: to trash here as well */
      const delHere = man.games.filter(g => g.src !== 'champions-deck' && goneAll[g.deckKey] && !goneHere[g.deckKey] && g.savedAt && goneAll[g.deckKey] > g.savedAt);
      const skip = new Set(delHere.map(g => g.id));
      let sent = 0, got = 0, pics = 0, merged = 0, dropped = 0;
      const up = man.games.filter(g => { if (skip.has(g.id)) return false; const d = drive.get(g.id);
        if (!d) { const full = fullOnDrive.get(g.deckKey); return !(full && full !== g.id) && !deletedThere(g); }
        return d.h !== g.h && !(d.at && g.savedAt && d.at > g.savedAt); });
      const here = new Map(man.games.map(g => [g.id, g]));
      const down = [...drive.entries()].filter(([id, d]) => { const g = here.get(id);
        if (!g) return !(goneAll[d.d] && goneAll[d.d] >= (d.at || '')); return d.h !== g.h && !!(d.at && g.savedAt && d.at > g.savedAt); }).map(([id]) => id);
      say(`Syncing: ${up.length} to send, ${down.length} to bring in…`);
      for (const g of delHere) await fetch('/api/matches/' + encodeURIComponent(g.id) + '?elsewhere=' + encodeURIComponent(goneAll[g.deckKey]), { method: 'DELETE' });
      await pool(up, 4, async g => {
        const text = await (await fetch('/api/sync/game?id=' + encodeURIComponent(g.id), { cache: 'no-store' })).text();
        const props = { id: g.id, h: g.h, at: g.savedAt || '', p: g.playedAt || '', o: short(g.opp, 40), r: g.result || '', t: String(g.turns || 0), d: short(g.deckKey, 60) };
        const d = drive.get(g.id);
        if (d) { await CME.drive.copy(d.fid, `${g.id}_replaced-${st}.json`, f.trash); await CME.drive.update(d.fid, text, 'application/json', props); }
        else await CME.drive.create(f.games, g.id + '.json', text, 'application/json', props);
        sent++; if (!quiet) say(`Sending games: ${sent} of ${up.length}…`);
      });
      const missing = man.assets.filter(k => !dpics.has(k));
      await pool(missing, 4, async k => {
        const r = await fetch('/userdata/' + k.split('/').map(encodeURIComponent).join('/')); if (!r.ok) return;
        const b = await r.blob(); await CME.drive.create(f.pictures, picName(k), b, b.type || 'image/png', { k }); pics++;
      });
      if (!theirs || !same(joined, theirs)) {
        const text = JSON.stringify(joined);
        if (settings) { await CME.drive.copy(settings.id, `settings_replaced-${st}.json`, f.trash); await CME.drive.update(settings.id, text, 'application/json', {}); }
        else await CME.drive.create(f.root, 'settings.json', text, 'application/json', {});
      }
      /* bring in: games, the pictures they use, and the joined settings */
      const have = new Set(man.assets), newSettings = !same(joined, { profiles: (mine && mine.profiles) || {}, retired: joinRetired(mine && mine.retired, null) });
      for (let i = 0; i < down.length || (i === 0 && newSettings); i += 8) {
        const chunk = down.slice(i, i + 8), games = {}, assets = {};
        await pool(chunk, 4, async id => { games[id] = await CME.drive.download(drive.get(id).fid); });
        const keys = new Set();
        for (const m of Object.values(games)) for (const u of JSON.stringify(m).match(/\/userdata\/[^"\\]+/g) || []) keys.add(u.slice(10));
        if (i === 0) for (const k of dpics.keys()) if (k.startsWith('icons/')) keys.add(k);
        const need = [...keys].filter(k => !have.has(k) && dpics.has(k));
        await pool(need, 4, async k => { const b = await CME.drive.download(dpics.get(k), 'blob'); assets[k] = { type: b.type, data: await blobToDataUrl(b) }; have.add(k); });
        const r = await sw('import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ games, assets, settings: i === 0 && newSettings ? joined : null }) });
        got += r.games; merged += r.merged; dropped += r.dropped || 0;
        if (!quiet) say(`Bringing in games: ${Math.min(i + 8, down.length)} of ${down.length}…`);
      }
      if (newSettings) { try { A.profiles = await new CME.Profiles().load(); A.icons.loadLibrary().catch(() => { }); } catch { } }
      /* the games file for Champions Deck, rewritten when it changed */
      try {
        const file = JSON.stringify(await sw('deck-file'));
        const h = await sha(file), old = (await CME.drive.listAll(f.root, 'id,name,appProperties')).find(x => x.name === 'for-deck.json');
        if (!old) await CME.drive.create(f.root, 'for-deck.json', file, 'application/json', { h, kind: 'champions-deck-battles' });
        else if ((old.appProperties || {}).h !== h) await CME.drive.update(old.id, file, 'application/json', { h, kind: 'champions-deck-battles' });
      } catch (e) { console.warn('for-deck.json', e); }
      await sw('done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved: sent, got, folder: f.path }) });
      if (got || delHere.length || dropped) A.history = null;
      S.last = null;
      const said = [sent ? `${sent} game${sent === 1 ? '' : 's'} sent` : '', got ? `${got} brought in` : '', delHere.length ? `${delHere.length} deleted on another computer (in trash here)` : '',
        merged ? `${merged} Deck-record cop${merged === 1 ? 'y' : 'ies'} replaced by the full game` : '', pics ? `${pics} picture${pics === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
      say(said ? `Synced with ${f.path}: ${said}.` : `In sync with ${f.path}.`);
      if (quiet && (got || delHere.length)) A.toast(`Google Drive: ${said}.`, 5000);
    } catch (e) { say((quiet ? 'Auto sync stopped: ' : 'Not synced: ') + e.message); }
    S.busy = false; if (!quiet || A.page === 'settings') A.rerender();
  };
  async function sha(text) { const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  /* after one Sync in this session (Google's sign-in lasts about an hour) it keeps syncing: every 5 minutes when the games
     changed, and when the tab is hidden */
  let syncedGen = null;
  async function autoSync() {
    if (S.busy || !(CME.drive && CME.drive.signedIn)) return;
    try { const g = (await (await fetch('/api/sync/status', { cache: 'no-store' })).json()).gen; if (g === syncedGen) return; await A.act.syncNow(true); syncedGen = g; } catch { }
  }
  setInterval(autoSync, 300000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autoSync(); });

  /* ---------------- Compare with Google Drive ---------------- */
  A.act.syncCompare = async () => {
    if (S.busy) return; S.busy = true; S.kept = null; A.rerender();
    try {
      const L = await look();
      const here = new Map(L.man.games.map(g => [g.id, g])), byDeck = new Map(L.man.games.map(g => [g.deckKey, g.id]));
      const rows = [];
      for (const g of L.man.games) {
        const d = L.drive.get(g.id), full = L.fullOnDrive.get(g.deckKey);
        rows.push({ id: g.id, p: g.playedAt, o: g.opp, r: g.result, t: g.turns,
          k: !d ? (full && full !== g.id ? 'copy' : L.deletedThere(g) ? 'gone' : 'here') : d.h === g.h ? 'same' : (d.at && g.savedAt && d.at > g.savedAt ? 'drive-newer' : 'here-newer') });
      }
      for (const [id, d] of L.drive) if (!here.has(id)) {
        const twin = byDeck.get(d.d);
        rows.push({ id, p: d.p, o: d.o, r: d.r, t: d.t, k: 'drive', twin: twin && twin !== id ? twin : '', gone: !!L.gone[d.d] });
      }
      rows.sort((a, b) => String(b.p).localeCompare(String(a.p)));
      const news = settingsNews(L);
      S.cmp = { rows, L, news, at: new Date() };
      /* ticked to start with: what Drive has that this browser lacks, except games deleted here */
      S.pick = new Set(rows.filter(r => (r.k === 'drive' && !r.gone) || r.k === 'drive-newer').map(r => r.id));
      S.pickSettings = news.any;
      say('');
    } catch (e) { say('Could not compare: ' + e.message); }
    S.busy = false; A.rerender();
  };
  A.act.syncPick = el => { const id = el.dataset.id; if (id === '*settings') S.pickSettings = el.checked; else if (el.checked) S.pick.add(id); else S.pick.delete(id); const b = A.$('#syncImportBtn'); if (b) { const n = S.pick.size; b.disabled = !n && !S.pickSettings; b.textContent = `Import selected (${n}${S.pickSettings ? ' + settings' : ''})`; } };
  A.act.syncClose = () => { S.cmp = null; A.rerender(); };

  /* ---------------- Import from Google Drive ---------------- */
  A.act.syncImport = async () => {
    const C = S.cmp; if (!C || S.busy) return;
    const ids = [...S.pick].filter(id => C.L.drive.has(id));
    if (!ids.length && !S.pickSettings) return;
    const replacing = C.rows.filter(r => ids.includes(r.id) && (r.k === 'drive-newer' || r.k === 'here-newer' || r.twin)).length;
    if (!confirm(`Bring ${ids.length} game${ids.length === 1 ? '' : 's'}${S.pickSettings ? ' and the screen layouts' : ''} from Google Drive into this browser?` +
      (replacing ? `\n\n${replacing} of them replace a version here; the versions here go to trash.` : ''))) return;
    S.busy = true; A.rerender();
    try {
      await CME.drive.signIn();
      const have = new Set(C.L.man.assets);
      let n = 0, merged = 0, dropped = 0;
      for (let i = 0; i < ids.length || (i === 0 && S.pickSettings); i += 8) {
        const chunk = ids.slice(i, i + 8), games = {}, assets = {};
        await pool(chunk, 4, async id => { games[id] = await CME.drive.download(C.L.drive.get(id).fid); });
        const keys = new Set();
        for (const m of Object.values(games)) for (const u of JSON.stringify(m).match(/\/userdata\/[^"\\]+/g) || []) keys.add(u.slice(10));
        if (i === 0 && S.pickSettings) for (const k of C.L.dpics.keys()) if (k.startsWith('icons/')) keys.add(k);
        const need = [...keys].filter(k => !have.has(k) && C.L.dpics.has(k));
        await pool(need, 4, async k => { const b = await CME.drive.download(C.L.dpics.get(k), 'blob'); assets[k] = { type: b.type, data: await blobToDataUrl(b) }; have.add(k); });
        const settings = i === 0 && S.pickSettings && C.L.theirs ? C.L.theirs : null;
        const r = await sw('import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ games, assets, settings }) });
        n += r.games; merged += r.merged; dropped += r.dropped || 0;
        say(`Importing: ${Math.min(i + 8, ids.length)} of ${ids.length}…`);
      }
      if (S.pickSettings) { try { A.profiles = await new CME.Profiles().load(); A.icons.loadLibrary().catch(() => {}); } catch { } }
      S.cmp = null; A.history = null;
      say(`Imported ${n} game${n === 1 ? '' : 's'} from Google Drive${merged ? ` (${merged} cop${merged === 1 ? 'y' : 'ies'} made from Champions Deck records replaced; in trash)` : ''}${S.pickSettings ? ', and the settings' : ''}.${dropped ? ` ${dropped} cop${dropped === 1 ? 'y' : 'ies'} of games deleted on another computer moved to trash.` : ''}`);
    } catch (e) { say('Import stopped: ' + e.message + ' (what came in before this stays).'); }
    S.busy = false; A.rerender();
  };

  function stamp(d = new Date()) { const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }

  /* ---------------- the Settings card ---------------- */
  const K = {
    here: ['Only in this browser', 'Save to Google Drive sends these.'],
    'here-newer': ['Changed here since the Drive copy', 'Save to Google Drive sends these; the Drive copy goes to its trash.'],
    'drive-newer': ['Changed on Drive (another computer)', 'Import brings these here; the version here goes to trash.'],
    drive: ['Only on Drive', 'Saved from another computer, or deleted here (those aren\'t ticked).'],
    gone: ['Deleted on another computer', 'Here only as copies made from old Champions Deck records. Importing with Settings from Drive ticked moves them to trash; Save doesn\'t send them.'],
    copy: ['Copies here made from Champions Deck records', 'Drive has the full games (pictures, raw reads); importing them replaces these. Not sent by Save.'],
    same: ['The same in both', ''],
  };
  function cmpHTML() {
    const C = S.cmp; if (!C) return '';
    const by = k => C.rows.filter(r => r.k === k);
    const row = r => {
      const pick = r.k === 'drive' || r.k === 'drive-newer' || r.k === 'here-newer';
      return `<label class="syncRow ${r.k}">${pick && r.k !== 'here-newer' ? `<input type="checkbox" data-act="syncPick" data-id="${esc(r.id)}" ${S.pick.has(r.id) ? 'checked' : ''}>` : r.k === 'here-newer' ? `<input type="checkbox" data-act="syncPick" data-id="${esc(r.id)}" ${S.pick.has(r.id) ? 'checked' : ''} title="Tick to take Drive's version instead">` : '<span></span>'}
        <span class="wl">${r.r === 'win' ? '<b class="W">W</b>' : r.r === 'loss' ? '<b class="L">L</b>' : '<b>–</b>'}</span><span class="syncWho">${esc(r.o || '?')}</span>
        <span class="tiny">${esc(A.fmtDate(r.p) || r.id)}${r.t ? ` · ${r.t} turns` : ''}${r.twin ? ' · replaces the copy here made from a Deck record' : ''}${r.gone ? ' · deleted here' : ''}</span></label>`;
    };
    const group = k => { const L = by(k); if (!L.length) return ''; const [t, d] = K[k];
      return `<div class="syncGroup"><div class="syncHead"><b>${t}</b><span class="countPill">${L.length}</span>${d ? `<span class="tiny">${d}</span>` : ''}</div>
        ${k === 'same' ? '' : `<div class="syncList">${L.map(row).join('')}</div>`}</div>`; };
    const nPick = S.pick.size;
    return `<div class="syncCmp">
      <div class="row" style="justify-content:space-between"><span class="small">Compared ${esc(C.at.toLocaleTimeString())} with <code>${esc(C.L.f.path)}</code></span><button class="btn small" data-act="syncClose">Close</button></div>
      ${['drive-newer', 'drive', 'here-newer', 'here', 'copy', 'gone', 'same'].map(group).join('')}
      ${C.news.any ? `<label class="syncRow"><input type="checkbox" data-act="syncPick" data-id="*settings" ${S.pickSettings ? 'checked' : ''}><span></span><span class="syncWho">Settings from Drive</span><span class="tiny">${[C.news.prof ? `${C.news.prof} screen layout${C.news.prof === 1 ? '' : 's'}` : '', C.news.icons ? `${C.news.icons} learned icon${C.news.icons === 1 ? '' : 's'}` : '', C.news.del ? `${C.news.del} game${C.news.del === 1 ? '' : 's'} deleted on another computer (a copy here made from a Deck record goes to trash)` : ''].filter(Boolean).join(', ')}. Layouts join these; the old set goes to trash.</span></label>` : ''}
      ${C.rows.some(r => r.k !== 'same' && r.k !== 'here' && r.k !== 'copy') || C.news.any ? '' : '<div class="small muted">Nothing on Drive that this browser lacks.</div>'}
      <div class="row" style="margin-top:8px"><button class="btn small primary" id="syncImportBtn" ${C.rows.some(r => r.k !== 'same' && r.k !== 'here' && r.k !== 'copy') || C.news.any ? '' : 'hidden'} data-act="syncImport" ${nPick || S.pickSettings ? '' : 'disabled'}>Import selected (${nPick}${S.pickSettings ? ' + settings' : ''})</button>
        ${by('here').length + by('here-newer').length ? `<button class="btn small" data-act="syncNow">Sync with Google Drive</button>` : ''}</div>
    </div>`;
  }
  A.syncCard = async () => {
    if (!S.busy && S.last == null) { try { S.last = (await (await fetch('/api/sync/status', { cache: 'no-store' })).json()).lastSync || false; } catch { S.last = false; } }
    const L = S.last;
    return `<div class="panel"><div class="ph"><span class="label">Google Drive</span><span class="tiny">Your games on your Google Drive, for another computer or browser, and as a copy kept off this device.</span></div>
      <div class="small">${L ? `Last synced ${esc(new Date(L.at).toLocaleString())}${L.folder ? ` with <code>${esc(L.folder)}</code>` : ''}.` : 'Not synced from this browser yet.'}</div>
      <div class="row" style="margin-top:8px"><button class="btn small primary" data-act="syncNow" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Working…' : 'Sync now'}</button>
        <button class="btn small" data-act="syncCompare" ${S.busy ? 'disabled' : ''}>Compare game by game…</button>
        <button class="btn small" data-act="keptList" ${S.busy ? 'disabled' : ''}>Recently deleted…</button></div>
      <div class="small syncMsg" id="syncMsg" aria-live="polite">${esc(S.msg)}</div>
      ${S.kept ? keptHTML() : cmpHTML()}
      <div class="tiny" style="margin-top:6px">Sync merges this browser with your Google Drive game by game: the newest version of each wins, and nothing is removed just because one side doesn't have it. Deleting a game removes it everywhere; Recently deleted puts it back everywhere. A replaced version goes to <code>trash</code>. Recordings never leave this device.</div></div>`;
  };

  /* ---------------- Recently deleted (1.1.0) ----------------
     The same in every app of the suite. Games deleted here, removed by Clean up, or deleted on another computer (and so
     moved to trash here by a sync) are listed; Put back saves the game again, newer than its deletion, so a sync brings it
     back on every computer and in Champions Deck. */
  const WHY = { deleted: 'deleted here', 'deleted-elsewhere': 'deleted on another computer' };
  A.act.keptList = async () => {
    if (S.kept) { S.kept = null; A.rerender(); return; }
    S.cmp = null; S.kept = { rows: null }; A.rerender();
    try { S.kept.rows = await (await fetch('/api/trash', { cache: 'no-store' })).json(); } catch (e) { S.kept.rows = []; say(String(e.message || e)); }
    A.rerender();
  };
  A.act.keptBack = async el => {
    const r = await fetch('/api/trash/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: el.dataset.key }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { A.toast(j.error || 'Could not put it back.'); return; }
    A.history = null;
    A.toast(`Put back.${CME.drive && CME.drive.signedIn ? ' It comes back on your other computers and in Champions Deck at the next sync.' : ' It comes back in Champions Deck now, and on your other computers at the next sync.'}`, 5000);
    S.kept = null; await A.act.keptList();
  };
  function keptHTML() {
    const L = S.kept && S.kept.rows;
    if (!L) return '<div class="small muted" style="margin-top:8px">Looking in the trash…</div>';
    if (!L.length) return '<div class="small muted" style="margin-top:8px">Nothing deleted yet. Games you delete (here or on another computer) are kept here to put back.</div>';
    return `<div class="syncList" style="margin-top:8px"><div class="tiny">Newest first. Put back brings a game back here, in Champions Deck, and on your other computers at the next sync.</div>${L.map(x =>
      `<div class="keptRow"><span class="syncWho">${esc(x.opponent || 'no opponent read')}${x.result ? ` · ${x.result === 'win' ? 'Win' : 'Loss'}` : ''}</span><span class="tiny">${esc(A.fmtDate(x.playedAt) || x.id)}${x.turns ? ` · ${x.turns} turns` : ''} · ${esc(WHY[x.kind] || 'deleted')} ${esc(new Date(x.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${x.live ? ' · a newer copy is here' : ''}</span><button class="btn small" data-act="keptBack" data-key="${esc(x.key)}">Put back</button></div>`).join('')}</div>`;
  }

  /* ---------------- Saved / Saving / Not saved (1.0.0) ----------------
     The owner, 2026-12-08: "I can't tell if it's updating across the pages or in the data ... can you also add a Not
     Saved/Saving/Saved indicator at the bottom of the left section?" One line at the foot of the left column (New game,
     and a game's page), with where the games are: this browser, Champions Deck (the link on this site), Google Drive.
     The headline is the worst of them: Not saved, Saving…, Saved. Drive counts only once it has been used here. */
  const ago = iso => { const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString(); };
  let st = null, driveT = null;
  async function saveState() {
    try { st = await sw('status'); } catch { st = null; }
    const places = [];
    const sess = A.session || {};
    if (A.page === 'game' && A.dirty) places.push({ k: 'not', w: 'This browser', t: 'this game has changes not saved yet', act: 'saveOne', b: 'Save' });
    else if (sess.running) places.push({ k: 'ing', w: 'This browser', t: 'games are saved as each recording finishes' });
    else places.push({ k: 'ok', w: 'This browser', t: 'every game' });
    if (st) {
      const L = st.link;
      if (st.linking || !L || L.gen !== st.gen) places.push({ k: 'ing', w: 'Champions Deck', t: 'passing the games over' });
      else places.push({ k: 'ok', w: 'Champions Deck', t: `${L.n} game${L.n === 1 ? '' : 's'} ready, it takes them when it opens` + (st.held ? `; ${st.held} without a result stay here until they have one` : '') });
      const D = st.lastSync, on = CME.drive && CME.drive.signedIn;
      if (S.busy) places.push({ k: 'ing', w: 'Google Drive', t: 'syncing' });
      else if (D && D.gen === st.gen) places.push({ k: 'ok', w: 'Google Drive', t: 'synced ' + ago(D.at) });
      else if (D && on) { places.push({ k: 'ing', w: 'Google Drive', t: 'syncing shortly' }); if (!driveT) driveT = setTimeout(() => { driveT = null; A.act.syncNow(true); }, 20000); }
      else if (D) places.push({ k: 'not', w: 'Google Drive', t: `last synced ${ago(D.at)}; newer games aren't there yet`, act: 'syncNow', b: 'Sync' });
    }
    const worst = places.some(p => p.k === 'not') ? 'not' : places.some(p => p.k === 'ing') ? 'ing' : 'ok';
    const head = { not: 'Not saved', ing: 'Saving…', ok: 'Saved' }[worst];
    const html = `<span class="svHead sv-${worst}"><i></i>${head}</span>${places.map(p => `<span class="svPlace sv-${p.k}" title="${esc(p.w + ': ' + p.t)}"><i></i>${esc(p.w)}${p.k !== 'ok' ? ` <em>${esc(p.t)}</em>` : ''}${p.act ? ` <button class="btn small" data-act="${p.act}">${esc(p.b)}</button>` : ''}</span>`).join('')}`;
    for (const el of document.querySelectorAll('.saveInd')) if (el.innerHTML !== html) { el.innerHTML = html; el.dataset.state = worst; el.title = places.map(p => `${p.w}: ${p.k === 'ok' ? 'saved' : p.k === 'ing' ? 'saving' : 'not saved'} (${p.t})`).join('\n'); }
    return worst;
  }
  A.saveState = saveState;
  A.saveInd = () => '<div class="saveInd" aria-live="polite"></div>';
  setInterval(() => { if (document.visibilityState === 'visible' && document.querySelector('.saveInd')) saveState(); }, 2500);
})(window);
