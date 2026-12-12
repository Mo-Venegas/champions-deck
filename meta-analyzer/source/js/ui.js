/* ===== State, rendering, actions, and the visual pieces =====
   Champions Deck's model: one state object S, persisted whole; render() rebuilds the current
   page; every control is a data-action handled by two delegated listeners. Four pages, grouped
   by task: Meta (what is good now), Pokémon (one Pokémon), Teams (strategies and their teams),
   Counter (a workbench: pick a target, find what beats it). Each page fits one screen; long
   lists scroll inside their panel; explanations live in hover tips. */
const MX_PAGES = [
  { id: 'meta', label: 'Overview' },
  { id: 'pokemon', label: 'Pokémon' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'teams', label: 'Strategies' },
  { id: 'counter', label: 'Counter' },
  { id: 'formats', label: 'Formats' },
  { id: 'games', label: 'My games' },
];
let S = {
  page: 'meta', scope: { ...MX_SCOPE_DEFAULT },
  meta: { src: 'tour', q: '', types: [], tmode: 'and', sort: 'usage', ty: '', ty2: '', y: 'wr', sub: 'board' },
  tr: { view: 'events', sub: 'events', ttab: 'sheet', ev: '', team: '', q: '', src: 'all', min: 32, game: '', lq: '', lsort: 'date' },
  pk: { sel: '', q: '', types: [], tmode: 'and', sort: 'usage', tab: 'profile', src: 'all', form: '', cmp: [], cmpMode: false, view: 'browse' },
  tm: { src: 'tour', strat: '', inc: [], sel: '', mode: 'teams', sort: 'place', tab: 'team', stab: 'overview', q: '', types: [], tmode: 'and', ty: '', ty2: '', sub: 'families' },
  ct: { target: 'meta', key: '', mons: [], team: '', tab: 'types', rare: false, tw: false, tr: false, scarf: false, a: 'Fire', b: '', ty: '', ty2: '', view: 'map' },
  gm: { sel: '', q: '', types: [], tmode: 'and', team: '', res: '', fmt: 'doubles', ty: '', ty2: '', sub: 'games' },
  sync: { relay: true, auto: true },
  ui: {},   /* 2.2.0: each panel's tab, by panel key (dash.js) */
  plan: { key: 'speed:tr', ids: [] },   /* 2.2.0: the team planner (plan.js) */
  pins: [],
  notes: {},
  _mt: {},   /* 3.7.0: change stamps for merging with Drive (drive.js, shared/CDMerge.js) */
};
let _pop = '', _modal = '';
/* Actions defined before MX_ACT exists (pins); the click handler checks both. */
const MX_ACT_LATE = {};

function mxSave() { try { MXStore.set(JSON.stringify(S)); } catch (e) { mxWarn('save', e); }
  /* 3.7.0: change stamps for merging with Drive (drive.js), then the quiet sync after changes */
  clearTimeout(mxSave.t); mxSave.t = setTimeout(() => { if (typeof mxStamp === 'function' && mxStamp(false)) { try { MXStore.set(JSON.stringify(S)); } catch (e) { } if (typeof mxDriveAuto === 'function') mxDriveAuto(); } }, 2500); }
function mxRestore() {
  try {
    const raw = MXStore.get(); if (!raw) return;
    const o = JSON.parse(raw);
    for (const k of Object.keys(S)) if (o[k] != null) S[k] = (typeof S[k] === 'object' && !Array.isArray(S[k])) ? { ...S[k], ...o[k] } : o[k];
    if (!MX_PAGES.some(p => p.id === S.page)) S.page = 'meta';
    /* 3.5.0: opened anew (a link, the app strip, the Hub) starts on Overview; a reload or Back keeps your place */
    if (typeof CDEnv !== 'undefined' && CDEnv.fresh) S.page = 'meta';
  } catch (e) { mxWarn('restore', e); }
}

