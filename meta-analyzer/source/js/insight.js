/* ===== 2.0.0: insight — what makes a Pokémon good, from the data, in reasons =====
   The methods are on *Design research* (Champions Meta book): popularity kept apart from
   performance; top-cut conversion; teammates scored against what each does alone; reasons rather
   than opaque scores; matchup reads that state their assumptions. Nothing here draws. */

/* ---- natures: index of the raised and lowered stat (1 Atk, 2 Def, 3 SpA, 4 SpD, 5 Spe) ---- */
const MX_NAT = { lonely: [1, 2], brave: [1, 5], adamant: [1, 3], naughty: [1, 4], bold: [2, 1], relaxed: [2, 5], impish: [2, 3], lax: [2, 4], timid: [5, 1], hasty: [5, 2], jolly: [5, 3], naive: [5, 4], modest: [3, 1], mild: [3, 2], quiet: [3, 5], rash: [3, 4], calm: [4, 1], gentle: [4, 2], sassy: [4, 5], careful: [4, 3] };
function mxNatMult(nature, i) { const n = MX_NAT[toId(nature)]; return !n ? 1 : n[0] === i ? 1.1 : n[1] === i ? .9 : 1; }

/* ---- a species as it is usually run in the scope ---- */
function mxUsual(id, scope = mxScope()) {
  return mxMemoGet('usual|' + id + '|' + scope.key, () => {
    const a = mxAgg(scope).sp[id], s = mxSp(id); if (!s) return null;
    const top = a ? topEntries(a.megas, 1, a.n)[0] : null;
    const form = top && top[2] >= .5 ? top[0] : id, fs = mxSp(form);
    const cbd = mxCbd(id), sd = mxSmogon(form) || mxSmogon(id);
    let moves = a && a.open ? topEntries(a.moves, 8, a.open).map(([n, v, p]) => [toId(n), p]) : [];
    if (!moves.length && cbd) moves = cbd.moves.map(([n, p]) => [toId(n), p / 100]);
    if (!moves.length && sd) moves = sd.moves.map(([n, p]) => [n, p / 100]);
    const nature = a && a.open ? (topEntries(a.natures, 1)[0] || [''])[0] : cbd ? (cbd.natures[0] || [''])[0] : '';
    const item = fs.mg ? fs.stone : a && a.open ? (topEntries(a.items, 1)[0] || [''])[0] : cbd ? (cbd.items[0] || [''])[0] : '';
    const ability = fs.mg ? fs.ab[0] : a && a.open ? (topEntries(a.abilities, 1)[0] || [''])[0] : cbd ? (cbd.abilities[0] || [''])[0] : s.ab[0];
    const spSp = cbd && cbd.spreads && cbd.spreads[0] ? cbd.spreads[0][0][5] : 32;
    const attacks = moves.filter(([m]) => { const d = MX.dex.moves[m]; return d && d.c !== 'X' && d.bp; }).slice(0, 4).map(([m]) => m);
    const u = { id, form, a, nature, item, ability, ab: [toId(ability)].filter(Boolean), moves: moves.map(x => x[0]), attacks, types: fs.t, spSp };
    u.spe = Math.floor(Math.floor(calcStat(fs.s[5], spSp, false) * mxNatMult(nature, 5)) * (toId(item) === 'choicescarf' ? 1.5 : 1));
    return u;
  });
}
/* The meta to read against: the most-used species in scope, as usually run, weighted by use. */
function mxField(scope = mxScope(), n = 40) {
  return mxMemoGet('field|' + n + '|' + scope.key, () => mxAgg(scope).list.slice(0, n).map(a => ({ ...mxUsual(a.id, scope), w: a.usage })).filter(u => u.form));
}

/* ---- rough damage (Champions: level 50, Stat Points 0–32) ----
   Attacker: full offence (32 points) and its usual nature. Defender: from no bulk investment
   (the high end) to 32 HP and 32 in the hit stat with a raising nature (the low end). Items,
   abilities other than immunities and STAB-changers, weather and terrain are left out, and
   the reads say so. */
