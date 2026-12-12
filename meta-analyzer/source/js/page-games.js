/* ===== My games: how you are doing, from Match Extract =====
   1.3.0. The owner: "the Opponents tab is interesting but doesn't give much context to what I brought or
   the matchup so it's kind of just random teams". Each game is your six against theirs: who was
   brought and led, who fainted, who knocked out whom (read from the replay log), and a matchup
   grid of who threatens whom. The right column sums up the games in the filter. */
const mxBase = id => { const s = mxSp(id); return s && s.mg ? toId(s.bs) : id; };
function mxGameList() {
  const f = S.gm, q = toId(f.q);
  return MX_MINE.filter(b => (b.format || 'doubles') === f.fmt
    && (!f.team || b.teamName === f.team)
    && (!f.res || (f.res === 'W') === (b.result === 'win'))
    && (!q || toId(b.opponent || '').includes(q) || [...b.opp.mons, ...b.you.mons].some(id => toId(formName(id)).includes(q)))
    && (!fTypes('gm').length || b.opp.mons.some(id => fTypeOK(mxTypesOf(id), 'gm'))));
}
/* The opponent's side as a team the strategy tools read (built once per game). */
function mxGameOpp(b) { return mxMineGames(b.format || 'doubles').find(t => t.mineGame && t.mineGame.id === b.id); }

