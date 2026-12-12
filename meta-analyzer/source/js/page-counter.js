/* ===== Counter: a workbench, like Champions Deck's Stats Lab =====
   Pick a target (the meta, a strategy, teams with a Pokémon, one team, a list, your opponents),
   then each tab answers one question about beating it. */
function mxTarget() {
  const ct = S.ct, scope = mxScope();
  const usual = id => {
    /* A listed Pokémon as it is usually run in tournaments. */
    const s = mxSp(id), base = s && s.mg ? toId(s.bs) : id, a = mxAgg(scope).sp[base];
    return { s: base, m: s && s.mg ? id : null, a: s && s.mg ? s.ab[0] : (a && a.open ? topEntries(a.abilities, 1)[0][0] : (s || { ab: [''] }).ab[0]), i: s && s.mg ? s.stone : (a && a.open ? (topEntries(a.items, 1)[0] || [''])[0] : ''), n: a && a.open ? (topEntries(a.natures, 1)[0] || [''])[0] : '', mv: a && a.open ? topEntries(a.moves, 4).map(x => x[0]) : [] };
  };
  if (ct.target === 'strategy' && ct.key) return { teams: scope.open.filter(t => mxTeamHasStrategy(t, ct.key)), label: mxStrategyLabel(ct.key), key: 'st|' + ct.key + '|' + scope.key };
  if (ct.target === 'mon' && ct.key) return { teams: scope.open.filter(t => t.ids.includes(ct.key) || t.mons.some(m => m.m === ct.key)), label: 'Teams with ' + formName(ct.key), key: 'mon|' + ct.key + '|' + scope.key };
  if (ct.target === 'team' && MX.byId[ct.team]) { const t = MX.byId[ct.team]; return { teams: [t], synthetic: t.mons, label: (t.pn || 'Team') + "'s team", key: 'team|' + t.id, one: t }; }
  if (ct.target === 'list') return { teams: [], synthetic: ct.mons.map(usual), label: 'Your list', key: 'list|' + ct.mons.join(','), list: 1 };
  if (ct.target === 'mine') { const g = mxMineGames('doubles'); return { teams: g, label: 'Your opponents', key: 'mine|' + g.length }; }
  return { teams: scope.open, label: 'The meta', key: 'meta|' + scope.key };
}

/* 1.3.0 put every question about beating the target on one screen; 2.1.0 split them into sections.
   2.2.0, the owner: "Counter as a whole is a bit of a big offender, the info could be more useful if it were
   shown together instead of having to switch between whole tabs". Back on one screen, now as the team
   builder's panels: the target bar on top, then the type map, the read of the picked types, coverage,
   answers, speed and their attacks, each scrolling inside, each with its own tabs. */
