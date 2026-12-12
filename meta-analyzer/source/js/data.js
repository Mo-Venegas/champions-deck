/* ===== The model: baked data + what the browser has fetched -> indexed teams, and every
   statistic as a function of a scope =====
   Every number on screen is computed from the teams in the current scope (source, event size,
   period, placement), the way PASRS and Reportworm recompute every table for the filtered set.
   Aggregates are memoised per scope key and dropped whenever data changes (MX.ver). */
const MX = { dex: null, baked: null, stored: {}, reg: null, snap: null, teams: [], byId: {}, events: {}, matches: [], replays: [], ver: 0 };

function mxEmptySnap() { return { v: 1, reg: 'M-C', sources: {}, events: [], teams: [], matches: [], ladder: {}, replays: [], replicas: [] }; }
function mxVerCmp(a, b) { const pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; } return 0; }

/* A source the browser fetched replaces the baked copy of the same event: it was fetched
   because the baked one was missing or not final. */
function mxLoad() {
  const baked = MX.baked || (MX.baked = mxUnpackSnap(window.__META__) || mxEmptySnap());
  baked.ladder = baked.ladder || {};
  const st = MX.stored || {};
  const bdex = window.__MX_DEX__;
  MX.dex = st.dex && st.dex.species && mxVerCmp(st.dex.source && st.dex.source.builderVersion, bdex.source && bdex.source.builderVersion) > 0 ? st.dex : bdex;
  /* A regulation found by the sync (a new format on Limitless) is remembered with its start. */
  if (st.lp && st.lp.reg && !MX_REGS.some(r => r.id === st.lp.reg) && st.lp.regFrom) {
    const prev = MX_REGS[MX_REGS.length - 1];
    if (prev) prev.to = Math.min(prev.to, st.lp.regFrom);
    MX_REGS.push({ id: st.lp.reg, from: st.lp.regFrom, to: st.lp.regFrom + 120 * 86400000 });
  }
  /* 2.9.0 - The owner: "Meta opening on M-C you can handle how you'd like in whatever way is a good precedent ... for like early
     first couple days or week of a season where there's a lot of changes and not really much history built yet".
     The rule for every new regulation: MX.reg is the newest one the game is on (calendar, sync or file), and the
     sync always fetches it. MX.view is the one on screen: the new regulation once it has MX_EARLY.min teams, until
     then the previous regulation's final meta, said in words on every page. Until MX_EARLY.teams teams or
     MX_EARLY.days days it is "early": every page says so, with the previous regulation one click away. The file
     keeps both regulations' teams (mxSnapshotNow), and the scope menu's Regulation row overrides the choice. */
  const rOrd = id => MX_REGS.findIndex(r => r.id === id);
  const cand = [MX.reg, st.lp && st.lp.reg, mxRegAt(Date.now()), baked.reg].filter(x => x && rOrd(x) >= 0);
  MX.reg = cand.sort((a, b) => rOrd(b) - rOrd(a))[0] || baked.reg || 'M-C';
  MX.prevReg = rOrd(MX.reg) > 0 ? MX_REGS[rOrd(MX.reg) - 1].id : null;
  const build = reg => {
    const parts = [st.lp, st.vgc].filter(p => p && p.reg === reg && p.events);
    const fresh = new Set(parts.flatMap(p => p.events.map(e => e.id)));
    const events = {}, teams = [], byId = {}, matches = [];
    const add = (evs, ts, ms, live) => {
      for (const e of evs || []) { if (events[e.id] || e.fmt !== reg) continue; events[e.id] = { ...e, live: live ? 1 : 0, t: Date.parse(e.date) }; }
      for (const t of ts || []) { if (byId[t.id] || !events[t.ev]) continue; byId[t.id] = t; teams.push(t); }
      for (const m of ms || []) { if (byId[m.a] && byId[m.b]) matches.push(m); }
    };
    for (const p of parts) add(p.events, p.teams, p.matches, true);
    /* A baked event that was fetched again is dropped whole: its teams and matches too, or the
       matches would be counted twice (they did, until 1.1.0's own copy test caught it). */
    add(baked.events.filter(e => !fresh.has(e.id)), baked.teams.filter(t => !fresh.has(t.ev)), baked.matches.filter(m => !fresh.has(m.ev)), false);
    return { events, teams, byId, matches };
  };
  let B = build(MX.reg);
  const reg = MX_REGS.find(r => r.id === MX.reg);
  MX.newN = B.teams.length; MX.newEvents = Object.keys(B.events).length; MX.regFrom = reg ? reg.from : 0;
  MX.early = MX.newN < MX_EARLY.teams && Date.now() - MX.regFrom < MX_EARLY.days * 86400000;
  let want = ''; try { want = (S.scope && S.scope.reg) || ''; } catch (e) { /* S not made yet on the first load */ }
  MX.view = MX.reg;
  const P = MX.prevReg ? build(MX.prevReg) : null;
  MX.keep = [B, P].filter(Boolean);   /* both regulations, for Save a copy */
  if (P && P.teams.length && (want === 'prev' || (!want && MX.newN < MX_EARLY.min))) { B = P; MX.view = MX.prevReg; }
  const { events, teams, byId, matches } = B;
  for (const t of teams) {
    const e = events[t.ev];
    t.E = e; t.t0 = e.t;
    if (t.open == null) t.open = 1;
    t.ids = t.mons.map(m => m.s);
    t.n = (t.w || 0) + (t.l || 0);
    /* Per member, once: ids and roles. Recomputing roles inside every aggregate cost ~200 ms
       per scope change on 4,000 teams (21 role tests x 24,000 members). */
    for (const m of t.mons) {
      m._mv = m.mv.map(toId);
      m._roles = MX_ROLES.filter(r => mxMemberHasRole(r, m)).map(r => r.id);
    }
    mxTagTeam(t);
  }
  MX.events = events; MX.teams = teams; MX.byId = byId; MX.matches = matches;
  /* Ladders: the newer of the baked and the fetched copy. */
  const bl = baked.ladder;
  const cbd = st.cbd && st.cbd.Doubles && String(st.cbd.version || '') > String((bl.cbd || {}).version || '') ? st.cbd : bl.cbd;
  const sm = st.smogon || {}, bs = bl.smogon || {};
  const smogon = {};
  for (const k of ['vgc-bo1', 'bss']) if (sm[k] || bs[k]) smogon[k] = sm[k] || bs[k];
  const regFmt = 'gen9championsvgc2026reg' + String(MX.reg).toLowerCase().replace('-', '');
  const seen = new Set();
  MX.replays = [...((st.replays && st.replays.list) || []), ...(baked.replays || [])].filter(r => !seen.has(r.id) && seen.add(r.id) && String(r.fmt || '').startsWith(regFmt));
  MX.snap = {
    reg: MX.reg, generatedAt: baked.generatedAt, ladder: { cbd, smogon },
    replicas: st.vr && st.vr.reg === MX.reg ? st.vr.list : (baked.reg === MX.reg ? baked.replicas || [] : []),
  };
  MX._R = null;
  MX.ver++;
  mxMemo.clear();
}
/* Each source's state: the browser's last fetch if any, else what the baked file says. */
function mxSourceStatus() {
  const out = {};
  const bs = (MX.baked && MX.baked.sources) || {};
  for (const k of ['lp', 'vgc', 'cbd', 'smogon', 'showdown', 'replays', 'vr']) {
    const s = MX.stored[k === 'showdown' ? 'replays' : k];
    out[k] = s && s.at ? { at: s.at, ok: s.ok !== false, error: s.error || null, live: 1 } : (bs[k] ? { ...bs[k], live: 0 } : null);
  }
  return out;
}
/* ---- scope ---- */
const MX_SCOPE_DEFAULT = { src: 'all', min: 16, period: 'reg', place: 'all' };
const MX_EARLY = { min: 50, teams: 400, days: 14 };   /* 2.9.0: the season-start rule in mxLoad */
function mxScopeKey(sc) { return [sc.src, sc.min, sc.period, sc.place, MX.ver].join('|'); }
function mxNewest() { let n = 0; for (const e of Object.values(MX.events)) if (e.t > n) n = e.t; return n || Date.now(); }
function mxInScope(t, sc, window) {
  const e = t.E;
  if (sc.src !== 'all' && e.src !== sc.src) return false;
  if (e.src === 'lp' && (e.players || 0) < sc.min) return false;
  if (window && (e.t < window[0] || e.t >= window[1])) return false;
  if (sc.place === 'cut' && !t.cut) return false;
  if (sc.place === 'winning' && !(t.w > t.l)) return false;
  if (sc.place === 'top8' && !(t.pl && t.pl <= 8)) return false;
  return true;
}
function mxWindow(sc) {
  if (sc.period === 'reg') return null;
  const days = +sc.period, end = mxNewest() + 86400000;
  return [end - days * 86400000, end];
}
const mxMemo = new Map();
function mxMemoGet(key, fn) { if (!mxMemo.has(key)) mxMemo.set(key, fn()); return mxMemo.get(key); }