function mxDamage(att, def, mv) {
  const d = MX.dex.moves[mv]; if (!d || d.c === 'X' || !d.bp) return null;
  const as = mxSp(att.form), ds = mxSp(def.form), phys = d.c === 'P';
  const ai = phys ? 1 : 3, di = phys ? 2 : 4;
  const b = { form: att.form, types: as.t, ab: att.ab, it: toId(att.item), mv: [mv] };
  const t = mxMoveType(mv, b, null);
  const eff = mxDefMult(t, ds.t, def.ab, '', true);
  if (!eff) return { mv, t, eff: 0, lo: 0, hi: 0, mid: 0 };
  const A = Math.floor(calcStat(as.s[ai], 32, false) * mxNatMult(att.nature, ai));
  const stab = as.t.includes(t) ? (att.ab.includes('adaptability') ? 2 : 1.5) : 1;
  const spread = MX_SPREAD_TARGETS[d.tg] ? .75 : 1;
  const raw = D => (Math.floor(Math.floor(22 * d.bp * A / D) / 50) + 2) * spread * stab * eff;
  const D0 = calcStat(ds.s[di], 0, false), D1 = Math.floor(calcStat(ds.s[di], 32, false) * 1.1);
  const H0 = calcStat(ds.s[0], 0, true), H1 = calcStat(ds.s[0], 32, true);
  const hi = raw(D0) / H0, lo = raw(D1) * .85 / H1;
  return { mv, t, eff, hi, lo, mid: (hi + lo) / 2, spread: spread < 1 };   /* mid: a typical defender, halfway between no and full bulk */
}
function mxBestHit(att, def) {
  let best = null;
  for (const mv of att.attacks) { const r = mxDamage(att, def, mv); if (r && (!best || r.hi > best.hi)) best = r; }
  return best;
}
function mxKoLabel(r) { if (!r || !r.hi) return 'nothing'; if (r.lo >= 1) return 'OHKO'; if (r.hi >= 1) return 'can OHKO'; if (r.lo >= .5) return '2HKO'; if (r.hi >= .5) return 'can 2HKO'; return Math.round(r.hi * 100) + '% at most'; }

/* ---- what it threatens and what threatens it, against the field ---- */
function mxMatchups(id, scope = mxScope(), form) {
  return mxMemoGet('mu2|' + id + '|' + (form || '') + '|' + scope.key, () => {
    let me = mxUsual(id, scope); if (!me) return null;
    if (form && form !== me.form) { const fs = mxSp(form); me = { ...me, form, types: fs.t, ab: fs.mg ? [toId(fs.ab[0])] : me.ab, spe: Math.floor(calcStat(fs.s[5], me.spSp, false) * mxNatMult(me.nature, 5)) }; }
    const field = mxField(scope).filter(u => u.id !== id);
    const out = field.map(u => ({ u, mine: mxBestHit(me, u), theirs: mxBestHit(u, me), faster: me.spe > u.spe ? 1 : me.spe < u.spe ? -1 : 0 }));
    /* listed when it can 2HKO an uninvested target; counted in the shares only at typical bulk */
    const threatens = out.filter(x => x.mine && x.mine.hi >= .5).sort((x, y) => y.mine.mid - x.mine.mid);
    const threatened = out.filter(x => x.theirs && x.theirs.hi >= .5).sort((x, y) => y.theirs.mid - x.theirs.mid);
    const total = field.reduce((s, u) => s + u.w, 0) || 1, w = list => list.reduce((s, x) => s + x.u.w, 0) / total;
    return { me, out, threatens, threatened, threatenShare: w(threatens.filter(x => x.mine.mid >= .5)), threatenedShare: w(threatened.filter(x => x.theirs.mid >= .5)), outspeeds: w(out.filter(x => x.faster > 0)) };
  });
}

