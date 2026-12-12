/* ===== Tournaments: events -> one event -> one team (2.0.0; one screen each since 2.1.0) =====
   The owner, 2026-10-25: "more of a system dedicated to tournaments and high ranking teams, browsing them
   and their sets". 2.1.0: the event list, an event, and a team are each their own screen, with crumbs
   back; the Ladder and All teams are sections beside them. A team opens here wherever it is clicked.
   2.2.0 (The owner: "the teams are small and it's really cluttered ... larger 2x3 cards"): standings and team
   lists are team cards (dash.js) with a switch back to rows, and a team's screen shows its sheet, its
   types and speed, and its matches side by side as panels. */
function mxEventList() {
  const f = S.tr, q = toId(f.q);
  const has = new Map(); for (const t of MX.teams) has.set(t.ev, (has.get(t.ev) || 0) + 1);
  return Object.values(MX.events).filter(e => has.get(e.id)
    && (f.src === 'all' || e.src === f.src) && (e.src === 'vgc' || (e.players || 0) >= (+f.min || 0))
    && (!q || toId(e.name).includes(q))).sort((a, b) => b.t - a.t);
}
function mxEventTeams(ev) { return mxMemoGet('evt|' + ev + '|' + MX.ver, () => MX.teams.filter(t => t.ev === ev).sort((a, b) => (a.pl || 1e9) - (b.pl || 1e9))); }
const crumbEvents = ['Events', 'data-action="sub" data-page="tournaments" data-v="events"'];

MX_RENDER.tournaments = () => {
  const f = S.tr;
  if (!['events', 'event', 'team', 'ladder', 'teams'].includes(f.sub)) f.sub = 'events';
  if (f.sub === 'event' && !MX.events[f.ev]) f.sub = 'events';
  if (f.sub === 'team' && !MX.byId[f.team]) f.sub = MX.events[f.ev] ? 'event' : 'events';
  if (f.sub === 'event') return eventPage();
  if (f.sub === 'team') return teamPage(MX.byId[f.team]);
  if (f.sub === 'ladder') return ladderPage();
  if (f.sub === 'teams') return allTeamsPage();
  return eventsPage();
};
MX_ACT.trEv = el => { S.page = 'tournaments'; S.tr.ev = el.dataset.id; S.tr.sub = 'event'; render(); };
MX_ACT.trTeam = el => { S.page = 'tournaments'; S.tr.team = el.dataset.id; S.tr.ev = (MX.byId[el.dataset.id] || {}).ev || S.tr.ev; S.tr.sub = 'team'; render(); };

/* ---- the events, as cards ---- */
function eventsPage() {
  const f = S.tr, list = mxEventList();
  const box = fbox('tr', { search: 'Event name', types: false, summary: [f.src !== 'all' ? (f.src === 'vgc' ? 'Official' : 'Online') : '', +f.min ? f.min + '+ players' : ''], groups: [['Events', seg('tr.src', f.src, [['all', 'All'], ['vgc', 'Official'], ['lp', 'Online']], 'sm')], ['Online events of', seg('tr.min', f.min, [[0, 'Any size'], [32, '32+'], [64, '64+'], [128, '128+']], 'sm')]], side: `<span class="dim small">${list.length} events</span>` });
  const cards = list.slice(0, 200).map(e => {
    const teams = mxEventTeams(e.id), w = teams.find(t => t.pl === 1), use = {};
    for (const t of teams) for (const id of new Set(t.ids)) use[id] = (use[id] || 0) + 1;
    const top = Object.entries(use).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return `<div class="evCard ${e.src === 'vgc' ? 'official' : ''}" data-action="trEv" data-id="${esc(e.id)}"><div class="evTop">${srcTag(e)}<b>${esc(shortEvent(e.name))}</b></div><div class="dim small">${esc(shortDate(e.date))} · ${num(e.players || teams.length)} players</div>
      ${w ? `<div class="evWin"><span class="tiny gold">WON BY</span>${sixHTML(w)}</div>` : ''}<div class="evMost"><span class="tiny dim">most brought</span><span class="six sm">${top.map(([id]) => spriteImg(id)).join('')}</span></div></div>`;
  }).join('');
  const head = pageHead('Tournaments', 'Every event, newest first. Open one for its standings and full team sheets.', subPills('tournaments', 'events'));
  return dashPage(head, dp('Events', `${box}<div class="evGrid scrollIn">${cards || '<div class="empty">No events match.</div>'}</div>`, { body: 'flexCol' }), 'one');
}

