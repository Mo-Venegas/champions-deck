/* ===== Overview: the state of the format at a glance (2.0.0) =====
   The meta map plots popularity against performance (Meta lens) or against power on paper (Game
   lens), so "good in the meta" and "good in the game" sit side by side and the gaps show
   (*Design research*). Beside it: the most used, ranked, with what each converts to, and who is
   moving. Strategies moved to Strategies; the type map is on Counter ("Meta"). */
const MX_LENS = {
  wr: { label: 'Win rate', lens: 'meta', tip: 'How often its teams win their matches (30+ matches). Middle line: 50%.', q: ['Sleepers', 'Pillars', 'Fringe', 'Overrated'] },
  conv: { label: 'Top cut', lens: 'meta', tip: 'How often its teams reach top cut, against an average team (events with a cut, 20+ teams). Middle line: 1.0×.', q: ['Sleepers', 'Pillars', 'Fringe', 'Overrated'] },
  power: { label: 'On paper', lens: 'game', tip: 'Power on paper, whatever the meta does with it: stat total, Speed against the meta, how hard the meta hits its typing, how much its STAB hits. 0–100; middle line: the median here.', q: ['Untapped', 'Earned it', 'Niche', 'Team players'] },
};
const MX_Q_TIP = {
  Sleepers: 'Rarely used, but winning: worth a look', Pillars: 'Popular and winning: the meta\'s core', Fringe: 'Rare and not winning', Overrated: 'Popular, but its teams do worse than average',
  Untapped: 'Strong on paper and rarely used: the meta may be missing something', 'Earned it': 'Popular and strong on paper', Niche: 'Rare and modest on paper', 'Team players': 'Popular although modest on paper: its role or partners carry it',
};
const MX_POPULAR = .08;
function mxMapPoints(scope, y) {
  const agg = mxAgg(scope), conv = mxConversion(scope), pw = mxPower(scope);
  const list = agg.list.filter(a => a.usage >= .01).slice(0, 70);
  const pts = list.map(a => {
    let v = null;
    if (y === 'wr') v = a.games >= 30 ? a.wr : null;
    else if (y === 'conv') v = conv.sp[a.id] ? Math.log2(conv.sp[a.id].idx) : null;
    else v = pw.by[a.id] ? pw.by[a.id].score : null;
    return v == null ? null : { id: a.id, form: mxUsual(a.id, scope).form, u: a.usage, v, a };
  }).filter(Boolean);
  return pts;
}
function metaMapSVG(scope, y) {
  const pts = mxMapPoints(scope, y); if (pts.length < 3) return '<div class="empty">Too few teams in scope for a map.</div>';
  const W = 1000, H = 800, L = 54, R = 20, T = 22, B = 40;
  const umin = Math.min(...pts.map(p => p.u)), umax = Math.max(...pts.map(p => p.u));
  const vs = pts.map(p => p.v).sort((a, b) => a - b), med = vs[Math.floor(vs.length / 2)];
  const mid = y === 'wr' ? .5 : y === 'conv' ? 0 : med;
  /* the vertical range fits the points (a few far ones are pulled in to the edge), always with the middle line inside */
  const lo = vs[Math.floor(vs.length * .03)], hi = vs[Math.ceil(vs.length * .97) - 1], pad = (hi - lo) * .08 || .02;
  const dom = [Math.min(lo - pad, mid - pad), Math.max(hi + pad, mid + pad)];
  const umid = Math.min(Math.max(MX_POPULAR, umin * 1.5), umax / 1.5);   /* popular: on 8% of teams or more */
  const X = u => L + (Math.log(u / umin) / Math.log(umax / umin || 2)) * (W - L - R);
  const Y = v => T + (1 - (Math.max(dom[0], Math.min(dom[1], v)) - dom[0]) / (dom[1] - dom[0])) * (H - T - B);
  for (const p of pts) { p.x = X(p.u); p.y = Y(p.v); }
  /* spread overlapping sprites a little; the sprite moves, a faint line keeps its true spot */
  const P = pts.map(p => ({ p, x: p.x, y: p.y }));
  for (let it = 0; it < 60; it++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01;
    if (d < 34) { const k = (34 - d) / 2 / d; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; }
  }
  for (const q of P) { q.x = Math.max(L + 10, Math.min(W - R - 10, q.x)); q.y = Math.max(T + 10, Math.min(H - B - 10, q.y)); }
  const mx = X(umid), my = Y(mid), qn = MX_LENS[y].q;
  const quad = (x, yy, w, h, name, anchor) => `<rect x="${x}" y="${yy}" width="${w}" height="${h}" class="mq ${name.replace(/\W/g, '')}"/><text x="${anchor === 'end' ? x + w - 10 : x + 10}" y="${yy + 18}" text-anchor="${anchor}" class="mqL" data-tip="${esc(MX_Q_TIP[name])}">${name}</text>`;
  const fmtV = v => y === 'wr' ? pct(v, 0) : y === 'conv' ? Math.pow(2, v).toFixed(2) + '×' : Math.round(v * 100);
  const ticksX = [.01, .02, .05, .1, .2, .3, .5].filter(u => u >= umin * .9 && u <= umax * 1.1);
  const ticksY = (y === 'wr' ? [.35, .4, .45, .5, .55, .6, .65] : y === 'conv' ? [-2, -1.5, -1, -.5, 0, .5, 1, 1.5, 2] : [.1, .2, .3, .4, .5, .6, .7, .8, .9]).filter(v => v >= dom[0] && v <= dom[1]);
  const conv = mxConversion(scope).sp, pw = mxPower(scope).by;
  const tip = p => `<b>${esc(formName(p.form))}</b><br>On ${pct(p.u, 1)} of teams · won ${p.a.games ? pct(p.a.wr) : '—'} of ${num(p.a.games)} matches${conv[p.id] ? `<br>Top cut ${conv[p.id].idx.toFixed(2)}× an average team` : ''}${pw[p.id] ? `<br>On paper ${Math.round(pw[p.id].score * 100)}/100` : ''}`;
  return `<svg class="metaMap" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
    ${quad(L, T, mx - L, my - T, qn[0], 'start')}${quad(mx, T, W - R - mx, my - T, qn[1], 'end')}${quad(L, my, mx - L, H - B - my, qn[2], 'start')}${quad(mx, my, W - R - mx, H - B - my, qn[3], 'end')}
    ${ticksX.map(u => `<line x1="${X(u)}" x2="${X(u)}" y1="${H - B}" y2="${H - B + 5}" class="mAx"/><text x="${X(u)}" y="${H - B + 18}" text-anchor="middle" class="mTk">${Math.round(u * 100)}%</text>`).join('')}
    ${ticksY.map(v => `<line x1="${L - 5}" x2="${L}" y1="${Y(v)}" y2="${Y(v)}" class="mAx"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" class="mTk">${fmtV(v)}</text>`).join('')}
    <text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" class="mAxL">Share of tournament teams →</text>
    <text x="14" y="${(T + H - B) / 2}" text-anchor="middle" class="mAxL" transform="rotate(-90 14 ${(T + H - B) / 2})">${MX_LENS[y].label} →</text>
    ${P.map(q => Math.hypot(q.x - q.p.x, q.y - q.p.y) > 6 ? `<line x1="${q.p.x}" y1="${q.p.y}" x2="${q.x}" y2="${q.y}" class="mLead"/><circle cx="${q.p.x}" cy="${q.p.y}" r="2.2" class="mDot"/>` : '').join('')}
    ${P.map(q => `<g class="mPt" data-action="mon" data-id="${esc(q.p.id)}" data-tip="${esc(tip(q.p))}"><circle cx="${q.x}" cy="${q.y}" r="19" class="mHalo"/><image href="${esc(sdSprite(mxSp(q.p.form)))}" x="${q.x - 22}" y="${q.y - 22}" width="44" height="44"/></g>`).join('')}
  </svg>`;
}

/* ---- 2.1.0: Overview as sections ----
   The owner, 2026-10-25: the map "is a bit hard to read as a concept". So the first thing seen is the same
   reading as four labelled boxes with big pictures, each saying what it means in one line; the chart
   is a section of its own, with a key beside it. */
const MX_BOX_TIP = {
  'Core picks': 'Used a lot, and its teams win: the backbone of the format',
  'Hidden gems': 'Not used much, but its teams win: worth trying',
  'Overhyped': 'Used a lot, but its teams win less than average',
  'Niche': 'Not used much, and not winning either',
  'Strong and used': 'Strong on paper, and the meta uses it',
  'Untapped': 'Strong on paper, but few use it: the meta may be missing something',
  'Carried by their team': 'Used a lot though modest on paper: its role or its partners make it work',
};
Object.assign(MX_Q_TIP, MX_BOX_TIP);
MX_LENS.wr.q = MX_LENS.conv.q = ['Hidden gems', 'Core picks', 'Niche', 'Overhyped'];
MX_LENS.power.q = ['Untapped', 'Strong and used', 'Niche', 'Carried by their team'];
const lensSegHTML = y => `<span class="btSeg sm">${['wr', 'conv', 'power'].map(k => `<button class="btSegBtn ${y === k ? 'on' : ''}" data-action="set" data-path="meta.y" data-v="${k}" data-tip="${esc(MX_LENS[k].tip)}">${k === 'wr' ? 'Wins' : k === 'conv' ? 'Top cuts' : 'On paper'}</button>`).join('')}</span>`;
function mxCorners(scope, y) {
  const pts = mxMapPoints(scope, y), mid = y === 'wr' ? .5 : y === 'conv' ? 0 : pts.map(p => p.v).sort((a, b) => a - b)[Math.floor(pts.length / 2)];
  const pick = (rare, high) => pts.filter(p => (p.u < MX_POPULAR) === rare && (p.v >= mid) === high).sort((a, b) => high ? b.v - a.v : a.v - b.v);
  const q = MX_LENS[y].q;
  return [[q[1], pick(false, true)], [q[0], pick(true, true)], [q[3], pick(false, false)], [q[2], pick(true, false)]];
}
/* Most used, as big tiles, from any of the three sources (1.3.0's Top Pokémon, back) */
function mxMetaList() {
  const f = S.meta, scope = mxScope(), agg = mxAgg(scope), trend = mxTrend(7), q = toId(f.q);
  let rows;
  if (f.src === 'ranked') { const L = (MX.snap.ladder.cbd || {}).Doubles || {}; rows = Object.entries(L).map(([id, d]) => ({ id, rank: d.rank, mv: d.trend && d.trend.length > 1 ? d.trend[0][1] - d.rank : 0 })); }
  else if (f.src === 'showdown') { const L = (MX.snap.ladder.smogon || {})['vgc-bo1']; rows = L ? Object.entries(L.mons).map(([id, d]) => ({ id, use: d.usage / 100 })) : []; }
  else rows = agg.list.map(a => ({ id: a.id, use: a.usage, a, d: (trend[a.id] || {}).delta || 0 }));
  rows = rows.filter(r => mxSp(r.id) && (!q || toId(formName(r.id)).includes(q)) && fTypeOK([...new Set([r.id, ...mxMegasOf(r.id)].flatMap(mxTypesOf))], 'meta'));
  if (f.sort === 'name') rows.sort((a, b) => formName(a.id).localeCompare(formName(b.id)));
  else if (f.src === 'ranked') rows.sort((a, b) => a.rank - b.rank);
  else if (f.sort === 'wr' && f.src === 'tour') rows = rows.filter(r => r.a.games >= 30).sort((a, b) => b.a.ci[0] - a.a.ci[0]);
  else rows.sort((a, b) => b.use - a.use);
  return rows;
}
function metaPairs(G) {
  const pairs = mxBestAttackCombos(G.B, 2, true, 5), safe = mxDefTypings(G.atk).filter(x => x.ids.some(id => !mxSp(id).tf)).slice(0, 5);
  return `<div class="focusGrid"><div><div class="minilabel good">Pairs of attacking types</div>${pairs.map(c => `<div class="comboRow" style="cursor:pointer" data-tip="Between them, super-effective on ${pct(c.se, 0)} of the meta's members" data-action="mapPair" data-p="meta" data-a="${c.types[0]}" data-b="${c.types[1]}">${c.types.map(t => typeBadge(t, true)).join('')}${bar(c.se)}<b>${pct(c.se, 0)}</b></div>`).join('')}</div>
    <div><div class="minilabel good">Typings it hurts least</div>${safe.map(x => `<div class="comboRow" data-tip="The meta's attacks average ×${x.avg.toFixed(2)} on this typing">${x.types.map(t => typeBadge(t, true)).join('')}<span class="six sm">${x.ids.filter(id => !mxSp(id).tf).slice(0, 3).map(id => spriteImg(id)).join('')}</span><b>×${x.avg.toFixed(2)}</b></div>`).join('')}</div></div>`;
}

/* ---- 2.2.0: the Overview as a summary dashboard ----
   The owner, 2026-10-26: "a way better summarization page as the opening page than just a 4x4 grid What's
   Good, like, good info but visually boring and too linear for a main page". Like the team builder's
   Home: the headline numbers in the page head, then six panels that each answer one question and lead
   on: most used, what's good (boxes or the map), strategies and their setters, the latest events and
   who won them, who is rising and falling, and the types that work against this meta. */
function ovKpis(scope) {
  const agg = mxAgg(scope), A = mxArchAgg(scope);
  const top = agg.list[0];
  const best = agg.list.filter(a => a.usage >= .03 && a.games >= 60).sort((a, b) => b.ci[0] - a.ci[0])[0];
  const fac = MX_FAMILIES.flatMap(F => F.keys).map(k => A.facet[k]).filter(Boolean).sort((a, b) => b.n - a.n)[0];
  const riser = Object.entries(mxTrend(7)).filter(([, t]) => t.nNow >= 40 && t.nBefore >= 40).sort((a, b) => b[1].delta - a[1].delta)[0];
  const evN = new Set(scope.teams.map(t => t.ev)).size;
  const k = (icon, val, label, act, tip) => `<div class="kpi ${act ? 'click' : ''}" ${act || ''}${tip ? ` data-tip="${esc(tip)}"` : ''}>${icon}<div><b>${val}</b><span>${label}</span></div></div>`;
  const spr = id => `<img class="kpiSpr" src="${esc(sdSprite(mxSp(mxUsual(id, scope).form) || mxSp(id)))}" alt="" onerror="this.style.visibility='hidden'">`;
  return `<div class="kpis">${k('<span class="kpiGlyph">▦</span>', num(scope.teams.length), `teams · ${num(evN)} events`, '', 'Tournament teams in scope (the chip top right sets the scope)')}
    ${top ? k(spr(top.id), pct(top.usage, 0), 'most used: ' + esc(formName(mxUsual(top.id, scope).form)), `data-action="mon" data-id="${esc(top.id)}"`, `On ${pct(top.usage, 1)} of teams`) : ''}
    ${best ? k(spr(best.id), pct(best.wr, 0), 'best win rate: ' + esc(formName(mxUsual(best.id, scope).form)), `data-action="mon" data-id="${esc(best.id)}"`, `On 3% of teams or more, ranked by the cautious end of the 95% range: ${pct(best.ci[0], 0)}–${pct(best.ci[1], 0)} over ${num(best.games)} matches`) : ''}
    ${fac ? k('<span class="kpiGlyph">' + (MX_FAMILIES.find(F => F.keys.includes(fac.key)) || {}).glyph + '</span>', pct(fac.share, 0), 'top strategy: ' + esc(mxStrategyLabel(fac.key)), `data-action="strategy" data-key="${esc(fac.key)}"`, `${num(fac.n)} team sheets`) : ''}
    ${riser ? k(spr(riser[0]), '▲' + (100 * riser[1].delta).toFixed(1), 'rising: ' + esc(formName(riser[0])), `data-action="mon" data-id="${esc(riser[0])}"`, `Share of teams: ${pct(riser[1].before, 0)} the 7 days before, ${pct(riser[1].now, 0)} the last 7`) : ''}</div>`;
}
function ovUsed() {
  const f = S.meta, conv = mxConversion(mxScope()).sp;
  return `<div class="tileGrid big ovTiles">${mxMetaList().slice(0, 30).map(r => {
    if (f.src === 'ranked') return tile(r.id, '#' + r.rank, { cls: 'big', tip: `In-game ranked doubles #${r.rank}` });
    if (f.src === 'showdown') return tile(r.id, pct(r.use, 0), { cls: 'big', tip: `On ${pct(r.use, 1)} of Showdown teams at 1760+` });
    const a = r.a, c = conv[r.id];
    return tile(r.id, pct(a.usage, 0), { cls: 'big', corner: deltaHTML(r.d), sub: a.games ? wrBadge(a.w, a.games) : '', tip: `${formName(r.id)}: on ${pct(a.usage)} of teams · won ${a.games ? pct(a.wr) : '—'} of ${num(a.games)} matches${c ? ' · reaches top cut ' + c.idx.toFixed(2) + '× as often as an average team' : ''}` });
  }).join('')}</div>`;
}
function ovBoxes(scope, y) {
  const num1 = p => y === 'wr' ? pct(p.v, 0) : y === 'conv' ? Math.pow(2, p.v).toFixed(1) + '×' : Math.round(p.v * 100);
  return `<div class="ovBoard">${mxCorners(scope, y).map(([name, list]) => `<div class="ovBox ${name.replace(/\W/g, '')}"><div class="ovBoxHead"><b>${name}</b><span>${esc(MX_BOX_TIP[name])}</span></div>
    <div class="ovBoxTiles">${list.slice(0, 8).map(p => tile(p.id, num1(p), { cls: 'sm', label: formName(p.form), tip: `${formName(p.form)}: on ${pct(p.u, 1)} of teams · won ${p.a.games ? pct(p.a.wr) : '—'} of ${num(p.a.games)} matches` })).join('') || '<span class="dim small">None right now.</span>'}</div></div>`).join('')}</div>`;
}
function ovStrats(scope) {
  const A = mxArchAgg(scope);
  return MX_FAMILIES.map(F => {
    const fa = A.fam[F.id]; if (!fa) return '';
    const subs = F.keys.map(k => A.facet[k]).filter(Boolean).sort((a, b) => b.n - a.n);
    return `<div class="ovFam"><div class="ovFamHead" data-tip="${esc(F.tip)}"><span class="famGlyph">${F.glyph}</span><b>${F.label}</b>${bar(fa.share, 1)}<span class="famPct">${pct(fa.share, 0)}</span></div>
      ${subs.map(a => `<div class="ovSub" data-action="strategy" data-key="${esc(a.key)}"><span class="sl">${esc(mxStrategyLabel(a.key))}</span><span class="six sm">${famSetters(a, 4).map(([id]) => spriteImg(id)).join('')}</span>${chip(pct(a.share, 0), { tip: num(a.n) + ' teams' })}${wrBadge(a.w, a.games)}</div>`).join('')}</div>`;
  }).join('');
}
function ovEvents() {
  const v = ptab('ov.ev', [['vgc', 'Official'], ['all', 'All']]);
  const has = new Map(); for (const t of MX.teams) has.set(t.ev, (has.get(t.ev) || 0) + 1);
  const list = Object.values(MX.events).filter(e => has.get(e.id) && (v === 'all' ? (e.src === 'vgc' || (e.players || 0) >= 32) : e.src === 'vgc')).sort((a, b) => b.t - a.t).slice(0, 16);
  return list.map(e => { const w = mxEventTeams(e.id).find(t => t.pl === 1);
    return `<div class="ovEv" data-action="trEv" data-id="${esc(e.id)}"><div class="ovEvL">${srcTag(e)}<b>${esc(shortEvent(e.name))}</b><span class="dim small">${esc(shortDate(e.date))} · ${num(e.players || has.get(e.id))} players</span></div>${w ? `<div class="ovEvW"><span class="tiny gold">WON BY ${esc(w.pn || '')}</span>${sixHTML(w, 'sm')}</div>` : ''}</div>`; }).join('') || (v === 'vgc' && has.size
    ? `<div class="empty">No official events in ${esc(MX.view || MX.reg || 'this regulation')} yet; ${num(has.size)} community events so far. <button class="linkBtn" data-action="ptab" data-k="ov.ev" data-v="all">Show all</button></div>`
    : '<div class="empty">No events yet.</div>');
}
function ovMoving() {
  const v = ptab('ov.mv', [['up', '▲ Rising'], ['down', '▼ Falling']]);
  const moves = Object.entries(mxTrend(7)).filter(([, t]) => t.nNow >= 40 && t.nBefore >= 40).sort((a, b) => b[1].delta - a[1].delta);
  const list = v === 'up' ? moves.filter(([, t]) => t.delta > .003).slice(0, 18) : moves.filter(([, t]) => t.delta < -.003).reverse().slice(0, 18);
  return list.length ? `<div class="tileGrid big ovTiles">${list.map(([id, t]) => tile(id, deltaHTML(t.delta), { cls: 'big', sub: `<span class="dim">${pct(t.before, 0)} → ${pct(t.now, 0)}</span>` })).join('')}</div>` : '<div class="empty">Needs two weeks of events.</div>';
}
function ovTypes(scope) {
  const f = S.meta, G = mxGroupInfo(scope.open, 'meta|' + scope.key), picks = [f.ty, f.ty2].filter(t => TYPES.includes(t));
  return ptab('ov.ty', [['map'], ['focus']]) === 'map' ? typeMap('meta', mxMapStats(G), { who: 'the meta' }) : typeFocus(G, picks, { who: 'the meta' }) + metaPairs(G);
}
MX_RENDER.meta = () => {
  const f = S.meta, scope = mxScope();
  if (!MX_LENS[f.y]) f.y = 'wr';
  const goodView = ptab('ov.good', [['boxes'], ['map']]), tyView = ptab('ov.ty', [['map'], ['focus']]);
  const head = pageHead('Overview', 'The format right now: what wins, what\'s moving and how teams are built', ovKpis(scope), true);
  const all = (act, tip) => `<button class="btn tiny" ${act} data-tip="${esc(tip)}">All ›</button>`;
  const panels = [
    dp('Most used', ovUsed(), { area: 'a', right: seg('meta.src', f.src, [['tour', 'Tournaments', 'Share of tournament teams'], ['ranked', 'Ranked', 'In-game ranked ladder position'], ['showdown', 'Showdown', 'Showdown ladder, 1760+']], 'sm') + all('data-action="page" data-v="pokemon"', 'Every Pokémon, with filters') }),
    dp('What\'s good', goodView === 'map' ? metaMapSVG(scope, f.y) : ovBoxes(scope, f.y), { area: 'b', body: goodView === 'map' ? 'mapBody' : '', right: lensSegHTML(f.y), tabs: ptabsHTML('ov.good', [['boxes', 'Boxes', 'Four boxes: used a lot or not, winning or not'], ['map', 'Map', 'Every Pokémon at its share of teams (across) against the measure (up)']]) }),
    dp('Strategies', ovStrats(scope), { area: 'c', sub: 'with who sets them up', right: `<button class="btn tiny gold" data-action="sub" data-page="teams" data-v="plan" data-tip="Build a team for a strategy from stats and roles">Plan a team ›</button>` + all('data-action="page" data-v="teams"', 'The strategies page') }),
    dp('Latest events', ovEvents(), { area: 'd', tabs: ptabsHTML('ov.ev', [['vgc', 'Official'], ['all', 'All', 'Official, and online events of 32 players or more']]), right: all('data-action="sub" data-page="tournaments" data-v="events"', 'Every event') }),
    dp('Rising & falling', ovMoving(), { area: 'e', sub: '7 days against the 7 before', tabs: ptabsHTML('ov.mv', [['up', '▲ Rising'], ['down', '▼ Falling']]) }),
    dp('Types against this meta', ovTypes(scope), { area: 'f', body: tyView === 'map' ? 'mapBody' : '', tabs: ([f.ty, f.ty2].some(t => TYPES.includes(t)) ? '<button class="btn tiny" data-action="mapClear" data-p="meta">Clear</button>' : '') + ptabsHTML('ov.ty', [['map', 'Map', 'Click a type, then a second to pair them'], ['focus', 'Read', 'What the picked types do here, or the best types if none is picked']]) }),
  ];
  return dashPage(head, panels.join(''), 'ov');
};
MX_ACT.mapClear = el => { const f = S[el.dataset.p]; f.ty = ''; f.ty2 = ''; render(); };
MX_ACT.mapPair = el => { const f = S[el.dataset.p]; f.ty = el.dataset.a; f.ty2 = el.dataset.b; if (el.dataset.p === 'meta') S.ui['ov.ty'] = 'focus'; render(); };
