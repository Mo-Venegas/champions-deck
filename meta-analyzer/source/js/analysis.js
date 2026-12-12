/* ===== Analysis the pages share (no markup here) ===== */

/* ---- ladders ---- */
function mxCbd(id, fmt = 'Doubles') { const L = MX.snap.ladder && MX.snap.ladder.cbd; return L && L[fmt] ? L[fmt][id] || null : null; }
function mxSmogon(id, key = 'vgc-bo1') { const L = MX.snap.ladder && MX.snap.ladder.smogon; return L && L[key] ? L[key].mons[id] || null : null; }
/* Smogon counts a Mega as its own entry, so a species' share is its base entry plus its Megas'. */
function mxSmogonTotal(id, key = 'vgc-bo1') { return [id, ...mxMegasOf(id)].reduce((s, f) => s + ((mxSmogon(f, key) || {}).usage || 0), 0); }

/* Showdown replays: who leads, who is brought, how brought members fare. */
function mxReplayAgg() {
  return mxMemoGet('replays|' + MX.ver, () => {
    const sp = {};
    let games = 0;
    for (const r of MX.replays) {
      if (!r.w) continue;
      games++;
      for (const [side, won] of [['p1', r.w === 1], ['p2', r.w === 2]]) {
        const s = r[side];
        for (const id of new Set(s.team)) {
          const a = sp[id] || (sp[id] = { id, inTeam: 0, brought: 0, led: 0, winBrought: 0 });
          a.inTeam++;
          if (s.brought.includes(id)) { a.brought++; if (won) a.winBrought++; }
          if (s.leads.includes(id)) a.led++;
        }
      }
    }
    return { games, sp };
  });
}

/* ---- teams ---- */
function mxSortTeams(list, sort) {
  /* Best finish: placing scaled by event size, so 3rd of 1,129 beats 1st of 16. */
  const k = { place: t => (t.pl ? t.pl / Math.log2(2 + (t.E.players || 8)) : 1e9), date: t => -t.t0 }[sort] || (t => -t.t0);
  return list.slice().sort((a, b) => k(a) - k(b));
}
function mxPaste(t) {
  return t.mons.map(m => [mxName(m.s) + (m.i ? ' @ ' + m.i : ''), m.a ? 'Ability: ' + m.a : '', 'Level: 50', m.n ? m.n + ' Nature' : '', ...m.mv.map(x => '- ' + x)].filter(Boolean).join('\n')).join('\n\n');
}
const MX_PLUS_SPE = ['timid', 'jolly', 'hasty', 'naive'], MX_MINUS_SPE = ['brave', 'quiet', 'relaxed', 'sassy'];
function mxSpeedRange(id, nature) {
  const sp = mxSp(id); if (!sp) return null;
  const nat = toId(nature), f = MX_PLUS_SPE.includes(nat) ? 1.1 : MX_MINUS_SPE.includes(nat) ? .9 : 1;
  return { base: sp.s[5], lo: Math.floor(calcStat(sp.s[5], 0, false) * f), hi: Math.floor(calcStat(sp.s[5], 32, false) * f), f };
}

/* ---- strategies ---- */
function mxStratMatches(key, scope = mxScope()) {
  return mxMemoGet('sm|' + key + '|' + scope.key, () => {
    const out = [];
    for (const m of scope.matches) {
      if (!m.w) continue;
      const A = MX.byId[m.a], B = MX.byId[m.b];
      if (!A.open || !B.open) continue;
      const a = mxTeamHasStrategy(A, key), b = mxTeamHasStrategy(B, key);
      if (a === b) continue;
      out.push({ m, own: a ? A : B, opp: a ? B : A, won: (a && m.w === 1) || (b && m.w === 2) });
    }
    return out;
  });
}
/* Pokémon whose teams beat a strategy's teams, by how much better than their own average they do
   there, counting the sample (the low end of the 95% range). */
function mxAnswersTo(key, scope = mxScope(), minN = 12) {
  const by = {};
  for (const g of mxStratMatches(key, scope)) for (const id of new Set(g.opp.ids)) { const x = by[id] || (by[id] = { id, w: 0, n: 0 }); x.n++; if (!g.won) x.w++; }
  const agg = mxAgg(scope);
  return Object.values(by).filter(x => x.n >= minN).map(x => ({ ...x, wr: x.w / x.n, base: agg.sp[x.id] && agg.sp[x.id].games ? agg.sp[x.id].wr : .5, ci: wilson(x.w, x.n) }))
    .sort((p, q) => (q.ci[0] - q.base) - (p.ci[0] - p.base));
}

