/* ===== 2.1.0: sections and addresses =====
   The owner, 2026-10-25: "I wouldn't mind more page navigating if it means stuff is more sectioned and
   related to each other to keep what's on screen digestible." Every page has a row of sections
   under the top bar; each section answers one question with one or two panels. Every place has
   an address (#/pokemon/garchomp/matchups), so the browser's Back goes where you were and a link
   can open any section. */
/* 2.2.0 (The owner, 2026-10-26: sections "like in the Team Builder", internally scrollable, "instead of tabs
   only allowing for different info by switching the whole page"): the Overview, one Pokémon and Counter
   are one screen of panels each, so they have no sections here; the panels carry their own tabs. */
const MX_SUBS = {
  meta: [],
  pokemon: [['browse', 'Browse'], ['compare', 'Compare']],
  tournaments: [['events', 'Events'], ['ladder', 'Ladder'], ['teams', 'All teams']],
  teams: [['families', 'Strategies'], ['plan', 'Plan a team'], ['matrix', 'Against each other']],
  counter: [],
  formats: [],
  games: [['games', 'Games'], ['summary', 'How you\'re doing']],
};
const MX_HASH_PAGE = { meta: 'overview', pokemon: 'pokemon', tournaments: 'tournaments', teams: 'strategies', counter: 'counter', formats: 'formats', games: 'games' };

/* The row under the top bar: crumbs (where you are, each a way back) then the sections. */
function subnav(page, cur, extra = '', crumbs = []) {
  const items = (MX_SUBS[page] || []).map(([k, l]) => `<button class="subBtn ${cur === k ? 'on' : ''}" data-action="sub" data-page="${page}" data-v="${k}">${l}</button>`).join('');
  const cr = crumbs.map(([label, act]) => act ? `<button class="crumb" ${act}>${label}</button>` : `<span class="crumb here">${label}</span>`).join('<span class="crumbSep">›</span>');
  return `<div class="subnav">${cr ? `<div class="crumbs">${cr}</div>` : ''}<div class="subBtns">${items}</div>${extra ? `<div class="subExtra">${extra}</div>` : ''}</div>`;
}
function pageWrap(nav, body, cls = '') { return `<div class="pgWrap">${nav}<div class="pgBody ${cls}">${body}</div></div>`; }
MX_ACT.sub = el => {
  const p = el.dataset.page, v = el.dataset.v;
  if (p === 'meta') S.meta.sub = v;
  else if (p === 'pokemon') S.pk.view = v;
  else if (p === 'tournaments') S.tr.sub = v;
  else if (p === 'teams') { S.tm.sub = v; if (v === 'families') S.tm.strat = ''; }
  else if (p === 'counter') S.ct.tab = v;
  else if (p === 'games') S.gm.sub = v;
  /* 3.6.0: this loop sat between the if and its last two else-ifs, so they hung off its inner if (My games' sections
     only switched while a "more" key was stored) */
  for (const k of Object.keys(S.ui)) if (k.startsWith('more|')) delete S.ui[k];
  render();
};
/* 3.6.0: a page's list, from a drill-down in it (the tab of the page you are on, ui.js MX_ACT.page) */
function mxToRoot(p) {
  if (p === 'pokemon' && S.pk.view === 'detail') S.pk.view = 'browse';
  else if (p === 'tournaments' && (S.tr.sub === 'event' || S.tr.sub === 'team')) S.tr.sub = 'events';
  else if (p === 'teams' && S.tm.sub === 'strategy') { S.tm.sub = 'families'; S.tm.strat = ''; }
}

/* ---- the address of where you are ---- */
function mxHash() {
  const P = MX_HASH_PAGE[S.page] || 'overview', e = encodeURIComponent;
  switch (S.page) {
    case 'meta': return `#/${P}`;
    case 'pokemon': return S.pk.view === 'detail' && S.pk.sel ? `#/${P}/${e(S.pk.sel)}` : `#/${P}/${S.pk.view}`;
    case 'tournaments': return S.tr.sub === 'event' ? `#/${P}/event/${e(S.tr.ev)}` : S.tr.sub === 'team' ? `#/${P}/team/${e(S.tr.team)}` : `#/${P}/${S.tr.sub}`;
    case 'teams': return S.tm.sub === 'strategy' && S.tm.strat ? `#/${P}/s/${e(S.tm.strat)}` : S.tm.sub === 'plan' ? `#/${P}/plan/${e(S.plan.key || 'speed:tr')}` : `#/${P}/${S.tm.sub}`;
    case 'counter': return `#/${P}`;
    case 'formats': return `#/${P}`;
    case 'games': return `#/${P}/${S.gm.sub}`;
  }
  return '#/overview';
}
/* Read an address into the state; false when it names nothing this app has. */
function mxFromHash(h) {
  const parts = String(h || '').replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const page = Object.keys(MX_HASH_PAGE).find(k => MX_HASH_PAGE[k] === parts[0]); if (!page) return false;
  S.page = page; const a = parts[1] || '', b = parts[2] || '';
  if (page === 'meta') { /* one screen; 2.1.0's #/overview/<section> still lands here */ }
  else if (page === 'pokemon') {
    if (a === 'browse' || a === 'compare' || !a) S.pk.view = a || 'browse';
    else if (mxSp(a)) { S.pk.view = 'detail'; S.pk.sel = a; S.pk.form = ''; }
  } else if (page === 'tournaments') {
    if (a === 'event' && MX.events[b]) { S.tr.sub = 'event'; S.tr.ev = b; }
    else if (a === 'team' && MX.byId[b]) { S.tr.sub = 'team'; S.tr.team = b; S.tr.ev = MX.byId[b].ev; S.tr.ttab = parts[3] || 'sheet'; }
    else S.tr.sub = ['events', 'ladder', 'teams'].includes(a) ? a : 'events';
  } else if (page === 'teams') {
    if (a === 's' && b) { S.tm.sub = 'strategy'; S.tm.strat = b; } else if (a === 'plan') { S.tm.sub = 'plan'; if (b) S.plan.key = b; } else S.tm.sub = a === 'matrix' ? 'matrix' : 'families';
  } else if (page === 'counter') { /* one screen; 2.1.0's #/counter/<section> still lands here */ }
  else if (page === 'games') S.gm.sub = a === 'summary' ? 'summary' : 'games';
  return true;
}
/* After each render: a new place is a new history entry, so Back returns to the last one. */
let mxNavFromHistory = false;
function mxSyncHash() {
  const h = mxHash();
  if (h === location.hash) return;
  try { if (mxNavFromHistory || !location.hash) history.replaceState(null, '', location.pathname + location.search + h); else history.pushState(null, '', location.pathname + location.search + h); } catch (e) { }
}
window.addEventListener('popstate', () => { if (mxFromHash(location.hash)) { mxNavFromHistory = true; render(); mxNavFromHistory = false; } });
