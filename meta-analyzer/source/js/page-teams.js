/* ===== Strategies: what teams are trying to do (page id 'teams') =====
   2.1.0: the families as big cards; strategies against each other as a grid; one strategy on its own
   screen. Teams themselves open under Tournaments, and the full team list is Tournaments → All teams.
   2.2.0: one strategy is panels on one screen (who sets it up, how it does, its teams), with the team
   planner (plan.js) beside it; "Plan a team" is the planner on its own, for any strategy. */
function mxTeamPool() {
  const scope = mxScope(), f = S.tm, q = toId(f.q);
  return scope.teams.filter(t => (!f.strat || mxTeamHasStrategy(t, f.strat)) && f.inc.every(id => t.ids.includes(id) || t.mons.some(m => m.m === id))
    && (!q || toId(t.pn || '').includes(q) || t.mons.some(m => toId(mxName(m.s)).includes(q)) || toId(t.E.name || '').includes(q))
    && (!fTypes('tm').length || t.mons.some(m => fTypeOK(mxTypesOf(m.m || m.s), 'tm'))));
}

MX_RENDER.teams = () => {
  const scope = mxScope(), A = mxArchAgg(scope), tm = S.tm;
  if (!['families', 'matrix', 'strategy', 'plan'].includes(tm.sub)) tm.sub = 'families';
  const a = tm.strat ? (A.facet[tm.strat] || A.arch[tm.strat]) : null;
  if (tm.sub === 'strategy' && a) return strategyPage(tm.strat, a, scope);
  if (tm.sub === 'plan') return planPage(scope);
  if (tm.sub === 'matrix') return dashPage(pageHead('Against each other', 'Each row\'s teams against teams playing the column instead. Green: the row wins more. Faint: few matches.', subPills('teams', 'matrix')), matrixPanel(scope), 'one');
  tm.sub = 'families';
  return dashPage(pageHead('Strategies', `What teams are trying to do, and who sets it up. ${num(A.N)} team sheets; a team counts in every family it has a part of.`, subPills('teams', 'families')), famBoardHTML(A), 'one');
};
MX_ACT.tmStrat = el => { S.tm.strat = el.dataset.key; S.tm.sub = el.dataset.key ? 'strategy' : 'families'; render(); };
MX_ACT.tmCore = el => { const f = (mxFamilies._last || [])[+el.dataset.i]; if (f) { S.tm.inc = f.core.slice(); S.tm.mode = 'teams'; render(); } };
MX_ACT.stratTeams = el => { S.tm.strat = el.dataset.key; S.tm.inc = []; S.tm.mode = 'teams'; S.page = 'tournaments'; S.tr.sub = 'teams'; render(); };
MX_ACT.planFor = el => { S.page = 'teams'; S.tm.sub = 'plan'; S.plan.key = el.dataset.key; render(); };

function matrixPanel(scope) {
  const A2 = mxArchAgg(scope), keys = MX_FAMILIES.flatMap(F => F.keys).filter(k => A2.facet[k] && A2.facet[k].n >= 40);
  const cells = mxMatchupsFor(t => mxTeamFamilyKeys(t), scope, 'fam');
  const head = keys.map(k => `<th data-tip="${esc(mxStrategyLabel(k))}: ${pct(A2.facet[k].share, 0)} of teams"><span class="vlab">${esc(mxStrategyLabel(k))}</span></th>`).join('');
  const body = keys.map(r => `<tr><th class="rlab" data-action="tmStrat" data-key="${esc(r)}">${esc(mxStrategyLabel(r))} <span class="dim">${pct(A2.facet[r].share, 0)}</span></th>${keys.map(k => { const x = cells[r + '|' + k]; return r === k ? '<td class="self"></td>' : `<td>${x && x.n >= 8 ? heat(x.w / x.n, x.n, 20) : '<span class="dim">·</span>'}</td>`; }).join('')}<td>${wrBadge(A2.facet[r].w, A2.facet[r].games)}</td></tr>`).join('');
  return dp('Strategies against each other', `<div class="matrixWrap"><table class="stratMx"><thead><tr><th></th>${head}<th>all</th></tr></thead><tbody>${body}</tbody></table></div>`, { sub: 'click a row to open it' });
}