/* ---- interactions: how often each one appears among a set of teams ---- */
function mxInteractionRates(teams, key) {
  return mxMemoGet('irate|' + key, () => {
    const out = {};
    for (const r of MX_INTERACT) out[r.id] = { r, teams: 0 };
    for (const t of teams) {
      const B = t.mons.map(m => mxBattler(m, true)), B0 = t.mons.map(m => mxBattler(m, false));
      for (const r of MX_INTERACT) { try { if (B.some((b, i) => r.test(b) || r.test(B0[i]))) out[r.id].teams++; } catch (e) { /* skip */ } }
    }
    for (const x of Object.values(out)) x.share = teams.length ? x.teams / teams.length : 0;
    return { n: teams.length, rates: out };
  });
}

/* ---- a group as one weighted team, and every Pokémon scored against it ---- */
function mxGroupInfo(teams, key, synthetic) {
  return mxMemoGet('grp|' + key, () => {
    const B = synthetic ? synthetic.map(m => mxBattler(m, true)) : mxGroupBattlers(teams, true);
    return { B, atk: mxAttackTypes(B), prof: mxDefProfile(B, true) };
  });
}
function mxScoresVs(G, key) {
  return mxMemoGet('score|' + key, () => {
    const agg = mxAgg();
    return Object.keys(MX.dex.species).filter(id => !mxSp(id).tf).map(id => {
      const x = mxSpeciesVsGroup(id, G.B, G.atk, true);
      const base = mxSp(id).mg ? toId(mxSp(id).bs) : id;
      const a = agg.sp[base];
      const usage = mxSp(id).mg ? (a ? (a.megas[id] || 0) / (agg.N || 1) : 0) : (a ? a.usage : 0);
      return { ...x, base, usage, bst: mxSp(id).s.reduce((p, q) => p + q, 0), score: x.stabSE * .55 + (1 - clamp(x.takeAvg, 0, 2) / 2) * .45 };
    }).sort((a, b) => b.score - a.score);
  });
}

/* ---- your games (Match Extract / Champions Deck battle records) ---- */
let MX_MINE = [], MX_MINE_IMP = [], MX_MINE_V = 0;
function mxR() { return MX._R || (MX._R = mxResolver(MX.dex)); }
async function mxMineLoad() { MX_MINE_IMP = (await mxIdbGet('mine')) || []; await mxDeckLoad(); mxMineMerge(); }
/* 1.4.0: on the Deck's site the Deck's own battles come first; imported games fill in the rest. */
function mxMineMerge() {
  const by = new Map(MX_MINE_IMP.map(b => [b.id, b]));
  for (const g of mxDeckGames()) { const old = by.get(g.id); by.set(g.id, old && old.ko && !g.ko ? { ...g, ko: old.ko, turns: old.turns } : g); }
  MX_MINE = [...by.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0)); MX_MINE_V++;
}
function mxMineImport(file) {
  if (!file) return;
  file.text().then(async txt => {
    const o = JSON.parse(txt);
    const list = Array.isArray(o.battles) ? o.battles : (o.state && Array.isArray(o.state.battles)) ? o.state.battles : null;
    if (!list) throw new Error('no battles in this file (Match Extract\'s All-Games file or a Champions Deck backup)');
    const side = s => ({ mons: (s || {}).mons || [], brought: (s || {}).brought || [], leads: (s || {}).leads || [], moves: (s || {}).moves || {}, items: (s || {}).items || {}, abilities: (s || {}).abilities || {} });
    const by = new Map(MX_MINE_IMP.map(b => [b.id, b]));
    let added = 0;
    /* 1.3.0: the replay log is read once here for who knocked out whom; the log itself is not kept. */
    for (const b of list) {
      if (!b || !b.id || !b.opp) continue; if (!by.has(b.id)) added++;
      const g = { id: b.id, ts: b.ts, format: b.format, result: b.result, opponent: b.opponent, teamName: b.teamName || '', tags: b.tags || [], you: side(b.you), opp: side(b.opp) };
      const r = mxReadReplay(b.replay, g); if (r) { g.ko = r.ko; g.turns = r.turns; }
      by.set(b.id, g);
    }
    MX_MINE_IMP = [...by.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0));
    await mxIdbPut('mine', MX_MINE_IMP); mxMineMerge();
    mxMemo.clear(); render();
    toast(`${list.length} games read, ${added} new`);
  }).catch(e => toast('Could not import: ' + e.message, 4000));
}
/* Who knocked out whom, from a Showdown protocol log (Match Extract keeps one per game as
   `replay`). A faint goes to the Pokémon whose move was resolving when the HP hit 0, unless the
   damage line names its own source: "[of]" a Pokémon (Rocky Helmet, Rough Skin), or a cause with
   no attacker (recoil, Life Orb, weather, poison). Your side is the one whose six match yours. */
