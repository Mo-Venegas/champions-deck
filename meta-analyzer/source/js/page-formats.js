/* ===== 2.6.0: Formats, what each regulation and game update changed =====
   The owner, 2026-12-05: "a page for Formats and have dropdowns for each format to show what Pokemon were added
   that update or mid-update included, then those can have a dropdown to show the items and any balance
   changes (and you can try to optimize this concept and include anything I might have missed)".
   The lists come from pack/history.mjs: the data pack rebuilt from Showdown's Champions data just before
   and just after each update, compared. Nothing is typed by hand. Baked in (formats-data.js) and, on the
   site, refreshed from /data/formats-history.json, so a new regulation shows up without a new Meta.
   Each regulation folds by your choice (kept); the newest starts open. The right column answers
   "when did this arrive?" and shows how the roster grew. */
function fmData() { return MX_FORMATS_LIVE || MX_FORMATS; }
let MX_FORMATS_LIVE = null;
function fmState() { S.fm = S.fm || {}; if (!S.fm.open) S.fm.open = {}; if (S.fm.q == null) S.fm.q = ''; return S.fm; }
const fmDate = d => { const x = new Date(d + 'T12:00:00Z'); return isNaN(x) ? d : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const fmN = (H, k, id) => (H.names[k] && H.names[k][id]) || null;
function fmTypeDot(t) { return t ? `<span class="fmType" style="--tc:${C[t] || '#64748b'}">${esc(t)}</span>` : ''; }
function fmMon(H, id, extra = '') {
  const n = fmN(H, 'species', id);
  const meta = mxSp(id);
  if (meta) return tile(id, '', { sub: extra });
  return `<div class="tile" data-tip="${esc(n ? n.n : id)}"><img src="${esc(sdSprite({ n: n ? n.n : id, bs: n && n.b || (n ? n.n : id), fo: '' }))}" loading="lazy" alt="" onerror="this.style.visibility='hidden'"><span class="tn">${esc(n ? n.n : id)}</span>${extra ? `<span class="ts">${extra}</span>` : ''}</div>`;
}
const FM_FIELD = { basePower: 'Power', accuracy: 'Accuracy', pp: 'PP', priority: 'Priority', type: 'Type', category: 'Category', target: 'Target', effectChance: 'Effect chance' };
function fmVal(k, v) { if (v === true) return 'never misses'; if (k === 'effectChance') return v + '%'; return v == null ? '—' : String(v); }
function fmFold(key, title, count, body, open) {
  if (!count) return '';
  return `<details class="fmFold" data-fm="${esc(key)}"${open ? ' open' : ''}><summary><span class="fmCaret"></span>${title}<span class="fmCount">${count}</span></summary><div class="fmFoldBody">${body}</div></details>`;
}
function fmUpdateHTML(H, r, u, ui) {
  const c = u.changes, k = r.id + '|' + u.name;
  const megas = c.megas.added.map(id => { const n = fmN(H, 'species', id); return fmMon(H, id, n && n.st ? esc(n.st) : 'Mega'); }).join('');
  const mons = c.species.added.map(id => fmMon(H, id)).join('');
  const rows = (L, f) => `<div class="fmRows">${L.map(f).join('')}</div>`;
  /* 4.1.0 - The owner, 2026-12-12: on the Formats page "it would be really helpful for their cards to be the image at the top and then
     a line or three of the item effect below it and those cards be sideways scrollable". Like New Megas: a strip of cards
     (the launch list folds into a grid of the same cards). Pictures from CDItems (shared, pack/item-icons.mjs). */
  const itemCard = id => { const x = fmN(H, 'items', id) || { n: id, d: '' };
    return `<div class="fmItem" data-tip="${esc(x.n + (x.d ? ': ' + x.d : ''))}"><span class="fmItemPic">${CDItems.icon(x.n, 48) || CDItems.icon(id, 48)}</span><b>${esc(x.n)}</b><span class="fmItemTxt">${esc(x.d || '')}</span></div>`; };
  const ico = (kk, id, name) => kk === 'items' ? CDItems.icon(name || id, 20) : '';
  const moveRow = id => { const x = fmN(H, 'moves', id) || { n: id, d: '' }; return `<div class="fmRow"><b>${esc(x.n)}</b>${fmTypeDot(x.t)}<span class="dim small">${esc(x.c || '')}${x.bp ? ' · ' + x.bp + ' power' : ''}</span><span>${esc(x.d)}</span></div>`; };
  const abRow = id => { const x = fmN(H, 'abilities', id) || { n: id, d: '' }; return `<div class="fmRow"><b>${esc(x.n)}</b><span>${esc(x.d)}</span></div>`; };
  /* balance: numbers first, then wording, then changes only in Showdown's battle code */
  const bal = [];
  for (const m of c.moves.changed) {
    const x = fmN(H, 'moves', m.id) || { n: m.id };
    const f = Object.entries(m.fields).map(([fk, [a, b]]) => `<span class="fmChg">${FM_FIELD[fk] || fk} <s>${esc(fmVal(fk, a))}</s> → <b>${esc(fmVal(fk, b))}</b></span>`).join('');
    bal.push(`<div class="fmRow bal"><b>${esc(x.n)}</b>${fmTypeDot(x.t)}${f}${m.desc ? `<span class="fmTxt"><s>${esc(m.desc[0])}</s> → ${esc(m.desc[1])}</span>` : ''}</div>`);
  }
  for (const a of c.abilities.changed) { const x = fmN(H, 'abilities', a.id) || { n: a.id }; bal.push(`<div class="fmRow bal"><b>${esc(x.n)}</b><span class="dim small">Ability</span><span class="fmTxt"><s>${esc(a.desc[0])}</s> → ${esc(a.desc[1])}</span></div>`); }
  for (const a of c.items.changed) { const x = fmN(H, 'items', a.id) || { n: a.id }; bal.push(`<div class="fmRow bal"><b>${ico('items', a.id, x.n)}${esc(x.n)}</b><span class="dim small">Item</span><span class="fmTxt"><s>${esc(a.desc[0])}</s> → ${esc(a.desc[1])}</span></div>`); }
  const code = c.code || {}, codeL = [...(code.abilities || []).map(id => ['abilities', id, 'Ability']), ...(code.moves || []).map(id => ['moves', id, 'Move']), ...(code.items || []).map(id => ['items', id, 'Item'])];
  const cmp = u.before ? `https://github.com/smogon/pokemon-showdown/compare/${u.before}...${u.after}` : '';
  for (const [kk, id, what] of codeL) { const x = fmN(H, kk, id) || { n: id, d: '' }; bal.push(`<div class="fmRow bal code"><b>${esc(x.n)}</b><span class="dim small">${what}</span><span class="fmTxt">Changed in how the battle works, not in its numbers or text${x.d ? `. Now: ${esc(x.d)}` : ''}${cmp ? ` <a href="${esc(cmp)}" target="_blank" rel="noopener">Showdown's change</a>` : ''}</span></div>`); }
  const gone = [...c.species.removed, ...c.megas.removed].map(id => fmMon(H, id)).join('');
  const learn = c.learnsets.map(l => { const n = fmN(H, 'species', l.id); const mv = ids => ids.map(i => esc((fmN(H, 'moves', i) || { n: i }).n)).join(', ');
    return `<div class="fmRow"><b>${esc(n ? n.n : l.id)}</b>${l.gain.length ? `<span class="good small">+ ${mv(l.gain)}</span>` : ''}${l.lose.length ? `<span class="bad small">− ${mv(l.lose)}</span>` : ''}</div>`; }).join('');
  const open = key => ui.open[k + '|' + key];
  const head = `<div class="fmUpHead"><b>${esc(u.name)}</b><span class="dim small">${esc(u.note)}</span><span class="spacer"></span><span class="dim small" data-tip="The day it reached Showdown's data, which can be a day or two after the game">on Showdown ${fmDate(u.date)}</span><span class="badge" data-tip="Pokémon you can use after this update, Megas counted as their own">${u.roster} Pokémon</span></div>`;
  const first = !u.before;
  return `<div class="fmUp">${head}
    ${mons ? `<div class="fmLbl">${first ? 'The starting roster' : 'New Pokémon'} <span class="fmCount">${c.species.added.length}</span></div>${first ? fmFold(k + '|roster', 'Show all', c.species.added.length, `<div class="tileGrid sm">${mons}</div>`, open('roster')) : `<div class="fmStrip" tabindex="0" aria-label="New Pokémon, scroll sideways">${mons}</div>`}` : ''}
    ${megas ? `<div class="fmLbl">${first ? 'Megas at launch' : 'New Megas'} <span class="fmCount">${c.megas.added.length}</span></div>${first ? fmFold(k + '|megas', 'Show all', c.megas.added.length, `<div class="tileGrid sm">${megas}</div>`, open('megas')) : `<div class="fmStrip" tabindex="0" aria-label="New Megas, scroll sideways">${megas}</div>`}` : ''}
    ${!mons && !megas && !first ? '<div class="dim small">No new Pokémon.</div>' : ''}
    ${c.items.added.length ? `<div class="fmLbl">${first ? 'Items at launch' : 'New items'} <span class="fmCount">${c.items.added.length}</span></div>${first ? fmFold(k + '|items', 'Show all', c.items.added.length, `<div class="fmItemGrid">${c.items.added.map(itemCard).join('')}</div>`, open('items')) : `<div class="fmStrip fmItemStrip" tabindex="0" aria-label="New items, scroll sideways">${c.items.added.map(itemCard).join('')}</div>`}` : ''}
    <div class="fmFolds">
      ${fmFold(k + '|bal', 'Balance changes', bal.length, `<div class="fmRows">${bal.join('')}</div>`, open('bal'))}
      ${fmFold(k + '|moves', 'New moves', c.moves.added.length, rows(c.moves.added, moveRow), open('moves'))}
      ${fmFold(k + '|abil', 'New abilities', c.abilities.added.length, rows(c.abilities.added, abRow), open('abil'))}
      ${fmFold(k + '|gone', 'No longer usable', c.species.removed.length + c.megas.removed.length + c.items.removed.length + c.moves.removed.length,
        `${gone ? `<div class="tileGrid sm">${gone}</div>` : ''}${rows([...c.items.removed.map(i => ['items', i]), ...c.moves.removed.map(i => ['moves', i])], ([kk, i]) => `<div class="fmRow"><b>${ico(kk, i, (fmN(H, kk, i) || { n: i }).n)}${esc((fmN(H, kk, i) || { n: i }).n)}</b><span class="dim small">${kk === 'items' ? 'Item' : 'Move'}</span></div>`)}`, open('gone'))}
      ${fmFold(k + '|learn', 'Learnset changes', c.learnsets.length, `<div class="dim small fmNote">Moves added to or taken from Pokémon that were already in the game. Some are Showdown filling in a form's own list rather than the game changing.</div><div class="fmRows">${learn}</div>`, open('learn'))}
    </div></div>`;
}
function fmRegHTML(H, r, i, ui) {
  const last = r.updates[r.updates.length - 1], newest = i === 0;
  const add = r.updates.reduce((a, u) => a + u.changes.species.added.length, 0), meg = r.updates.reduce((a, u) => a + u.changes.megas.added.length, 0);
  const it = r.updates.reduce((a, u) => a + u.changes.items.added.length, 0);
  const isOpen = ui.open[r.id] != null ? ui.open[r.id] : newest;
  const bans = r.bansNow || [];
  const banL = bans.map(b => `<span class="badge">${esc(b)}</span>`).join(' ');
  return `<details class="fmReg" id="fm-${esc(r.id)}" data-fm="${esc(r.id)}"${isOpen ? ' open' : ''}>
    <summary><span class="fmCaret"></span><span class="fmRegName">${esc(r.name)}</span>
      ${newest ? '<span class="badge fmNew" data-tip="The newest regulation in the game data">newest</span>' : ''}${MX.reg === r.id ? '<span class="badge" data-tip="The regulation Champions Meta\'s tournament numbers count right now">Meta\'s numbers</span>' : ''}
      <span class="spacer"></span><span class="dim small">${r.updates.length > 1 ? r.updates.length + ' updates · ' : ''}${fmDate(r.updates[0].date)}</span>
      <span class="fmSum">${r.updates[0].before ? `+${add} Pokémon${meg ? ` · +${meg} Megas` : ''}${it ? ` · +${it} items` : ''}` : `${last.roster} Pokémon`}</span></summary>
    <div class="fmRegBody">${r.updates.slice().reverse().map(u => fmUpdateHTML(H, r, u, ui)).join('')}
      ${bans.length ? fmFold(r.id + '|bans', `Banned in ${esc(r.id)}`, bans.length, `<div class="dim small fmNote">The game data now includes these, but ${esc(r.id)}'s rules leave them out (they arrived after it).</div><div class="fmBans">${banL}</div>`, ui.open[r.id + '|bans']) : ''}
    </div></details>`;
}
/* "When did it arrive?": every name in the history */
function fmSearch(H, q) {
  q = toId(q); if (q.length < 2) return [];
  const out = [];
  for (const r of H.regs) for (const u of r.updates) {
    const c = u.changes;
    const add = (kind, label, id) => { const x = fmN(H, kind, id); const n = x ? x.n : id; if (toId(n).includes(q)) out.push({ n, label, r, u, id, kind }); };
    for (const id of c.species.added) add('species', 'Pokémon', id);
    for (const id of c.megas.added) add('species', 'Mega', id);
    for (const id of c.items.added) add('items', 'Item', id);
    for (const id of c.moves.added) add('moves', 'Move', id);
    for (const id of c.abilities.added) add('abilities', 'Ability', id);
    for (const m of c.moves.changed) add('moves', 'Changed', m.id);
    for (const m of c.abilities.changed) add('abilities', 'Changed', m.id);
    for (const id of Object.values(c.code || {}).flat()) add(Object.keys(c.code).find(k => c.code[k].includes(id)), 'Changed', id);
  }
  return out.slice(0, 40);
}
function fmSearchHTML(H) {
  const ui = fmState(), L = fmSearch(H, ui.q);
  return !ui.q || toId(ui.q).length < 2 ? '<div class="dim small">Type a Pokémon, item, move or ability.</div>'
    : !L.length ? `<div class="dim small">Nothing called "${esc(ui.q)}" arrived or changed in an update. If it was there from launch, it is in M-A's starting roster.</div>`
    : `<div class="fmRows">${L.map(x => `<div class="fmRow hit" data-action="fmGo" data-reg="${esc(x.r.id)}"><b>${esc(x.n)}</b><span class="dim small">${x.label}</span><span class="spacer"></span><span class="small">${esc(x.r.id)} · ${esc(x.u.name)}</span></div>`).join('')}</div>`;
}
MX_RENDER.formats = () => {
  const H = fmData(), ui = fmState();
  if (!H || !H.regs) return '<div class="empty">No format history in this file.</div>';
  const regs = H.regs.slice().reverse();
  const steps = H.regs.flatMap(r => r.updates.map(u => ({ r, u })));
  const max = Math.max(...steps.map(s => s.u.roster));
  const growth = steps.map(s => `<div class="fmGrow" data-action="fmGo" data-reg="${esc(s.r.id)}" data-tip="${esc(s.r.name + ' · ' + s.u.name + ' · ' + fmDate(s.u.date))}"><span class="fmGrowL">${esc(s.r.id)}<small>${esc(s.u.name === s.r.name ? '' : s.u.name)}</small></span>${bar(s.u.roster, max)}<b>${s.u.roster}</b></div>`).join('');
  const side = `${panel('When did it arrive?', `<input class="input" type="search" placeholder="Garchomp, Assault Vest, Rock Slide…" value="${esc(ui.q)}" data-action="fmQ"><div id="fmHits">${fmSearchHTML(H)}</div>`, { cls: 'fmSearch' })}
    ${panel('The roster over time', `${growth}<div class="dim small fmNote">Pokémon you can use after each update, Megas counted as their own. Bars start at zero.</div>`, { cls: 'fmGrowth' })}
    ${panel('Where this comes from', `<div class="small">Showdown's Champions data (MIT), rebuilt from just before and just after each update and compared, so every line here is a change Showdown made for that update. Showdown's own fixes between updates are left out. Dates are when it reached Showdown.</div><div class="dim small" style="margin-top:6px">History built ${fmDate(H.built)}${MX_FORMATS_LIVE ? ' · fresh from the site' : ' · in this file'} · ${H.regs.length} regulations, ${steps.length} updates</div>`, { cls: 'fmSrc' })}`;
  const body = `<div class="fmGrid"><div class="fmMain">${regs.map((r, i) => fmRegHTML(H, r, i, ui)).join('')}</div><div class="fmSide">${side}</div></div>`;
  /* 3.6.0 - The owner, 2026-12-07: the regulation and update count sat alone above the page, pushing it down; it is now the last line of Where this comes from */
  return pageWrap(subnav('formats', ''), body);
};
MX_INPUT.fmQ = el => { fmState().q = el.value; const h = $('fmHits'); if (h) h.innerHTML = fmSearchHTML(fmData()); mxSave(); };
MX_ACT.fmGo = el => {
  const id = el.dataset.reg, ui = fmState(); ui.open[id] = true; mxSave();
  const d = document.getElementById('fm-' + id); if (!d) return;
  d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' });
};
/* folding is the reader's choice, kept between visits (the Ops Console's rule: nothing folds by itself) */
document.addEventListener('toggle', e => {
  const d = e.target; if (!d || !d.matches || !d.matches('details[data-fm]')) return;
  fmState().open[d.dataset.fm] = d.open; mxSave();
}, true);
/* on the site, the newest history from the data pack (a new regulation without a new Meta) */
(async () => {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    const r = await fetch(new URL('data/formats-history.json', location.href.replace(/\/meta[^/]*$/, '/')).href, { cache: 'no-cache' });
    if (!r.ok) return;
    const j = await r.json();
    if (j && j.kind === 'champions-format-history' && j.regs && (!MX_FORMATS || j.built >= MX_FORMATS.built)) { MX_FORMATS_LIVE = j; if (S.page === 'formats') render(); }
  } catch (e) { }
})();