/* The teams and matches in scope. Matches count when both teams are in scope, so a matchup
   table never mixes a top-cut team with an unfiltered opponent. */
function mxScope(sc = S.scope, windowOverride) {
  const win = windowOverride === undefined ? mxWindow(sc) : windowOverride;
  const key = 'scope|' + mxScopeKey(sc) + '|' + (win ? win.join('-') : 'all');
  return mxMemoGet(key, () => {
    const teams = MX.teams.filter(t => mxInScope(t, sc, win));
    const ids = new Set(teams.map(t => t.id));
    const matches = MX.matches.filter(m => ids.has(m.a) && ids.has(m.b));
    const events = new Set(teams.map(t => t.ev));
    return { key, sc, teams, matches, nEvents: events.size, open: teams.filter(t => t.open) };
  });
}

/* ---- per-species aggregates ---- */
function mxTally(obj, k, n = 1) { if (k) obj[k] = (obj[k] || 0) + n; }
function mxAgg(scope = mxScope()) {
  return mxMemoGet('agg|' + scope.key, () => {
    const sp = {};
    const N = scope.teams.length;
    const get = id => sp[id] || (sp[id] = { id, n: 0, open: 0, w: 0, l: 0, cut: 0, cutN: 0, top8: 0, megas: {}, moves: {}, items: {}, abilities: {}, natures: {}, mates: {}, arch: {}, roles: {}, events: new Set(), best: null });
    for (const t of scope.teams) {
      const inCutEvent = t.E.cut > 0;
      const seen = new Set();
      for (const m of t.mons) {
        if (seen.has(m.s)) continue; seen.add(m.s);
        const a = get(m.s);
        a.n++; a.w += t.w || 0; a.l += t.l || 0;
        if (inCutEvent) { a.cutN++; if (t.cut) a.cut++; }
        if (t.pl && t.pl <= 8) a.top8++;
        a.events.add(t.ev);
        if (!a.best || (t.pl && (t.pl < a.best.pl || (t.pl === a.best.pl && (t.E.players || 9999) > (a.best.E.players || 9999))))) a.best = t;
        if (m.m) mxTally(a.megas, m.m);
        mxTally(a.arch, t.arch);
        for (const o of t.mons) if (o.s !== m.s) mxTally(a.mates, o.s);
        if (!t.open) continue;
        a.open++;
        for (const mv of m.mv) mxTally(a.moves, mv);
        mxTally(a.items, m.i || '(none)');
        mxTally(a.abilities, m.a);
        mxTally(a.natures, m.n);
        for (const r of m._roles) mxTally(a.roles, r);
      }
    }
    for (const a of Object.values(sp)) {
      a.usage = N ? a.n / N : 0;
      a.games = a.w + a.l;
      a.wr = a.games ? a.w / a.games : null;
      a.ci = wilson(a.w, a.games);
      a.cutRate = a.cutN ? a.cut / a.cutN : null;
      a.nEvents = a.events.size;
    }
    return { N, sp, list: Object.values(sp).sort((a, b) => b.n - a.n) };
  });
}

