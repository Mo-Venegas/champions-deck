/* Clean up (1.0.0). The owner, 2026-12-08: "there were like break ups in the stream connection that made tiny video files that
   don't register but they still like made games of the one Pokemon it saw, can you make a button to clean those up?"

   All Games → Clean up… lists what isn't a whole game, by kind:
     pieces of one game  a stream that broke up into back-to-back recordings: each piece starts where the last one
                         stopped (within 2 minutes), the earlier pieces have no result, and no later piece opens on a team
                         screen. Joined, they become one game: every piece's reads on one clock, built again (sw.js
                         joinGames), under the first piece's name.
     read twice          the same game from two recordings (a cut piece and the whole session): the weaker read goes
     too short           no result and almost nothing in it: a turn or less, under a minute, or two Pokémon or fewer seen
     no result           the rest without a result: real games whose end wasn't read. Not ticked: open one to set it.
   Removed games go to trash here (as Delete does) and, unlike Delete, leave Champions Deck too: the Deck drops its copy
   unless it was changed there after the removal (CDMerge.cleaned). Nothing is decided without the window: it only ticks
   the clear cases. */
(function (root) {
  'use strict';
  const CME = root.CME, A = CME.app, { esc } = CME;
  const CME_WEB = !!root.CME_WEB;
  const S = A.clean = { open: false, g: null, pick: new Set(), join: new Set(), busy: false, msg: '' };
  const T = x => Date.parse(x) || 0;
  const fileStart = g => { const n = g.sourceFile && CME.recordingStart(g.sourceFile); return n ? n.getTime() : T(g.playedAt) - (g.sourceStart || 0) * 1000; };
  const fileEnd = g => fileStart(g) + ((g.recDuration != null ? g.recDuration : (g.sourceStart || 0) + (g.seconds || 0)) * 1000);
  const seen = g => new Set([...(g.youBrought || []), ...(g.oppBrought || [])].filter(Boolean)).size;
  const better = (h, g) => (!!h.result - !!g.result) || ((h.turnCount || 0) - (g.turnCount || 0));

  function classify(all) {
    const games = all.filter(g => g.source !== 'champions-deck').sort((a, b) => T(a.playedAt || a.createdAt) - T(b.playedAt || b.createdAt));
    /* pieces: back-to-back recordings, the game still going (no result) at the end of the earlier one */
    const chains = []; let cur = null;
    for (const g of games) {
      const last = cur && cur[cur.length - 1];
      const follows = !!last && CME_WEB && g.joinable && last.joinable && !last.result && g.sourceFile && g.sourceFile !== last.sourceFile &&
        (g.sourceStart || 0) < 20 && !g.screen &&
        ((last.sourceStart || 0) + (last.seconds || 0)) >= (last.recDuration || 0) - 20 &&
        fileStart(g) - fileEnd(last) <= 120e3 && fileStart(g) >= fileEnd(last) - 5e3;
      if (follows) cur.push(g); else { if (cur && cur.length > 1) chains.push(cur); cur = [g]; }
    }
    if (cur && cur.length > 1) chains.push(cur);
    /* worth joining only if together they make a game: a result at the end, or three turns or more between them;
       otherwise the pieces are just too short, below */
    for (let i = chains.length - 1; i >= 0; i--) { const c = chains[i]; if (!c[c.length - 1].result && c.reduce((n, g) => n + (g.turnCount || 0), 0) < 3) chains.splice(i, 1); }
    const used = new Set(chains.flat().map(g => g.id));
    /* the same game twice: same opponent, overlapping in time, from different recordings */
    const twice = [];
    for (const g of games) {
      if (used.has(g.id)) continue;
      const span = x => [T(x.playedAt), T(x.playedAt) + Math.max(60, x.seconds || 0) * 1000];
      const h = games.find(h => h !== g && !used.has(h.id) && better(h, g) > 0 && h.sourceFile !== g.sourceFile &&
        (!h.opponent || !g.opponent || h.opponent.toLowerCase() === g.opponent.toLowerCase()) &&
        span(g)[0] < span(h)[1] && span(h)[0] < span(g)[1]);
      if (h) { twice.push({ g, h }); used.add(g.id); }
    }
    const short = games.filter(g => !used.has(g.id) && !g.result && ((g.turnCount || 0) <= 1 || (g.seconds != null && g.seconds < 60) || seen(g) <= 2));
    for (const g of short) used.add(g.id);
    const open = games.filter(g => !used.has(g.id) && !g.result);
    return { chains, twice, short, open };
  }

  A.act.cleanOpen = async () => {
    Object.assign(S, { open: true, g: null, msg: '' });
    render();
    const g = S.g = classify(await CME.store.list());
    S.join = new Set(g.chains.map(c => c[0].id));
    S.pick = new Set([...g.twice.map(x => x.g.id), ...g.short.map(x => x.id)]);
    render();
  };
  A.act.cleanClose = () => { S.open = false; const el = document.getElementById('cleanModal'); if (el) el.remove(); };
  A.act.cleanPick = el => { const id = el.dataset.id, set = el.dataset.k === 'join' ? S.join : S.pick; if (el.checked) set.add(id); else set.delete(id); render(); };
  A.act.cleanOpenGame = async el => { A.act.cleanClose(); await A.act.open(el); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.open && !S.busy) A.act.cleanClose(); });

  A.act.cleanGo = async () => {
    if (S.busy || !S.g) return;
    const chains = S.g.chains.filter(c => S.join.has(c[0].id)), rm = [...S.pick];
    S.busy = true; render();
    let joined = 0, removed = 0; const fails = [];
    try {
      for (const c of chains) {
        S.msg = `Joining ${c.length} pieces…`; render();
        const r = await fetch('/api/matches/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: c.map(g => g.id) }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) joined++; else fails.push(j.error || r.status);
      }
      for (const id of rm) {
        S.msg = `Removing ${removed + 1} of ${rm.length}…`; render();
        const r = await fetch('/api/matches/' + encodeURIComponent(id) + '?clean=1', { method: 'DELETE' });
        if (r.ok) removed++; else fails.push(id);
      }
    } finally { S.busy = false; }
    A.history = null;
    A.toast([joined ? `${joined} game${joined === 1 ? '' : 's'} joined from pieces` : '', removed ? `${removed} removed (in trash; Champions Deck drops them too)` : '', fails.length ? `${fails.length} failed: ${fails.join('; ')}` : ''].filter(Boolean).join(', ') + '.', 7000);
    A.act.cleanClose();
    if (A.page === 'games') A.rerender();
  };

  const when = g => { const d = new Date(g.playedAt || g.createdAt); return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }); };
  const secs = s => s == null ? '' : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const sprites = g => [...new Set([...(g.youBrought || g.you || []), ...(g.oppBrought || g.opp || [])])].slice(0, 8).map(id => A.img(id, 'sp')).join('');
  const line = g => `<span class="clWhen">${esc(when(g))}</span><span class="clWhat">${g.result ? `<b class="${g.result}">${g.result === 'win' ? 'Win' : 'Loss'}</b> · ` : ''}${esc(g.opponent || 'no opponent read')} · ${g.turnCount || 0} turn${g.turnCount === 1 ? '' : 's'}${g.seconds != null ? ' · ' + secs(g.seconds) : ''}</span><span class="clSp">${sprites(g)}</span>`;
  const box = (k, id, on, label) => `<label class="clBox"><input type="checkbox" data-act="cleanPick" data-on="change" data-k="${k}" data-id="${esc(id)}" ${on ? 'checked' : ''} ${S.busy ? 'disabled' : ''}><span>${label}</span></label>`;
  const openBtn = g => `<button class="btn small" data-act="cleanOpenGame" data-id="${esc(g.id)}">Open</button>`;

  function render() {
    if (!S.open) return;
    let el = document.getElementById('cleanModal');
    if (!el) { el = document.createElement('div'); el.id = 'cleanModal'; el.className = 'modalBack'; document.body.appendChild(el); el.addEventListener('click', e => { if (e.target === el && !S.busy) A.act.cleanClose(); }); }
    const g = S.g;
    const sec = (title, note, rows) => rows ? `<section class="clSec"><div class="clHead"><b>${title}</b><span class="tiny">${note}</span></div>${rows}</section>` : '';
    const body = !g ? '<div class="muted">Looking through your games…</div>'
      : !(g.chains.length + g.twice.length + g.short.length + g.open.length) ? '<div class="muted">Nothing to clean up: every game has a result and enough in it.</div>'
      : sec('Pieces of one game', 'Back-to-back recordings from a stream that broke up. Joining puts every piece\'s reads into one game.',
          g.chains.map(c => `<div class="clRow clChain">${box('join', c[0].id, S.join.has(c[0].id), `Join ${c.length} pieces`)}<div class="clPieces">${c.map(p => `<div class="clLine">${line(p)}</div>`).join('')}</div></div>`).join(''))
        + sec('Read twice', 'The same game from two recordings. The weaker read is ticked.',
          g.twice.map(({ g: x, h }) => `<div class="clRow">${box('rm', x.id, S.pick.has(x.id), 'Remove')}<div class="clLine">${line(x)}</div><div class="clLine faint">kept: ${line(h)}</div></div>`).join(''))
        + sec('Too short to be a game', 'No result, and a turn or less, under a minute, or two Pokémon or fewer.',
          g.short.map(x => `<div class="clRow">${box('rm', x.id, S.pick.has(x.id), 'Remove')}<div class="clLine">${line(x)}</div>${openBtn(x)}</div>`).join(''))
        + sec('No result read', 'Real games whose end wasn\'t read. They stay out of Champions Deck until they have one: open one and set it under Details.',
          g.open.map(x => `<div class="clRow">${box('rm', x.id, S.pick.has(x.id), 'Remove')}<div class="clLine">${line(x)}</div>${openBtn(x)}</div>`).join(''));
    const n = S.join.size + S.pick.size;
    el.innerHTML = `<div class="modal cleanModal" role="dialog" aria-label="Clean up games">
      <div class="ph"><span class="label">Clean up games</span><span class="grow"></span><button class="btn small" data-act="cleanClose" ${S.busy ? 'disabled' : ''}>Close</button></div>
      <div class="clBody">${body}</div>
      <div class="clFoot"><span class="tiny grow">${esc(S.msg) || 'Removed games go to trash, and Champions Deck drops its copies too unless you changed them there since.'}</span>
        <button class="btn primary" data-act="cleanGo" ${!n || S.busy || !g ? 'disabled' : ''}>${S.busy ? 'Working…' : n ? `Clean up ${n}` : 'Clean up'}</button></div></div>`;
  }
})(window);
