/* ===== 2.2.0: the team builder's layout =====
   The owner, 2026-10-26: "things are also separated but not really into sections like in the Team Builder,
   and then if those sections were internally scrollable things could fit above and below each other
   ... instead of tabs only allowing for different info by switching the whole page". So every page
   is a title with a one-line purpose, then a grid of framed panels, two rows to a screen. Each panel
   has a ruled header with its own small tabs, and its body scrolls inside; related views sit side by
   side instead of replacing the page. A panel's tab lives in S.ui under the panel's key. */
function ptab(key, opts) { const v = S.ui[key]; return opts.some(o => String(o[0]) === String(v)) ? v : opts[0][0]; }
function ptabsHTML(key, opts) {
  const cur = ptab(key, opts);
  return `<span class="dpTabs">${opts.map(([v, l, tip]) => `<button class="dpTab ${String(v) === String(cur) ? 'on' : ''}" data-action="ptab" data-k="${key}" data-v="${esc(v)}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</button>`).join('')}</span>`;
}
MX_ACT.ptab = el => { S.ui[el.dataset.k] = el.dataset.v; render(); };
/* One panel: title, a short dim note, then its tabs and buttons on the right; the body scrolls. */
function dp(title, body, o = {}) {
  return `<section class="dp ${o.cls || ''}"${o.area ? ` data-area="${o.area}"` : ''}><div class="dpHead"><h3>${title}</h3>${o.sub ? `<span class="dpSub">${o.sub}</span>` : ''}<span class="dpRight">${o.right || ''}${o.tabs || ''}</span></div><div class="dpBody ${o.body || ''}">${body}</div></section>`;
}
/* The page head: a title (or crumbs back), one line of purpose, and the page's own controls. */
/* 3.6.0: keep = this page shows its title as one line (The owner, 2026-12-07: a title is fine where it costs no room; see
   design/TASTE.md); other pages hide it and show only the data line's warnings. */
function pageHead(title, sub, right = '', keep = false) {
  return `<div class="ph"><div class="phL${keep ? ' keep' : ''}"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}${mxDataLine()}</div><div class="phR">${right}</div></div>`;
}
/* 2.5.0 (research 2026-12-05: ChampDex's status badge, MunchStats' capture date): every page says what
   its data is from: the newest event, and, when the game has moved to a regulation with no events
   here yet, that in plain words (the scope pill already gives the regulation and the team count). */
function mxDataLine() {
  try {
    const evs = Object.values(MX.events || {});
    const newest = evs.reduce((a, e) => Math.max(a, e.t || 0), 0);
    const since = MX.regFrom ? shortDate(new Date(MX.regFrom).toISOString()) : '';
    /* 2.9.0: the season-start rule (data.js mxLoad) in words, with the other regulation one click away */
    const sw = (v, l) => `<button class="linkBtn" data-action="regView" data-v="${v}">${l}</button>`;
    let note = '';
    if (MX.view !== MX.reg) note = `<b class="warn">${esc(MX.reg)} started ${esc(since)} and has ${num(MX.newN || 0)} teams here so far, so this is ${esc(MX.view)}'s final meta.</b> ${MX.newN ? sw('new', `See ${esc(MX.reg)} anyway`) : ''}`;
    else if (MX.early && MX.prevReg) note = `<b class="warn">Early ${esc(MX.reg)}: ${num(MX.newN)} teams from ${num(MX.newEvents)} events since ${esc(since)}. Small samples: numbers move a lot.</b> ${sw('prev', `Compare with ${esc(MX.prevReg)}`)}`;
    if (!newest && !note) return '';
    return `<p class="dataLine">${newest ? `Newest event ${esc(shortDate(new Date(newest).toISOString()))}` : ''}${newest && note ? ' · ' : ''}${note}</p>`;
  } catch (e) { return ''; }
}
function crumbsHTML(list) {
  return list.map(([label, act]) => act ? `<button class="crumb" ${act}>${label}</button>` : `<span class="crumb here">${label}</span>`).join('<span class="crumbSep">›</span>');
}
/* The page's sections (only where they change the subject: events, ladder, all teams). */
function subPills(page, cur) {
  return `<span class="dpTabs big">${(MX_SUBS[page] || []).map(([k, l]) => `<button class="dpTab ${cur === k ? 'on' : ''}" data-action="sub" data-page="${page}" data-v="${k}">${l}</button>`).join('')}</span>`;
}
function dashPage(head, grid, cls = '') { return `<div class="pgWrap">${head}<div class="dash ${cls}">${grid}</div></div>`; }

