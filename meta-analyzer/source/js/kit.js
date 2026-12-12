/* ===== 1.3.0: pieces shared by every page, after Champions Deck's =====
   The filter box (a search, then a Filters drawer with the type grid and And/Or), the type map
   (Champions Deck's type constellation, read against a group of teams), its focus panel, the full
   type chart, and the strategy families. */

/* ---- filter box ----
   State lives on S[p]: q, types, tmode, and whatever the page adds (sort, src...). opts.groups are
   [label, html] pairs placed in the drawer; opts.side is html beside the Filters button. */
const MX_FOPEN = {};
/* And holds two types at most (a dual type); switching from Or keeps the last two picked. */
function fTypes(p) { const a = (S[p].types || []).filter(t => TYPES.includes(t)); return S[p].tmode === 'or' ? a : a.slice(-2); }
function fTypeOK(types, p) {
  const picks = fTypes(p); if (!picks.length) return true;
  return S[p].tmode === 'or' ? picks.some(t => types.includes(t)) : picks.every(t => types.includes(t));
}
function fbox(p, opts = {}) {
  const f = S[p], picks = fTypes(p);
  const summary = [picks.length ? picks.join(f.tmode === 'or' ? ' or ' : ' + ') : '', ...(opts.summary || [])].filter(Boolean).join(' · ') || 'none';
  const groups = (opts.groups || []).map(([label, html]) => `<div class="fGroup"><div class="fGroupHead">${label}</div>${html}</div>`).join('');
  const typeGroup = opts.types === false ? '' : `<div class="fGroup"><div class="fGroupHead">Type <span class="dim">${f.tmode === 'or' ? 'any of up to 3' : 'both of up to 2'}</span>${seg(p + '.tmode', f.tmode || 'and', [['and', 'And', 'Two picks: a dual type with both'], ['or', 'Or', 'Up to three picks: any of them']], 'sm')}</div>
      <div class="typePickGrid">${TYPES.map(t => `<button class="typePick ${picks.includes(t) ? 'on' : ''}" style="--tc:${C[t]}" data-action="fType" data-p="${p}" data-type="${t}"><span>${I[t]}</span>${t}</button>`).join('')}</div></div>`;
  return `<div class="fbox">${opts.search === false ? '' : `<input type="search" placeholder="${esc(opts.search || 'Search')}" value="${esc(f.q || '')}" data-action="search" data-path="${p}.q">`}
    <details class="fdrawer" data-p="${p}" ${MX_FOPEN[p] ? 'open' : ''}><summary>Filters <span class="fsum">${esc(summary)}</span></summary>
      <div class="fpanel">${typeGroup}${groups}<div class="fFoot"><span class="dim small">Filter first, then sort.</span><button class="btn tiny" data-action="fReset" data-p="${p}">Reset</button></div></div></details>${opts.side || ''}</div>`;
}
MX_ACT.fType = el => {
  const p = el.dataset.p, t = el.dataset.type, f = S[p], a = fTypes(p);
  f.types = a.includes(t) ? a.filter(x => x !== t) : [...a, t].slice(f.tmode === 'or' ? -3 : -2);
  render();
};
MX_ACT.fReset = el => { const p = el.dataset.p, d = MX_FDEFAULT[p] || {}; Object.assign(S[p], { q: '', types: [], tmode: 'and' }, d); render(); };
/* What Reset puts back, per page. */
const MX_FDEFAULT = { tr: { src: 'all', min: 32 }, meta: { sort: 'usage' }, pk: { sort: 'usage', added: '' }, tm: { sort: 'place' }, gm: { team: '', res: '', fmt: 'doubles' } };
document.addEventListener('toggle', e => { const d = e.target; if (d.classList && d.classList.contains('fdrawer')) { MX_FOPEN[d.dataset.p] = d.open; if (d.open) fFit(d); } }, true);
/* 2.1.0: a filter box near the right edge opens its drawer leftward, inside the window. */
function fFit(d) {
  const f = d.querySelector('.fpanel'); if (!f) return; f.style.left = '';
  const over = CDTheme.rect(f).right - (CDTheme.vw() - 16);
  if (over > 0) f.style.left = -over + 'px';
}
/* A click outside an open drawer closes it, as a popover would. */
document.addEventListener('mousedown', e => {
  if (e.target.closest && e.target.closest('.fdrawer')) return;
  document.querySelectorAll('details.fdrawer[open]').forEach(d => { d.open = false; MX_FOPEN[d.dataset.p] = false; });
});