function strategyPage(key, a, scope) {
  const label = mxStrategyLabel(key);
  const games = mxStratMatches(key, scope), won = games.filter(g => g.won).length;
  const notes = mxArchNote(label);
  const vs = {};
  for (const g of games) for (const k of mxTeamFamilyKeys(g.opp)) { const x = vs[k] || (vs[k] = { k, w: 0, n: 0 }); x.n++; if (g.won) x.w++; }
  const vsRows = Object.values(vs).filter(x => x.n >= 6 && x.k !== key).sort((p, q) => q.n - p.n).slice(0, 14);
  const ans = mxAnswersTo(key, scope).slice(0, 18);
  const setters = Object.keys(a.setters || {}).length ? topEntries(a.setters, 10, a.n) : [];
  const chips = `${chip(pct(a.share, 0) + ' of teams')}${wrBadge(a.w, a.games)}${a.cutRate != null ? chip(pct(a.cutRate, 0) + ' top cut') : ''}${games.length ? chip(pct(won / games.length, 0) + ' vs others', { tip: `${won} of ${games.length} matches against teams without it` }) : ''}`;
  const head = pageHead(`<span class="crumbs">${crumbsHTML([['Strategies', 'data-action="sub" data-page="teams" data-v="families"']])}<span class="crumbSep">›</span></span>${esc(label)} ${pinBtn('strat', key)}`, '', `${chips}<button class="btn small" data-action="stratTeams" data-key="${esc(key)}">All its teams ›</button><button class="btn small" data-action="counter" data-target="strategy" data-key="${esc(key)}">Counter it ›</button>`);
  const wOpts = [['setters', setters.length ? 'Set up by' : 'Who plays it'], ...(setters.length ? [['plays', 'Who plays it']] : []), ['notes', 'How it works']], wv = ptab('st.w', wOpts);
  const who = wv === 'notes' ? `<div class="noteBox">${notes.length ? notes.map(esc).join('<br><br>') : 'No notes for this one.'}</div>` : wv === 'setters' && setters.length
    ? `<div class="tileGrid">${setters.map(([id, n, p]) => tile(id, pct(p, 0), { tip: `${formName(id)} sets it on ${pct(p, 0)} of these teams` })).join('')}</div>`
    : `<div class="tileGrid">${topEntries(a.mons, 18, a.n).map(([id, n, p]) => tile(id, pct(p, 0))).join('')}</div>`;
  const rOpts = [['vs', 'Against others'], ['beaten', 'Beaten by', 'Teams with these do better against it than they usually do']], rv = ptab('st.r', rOpts);
  const rec = rv === 'beaten' ? `<div class="tileGrid">${ans.map(x => tile(x.id, heat(x.wr, x.n), { tip: `Teams with ${formName(x.id)} won ${x.w} of ${x.n} against it (they usually win ${pct(x.base, 0)})` })).join('') || '<span class="dim small">Not enough matches.</span>'}</div>`
    : `<div class="lines">${vsRows.length ? vsRows.map(x => `<div class="srow" data-action="tmStrat" data-key="${esc(x.k)}"><span class="sl">vs ${esc(mxStrategyLabel(x.k))}</span><span class="dim small">${x.n}</span>${heat(x.w / x.n, x.n)}</div>`).join('') : '<div class="dim small">Not enough matches.</div>'}</div>`;
  const teams = mxSortTeams(scope.teams.filter(t => t.open && mxTeamHasStrategy(t, key)), 'place');
  return dashPage(head, dp('Who', who, { area: 'a', tabs: ptabsHTML('st.w', wOpts) }) + dp('Record', rec, { area: 'b', tabs: ptabsHTML('st.r', rOpts) })
    + dp('Its best teams', teamsView(teams, { key: 'st|' + key }), { area: 'c', tabs: ptabsHTML('teamsView', MX_CARDS) })
    + dp('Plan a team', planHTML(key), { area: 'p', cls: 'planPanel', sub: 'from stats and roles, not only from what is played' }), 'strat');
}

/* The planner on its own screen, for any strategy with a plan. */
function planPage(scope) {
  const A = mxArchAgg(scope), key = MX_PLANS[S.plan.key] ? S.plan.key : 'speed:tr'; S.plan.key = key;
  const pick = `<span class="dpTabs big">${Object.entries(MX_PLANS).map(([k, p]) => `<button class="dpTab ${k === key ? 'on' : ''}" data-action="planFor" data-key="${esc(k)}">${esc(p.label)}</button>`).join('')}</span>`;
  const a = A.facet[key] || A.arch[key];
  const head = pageHead('Plan a team', 'Pick a strategy, then build six. Suggestions come from stats, learnsets and abilities, so they reach Pokémon nobody runs yet; what tournament teams do is only a small bonus.', subPills('teams', 'plan'));
  const notes = mxArchNote(MX_PLANS[key].label);
  const side = (a ? `<div class="sec"><div class="tileGrid">${(Object.keys(a.setters || {}).length ? topEntries(a.setters, 9, a.n) : topEntries(a.mons, 9, a.n)).map(([id, n, p]) => tile(id, pct(p, 0))).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="btn small" data-action="strategy" data-key="${esc(key)}">The ${esc(MX_PLANS[key].label)} page ›</button></div></div>` : '<div class="sec dim small">No tournament teams play it in scope; the plan still works from stats.</div>')
    + (notes.length ? `<div class="sec"><div class="secHead">How it works, and what beats it</div><div class="noteBox">${notes.map(esc).join('<br><br>')}</div></div>` : '');
  return dashPage(head, `<div class="planStrip">${pick}</div>` + dp('Plan a team', planHTML(key), { area: 'p', cls: 'planPanel big' }) + dp(a && Object.keys(a.setters || {}).length ? 'Tournaments set it up with' : 'Tournament teams play', side, { area: 'a', sub: a ? `${pct(a.share, 0)} of teams` : '' }), 'planPg');
}

/* 3.5.0 - The owner, 2026-12-07: "pages like Strategies could use some more theming/design". The families fill two columns
   in their order, each into the shorter column, so a short family no longer leaves a hole beside a long one. */
function famBoardHTML(A) {
  const fams = familiesHTML(A, { big: true, list: true }).map(h => ({ h, w: 1 + (h.match(/class="famSub"/g) || []).length }));
  const cols = [{ w: 0, h: [] }, { w: 0, h: [] }];
  for (const f of fams) { const c = cols[0].w <= cols[1].w ? cols[0] : cols[1]; c.w += f.w; c.h.push(f.h); }
  return `<div class="famBoard">${cols.map(c => `<div class="famCol">${c.h.join('')}</div>`).join('')}</div>`;
}
