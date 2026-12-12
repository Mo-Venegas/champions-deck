/* ===== Pokémon: pick one on the left, everything about it on the right ===== */
function mxPickList() {
  const agg = mxAgg(), q = toId(S.pk.q), types = fTypes('pk');
  let ids = mxBaseSpecies();
  if (q) ids = ids.filter(id => toId(mxName(id)).includes(q));
  /* Champions Deck's And/Or (5.1.2): And = every picked type (a dual type), Or = any of them.
     A species counts in any of its forms, so Charizard matches Dragon through Mega X. */
  if (types.length) ids = ids.filter(id => [id, ...mxMegasOf(id)].some(f => S.pk.tmode === 'or' ? types.some(t => mxTypesOf(f).includes(t)) : types.every(t => mxTypesOf(f).includes(t))));
  /* 3.5.0: New this regulation, the same list Champions Deck's filter uses (the data pack's format history) */
  if (S.pk.added === 'reg') { const N = mxNewIds(); if (N) ids = ids.filter(id => N.ids.has(id) || mxMegasOf(id).some(f => N.ids.has(f))); }
  const rank = id => { const c = mxCbd(id); return c ? c.rank : 9999; };
  if (S.pk.sort === 'ranked') ids.sort((a, b) => rank(a) - rank(b));
  else if (S.pk.sort === 'name') ids.sort((a, b) => mxName(a).localeCompare(mxName(b)));
  else ids.sort((a, b) => ((agg.sp[b] || {}).n || 0) - ((agg.sp[a] || {}).n || 0) || rank(a) - rank(b));
  return ids;
}
/* A list of [name, share] as compact rows. total = null means the values are already percents. */
function lrows(entries, total, nameFn = x => x, n = 8) {
  if (!entries || !entries.length) return '<div class="dim small">—</div>';
  return entries.slice(0, n).map(([k, v]) => { const p = total ? v / total : (v || 0) / 100; return `<div class="lr"><span class="ln">${nameFn(k)}</span>${bar(p)}<b>${total || v != null ? pct(p, 0) : ''}</b></div>`; }).join('');
}

/* 2.1.0 split Browse, Compare and one Pokémon into screens. 2.2.0 (The owner: sections "like in the Team
   Builder ... internally scrollable"): one Pokémon is a hero strip and six panels on one screen, each
   panel with its own tabs, so its sets, stats, matchups, teammates and gaps are all in view together. */