/* ---- team cards ----
   The owner: "larger 2x3 cards for teams, maybe even with small 2x2 grids under Pokemon with their moves,
   and then info under them". Six Pokémon in two rows of three, each with its item and its four moves
   two by two; the player, place, record, event and strategy underneath. The compact row stays a click
   away for scanning long standings. */
function teamCard(t) {
  const w = t.facets ? t.facets.weather[0] : null;
  const cells = t.mons.map(m => {
    const f = m.m || m.s, b = t.open && m.mv && m.mv.length ? mxBattler(m, true) : null;
    return `<div class="tcMon">${spriteImg(f, m.m ? 'mega' : '', formName(f))}<div class="tcN"><b>${esc(formName(f))}</b><span>${m.i ? esc(m.i) : t.open ? '<span class="dim">no item</span>' : ''}</span></div>
      ${b ? `<div class="tcMv">${m.mv.slice(0, 4).map(x => moveChip(x, b, w)).join('')}</div>` : ''}</div>`;
  }).join('');
  const where = t.mine ? esc(shortDate(t.E.date)) : `${srcTag(t.E)}${esc(shortEvent(t.E.name))} · ${esc(shortDate(t.E.date))}`;
  return `<div class="tCard ${t.open ? '' : 'closed'}" data-action="team" data-id="${esc(t.id)}"><div class="tcGrid">${cells}</div>
    <div class="tcInfo">${placeBadge(t)}<b>${esc(t.pn || 'Team')}</b>${t.cc ? `<span class="dim small">${esc(t.cc)}</span>` : ''}<span class="tcRec">${t.mine ? '' : `${t.w}-${t.l}${t.t ? '-' + t.t : ''}`}</span><span class="tcWhere">${where}</span>${t.open && t.arch ? `<span class="tcArch">${esc(t.arch)}</span>` : t.open ? '' : '<span class="dim small">no team sheet</span>'}</div></div>`;
}
const MX_CARDS = [['cards', 'Cards', 'Each team with its items and moves'], ['list', 'List', 'One row per team, for long standings']];
/* A list of teams as cards or rows, the first `step` and a button for more. `cut` draws the top-cut line. */
function teamsView(list, o = {}) {
  const view = ptab('teamsView', MX_CARDS), more = +(S.ui['more|' + (o.key || '')] || 0), step = view === 'cards' ? 60 : 200;
  const shown = list.slice(0, step * (more + 1));
  const item = view === 'cards' ? teamCard : (o.row || teamRow);
  const html = shown.map((t, i) => (o.cut && i === o.cut ? `<div class="cutLine wide"><span>top cut above</span></div>` : '') + item(t)).join('');
  const btn = list.length > shown.length ? `<button class="btn small moreBtn" data-action="moreTeams" data-k="${esc(o.key || '')}">Show ${Math.min(step, list.length - shown.length)} more of ${num(list.length - shown.length)}</button>` : '';
  return list.length ? `<div class="${view === 'cards' ? 'tCards' : 'teamList'}">${html}</div>${btn}` : `<div class="empty">${o.empty || 'No teams.'}</div>`;
}
MX_ACT.moreTeams = el => { const k = 'more|' + el.dataset.k; S.ui[k] = (+(S.ui[k] || 0)) + 1; render(); };