MX_RENDER.counter = () => {
  const ct = S.ct, scope = mxScope(), A = mxArchAgg(scope);
  const T = mxTarget();
  let picker = '';
  if (ct.target === 'strategy') picker = `<select data-action="setSel" data-path="ct.key"><option value="">Pick a strategy…</option>${MX_FAMILIES.map(F => `<optgroup label="${F.label}">${F.keys.filter(k => A.facet[k]).map(k => `<option value="${esc(k)}" ${ct.key === k ? 'selected' : ''}>${esc(mxStrategyLabel(k))} · ${pct(A.facet[k].share, 0)}</option>`).join('')}</optgroup>`).join('')}<optgroup label="Combinations">${A.list.filter(a => a.key !== 'Unknown (no sheet)' && a.key.includes(' · ')).slice(0, 30).map(a => `<option value="${esc(a.key)}" ${ct.key === a.key ? 'selected' : ''}>${esc(a.key)}</option>`).join('')}</optgroup></select>`;
  else if (ct.target === 'mon') { const megas = [...new Set(scope.teams.flatMap(t => t.mons.filter(m => m.m).map(m => m.m)))]; picker = `<select data-action="setSel" data-path="ct.key"><option value="">Pick a Pokémon…</option>${mxAgg(scope).list.map(a => `<option value="${esc(a.id)}" ${ct.key === a.id ? 'selected' : ''}>${esc(mxName(a.id))}</option>`).join('')}<optgroup label="A specific Mega">${megas.map(id => `<option value="${esc(id)}" ${ct.key === id ? 'selected' : ''}>${esc(mxMegaLabel(id))}</option>`).join('')}</optgroup></select>`; }
  else if (ct.target === 'list') picker = `<select data-action="ctAddSel"><option value="">+ add…</option>${Object.keys(MX.dex.species).filter(id => !mxSp(id).tf).sort((a, b) => formName(a).localeCompare(formName(b))).map(id => `<option value="${esc(id)}">${esc(formName(id))}</option>`).join('')}</select>${ct.mons.map(id => `<span class="badge click" data-action="ctDel" data-id="${esc(id)}">${spriteImg(id)}✕</span>`).join('')}`;
  else if (ct.target === 'team') picker = T.one ? sixHTML(T.one) : '<span class="dim small">Open a team under Tournaments and press "Counter it".</span>';
  const n = T.synthetic ? T.synthetic.length : T.teams.length;
  const members = T.synthetic ? T.synthetic.map(m => m.m || m.s) : topEntries(T.teams.reduce((o, t) => { for (const m of t.mons) mxTally(o, m.m || m.s); return o; }, {}), 10).map(x => x[0]);
  const bar1 = `<div class="ctBar">${seg('ct.target', ct.target, [['meta', 'Meta'], ['strategy', 'Strategy'], ['mon', 'Teams with…'], ['team', 'A team'], ['list', 'My list'], ['mine', 'My opponents', 'From your imported games']], 'sm')}${picker}
    <span class="spacer"></span><span class="ctSum"><b>${esc(T.label)}</b>${T.synthetic ? '' : ` · ${num(n)} teams`}</span>${T.synthetic ? '' : `<span class="six sm">${members.slice(0, 8).map(id => spriteImg(id)).join('')}</span>`}</div>`;
  const head = pageHead('Counter', 'Pick what to beat, then read it all at once: the types that work, what answers it, how fast it is, and what it attacks with.', '');
  if (!n) return dashPage(head, bar1 + dp('Type chart', typeChartFull(), { area: 'a', sub: ct.target === 'mine' ? 'your games show here once the team builder has them' : 'pick what to counter above' }), 'ct empty');
  const G = mxGroupInfo(T.teams, T.key, T.synthetic);
  const picks = [ct.ty, ct.ty2].filter(x => TYPES.includes(x));
  const mapView = ptab('ct.map', [['map'], ['chart']]);
  const all = mxScoresVs(G, T.key);
  const ansTile = x => tile(x.id, `${pct(x.stabSE, 0)}`, { tip: `Its own types hit ${pct(x.stabSE, 0)} of them super-effectively (${pct(x.covSE, 0)} with moves it can learn) · their attacks average ×${x.takeAvg.toFixed(2)} on it · used on ${pct(x.usage, 1)} of teams`, corner: `<span class="dim">×${x.takeAvg.toFixed(2)}</span>` });
  const aView = ptab('ct.ans', [['best'], ['rare']]);
  const cView = ptab('ct.cov', [['combos'], ['each']]);
  const atView = ptab('ct.att', [['attacks'], ['tools']]);
  const panels = [
    dp(mapView === 'chart' ? 'Type chart' : 'Types against them', mapView === 'chart' ? typeChartFull(picks) : typeMap('ct', mxMapStats(G), { who: 'them' }), { area: 'a', body: mapView === 'chart' ? '' : 'mapBody', tabs: (picks.length ? '<button class="btn tiny" data-action="mapClear" data-p="ct">Clear</button>' : '') + ptabsHTML('ct.map', [['map', 'Map', 'Click a type, then a second to pair them'], ['chart', 'Chart']]) }),
    dp(picks.length ? esc(picks.join(' / ')) : 'At a glance', typeFocus(G, picks, { who: 'them' }), { area: 'b', sub: picks.length ? 'what the picked types do here' : 'pick types on the map to read them' }),
    dp('Coverage', cView === 'each' ? ctProfile(G) : ctCoverage(G), { area: 'c', tabs: ptabsHTML('ct.cov', [['combos', 'Best types'], ['each', 'Each type']]), right: cView === 'each' ? '<span class="legend"><i class="s4"></i>4× <i class="s2"></i>2× <i class="sh"></i>resist <i class="s0"></i>immune</span>' : '' }),
    dp('Answers', `<div class="tileGrid">${(aView === 'rare' ? all.filter(x => x.usage < .03 && x.bst >= 420) : all).slice(0, 40).map(ansTile).join('')}</div>`, { area: 'd', sub: 'badge: share its types hit super-effectively · corner: their attacks on it', tabs: ptabsHTML('ct.ans', [['best', 'Best'], ['rare', 'Rarely used', 'On under 3% of tournament teams, base stat total 420+']]) }),
    dp('Their speeds', ctSpeed(T, G), { area: 'e', right: `<button class="ftog ${ct.tw ? 'on' : ''}" data-action="toggle" data-path="ct.tw">Tailwind</button><button class="ftog ${ct.scarf ? 'on' : ''}" data-action="toggle" data-path="ct.scarf">Scarf</button><button class="ftog ${ct.tr ? 'on' : ''}" data-action="toggle" data-path="ct.tr">Trick Room</button>` }),
    dp(atView === 'tools' ? 'What they bring' : 'What they attack with', atView === 'tools' ? ctInteractions(T) : ctAttacks(G), { area: 'f', tabs: ptabsHTML('ct.att', [['attacks', 'Attacks'], ['tools', 'Tools']]) }),
  ];
  return dashPage(head, bar1 + panels.join(''), 'ct');
};