MX_RENDER.games = () => {
  const f = S.gm;
  if (!MX_MINE.length) return `<div class="pg pg-gm1"><section class="panel fill"><div class="empty bigEmpty"><h2>Your games</h2><p>${mxOnSite() ? 'Games you add to the team builder (Battles) show here by themselves. You can also import' : 'Import'} Match Extract's All-Games file (or a Champions Deck backup) to see every game you played: what you brought against what they brought, who knocked out whom, and what keeps beating you.</p>
    <button class="btn primary" data-action="pick" data-input="mineInput2">Import games…</button><input type="file" id="mineInput2" accept=".json" data-action="mineFile" hidden></div></section></div>`;
  const games = mxGameList();
  if (!games.some(b => b.id === f.sel)) f.sel = (games[0] || {}).id || '';
  const teams = [...new Set(MX_MINE.filter(b => (b.format || 'doubles') === f.fmt).map(b => b.teamName).filter(Boolean))];
  const box = fbox('gm', { search: 'Opponent or Pokémon', summary: [f.team, f.res === 'W' ? 'Wins' : f.res === 'L' ? 'Losses' : ''], groups: [
    ['Your team', `<select data-action="setSel" data-path="gm.team"><option value="">Any team</option>${teams.map(t => `<option ${f.team === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`],
    ['Result', seg('gm.res', f.res, [['', 'All'], ['W', 'Wins'], ['L', 'Losses']], 'sm')]],
    side: '' });
  const list = games.map(b => {
    const yb = b.you.brought.length ? b.you.brought : b.you.mons.slice(0, 4), ob = b.opp.brought.length ? b.opp.brought : b.opp.mons;
    return `<div class="grow ${b.id === f.sel ? 'on' : ''}" data-action="gmSel" data-id="${esc(b.id)}"><div class="gr1"><span class="place ${b.result === 'win' ? 'won' : 'lost'}">${b.result === 'win' ? 'W' : 'L'}</span><b>${esc(b.opponent || 'Opponent')}</b><span class="dim small">${esc(shortDate(new Date(b.ts || 0).toISOString()))}${b.turns ? ' · ' + b.turns + ' turns' : ''}</span></div>
      <div class="gr2"><span class="six sm">${yb.map(id => spriteImg(id)).join('')}</span><span class="vs">vs</span><span class="six sm">${ob.map(id => spriteImg(id)).join('')}</span></div></div>`;
  }).join('') || '<div class="empty">No games match.</div>';
  const sel = games.find(b => b.id === f.sel);
  /* 2.1.0: the games and the summary are two sections, not three columns at once */
  const extra = `${seg('gm.fmt', f.fmt, [['doubles', 'Doubles'], ['singles', 'Singles']], 'sm')}<span class="dim small" data-tip="Games in the filter, of all you have">${games.length} of ${MX_MINE.length}</span><button class="btn tiny" data-action="pick" data-input="mineInput2" data-tip="Match Extract's All-Games file or a Champions Deck backup. Games already here are updated, not doubled.">Import…</button><input type="file" id="mineInput2" accept=".json" data-action="mineFile" hidden>`;
  const sub = f.sub === 'summary' ? 'summary' : (f.sub = 'games');
  /* 2.2.0: the team builder's page head and panels */
  const head = pageHead('My games', 'Your games from the team builder: your six against theirs, who knocked out whom, and what beats you.', subPills('games', sub) + extra);
  if (sub === 'summary') return dashPage(head, `<section class="dp wideSummary">${gamesSummary(games)}</section>`, 'one');
  return dashPage(head, dp('Games', `${box}<div class="teamList scrollIn lines">${list}</div>`, { body: 'flexCol' }) + `<section class="dp">${sel ? gameDetail(sel) : '<div class="empty">Pick a game.</div>'}</section>`, 'two');
};
MX_ACT.gmSel = el => { S.gm.sel = el.dataset.id; render(); };
MX_ACT.gmCounter = el => { const b = MX_MINE.find(x => x.id === el.dataset.id); if (!b) return; S.page = 'counter'; S.ct.target = 'list'; S.ct.mons = b.opp.mons.slice(); render(); };

/* One game. */
function gameDetail(b) {
  const won = b.result === 'win', ko = b.ko || [];
  const fainted = (side, id) => ko.find(k => k.side === side && mxBase(k.on) === mxBase(id));
  const kos = (side, id) => ko.filter(k => k.side !== side && k.by && mxBase(k.by) === mxBase(id)).length;
  const card = (side, s, id) => {
    const brought = s.brought.length ? s.brought.includes(id) : true, lead = s.leads.includes(id), f = fainted(side, id), k = kos(side, id);
    const mv = (s.moves[id] || []).filter(Boolean), it = s.items[id], ab = s.abilities[id];
    return `<div class="gcard ${brought ? '' : 'out'} ${f ? 'fnt' : ''}" data-action="mon" data-id="${esc(mxBase(id))}">
      <div class="gtop">${lead ? '<span class="gl" data-tip="Led">LEAD</span>' : ''}${k ? `<span class="gk" data-tip="Knocked out ${k}">⚔${k}</span>` : ''}</div>
      <img src="${esc(sdSprite(mxSp(id) || { n: id, bs: id, fo: '' }))}" alt="" onerror="this.style.visibility='hidden'">
      <b>${esc(formName(id))}</b>${f ? `<span class="gf" data-tip="${f.by ? 'Knocked out by ' + esc(formName(f.by)) : esc(f.how || 'Fainted')} on turn ${f.t}">✕ T${f.t}</span>` : brought ? '<span class="gs">standing</span>' : '<span class="gs">not brought</span>'}
      ${it || ab ? `<span class="gi">${esc([it, ab].filter(Boolean).join(' · '))}</span>` : ''}
      ${mv.length ? `<div class="gmv">${mv.map(x => moveChip(x)).join('')}</div>` : ''}</div>`;
  };
  const row = (side, s, label) => `<div class="gside"><div class="minilabel ${side === 'you' ? 'good' : 'bad'}">${label}</div><div class="gcards">${s.mons.map(id => card(side, s, id)).join('')}</div></div>`;
  /* Knockouts in order. */
  const timeline = ko.length ? `<div class="kos">${ko.map(k => `<span class="ko ${k.side === 'opp' ? 'mine' : 'theirs'}" data-tip="Turn ${k.t}: ${k.by ? esc(formName(k.by)) + ' knocked out ' : ''}${esc(formName(k.on))}${!k.by ? ' (' + esc(k.how || 'fainted') + ')' : ''}"><i>T${k.t}</i>${k.by ? spriteImg(k.by) : `<em>${esc(k.how || '—')}</em>`}<span>→</span>${spriteImg(k.on)}</span>`).join('')}</div>` : '<div class="dim small">Re-import this game from Match Extract to see who knocked out whom.</div>';
  /* Matchup grid: their brought down the side, yours across. ▲ you can hit it super-effectively
     with a move you used; ▼ it can hit you super-effectively with a move it showed (or its own
     types, faded, when it showed none). */
  const yb = b.you.brought.length ? b.you.brought : b.you.mons, ob = b.opp.brought.length ? b.opp.brought : b.opp.mons;
  const atkTypes = (s, id) => { const mv = (s.moves[id] || []).filter(Boolean).map(toId).map(x => MX.dex.moves[x]).filter(d => d && d.c !== 'X' && d.bp); return mv.length ? { t: [...new Set(mv.map(d => d.t))], seen: true } : { t: mxTypesOf(id), seen: false }; };
  const cell = (y, o) => {
    const ya = atkTypes(b.you, y), oa = atkTypes(b.opp, o), yt = mxTypesOf(y), ot = mxTypesOf(o);
    const up = ya.t.some(t => mult(t, ot) >= 2), down = oa.t.some(t => mult(t, yt) >= 2);
    return `<td class="${up && down ? 'both' : up ? 'up' : down ? 'down' : ''}" data-tip="${esc(formName(y))} ${up ? 'hits' : 'does not hit'} ${esc(formName(o))} super-effectively; ${esc(formName(o))} ${down ? 'hits' : 'does not hit'} it super-effectively${oa.seen ? '' : ' (by its types: it showed no attacks)'}">${up ? '▲' : ''}${down ? `<span class="${oa.seen ? '' : 'faint'}">▼</span>` : ''}</td>`;
  };
  const grid = `<table class="mugrid"><thead><tr><th></th>${yb.map(y => `<th>${spriteImg(y)}</th>`).join('')}</tr></thead><tbody>${ob.map(o => `<tr><th>${spriteImg(o)}</th>${yb.map(y => cell(y, o)).join('')}</tr>`).join('')}</tbody></table>`;
  const opp = mxGameOpp(b);
  return `<div class="detHead"><span class="place big ${won ? 'won' : 'lost'}">${won ? 'WIN' : 'LOSS'}</span><div><h2>vs ${esc(b.opponent || 'Opponent')}</h2><div class="dim small">${esc(new Date(b.ts || 0).toLocaleString())}${b.turns ? ' · ' + b.turns + ' turns' : ''}${b.teamName ? ' · ' + esc(b.teamName) : ''}${(b.tags || []).includes('ranked') ? ' · ranked' : ''}</div></div>
      <span class="row">${opp && opp.arch && opp.arch !== 'Unknown (no sheet)' ? `<span class="badge accent click" data-action="strategy" data-key="${esc(opp.arch)}" data-tip="What they showed adds up to this">${esc(opp.arch)}</span>` : ''}<button class="btn tiny" data-action="gmCounter" data-id="${esc(b.id)}">Counter their team ›</button></span></div>
    <div class="tabBody">${row('you', b.you, 'You')}${row('opp', b.opp, esc(b.opponent || 'Them'))}
      <div class="gBottom"><div><div class="minilabel">Knockouts</div>${timeline}</div>
      <div><div class="minilabel">Matchup <span class="dim">· ▲ you hit it super-effectively · ▼ it hits you</span></div>${grid}</div></div>
      ${gameMetaRow(b)}</div>`;
}
/* Their team against the wider meta: how common each member is, and the tournament teams that
   share four or more of them (what they were probably copying, and how it did). */
function gameMetaRow(b) {
  const scope = mxScope(), agg = mxAgg(scope), ids = [...new Set(b.opp.mons.map(mxBase))];
  const mons = ids.map(id => { const a = agg.sp[id], c = mxCbd(id); return tile(id, a ? pct(a.usage, 0) : '—', { cls: 'sm', corner: c ? `<span class="dim">#${c.rank}</span>` : '', tip: `${formName(id)}: on ${a ? pct(a.usage, 1) : '0%'} of tournament teams${c ? ' · #' + c.rank + ' in ranked doubles' : ''}` }); }).join('');
  const close = (b.format || 'doubles') === 'doubles' ? scope.teams.map(t => ({ t, k: ids.filter(id => t.ids.includes(id)).length })).filter(x => x.k >= 4).sort((x, y) => y.k - x.k || (x.t.pl || 1e9) - (y.t.pl || 1e9)).slice(0, 4) : [];
  return `<div class="gBottom gMeta"><div><div class="minilabel">Their team in the meta <span class="dim">· tournament share · ranked #</span></div><div class="tileGrid sm six6">${mons}</div></div>
    <div><div class="minilabel">Closest tournament teams</div>${close.length ? `<div class="teamList">${close.map(x => teamRow(x.t).replace('<span class="tmeta">', `<span class="badge" data-tip="${x.k} of their 6 match">${x.k}/6</span><span class="tmeta">`)).join('')}</div>` : '<div class="dim small">No tournament team shares four of their Pokémon.</div>'}</div></div>`;
}

/* The games in the filter, summed up. */
function gamesSummary(games) {
  const W = games.filter(b => b.result === 'win').length;
  const byTeam = {}, oppMon = {}, koBy = {}, mine = {};
  for (const b of games) {
    const w = b.result === 'win';
    const t = byTeam[b.teamName || '—'] || (byTeam[b.teamName || '—'] = { k: b.teamName || '—', w: 0, n: 0 }); t.n++; if (w) t.w++;
    for (const id of new Set(b.opp.mons.map(mxBase))) { const x = oppMon[id] || (oppMon[id] = { id, w: 0, n: 0, brought: 0 }); x.n++; if (w) x.w++; }
    for (const id of new Set(b.opp.brought.map(mxBase))) oppMon[id] && oppMon[id].brought++;
    for (const k of b.ko || []) {
      if (k.side === 'you' && k.by) { const id = mxBase(k.by); koBy[id] = (koBy[id] || 0) + 1; }
      const me = k.side === 'you' ? mxBase(k.on) : k.by ? mxBase(k.by) : null;
      if (me) { const x = mine[me] || (mine[me] = { id: me, ko: 0, fnt: 0 }); if (k.side === 'you') x.fnt++; else x.ko++; }
    }
    for (const id of b.you.brought) { const x = mine[mxBase(id)] || (mine[mxBase(id)] = { id: mxBase(id), ko: 0, fnt: 0 }); x.br = (x.br || 0) + 1; }
  }
  const tough = Object.values(oppMon).filter(x => x.n >= 2).sort((a, b) => (a.w / a.n) - (b.w / b.n) || b.n - a.n).slice(0, 12);
  const killers = Object.entries(koBy).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const stars = Object.values(mine).filter(x => x.br).sort((a, b) => (b.ko - b.fnt) - (a.ko - a.fnt)).slice(0, 8);
  const opps = mxMineGames(S.gm.fmt).filter(t => games.some(b => b.id === t.mineGame.id));
  const arch = {};
  for (const t of opps) { const x = arch[t.arch] || (arch[t.arch] = { k: t.arch, w: 0, n: 0 }); x.n++; if (t.result === 'W') x.w++; }
  return `<div class="panelHead"><span class="label">How you're doing</span><span class="row">${chip(`${W}–${games.length - W}`)}${wrBadge(W, games.length, 10)}</span></div>
    <div class="panelBody scroll">
      ${Object.keys(byTeam).length > 1 ? `<div class="minilabel">By your team</div>${Object.values(byTeam).sort((a, b) => b.n - a.n).map(x => `<div class="srow" data-action="set" data-path="gm.team" data-v="${esc(x.k === '—' ? '' : x.k)}"><span class="sl">${esc(x.k)}</span><span class="dim small">${x.w}–${x.n - x.w}</span>${heat(x.w / x.n, x.n, 3)}</div>`).join('')}` : ''}
      <div class="minilabel bad" style="margin-top:10px" data-tip="Opposing Pokémon on 2+ of these teams, worst record first. Corner: how many games it was on the team.">What beats you</div><div class="tileGrid sm">${tough.map(x => tile(x.id, heat(x.w / x.n, x.n, 2), { cls: 'sm', corner: `<span class="dim">${x.n}</span>`, tip: `On ${x.n} of their teams (brought in ${x.brought}) · you won ${x.w} of ${x.n}` })).join('') || '<span class="dim small">Needs more games.</span>'}</div>
      ${killers.length ? `<div class="minilabel bad" style="margin-top:10px">Knocks out your Pokémon most</div><div class="tileGrid sm">${killers.map(([id, n]) => tile(id, n + ' KO', { cls: 'sm' })).join('')}</div>` : ''}
      ${stars.length ? `<div class="minilabel good" style="margin-top:10px">Your Pokémon</div><div class="tileGrid sm">${stars.map(x => tile(x.id, `<span class="good">${x.ko}⚔</span> <span class="bad">${x.fnt}✕</span>`, { cls: 'sm', tip: `Brought ${x.br} times · ${x.ko} knockouts · fainted ${x.fnt} times` })).join('')}</div>` : ''}
      <div class="minilabel" style="margin-top:10px">Against their strategies</div>${Object.values(arch).sort((a, b) => b.n - a.n).slice(0, 8).map(x => `<div class="srow" data-action="strategy" data-key="${esc(x.k)}"><span class="sl">${esc(x.k)}</span><span class="dim small">${x.n}</span>${heat(x.w / x.n, x.n, 3)}</div>`).join('')}
      <button class="btn small" style="margin-top:12px" data-action="counter" data-target="mine">Counter your opponents ›</button>
    </div>`;
}