/* ---- the type map ----
   Champions Deck's constellation (Pool Lens), same colours both ways:
   green  = the picked type hits that type super-effectively       (out)
   black  = the picked type does nothing to it                      (out)
   red    = that type hits the picked type super-effectively        (in)
   white  = that type does nothing to the picked type               (in)
   yellow = the picked type resists it                              (in)
   Each node also carries the group's two numbers: green badge, how much of the group an attack of
   that type hits super-effectively; red badge, how much of the group's attacking is
   super-effective on a Pokémon of that type. */
function mxOval(w = 760, h = 430) { const cx = w / 2, cy = h / 2 + 4, rx = w * .39, ry = h * .4; return TYPES.map((t, i) => ({ t, x: cx + Math.cos(i / TYPES.length * Math.PI * 2 - Math.PI / 2) * rx, y: cy + Math.sin(i / TYPES.length * Math.PI * 2 - Math.PI / 2) * ry })); }
function mxMapStats(G) {
  const out = {};
  for (const T of TYPES) {
    const p = G.prof[T] || {};
    let threat = 0; for (const [a, w] of Object.entries(G.atk)) if (mult(a, [T]) >= 2) threat += w;
    out[T] = { hit: (p.x2 || 0) + (p.x4 || 0), threat };
  }
  return out;
}
function typeMap(p, stats, opts = {}) {
  const f = S[p], sel = TYPES.includes(f.ty) ? f.ty : '', sel2 = sel && TYPES.includes(f.ty2) && f.ty2 !== sel ? f.ty2 : '';
  const pts = mxOval(), at = t => pts.find(q => q.t === t);
  const rays = (src, dash) => {
    const a = at(src);
    const seg = (q, col, sw, op, side) => { const dx = q.x - a.x, dy = q.y - a.y, L = Math.hypot(dx, dy) || 1, ox = -dy / L * side * 3, oy = dx / L * side * 3; return `<line x1="${(a.x + ox).toFixed(1)}" y1="${(a.y + oy).toFixed(1)}" x2="${(q.x + ox).toFixed(1)}" y2="${(q.y + oy).toFixed(1)}" stroke="${col}" stroke-width="${sw}" opacity="${op}" stroke-linecap="round"${dash ? ' stroke-dasharray="7 5"' : ''}/>`; };
    const tg = pts.filter(q => q.t !== src && !(sel2 && q.t === (src === sel ? sel2 : sel)));
    return tg.map(q => { const v = mult(q.t, [src]); return v > 1 ? seg(q, '#f0656b', 2.6, .85, 1) : v === 0 ? seg(q, '#ffffff', 2.4, .9, 1) : v < 1 ? seg(q, '#e3b341', 1.6, .5, 1) : ''; }).join('')
      + tg.map(q => { const v = mult(src, [q.t]); return v > 1 ? seg(q, '#5bd47b', 2.6, .85, -1) : v === 0 ? seg(q, '#05070b', 2.8, .95, -1) : ''; }).join('');
  };
  const lines = sel ? rays(sel, false) + (sel2 ? rays(sel2, true) : '') : '';
  const maxH = Math.max(...TYPES.map(t => stats[t].hit), .01), maxT = Math.max(...TYPES.map(t => stats[t].threat), .01);
  /* 3.5.0: on the oval's left and right ends the nodes sit close above each other and a name under a node ran into
     the next node (Dragon over Ghost, Electric over Grass), so names there go outside, beside the node. */
  const lab = (q, r, hi) => { const side = Math.abs(q.x - 380) > 760 * .39 * .75 ? Math.sign(q.x - 380) : 0;
    return `<text x="${(side ? q.x + side * (r + 6) : q.x).toFixed(1)}" y="${(side ? q.y + 5 : q.y + r + 15).toFixed(1)}" text-anchor="${side > 0 ? 'start' : side < 0 ? 'end' : 'middle'}" fill="${hi ? '#fff' : '#c4d3e3'}" font-size="13" font-weight="800">${q.t}</text>`; };
  const nodes = pts.map(q => {
    const s = stats[q.t], on = q.t === sel, alt = q.t === sel2;
    const good = s.hit / maxH, bad = s.threat / maxT;
    const halo = good >= .6 && good - bad > .15 ? '#5bd47b' : bad >= .6 && bad - good > .15 ? '#f0656b' : null;
    const x = q.x.toFixed(1), y = q.y.toFixed(1), r = on ? 25 : alt ? 23 : 21;
    const badge = (dx, val, col, bg) => val >= .005 ? `<g><rect x="${(q.x + dx - 17).toFixed(1)}" y="${(q.y - 36).toFixed(1)}" width="34" height="17" rx="8.5" fill="${bg}" stroke="${col}" stroke-width="1.2"/><text x="${(q.x + dx).toFixed(1)}" y="${(q.y - 23.6).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="11.5" font-weight="900">${Math.round(val * 100)}</text></g>` : '';
    return `<g class="mapNode${on ? ' on' : ''}${alt ? ' alt' : ''}" data-action="mapType" data-p="${p}" data-type="${q.t}" data-tip="<b>${q.t}</b><br>Attacking with it: super-effective on <b>${pct(s.hit, 0)}</b> of ${esc(opts.who || 'them')}<br>Defending as it: <b>${pct(s.threat, 0)}</b> of their attacking is super-effective">
      ${halo ? `<circle cx="${x}" cy="${y}" r="${r + 9}" fill="${halo}" opacity=".16"/>` : ''}
      ${on || alt ? `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="none" stroke="#fff" stroke-width="${on ? 2.5 : 1.8}"${alt ? ' stroke-dasharray="4 3" opacity=".7"' : ''}/>` : ''}
      <circle cx="${x}" cy="${y}" r="${r}" fill="${C[q.t]}" stroke="${halo || 'rgba(255,255,255,.2)'}" stroke-width="${halo ? 2.4 : 1}"/>
      <text x="${x}" y="${(q.y + 5).toFixed(1)}" text-anchor="middle" fill="#0a0f16" font-size="15" font-weight="900">${I[q.t]}</text>
      ${lab(q, r, on || alt)}
      ${badge(19, s.hit, '#5bd47b', '#0d1a12')}${badge(-19, s.threat, '#f0656b', '#1d0f11')}</g>`;
  }).join('');
  const legend = `<div class="mapLegend"><span><i style="background:#5bd47b"></i>% of ${esc(opts.who || 'them')} it hits super-effectively</span><span><i style="background:#f0656b"></i>% of their attacking that hits it super-effectively</span>${sel ? '<span class="dim">lines: green it hits · red hits it · yellow it resists · white/black no effect</span>' : '<span class="dim">click a type, then a second to pair them</span>'}</div>`;
  return `<div class="typeMapBox"><svg class="typeMap" viewBox="0 0 760 430" preserveAspectRatio="xMidYMid meet">${lines}${nodes}</svg>${legend}</div>`;
}
/* Champions Deck's rule: the first click picks, a second type pairs, clicking a pick drops it. */
MX_ACT.mapType = el => {
  const f = S[el.dataset.p], t = el.dataset.type;
  if (f.ty === t) { f.ty = f.ty2 || ''; f.ty2 = ''; }
  else if (f.ty2 === t) f.ty2 = '';
  else if (!f.ty) f.ty = t;
  else f.ty2 = t;
  render();
};