const pkJumpHTML = () => `<input type="search" class="jump" list="mxMonList" placeholder="Jump to a Pokémon…" data-action="pkJump"><datalist id="mxMonList">${mxBaseSpecies().map(id => `<option value="${esc(mxName(id))}">`).join('')}</datalist>`;
MX_RENDER.pokemon = () => {
  const agg = mxAgg(), v = ['browse', 'compare', 'detail'].includes(S.pk.view) ? S.pk.view : 'browse';
  S.pk.view = v;
  if (!S.pk.sel || !mxSp(S.pk.sel)) S.pk.sel = (agg.list[0] || {}).id || mxBaseSpecies()[0];
  if (v === 'detail') return pkDetail(S.pk.sel);
  const ids = mxPickList(), cmp = S.pk.cmp || [], types = fTypes('pk');
  const sorts = [['usage', 'Most used'], ['ranked', 'Ranked'], ['name', 'A–Z']];
  const NEW = mxNewIds();
  const box = fbox('pk', { search: 'Search Pokémon', summary: [S.pk.sort !== 'usage' ? (sorts.find(x => x[0] === S.pk.sort) || [, ''])[1] : '', S.pk.added === 'reg' && NEW ? 'New in ' + NEW.reg : ''], groups: [...(NEW ? [['New', seg('pk.added', S.pk.added || '', [['', 'All'], ['reg', 'New in ' + NEW.reg]], 'sm')]] : []), ['Sort', seg('pk.sort', S.pk.sort, sorts, 'sm')]], side: `${types.length ? `<span class="chips">${types.map(t => typeBadge(t, true)).join(S.pk.tmode === 'or' ? '<span class="dim tiny">or</span>' : '')}</span><button class="btn tiny" data-action="pkTypeClear">✕</button>` : ''}<span class="dim small">${ids.length}</span>` });
  const badge = id => { const a = agg.sp[id], c = mxCbd(id); return S.pk.sort === 'ranked' ? (c ? '#' + c.rank : '') : a ? pct(a.usage, 0) : ''; };
  const head = pageHead('Pokémon', v === 'compare' ? 'Pick two to four and read them side by side.' : 'Every legal Pokémon, most used first. Click one for everything about it.', subPills('pokemon', v) + pkJumpHTML());
  if (v === 'compare') {
    const pick = `${box}<div class="dim small">Pick 2 to 4. ${cmp.length ? `<button class="btn tiny" data-action="pkCmpClear">Clear</button>` : ''}</div><div class="tileGrid pick scrollIn">${ids.map(id => tile(id, badge(id), { on: cmp.includes(id), action: 'pkCmp', corner: cmp.includes(id) ? '<span class="gold">✓</span>' : '' })).join('')}</div>`;
    return dashPage(head, dp('Pick', pick, { body: 'flexCol' }) + `<section class="dp">${compareView(cmp)}</section>`, 'cmp');
  }
  const grid = `<div class="tileGrid big scrollIn">${ids.map(id => tile(id, badge(id), { cls: 'big', action: 'pkSel', sub: (agg.sp[id] && agg.sp[id].games >= 30) ? wrBadge(agg.sp[id].w, agg.sp[id].games) : '' })).join('')}</div>`;
  return dashPage(head, dp('Browse', box + grid, { body: 'flexCol' }), 'one');
};
MX_ACT.pkSel = el => { S.pk.sel = el.dataset.id; S.pk.form = ''; S.pk.view = 'detail'; render(); };
MX_CHANGE.pkJump = el => { const id = mxBaseSpecies().find(x => mxName(x).toLowerCase() === String(el.value).trim().toLowerCase()); if (id) { S.pk.sel = id; S.pk.form = ''; S.pk.view = 'detail'; render(); } };
MX_ACT.pkType = el => { const t = el.dataset.v, a = S.pk.types || []; S.pk.types = a.includes(t) ? a.filter(x => x !== t) : [...a, t]; render(); };
MX_ACT.pkTypeClear = () => { S.pk.types = []; render(); };
MX_ACT.pkCmpMode = () => { S.pk.cmpMode = !S.pk.cmpMode; if (S.pk.cmpMode && !(S.pk.cmp || []).length && S.pk.sel) S.pk.cmp = [S.pk.sel]; render(); };
MX_ACT.pkCmpClear = () => { S.pk.cmp = []; render(); };
/* Up to four; a fifth replaces the oldest, so the row never grows past the screen. */
MX_ACT.pkCmp = el => { const id = el.dataset.id, a = S.pk.cmp || []; S.pk.cmp = a.includes(id) ? a.filter(x => x !== id) : [...a, id].slice(-4); render(); };

/* The form a Pokémon is shown in: chosen, or its Mega when most of its teams hold the stone. */
function mxPkForm(id, a) {
  const megas = mxMegasOf(id), topMega = a ? topEntries(a.megas, 1, a.n)[0] : null;
  return [id, ...megas].includes(S.pk.form) && S.pk.sel === id ? S.pk.form : (topMega && topMega[2] >= .5 ? topMega[0] : id);
}
/* Types grouped by what they do to a battling form, ability included. */
function mxDefGroups(form, ab) {
  const s = mxSp(form), g = { 4: [], 2: [], .5: [], .25: [], 0: [] };
  for (const T of TYPES) { const m = mxDefMult(T, s.t, ab, '', true); if (m === 0) g[0].push(T); else if (m >= 4) g[4].push(T); else if (m >= 2) g[2].push(T); else if (m <= .25) g[.25].push(T); else if (m < 1) g[.5].push(T); }
  return g;
}
function mxUsualAbility(form, a) { const s = mxSp(form); if (s.mg) return [toId(s.ab[0])]; const t = a && a.open ? (topEntries(a.abilities, 1)[0] || [])[0] : null; return t ? [toId(t)] : []; }