/* ---- one event: what was brought, its strategies, and the standings ---- */
function eventPage() {
  const e = MX.events[S.tr.ev], teams = mxEventTeams(e.id), cutN = teams.filter(t => t.cut).length;
  const use = {}; for (const t of teams) for (const id of new Set(t.ids)) { const x = use[id] || (use[id] = { id, n: 0, cut: 0 }); x.n++; if (t.cut) x.cut++; }
  const top = Object.values(use).sort((a, b) => b.n - a.n).slice(0, 24);
  const arch = {}; for (const t of teams.filter(x => x.open)) arch[t.arch] = (arch[t.arch] || 0) + 1;
  const head = pageHead(`<span class="crumbs">${crumbsHTML([crumbEvents])}<span class="crumbSep">›</span></span>${srcTag(e)}${esc(shortEvent(e.name))}`, `${esc(shortDate(e.date))} · ${num(e.players || teams.length)} players${cutN ? ` · top ${cutN} cut` : ''} · <a href="${esc(e.url || '#')}" target="_blank" rel="noopener">source ↗</a>`, subPills('tournaments', 'events'));
  const brought = `<div class="tileGrid">${top.map(x => tile(x.id, pct(x.n / teams.length, 0), { corner: cutN ? `<span class="dim">${x.cut}✂</span>` : '', tip: `${formName(x.id)}: on ${x.n} of ${teams.length} teams${cutN ? `, ${x.cut} in top cut` : ''}` })).join('')}</div>`;
  const strats = `<div class="lines">${Object.entries(arch).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `<div class="srow" data-action="strategy" data-key="${esc(k)}"><span class="sl">${esc(k)}</span><span class="dim small">${pct(n / (teams.filter(x => x.open).length || 1), 0)}</span>${chip(n)}</div>`).join('') || '<div class="dim small">No team sheets.</div>'}</div>`;
  const rowFn = t => `<div class="trow" data-action="trTeam" data-id="${esc(t.id)}">${placeBadge(t)}${sixHTML(t)}<span class="tmeta"><span>${esc(t.pn || '')}${t.cc ? ' <span class="dim">' + esc(t.cc) + '</span>' : ''}</span><span class="dim">${t.w}-${t.l}${t.t ? '-' + t.t : ''}${t.open ? ' · ' + esc(t.arch) : ' · no sheet'}</span></span></div>`;
  return dashPage(head, dp('Most brought here', brought, { area: 'a', sub: cutN ? '✂ = in the top ' + cutN : '' }) + dp('Strategies here', strats, { area: 'b' })
    + dp('Standings', teamsView(teams, { key: 'ev|' + e.id, cut: cutN, row: rowFn }), { area: 'c', tabs: ptabsHTML('teamsView', MX_CARDS) }), 'side');
}

