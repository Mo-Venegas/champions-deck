/* Boot: load the lexicon, your team builder backup, layouts and the icon library, then show
   the Extract page. OCR workers start lazily on the first extraction. */
(async function () {
  'use strict';
  const CME = window.CME, A = CME.app;
  A.webHeader();
  try {
    A.status('Loading data…');
    /* 0.9.0: on the website, Champions Deck in this same browser hands over its save, so your teams are always its
       newest without Drive or a file (The owner, 2026-12-08: "make this automatic ... connecting the apps") */
    if (window.CME_WEB) {
      await A.deckFromBrowser().catch(() => { });
      let last = Date.now();   /* and again when this tab comes back after you used the Deck */
      window.addEventListener('focus', () => { if (Date.now() - last < 20e3) return; last = Date.now(); A.deckFromBrowser().then(ok => ok && A.config && A.config.teamsFrom === 'browser' && CME.store.deck()).then(d => { if (d && d.ok) { A.deck = d; CME.deckTeams = d.teams || []; if (A.extractor) A.extractor.deck = d; } }).catch(() => { }); });
    }
    const [lexData, config, deck] = await Promise.all([
      fetch('/data/lexicon.json').then(r => { if (!r.ok) throw new Error('app/data/lexicon.json missing — run setup.cmd'); return r.json(); }),
      CME.store.config(),
      CME.store.deck().catch(() => ({ ok: false })),
    ]);
    A.lex = CME.lexicon = new CME.Lexicon(lexData);
    A.config = config;
    A.deck = deck && deck.ok ? deck : null;
    CME.deckTeams = A.deck ? A.deck.teams || [] : [];
    A.profiles = await new CME.Profiles().load();
    A.icons = new CME.IconMatcher(A.lex);
    A.ocr = new CME.OcrPool();
    A.extractor = new CME.Extractor({ lexicon: A.lex, ocr: A.ocr, icons: A.icons, profiles: A.profiles, deck: A.deck });
    A.icons.loadLibrary().catch(e => console.warn('icon library', e));
    A.datalists();
    /* the website shows its version instead (0.7.0); where the Pokémon data comes from is in Settings */
    if (window.CME_WEB && A.webVersion) { A.status(''); A.webVersion(config.version); }
    else A.status(`Data from ${lexData.source.file.replace(/\.html$/, '')}`);
    A.go('extract');
    /* A newer Match Extract is out (the server asks the Champions Deck site): say so once. */
    if (config.latest && config.latest.newer) A.toast(`Match Extract ${config.latest.version} is out (you have ${config.version}). Settings has the download.`, 9000);
    /* Can this browser decode an iPhone recording (HEVC) the fast way? Firefox-family
       browsers can't; the Extract page then offers Edge. Can it at least play one? Firefox and
       Waterfox play HEVC only through the graphics card, so with hardware acceleration off they
       can't read iPhone recordings at all (2026-10-05: every HEVC file in a batch failed). */
    try { A.playHevc = !!document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L150.b0"'); } catch { A.playHevc = true; }
    if (typeof VideoDecoder === 'undefined') A.fastHevc = false;
    else VideoDecoder.isConfigSupported({ codec: 'hvc1.1.6.L150.b0', codedWidth: 1180, codedHeight: 2556 })
      .then(s => { A.fastHevc = !!s.supported; }, () => { A.fastHevc = false; })
      .then(() => { if (!A.fastHevc && A.page === 'extract' && !A.session.running) A.rerender(); });
    try { sessionStorage.removeItem('cmeStartRetry'); } catch { }
  } catch (e) {
    console.error(e);
    /* 0.8.1, website: one quiet retry first (a worker that was just replaced can drop the first requests) */
    if (window.CME_WEB) {
      let tried = false; try { tried = !!sessionStorage.getItem('cmeStartRetry'); sessionStorage.setItem('cmeStartRetry', '1'); } catch { }
      if (!tried) { A.status('Starting…'); setTimeout(() => location.reload(), 800); return; }
      document.getElementById('main').innerHTML = `<div class="panel"><h2>Could not start</h2><p>${CME.esc(e.message)}</p><p class="muted">Reload the page. If it keeps happening, close the other Match Extract tabs and open it again from Champions Deck.</p></div>`;
      try { sessionStorage.removeItem('cmeStartRetry'); } catch { }
      return;
    }
    document.getElementById('main').innerHTML = `<div class="panel"><h2>Could not start</h2><p>${CME.esc(e.message)}</p><p class="muted">Open the app with <code>Champions Match Extract.vbs</code> (or <code>start.cmd</code>), which runs its local server. Opening index.html directly will not work.</p></div>`;
  }
  /* 0.5.0: one Match Extract tab. The owner, 2026-10-30: the Extract button "opens a new tab instead of
     switching to the open one". A website can't bring another tab forward (Waterfox ignores
     focus() and named-window tricks), so each new tab takes over: the older tab hands over its
     page and closes itself (a tab opened by the app, by the button or with one history entry
     may). One busy with a read or unsaved changes stays, and the new tab says so. */
  /* Each tab tells the server it is open (0.5.1), so the Extract button in Champions Deck and Meta
     can say "already open" instead of opening another tab. */
  A.tabId = Math.random().toString(36).slice(2);
  const bye = () => { try { navigator.sendBeacon('/api/bye?tab=' + A.tabId); } catch { } };
  window.addEventListener('pagehide', bye);
  if ('BroadcastChannel' in window) {
    const ch = new BroadcastChannel('cme-tabs'), me = A.tabId;
    ch.onmessage = async ({ data: m }) => {
      if (!m || m.from === me || A.movedOn) return;
      if (m.hello) {
        if (A.session.running || A.dirty) { ch.postMessage({ from: me, to: m.from, busy: true }); return; }
        ch.postMessage({ from: me, to: m.from, handover: { page: A.page, game: A.current ? A.current.id : null } });
        A.movedOn = true; bye();
        setTimeout(() => {
          window.close();
          /* Still here: the browser didn't let it close. */
          setTimeout(() => { document.getElementById('main').innerHTML = '<div class="panel"><h2>Match Extract moved to your newer tab</h2><p class="muted">You can close this one.</p></div>'; A.status(''); }, 500);
        }, 150);
      } else if (m.to === me && m.handover && !A.tookOver) {
        A.tookOver = true;
        const h = m.handover;
        if (h.game) { try { A.current = await CME.store.get(h.game); } catch { } }
        if (h.page && h.page !== A.page && A.views[h.page] && (h.page !== 'game' || A.current)) A.go(h.page);
      } else if (m.to === me && m.busy) {
        A.toast('Match Extract is busy in your other tab (a read, or unsaved changes): switch to that tab. This one can be closed.', 15000);
      }
    };
    ch.postMessage({ from: me, hello: true });
  }
  window.addEventListener('beforeunload', e => { if (A.dirty || A.session.running) { e.preventDefault(); e.returnValue = ''; } });
  /* Started without a window, the server stops a few minutes after the last tab closes; this
     tells it the app is still open. If it has stopped, say how to open it again. */
  const ping = () => { if (!A.movedOn) fetch('/api/alive?tab=' + A.tabId, { cache: 'no-store' }).catch(() => { }); };
  ping();
  setInterval(() => fetch('/api/alive' + (A.movedOn ? '' : '?tab=' + A.tabId), { cache: 'no-store' }).then(() => { if (A.serverGone) { A.serverGone = false; A.status(''); } },
    () => { A.serverGone = true; A.status('The app has stopped. Open "Champions Match Extract" again to keep going.'); }), 30000);
})();