/* Side by side, like Champions Deck's Compare popup: the same rows for each, best stat in gold. */
function compareView(ids) {
  ids = ids.filter(id => mxSp(id));
  if (ids.length < 2) return `<div class="detHead"><h2>Compare</h2></div><div class="empty">Pick ${ids.length ? 'one or more' : 'two to four'} Pokémon on the left.</div>`;
  const agg = mxAgg();
  const cols = ids.map(id => { const a = agg.sp[id], form = mxPkForm(id, a); return { id, a, form, s: mxSp(form), g: mxDefGroups(form, mxUsualAbility(form, a)) }; });
  const best = k => Math.max(...cols.map(c => c.s.s[k]));
  const L = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
  const col = c => {
    const a = c.a, cbd = mxCbd(c.id);
    const nat = a && a.open ? (topEntries(a.natures, 1)[0] || [''])[0] : '';
    const spd = mxSpeedRange(c.form, nat);
    return `<div class="cmpCol"><div class="cmpTop" data-action="cmpOpen" data-id="${esc(c.id)}"><img src="${esc(sdSprite(c.s))}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(formName(c.form))}</b><div>${typesHTML(c.form)}</div></div>
      <div class="chips cmpChips">${chip(a ? pct(a.usage, 0) : '0%', { tip: 'Share of tournament teams' })}${a ? wrBadge(a.w, a.games) : ''}${cbd ? chip('#' + cbd.rank, { tip: 'In-game ranked doubles' }) : ''}</div>
      ${c.s.s.map((v, i) => `<div class="statRow"><span>${L[i]}</span><b class="${v === best(i) ? 'gold' : ''}">${v}</b>${bar(v, 180, v === best(i) ? 'gold' : '')}<span></span></div>`).join('')}
      <div class="minilabel" style="margin-top:8px">Speed</div><div class="small">${spd ? `${spd.lo}–${spd.hi} <span class="dim">${esc(nat)}</span>` : '—'}</div>
      <div class="minilabel" style="margin-top:8px">Weak to</div><div class="chips">${[...c.g[4], ...c.g[2]].map(t => typeBadge(t, true)).join('') || '<span class="dim small">nothing</span>'}</div>
      <div class="minilabel" style="margin-top:6px">Resists</div><div class="chips">${[...c.g[.25], ...c.g[.5], ...c.g[0]].map(t => typeBadge(t, true)).join('') || '<span class="dim small">nothing</span>'}</div>
      <div class="minilabel" style="margin-top:8px">Moves</div><div class="mvs1">${a && a.open ? topEntries(a.moves, 5).map(([m]) => moveChip(m)).join('') : '<span class="dim small">—</span>'}</div>
      <div class="minilabel" style="margin-top:8px">Item</div><div class="small">${a && a.open ? esc((topEntries(a.items, 1)[0] || [''])[0]) : '—'}</div></div>`;
  };
  const together = togetherHTML(cols.map(c => ({ types: c.s.t, ab: mxUsualAbility(c.form, c.a), it: '' })));
  return `<div class="detHead"><h2>Compare</h2><span class="row"><button class="btn small" data-action="cmpCounter">Counter them as a team ›</button></span></div><div class="tabBody"><div class="cmpGrid" style="grid-template-columns:repeat(${cols.length},minmax(0,1fr))">${cols.map(col).join('')}</div>
    <div class="minilabel" style="margin-top:14px">Together <span class="dim">· weak ✕ and resist ✓ per attacking type; outlined where two or more share a weakness</span></div>${together}</div>`;
}
MX_ACT.cmpOpen = el => { S.pk.cmpMode = false; S.pk.view = 'detail'; S.pk.sel = el.dataset.id; S.pk.form = ''; render(); };
MX_ACT.cmpCounter = () => { S.page = 'counter'; S.ct.target = 'list'; S.ct.mons = (S.pk.cmp || []).map(id => mxPkForm(id, mxAgg().sp[id])); render(); };

