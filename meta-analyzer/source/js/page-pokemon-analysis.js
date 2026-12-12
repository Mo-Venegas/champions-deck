/* ===== 2.0.0: the Pokémon page's analysis =====
   The owner, 2026-10-25: "a way to like more analyze a Pokemon seeing what its popular sets and stats are,
   gauging stats against things it threatens and its own threats, common teammates and teammates that
   crash and a visual of what teammates and typings for teammates and moves help its gaps".
   2.2.0: each function returns its parts, one per panel tab, so the six panels sit on one screen. */

/* ---- Profile: why it is good, its stats, its speed ---- */
function pkProfileParts(id, form, a) {
  const scope = mxScope(), why = mxWhy(id, scope), pw = mxPower(scope).by[id], s = mxSp(form);
  const reasons = why.map(r => `<div class="why ${r.good > 0 ? 'up' : r.good < 0 ? 'down' : ''}"${r.tip ? ` data-tip="${esc(r.tip)}"` : ''}><i>${r.good > 0 ? '▲' : r.good < 0 ? '▼' : '•'}</i><span>${esc(r.text)}</span></div>`).join('');
  const part = (label, v, tip) => `<div class="pwRow" data-tip="${esc(tip)}"><span>${label}</span>${bar(v, 1, v >= .75 ? 'gold' : '')}<b>${Math.round(v * 100)}</b></div>`;
  const paper = pw ? `<div class="paper"><div class="paperHead"><b>${Math.round(pw.score * 100)}</b><span>on paper<br><span class="dim">of 100, against this meta</span></span></div>
      ${part('Stats', pw.bstP, `Stat total ${pw.bst}${pw.f !== id ? ' (' + formName(pw.f) + ')' : ''}: higher than ${pct(pw.bstP, 0)} of the legal Pokémon`)}
      ${part('Speed', pw.speP, `At most Speed it outspeeds ${pct(pw.speP, 0)} of the meta's usual speeds`)}
      ${part('Typing', pw.takeP, `The meta's attacks average ×${pw.take.toFixed(2)} on its typing: better than ${pct(pw.takeP, 0)} of Pokémon`)}
      ${part('STAB reach', pw.hitP, `Its own types hit ${pct(pw.hit, 0)} of the meta super-effectively`)}</div>` : '';
  /* base stats against the legal pool */
  const pool = mxBaseSpecies().map(x => mxSp(x).s);
  const L = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
  const stats = s.s.map((v, i) => { const p = pool.filter(q => q[i] < v).length / pool.length;
    return `<div class="statRow" data-tip="${L[i]} ${v}: higher than ${pct(p, 0)} of legal Pokémon · level 50: ${calcStat(v, 0, i === 0)}–${calcStat(v, 32, i === 0)}">${'<span>' + L[i] + '</span>'}<b>${v}</b>${bar(v, 180, v >= 110 ? 'gold' : '')}<span class="dim">${Math.round(p * 100)}%</span></div>`; }).join('');
  const g = mxDefGroups(form, mxUsualAbility(form, a));
  const defRow = (k, label, cls) => g[k].length ? `<div class="defRow ${cls}"><span class="dl">${label}</span><span class="chips">${g[k].map(t => typeBadge(t, true)).join('')}</span></div>` : '';
  const good = why.filter(r => r.good > 0).length >= why.filter(r => r.good < 0).length;
  return {
    whyTitle: good ? 'Why it\'s good' : 'Where it struggles',
    why: `<div class="whyList">${reasons || '<span class="dim small">Not enough data in scope.</span>'}</div>${paper}`,
    stats: `<div class="sec"><div class="secHead">Base stats · ${s.s.reduce((x, y) => x + y, 0)}<span class="dim">% = higher than that share of legal Pokémon</span></div>${stats}</div>
      <div class="sec"><div class="secHead">Taking hits</div>${defRow(4, '4×', 'bad')}${defRow(2, '2×', 'bad')}${defRow(.5, '½×', 'good')}${defRow(.25, '¼×', 'good')}${defRow(0, 'Immune', 'imm')}</div>
      <div class="sec"><div class="secHead">Abilities</div><div class="chips">${s.ab.map(x => `<span class="badge" data-tip="${esc((MX.dex.abilities[toId(x)] || {}).d || '')}">${esc(x)}</span>`).join('')}</div></div>`,
    speed: `<div class="dim small" style="margin-bottom:6px" data-tip="The meta's 80 most-used Pokémon at their usual Speed: most common nature, Speed points of their top in-game spread. Level 50.">The meta's usual speeds around it, level 50 ⓘ</div><div class="lines">${speedNeighbours(id, form)}</div>
      <div class="dim small" style="margin-top:6px">Tailwind doubles everyone on its side; under Trick Room the slowest move first.</div>`,
  };
}

/* ---- Matchups: what it threatens, what threatens it ---- */
function koTile(x, which) {
  const r = which === 'mine' ? x.mine : x.theirs, u = x.u;
  const sp = x.faster > 0 ? '<span class="spd up" data-tip="Faster at their usual Speeds">▲</span>' : x.faster < 0 ? '<span class="spd down" data-tip="Slower at their usual Speeds">▼</span>' : '<span class="spd" data-tip="Speed tie">=</span>';
  const lo = Math.min(100, Math.round(r.lo * 100)), hi = Math.min(100, Math.round(r.hi * 100));
  return `<div class="koTile ${r.lo >= 1 ? 'ko1' : r.lo >= .5 ? 'ko2' : ''}" data-action="mon" data-id="${esc(u.id)}" data-tip="${esc(`${which === 'mine' ? 'Its ' + mxMoveName(r.mv) + ' into ' + formName(u.form) : formName(u.form) + '’s ' + mxMoveName(r.mv) + ' into it'}: ${lo}–${hi}% (×${r.eff}${r.spread ? ', spread' : ''}). ${mxKoLabel(r)}. On ${pct(u.w, 0)} of teams.`)}">
    ${spriteImg(u.form)}<span class="koL">${mxKoLabel(r).replace(' at most', '')}</span><span class="koBar"><i style="left:${lo}%;width:${Math.max(2, hi - lo)}%"></i></span>${sp}</div>`;
}
function pkMatchupsParts(id, form) {
  const scope = mxScope(), mu = mxMatchups(id, scope, form); if (!mu) return null;
  const me = mu.me;
  const head = `<div class="muHead"><span class="muStat" data-tip="Usage-weighted share of the 40 most used it 2HKOs at typical bulk (halfway between none and full)">Threatens <b>${pct(mu.threatenShare, 0)}</b></span><span class="muStat" data-tip="Usage-weighted share of the 40 most used that 2HKO it at typical bulk">Threatened by <b>${pct(mu.threatenedShare, 0)}</b></span><span class="muStat">Outspeeds <b>${pct(mu.outspeeds, 0)}</b></span></div>`;
  const note = `<div class="dim small muNote">${esc(formName(me.form))} with ${me.attacks.map(m => moveChip(mxMoveName(m))).join(' ') || 'no known attacks'} · rough: full offence; bars run from full bulk to none; no items, field or most abilities · ▲ faster ▼ slower</div>`;
  const grid = (list, which) => list.length ? `<div class="koGrid">${list.slice(0, 24).map(x => koTile(x, which)).join('')}</div>` : '<div class="dim small">Nothing in the top 40.</div>';
  return { head, mine: note + grid(mu.threatens, 'mine'), theirs: note + grid(mu.threatened, 'theirs') };
}

/* ---- Teammates: who works with it, against expectation ---- */
function pkTeammatesParts(id, a) {
  if (!a) return null;
  const scope = mxScope(), syn = mxSynergy(id, scope), me = mxUsual(id, scope);
  const row = x => { const u = mxUsual(x.id, scope), sw = mxSharedWeak(me, u);
    return `<div class="synRow" data-action="mon" data-id="${esc(x.id)}" data-tip="${esc(`Together on ${num(x.n)} teams (${pct(x.share, 0)} of its teams); they won ${pct(x.wr, 0)} of ${num(x.games)} matches, against ${pct(x.exp, 0)} expected from each one's own record${x.sure ? ' (95% sure)' : ' (could be chance)'}${sw.length ? '. Both weak to ' + sw.join(', ') : ''}`)}">
      ${spriteImg(u.form)}<span class="sn">${esc(formName(u.form))}</span>${sw.length ? `<span class="swk" data-tip="Both weak to ${esc(sw.join(', '))}">${sw.slice(0, 2).map(t => typeBadge(t, true)).join('')}</span>` : '<span></span>'}<span class="dim small">${pct(x.share, 0)}</span><b class="${x.d > 0 ? 'good' : 'bad'} ${x.sure ? '' : 'faint'}">${x.d > 0 ? '+' : ''}${(x.d * 100).toFixed(1)}</b></div>`; };
  const list = l => `<div class="lines">${l.map(row).join('')}</div>`;
  const works = syn.filter(x => x.d > .01).sort((p, q) => q.up - p.up).slice(0, 16);
  const clash = syn.filter(x => x.d < -.01).sort((p, q) => q.down - p.down).slice(0, 16);
  const common = syn.slice().sort((p, q) => q.n - p.n).slice(0, 16);
  return {
    works: works.length ? list(works) : '<div class="dim small">No pair stands out.</div>',
    clash: clash.length ? list(clash) : '<div class="dim small">No pair stands out.</div>',
    common: common.length ? list(common) : '<div class="dim small">Too few matches.</div>',
  };
}

/* ---- Gaps & fixes ---- */
function pkGapsParts(id, form) {
  const scope = mxScope(), g = mxGaps(id, scope, form); if (!g) return null;
  const maxW = Math.max(...g.weak.map(x => x.w), .01);
  const weak = g.weak.map(x => `<div class="gapRow" data-tip="${esc(`${x.T} hits it ×${x.m}; ${pct(x.w, 0)} of the meta's attacking is ${x.T}`)}">${typeBadge(x.T, true)}<b class="bad">${x.m}×</b>${bar(x.w, maxW)}<span class="dim small">${pct(x.w, 0)}</span></div>`).join('');
  const typ = g.typings.map(x => `<div class="fixRow">${x.types.map(t => typeBadge(t, true)).join('')}<span class="fixIds">${x.ids.map(i => spriteImg(i)).join('')}</span>${x.partner ? '<span class="badge accent" data-tip="Already one of its common partners">partner</span>' : ''}${bar(x.cover)}<b data-tip="${esc('Resists or ignores ' + x.covers.map(c => c.T).join(', '))}">${pct(x.cover, 0)}</b></div>`).join('');
  const mv = g.moves.map(x => `<div class="fixRow">${moveChip(mxMoveName(x.m))}<span class="fixIds">${x.hit.slice(0, 5).map(i => spriteImg(i)).join('')}</span>${bar(x.share)}<b data-tip="Share of what its usual attacks can't hit super-effectively that this would">${pct(x.share, 0)}</b></div>`).join('');
  return {
    weak: `<div class="sec"><div class="secHead bad">Weak to<span class="dim">bar: how much of the meta attacks with it</span></div><div class="lines">${weak || '<span class="dim small">No weaknesses.</span>'}</div></div>`,
    typings: `<div class="sec"><div class="secHead good">Teammate typings that take those hits<span class="dim">share of that weak attacking they resist or ignore</span></div><div class="lines">${typ || '<span class="dim small">—</span>'}</div></div>`,
    moves: `<div class="sec"><div class="secHead">Its usual attacks hit ${pct(g.coverHit, 0)} of the meta super-effectively. They don't hit:</div><div class="sprRow">${g.walls.slice(0, 20).map(x => spriteImg(x.u.form, '', formName(x.u.form) + ' · on ' + pct(x.u.w, 0) + ' of teams')).join('')}</div></div>
      <div class="sec"><div class="secHead good">Moves it can learn that would</div><div class="lines">${mv || '<span class="dim small">No learnable attack adds much.</span>'}</div></div>`,
  };
}