function comboRows(list, max) { return list.map(c => `<div class="comboRow" data-tip="Super-effective on ${pct(c.se, 0)} of its members${c.x4 ? ', 4× on ' + pct(c.x4, 0) : ''}; nothing better than ½× on ${pct(c.walled, 0)}">${c.types.map(t => typeBadge(t, true)).join('')}${bar(c.se, max)}<b>${pct(c.se, 0)}</b></div>`).join(''); }
function ctCoverage(G) {
  return [1, 2, 3].map(k => `<div class="minilabel" ${k > 1 ? 'style="margin-top:10px"' : ''}>${k === 1 ? 'One type' : k + ' types together'}</div>${comboRows(mxBestAttackCombos(G.B, k, true, k === 1 ? 6 : 8), 1)}`).join('');
}
function ctProfile(G) {
  const rows = TYPES.map(T => ({ T, ...G.prof[T] })).sort((a, b) => (b.x4 * 2 + b.x2) - (a.x4 * 2 + a.x2));
  return `<div class="profGrid">${rows.map(r => `<div class="profRow" data-tip="${r.T}: 4× on ${pct(r.x4, 0)}, 2× on ${pct(r.x2, 0)}, resisted by ${pct(r.xh + r.xq, 0)}, no effect on ${pct(r.x0, 0)}">${typeBadge(r.T, true)}<span class="stack"><i class="s4" style="width:${100 * r.x4}%"></i><i class="s2" style="width:${100 * r.x2}%"></i><i class="s1" style="width:${100 * r.x1}%"></i><i class="sh" style="width:${100 * (r.xh + r.xq)}%"></i><i class="s0" style="width:${100 * r.x0}%"></i></span><b>${pct(r.x2 + r.x4, 0)}</b></div>`).join('')}</div>`;
}
function ctAttacks(G) {
  const atk = Object.entries(G.atk).sort((a, b) => b[1] - a[1]);
  const safe = mxDefTypings(G.atk).filter(x => x.ids.some(id => !mxSp(id).tf)).slice(0, 10);
  const worst = mxDefTypings(G.atk).filter(x => x.ids.some(id => !mxSp(id).tf)).slice(-5).reverse();
  const tr = x => `<div class="comboRow" data-tip="Its attacks average ×${x.avg.toFixed(2)}; ${pct(x.se, 0)} of them are super effective">${x.types.map(t => typeBadge(t, true)).join('')}<span class="six sm">${x.ids.filter(id => !mxSp(id).tf).slice(0, 4).map(id => spriteImg(id)).join('')}</span><b>×${x.avg.toFixed(2)}</b></div>`;
  return `<div><div><div class="minilabel">What they attack with</div>${atk.map(([t, w]) => `<div class="comboRow">${typeBadge(t, true)}${bar(w, atk[0][1])}<b>${pct(w, 0)}</b></div>`).join('')}</div>
    <div style="margin-top:10px"><div class="minilabel good">Typings that take it best</div>${safe.map(tr).join('')}<div class="minilabel bad" style="margin-top:12px">Typings it punishes</div>${worst.map(tr).join('')}</div></div>`;
}
function ctSpeed(T, G) {
  const ct = S.ct;
  const count = {};
  const src = T.synthetic ? T.synthetic : T.teams.flatMap(t => t.mons);
  for (const m of src) { const k = (m.m || m.s) + '|' + toId(m.n); count[k] = (count[k] || 0) + 1; }
  const rows = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => { const [id, nat] = k.split('|'); return { id, nat, n, r: mxSpeedRange(id, nat) }; }).filter(x => x.r);
  const mod = v => Math.floor(v * (ct.tw ? 2 : 1) * (ct.scarf ? 1.5 : 1));
  rows.sort((a, b) => ct.tr ? a.r.hi - b.r.hi : b.r.hi - a.r.hi);
  const max = Math.max(...rows.map(r => mod(r.r.hi)), 1);
  return `<div class="speedList">${rows.map(x => `<div class="lr">${spriteImg(x.id)}<span class="ln">${esc(formName(x.id))} <span class="${x.r.f > 1 ? 'good' : x.r.f < 1 ? 'bad' : 'dim'} small">${esc(x.nat ? x.nat[0].toUpperCase() + x.nat.slice(1) : '')}</span></span>${bar(mod(x.r.hi), max)}<b>${mod(x.r.lo)}–${mod(x.r.hi)}</b></div>`).join('')}</div>`;
}
function ctInteractions(T) {
  const teams = T.synthetic ? [{ mons: T.synthetic }] : T.teams;
  const R = mxInteractionRates(teams, 'irate|' + T.key);
  const rows = Object.values(R.rates).filter(x => x.share > 0).sort((a, b) => b.share - a.share);
  const box = side => rows.filter(x => side.includes(x.r.side)).map(x => `<div class="comboRow" data-tip="${esc(x.r.text && typeof x.r.text === 'string' ? x.r.text : x.r.meta)}"><span class="itx ${x.r.side}">${esc(x.r.label)}</span>${bar(x.share)}<b>${pct(x.share, 0)}</b></div>`).join('') || '<span class="dim small">—</span>';
  return `<div class="minilabel">Tools <span class="dim">· share of ${T.synthetic ? 'the list' : 'teams'} with one</span></div>${box(['off', 'team'])}<div class="minilabel" style="margin-top:10px">Protected from</div>${box(['def', 'punish'])}`;
}