/* One Pokémon: the hero strip (name, types, forms, the headline numbers), then six panels. */
function pkDetail(id) {
  const s = mxSp(id), scope = mxScope(), agg = mxAgg(scope), a = agg.sp[id];
  const megas = mxMegasOf(id), form = mxPkForm(id, a), fs = mxSp(form);
  const cbd = mxCbd(id), sd = mxSmogonTotal(id);
  const forms = [id, ...megas].map(f => `<button class="formBtn ${f === form ? 'on' : ''}" data-action="set" data-path="pk.form" data-v="${f}" data-tip="${esc(formName(f))}${mxSp(f).mg && a ? ' · held on ' + pct((a.megas[f] || 0) / (a.n || 1), 0) + ' of its teams' : ''}">${spriteImg(f)}<span>${mxSp(f).mg ? esc(mxSp(f).fo.replace(/-/g, ' ')) : 'Base'}</span></button>`).join('');
  const chips = [
    statChip(a ? pct(a.usage, 0) : '0%', 'of teams', a ? `${num(a.n)} of ${num(agg.N)} tournament teams in scope` : 'Not brought in scope'),
    statChip(a && a.games ? `<span class="wr ${wrClass(a.wr)}">${pct(a.wr, 0)}</span>` : '—', 'win rate', a && a.games ? `${num(a.games)} matches · 95% range ${pct(a.ci[0], 0)}–${pct(a.ci[1], 0)}` : ''),
    statChip(a && a.cutRate != null ? pct(a.cutRate, 0) : '—', 'top cut', a ? `${a.top8} top-8 finishes` : ''),
    statChip(cbd ? '#' + cbd.rank : '—', 'ranked', cbd ? 'In-game ranked doubles' : ''),
    statChip(sd ? sd.toFixed(0) + '%' : '—', 'Showdown', 'Share of Showdown teams at 1760+'),
  ].join('');
  const head = `<div class="ph pkHero"><img class="heroSpr" src="${esc(sdSprite(fs))}" alt="" onerror="this.style.visibility='hidden'">
    <div class="phL"><div class="crumbs">${crumbsHTML([['Pokémon', 'data-action="sub" data-page="pokemon" data-v="browse"'], [esc(s.n)]])}</div>
      <div class="row"><h1>${esc(formName(form))}</h1>${pinBtn('mon', id)}${typesHTML(form, false)}${cbd && cbd.trend ? sparkline(cbd.trend.map(t => t[1])) : ''}${megas.length ? `<div class="forms">${forms}</div>` : ''}</div></div>
    <div class="phR"><div class="statChips">${chips}</div><div class="heroActs">${pkJumpHTML()}<button class="btn small" data-action="counter" data-target="mon" data-key="${esc(id)}">Counter its teams ›</button></div></div></div>`;
  const P = pkProfileParts(id, form, a), M = pkMatchupsParts(id, form), T = pkTeammatesParts(id, a), G = pkGapsParts(id, form);
  const tab = (k, opts) => [ptab(k, opts), ptabsHTML(k, opts)];
  const [pv, pt] = tab('pk.p', [['why', P.whyTitle],['teams', 'Best teams'], ['notes', 'Notes' + (S.notes[id] ? ' •' : '')]]);
  const [sv, st] = tab('pk.s', [['tour', 'Tournaments'], ['ranked', 'Ranked'], ['showdown', 'Showdown']]);
  const [kv, kt] = tab('pk.k', [['stats', 'Stats & hits'], ['speed', 'Speed tier']]);
  const [mv, mt] = tab('pk.m', [['mine', 'It threatens'], ['theirs', 'Threatens it']]);
  const [tv, tt] = tab('pk.t', [['works', 'Works with', 'Partners its teams win more with than the two win apart'], ['clash', 'Clashes with', 'Partners its teams win less with than the two win apart'], ['common', 'Most common']]);
  const [gv, gt] = tab('pk.g', [['weak', 'Defence', 'What it is weak to, and the teammate typings that take those hits'], ['moves', 'Offence', 'What its usual attacks miss, and moves it can learn that would hit it']]);
  const panels = [
    dp('Profile', pv === 'teams' ? pkTeams(id, scope) : pv === 'notes' ? pkNotes(id) : P.why, { area: 'a', tabs: pt }),
    dp('Sets', pkSetsBody(sv, id, form, a), { area: 'b', tabs: st, sub: sv === 'tour' && a ? num(a.open) + ' sheets' : sv === 'ranked' ? 'in-game doubles' : 'ladder 1760+' }),
    dp('Stats', kv === 'speed' ? P.speed : P.stats, { area: 'c', tabs: kt }),
    dp('Matchups', M ? M.head + (mv === 'theirs' ? M.theirs : M.mine) : '<div class="empty">No data.</div>', { area: 'd', tabs: mt }),
    dp('Teammates', T ? T[tv] : '<div class="empty">Not brought in scope.</div>', { area: 'e', tabs: tt, sub: tv !== 'common' ? 'points above or below expected · faint: could be chance' : '' }),
    dp('Gaps & fixes', G ? (gv === 'moves' ? G.moves : G.weak + G.typings) : '<div class="empty">No data.</div>', { area: 'f', tabs: gt }),
  ];
  return dashPage(head, panels.join(''), 'pk');
}
/* Sets as ruled sections, one per column of the source (moves, items, ability and nature, spreads). */
function pkSetsBody(src, id, form, a) {
  const cols = setCols(src, id, form, a);
  if (!cols) return '<div class="empty">No data from this source.</div>';
  return `<div class="setSecs">${cols.map(([title, rows, total]) => `<div class="sec"><div class="secHead">${title}</div><div class="lines">${lrows(rows, total, x => x, title === 'Moves' ? 10 : 6)}</div></div>`).join('')}</div>`;
}
function setCols(src, id, form, a) {
  let cols;
  if (src === 'ranked') {
    const c = mxCbd(id);
    cols = c ? [
      ['Moves', c.moves.map(([n, p]) => [moveChip(n), p]), null],
      ['Items', c.items.map(([n, p]) => [esc(n), p]), null],
      ['Ability · Nature', [...c.abilities.map(([n, p]) => [esc(n), p]), ...c.natures.slice(0, 4).map(([n, p]) => [esc(n), p])], null],
      ['Stat Points', c.spreads.slice(0, 5).map(([sp, p]) => [`<span class="code" data-tip="HP / Atk / Def / SpA / SpD / Spe">${sp.join('/')}</span>`, p]), null],
    ] : null;
  } else if (src === 'showdown') {
    const d = mxSmogon(form) || mxSmogon(id);
    cols = d ? [
      ['Moves', d.moves.map(([n, p]) => [moveChip(mxMoveName(n)), p]), null],
      ['Items', d.items.map(([n, p]) => [esc(mxItemName(n)), p]), null],
      ['Ability', d.abilities.map(([n, p]) => [esc(n), p]), null],
      ['Spreads', d.spreads.slice(0, 5).map(([sp, p]) => [`<span class="code">${esc(sp)}</span>`, p]), null],
    ] : null;
  } else {
    const open = a ? a.open : 0;
    cols = open ? [
      ['Moves', topEntries(a.moves, 10).map(([n, v]) => [moveChip(n), v]), open],
      ['Items', topEntries(a.items, 8).map(([n, v]) => [esc(n), v]), open],
      ['Ability · Nature', [...topEntries(a.abilities, 2), ...topEntries(a.natures, 4)].map(([n, v]) => [esc(n), v]), open],
      ['Roles', Object.entries(a.roles).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => [esc(MX_ROLES.find(r => r.id === k).label), v]), open],
    ] : null;
  }
  return cols;
}