/* ---- one team: its sheet beside its types, speed and matches ---- */
/* 2.1.0: a set's base stats on the sheet, the nature's raised stat gold and lowered one dim (MX_NAT: insight.js) */
function smStats(form, nature) {
  const s = mxSp(form); if (!s) return '';
  const L = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'], n = MX_NAT[toId(nature)] || [], r = mxSpeedRange(form, nature);
  return `<div class="smStats">${s.s.map((v, i) => `<div class="smS ${n[0] === i ? 'up' : n[1] === i ? 'down' : ''}" data-tip="${L[i]} ${v}${i === 5 && r ? ` · level 50: ${r.lo}–${r.hi}` : ''}"><span>${L[i]}</span><b>${v}</b>${bar(v, 160, v >= 110 ? 'gold' : '')}</div>`).join('')}</div>`;
}
function teamPage(t) {
  const B = t.mons.map(m => mxBattler(m, true)), w = t.facets.weather[0];
  const vr = (MX.snap.replicas || []).find(r => toId(r.player).includes(toId(t.pn)) && r.ids.filter(x => t.ids.includes(x) || t.mons.some(m => m.m === x)).length >= 5);
  const others = MX.teams.filter(x => x.pn && x.pn === t.pn && x.id !== t.id).sort((a, b) => b.t0 - a.t0).slice(0, 12);
  const cards = t.mons.map((m, i) => { const f = m.m || m.s, s = mxSp(f) || { t: [], ab: [] };
    return `<div class="sheetMon"><img src="${esc(sdSprite(mxSp(f) || { n: f, bs: f }))}" alt="" data-action="mon" data-id="${esc(m.s)}" onerror="this.style.visibility='hidden'"><div class="smI"><b data-action="mon" data-id="${esc(m.s)}">${esc(formName(f))}</b><div>${typesHTML(f)}</div>
      <div class="small">${m.i ? '<span class="gold">' + esc(m.i) + '</span>' : '<span class="dim">no item</span>'}</div><div class="dim small">${esc(m.a || '')}${m.m && s.ab[0] && toId(s.ab[0]) !== toId(m.a) ? ' → ' + esc(s.ab[0]) : ''}${m.n ? ' · ' + esc(m.n) : ''}</div></div>
      ${smStats(f, m.n)}<div class="mvs">${m.mv.map(x => moveChip(x, B[i], w)).join('')}</div></div>`; }).join('');
  const facts = `<span class="teamFacts"><span class="tf"><b>${t.pl ? ordinal(t.pl) : '—'}</b><span>${t.E.players ? 'of ' + t.E.players : 'place'}</span></span><span class="tf"><b>${t.w}-${t.l}</b><span>record</span></span>${t.open ? `<span class="tf click" data-action="strategy" data-key="${esc(t.arch)}"><b class="small">${esc(t.arch)}</b><span>strategy</span></span>` : ''}</span>`;
  const acts = `<span class="actRow"><button class="btn small primary" data-action="toDeck" data-team="${esc(t.id)}" data-tip="Opens the team builder with this team saved, sets and all">Build it in the Deck ›</button><button class="btn small" data-action="copy" data-text="${esc(mxPaste(t))}">Copy as a paste</button>${vr && vr.code ? `<button class="btn small gold" data-action="copy" data-text="${esc(vr.code)}" data-tip="In-game rental code (click to copy)">Rental ${esc(vr.code)}</button>` : ''}<button class="btn small" data-action="counter" data-target="team" data-team="${esc(t.id)}">Counter it ›</button>${pinBtn('team', t.id)}</span>`;
  const head = pageHead(`<span class="crumbs">${crumbsHTML([crumbEvents, [esc(shortEvent(t.E.name)), `data-action="trEv" data-id="${esc(t.ev)}"`]])}<span class="crumbSep">›</span></span>${esc(t.pn || 'Team')}${t.cc ? ` <span class="dim small">${esc(t.cc)}</span>` : ''}`, '', facts + acts);
  /* types and speed */
  const sp = t.mons.map(m => ({ m, r: mxSpeedRange(m.m || m.s, m.n) })).filter(x => x.r).sort((a, b) => b.r.hi - a.r.hi);
  const speeds = sp.map(x => `<div class="lr">${spriteImg(x.m.m || x.m.s)}<span class="ln">${esc(formName(x.m.m || x.m.s))} <span class="${x.r.f > 1 ? 'good' : x.r.f < 1 ? 'bad' : 'dim'} small">${esc(x.m.n || '')}</span></span>${bar(x.r.hi, 260)}<b>${x.r.lo}–${x.r.hi}${toId(x.m.i) === 'choicescarf' ? ' <span class="gold">×1.5</span>' : ''}</b></div>`).join('');
  const rows = B.map(b => ({ b, n: mxNotesFor(b) })).filter(x => x.n.length);
  const notes = rows.map(x => `<div class="noteLine">${spriteImg(x.b.mon.m || x.b.mon.s)}<span class="chips">${x.n.map(n => `<span class="itx ${n.side}" data-tip="${esc(n.text)}">${esc(n.label)}</span>`).join('')}</span></div>`).join('') || '<div class="dim small">Nothing notable.</div>';
  const kOpts = [['together', 'Together', 'Weak ✕ and resist ✓ per attacking type'], ['speed', 'Speed'], ['brings', 'What it brings']], kv = ptab('tm.k', kOpts);
  const G = mxGroupInfo([t], 'team1|' + t.id, t.mons), picks = [S.tm.ty, S.tm.ty2].filter(x => TYPES.includes(x));
  const games = mxTeamMatches(t);
  const matches = games.length ? `<div class="teamList lines">${games.map(g => `<div class="trow" data-action="trTeam" data-id="${esc(g.opp.id)}"><span class="place ${g.res === 'W' ? 'won' : g.res === 'L' ? 'lost' : ''}">${g.res}</span>${sixHTML(g.opp)}<span class="tmeta"><span>Round ${g.m.r} · ${esc(g.opp.pn)}</span><span class="dim">${esc(g.opp.arch)}</span></span></div>`).join('')}</div>` : '<div class="empty">No recorded matches with a known opponent.</div>';
  const otherHTML = others.length ? `<div class="teamList lines">${others.map(x => `<div class="trow" data-action="trTeam" data-id="${esc(x.id)}">${placeBadge(x)}${sixHTML(x, 'sm')}<span class="tmeta"><span>${esc(shortEvent(x.E.name))}</span><span class="dim">${x.w}-${x.l} · ${esc(shortDate(x.E.date))}</span></span></div>`).join('')}</div>` : '<div class="empty">No other results for this player.</div>';
  const bOpts = [['matches', 'Matches'], ['map', 'Type map'], ['others', 'Other results']], bv = ptab('tm.b', bOpts);
  const sheet = t.open ? `<div class="sheet">${cards}</div>` : `<div class="six big">${sixHTML(t)}</div><div class="empty">No open team sheet for this player.</div>`;
  return dashPage(head, dp('Team sheet', sheet, { area: 'a' })
    + dp('Types & speed', kv === 'speed' ? `<div class="speedList one lines">${speeds}</div>` : kv === 'brings' ? notes : togetherHTML(B), { area: 'b', tabs: ptabsHTML('tm.k', kOpts) })
    + dp(bv === 'map' ? 'Its type map' : bv === 'others' ? `${esc(t.pn || 'The player')}'s other results` : 'Its matches', bv === 'map' ? typeMap('tm', mxMapStats(G), { who: 'this team' }) + typeFocus(G, picks, { who: 'this team' }) : bv === 'others' ? otherHTML : matches, { area: 'c', tabs: ptabsHTML('tm.b', bOpts) }), 'team');
}

