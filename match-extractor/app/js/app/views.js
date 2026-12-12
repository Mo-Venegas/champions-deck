/* Pages: New game (extract), Game (the log + details), Games (history), Settings.
   What this app is for, in order: (1) a readable text log of the whole game, (2) the details
   Champions Deck's Battles page takes, as an import file. The Game page is laid out that way:
   the log is the page, the details sit beside it with one Export button. */
(function (root) {
  'use strict';
  /* v7: the web build (served from the website, data in this browser) sets window.CME_WEB. */
  const CME_WEB = !!(typeof window !== 'undefined' && window.CME_WEB);
  const CME_REPLAY = CME_WEB ? '/extract/replay/' : '/replay/';
  const CME = root.CME, A = CME.app, V = CME.vision;
  const { esc, fmtTime } = CME;

  const SPEEDS = {
    fast: { speed: 8, interval: 0.25, sweepEvery: 4 },
    balanced: { speed: 4, interval: 0.2, sweepEvery: 3 },
    thorough: { speed: 2, interval: 0.15, sweepEvery: 2 },
  };
  A.opts = { format: 'auto', mode: 'auto', team: '', speed: 'balanced' };

  /* =================================================================== NEW GAME */
  A.views.extract = main => {
    const S = A.session, O = A.opts;
    const teams = (A.deck && A.deck.teams) || [];
    const what = S.kind === 'videos' ? `${S.files.length} recordings, read one after another`
      : S.kind === 'video' && S.files[0] ? `${esc(S.files[0].name)}${S.files[0].size ? ` · ${(S.files[0].size / 1048576).toFixed(0)} MB` : ''}`
      : S.kind === 'shots' ? `${S.files.length} screenshot${S.files.length === 1 ? '' : 's'}` : '';
    /* 2026-10-11: three columns on one screen (The owner: use a 1080p screen's space, related things side
       by side): what to read and how | the read as it happens, then the games it gave | your
       recordings by day. Before, the same things stacked into 2.4 screens. */
    const found = S.results.length > 1 || (S.batchDone && S.results.length);
    /* 0.7.1: no page title or tagline on New game, All games or Settings (the top bar already names the page;
       the owner, 2026-12-07: "completely unnecessary and just taking up space"). All games' Import / Export buttons went
       with it: they opened the same window as the top bar's. */
    main.innerHTML = `<div class="page">
      <div class="cols c-extract">
        <section class="panel col addCol">
          <div class="ph"><span class="label">Add</span></div>
          ${A.fastHevc === false && A.playHevc === false && A.hevcSeen ? `<div class="panel alert" style="padding:10px 12px;margin-bottom:12px;box-shadow:inset 4px 0 0 var(--warn)"><b>This browser can't read iPhone recordings right now.</b> <span class="small">They're HEVC video, which it can neither decode nor play here. To fix it, ${esc(A.hevcFix())}. <a href="microsoft-edge:${esc(location.origin)}/">Open in Edge</a>. Screenshots, Showdown replays and H.264 videos still work.</span></div>` : ''}
          <label class="drop" data-drop="any">
            <b>Drop files here</b>
            <span class="tiny">or click to choose: recordings (no trimming needed), screenshots, or Showdown's downloaded replays (.html)</span>
            <input type="file" accept="video/*,.mov,.mp4,.m4v,.mkv,.webm,image/*,.html,.htm" multiple hidden data-act="pickFiles">
            <div class="files">${what}</div>
          </label>
          <div class="capRow">${A.cap ? `<div class="capLive"><video id="capPreview" muted autoplay playsinline></video>
              <div><b>Recording</b> <span id="capTime">0:00</span> <span class="tiny" id="capInfo"></span>
              <div class="row" style="margin-top:6px"><button class="btn small primary" data-act="capStop">Stop and read</button><button class="btn small" data-act="capCancel">Discard</button></div>
              <div class="tiny">Keep the captured tab or window showing the game. One recording can hold several games.</div></div></div>`
            : `<button class="btn small" data-act="capStart" data-k="screen" ${S.running ? 'disabled' : ''}>Capture a tab or window…</button><button class="btn small" data-act="capStart" data-k="camera" ${S.running ? 'disabled' : ''}>Capture card or camera…</button>
              <span class="tiny">Records a stream while you play (a Twitch or YouTube tab, OBS's preview, a capture card); stop it and it is read like a recording.${A.lastCapture ? ` <a href="${A.lastCapture.url}" download="${esc(A.lastCapture.name)}">Save the last capture</a>` : ''}</span>`}</div>
          <div class="opts">
            <div class="field"><span>Format</span>${A.seg('opt', O.format, [['auto', 'Auto'], ['doubles', 'Doubles'], ['singles', 'Singles']], 'data-k="format"')}</div>
            <div class="field"><span>Mode</span>${A.seg('opt', O.mode, [['auto', 'Auto'], ['ranked', 'Ranked'], ['casual', 'Casual'], ['private', 'Private']], 'data-k="mode"')}</div>
            <label class="field"><span>Saved team to link</span><select data-act="optTeam">
              <option value="">Match automatically</option>
              ${teams.map(t => `<option ${O.team === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
            <div class="field"><span>Video speed</span>${A.seg('opt', O.speed, [['fast', 'Fast'], ['balanced', 'Balanced'], ['thorough', 'Thorough']], 'data-k="speed"')}</div>
          </div>
          <div class="goRow">
            ${S.running ? '<button class="btn danger" data-act="cancel">Cancel</button>' : ''}
            <button class="btn primary big" data-act="start" ${S.running || !S.files.length ? 'disabled' : ''}>${S.running ? 'Reading…' : 'Extract'}</button>
          </div>
          <div class="addFoot tiny">
            ${A.fastHevc === false && A.playHevc !== false && A.hevcSeen ? `<div class="hint" style="margin-bottom:8px">${typeof VideoDecoder === 'undefined' ? 'This browser reads recordings by playing them' : 'This recording is HEVC (the iPhone\'s own screen recorder), which this browser reads by playing it'}: about half the video's length, window visible. <a href="microsoft-edge:${esc(location.origin)}/">Open in Edge</a> reads it fast and hidden. H.264 recordings read fast here.</div>` : ''}
            ${A.saveInd ? A.saveInd() : ''}
            ${CME_WEB ? 'Runs in this browser: no uploads, no AI. Keep this window visible while a video is read. Games are kept in this browser (Settings → Download a backup).' : `Runs on this laptop only: no uploads, no AI. Keep this window visible while a video is read. Games are saved to <code>${esc(A.config.dataDir)}</code>.`}
          </div>
        </section>
        <section class="panel col" id="runPanel">
          <div class="ph"><span class="label">${S.running ? 'Reading' : found ? (S.batchDone ? 'Games read' : 'Games in this recording') : 'Reading'}</span>${found ? `<span class="countPill">${S.results.length}</span>` : ''}</div>
          <div id="runStatus">${esc(S.lastStatus || '')}</div>
          <div class="progress" style="margin-top:8px"><i id="pScan"></i></div>
          <div class="frameBox"><canvas id="liveFrame" width="640" height="300"></canvas>${S.running || S.lastFrame ? '' : '<div class="idle">Pick a recording on the right, or drop files on the left. The video shows here as it is read, with the areas being read outlined.</div>'}</div>
          ${found && !S.running ? `<div class="results">${S.results.map(A.matchCard).join('')}</div>`
            : `<div class="feed" id="feed">${S.log.slice(-200).reverse().map(feedRow).join('') || '<span class="faint">Battle lines appear here as they are read.</span>'}</div>`}
        </section>
        <section class="panel col" id="recPanel"><div class="ph"><span class="label">Your recordings</span></div><div class="muted small">Looking…</div></section>
      </div></div>`;
    if (S.lastFrame) drawLive(S.lastFrame.canvas, S.lastFrame.regions);
    if (A.saveState) A.saveState();
    showRecordings();
  };

  /* Recordings in your recording folders: tick any number and read them one after another,
     or read one with its own button. Folders are added with the Windows folder picker (or
     by typing a path) and remembered in config.json. */
  A.recSel = A.recSel || new Set();
  /* Where the fast decoder can't read iPhone video (Firefox, Waterfox), try opening the newest .MP4
     by playback once, so a browser that can't play it either is said before a batch starts.
     canPlayType can't tell: Waterfox answered "probably" with hardware acceleration off and then
     failed every file (2026-10-05). Opening a video only reads its first few KB. */
  async function probeHevc(list) {
    if (A._hevcProbed || A.fastHevc !== false || A.session.running) return;
    const r = list.find(x => /\.mp4$/i.test(x.name));
    if (!r) return;
    A._hevcProbed = true;
    let src = null, result = 'plays';
    try {
      src = new CME.VideoSource(r.file || { url: r.url, name: r.name });
      await Promise.race([src.ready, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]);
    } catch (e) {
      result = String(e && e.message || e);
      if (/could not decode/i.test(result)) { A.playHevc = false; if (A.page === 'extract' && !A.session.running) A.rerender(); }
    } finally { try { src && src.dispose && src.dispose(); } catch { } }
    CME.store.log({ kind: 'playback-probe', file: r.name, result });
  }

  /* 0.9.0 (The owner, 2026-12-08, on Waterfox: "there's no way to improve the Waterfox experience ...?"): the note about iPhone
     recordings showed whenever the browser lacked a fast HEVC decoder, even for H.264 recordings, which Firefox-family
     browsers read fast. It now shows only once a file that is HEVC is added (its codec is read from the file's header). */
  async function codecProbe(files) {
    if (A.fastHevc !== false || A.hevcSeen) return;
    if (!CME.CodecSource || !CME.CodecSource.supported()) { A.hevcSeen = true; if (A.page === 'extract') A.rerender(); return; }   /* no WebCodecs: every file is played */
    for (const f of files.slice(0, 3)) {
      try { await new CME.CodecSource(f).ready; }
      catch (e) { if (/hvc1|hev1/i.test(String(e && e.message || e))) { A.hevcSeen = true; if (A.page === 'extract') A.rerender(); return; } }
    }
  }
  async function showRecordings() {
    let list = [], folders = [];
    if (CME_WEB) list = await webRecordings();
    else try { [list, folders] = await Promise.all([fetch('/api/recordings').then(r => r.json()), fetch('/api/recording-folders').then(r => r.json())]); } catch { }
    const el = A.$('#recPanel');
    if (!el) return;
    A._recs = list;
    probeHevc(list);
    const busy = A.session.running;
    const key = r => r.dir + '|' + r.name;
    for (const k of [...A.recSel]) if (!list.some(r => key(r) === k)) A.recSel.delete(k);
    const nSel = list.filter(r => A.recSel.has(key(r))).length;
    /* Grouped by the day they were recorded (a session), each with the games it gave as W/L
       chips (click one to open that game), so what is read and how it went shows at a glance. */
    const dayKey = r => { const d = new Date(r.modified); return isNaN(d) ? '' : d.toDateString(); };
    const days = [];
    list.forEach((r, i) => { const k = dayKey(r); let d = days[days.length - 1]; if (!d || d.k !== k) days.push(d = { k, items: [] }); d.items.push([r, i]); });
    const dayLabel = k => { const d = new Date(k); return isNaN(d) ? 'Unknown day' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };
    const time = r => { const d = new Date(r.modified); return isNaN(d) ? '' : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
    /* "ScreenRecording_10-03-2026 12-45-35_1-00.09.46.009-00.21.35.818-seg2.MP4" -> "piece 2 · 09:46–21:35" */
    const what = r => {
      const cut = /-(\d\d)\.(\d\d)\.(\d\d)\.\d+-(\d\d)\.(\d\d)\.(\d\d)\.\d+-seg(\d+)/i.exec(r.name);
      const mmss = (h, m, s) => `${+h ? h + ':' : ''}${m}:${s}`;
      const ext = (/\.(\w+)$/.exec(r.name) || [, ''])[1].toUpperCase();
      /* iPhone names: ScreenRecording_<date> <time>_1.MP4; anything after that "_1" (a second file, a re-encode) is kept. */
      const extra = /^ScreenRecording_\S+ \S+?_\d+(.*)\.\w+$/i.exec(r.name);
      const base = cut ? `piece ${cut[7]} · ${mmss(cut[1], cut[2], cut[3])}–${mmss(cut[4], cut[5], cut[6])}`
        : extra ? [ext, extra[1].replace(/^_/, '') || null].filter(Boolean).join(' · ') : r.name;
      return `${base} · ${(r.size / 1048576).toFixed(0)} MB`;
    };
    const wl = r => (r.results || '').split('').map((c, j) => `<b class="${c}" data-act="open" data-id="${esc((r.gameIds || [])[j] || '')}" title="Open game ${j + 1}">${c}</b>`).join('');
    const unread = list.filter(r => !r.read).length;
    el.innerHTML = `
      <div class="ph"><span class="label">Your recordings</span><span class="countPill">${list.length}${unread ? ` · ${unread} unread` : ''}</span><span class="grow"></span>
        <button class="btn small" data-act="recSelNew" ${busy || !unread ? 'disabled' : ''}>Select unread</button>
        <button class="btn small" data-act="recSelNone" ${busy || !nSel ? 'disabled' : ''}>Clear</button>
        <button class="btn small primary" data-act="recReadSel" ${busy || !nSel ? 'disabled' : ''}>Read selected${nSel ? ` (${nSel})` : ''}</button></div>
      ${CME_WEB ? `<div class="folders"><button class="btn small" data-act="webAddRecs">Add recordings…</button><input type="file" id="webRecInput" accept="video/*,.mov,.mp4,.m4v,.mkv,.webm" multiple hidden data-act="webRecPicked" data-on="change"><span class="tiny">Listed while this tab is open; read ones keep their games. Or drop files on the left.</span></div>` : ''}
      <div class="folders" ${CME_WEB ? 'style="display:none"' : ''}>${folders.map(f => `<span class="folder" title="${esc(f.path)}"><a href="#" data-act="revealRec" data-p="${esc(f.path)}">${esc(f.label)}</a>${f.main ? '' : ` <button class="x" data-act="recFolderDel" data-p="${esc(f.path)}" title="Stop listing this folder">✕</button>`}</span>`).join('')}
        <button class="btn small" data-act="recFolderPick" title="Choose a folder with the Windows folder picker">Add folder…</button>
        <input type="text" placeholder="…or paste a folder path" data-act="recFolderType" data-on="change"></div>
      <div class="scroll">${list.length ? `<div class="recs">${days.map(d => {
          const res = d.items.map(([r]) => r.results || '').join('');
          const w = (res.match(/W/g) || []).length, l = (res.match(/L/g) || []).length;
          return `<div class="day">${esc(dayLabel(d.k))}<span class="faint">${d.items.length} recording${d.items.length === 1 ? '' : 's'}${w + l ? ` · ${w}–${l}` : ''}</span></div>` +
            d.items.map(([r, i]) => `<label class="rec ${A.recSel.has(key(r)) ? 'sel' : ''}" title="${esc(r.name)}">
              <input type="checkbox" data-act="recTick" data-i="${i}" ${A.recSel.has(key(r)) ? 'checked' : ''} ${busy ? 'disabled' : ''}>
              <span class="when">${esc(time(r))}</span>
              <span class="what">${esc(what(r))}</span>
              <span class="wl">${wl(r)}</span>
              <button class="btn small ${r.read ? '' : 'primary'}" data-act="readRec" data-i="${i}" ${busy ? 'disabled' : ''}>${r.read ? 'Read again' : 'Read'}</button></label>`).join('');
        }).join('')}</div>`
        : `<div class="muted small">${CME_WEB ? 'No recordings added yet. Add recordings above, or drop files on the left.' : 'No recordings in these folders yet. Add a folder above, or drop files on the left.'}</div>`}</div>`;
  }
  const recItem = r => r.file || ({ name: r.name, url: r.url, size: r.size, lastModified: Date.parse(r.modified) });
  /* Web (v7): the recordings list is the video files added in this tab, each joined with the saved games
     read from it by file name, as server.js /api/recordings does. */
  A.webRecs = A.webRecs || [];
  async function webRecordings() {
    const games = await CME.store.list().catch(() => []);
    return A.webRecs.map(r => {
      const gs = games.filter(g => g.sourceFile === r.name).sort((a, b) => (a.sourceStart || 0) - (b.sourceStart || 0));
      return { ...r, read: gs.length > 0, results: gs.map(g => g.result === 'win' ? 'W' : g.result === 'loss' ? 'L' : '?').join(''), gameIds: gs.map(g => g.id) };
    }).sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
  }
  function webAddFiles(files) {
    for (const f of files) {
      if (A.webRecs.some(r => r.name === f.name && r.size === f.size)) continue;
      const start = CME.recordingStart(f.name);
      A.webRecs.push({ name: f.name, dir: 'web', file: f, size: f.size, modified: new Date(start || f.lastModified).toISOString() });
    }
  }
  A.act.webAddRecs = () => { const i = A.$('#webRecInput'); if (i) i.click(); };
  A.act.webRecPicked = el => { webAddFiles([...el.files]); el.value = ''; showRecordings(); };
  A.act.readRec = el => {
    const r = (A._recs || [])[+el.dataset.i];
    if (!r || A.session.running) return;
    A.act.runQueue([recItem(r)]);
  };
  A.act.recTick = el => {
    const r = (A._recs || [])[+el.dataset.i];
    if (!r) return;
    const k = r.dir + '|' + r.name;
    if (el.checked) A.recSel.add(k); else A.recSel.delete(k);
    showRecordings();
  };
  A.act.recSelNew = () => { for (const r of A._recs || []) if (!r.read) A.recSel.add(r.dir + '|' + r.name); showRecordings(); };
  A.act.recSelNone = () => { A.recSel.clear(); showRecordings(); };
  /* Oldest first, so games are read (and listed) in the order they were played. */
  A.act.recReadSel = () => {
    const picked = (A._recs || []).filter(r => A.recSel.has(r.dir + '|' + r.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    A.recSel.clear();
    A.act.runQueue(picked.map(recItem));
  };
  const folderCall = async (method, body) => {
    const r = await fetch('/api/recording-folders', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    return j;
  };
  A.act.recFolderPick = async () => {
    A.toast('Choose a folder in the window that opens (it may be behind this one).', 5000);
    try { const j = await folderCall('POST', { pick: true }); if (j.added) A.toast('Added ' + j.added); showRecordings(); }
    catch (e) { A.toast('Could not add the folder: ' + e.message, 6000); }
  };
  A.act.recFolderType = async el => {
    const p = el.value.trim().replace(/^"|"$/g, '');
    if (!p) return;
    try { await folderCall('POST', { path: p }); el.value = ''; showRecordings(); }
    catch (e) { A.toast('Could not add the folder: ' + e.message, 6000); }
  };
  A.act.recFolderDel = async el => {
    try { await folderCall('DELETE', { path: el.dataset.p }); showRecordings(); }
    catch (e) { A.toast(e.message, 6000); }
  };
  A.act.revealRec = el => CME.store.reveal(el.dataset.p).catch(e => A.toast(e.message));

  const feedRow = r => `<div><span class="t">${fmtTime(r.t)}</span><span class="${r.ok ? '' : 'text'}">${esc(r.text)}</span></div>`;
  A.act.opt = el => { A.opts[el.getAttribute('data-k')] = el.dataset.v; A.rerender(); };
  A.act.optTeam = el => { A.opts.team = el.value; };
  function takeFiles(files) {
    /* Showdown replays, game logs and Champions Deck files dropped here are imported, not read. */
    const docs = files.filter(f => /\.(html?|log|md|json|txt)$/i.test(f.name));
    if (docs.length) {
      (async () => {
        const texts = [];
        for (const f of docs) texts.push({ name: f.name, text: await f.text() });
        const res = await A.importTexts(texts).catch(e => [{ msg: 'Import failed: ' + e.message }]);
        A.toast(res.map(r => r.msg).join(' · '), 8000);
        if (A.page === 'games') A.rerender();
      })();
      files = files.filter(f => !docs.includes(f));
      if (!files.length) return;
    }
    const vids = files.filter(f => f.type.startsWith('video/') || /\.(mov|mp4|m4v|mkv|webm)$/i.test(f.name));
    if (CME_WEB && vids.length) webAddFiles(vids);
    if (vids.length) codecProbe(vids);
    const imgs = files.filter(f => f.type.startsWith('image/'));
    if (vids.length > 1) { A.session.kind = 'videos'; A.session.files = vids; }
    else if (vids.length) { A.session.kind = 'video'; A.session.files = [vids[0]]; }
    else if (imgs.length) { A.session.kind = 'shots'; A.session.files = imgs; }
    A.rerender();
  }
  A.act.pickFiles = el => takeFiles([...el.files]);

  /* ---- Capture (2026-12-05, rebuild plan "live capture", first step: capture, then read) ----
     The reader seeks back and forth in a video (team screens, the picture's geometry), so a stream
     is recorded in the browser (MediaRecorder) and read as a recording when it stops: the same,
     tested reader, and the recording can be kept. Sources: a shared tab or window (getDisplayMedia:
     Twitch, YouTube, OBS's preview...) or a capture card / camera (getUserMedia). Each start and
     stop is logged (source, size, frame rate, format) so a capture that reads badly can be traced. */
  const capMime = () => ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    .find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
  A.act.capStart = async el => {
    if (A.cap || A.session.running) return;
    const kind = el.dataset.k;
    if (!navigator.mediaDevices || !window.MediaRecorder) { A.toast('This browser can\'t record a stream.', 6000); return; }
    let stream;
    try {
      stream = kind === 'camera'
        ? await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false })
        : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: false });
    } catch (e) { A.toast('Capture did not start: ' + (e && e.message || e), 7000); return; }
    const mime = capMime();
    let rec;
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : undefined); }
    catch (e) { stream.getTracks().forEach(x => x.stop()); A.toast('Recording did not start: ' + e.message, 7000); return; }
    const track = stream.getVideoTracks()[0], s = track.getSettings ? track.getSettings() : {};
    A.cap = { stream, rec, chunks: [], started: new Date(), kind, mime: rec.mimeType || mime, w: s.width, h: s.height, fps: s.frameRate, keep: true };
    rec.ondataavailable = e => { if (e.data && e.data.size && A.cap) A.cap.chunks.push(e.data); };
    rec.onstop = () => capDone();
    track.addEventListener('ended', () => A.act.capStop());   /* sharing stopped from the browser's own bar */
    rec.start(4000);
    CME.store.log({ kind: 'capture-start', source: kind, mime: A.cap.mime, width: s.width, height: s.height, frameRate: s.frameRate, label: track.label });
    A.cap.tick = setInterval(() => {
      const c = A.cap; if (!c) return;
      const v = A.$('#capPreview'); if (v && v.srcObject !== c.stream) v.srcObject = c.stream;
      const t = A.$('#capTime'); if (t) t.textContent = fmtTime((Date.now() - c.started) / 1000);
      const i = A.$('#capInfo'); if (i) i.textContent = `${c.w || '?'}×${c.h || '?'} · ${Math.round(c.fps || 0)} fps · ${(c.mime || '').split(';')[0]}`;
    }, 500);
    A.rerender();
  };
  A.act.capStop = () => { if (A.cap && A.cap.rec.state !== 'inactive') A.cap.rec.stop(); };
  A.act.capCancel = () => { if (!A.cap) return; A.cap.keep = false; A.act.capStop(); };
  function capDone() {
    const c = A.cap; if (!c) return;
    A.cap = null; clearInterval(c.tick);
    c.stream.getTracks().forEach(x => x.stop());
    const p2 = n => String(n).padStart(2, '0'), d = c.started;
    const ext = /mp4/.test(c.mime) ? 'mp4' : 'webm';
    const name = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}-capture.${ext}`;
    const file = new File(c.chunks, name, { type: (c.mime || 'video/webm').split(';')[0], lastModified: Date.now() });
    CME.store.log({ kind: 'capture-stop', source: c.kind, file: name, size: file.size, seconds: Math.round((Date.now() - d) / 1000), kept: c.keep });
    if (!c.keep || !file.size) { A.rerender(); if (c.keep) A.toast('Nothing was recorded.', 5000); return; }
    if (A.lastCapture) URL.revokeObjectURL(A.lastCapture.url);
    A.lastCapture = { name, url: URL.createObjectURL(file) };
    if (CME_WEB) webAddFiles([file]);
    A.rerender();
    A.act.runQueue([file]);
  }
  document.addEventListener('dragover', e => { const d = e.target.closest && e.target.closest('.drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  document.addEventListener('dragleave', e => { const d = e.target.closest && e.target.closest('.drop'); if (d) d.classList.remove('over'); });
  document.addEventListener('drop', e => {
    const d = e.target.closest && e.target.closest('.drop');
    if (!d) return;
    e.preventDefault(); d.classList.remove('over');
    takeFiles([...e.dataTransfer.files]);
  });

  function drawLive(src, regions) {
    const c = A.$('#liveFrame');
    if (!c) return;
    const W = src.videoWidth || src.width, H = src.videoHeight || src.height;
    c.width = 640; c.height = Math.round(640 * H / W);
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0, c.width, c.height);
    const box = (r, color) => { if (!r) return; g.strokeStyle = color; g.lineWidth = 2; g.strokeRect(r.x * c.width, r.y * c.height, r.w * c.width, r.h * c.height); };
    if (regions) { box(regions.message, '#38b8c7'); box(regions.moveMenu, '#e8b04b'); box(regions.popupYou, '#3fbf7f'); box(regions.popupOpp, '#e35d6a'); }
  }

  A.act.cancel = () => { if (A.session.queue) A.session.queue.stop = true; if (A.session.abort) A.session.abort.abort(); };
  /* Several recordings, read one after another. Each is saved as it finishes; the page stays
     here and lists every game at the end. Cancel stops after keeping what was read so far. */
  A.act.runQueue = async items => {
    const S = A.session;
    if (S.running || !items.length) return;
    if (items.length === 1) { S.kind = 'video'; S.files = [items[0]]; return A.act.start(); }
    const q = S.queue = { items: items.slice(), i: 0, results: [], failed: [], stop: false, halted: null };
    let streak = 0, lastWhy = null;
    for (q.i = 0; q.i < q.items.length && !q.stop; q.i++) {
      S.kind = 'video'; S.files = [q.items[q.i]]; S.lastError = null;
      const ok = await A.act.start({ stay: true, label: `${q.i + 1} of ${q.items.length}` });
      if (ok) { q.results.push(...S.results); streak = 0; continue; }
      const why = S.lastError || 'unknown error';
      q.failed.push({ name: q.items[q.i].name, why });
      /* 2026-10-05: 39 of 42 failed one after another for the same reason (Waterfox could not decode
         iPhone video) and the summary only listed names. Three in a row that this browser can't decode
         stop the batch: the rest would fail the same way. */
      streak = why === lastWhy ? streak + 1 : 1; lastWhy = why;
      if (streak >= 3 && /decode/i.test(why)) { q.halted = why; q.i++; break; }
    }
    S.results = q.results;
    /* Failures grouped by reason, so one cause reads as one line. */
    const byWhy = new Map();
    for (const f of q.failed) byWhy.set(f.why, [...(byWhy.get(f.why) || []), f.name]);
    const failed = [...byWhy].map(([why, names]) => `could not read ${names.length === 1 ? names[0] : `${names.length} recordings`}: ${why}`).join('; ');
    const left = q.items.length - q.i;
    S.lastStatus = `${q.stop ? 'Stopped. ' : q.halted ? 'Stopped early: three in a row could not be decoded, so the rest would fail too. ' : ''}Read ${q.i} of ${q.items.length} recording${q.items.length === 1 ? '' : 's'}: ${q.results.length} game${q.results.length === 1 ? '' : 's'} saved${failed ? `; ${failed}` : ''}${q.halted && left ? `; ${left} not tried` : ''}.`;
    S.queue = null; S.batchDone = true;
    if (A.page === 'extract') A.rerender();
  };
  A.act.start = async ({ stay = false, label = null } = {}) => {
    const S = A.session, O = A.opts;
    if (!S.files.length || S.running) return false;
    /* Several videos dropped at once: read them one after another. */
    if (S.kind === 'videos' && !stay) return A.act.runQueue(S.files.slice());
    S.running = true; S.results = []; S.log = []; S.lastStatus = ''; S.batchDone = false;
    S.abort = new AbortController();
    A.rerender();
    const status = msg => { S.lastStatus = (label ? `[${label}] ${S.files[0].name}: ` : '') + msg; const el = A.$('#runStatus'); if (el) el.textContent = S.lastStatus; };
    let ok = false;
    const progress = (phase, f) => { const el = A.$('#pScan'); if (el) el.style.width = (f * 100).toFixed(1) + '%'; };
    const line = (t, text, evs) => {
      const r = { t, text, ok: evs.some(e => e.type !== 'text') };
      S.log.push(r);
      const f = A.$('#feed');
      if (f) { const ph = f.querySelector(':scope > span.faint'); if (ph) ph.remove(); f.insertAdjacentHTML('afterbegin', feedRow(r)); if (f.children.length > 250) f.lastElementChild.remove(); }
    };
    const frame = (src, regions) => { const snap = V.snapshot(src, 640); S.lastFrame = { canvas: snap, regions }; drawLive(snap, regions); };
    const opts = { ...SPEEDS[O.speed], format: O.format, mode: O.mode, teamName: O.team || null, signal: S.abort.signal };
    try {
      const out = S.kind === 'video'
        ? await A.extractor.video(S.files[0], opts, { status, progress, line, frame })
        : await A.extractor.screenshots(S.files, opts, { status, progress, frame });
      /* Re-reading a recording replaces its games rather than adding copies: a game from the
         same file starting within a minute or so of a saved one takes that game's id (and
         Champions Deck id), even if its start time came out a second different this time. */
      const saved = await CME.store.list().catch(() => []);
      const sameTime = (s, m, ms) => s.playedAt && m.playedAt && Math.abs(Date.parse(s.playedAt) - Date.parse(m.playedAt)) < ms;
      for (const m of out.matches) {
        const src = m.source || {};
        const same = saved.find(s => s.sourceFile && s.sourceFile === src.file && s.id !== m.id &&
          ((s.sourceStart != null && src.start != null && Math.abs(s.sourceStart - src.start) < 90) || sameTime(s, m, 90e3)))
          /* The same game read from another file: the whole session recording after its cut
             pieces (2026-10-04), or the other way round. Same start time, same game: it takes
             that game's name and Champions Deck id instead of becoming a second copy. */
          || saved.find(s => s.id !== m.id && sameTime(s, m, 30e3));
        if (same) { m.id = same.id; m.deckId = same.deckId || null; }
      }
      /* From another file, a read never replaces a better one, and a piece of a saved game is
         not a game. 2026-10-04: the 1080p copy of the first recording replaced that game (ASTA,
         win, 15 turns) with a broken read (6 turns, no result), and saved its second half as a
         new game starting 3 minutes into it. Better = has a result when the other hasn't, then
         more turns. Re-reading the SAME file still always replaces (that is how a fix is
         applied). Skipped games are said in the status line. */
      const worse = (m, s) => (!!s.result - !!m.result) || ((s.turnCount || 0) - (m.turnCount || 0));
      const inside = (m, s) => s.playedAt && m.playedAt && s.seconds &&
        Date.parse(m.playedAt) > Date.parse(s.playedAt) + 30e3 && Date.parse(m.playedAt) < Date.parse(s.playedAt) + s.seconds * 1000;
      const kept = [];
      out.matches = out.matches.filter(m => {
        const file = (m.source && m.source.file) || null;
        const other = s => s.sourceFile && file && s.sourceFile !== file;
        const s = saved.find(x => x.id === m.id && other(x) && worse(m, x) > 0) || saved.find(x => other(x) && x.id !== m.id && inside(m, x));
        if (s) kept.push(`${m.id} (${s.id} from another recording is more complete)`);
        return !s;
      });
      /* Never replace a different game. Two files can come out with the same id for different
         games (two files with no time in the name); the second gets its own id instead of
         taking the first one's place. Same game = start times within 30 s. */
      const taken = new Map(saved.map(s => [s.id, s]));
      for (const m of out.matches) {
        const file = (m.source && m.source.file) || null, s = taken.get(m.id);
        if (s && s.sourceFile && file && s.sourceFile !== file && !sameTime(s, m, 30e3)) {
          let k = 2;
          while (taken.has(`${m.id}-${k}`)) k++;
          m.id = `${m.id}-${k}`; m.deckId = null;
          if (m.source) m.source.id = m.id;
        }
        taken.set(m.id, { id: m.id, sourceFile: file, playedAt: m.playedAt });
      }
      for (const m of out.matches) await CME.store.save(m, { fresh: true });
      S.results = out.matches;
      ok = true;
      const r = out.report || {};
      status(`${S.abort.signal.aborted ? 'Cancelled; kept what was read. ' : ''}${out.matches.length} game${out.matches.length === 1 ? '' : 's'} saved${r.scanSeconds ? ` · read in ${Math.round(r.scanSeconds / 60 * 10) / 10} min` : ''}.${kept.length ? ` Not saved: ${kept.join('; ')}.` : ''}`);
      /* One recording with one game: straight to it. Several: list them. */
      if (!stay && out.matches.length === 1) { S.running = false; A.current = await CME.store.get(out.matches[0].id); A.go('game'); return true; }
    } catch (e) {
      console.error(e);
      /* The reason is kept for a batch's summary and the log, so a failure is never just "could not read". */
      S.lastError = A.readableError(e);
      CME.store.log({ kind: 'extract-error', file: S.files[0] && S.files[0].name, error: String(e && e.message || e) });
      status('Failed: ' + S.lastError);
      if (!stay) A.toast(S.lastError, 10000);
    } finally {
      S.running = false;
      if (A.page === 'extract') A.rerender();
    }
    return ok;
  };

  function matchCard(m) {
    const you = m.you && m.you.preview ? m.you.preview.map(p => p.id) : m.you || [];
    const opp = m.opp && m.opp.preview ? m.opp.preview.map(p => p.id) : m.opp || [];
    const yb = new Set(m.you && m.you.brought ? m.you.brought : m.youBrought || []);
    const ob = new Set(m.opp && m.opp.brought ? m.opp.brought : m.oppBrought || []);
    const oppName = typeof m.opponent === 'string' ? m.opponent : (m.opponent && m.opponent.name);
    const issues = m.issues != null ? m.issues : (m.review ? m.review.issues.filter(i => i.level === 'warn').length : 0);
    const yl = new Set(m.you && m.you.leads ? m.you.leads : m.youLeads || []);
    const ol = new Set(m.opp && m.opp.leads ? m.opp.leads : m.oppLeads || []);
    /* As Champions Deck's History: brought ones bright, leads glowing, the ones left behind dimmed. */
    const sprites = (ids, b, l) => ids.filter(Boolean).map(id => A.img(id, `sp ${b.size && !b.has(id) ? 'dim' : ''} ${l.has(id) ? 'lead' : ''}`)).join('');
    const when = m.playedAt || m.createdAt;
    const t = when ? new Date(when).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
    return `<div class="mcard ${m.result || ''}" data-act="open" data-id="${esc(m.id)}" title="${esc([A.fmtDate(when), m.teamName ? 'team ' + m.teamName : null, issues ? `${issues} thing${issues === 1 ? '' : 's'} to check` : null].filter(Boolean).join(' · '))}">
      <div class="who"><span class="pill ${m.result || ''}">${m.result ? m.result.toUpperCase() : '?'}</span><b>${esc(oppName || 'Unknown opponent')}</b>
        <span class="meta">${esc([t, m.format, m.mode && m.mode !== 'unknown' ? m.mode : null, m.turnCount ? m.turnCount + ' turns' : null].filter(Boolean).join(' · '))}</span></div>
      <div class="right">${issues ? `<span class="pill warn" title="${issues} to check">⚠ ${issues}</span>` : ''}</div>
      <div class="sides"><div class="sprites"><span class="side">You</span>${sprites(you, yb, yl)}${m.teamName ? `<span class="tname" title="Your saved team">${esc(m.teamName)}</span>` : ''}</div><div class="sprites them"><span class="side">Them</span>${sprites(opp, ob, ol)}</div></div>
    </div>`;
  }
  A.matchCard = matchCard;
  A.act.open = async el => {
    if (!el.dataset.id) return;
    if (A.page === 'game' && A.dirty && !confirm('This game has unsaved changes. Leave without saving?')) return;
    /* The tab you were on stays (reading replays game after game), except fixing lines. */
    try { A.current = await CME.store.get(el.dataset.id); A.dirty = false; A.fixMode = false; if (A.gameTab === 'fix') A.gameTab = 'log'; A.go('game'); }
    catch (e) { A.toast('Could not open: ' + e.message); }
  };

  /* =================================================================== GAME */
  A.views.game = main => {
    const m = A.current;
    if (!m) { A.go('games'); return; }
    const o = m.overrides || (m.overrides = {});
    const teams = (A.deck && A.deck.teams) || [];
    const fmt = m.format || 'doubles';
    const warn = m.review.issues.filter(i => i.level === 'warn');
    /* 2026-10-11: one screen, related things side by side: your team | what happened (the log, fixing
       it, the replay, the team screens, the details) | their team. Before, all of it stacked into
       2.4 screens with the teams under the details. */
    const tab = A.gameTab || 'log';
    const hasPlay = (m.turns || []).some(t => t.events && t.events.length);
    const tabs = [['log', 'Log'], ['fix', 'Fix lines'], ['replay', 'Replay', !hasPlay], ['screens', 'Team screens'], ['details', 'Details']];
    /* Narrower windows (1000–1399 px) show one team beside the tabs; the switch flips which (CSS shows it only then). */
    const theirs = m.opponent.name ? m.opponent.name + "'s team" : 'Their team';
    const teamCol = side => `<section class="panel col team team-${side}">
        <div class="ph"><span class="label">${side === 'you' ? 'Your team' : esc(theirs)}</span><span class="faint small">${CME.LEADS[fmt]} lead · ${CME.BRING[fmt] - CME.LEADS[fmt]} back</span>
          <button class="btn small sideFlip" data-act="teamSide" data-v="${side === 'you' ? 'opp' : 'you'}">${side === 'you' ? esc(theirs) + ' ›' : '‹ Your team'}</button></div>
        <div class="scroll"><div class="slots">${slotsFor(m, side).map(s => slotHtml(m, side, s)).join('')}</div></div>${side === 'you' && A.saveInd ? A.saveInd() : ''}</section>`;
    const body = tab === 'fix'
      ? `${A.reviewVideoUrl ? `<div class="videoBox" style="margin-bottom:10px"><video id="rvVideo" src="${A.reviewVideoUrl}" controls muted></video></div>` : ''}
        <div class="hint" style="margin-bottom:10px">Click a line to correct it; ✕ removes it; orange lines were read but not understood. ${A.reviewVideoUrl ? 'Click a time to jump the video there.' : 'Attach the recording (Team screens) to jump to any line\'s time.'}</div><div class="log">${logHtml(m)}</div>`
      : tab === 'replay' ? `<iframe class="replayFrame" src="${CME_REPLAY}${encodeURIComponent(m.id)}" title="Showdown replay"></iframe>`
      : tab === 'screens' ? `<div class="shots">
          ${m.frames && m.frames.preview ? `<div><div class="label" style="margin-bottom:6px">Team select</div><img class="previewImg" src="${esc(m.frames.preview)}"></div>` : ''}
          ${m.frames && m.frames.standby ? `<div><div class="label" style="margin-bottom:6px">Standing by</div><img class="previewImg" src="${esc(m.frames.standby)}"></div>` : ''}
          ${!(m.frames && (m.frames.preview || m.frames.standby)) ? '<div class="muted">No team screens were kept for this game.</div>' : ''}</div>
          <div class="videoBox" style="margin-top:12px">${A.reviewVideoUrl ? `<video id="rvVideo" src="${A.reviewVideoUrl}" controls muted></video>` : `<label class="btn small">Attach the recording<input type="file" accept="video/*,.mov,.mp4" hidden data-act="attachVideo"></label> <span class="tiny">to jump to any line's time from Fix lines.</span>`}</div>`
      : tab === 'details' ? `${warn.length ? `<ul class="issues">${warn.map(i => `<li class="warn">${esc(i.msg)}</li>`).join('')}</ul>` : '<div class="small ok" style="margin-bottom:12px">Nothing flagged.</div>'}
          <div class="fields">
            <div class="field"><span>Result</span>${A.seg('rv', m.result || '', [['win', 'Win', 'win'], ['loss', 'Loss', 'loss']], 'data-k="result"')}</div>
            <div class="field"><span>Format</span>${A.seg('rv', m.format || '', [['doubles', 'Doubles'], ['singles', 'Singles']], 'data-k="format"')}</div>
            <label class="field"><span>Opponent</span><input type="text" value="${esc(m.opponent.name)}" data-act="rvText" data-k="opponent"></label>
            <label class="field"><span>Saved team</span><select data-act="rvTeam"><option value="">—</option>${teams.map(t => `<option ${m.teamName === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
            <div class="field"><span>Mode</span>${A.seg('rv', m.mode || 'unknown', [['ranked', 'Ranked'], ['casual', 'Casual'], ['private', 'Private'], ['showdown', 'Showdown']], 'data-k="mode"')}</div>
            <label class="field"><span>Tags</span><input type="text" value="${esc((m.tags || []).join(', '))}" data-act="rvTags"></label>
            <label class="field wide"><span>Note</span><input type="text" value="${esc(o.note || '')}" data-act="rvText" data-k="note"></label>
          </div>
          <div class="row" style="margin-top:14px"><span class="tiny grow">${esc(sourceLine(m))}</span><button class="btn small danger" data-act="deleteOne">Delete game</button></div>`
      : `<pre class="gamelog">${esc(CME.toText(m))}</pre>`;
    main.innerHTML = `<div class="page">
      <div class="pageHead gameHead">
        <div><h1>${m.result ? `<span class="pill ${m.result} big">${m.result === 'win' ? 'WIN' : 'LOSS'}</span>` : '<span class="pill warn big">?</span>'} vs ${esc(m.opponent.name || 'unknown opponent')}</h1>
          <div class="meta">${esc([fmt[0].toUpperCase() + fmt.slice(1), m.mode !== 'unknown' ? m.mode : null, m.turnCount ? m.turnCount + ' turns' : null, A.fmtDate(m.playedAt || m.createdAt), m.teamName || null].filter(Boolean).join(' · '))}</div></div>
        <div class="actions">
          <span class="gnav" id="gnav"></span>
          ${A.dirty ? '<button class="btn gold" data-act="saveOne">Save changes</button>' : ''}
          <button class="btn" data-act="copyLog" title="Copy the game log">Copy log</button>
          <button class="btn" data-act="exportOne" data-fmt="game" title="Both teams with everything found, and this log: for analysis">Game file</button>
          <button class="btn primary" data-act="exportOne" data-fmt="deck" title="Champions Deck → Battles → Import">Export for Champions Deck</button>
        </div>
      </div>
      ${warn.length ? `<div class="flags">${warn.map(i => `<span class="flag" data-act="gameTab" data-v="details" title="Open Details">${esc(i.msg)}</span>`).join('')}</div>` : ''}
      <div class="cols c-game" data-side="${A.teamSide === 'opp' ? 'opp' : 'you'}">
        ${teamCol('you')}
        <section class="panel col gmain">
          <div class="ph"><div class="tabs">${tabs.map(([v, l, off]) => `<button data-act="gameTab" data-v="${v}" class="${tab === v ? 'on' : ''}" ${off ? 'disabled title="No battle was read for this game"' : ''}>${l}${v === 'details' && warn.length ? `<span class="n">${warn.length}</span>` : ''}</button>`).join('')}</div>
            ${tab === 'replay' ? `<span class="grow"></span><a class="btn small" href="${CME_REPLAY}${encodeURIComponent(m.id)}" target="_blank" rel="noopener" title="A copy is kept in Battle-Exports\\Showdown-Replays">Open in a tab</a>` : ''}</div>
          <div class="scroll" style="${tab === 'replay' ? 'display:flex;flex-direction:column' : ''}">${body}</div>
        </section>
        ${teamCol('opp')}
      </div></div>`;
    gameNav(m);
    if (A.saveState) A.saveState();
  };

  /* Previous / next game, by when they were played, so a session reads game after game. */
  async function gameNav(m) {
    const all = (await CME.store.list().catch(() => [])).slice().sort((a, b) => (Date.parse(a.playedAt || a.createdAt) || 0) - (Date.parse(b.playedAt || b.createdAt) || 0));
    const i = all.findIndex(s => s.id === m.id), el = A.$('#gnav');
    if (!el || i < 0 || A.current !== m) return;
    const prev = all[i - 1], next = all[i + 1];
    el.innerHTML = `<button class="btn small" data-act="open" data-id="${esc(prev ? prev.id : '')}" ${prev ? '' : 'disabled'} title="${prev ? esc(`Previous: ${prev.result || '?'} vs ${prev.opponent || '?'}`) : ''}">‹</button>
      <span>${i + 1} of ${all.length}</span>
      <button class="btn small" data-act="open" data-id="${esc(next ? next.id : '')}" ${next ? '' : 'disabled'} title="${next ? esc(`Next: ${next.result || '?'} vs ${next.opponent || '?'}`) : ''}">›</button>`;
  }
  A.act.gameTab = el => { A.gameTab = el.dataset.v; A.fixMode = A.gameTab === 'fix'; A.rerender(); };
  /* No re-render, so edits in progress and scroll positions stay. */
  A.act.teamSide = el => { A.teamSide = el.dataset.v; const c = A.$('.c-game'); if (c) c.dataset.side = A.teamSide; };

  function sourceLine(m) {
    const s = m.source || {};
    const parts = [s.kind === 'video' ? `${s.file} ${fmtTime(s.start)}–${fmtTime(s.end)}` : s.kind === 'screenshots' ? `${s.count} screenshots` : 'manual'];
    if (m.extraction) parts.push(`${m.extraction.messagesRead} lines read`);
    return parts.join(' · ');
  }

  /* Six team slots, then anything seen in battle that the team screen did not show. */
  function slotsFor(m, side) {
    const S = m[side];
    const out = S.preview.map((p, i) => ({ ...p, idx: i }));
    const base = id => id && !id.startsWith('unknown:') ? A.lex.baseIdOf(id) : id;
    for (const id of Object.keys(S.mons)) if (!out.some(p => p.id && base(p.id) === base(id))) out.push({ id, idx: null, extra: true, confidence: 1 });
    while (out.filter(p => p.idx != null).length < 6 && out.length < 6) out.push({ id: null, idx: out.length, empty: true });
    const rank = s => S.leads.includes(s.id) ? S.leads.indexOf(s.id) : S.brought.includes(s.id) ? 10 + S.brought.indexOf(s.id) : 100 + (s.idx == null ? 50 : s.idx);
    return out.sort((a, b) => rank(a) - rank(b));
  }
  function slotHtml(m, side, s) {
    const S = m[side], mon = s.id ? S.mons[s.id] : null;
    const role = s.id && S.leads.includes(s.id) ? 'lead' : s.id && S.brought.includes(s.id) ? 'back' : 'benched';
    const known = mon ? [...new Set([...(mon.knownMoves || []), ...(mon.moves || [])])] : [];
    const seen = new Set(mon ? mon.moves : []);
    const low = s.idx != null && s.id && s.confidence < 0.6 && s.via !== 'manual';
    const cands = (s.candidates || []).filter(c => c.id !== s.id).slice(0, 4);
    const key = `data-side="${side}" data-idx="${s.idx == null ? '' : s.idx}" data-id="${esc(s.id || '')}"`;
    const facts = [];
    if (mon && mon.mega) facts.push('Mega');
    if (mon && mon.fainted) facts.push(`fainted T${mon.faintTurn}`);
    if (mon && mon.knownMovesFrom === 'builder' && !mon.moves.length) facts.push('moves from your saved build');
    if (mon && mon.knownMovesFrom === 'summary') facts.push('moves from the summary screen');
    if (mon && mon.pp && Object.keys(mon.pp).length) facts.push(`PP left${mon.ppTurn ? ` at turn ${mon.ppTurn}` : ''}: ${Object.entries(mon.pp).map(([k, v]) => `${k} ${v.left}/${v.max}`).join(', ')}`);
    const diff = side === 'you' && mon && CME.buildDiff ? CME.buildDiff(m, s.id, mon) : null;
    if (diff) facts.push(`vs saved build: ${diff}`);
    if (side === 'opp' && s.types && s.types.length) facts.push(`types on its card: ${s.types.join('/')}`);
    if (low) facts.push('icon guess, please check');
    /* Open move slots show what your saved build has there, greyed: a hint, not a fact of
       this game (it only counts once typed in). */
    const hint = mon && mon.buildMoves ? mon.buildMoves : [];
    return `<div class="slot ${role} ${low ? 'low' : ''}">
      ${s.crop ? `<img class="crop" src="${esc(s.crop)}" title="What the game showed">` : s.id ? `<img class="crop" src="${A.sprite(s.id)}">` : '<div class="crop none">?</div>'}
      <div class="body">
        <div class="line1">
          <input class="species" list="dl-species" value="${esc(s.id ? A.name(s.id) : '')}" placeholder="Pokémon" data-act="slotSpecies" ${key} ${s.idx == null ? 'disabled title="Seen in battle only"' : ''}>
          <span class="seg role">${[['lead', 'Lead'], ['back', 'Back'], ['benched', '—']].map(([v, l]) => `<button class="${role === v ? 'on' : ''}" data-act="slotRole" data-v="${v}" ${key} ${s.id ? '' : 'disabled'}>${l}</button>`).join('')}</span>
        </div>
        ${low && cands.length ? `<div class="cands">${cands.map(c => `<span class="cand" data-act="slotCand" data-cand="${esc(c.id)}" ${key}>${A.img(c.id, '', '')}${esc(A.name(c.id))}</span>`).join('')}</div>` : ''}
        ${s.id && (side === 'you' ? role !== 'benched' || known.length : known.length || role !== 'benched') ? `<div class="moves4">${[0, 1, 2, 3].map(i => `<input list="dl-moves" value="${esc(known[i] || '')}" placeholder="${esc(!known[i] && hint[i - known.length] ? hint[i - known.length] + ' (saved build)' : 'Move ' + (i + 1))}" class="${seen.has(known[i]) ? 'seen' : ''}" data-act="slotMove" data-mi="${i}" ${key}>`).join('')}</div>` : ''}
        ${s.id ? `<div class="meta2"><input list="dl-items" value="${esc(mon && mon.item || s.item || '')}" placeholder="Item" data-act="slotItem" ${key}><input list="dl-abilities" value="${esc(mon && mon.ability || '')}" placeholder="Ability" data-act="slotAbility" ${key}></div>` : ''}
        ${facts.length ? `<div class="small faint">${esc(facts.join(' · '))}</div>` : ''}
      </div></div>`;
  }

  function logHtml(m) {
    const raw = m.raw || { messages: [] };
    const turnOf = new Map();
    for (const l of m.log) if (!turnOf.has(l.t)) turnOf.set(l.t, l.turn);
    const groups = new Map();
    raw.messages.forEach((msg, i) => {
      if (msg.deleted) return;
      const turn = turnOf.has(msg.t) ? turnOf.get(msg.t) : -1;
      if (!groups.has(turn)) groups.set(turn, []);
      groups.get(turn).push({ msg, i });
    });
    const turns = [...groups.keys()].filter(k => k >= 0).sort((a, b) => a - b);
    if (!turns.length && !groups.has(-1)) return '<div class="muted">No battle text was read.</div>';
    const ignored = groups.get(-1) || [];
    return turns.map(n => {
      const rows = groups.get(n);
      return `<div class="turn"><header><span>${n === 0 ? 'Start' : 'Turn ' + n}</span><button class="btn small" data-act="addLine" data-after="${rows.length ? rows[rows.length - 1].i : ''}">+ line</button></header>
        ${rows.map(row).join('')}</div>`;
    }).join('') + (ignored.length ? `<details class="turn"><summary style="padding:6px 12px;cursor:pointer" class="muted small">${ignored.length} line${ignored.length === 1 ? '' : 's'} not counted as battle (before the battle or after the result)</summary>${ignored.map(row).join('')}</details>` : '');

    function row({ msg, i }) {
      const evs = A.extractor.parser.parse(msg.text);
      const kinds = [...new Set(evs.map(e => e.type))];
      const side = evs.find(e => e.mon) ? evs.find(e => e.mon).mon.side : '';
      return `<div class="ev ${side} ${kinds.length === 1 && kinds[0] === 'text' ? 'text' : ''}">
        <span class="t" data-act="seek" data-t="${msg.t}">${fmtTime(msg.t)}</span>
        <span class="k">${esc(kinds.join(' '))}</span>
        <span class="txt" contenteditable="true" spellcheck="false" data-msg="${i}">${esc(msg.text)}</span>
        <button class="x" data-act="delLine" data-i="${i}" title="Remove this line">✕</button></div>`;
    }
  }

  /* ---- edits funnel into overrides / preview / raw, then the match is rebuilt ---- */
  A.rebuild = () => {
    const m = A.current;
    const keep = { frames: m.frames, extraction: m.extraction, savedAt: m.savedAt };
    const nm = A.extractor.builder.fromRaw(m.raw, { you: m.you.preview, opp: m.opp.preview }, m, m.overrides);
    Object.assign(nm, keep);
    A.current = nm; A.dirty = true;
    A.rerender();
  };
  const O = () => A.current.overrides || (A.current.overrides = {});
  const sideO = side => { const o = O(); return o[side] || (o[side] = {}); };
  const monO = (side, id) => { const so = sideO(side); so.mons = so.mons || {}; return so.mons[id] || (so.mons[id] = {}); };

  A.act.toggleFix = () => { A.gameTab = A.gameTab === 'fix' ? 'log' : 'fix'; A.fixMode = A.gameTab === 'fix'; A.rerender(); };
  A.act.copyLog = async () => { try { await navigator.clipboard.writeText(CME.toText(A.current)); A.toast('Game log copied.'); } catch { A.toast('Copy failed; use Save .txt instead.'); } };
  A.act.rv = el => { O()[el.getAttribute('data-k')] = el.dataset.v; A.rebuild(); };
  A.act.rvText = el => { O()[el.dataset.k] = el.value.trim(); A.rebuild(); };
  A.act.rvTags = el => { O().tags = el.value.split(',').map(x => x.trim()).filter(Boolean); A.rebuild(); };
  A.act.rvTeam = el => {
    const t = (A.deck && A.deck.teams || []).find(x => x.name === el.value);
    /* The team's permanent id (tid, Champions Deck 4.9.0+), as the reader writes it; it used to store the name here. */
    O().teamName = t ? t.name : ''; O().teamId = t ? (t.tid || t.id || t.name) : '';
    A.rebuild();
  };
  A.act.slotSpecies = el => {
    const id = A.idFromName(el.value);
    if (!id) { A.toast(`"${el.value}" is not in the Champions roster.`); return; }
    Object.assign(A.current[el.dataset.side].preview[+el.dataset.idx], { id, confidence: 1, via: 'manual', learned: false });
    A.rebuild();
  };
  A.act.slotCand = el => {
    Object.assign(A.current[el.dataset.side].preview[+el.dataset.idx], { id: el.dataset.cand, confidence: 1, via: 'manual', learned: false });
    A.rebuild();
  };
  A.act.slotRole = el => {
    const m = A.current, side = el.dataset.side, id = el.dataset.id, v = el.dataset.v;
    const fmt = m.format || 'doubles';
    let brought = m[side].brought.filter(x => x !== id), leads = m[side].leads.filter(x => x !== id);
    if (v === 'lead') { if (leads.length >= CME.LEADS[fmt]) { A.toast(`Only ${CME.LEADS[fmt]} lead${CME.LEADS[fmt] > 1 ? 's' : ''} in ${fmt}. Clear one first.`); return; } leads.push(id); brought.unshift(id); }
    if (v === 'back') { if (brought.filter(x => !leads.includes(x)).length >= CME.BRING[fmt] - CME.LEADS[fmt]) { A.toast(`Only ${CME.BRING[fmt] - CME.LEADS[fmt]} in the back in ${fmt}. Clear one first.`); return; } brought.push(id); }
    brought = [...leads, ...brought.filter(x => !leads.includes(x))];
    sideO(side).brought = brought; sideO(side).leads = leads;
    A.rebuild();
  };
  A.act.slotMove = el => {
    const m = A.current, side = el.dataset.side, id = el.dataset.id, mon = m[side].mons[id];
    const known = mon ? [...new Set([...(mon.knownMoves || []), ...(mon.moves || [])])] : [];
    const cur = [0, 1, 2, 3].map(i => known[i] || '');
    cur[+el.dataset.mi] = el.value.trim() ? (A.lex.matchMove(el.value, { minScore: 0.7 }) || { name: el.value.trim() }).name : '';
    monO(side, id).moves = cur;
    A.rebuild();
  };
  A.act.slotItem = el => { monO(el.dataset.side, el.dataset.id).item = el.value.trim() ? (A.lex.matchItem(el.value, { minScore: 0.7 }) || { name: el.value.trim() }).name : ''; A.rebuild(); };
  A.act.slotAbility = el => { monO(el.dataset.side, el.dataset.id).ability = el.value.trim() ? (A.lex.matchAbility(el.value, { minScore: 0.7 }) || { name: el.value.trim() }).name : ''; A.rebuild(); };

  document.addEventListener('focusout', e => {
    const el = e.target.closest && e.target.closest('[data-msg]');
    if (!el || A.page !== 'game') return;
    const msg = A.current.raw.messages[+el.dataset.msg];
    const text = CME.cleanText(el.textContent);
    if (msg && text !== msg.text) { msg.text = text; msg.edited = true; A.rebuild(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest && e.target.closest('[data-msg]')) { e.preventDefault(); e.target.blur(); } });
  A.act.delLine = el => { A.current.raw.messages[+el.dataset.i].deleted = true; A.rebuild(); };
  A.act.addLine = el => {
    const text = prompt('Line to add, as the game prints it (e.g. "The opposing Garchomp used Earthquake!")');
    if (!text) return;
    const msgs = A.current.raw.messages;
    const after = el.dataset.after === '' ? null : msgs[+el.dataset.after];
    msgs.push({ t: +((after ? after.t : 0) + 0.01).toFixed(3), text: CME.cleanText(text), conf: 100, added: true });
    msgs.sort((a, b) => a.t - b.t);
    A.rebuild();
  };
  A.act.seek = el => { const v = A.$('#rvVideo'); if (v) { v.currentTime = +el.dataset.t; v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
  A.act.attachVideo = el => { if (el.files[0]) { if (A.reviewVideoUrl) URL.revokeObjectURL(A.reviewVideoUrl); A.reviewVideoUrl = URL.createObjectURL(el.files[0]); A.rerender(); } };

  A.act.saveOne = async () => {
    const m = A.current;
    try {
      const learned = await learnIcons(m);
      await CME.store.save(m);
      A.dirty = false;
      A.toast(`Saved${learned ? ` · remembered ${learned} icon${learned === 1 ? '' : 's'}` : ''}.`);
      if (learned) A.icons.loadLibrary();
      A.rerender();
    } catch (e) { A.toast('Save failed: ' + e.message, 6000); }
  };
  /* Icons you corrected (or that battle text proved) are remembered for next time. */
  async function learnIcons(m) {
    let n = 0;
    for (const p of m.opp.preview) {
      if (!p.crop || !p.id || p.learned || p.id.startsWith('unknown:')) continue;
      if (!(p.via === 'manual' || p.via === 'battle-text' || p.via === 'library')) continue;
      const dataUrl = p.crop.startsWith('data:') ? p.crop : await urlToDataUrl(p.crop);
      await CME.store.addIcon(A.lex.previewIdOf(p.previewId || p.id), dataUrl);
      p.learned = true; n++;
    }
    return n;
  }
  async function urlToDataUrl(url) {
    const b = await (await fetch(url)).blob();
    return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
  }
  A.act.deleteOne = async () => {
    if (!confirm('Delete this game? It is moved to the trash folder inside the data folder, not destroyed.')) return;
    await CME.store.remove(A.current.id);
    A.current = null; A.dirty = false;
    A.toast('Moved to trash.');
    A.go('games');
  };
  A.act.exportOne = async el => {
    /* Exporting a game you changed saves it first, so the file and the saved game agree. */
    if (A.dirty) await A.act.saveOne();
    A.io.kind = el.dataset.fmt === 'game' ? 'game' : 'deck';
    await A.act.ioOpen();
  };

  /* Exporting and importing live in the Import / Export window (io.js). */

  /* =================================================================== GAMES */
  A.hf = { format: '', result: '', q: '' };
  A.views.games = async main => {
    main.innerHTML = '<div class="panel muted">Loading…</div>';
    const all = await CME.store.list();
    const f = A.hf, q = f.q.toLowerCase();
    const list = all.filter(m => (!f.format || m.format === f.format) && (!f.result || m.result === f.result) &&
      (!q || [m.opponent, m.teamName, ...(m.you || []), ...(m.opp || [])].filter(Boolean).some(x => String(A.name(x) || x).toLowerCase().includes(q))));
    const wl = a => { const w = a.filter(m => m.result === 'win').length, l = a.filter(m => m.result === 'loss').length; return { w, l, s: w + l ? `${w}–${l}` : '—', pct: w + l ? Math.round(100 * w / (w + l)) + '%' : '' }; };
    const tot = wl(all), dbl = wl(all.filter(m => m.format === 'doubles')), sgl = wl(all.filter(m => m.format === 'singles'));
    /* By day, newest first: a session reads as one group with its record (2026-10-11, like the
       recordings list on New game). */
    const sorted = list.slice().sort((a, b) => (Date.parse(b.playedAt || b.createdAt) || 0) - (Date.parse(a.playedAt || a.createdAt) || 0));
    const days = [];
    for (const m of sorted) { const d = new Date(m.playedAt || m.createdAt); const k = isNaN(d) ? '' : d.toDateString(); let g = days[days.length - 1]; if (!g || g.k !== k) days.push(g = { k, items: [] }); g.items.push(m); }
    main.innerHTML = `<div class="page">
      <div class="panel gamesBar"><div class="row" style="gap:12px">
        <div class="stats">
          <div class="stat"><b>${all.length}</b><span>games</span></div>
          <div class="stat"><b>${tot.s}</b><span>record ${tot.pct}</span></div>
          <div class="stat"><b>${dbl.s}</b><span>doubles ${dbl.pct}</span></div>
          <div class="stat"><b>${sgl.s}</b><span>singles ${sgl.pct}</span></div>
        </div>
        <span class="grow"></span>
        ${A.seg('hf', f.format, [['', 'Both'], ['doubles', 'Doubles'], ['singles', 'Singles']], 'data-k="format"')}
        ${A.seg('hf', f.result, [['', 'All'], ['win', 'Wins', 'win'], ['loss', 'Losses', 'loss']], 'data-k="result"')}
        <input type="text" placeholder="Opponent, team or Pokémon" value="${esc(f.q)}" data-act="hq" data-on="change">
        ${list.length !== all.length ? `<span class="countPill">${list.length} of ${all.length}</span>` : ''}
        <button class="btn small" data-act="cleanOpen" title="Pieces of a broken stream, games read twice, games too short to be one">Clean up…</button>
      </div></div>
      <div class="gamesScroll">${days.length ? days.map(d => { const r = wl(d.items); const dd = new Date(d.k);
          /* 0.8.0 (The owner, 2026-12-07: "even extractor's All Games page could use some"): each day is a section like the
             other apps' panels, its header band themed by the suite's Theme (topic "game"), the day's record and its
             wins and losses in play order on the right. */
          const seq = d.items.slice().reverse().map(m => m.result === 'win' ? '<b class="W">W</b>' : m.result === 'loss' ? '<b class="L">L</b>' : '<b>–</b>').join('');
          return `<section class="panel dayPanel" style="--n:${Math.min(d.items.length, 5)}"><div class="ph" data-th-topic="games"><span class="label">${esc(isNaN(dd) ? 'Unknown day' : dd.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}</span><span class="dayN">${d.items.length} game${d.items.length === 1 ? '' : 's'}</span><span class="grow"></span>${r.w + r.l ? `<span class="wl dayWL" title="Wins and losses in the order played">${seq}</span><b class="dayRec">${r.s}</b>` : ''}</div>
            <div class="cardGrid">${d.items.map(A.matchCard).join('')}</div></section>`; }).join('')
        : `<div class="panel muted">${all.length ? 'No games match these filters.' : 'No games yet. Read a recording on New Game, or import a file.'}</div>`}</div>
    </div>`;
    A._hList = list;
  };
  A.act.hf = el => { A.hf[el.getAttribute('data-k')] = el.dataset.v; A.rerender(); };
  A.act.hq = el => { A.hf.q = el.value; A.rerender(); };
  /* =================================================================== SETTINGS */
  A.views.settings = async main => {
    const lib = await CME.store.icons();
    const lx = A.lex.data.source;
    const deck = A.deck;
    main.innerHTML = `<div class="page">
      <div class="cols c-settings"><div class="col" style="gap:12px;overflow:auto">
      ${CME_WEB ? '' : (() => { const L = A.config.latest; return `<div class="panel"><div class="ph"><span class="label">Match Extract</span><span class="countPill">${esc(A.config.version || '')}</span></div>
        <div class="row">${L ? (L.newer ? `<b>${esc(L.version)} is out.</b>${L.download ? `<a class="btn small primary" href="${esc(L.download)}" target="_blank" rel="noopener">Download it</a>` : ''}<span class="tiny">Run the new installer over this one: your games, folders and settings stay.</span>`
          : '<span class="muted small">Up to date.</span>') : '<span class="muted small">Couldn\'t check for a newer version (offline?). It checks again later.</span>'}</div></div>`; })()}
      <div class="panel"><div class="ph"><span class="label">Your teams</span><span class="tiny">Which saved team a game was, and your builds. Not required: your six are read from the team select screen.</span></div>
        <div class="seg" style="margin-bottom:8px">${CME_WEB ? `<button class="${A.config.teamsFrom === 'browser' ? 'on' : ''}" data-act="teamsFrom" data-v="browser">Champions Deck here</button>` : ''}<button class="${A.config.teamsFrom === 'drive' ? 'on' : ''}" data-act="teamsFrom" data-v="drive">Google Drive</button><button class="${!['drive', 'browser'].includes(A.config.teamsFrom) ? 'on' : ''}" data-act="teamsFrom" data-v="file">A backup file</button></div>
        ${A.config.teamsFrom === 'browser' ? `<div class="small">${deck ? `${deck.teams.length} saved teams${deck.browser && deck.browser.at ? ` · last changed ${esc(new Date(deck.browser.at).toLocaleString())}` : ''}` : '<span class="muted">Champions Deck hasn\'t been opened in this browser yet.</span>'}</div>
          <div class="tiny" style="margin-top:4px">Read from Champions Deck in this browser. Build teams on another device? Use Google Drive.</div>`
        : A.config.teamsFrom === 'drive' ? `<div class="small">${deck && deck.drive ? `Champions Deck save <b>#${esc(deck.drive.n || '?')}</b> from ${esc(new Date(deck.drive.savedAt || deck.drive.fetchedAt).toLocaleString())} · ${deck.teams.length} saved teams` : '<span class="muted">No save fetched yet.</span>'}</div>
          <div class="row" style="margin-top:6px"><button class="btn small primary" data-act="driveRefresh">${CME.drive && CME.drive.signedIn ? 'Get the newest save' : 'Sign in and get the newest save'}</button></div>
          <div class="tiny" style="margin-top:4px">Reads the newest save Champions Deck made on your Google Drive (Data → Save to Drive); it never changes your Drive. Before each read it fetches the newest again if you signed in within the hour.</div>`
        : `<div class="small">${deck ? `<code>${esc(deck.path)}</code> · ${deck.teams.length} saved teams${deck.savedAt ? ` · saved ${esc(new Date(deck.savedAt).toLocaleDateString())}` : ''}` : `<span class="muted">No backup found${A.config.deckBackup ? ' at ' + esc(A.config.deckBackup) : ''}.</span>`}</div>
          <div class="row" style="margin-top:6px"><button class="btn small" data-act="pickDeckFile">Choose a backup file…</button><span class="tiny">A Champions Deck backup (Data → Backup). Re-read at every extraction; it is only as new as the last backup.</span></div>`}
      </div>
      ${CME_WEB ? `<div class="panel"><div class="ph"><span class="label">Your data</span></div>
        <div class="small">Games, their pictures, learned icons and screen layouts are kept in this browser on this device. Clearing the site's data removes them, so download a backup now and then; exports for Champions Deck are on the Export page.</div>
        <div class="row" style="margin-top:8px"><button class="btn small primary" data-act="webBackup">Download a backup</button><button class="btn small" data-act="webRestorePick">Restore a backup…</button><input type="file" id="webRestoreInput" accept="application/json,.json" hidden data-act="webRestore" data-on="change"></div>
        <div class="tiny" style="margin-top:6px">Pokémon, moves and items: from Champions Deck ${lx.builderVersion ? `v${esc(lx.builderVersion)}` : esc(lx.file || '')}, updated with the website. Match Extract ${esc(String(A.config.version || '').replace(/-web$/, ''))}.</div></div>` : ''}
      ${CME_WEB && A.syncCard ? await A.syncCard() : ''}
      <div class="panel" ${CME_WEB ? 'style="display:none"' : ''}><div class="ph"><span class="label">Folders</span></div><dl class="kv">
        <dt>Games</dt><dd><code>${esc(A.config.dataDir)}</code> <span class="small muted">(matches\ = games, trash\ = deleted or replaced)</span>
          <div class="row" style="margin-top:6px"><button class="btn small" data-act="reveal" data-p="">Open</button><button class="btn small" data-act="setFolder" data-k="dataDir">Change…</button></div></dd>
        <dt>Exports</dt><dd><code>${esc(A.config.exportDir)}</code>
          <div class="small muted">Import <b>All-Games_champions-deck.json</b> on Champions Deck → Battles. Also every full game log, Individual-Games\ and Showdown-Replays\. Rewritten whenever a game is saved, changed, imported or deleted.</div>
          <div class="row" style="margin-top:6px"><button class="btn small" data-act="reveal" data-p="exports">Open</button><button class="btn small" data-act="setFolder" data-k="exportDir">Change…</button></div></dd>
        <dt>Recordings</dt><dd><code>${esc(A.config.recordingsDir)}</code>
          <div class="row" style="margin-top:6px"><button class="btn small" data-act="setFolder" data-k="recordingsDir">Change…</button><span class="tiny">More folders are added on the New Game page (Add folder…).</span></div></dd>
        ${Object.keys(A.config.pending || {}).length ? `<dt></dt><dd><div class="row"><b>Changed: used after a restart.</b><button class="btn small primary" data-act="restartApp">Restart now</button></div><div class="tiny">Changing a folder doesn't move what's in the old one.</div></dd>` : ''}
        <dt>Pokémon, moves, items</dt><dd>From Champions Deck ${lx.builderVersion ? `v${esc(lx.builderVersion)}` : esc(lx.file)}. Updated by itself from the live Champions Deck site, or a newer Champions Deck file in Downloads.</dd>
        <dt>Settings file</dt><dd><code>${esc(A.config.configFile)}</code></dd>
      </dl></div>
      <div class="panel"><div class="ph"><span class="label">Advanced</span></div>
        <div class="row"><button class="btn small" data-act="nav" data-page="calibrate">Adjust screen regions</button><span class="tiny">Only if battle text, popups or your move buttons are being missed on a new device.</span></div>
        ${CME_WEB ? '' : `<div class="row" style="margin-top:8px"><button class="btn small danger" data-act="quitApp">Close the app</button><span class="tiny">Stops the app's local server now. ${A.config.tray ? 'Otherwise it keeps running after this tab closes; its icon by the clock (or in the taskbar overflow) opens or quits it.' : A.config.autoExit ? 'Closing this tab does it too, after 3 minutes.' : 'Otherwise it runs until its window is closed.'}</span></div>`}
      </div></div>
      <section class="panel col"><div class="ph"><span class="label">Remembered icons</span><span class="countPill">${Object.keys(lib).length}</span><span class="tiny">Opponent icons are compared with these first; click one to remove a wrong one.</span></div>
        <div class="scroll">${Object.keys(lib).length ? `<div class="lib">${Object.entries(lib).sort((a, b) => A.name(a[0]).localeCompare(A.name(b[0]))).map(([id, urls]) => `
          <div class="libItem"><div class="name">${A.img(id, 'sp')}${esc(A.name(id))} <span class="faint small">${urls.length}</span></div>
          <div class="imgs">${urls.map(u => `<img src="${esc(u)}" data-act="rmIcon" data-sp="${esc(id)}" data-file="${esc(u.split('/').pop())}" title="Remove">`).join('')}</div></div>`).join('')}</div>`
          : '<div class="muted small">None yet. Your own team\'s icons are added automatically at every extraction.</div>'}</div>
      </section></div></div>`;
  };
  A.act.quitApp = async () => {
    if (A.session.running && !confirm('A recording is being read. Close the app anyway?')) return;
    await fetch('/api/quit', { method: 'POST' }).catch(() => {});
    document.getElementById('main').innerHTML = '<div class="panel" style="max-width:560px;margin:40px auto"><h2>Closed</h2><p>The app has stopped. You can close this tab; open <b>Champions Match Extract</b> again any time.</p></div>';
    A.serverGone = true;
  };
  A.act.reveal = el => CME.store.reveal(el.dataset.p === 'exports' ? A.config.exportDirs.root : A.config.dataDir).catch(e => A.toast(e.message));
  /* Your teams: where they come from, saved to config.json (2026-10-26; the old file picker
     only lasted until the app closed). */
  async function reloadDeck() {
    const d = await CME.store.deck().catch(() => null);
    A.deck = d && d.ok ? d : null;
    A.extractor.deck = A.deck; CME.deckTeams = A.deck ? A.deck.teams || [] : [];
  }
  /* 0.9.0: the Champions Deck save in this browser (same site, so its localStorage is readable here) */
  A.deckFromBrowser = async () => {
    let raw = null; try { raw = localStorage.getItem('teamLensBuilder.v3'); } catch { }
    if (!raw) return false;
    const state = JSON.parse(raw);
    if (!state || typeof state !== 'object') return false;
    let at = null; try { at = +localStorage.getItem('championsDeck.lastEdit') || null; } catch { }
    const r = await fetch('/api/deck-browser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ save: { state, createdAt: at ? new Date(at).toISOString() : null }, at }) });
    return r.ok;
  };
  A.act.teamsFrom = async el => {
    try { await CME.store.setting('teamsFrom', { value: el.dataset.v }); A.config.teamsFrom = el.dataset.v; await reloadDeck(); A.rerender(); }
    catch (e) { A.toast(e.message, 5000); }
  };
  A.act.webBackup = async () => {
    try {
      const j = await (await fetch('/api/web-backup')).json();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(j)], { type: 'application/json' }));
      a.download = `Match-Extract-backup_${new Date().toISOString().slice(0, 10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    } catch (e) { A.toast('Backup failed: ' + e.message, 6000); }
  };
  A.act.webRestorePick = () => { const i = A.$('#webRestoreInput'); if (i) i.click(); };
  A.act.webRestore = async el => {
    const f = el.files[0]; el.value = '';
    if (!f || !confirm('Restore ' + f.name + '? Games in it replace the same games here; the ones they replace go to trash.')) return;
    try { const j = await A.webRestoreText(await f.text()); A.toast(A.restoredMsg(j), 6000); setTimeout(() => location.reload(), 1500); }
    catch (e) { A.toast('Restore failed: ' + e.message, 7000); }
  };
  /* 0.6.2: Settings' Restore and the import box share this, so a backup works wherever it's dropped */
  A.webRestoreText = async text => { const r = await fetch('/api/web-restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; };
  A.restoredMsg = j => `Restored ${j.games} games${j.merged ? ` (${j.merged} copies made from Champions Deck records replaced by the full games; the copies are in trash)` : ''}${j.dropped ? `. ${j.dropped} game${j.dropped === 1 ? '' : 's'} you had deleted in Match Extract came back only through old Champions Deck records: moved to trash` : ''}.`;
  A.act.pickDeckFile = async () => {
    if (CME_WEB) {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json';
      i.onchange = async () => {
        const f = i.files[0]; if (!f) return;
        try { const save = JSON.parse(await f.text()); if (!(save.state || save.teams)) throw new Error('not a Champions Deck backup');
          const r = await CME.store.setting('deckBackup', { save, name: f.name }); A.config.teamsFrom = 'file'; A.config.deckBackup = r.value; await reloadDeck(); A.toast(`Teams from ${f.name}.`); A.rerender(); }
        catch (e) { A.toast(e.message, 5000); }
      };
      i.click(); return;
    }
    A.toast('Choose the file in the window that opened (it may be behind this one).', 4000);
    try { const r = await CME.store.setting('deckBackup', { pick: true }); if (r.changed) { A.config.teamsFrom = 'file'; A.config.deckBackup = r.value; await reloadDeck(); A.toast(`Teams from ${r.value.split(/[\\/]/).pop()}.`); A.rerender(); } }
    catch (e) { A.toast(e.message, 5000); }
  };
  A.act.driveRefresh = async () => {
    try {
      A.toast('Getting your newest Champions Deck save from Google Drive…', 4000);
      const x = await CME.drive.refresh();
      if (A.config.teamsFrom !== 'drive') { await CME.store.setting('teamsFrom', { value: 'drive' }); A.config.teamsFrom = 'drive'; }
      await reloadDeck();
      A.toast(`Teams from save #${x.n} (${A.deck ? A.deck.teams.length : 0} saved teams).`, 4000);
      A.rerender();
    } catch (e) { A.toast(e.message, 7000); }
  };
  A.act.setFolder = async el => {
    A.toast('Choose the folder in the window that opened (it may be behind this one).', 4000);
    try { const r = await CME.store.setting(el.dataset.k, { pick: true }); if (r.changed) { A.config.pending = { ...(A.config.pending || {}), [r.key]: r.value }; A.rerender(); } }
    catch (e) { A.toast(e.message, 5000); }
  };
  A.act.restartApp = async () => {
    if (A.session.running && !confirm('A recording is being read. Restart anyway?')) return;
    await CME.store.restart().catch(() => {});
    document.getElementById('main').innerHTML = '<div class="panel" style="max-width:560px;margin:40px auto"><h2>Restarting…</h2><p class="muted">With the new folders. This page reloads by itself.</p></div>';
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 1000));
      try { const r = await fetch('/api/alive', { cache: 'no-store' }); if (r.ok) { location.reload(); return; } } catch { }
    }
    A.toast('It didn\'t come back: open Champions Match Extract again.', 8000);
  };
  A.act.rmIcon = async el => {
    if (!confirm(`Remove this icon from ${A.name(el.dataset.sp)}? (Moved to trash.)`)) return;
    await CME.store.removeIcon(el.dataset.sp, el.dataset.file);
    await A.icons.loadLibrary(); A.rerender();
  };
})(window);