/* The meta's usual speeds: the 80 most-used Pokémon in the form they usually battle in, with
   their most common nature and the Speed points of their top in-game spread (32 if unknown). */
function mxMetaSpeeds() {
  return mxMemoGet('speeds|' + mxScope().key, () => {
    const agg = mxAgg();
    return agg.list.slice(0, 80).map(a => {
      const top = topEntries(a.megas, 1, a.n)[0], form = top && top[2] >= .5 ? top[0] : a.id;
      const nat = a.open ? (topEntries(a.natures, 1)[0] || [''])[0] : '', cbd = mxCbd(a.id);
      const sp = cbd && cbd.spreads && cbd.spreads[0] ? cbd.spreads[0][0][5] : 32;
      const f = MX_PLUS_SPE.includes(toId(nat)) ? 1.1 : MX_MINUS_SPE.includes(toId(nat)) ? .9 : 1;
      return { id: a.id, form, nat, sp, spe: Math.floor(calcStat(mxSp(form).s[5], sp, false) * f) };
    }).sort((x, y) => y.spe - x.spe);
  });
}
function speedNeighbours(id, form) {
  const all = mxMetaSpeeds();
  let me = all.find(x => x.id === id);
  if (!me || me.form !== form) { const s = mxSp(form); me = { id, form, nat: '', sp: 32, spe: calcStat(s.s[5], 32, false), self: 1 }; }
  const list = all.filter(x => x.id !== id).concat([{ ...me, self: 1 }]).sort((x, y) => y.spe - x.spe);
  const i = list.findIndex(x => x.self), near = list.slice(Math.max(0, i - 6), i + 7);
  return near.map(x => `<div class="lr ${x.self ? 'self' : ''}">${spriteImg(x.form)}<span class="ln">${esc(formName(x.form))}</span><span class="dim small">${esc(x.nat || '')}</span><b>${x.spe}</b></div>`).join('');
}
function pkTeams(id, scope) {
  return teamsView(mxSortTeams(scope.teams.filter(t => t.ids.includes(id)), 'place').slice(0, 60), { key: 'pk|' + id, empty: 'None in scope.' });
}
function pkNotes(id) {
  const s = mxSp(id), note = S.notes[id];
  const links = [['Pikalytics', `https://www.pikalytics.com/pokedex/gen9championsvgc2026reg${String(MX.reg).toLowerCase().replace('-', '')}/${encodeURIComponent(s.n)}`], ['championsbattledata', `https://championsbattledata.com/pokemon/${toId(s.n)}/`], ['Bulbapedia', `https://bulbapedia.bulbagarden.net/wiki/${encodeURIComponent(s.n.replace(/ /g, '_'))}_(Pok%C3%A9mon)`]];
  return `<textarea id="noteText" placeholder="How you use it, what it beats, sets to try…">${esc(note ? note.text : '')}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn small primary" data-action="noteSave" data-id="${esc(id)}">Save</button>${note ? `<span class="dim small">saved ${esc(ago(note.at))}</span>` : ''}<span class="spacer"></span>${links.map(([l, u]) => `<a class="badge" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)} ↗</a>`).join(' ')}</div>`;
}