/* The group's distinct battling forms, most common first. */
function mxGroupForms(G) {
  if (G._forms) return G._forms;
  const by = new Map();
  for (const b of G.B) {
    const k = b.form;
    let x = by.get(k); if (!x) { x = { id: k, n: 0, b, atk: new Set() }; by.set(k, x); }
    x.n++;
    const weather = (b.team && b.team.facets && b.team.facets.weather[0]) || null;
    for (const mv of b.mv) { const d = MX.dex.moves[mv]; if (d && d.c !== 'X' && d.bp) x.atk.add(mxMoveType(mv, b, weather)); }
  }
  for (const x of by.values()) if (!x.atk.size) for (const t of x.b.types) x.atk.add(t);
  return (G._forms = [...by.values()].sort((a, b) => b.n - a.n));
}
/* What a picked typing does to the group and what the group does to it. */
function typeFocus(G, types, opts = {}) {
  if (!types.length) {
    const st = mxMapStats(G);
    const bestA = TYPES.slice().sort((a, b) => st[b].hit - st[a].hit).slice(0, 5), bestD = TYPES.slice().sort((a, b) => st[a].threat - st[b].threat).slice(0, 5);
    return `<div class="focusGrid"><div><div class="minilabel good">Best types to attack with</div>${bestA.map(t => `<div class="comboRow">${typeBadge(t, true)}${bar(st[t].hit)}<b>${pct(st[t].hit, 0)}</b></div>`).join('')}</div>
      <div><div class="minilabel good">Safest types to be</div>${bestD.map(t => `<div class="comboRow">${typeBadge(t, true)}${bar(st[t].threat, Math.max(...TYPES.map(x => st[x].threat)), 'gold')}<b>${pct(st[t].threat, 0)}</b></div>`).join('')}</div></div>`;
  }
  const forms = mxGroupForms(G), N = G.B.length || 1;
  const hitBy = x => Math.max(...types.map(T => mxDefMult(T, x.b.types, x.b.ab, x.b.it, true)));
  const hits = forms.filter(x => hitBy(x) >= 2), walls = forms.filter(x => hitBy(x) <= .5);
  const threats = forms.filter(x => [...x.atk].some(a => mult(a, types) >= 2));
  const share = list => list.reduce((s, x) => s + x.n, 0) / N;
  const mons = (list, n) => `<div class="sprRow">${list.slice(0, n).map(x => `<span class="sprCell" data-tip="${esc(formName(x.id))} · ${pct(x.n / N, 1)} of ${esc(opts.who || 'them')}">${spriteImg(x.id)}</span>`).join('') || '<span class="dim small">none</span>'}</div>`;
  const holders = Object.entries(MX.dex.species).filter(([id, s]) => !s.tf && s.t.length === types.length && types.every(t => s.t.includes(t))).map(([id]) => id);
  const g = { 4: [], 2: [], .5: [], 0: [] };
  for (const T of TYPES) { const m = mult(T, types); if (m === 0) g[0].push(T); else if (m >= 4) g[4].push(T); else if (m >= 2) g[2].push(T); else if (m < 1) g[.5].push(T); }
  const lbl = types.join(' / ');
  return `<div class="focusGrid">
    <div><div class="minilabel good">${esc(lbl)} attacks hit <b>${pct(share(hits), 0)}</b></div>${mons(hits, 14)}
      <div class="minilabel bad" style="margin-top:8px">Walled by <b>${pct(share(walls), 0)}</b></div>${mons(walls, 10)}</div>
    <div><div class="minilabel bad">${types.length > 1 ? 'A ' + esc(lbl) + ' Pokémon' : 'Being ' + esc(lbl)}: threatened by <b>${pct(share(threats), 0)}</b></div>${mons(threats, 14)}
      <div class="defLine">${g[4].map(t => typeBadge(t, true) + '<b class="bad tiny">4×</b>').join('')}${g[2].map(t => typeBadge(t, true)).join('')}${g[0].length ? '<span class="dim tiny">immune</span>' + g[0].map(t => typeBadge(t, true)).join('') : ''}</div>
      ${holders.length ? `<div class="minilabel" style="margin-top:8px">Pokémon with this typing</div><div class="sprRow">${holders.slice(0, 10).map(id => spriteImg(id)).join('')}</div>` : ''}</div></div>`;
}