/* Usage in the last `days` against the `days` before, same scope otherwise. */
function mxTrend(days = 7, sc = S.scope) {
  return mxMemoGet('trend|' + days + '|' + mxScopeKey(sc), () => {
    const end = mxNewest() + 86400000;
    const now = mxAgg(mxScope(sc, [end - days * 86400000, end]));
    const before = mxAgg(mxScope(sc, [end - 2 * days * 86400000, end - days * 86400000]));
    const out = {};
    for (const id of new Set([...Object.keys(now.sp), ...Object.keys(before.sp)])) {
      const a = now.sp[id], b = before.sp[id];
      out[id] = { now: a ? a.usage : 0, before: b ? b.usage : 0, delta: (a ? a.usage : 0) - (b ? b.usage : 0), nNow: now.N, nBefore: before.N };
    }
    return out;
  });
}

/* ---- strategies ---- */
function mxArchAgg(scope = mxScope()) {
  return mxMemoGet('arch|' + scope.key, () => {
    const out = {};
    const facet = {};
    const fam = {};
    const add = (map, k, t) => {
      const a = map[k] || (map[k] = { key: k, n: 0, w: 0, l: 0, cut: 0, cutN: 0, top8: 0, mons: {}, megas: {}, setters: {}, with: {}, best: null });
      a.n++; a.w += t.w || 0; a.l += t.l || 0;
      if (t.E.cut > 0) { a.cutN++; if (t.cut) a.cut++; }
      if (t.pl && t.pl <= 8) a.top8++;
      for (const m of t.mons) { mxTally(a.mons, m.s); if (m.m) mxTally(a.megas, m.m); }
      for (const id of (t.facets.setters[k] || [])) mxTally(a.setters, id);
      if (!a.best || (t.pl && t.pl < (a.best.pl || 1e9))) a.best = t;
      return a;
    };
    for (const t of scope.open) {
      add(out, t.arch, t);
      /* 1.3.0: families, and what each family key is played with. */
      const fk = mxTeamFamilyKeys(t);
      for (const k of fk) { const a = add(facet, k, t); for (const o of fk) if (o !== k) mxTally(a.with, o); }
      for (const F of MX_FAMILIES) if (fk.some(k => F.keys.includes(k))) add(fam, F.id, t);
      const f = t.facets;
      if (!f.speed.length) add(facet, 'speed:none', t);
      for (const [k, n] of Object.entries(f.support)) add(facet, 'support:' + k, t);
      for (const mg of new Set(f.megas)) add(facet, 'mega:' + mg, t);
    }
    const N = scope.open.length || 1;
    for (const a of [...Object.values(out), ...Object.values(facet), ...Object.values(fam)]) {
      a.share = a.n / N; a.games = a.w + a.l; a.wr = a.games ? a.w / a.games : null; a.ci = wilson(a.w, a.games);
      a.cutRate = a.cutN ? a.cut / a.cutN : null;
    }
    return { N: scope.open.length, arch: out, facet, fam, list: Object.values(out).sort((a, b) => b.n - a.n) };
  });
}