function mxReadReplay(txt, g) {
  if (!txt || typeof txt !== 'string' || txt.indexOf('|turn|') < 0) return null;
  const pokes = { p1: [], p2: [] }, nick = {}, players = {};
  const base = id => String(id).replace(/mega[xyz]?$/, '');
  const who = ident => { const m = /^(p[12])[a-d]?: ?(.*)$/.exec(String(ident || '').trim()); if (!m) return null; return { side: m[1], id: nick[m[1] + '|' + m[2]] || toId(m[2]) }; };
  let turn = 0, cur = null;
  const last = {}, ko = [];
  for (const ln of txt.split('\n')) {
    const p = ln.split('|'), tag = p[1];
    if (tag === 'player') players[p[2]] = p[3];
    else if (tag === 'poke') pokes[p[2]] && pokes[p[2]].push(toId(String(p[3]).split(',')[0]));
    else if (tag === 'switch' || tag === 'drag' || tag === 'replace' || tag === 'detailschange') {
      const m = /^(p[12])[a-d]?: ?(.*)$/.exec(p[2] || ''); if (m) nick[m[1] + '|' + m[2]] = toId(String(p[3]).split(',')[0]);
    }
    else if (tag === 'turn') { turn = +p[2] || turn; cur = null; }
    else if (tag === 'move') cur = who(p[2]);
    else if (tag === '-damage' && /^0 fnt/.test(p[3] || '')) {
      const v = who(p[2]), rest = p.slice(4).join('|'), of = /\[of\] ([^|]+)/.exec(rest), from = /\[from\] ([^|]+)/.exec(rest);
      if (v) last[v.side + '|' + v.id] = of ? { by: who(of[1]), how: from ? from[1].replace(/^item: |^ability: /, '') : '' } : from ? { by: null, how: from[1].replace(/^item: |^ability: /, '') } : { by: cur, how: '' };
    }
    else if (tag === 'faint') {
      const v = who(p[2]); if (!v) continue;
      const h = last[v.side + '|' + v.id] || { by: cur, how: '' };
      ko.push({ t: turn, side: v.side, on: v.id, by: h.by && h.by.side !== v.side ? h.by.id : null, how: h.by && h.by.side === v.side ? (h.how || 'own move') : h.how });
    }
  }
  /* Which protocol side is you. */
  const mine = new Set((g.you.mons || []).map(base)), opp = new Set((g.opp.mons || []).map(base));
  const score = s => pokes[s].filter(x => mine.has(base(x))).length - pokes[s].filter(x => opp.has(base(x))).length;
  let you = score('p1') >= score('p2') ? 'p1' : 'p2';
  if (g.opponent && players.p1 === g.opponent && players.p2 !== g.opponent) you = 'p2';
  return { turns: turn, ko: ko.map(k => ({ t: k.t, side: k.side === you ? 'you' : 'opp', on: k.on, by: k.by, how: k.how })) };
}

/* A battle side as a team the strategy and type tools can read. An opponent's strategy comes
   from what they revealed, so a Tailwind nobody clicked is not counted. */
function mxMineTeam(side, id, ts, won) {
  const mons = (side.mons || []).filter(Boolean).map(x => {
    const sp = mxSp(x);
    const base = sp && sp.mg ? (mxSp(toId(sp.bs)) ? toId(sp.bs) : mxR().resolve(sp.bs)) : x;
    const m = { s: base, m: sp && sp.mg ? x : null, i: side.items[x] || '', a: side.abilities[x] || '', n: '', mv: (side.moves[x] || []).filter(Boolean) };
    if (!m.m && m.i) m.m = mxR().megaOf(base, m.i);
    m._mv = m.mv.map(toId); m._roles = MX_ROLES.filter(r => mxMemberHasRole(r, m)).map(r => r.id);
    return m;
  });
  const t = { id, mons, ids: mons.map(m => m.s), open: 1, E: { t: ts, src: 'mine', name: 'Your game', cut: 0, date: new Date(ts || 0).toISOString() }, t0: ts, w: won ? 0 : 1, l: won ? 1 : 0, mine: 1 };
  return mxTagTeam(t);
}
function mxMineGames(fmt = 'doubles') {
  return mxMemoGet('mine|' + MX.ver + '|' + MX_MINE_V + '|' + fmt, () => MX_MINE.filter(b => (b.format || 'doubles') === fmt).map(b => {
    const won = b.result === 'win';
    const opp = mxMineTeam(b.opp, 'mine:' + b.id, b.ts, won);
    opp.pn = b.opponent || 'Opponent';
    opp.result = won ? 'W' : 'L';
    opp.mineGame = b;
    return opp;
  }));
}