/* ---- top-cut conversion: share of top-cut teams over share of all teams, in events with a cut ---- */
function mxConversion(scope = mxScope()) {
  return mxMemoGet('conv|' + scope.key, () => {
    let cut = 0, all = 0; for (const t of scope.teams) if (t.E.cut > 0) { all++; if (t.cut) cut++; }
    const base = all ? cut / all : 0, out = {};
    for (const a of mxAgg(scope).list) if (a.cutN >= 20 && base) out[a.id] = { idx: (a.cut / a.cutN) / base, cut: a.cut, n: a.cutN, ci: wilson(a.cut, a.cutN).map(x => x / base) };
    return { base, sp: out };
  });
}

/* ---- power on paper: how good a species is in the game, whatever the meta does with it ----
   Four parts, each a percentile among the legal fully evolved Pokémon, averaged: stat total, Speed
   against the meta's usual speeds, how hard the meta's attacks hit its typing, and how much of
   the meta its STAB hits super-effectively. The best form counts (Megas included). */
function mxPower(scope = mxScope()) {
  return mxMemoGet('power|' + scope.key, () => {
    const G = mxGroupInfo(scope.open, 'meta|' + scope.key);
    const speeds = mxMetaSpeeds().map(x => x.spe).sort((a, b) => a - b);
    const below = v => { let i = 0; while (i < speeds.length && speeds[i] < v) i++; return speeds.length ? i / speeds.length : 0; };
    const ids = mxBaseSpecies().filter(id => { const s = mxSp(id); return s && !s.nfe && !s.tf; });
    const rows = ids.map(id => {
      let best = null;
      for (const f of [id, ...mxMegasOf(id)]) {
        const s = mxSp(f); if (!s) continue;
        const v = mxSpeciesVsGroup(f, G.B, G.atk, true) || { stabSE: 0, takeAvg: 1 };
        const r = { f, bst: s.s.reduce((x, y) => x + y, 0), spe: below(calcStat(s.s[5], 32, false) * 1.1), take: v.takeAvg, hit: v.stabSE };
        if (!best || r.bst > best.bst) best = r;
      }
      return { id, ...best };
    }).filter(r => r.f);
    const pctl = (k, asc) => { const v = rows.map(r => r[k]).sort((a, b) => a - b); for (const r of rows) { const i = v.findIndex(x => x >= r[k]); r[k + 'P'] = asc ? 1 - i / v.length : i / v.length; } };
    pctl('bst'); pctl('hit'); pctl('take', true);
    for (const r of rows) { r.speP = r.spe; r.score = (r.bstP + r.speP + r.takeP + r.hitP) / 4; }
    const by = {}; for (const r of rows) by[r.id] = r;
    return { rows, by };
  });
}

/* ---- teammates against expectation (lolalytics' synergy delta) ----
   A pair is expected to win about what its two members win apart: wrA + wrB - 50%. Above that the
   two help each other; below it they clash. Only pairs on 15+ matches, judged by the 95% range. */
function mxSynergy(id, scope = mxScope()) {
  return mxMemoGet('syn|' + id + '|' + scope.key, () => {
    const agg = mxAgg(scope), me = agg.sp[id]; if (!me || !me.games) return [];
    return mxPairs(scope).filter(p => (p.a === id || p.b === id) && p.games >= 15).map(p => {
      const o = p.a === id ? p.b : p.a, ao = agg.sp[o]; if (!ao || !ao.games) return null;
      const exp = me.wr + ao.wr - .5;
      /* up / down: how far the cautious end of the 95% range sits past expectation, so a big sample outranks a lucky small one */
      return { id: o, n: p.n, games: p.games, wr: p.wr, exp, d: p.wr - exp, up: p.ci[0] - exp, down: exp - p.ci[1], sure: p.ci[0] > exp ? 1 : p.ci[1] < exp ? -1 : 0, share: p.n / me.n };
    }).filter(Boolean);
  });
}
/* Types two battling forms are both weak to. */
function mxSharedWeak(a, b) { return TYPES.filter(T => mxDefMult(T, a.types, a.ab, '', true) >= 2 && mxDefMult(T, b.types, b.ab, '', true) >= 2); }