/* Does a team belong to a strategy key ("Sun · Trick Room", or a facet like "weather:sun")? */
function mxTeamHasStrategy(t, key) {
  if (!key) return true;
  const i = key.indexOf(':');
  if (i < 0 || /\s/.test(key.slice(0, i))) return t.arch === key;
  const [k, v] = [key.slice(0, i), key.slice(i + 1)];
  const f = t.facets;
  if (k === 'weather') return f.weather.includes(v);
  if (k === 'terrain') return f.terrain.includes(v);
  if (k === 'speed') return v === 'none' ? !f.speed.length : f.speed.includes(v);
  if (k === 'support') return !!f.support[v];
  if (k === 'mega') return f.megas.includes(v);
  if (k === 'mon') return t.ids.includes(v);
  return false;
}
function mxStrategyLabel(key) {
  const i = key.indexOf(':');
  if (i < 0) return key;
  const [k, v] = [key.slice(0, i), key.slice(i + 1)];
  if (k === 'weather') return MX_WEATHER[v].label;
  if (k === 'terrain') return MX_TERRAIN[v].label;
  if (k === 'speed') return v === 'none' ? 'No speed-control move' : MX_SPEED_LABEL[v];
  if (k === 'support') return MX_SUPPORT[v].label;
  if (k === 'mega') return mxName(v);
  if (k === 'mon') return mxName(v);
  return key;
}