/* ---- the full type chart, Champions Deck's (Pool Lens) styling ---- */
function typeChartFull(hl = []) {
  const cell = (a, d) => { const v = mult(a, [d]); return `<td class="${v === 2 ? 'x2' : v === .5 ? 'x05' : v === 0 ? 'x0' : 'x1'}${hl.includes(a) || hl.includes(d) ? ' hl' : ''}" data-tip="${a} into ${d}: ×${v}">${v === 2 ? '2×' : v === .5 ? '½' : v === 0 ? '0' : '·'}</td>`; };
  return `<div class="typeMatrixFull"><table><thead><tr><th class="corner">Atk ↓ Def →</th>${TYPES.map(t => `<th class="defHead" style="--hc:${C[t]}" data-tip="${t}">${I[t]}<br>${t.slice(0, 3)}</th>`).join('')}</tr></thead>
    <tbody>${TYPES.map(a => `<tr><th class="rowHead" style="--rc:${C[a]}">${I[a]} ${a}</th>${TYPES.map(d => cell(a, d)).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ---- strategy families ----
   big: the Meta page's cards (setters as tiles); otherwise compact rows for the Teams list. */
function famSetters(a, n = 5) {
  const src = Object.keys(a.setters).length ? a.setters : a.mons;
  return topEntries(src, n, a.n);
}
function familiesHTML(A, { big = false, cur = '', list = false } = {}) {
  const out = MX_FAMILIES.map(F => {
    const fa = A.fam[F.id]; if (!fa) return '';
    const subs = F.keys.map(k => A.facet[k]).filter(Boolean).sort((a, b) => b.n - a.n);
    const rows = subs.map(a => {
      const label = mxStrategyLabel(a.key), setters = famSetters(a, big ? 5 : 3), isSet = Object.keys(a.setters).length > 0;
      const withs = topEntries(a.with, 2, a.n).filter(x => x[2] >= .12);
      if (!big) return `<div class="srow sub ${cur === a.key ? 'on' : ''}" data-action="tmStrat" data-key="${esc(a.key)}"><span class="six sm">${setters.map(([id]) => spriteImg(id)).join('')}</span><span class="sl">${esc(label)}</span>${chip(pct(a.share, 0))}</div>`;
      return `<div class="famSub" data-action="strategy" data-key="${esc(a.key)}">
        <div class="fsTop"><b>${esc(label)}</b>${chip(pct(a.share, 0), { tip: `${num(a.n)} teams` })}${wrBadge(a.w, a.games)}${pinBtn('strat', a.key)}</div>
        <div class="fsSet"><span class="tiny dim">${isSet ? 'set by' : 'built on'}</span>${setters.map(([id, n, p]) => `<span class="setter" data-tip="${esc(formName(id))}: ${isSet ? 'sets it on' : 'on'} ${pct(p, 0)} of these teams">${spriteImg(id)}<i>${pct(p, 0)}</i></span>`).join('')}</div>
        ${withs.length ? `<div class="fsWith">${withs.map(([k, n, p]) => `<span class="withChip" data-action="strategy" data-key="${esc(k)}" data-tip="${pct(p, 0)} of ${esc(label)} teams also play ${esc(mxStrategyLabel(k))}">+ ${esc(mxStrategyLabel(k))} <b>${pct(p, 0)}</b></span>`).join('')}</div>` : ''}</div>`;
    }).join('');
    const head = `<div class="famHead" data-tip="${esc(F.tip)}"><span class="famGlyph">${F.glyph}</span><b>${F.label}</b>${big ? bar(fa.share, 1) : ''}<span class="famPct">${pct(fa.share, 0)}</span>${big ? wrBadge(fa.w, fa.games) : ''}</div>`;
    return `<div class="fam ${big ? 'big' : ''}">${head}<div class="famBody">${rows}</div></div>`;
  });
  return list ? out.filter(Boolean) : out.join('');
}