/* ---- gaps and what fills them ---- */
function mxGaps(id, scope = mxScope(), form) {
  return mxMemoGet('gaps|' + id + '|' + (form || '') + '|' + scope.key, () => {
    const mu = mxMatchups(id, scope, form); if (!mu) return null;
    const me = mu.me, G = mxGroupInfo(scope.open, 'meta|' + scope.key), atk = G.atk;
    /* Defence: what it is weak to, weighted by how much of the meta attacks with it. */
    const weak = TYPES.map(T => ({ T, m: mxDefMult(T, me.types, me.ab, '', true), w: atk[T] || 0 })).filter(x => x.m >= 2).sort((x, y) => y.w * y.m - x.w * x.m);
    const weakW = weak.reduce((s, x) => s + x.w, 0) || 1;
    /* Every real typing, scored by how much of that weak attacking it resists or ignores. */
    const agg = mxAgg(scope), mates = (agg.sp[id] || {}).mates || {};
    const typings = mxDefTypings(atk).map(x => {
      const covers = weak.filter(g => mult(g.T, x.types) < 1);
      const live = x.ids.filter(i => !mxSp(i).tf && !mxSp(i).nfe);
      const used = live.filter(i => agg.sp[i] || agg.sp[toId((mxSp(i) || {}).bs || '')]).sort((p, q) => ((agg.sp[q] || {}).n || 0) - ((agg.sp[p] || {}).n || 0));
      return { types: x.types, covers, cover: covers.reduce((s, g) => s + g.w, 0) / weakW, avg: x.avg, ids: (used.length ? used : live).slice(0, 4), partner: live.some(i => mates[i]) };
    }).filter(x => x.cover > 0 && x.ids.length).sort((p, q) => q.cover - p.cover || p.avg - q.avg).slice(0, 8);
    /* Offence: field members its usual attacks do not hit super-effectively; moves it can learn that would. */
    const walls = mu.out.filter(x => !x.mine || x.mine.eff < 2);
    const wallW = walls.reduce((s, x) => s + x.u.w, 0);
    const have = new Set(me.attacks.map(m => (MX.dex.moves[m] || {}).t));
    /* a set that attacks one way (three of four usual attacks physical, or special) gets suggestions of that kind */
    const cats = me.attacks.map(m => (MX.dex.moves[m] || {}).c), phys = cats.filter(c => c === 'P').length, spec = cats.filter(c => c === 'S').length;
    const want = cats.length && phys / cats.length >= .75 ? 'P' : cats.length && spec / cats.length >= .75 ? 'S' : null;
    const learn = (MX.dex.learn[me.form] || MX.dex.learn[id] || []).filter(m => { const d = MX.dex.moves[m]; return d && d.c !== 'X' && d.bp >= 60 && !have.has(d.t) && (!want || d.c === want); });
    const byType = {};
    for (const m of learn) { const d = MX.dex.moves[m], hit = walls.filter(x => mxDefMult(d.t, x.u.types, x.u.ab, '', true) >= 2); const w = hit.reduce((s, x) => s + x.u.w, 0);
      if (w > 0 && (!byType[d.t] || d.bp > MX.dex.moves[byType[d.t].m].bp)) byType[d.t] = { m, t: d.t, w, hit: hit.map(x => x.u.form) }; }
    const moves = Object.values(byType).sort((p, q) => q.w - p.w).slice(0, 6).map(x => ({ ...x, share: x.w / (wallW || 1) }));
    return { me, weak, typings, walls, moves, coverHit: 1 - wallW / (mu.out.reduce((s, x) => s + x.u.w, 0) || 1) };
  });
}

/* ---- why it is good (or not), as short reasons with their numbers ----
   Each reason is {good, text, tip}; good is 1, 0 or -1. */