/* ---- matchups, from pairings where both teams are known ----
   A match is best-of-three in most events; the result is the match, not the games. */
function mxMatchupsFor(keyFn, scope = mxScope(), memoKey) {
  return mxMemoGet('mu|' + memoKey + '|' + scope.key, () => {
    const cells = {};
    for (const m of scope.matches) {
      if (!m.w) continue;
      const A = MX.byId[m.a], B = MX.byId[m.b];
      if (!A.open || !B.open) continue;
      const ka = keyFn(A), kb = keyFn(B);
      for (const x of ka) for (const y of kb) {
        /* x on one side only and y on the other only; otherwise it is partly a mirror and says
           nothing about x against y. Archetype mirrors drop out the same way. */
        if (kb.includes(x) || ka.includes(y)) continue;
        const c = cells[x + '|' + y] || (cells[x + '|' + y] = { a: x, b: y, w: 0, n: 0 });
        c.n++; if (m.w === 1) c.w++;
        const d = cells[y + '|' + x] || (cells[y + '|' + x] = { a: y, b: x, w: 0, n: 0 });
        d.n++; if (m.w === 2) d.w++;
      }
    }
    for (const c of Object.values(cells)) { c.wr = c.n ? c.w / c.n : null; c.ci = wilson(c.w, c.n); }
    return cells;
  });
}
const mxArchMatchups = (scope) => mxMatchupsFor(t => [t.arch], scope, 'arch');
const mxMonMatchups = (scope) => mxMatchupsFor(t => [...new Set(t.ids)], scope, 'mon');

/* Every match a team played, with the opponent. */
function mxTeamMatches(t) {
  const out = [];
  for (const m of MX.matches) {
    if (m.a === t.id) out.push({ m, opp: MX.byId[m.b], res: m.w === 1 ? 'W' : m.w === 2 ? 'L' : 'T' });
    else if (m.b === t.id) out.push({ m, opp: MX.byId[m.a], res: m.w === 2 ? 'W' : m.w === 1 ? 'L' : 'T' });
  }
  return out.sort((a, b) => a.m.r - b.m.r);
}

/* ---- cores: pairs and the four-Pokémon families that define meta teams ---- */
function mxPairs(scope = mxScope(), minN = 5) {
  return mxMemoGet('pairs|' + scope.key, () => {
    const agg = mxAgg(scope), N = agg.N || 1;
    const c = {};
    for (const t of scope.teams) {
      const ids = [...new Set(t.ids)].sort();
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const k = ids[i] + '|' + ids[j];
        const x = c[k] || (c[k] = { a: ids[i], b: ids[j], n: 0, w: 0, l: 0 });
        x.n++; x.w += t.w || 0; x.l += t.l || 0;
      }
    }
    const out = Object.values(c).filter(x => x.n >= minN);
    for (const x of out) {
      x.share = x.n / N;
      x.lift = x.share / ((agg.sp[x.a].usage || 1e-9) * (agg.sp[x.b].usage || 1e-9));
      x.games = x.w + x.l; x.wr = x.games ? x.w / x.games : null; x.ci = wilson(x.w, x.games);
    }
    return out.sort((a, b) => b.n - a.n);
  });
}