/* ---- pieces ---- */
function formName(id) { const s = mxSp(id); return !s ? String(id || '?') : s.mg ? mxMegaLabel(id) : s.n; }
function spriteImg(id, cls = '', title = '') {
  const s = mxSp(id) || { n: id, bs: id, fo: '' };
  return `<img class="spr ${cls}" src="${esc(sdSprite(s))}" loading="lazy" alt="" title="${esc(title || formName(id))}" data-action="mon" data-id="${esc(s.mg ? toId(s.bs) : id)}" onerror="this.style.visibility='hidden'">`;
}
/* A Pokémon tile: picture first, name small, one number as a badge. */
function tile(id, badge = '', opts = {}) {
  const s = mxSp(id) || { n: id, bs: id, fo: '' };
  return `<div class="tile ${opts.on ? 'on' : ''} ${opts.cls || ''}" data-action="${opts.action || 'mon'}" data-id="${esc(opts.id || (s.mg ? toId(s.bs) : id))}"${opts.tip ? ` data-tip="${esc(opts.tip)}"` : ''}>
    <img src="${esc(sdSprite(s))}" loading="lazy" alt="" onerror="this.style.visibility='hidden'"><span class="tn">${esc(opts.label || formName(id))}</span>${badge ? `<span class="tb ${opts.badgeCls || ''}">${badge}</span>` : ''}${opts.sub ? `<span class="ts">${opts.sub}</span>` : ''}${opts.corner ? `<span class="tc">${opts.corner}</span>` : ''}</div>`;
}
function sixHTML(t, cls = '') {
  return `<span class="six ${cls}">${t.mons.map(m => spriteImg(m.m || m.s, m.m ? 'mega' : '', formName(m.m || m.s) + (m.i ? ' @ ' + m.i : ''))).join('')}</span>`;
}
function typesHTML(id, small = true) { return (mxTypesOf(id) || []).map(t => typeBadge(t, small)).join(' '); }
function wrClass(wr) { return wr == null ? '' : wr >= .53 ? 'hi' : wr <= .47 ? 'lo' : ''; }
function wrBadge(w, games, min = 20) {
  if (!games) return '';
  const wr = w / games, ci = wilson(w, games);
  /* 2.9.0: the sample size sits beside the rate, so 60% of 12 games reads differently from 60% of 700 */
  const n = games >= 10000 ? Math.round(games / 1000) + 'k' : games >= 1000 ? (games / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(games);
  return `<span class="badge wr ${games >= min ? wrClass(wr) : 'thin'}" data-tip="Won ${w} of ${games} matches · 95% range ${pct(ci[0], 0)}–${pct(ci[1], 0)}">${pct(wr, 0)}<small class="wrN">${n}</small></span>`;
}
function bar(v, max = 1, cls = '') { return `<span class="bar ${cls}"><i style="width:${clamp(100 * v / (max || 1), 0, 100).toFixed(1)}%"></i></span>`; }
function deltaHTML(d) {
  if (d == null || Math.abs(d) < .003) return '';
  return `<span class="delta ${d > 0 ? 'up' : 'down'}" data-tip="Share of teams, last 7 days against the 7 before">${d > 0 ? '▲' : '▼'}${(100 * Math.abs(d)).toFixed(1)}</span>`;
}
function multCell(m) {
  const cls = m === 0 ? 'm0' : m >= 4 ? 'm4' : m >= 2 ? 'm2' : m >= 1 ? 'm1' : m >= .5 ? 'mh' : 'mq';
  const txt = m === 0 ? '0' : m === .25 ? '¼' : m === .5 ? '½' : m === 1 ? '' : m === .75 ? '¾' : m === 1.25 ? '1¼' : m === 1.5 ? '1½' : (Math.round(m * 100) / 100) + '';
  return `<span class="mcell ${cls}">${txt}</span>`;
}
function heat(wr, n, minN = 8) {
  if (!n) return '<span class="dim">—</span>';
  const v = clamp((wr - .5) * 2.2, -1, 1), a = n < minN ? .35 : 1;
  const bg = v >= 0 ? `rgba(91,212,123,${(.15 + .55 * v) * a})` : `rgba(240,101,107,${(.15 + .55 * -v) * a})`;
  return `<span class="heat" style="background:${bg}" data-tip="${pct(wr)} over ${n} matches">${pct(wr, 0)}</span>`;
}
function sparkline(vals, { w = 70, h = 18, invert = true } = {}) {
  if (!vals || vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * (w - 2) + 1).toFixed(1)},${(invert ? (v - lo) / span * (h - 4) + 2 : h - 2 - (v - lo) / span * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="#38b8c7" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function seg(path, cur, opts, cls = '') {
  return `<span class="btSeg ${cls}">${opts.map(([v, l, tip]) => `<button class="btSegBtn ${String(cur) === String(v) ? 'on' : ''}" data-action="set" data-path="${path}" data-v="${esc(v)}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button>`).join('')}</span>`;
}
function tabs(path, cur, opts) { return `<div class="tabs">${opts.map(([v, l]) => `<button class="tab ${cur === v ? 'on' : ''}" data-action="set" data-path="${path}" data-v="${esc(v)}">${l}</button>`).join('')}</div>`; }
function panel(title, body, opts = {}) {
  return `<section class="panel ${opts.cls || ''}">${title != null ? `<div class="panelHead"><span class="label">${title}</span>${opts.right ? `<span class="row">${opts.right}</span>` : ''}</div>` : ''}<div class="panelBody ${opts.body || ''}">${body}</div></section>`;
}
function chip(label, opts = {}) { return `<span class="badge ${opts.cls || ''}"${opts.tip ? ` data-tip="${esc(opts.tip)}"` : ''}>${label}</span>`; }
function statChip(value, label, tip) { return `<div class="statChip"${tip ? ` data-tip="${esc(tip)}"` : ''}><b>${value}</b><span>${label}</span></div>`; }
function topEntries(obj, n, total) { return Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, v, total ? v / total : 0]); }
function srcTag(ev) { return ev && ev.src === 'vgc' ? '<span class="srcTag" data-tip="Official circuit event">★</span>' : ''; }
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function placeBadge(t) {
  if (t.result) return `<span class="place ${t.result === 'W' ? 'won' : 'lost'}" data-tip="${t.result === 'W' ? 'You won' : 'You lost'}">${t.result === 'W' ? 'W' : 'L'}</span>`;
  return t.pl ? `<span class="place ${t.pl === 1 ? 'first' : t.pl <= 8 ? 'top' : ''}" data-tip="${ordinal(t.pl)}${t.E.players ? ' of ' + t.E.players : ''}">${ordinal(t.pl)}</span>` : '';
}
function shortEvent(name) { return String(name || '').normalize('NFKC').replace(/Regional Championship/, 'Regional').replace(/International Championship/, 'IC').replace(/\s*[\[(][^\])]*[\])]\s*/g, ' ').replace(/[^\p{L}\p{N}\s#&'’.\-–:/]/gu, '').replace(/\s+/g, ' ').trim(); }
function moveChip(name, b, weather) {
  const id = toId(name), d = MX.dex.moves[id];
  const t = d ? (b ? mxMoveType(id, b, weather) : d.t) : null;
  const tip = d ? `${t} · ${d.c === 'P' ? 'Physical' : d.c === 'S' ? 'Special' : 'Status'}${d.bp ? ' · ' + d.bp + ' power' : ''}${d.pr ? ' · priority ' + (d.pr > 0 ? '+' : '') + d.pr : ''}<br>${esc(d.d)}` : '';
  return `<span class="mv" style="--tc:${t ? C[t] : '#64748b'}" data-tip="${esc(tip)}">${esc(name)}</span>`;
}

/* ---- top bar ---- */
function scopeChipHTML() {
  const sc = S.scope, scope = mxScope();
  const lbl = { all: 'All events', vgc: 'Official', lp: 'Online' }[sc.src] + (sc.period !== 'reg' ? ` · ${sc.period} days` : '') + (sc.place !== 'all' ? ` · ${{ winning: 'winning', cut: 'top cut', top8: 'top 8' }[sc.place]}` : '');
  return `<button class="scopeChip" data-action="pop" data-v="scope" data-tip="Which tournament teams the numbers count">${esc(MX.view || MX.reg || '')} · ${lbl} · <b>${num(scope.teams.length)}</b> teams ▾</button>`;
}
/* ---- pins: Pokémon, strategies and teams kept in the top bar, one click from anywhere ---- */
function pinKey(k, id) { return k + ':' + id; }
function isPinned(k, id) { return (S.pins || []).some(p => p.k === k && p.id === id); }
function pinBtn(k, id) { const on = isPinned(k, id); return `<button class="pinBtn ${on ? 'on' : ''}" data-action="pin" data-k="${k}" data-id="${esc(id)}" data-tip="${on ? 'Unpin' : 'Pin to the top bar'}">📌</button>`; }
function pinsHTML() {
  return (S.pins || []).map(p => {
    let inner = '', tip = '';
    if (p.k === 'mon') { inner = spriteImg(p.id); tip = formName(p.id); }
    else if (p.k === 'team') { const t = MX.byId[p.id] || (p.id.startsWith('mine:') && mxMineGames('doubles').concat(mxMineGames('singles')).find(x => x.id === p.id)); if (!t) return ''; inner = `<span class="six sm">${t.mons.slice(0, 3).map(m => spriteImg(m.m || m.s)).join('')}</span>`; tip = (t.pn || 'Team') + ' · ' + shortEvent(t.E.name); }
    else { inner = `<span class="pinTxt">${esc(mxStrategyLabel(p.id))}</span>`; tip = mxStrategyLabel(p.id); }
    return `<span class="pin" data-action="pinGo" data-k="${p.k}" data-id="${esc(p.id)}" data-tip="${esc(tip)}">${inner}<i data-action="pin" data-k="${p.k}" data-id="${esc(p.id)}">×</i></span>`;
  }).join('');
}
MX_ACT_LATE.regView = el => { S.scope.reg = el.dataset.v || ''; mxLoad(); render(); };
MX_ACT_LATE.pin = el => {
  const k = el.dataset.k, id = el.dataset.id, a = S.pins || [];
  S.pins = isPinned(k, id) ? a.filter(p => !(p.k === k && p.id === id)) : [...a, { k, id }].slice(-12);
  render();
};
MX_ACT_LATE.pinGo = el => {
  const k = el.dataset.k, id = el.dataset.id;
  if (k === 'mon') { S.page = 'pokemon'; S.pk.view = 'detail'; S.pk.sel = id; S.pk.form = ''; S.pk.cmpMode = false; }
  else if (k === 'team') { if (id.startsWith('mine:')) { S.page = 'games'; S.gm.sel = id.slice(5); } else if (MX.byId[id]) { S.page = 'tournaments'; S.tr.sub = 'team'; S.tr.team = id; S.tr.ev = MX.byId[id].ev; } }
  else { S.page = 'teams'; S.tm.sub = 'strategy'; S.tm.strat = id; }
  render();
};
function scopePopHTML() {
  const sc = S.scope;
  const row = (label, k, opts) => `<div class="popRow"><span>${label}</span>${seg('scope.' + k, sc[k], opts, 'sm')}</div>`;
  /* 2.9.0: which regulation is on screen; Auto is the season-start rule (data.js mxLoad) */
  const regRow = MX.prevReg ? `<div class="popRow"><span>Regulation</span><span class="btSeg sm">${[['', 'Auto'], ['new', MX.reg], ['prev', MX.prevReg]].map(([v, l]) => `<button class="btSegBtn ${(sc.reg || '') === v ? 'on' : ''}" data-action="regView" data-v="${v}">${esc(l)}</button>`).join('')}</span></div>` : '';
  return regRow + row('Events', 'src', [['all', 'All'], ['vgc', 'Official'], ['lp', 'Online']]) +
    row('Online events', 'min', [[0, 'Any size'], [16, '16+'], [32, '32+'], [64, '64+']]) +
    row('Period', 'period', [['reg', 'Season'], ['14', '14 days'], ['7', '7 days']]) +
    row('Teams', 'place', [['all', 'All'], ['winning', 'Winning'], ['cut', 'Top cut'], ['top8', 'Top 8']]);
}
function mxPill() {
  const p = $('dataPill'); if (!p) return;
  const st = mxSourceStatus(), times = Object.values(st).filter(Boolean).map(s => Date.parse(s.at || 0)).filter(x => x);
  const newest = times.length ? new Date(Math.max(...times)).toISOString() : null;
  /* A relay outage (official events, rental codes) is not an app failure: the baked data stays
     and the next open retries. Only a direct source failing turns the pill red. */
  const relayKeys = { vgc: 1, vr: 1 };
  const bad = Object.entries(st).some(([k, s]) => s && s.ok === false && !relayKeys[k]);
  const relayDown = !bad && Object.entries(st).some(([k, s]) => s && s.ok === false && relayKeys[k]);
  p.className = 'dataPill' + (MX_SYNC.busy ? ' busy' : bad ? ' bad' : relayDown ? ' warn' : '');
  p.innerHTML = MX_SYNC.busy ? `<i class="dot"></i>${esc(MX_SYNC.msg || 'updating')}` : `<i class="dot"></i>${bad ? 'a source failed' : 'updated ' + ago(newest) + (relayDown ? ' · relay down' : '')}`;
}

/* ---- render ---- */
const MX_RENDER = {};
function render() {
  try {
    $('nav').innerHTML = MX_PAGES.map(p => `<button class="${S.page === p.id ? 'on' : ''}" data-action="page" data-v="${p.id}">${p.label}</button>`).join('');
    $('scopeSlot').innerHTML = scopeChipHTML();
    $('pins').innerHTML = pinsHTML();
    document.querySelectorAll('.page').forEach(p => { if (p.id !== 'page-' + S.page) { p.classList.remove('on'); p.innerHTML = ''; } });
    const el = $('page-' + S.page);
    el.classList.add('on');
    el.innerHTML = MX.teams.length || S.page === 'counter' || S.page === 'formats' ? MX_RENDER[S.page]() : '<div class="empty">No data yet. It is being fetched; this page fills in as it arrives.</div>';
    mxPill();
    renderPop();
    mxSyncHash();
  } catch (e) { mxWarn('render ' + S.page, e); $('page-' + S.page).innerHTML = `<div class="empty">This page hit an error: ${esc(e.message)}</div>`; }
  mxSave();
}
function renderPop() {
  const p = $('pop');
  if (_pop !== 'scope') { p.classList.remove('on'); return; }
  p.innerHTML = scopePopHTML();
  const r = CDTheme.rect($('scopeSlot'));   /* page pixels, so it lands right when the page is zoomed (3.1.0) */
  p.style.top = (r.bottom + 6) + 'px'; p.style.right = Math.max(8, CDTheme.vw() - r.right) + 'px';
  p.classList.add('on');
}
function renderModal() {
  const m = $('modal');
  if (!_modal) { m.classList.remove('on'); $('modalBody').innerHTML = ''; return; }
  try { $('modalBody').innerHTML = MX_RENDER.sources(); } catch (e) { mxWarn('sources', e); $('modalBody').innerHTML = esc(e.message); }
  m.classList.add('on');
}

/* ---- actions ---- */
function setPath(path, v) {
  const [a, b, c] = path.split('.');
  if (v === 'true') v = true; else if (v === 'false') v = false;
  if (c) S[a][b][c] = v; else if (b) S[a][b] = (typeof S[a][b] === 'number' && v !== '' && !isNaN(+v)) ? +v : v; else S[a] = v;
}
const MX_ACT = {
  /* 3.6.0 - The owner, 2026-12-07: "there's no way out of a specific Pokemon in the Pokemon page back to the all Pokemon list".
     Clicking the tab of the page you are on now goes back to that page's list (a Pokémon, an event, a team or a strategy
     back to Browse, Events or Strategies), as phone tab bars do. Coming from another page still opens where you were. */
  page: el => { if (S.page === el.dataset.v) mxToRoot(el.dataset.v); S.page = el.dataset.v; _pop = ''; for (const k of Object.keys(S.ui)) if (k.startsWith('more|')) delete S.ui[k]; render(); },
  set: el => { setPath(el.dataset.path, el.dataset.v); render(); if (_modal) renderModal(); },
  toggle: el => { const [a, b] = el.dataset.path.split('.'); S[a][b] = !S[a][b]; render(); if (_modal) renderModal(); },
  pop: el => { _pop = _pop === el.dataset.v ? '' : el.dataset.v; renderPop(); },
  sources: () => { _modal = 'sources'; renderModal(); },
  closeModal: () => { _modal = ''; renderModal(); },
  /* Clicking a Pokémon anywhere opens it on the Pokémon page. */
  mon: el => { S.page = 'pokemon'; S.pk.view = 'detail'; S.pk.cmpMode = false; S.pk.sel = el.dataset.id; S.pk.form = ''; _pop = ''; render(); },
  /* 2.1.0: a team opens on its own page under Tournaments, wherever it was clicked */
  team: el => { const id = el.dataset.id; if (id.startsWith('mine:')) { S.page = 'games'; S.gm.sub = 'games'; S.gm.sel = id.slice(5); } else if (MX.byId[id]) { S.page = 'tournaments'; S.tr.sub = 'team'; S.tr.team = id; S.tr.ev = MX.byId[id].ev; S.tr.ttab = 'sheet'; } render(); },
  strategy: el => { S.page = 'teams'; S.tm.sub = 'strategy'; S.tm.strat = el.dataset.key; S.tm.sel = ''; S.tm.inc = []; render(); },
  counter: el => { S.page = 'counter'; S.ct.target = el.dataset.target; if (el.dataset.key != null) S.ct.key = el.dataset.key; if (el.dataset.team) S.ct.team = el.dataset.team; render(); },
  copy: el => { const t = el.dataset.text || ($(el.dataset.from) || {}).textContent || ''; navigator.clipboard.writeText(t).then(() => toast('Copied'), () => toast('Copy failed')); },
  syncNow: () => mxSyncAll({ force: true }),
  syncStop: () => { MX_SYNC.stop = true; toast('Stopping after the current step'); },
  saveCopy: () => mxSaveCopy(),
  pick: el => { const i = $(el.dataset.input); if (i) i.click(); },
  backup: () => mxBackup(),
  selfCheck: () => { MX_SELFCHECK = mxSelfCheck(); renderModal(); },
  noteSave: el => { const ta = $('noteText'); if (!ta) return; const v = ta.value.trim(); if (v) S.notes[el.dataset.id] = { text: v, at: new Date().toISOString() }; else delete S.notes[el.dataset.id]; mxSave(); toast(v ? 'Note saved' : 'Note removed'); render(); },
  ctDel: el => { S.ct.mons = S.ct.mons.filter(x => x !== el.dataset.id); render(); },
  tmDel: el => { S.tm.inc = S.tm.inc.filter(x => x !== el.dataset.id); render(); },
};
const MX_CHANGE = {
  setSel: el => { setPath(el.dataset.path, el.value); render(); },
  tmAdd: el => { if (el.value && !S.tm.inc.includes(el.value)) S.tm.inc.push(el.value); S.tm.sel = ''; render(); },
  ctAddSel: el => { if (el.value && !S.ct.mons.includes(el.value)) S.ct.mons.push(el.value); render(); },
  deckFile: el => mxLoadDeckFile(el.files[0]),
  mineFile: el => mxMineImport(el.files[0]),
  restoreFile: el => mxRestoreFile(el.files[0]),
};
const MX_INPUT = {
  search: el => {
    setPath(el.dataset.path, el.value);
    clearTimeout(MX_INPUT._t);
    MX_INPUT._t = setTimeout(() => { const pos = el.selectionStart; render(); const n = document.querySelector(`[data-path="${el.dataset.path}"]`); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } } }, 160);
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (e.target.id === 'modal') { _modal = ''; renderModal(); }
    if (_pop && !e.target.closest('#pop')) { _pop = ''; renderPop(); }
    return;
  }
  const fn = MX_ACT[el.dataset.action] || MX_ACT_LATE[el.dataset.action];
  if (fn && el.tagName !== 'SELECT' && el.tagName !== 'INPUT') { e.preventDefault(); fn(el, e); }
});
document.addEventListener('change', e => { const el = e.target.closest('[data-action]'); if (el && MX_CHANGE[el.dataset.action]) MX_CHANGE[el.dataset.action](el, e); });
document.addEventListener('input', e => { const el = e.target.closest('[data-action]'); if (el && MX_INPUT[el.dataset.action]) MX_INPUT[el.dataset.action](el, e); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (_modal) { _modal = ''; renderModal(); } else if (_pop) { _pop = ''; renderPop(); } } });
document.addEventListener('mouseover', e => {
  const el = e.target.closest('[data-tip]'), tip = $('tip');
  if (!tip) return;
  if (!el) { tip.style.display = 'none'; return; }
  tip.innerHTML = el.dataset.tip; tip.style.display = 'block';
  const r = CDTheme.rect(el), W = CDTheme.vw(), H = CDTheme.vh();
  tip.style.left = Math.min(W - tip.offsetWidth - 8, Math.max(8, r.left)) + 'px';
  tip.style.top = (r.bottom + 6 + tip.offsetHeight > H ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
});
window.addEventListener('resize', () => { if (_pop) renderPop(); });

/* ---- notes backup (the only thing this app owns besides fetched data) ---- */
function mxBackup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'champions-meta', version: APP_VERSION, savedAt: new Date().toISOString(), notes: S.notes }, null, 1)], { type: 'application/json' }));
  a.download = 'champions-meta-notes.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function mxRestoreFile(f) {
  if (!f) return;
  f.text().then(t => {
    const o = JSON.parse(t);
    const notes = o.notes || (o.state && o.state.notes);
    if (!notes) throw new Error('no notes in this file');
    for (const [k, v] of Object.entries(notes)) if (!S.notes[k] || (v.at || '') > (S.notes[k].at || '')) S.notes[k] = v;
    render(); toast('Notes restored');
  }).catch(e => toast('Could not restore: ' + e.message));
}