/* ---- the Ladder: Showdown games at 1760+ ---- */
function ladderPage() {
  const f = S.tr, q = toId(f.lq);
  const games = MX.replays.filter(r => r.w && (!q || [r.p1, r.p2].some(s => toId(s.n).includes(q) || s.team.some(id => toId(mxName(id)).includes(q))))).sort((a, b) => { const wr = g => ((g.w === 1 ? g.p1 : g.p2).r || 0); return f.lsort === 'rating' ? wr(b) - wr(a) : b.t - a.t; });   /* Highest: by the winner's rating, the one each row shows */
  if (!games.some(g => g.id === f.game)) f.game = (games[0] || {}).id || '';
  const rows = games.slice(0, 300).map(g => { const win = g.w === 1 ? g.p1 : g.p2, lose = g.w === 1 ? g.p2 : g.p1;
    return `<div class="evRow ${g.id === f.game ? 'on' : ''}" data-action="trGame" data-id="${esc(g.id)}"><div class="evTop"><b>${esc(win.n)}</b><span class="badge" data-tip="Their rating">${win.r || '—'}</span><span class="dim small">beat ${esc(lose.n)} · ${esc(ago(new Date(g.t * 1000).toISOString()))}</span></div><div class="evWin"><span class="six sm">${win.team.map(id => spriteImg(win.mega && mxSp(win.mega) && toId(mxSp(win.mega).bs) === id ? win.mega : id)).join('')}</span></div></div>`; }).join('');
  const list = `<div class="fbox"><input type="search" placeholder="Player or Pokémon" value="${esc(f.lq || '')}" data-action="search" data-path="tr.lq">${seg('tr.lsort', f.lsort, [['date', 'Newest'], ['rating', 'Highest']], 'sm')}</div><div class="scrollIn lines">${rows || '<div class="empty">No games.</div>'}</div>`;
  const head = pageHead('Ladder', 'Showdown games rated 1760 and up, newest or highest first: both teams, who led, and the moves they showed.', subPills('tournaments', 'ladder'));
  return dashPage(head, dp('Games', list, { body: 'flexCol' }) + `<section class="dp">${ladderGame()}</section>`, 'two');
}
MX_ACT.trGame = el => { S.tr.game = el.dataset.id; render(); };
function ladderSideHTML(s, won) {
  const megaBase = s.mega && mxSp(s.mega) ? toId(mxSp(s.mega).bs) : '';
  return `<div class="ladSide ${won ? 'won' : ''}"><div class="ladHead"><b>${esc(s.n)}</b><span class="badge">${s.r || '—'}</span>${won ? '<span class="place won">W</span>' : '<span class="place lost">L</span>'}</div>
    <div class="gcards">${s.team.map(id => { const f = id === megaBase ? s.mega : id, br = s.brought.includes(id), ld = s.leads.includes(id), mv = (s.moves || {})[id] || [];
      return `<div class="gcard ${br ? '' : 'out'}" data-action="mon" data-id="${esc(id)}"><div class="gtop">${ld ? '<span class="gl">LEAD</span>' : ''}</div><img src="${esc(sdSprite(mxSp(f) || { n: f, bs: f }))}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(formName(f))}</b>${mv.length ? `<div class="gmv">${mv.map(x => moveChip(x)).join('')}</div>` : `<span class="gs">${br ? 'no moves shown' : 'not brought'}</span>`}</div>`; }).join('')}</div></div>`;
}
function ladderGame() {
  const g = MX.replays.find(r => r.id === S.tr.game); if (!g) return '<div class="empty">Pick a game.</div>';
  const win = g.w === 1 ? g.p1 : g.p2;
  return `<div class="dpHead"><h3>${esc(g.p1.n)} vs ${esc(g.p2.n)}</h3><span class="dpSub">rated ${g.rating || '—'} · ${g.turns || '?'} turns · ${esc(new Date(g.t * 1000).toLocaleString())} · <a href="https://replay.pokemonshowdown.com/${esc(g.id)}" target="_blank" rel="noopener">replay ↗</a></span><span class="dpRight"><button class="btn small" data-action="ladCounter" data-id="${esc(g.id)}">Counter ${esc(win.n)}'s team ›</button></span></div>
    <div class="dpBody">${ladderSideHTML(win, true)}${ladderSideHTML(g.w === 1 ? g.p2 : g.p1, false)}<div class="dim small" style="margin-top:8px">Faded: not brought. Moves are the ones each side showed in the game.</div></div>`;
}
MX_ACT.ladCounter = el => { const g = MX.replays.find(r => r.id === el.dataset.id); if (!g) return; const win = g.w === 1 ? g.p1 : g.p2; S.page = 'counter'; S.ct.target = 'list'; S.ct.mons = win.team.map(id => id === (win.mega && mxSp(win.mega) && toId(mxSp(win.mega).bs)) ? win.mega : id); render(); };