/* Team families: the most common four-Pokémon core claims every team that contains it, then the
   next, until cores are rare. What Limitless calls a deck archetype. */
function mxFamilies(scope = mxScope(), minN = 0) {
  return mxMemoGet('fam|' + scope.key, () => {
    const floor = minN || Math.max(4, Math.round(scope.teams.length * 0.006));
    /* Every team's fifteen four-Pokemon cores are counted once; claiming a family subtracts its
       teams' cores. Recounting all remaining teams on every pass made the Teams page take 614 ms
       cold on 7,435 teams; this takes it to 164 ms. */
    const left = new Set(scope.teams), keysOf = new Map(), count = new Map();
    for (const t of left) {
      const ids = [...new Set(t.ids)].sort(), ks = [];
      for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) for (let c = b + 1; c < ids.length; c++) for (let d = c + 1; d < ids.length; d++) {
        const k = ids[a] + '|' + ids[b] + '|' + ids[c] + '|' + ids[d];
        ks.push(k); count.set(k, (count.get(k) || 0) + 1);
      }
      keysOf.set(t, ks);
    }
    const fams = [];
    for (let pass = 0; pass < 60 && left.size; pass++) {
      let best = null, bestN = 0;
      for (const [k, n] of count) if (n > bestN) { best = k; bestN = n; }
      if (!best || bestN < floor) break;
      const core = best.split('|');
      const members = [...left].filter(t => core.every(id => t.ids.includes(id)));
      for (const t of members) {
        left.delete(t);
        for (const k of keysOf.get(t)) { const n = count.get(k) - 1; if (n) count.set(k, n); else count.delete(k); }
      }
      const others = {};
      for (const t of members) for (const id of new Set(t.ids)) if (!core.includes(id)) mxTally(others, id);
      const w = members.reduce((s, t) => s + (t.w || 0), 0), l = members.reduce((s, t) => s + (t.l || 0), 0);
      const arch = {};
      for (const t of members) mxTally(arch, t.arch);
      fams.push({
        core, teams: members, n: members.length, share: members.length / (scope.teams.length || 1),
        others: Object.entries(others).sort((a, b) => b[1] - a[1]),
        w, l, games: w + l, wr: (w + l) ? w / (w + l) : null, ci: wilson(w, w + l),
        arch: Object.entries(arch).sort((a, b) => b[1] - a[1])[0][0],
        best: members.slice().sort((a, b) => (a.pl || 1e9) - (b.pl || 1e9) || (b.E.players || 0) - (a.E.players || 0))[0],
        top8: members.filter(t => t.pl && t.pl <= 8).length,
      });
    }
    return fams;
  });
}

/* ---- names and lookups ---- */
function mxSp(id) { return MX.dex.species[id] || null; }
function mxName(id) { const s = mxSp(id); return s ? s.n : String(id || '?'); }
function mxMoveName(id) { const d = MX.dex.moves[toId(id)]; return d ? d.n : id; }
function mxItemName(id) { const d = MX.dex.items[toId(id)]; return d ? d.n : id; }
function mxMegaLabel(id) {
  const s = mxSp(id);
  if (!s) return id;
  return s.mg ? 'Mega ' + s.bs + (s.fo.replace(/^Mega-?/, '') ? ' ' + s.fo.replace(/^Mega-?/, '') : '') : s.n;
}
/* Every legal base species (Megas fold into their base), for lists that should show the whole
   pool and not only what someone brought. */
function mxBaseSpecies() {
  return mxMemoGet('base|' + MX.ver, () => Object.entries(MX.dex.species).filter(([id, s]) => !s.mg && !s.tf).map(([id]) => id));
}
function mxMegasOf(id) { return Object.entries(MX.dex.species).filter(([k, s]) => s.mg && toId(s.bs) === toId((mxSp(id) || {}).bs || id)).map(([k]) => k); }

