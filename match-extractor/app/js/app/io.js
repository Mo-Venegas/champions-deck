/* The Import / Export window, reachable from every page.
   Export: this game or all games, as the Champions Deck battle file or the full game log.
     The text is shown in full to copy or download; the same files are kept up to date in
     the Battle-Exports folder by the server, and Show file opens them there.
   Import: any of those files (several at once, dropped, picked or pasted), Champions Deck's
     own battle exports and backups, and this app's older whole-game JSON. Games already here
     are left alone, so importing the same thing twice changes nothing. */
(function (root) {
  'use strict';
  const CME = root.CME, A = CME.app, { esc } = CME;

  const S = A.io = { open: false, tab: 'export', scope: 'one', kind: 'deck', all: null, out: null, paste: '', files: [], result: null, busy: false };

  A.act.ioOpen = async el => {
    Object.assign(S, { open: true, result: null, out: null, all: null, scope: A.current && A.page === 'game' ? 'one' : 'all',
      tab: el && el.dataset && el.dataset.tab ? (el.dataset.tab === 'import' ? 'import' : 'export') : (S.tab || 'export') });
    if (!A.current) S.scope = 'all';
    render();
    await refresh();
  };
  A.act.ioClose = () => { S.open = false; const el = document.getElementById('ioModal'); if (el) el.remove(); };
  A.act.ioTab = async el => { S.tab = el.dataset.v; if (S.tab === 'export' && !S.out) await refresh(); else render(); };
  A.act.ioScope = async el => { S.scope = el.dataset.v; await refresh(); };
  A.act.ioKind = async el => { S.kind = el.dataset.v; await refresh(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.open) A.act.ioClose(); });

  /* The export text for the current choice. All games are loaded once per opening. */
  async function refresh() {
    if (S.tab !== 'export') return render();
    let list;
    if (S.scope === 'one' && A.current) list = [A.current];
    else {
      if (!S.all) {
        S.out = { name: '', text: 'Loading all games…' }; render();
        const sums = await CME.store.list();
        S.all = [];
        for (const s of sums) { try { S.all.push(await CME.store.get(s.id)); } catch { } }
      }
      list = S.all;
    }
    S.count = list.length;
    S.out = list.length ? CME.exportText(list, S.kind) : { name: '', text: 'No games yet.' };
    render();
  }

  function render() {
    if (!S.open) return;
    let el = document.getElementById('ioModal');
    if (!el) { el = document.createElement('div'); el.id = 'ioModal'; el.className = 'modalBack'; document.body.appendChild(el); el.addEventListener('click', e => { if (e.target === el) A.act.ioClose(); }); }
    const allN = S.all ? S.all.length : null;
    const body = S.tab === 'export' ? `
      <div class="opts">
        ${A.seg('ioScope', S.scope, [['one', A.current ? `This game (vs ${esc(A.current.opponent.name || '?')})` : 'This game'], ['all', `All games${allN != null ? ` (${allN})` : ''}`]])}
        ${A.seg('ioKind', S.kind, [['deck', 'For Champions Deck'], ['game', 'Full game log']])}
      </div>
      <div class="small muted" style="margin-bottom:8px">${S.kind === 'deck'
        ? 'Both sixes, brought, leads, moves, items, abilities and the result: in Champions Deck, Battles → Import. Importing it twice never duplicates.'
        : 'Everything about the game with the turn-by-turn log: for reading back and analysis. Several games follow one another in one file.'}</div>
      <textarea class="io" readonly id="ioText" spellcheck="false">${esc(S.out ? S.out.text : '')}</textarea>
      <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap;align-items:center">
        <span class="fname grow">${esc(S.out && S.out.name || '')}</span>
        <button class="btn" data-act="ioCopy" ${S.out && S.out.name ? '' : 'disabled'}>Copy text</button>
        ${window.CME_WEB ? '' : `<button class="btn primary" data-act="ioShow" ${S.out && S.out.name ? '' : 'disabled'} title="This file is kept up to date in Battle-Exports automatically; open it in Explorer">Show file</button>`}
        <button class="btn ${window.CME_WEB ? 'primary' : ''}" data-act="ioDownload" ${S.out && S.out.name ? '' : 'disabled'} title="Through the browser, to your downloads">Download</button>
      </div>` : `
      <label class="drop" id="ioDrop">
        Drop files here, or <u>pick files</u>: Champions Deck battle files (.json), game logs (.md) and Showdown replays (.html), one or many.
        <input type="file" multiple accept=".json,.md,.txt,.html,.htm,.log,application/json,text/markdown,text/plain,text/html" hidden data-act="ioFiles">
      </label>
      ${S.files.length ? `<div class="small muted" style="margin-bottom:8px">${S.files.length} file${S.files.length === 1 ? '' : 's'} chosen: ${esc(S.files.map(f => f.name).join(', '))}</div>` : ''}
      <textarea class="io" id="ioPaste" placeholder="…or paste the text of one here" spellcheck="false" style="height:200px" data-act="ioPasteSet" data-on="input">${esc(S.paste)}</textarea>
      <div class="row" style="margin-top:10px;gap:8px">
        <span class="grow"></span>
        ${S.files.length || S.paste ? '<button class="btn" data-act="ioClear">Clear</button>' : ''}
        <button class="btn primary" data-act="ioImport" ${S.busy || !(S.files.length || S.paste.trim()) ? 'disabled' : ''}>${S.busy ? 'Importing…' : 'Import'}</button>
      </div>
      ${S.result ? `<ul class="result small">${S.result.map(r => `<li class="${r.cls || ''}">${esc(r.msg)}</li>`).join('')}</ul>` : ''}`;
    el.innerHTML = `<div class="modal" role="dialog" aria-label="Import / Export">
      <div class="head"><h2>Import / Export</h2>${A.seg('ioTab', S.tab, [['export', 'Export'], ['import', 'Import']])}<button class="btn small" data-act="ioClose">Close</button></div>
      ${body}</div>`;
    const drop = document.getElementById('ioDrop');
    if (drop) {
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); S.files = [...S.files, ...e.dataTransfer.files]; S.result = null; render(); });
    }
  }

  /* ---------- export actions ---------- */
  A.act.ioCopy = async () => {
    const t = document.getElementById('ioText');
    try { await navigator.clipboard.writeText(S.out.text); }
    catch { t.select(); document.execCommand('copy'); }
    A.toast('Copied.');
  };
  /* The export folder already holds this file (the server keeps it up to date): open
     Explorer on it. */
  A.act.ioShow = async () => {
    const D = A.config.exportDirs;
    const file = S.scope === 'one' && A.current ? `${D.games}\\${S.out.name}` : A.config.allFiles[S.kind];
    try { await CME.store.reveal(file); }
    catch (e) { A.toast('Could not open the folder: ' + e.message, 6000); }
  };
  A.act.ioDownload = () => CME.download(S.out.name, S.out.text, S.out.mime);

  /* ---------- import actions ---------- */
  A.act.ioFiles = el => { S.files = [...S.files, ...el.files]; S.result = null; render(); };
  A.act.ioPasteSet = el => { const had = !!S.paste.trim(); S.paste = el.value; if (had !== !!S.paste.trim()) { const pos = el.selectionStart; render(); const t = document.getElementById('ioPaste'); if (t) { t.focus(); t.selectionStart = t.selectionEnd = pos; } } };
  A.act.ioClear = () => { S.files = []; S.paste = ''; S.result = null; render(); };
  A.act.ioImport = async () => {
    S.busy = true; render();
    const texts = [];
    for (const f of S.files) texts.push({ name: f.name, text: await f.text() });
    if (S.paste.trim()) texts.push({ name: 'pasted text', text: S.paste });
    try { S.result = await importTexts(texts); S.files = []; S.paste = ''; S.all = null; }
    catch (e) { S.result = [{ msg: 'Import failed: ' + e.message, cls: 'warn' }]; }
    S.busy = false; render();
    if (A.page === 'games') A.rerender();
  };

  /* Recognise, rebuild and save. Existing games (same id, or already imported from the same
     Champions Deck record) are skipped. */
  async function importTexts(texts) {
    const sums = await CME.store.list();
    const ids = new Set(sums.map(s => s.id));
    const deckIds = new Set(sums.flatMap(s => [s.deckId, 'b' + s.id].filter(Boolean)));
    /* 0.7.0 (website): games deleted here stay deleted. Their Champions Deck ids are on the deleted list; a Deck
       file still holding their records (the Deck removes them when it imports the All-Games export) is skipped. */
    let gone = {};
    if (root.CME_WEB) { try { gone = ((await (await fetch('/api/sync/settings', { cache: 'no-store' })).json()).retired || {}).ids || {}; } catch { } }
    let wasDeleted = 0;
    const builder = A.extractor.builder;
    const out = [];
    let added = 0, skipped = 0;
    const saveNew = async (m, label) => {
      if (ids.has(m.id)) {
        /* Same minute, same opponent, but a different game: number it. */
        if (m.deckId && !deckIds.has(m.deckId)) { let n = 2; while (ids.has(`${m.id}-${n}`)) n++; m.id = `${m.id}-${n}`; }
        else { skipped++; return; }
      }
      await CME.store.save(m);
      /* Its Champions Deck id too, so the same game's battle record in another file of this
         import is recognised as already here. */
      ids.add(m.id); deckIds.add(m.deckId || 'b' + m.id);
      added++;
      out.push({ msg: `Added ${label}` });
    };
    for (const { name, text } of texts) {
      /* A Showdown replay (the page "Download replay" saves, or its log). A replay downloaded
         again replaces its game (same Showdown battle number), so a fix in the reading reaches it. */
      if (CME.isShowdownReplay(text)) {
        try {
          const { match: m, me } = CME.matchFromShowdown(text, builder, { names: showdownNames(), teams: CME.deckTeams || [], file: name });
          rememberShowdownName(me);
          const again = ids.has(m.id);
          await CME.store.save(m, { fresh: true });
          ids.add(m.id); deckIds.add('b' + m.id);
          if (again) out.push({ msg: `Updated ${label(m)} (Showdown replay, ${m.turnCount} turns)` });
          else { added++; out.push({ msg: `Added ${label(m)} (Showdown replay, ${m.turnCount} turns, you as ${me}${m.teamName ? `, team ${m.teamName}` : ''})` }); }
        } catch (e) { out.push({ msg: `${name}: the Showdown replay could not be read (${e.message}).`, cls: 'warn' }); }
        continue;
      }
      /* 0.6.2: a Match Extract web backup dropped here is restored, as Settings → Restore does */
      if (window.CME_WEB && /^\s*\{\s*"kind"\s*:\s*"cme-web-backup"/.test(text.slice(0, 200))) {
        try { const j = await A.webRestoreText(text); added += j.games; out.push({ msg: `${name}: ` + A.restoredMsg(j) }); }
        catch (e) { out.push({ msg: `${name}: the backup could not be restored (${e.message}).`, cls: 'warn' }); }
        continue;
      }
      const p = CME.parseImport(text);
      if (p.unknown || !(p.deck.length + p.games.length + p.matches.length)) { out.push({ msg: `${name}: not a file this app knows (Champions Deck battles, a game log or a Showdown replay).`, cls: 'warn' }); continue; }
      for (const g of p.games) {
        try { const m = CME.matchFromGame(g, builder); await saveNew(m, `${label(m)} (game log, ${m.turnCount} turns)`); }
        catch (e) { out.push({ msg: `${name}: a game could not be read (${e.message}).`, cls: 'warn' }); }
      }
      for (const r of p.deck) {
        if (deckIds.has(r.id)) { skipped++; continue; }
        if (gone[r.id]) { wasDeleted++; continue; }
        try { const m = CME.matchFromDeck(r, builder); await saveNew(m, `${label(m)} (Champions Deck record)`); }
        catch (e) { out.push({ msg: `${name}: a battle could not be read (${e.message}).`, cls: 'warn' }); }
      }
      for (const m of p.matches) {
        if (ids.has(m.id)) { skipped++; continue; }
        await saveNew(m, `${label(m)} (saved game)`);
      }
    }
    out.unshift({ msg: `${added} game${added === 1 ? '' : 's'} added${skipped ? `, ${skipped} already here` : ''}${wasDeleted ? `, ${wasDeleted} you deleted here before (left out)` : ''}.` });
    return out;
  }
  const label = m => `${m.result ? m.result.toUpperCase() : 'game'} vs ${m.opponent.name || '?'}${m.playedAt ? ', ' + A.fmtDate(m.playedAt) : ''}`;

  /* The owner's Showdown names, learned from each replay imported (the side matching a saved team the
     first time), so a replay with a team not in Champions Deck still finds his side. */
  const SD_KEY = 'cme.showdownNames';
  function showdownNames() { try { return JSON.parse(localStorage.getItem(SD_KEY) || '[]'); } catch { return []; } }
  function rememberShowdownName(n) {
    try { const l = showdownNames(); if (n && !l.includes(n)) localStorage.setItem(SD_KEY, JSON.stringify([...l, n])); } catch { }
  }
  A.importTexts = importTexts;
})(window);