/* A team as one row: placing, six sprites, record, event. Used on every page. */
function teamRow(t) {
  return `<div class="trow ${S.tm.sel === t.id ? 'on' : ''}" data-action="team" data-id="${esc(t.id)}">${placeBadge(t)}${sixHTML(t)}<span class="tmeta"><span>${esc(t.pn || '')}</span><span class="dim">${t.mine ? esc(shortDate(t.E.date)) : `${t.w}-${t.l}${t.t ? '-' + t.t : ''} · ${srcTag(t.E)}${esc(shortEvent(t.E.name))}`}</span></span></div>`;
}

/* Per attacking type, how many of a group it hits super-effectively and how many resist it.
   Outlined where two or more share the weakness. Used by Compare and by a team. */
function togetherHTML(members) {
  return `<div class="togGrid">${TYPES.map(T => {
    const ms = members.map(b => mxDefMult(T, b.types, b.ab, b.it, true));
    const weak = ms.filter(m => m >= 2).length, res = ms.filter(m => m < 1).length;
    return `<div class="togCell ${weak >= 2 ? 'gap' : ''}" data-tip="${T}: ${weak} weak, ${res} resist or immune">${typeBadge(T, true)}<b class="${weak ? 'bad' : 'dim'}">${weak ? weak + '✕' : '·'}</b><b class="${res ? 'good' : 'dim'}">${res ? res + '✓' : '·'}</b></div>`;
  }).join('')}</div>`;
}

/* 3.5.0: the Pokémon and Megas the newest regulation added (the live history on the site, else the one built in) */
function mxNewIds() {
  const F = (typeof MX_FORMATS_LIVE !== 'undefined' && MX_FORMATS_LIVE) || (typeof MX_FORMATS !== 'undefined' ? MX_FORMATS : null);
  if (!F || !F.regs || !F.regs.length) return null;
  const r = F.regs[F.regs.length - 1], ids = new Set();
  for (const u of r.updates) for (const x of [...u.changes.species.added, ...u.changes.megas.added]) ids.add(x);
  return { reg: r.id, ids };
}