/* ---- All teams: every tournament team, filtered, as cards ---- */
function allTeamsPage() {
  const scope = mxScope(), A = mxArchAgg(scope), tm = S.tm;
  const pool = mxSortTeams(mxTeamPool(), tm.sort);
  const used = mxAgg(scope).list.map(a => a.id).sort((a, b) => mxName(a).localeCompare(mxName(b)));
  const strat = `<select data-action="setSel" data-path="tm.strat"><option value="">Any strategy</option>${MX_FAMILIES.map(F => `<optgroup label="${F.label}">${F.keys.filter(k => A.facet[k]).map(k => `<option value="${esc(k)}" ${tm.strat === k ? 'selected' : ''}>${esc(mxStrategyLabel(k))}</option>`).join('')}</optgroup>`).join('')}</select>`;
  const incChips = tm.inc.map(id => `<span class="badge click" data-action="tmDel" data-id="${esc(id)}">${spriteImg(id)}${esc(formName(id))} ✕</span>`).join('');
  const box = fbox('tm', { search: 'Player, Pokémon or event', summary: [tm.strat ? mxStrategyLabel(tm.strat) : '', tm.sort === 'date' ? 'Newest' : '', tm.mode === 'cores' ? 'Cores' : ''], groups: [['Strategy', strat], ['Sort', seg('tm.sort', tm.sort, [['place', 'Best finish'], ['date', 'Newest']], 'sm')], ['Show', seg('tm.mode', tm.mode, [['teams', 'Teams'], ['cores', 'Cores', 'Teams grouped by the four Pokémon they share']], 'sm')], ['Must include', `<select data-action="tmAdd"><option value="">+ Pokémon…</option>${used.map(id => `<option value="${esc(id)}">${esc(mxName(id))}</option>`).join('')}</select>`]], side: `${incChips}<span class="dim small">${num(pool.length)} teams</span>` });
  let list;
  if (tm.mode === 'cores') {
    const fams = mxFamilies({ ...scope, teams: pool, key: scope.key + '|tm|' + tm.strat + '|' + tm.inc.join(',') + '|' + tm.q + '|' + fTypes('tm').join() + tm.tmode });
    mxFamilies._last = fams;
    list = fams.length ? `<div class="teamList cols2 lines">${fams.map((f, i) => `<div class="trow" data-action="tmCore" data-i="${i}"><span class="six">${f.core.map(id => spriteImg(id)).join('')}</span><span class="six sm faint">${f.others.slice(0, 3).map(([id]) => spriteImg(id)).join('')}</span><span class="tmeta">${chip(num(f.n) + ' teams')}${wrBadge(f.w, f.games)}</span></div>`).join('')}</div>` : '<div class="empty">Too few teams to group.</div>';
  } else list = teamsView(pool, { key: 'all|' + scope.key + tm.strat + tm.inc.join() + tm.q, row: t => `<div class="trow" data-action="trTeam" data-id="${esc(t.id)}">${placeBadge(t)}${sixHTML(t)}<span class="tmeta"><span>${esc(t.pn || '')}</span><span class="dim">${t.w}-${t.l}${t.t ? '-' + t.t : ''} · ${srcTag(t.E)}${esc(shortEvent(t.E.name))}${t.open ? ' · ' + esc(t.arch) : ''}</span></span></div>` });
  const head = pageHead('All teams', 'Every tournament team in scope. Filter by strategy, Pokémon or player; open one for its sheet.', subPills('tournaments', 'teams'));
  return dashPage(head, dp('Teams', `${box}<div class="scrollIn">${list}</div>`, { body: 'flexCol', tabs: tm.mode === 'cores' ? '' : ptabsHTML('teamsView', MX_CARDS) }), 'one');
}