function mxWhy(id, scope = mxScope()) {
  return mxMemoGet('why|' + id + '|' + scope.key, () => {
    const agg = mxAgg(scope), a = agg.sp[id], out = [];
    const add = (good, text, tip) => out.push({ good, text, tip: tip || '' });
    const rank = a ? agg.list.indexOf(a) + 1 : 0;
    if (a && rank <= 10) add(1, `#${rank} most used: on ${pct(a.usage, 0)} of teams`, `${num(a.n)} of ${num(agg.N)} tournament teams in scope`);
    else if (a && a.usage >= .03) add(0, `On ${pct(a.usage, 0)} of teams (#${rank})`);
    const cv = mxConversion(scope).sp[id];
    if (cv && cv.ci[0] > 1.05) add(1, `Reaches top cut ${cv.idx.toFixed(2)}× as often as an average team`, `${cv.cut} of its ${cv.n} teams in events with a cut made it; 95% range ${cv.ci[0].toFixed(2)}–${cv.ci[1].toFixed(2)}×`);
    else if (cv && cv.ci[1] < .95) add(-1, `Reaches top cut less than an average team (${cv.idx.toFixed(2)}×)`, `${cv.cut} of ${cv.n}`);
    if (a && a.games >= 40) { if (a.ci[0] > .5) add(1, `Its teams win ${pct(a.wr, 0)} of matches`, `${num(a.games)} matches; 95% range ${pct(a.ci[0], 0)}–${pct(a.ci[1], 0)}`); else if (a.ci[1] < .5) add(-1, `Its teams win only ${pct(a.wr, 0)} of matches`, `${num(a.games)} matches; 95% range ${pct(a.ci[0], 0)}–${pct(a.ci[1], 0)}`); }
    const mu = mxMatchups(id, scope);
    if (mu) {
      const me = mu.me;
      add(mu.outspeeds >= .6 ? 1 : mu.outspeeds <= .25 ? (me.spe <= 60 ? 0 : -1) : 0, `Outspeeds ${pct(mu.outspeeds, 0)} of the meta (${me.spe} Speed${me.nature ? ', ' + me.nature : ''})`, 'Usage-weighted, against the 40 most used at their usual Speed' + (me.spe <= 60 ? '; slow enough to love Trick Room' : ''));
      if (me.attacks.length) add(mu.threatenShare >= .45 ? 1 : mu.threatenShare < .2 ? -1 : 0, `Its usual attacks 2HKO about ${pct(mu.threatenShare, 0)} of the meta`, `Rough, at typical bulk: ${me.attacks.map(mxMoveName).join(', ')} with full offence, against defenders halfway between no and full bulk; no items, abilities or field`);
      add(mu.threatenedShare >= .6 ? -1 : mu.threatenedShare <= .3 ? 1 : 0, `About ${pct(mu.threatenedShare, 0)} of the meta 2HKOs it`, 'The same rough read, from their usual attacks into it');
    }
    const g = mxGaps(id, scope);
    if (g && g.weak.length) { const top = g.weak[0]; add(top.w >= .15 ? -1 : 0, `Weak to ${g.weak.slice(0, 3).map(x => x.T).join(', ')}`, `${pct(top.w, 0)} of the meta's attacking is ${top.T}`); }
    else if (g) add(1, 'No weaknesses the meta uses much');
    if (a && a.open) {
      const roles = Object.entries(a.roles).sort((x, y) => y[1] - x[1]).filter(([k, n]) => n / a.open >= .4).slice(0, 3);
      if (roles.length) add(0, 'Brings ' + roles.map(([k, n]) => `${MX_ROLES.find(r => r.id === k).label} (${pct(n / a.open, 0)})`).join(', '));
      const A = mxArchAgg(scope);
      const sets = Object.values(A.facet).filter(f => f.setters && f.setters[id] && f.n >= 30 && f.key.includes(':')).sort((x, y) => (y.setters[id] / y.n) - (x.setters[id] / x.n))[0];
      if (sets && sets.setters[id] / sets.n >= .15) add(1, `Sets up ${mxStrategyLabel(sets.key)} on ${pct(sets.setters[id] / sets.n, 0)} of those teams`);
    }
    const pw = mxPower(scope).by[id];
    if (pw && a) { if (pw.score >= .7 && a.usage < .05) add(1, `Strong on paper (${Math.round(pw.score * 100)}) but rarely used: worth a look`); else if (pw.score < .4 && a.usage >= .1) add(0, `Modest on paper (${Math.round(pw.score * 100)}): its teams make it work`); }
    return out;
  });
}
