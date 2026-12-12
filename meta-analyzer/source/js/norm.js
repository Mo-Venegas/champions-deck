/* ===== Normalising every source into one shape =====
   Runs in the browser (the live pull) and in Node (tools/update.js), so a team read by either
   is the same record. Plain functions on the global scope, like Champions Deck; the
   module.exports line at the end is ignored in a browser.

   A team:  {id, ev, pl, pn, cc, w, l, t, drop, mons:[{s, m, i, a, n, mv:[...]}]}
              s = species id as entered, m = Mega id when it holds its own stone
   An event:{id, src, name, date, end, players, kind, fmt, rounds, cut, url}
   A match: {ev, r, ph, a, b, w}   a/b are team ids; w 1 or 2 is the winner, 0 a tie */

/* Regulation windows, from Champions Deck's CHAMPIONS_REG (UTC). An official event belongs to
   the regulation it was played under, decided by its first day. */
var MX_REGS = [
  { id: 'M-A', from: Date.parse('2026-04-08T00:00:00Z'), to: Date.parse('2026-06-17T00:00:00Z') },
  { id: 'M-B', from: Date.parse('2026-06-17T00:00:00Z'), to: Date.parse('2026-09-09T02:00:00Z') },
  { id: 'M-C', from: Date.parse('2026-09-09T02:00:00Z'), to: Date.parse('2026-12-02T01:59:00Z') },
  /* 2.2.4: M-D, the official window (Deck 6.1.0's CHAMPIONS_REG). */
  { id: 'M-D', from: Date.parse('2026-12-02T02:00:00Z'), to: Date.parse('2027-03-03T01:59:00Z') },
];
function mxRegAt(ms) { for (const r of MX_REGS) if (ms >= r.from && ms < r.to) return r.id; return null; }
/* 2.6.1: the regulation a Limitless event was played under. Most organisers file M-D events as format
   CUSTOM and say the regulation in the name ("REG M-D", "Reg. M-D", "Reg MC", "Champions-MD"), and some
   leave an old format set while the name says the new one. The name wins; then the format field; else unknown. */
function mxRowReg(r) {
  const n = String((r && r.name) || '').normalize('NFKC');
  const m = n.match(/\bM-([A-Z])\b/) || n.match(/\b(?:reg(?:ulation)?|champions)\.?[\s\-|:]*M\.?\s?([A-Z])\b/i);
  if (m) return 'M-' + m[1].toUpperCase();
  return /^M-[A-Z]$/.test((r && r.format) || '') ? r.format : null;
}

function mxToId(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

/* Names the sources spell differently from the roster. Kept to cosmetic or naming variants. */
var MX_ALIAS = {
  mausholdfour: 'maushold', mausholdthree: 'maushold', vivillonfancy: 'vivillon',
  taurospaldea: 'taurospaldeacombat', taurospaldeacombatbreed: 'taurospaldeacombat',
  /* Champions' only Floette is Floette-Eternal (plain Floette is CHAMPIONS_NOT_IN_GAME), and the
     sources call it "Floette". */
  floette: 'floetteeternal', indeedeem: 'indeedee', indeedeemale: 'indeedee', indeedeefemale: 'indeedeef',
  basculegionm: 'basculegion', basculegionmale: 'basculegion', basculegionfemale: 'basculegionf',
  meowsticm: 'meowstic', meowsticmale: 'meowstic', meowsticfemale: 'meowsticf',
  oinkolognem: 'oinkologne', oinkolognefemale: 'oinkolognef', lycanroc: 'lycanroc',
  toxtricityamped: 'toxtricity', gourgeistaverage: 'gourgeist', pumpkabooaverage: 'pumpkaboo',
  aegislashshield: 'aegislash', mimikyudisguised: 'mimikyu', eiscueice: 'eiscue', morpekofullbelly: 'morpeko',
  squawkabillygreen: 'squawkabilly', palafinzero: 'palafin', zygarde50: 'zygarde', polteageistantique: 'polteageist',
  sinistchamasterpiece: 'sinistcha', ursalunabloodmoon: 'ursalunabloodmoon', ninetalesalolan: 'ninetalesalola',
};

/* Name or id -> roster id, base form. Megas named directly ("Charizard-Mega-Y") resolve to the
   base species plus the Mega, because a team lists the species and the stone. */
function mxResolver(dex) {
  const sp = dex.species;
  const byName = {};
  for (const [id, s] of Object.entries(sp)) { byName[mxToId(s.n)] = id; }
  const unresolved = {};
  function resolve(raw) {
    let k = mxToId(raw);
    if (!k) return null;
    if (sp[k] && !sp[k].mg) return k;
    if (MX_ALIAS[k] && sp[MX_ALIAS[k]]) return MX_ALIAS[k];
    if (byName[k] && !sp[byName[k]].mg) return byName[k];
    /* "charizardmegay" -> "charizard" */
    if (sp[k] && sp[k].mg) return mxToId(sp[k].bs);
    const megaCut = k.replace(/mega[xyz]?$/, '');
    if (megaCut !== k && sp[megaCut]) return megaCut;
    /* Gender and cosmetic suffixes: "indeedeef" exists, "indeedeem" does not. */
    for (const suf of ['f', 'm', 'female', 'male']) if (k.endsWith(suf) && sp[k.slice(0, -suf.length)]) return k.slice(0, -suf.length);
    /* Cosmetic form words ("Alcremie Rainbow Swirl", "Gastrodon East"): drop trailing words
       until a species matches. */
    const words = String(raw).split(/[\s-]+/);
    for (let n = words.length - 1; n >= 1; n--) {
      const p = mxToId(words.slice(0, n).join(''));
      if (sp[p] && !sp[p].mg) return p;
    }
    unresolved[raw] = (unresolved[raw] || 0) + 1;
    return k; // kept as given, so nothing is silently dropped; reported by the updater
  }
  /* The Mega a species becomes with this item, or null. */
  function megaOf(speciesId, item) {
    const m = dex.stoneToMega[mxToId(item)];
    if (!m || !sp[m]) return null;
    return mxToId(sp[m].bs) === mxToId((sp[speciesId] || {}).bs || speciesId) ? m : null;
  }
  /* A source naming the Mega itself ("Charizard-Mega-Y" in a replay). */
  function megaByName(raw) { const k = mxToId(raw); return sp[k] && sp[k].mg ? k : (byName[k] && sp[byName[k]].mg ? byName[k] : null); }
  return { resolve, megaOf, megaByName, unresolved };
}

function mxMon(R, name, item, ability, nature, moves) {
  const s = R.resolve(name);
  return { s, m: R.megaOf(s, item), i: item || '', a: ability || '', n: nature || '', mv: (moves || []).filter(Boolean) };
}

/* ---- Limitless Play (online) ---- */
function mxNormLimitless(row, standings, pairings, R) {
  const evId = 'lp:' + row.id;
  const date = row.date;
  /* Top cut: the players who appear in phase 2. Swiss-only events have no cut. */
  const cutPlayers = new Set();
  let maxPhase = 1;
  for (const p of pairings || []) { if ((p.phase || 1) > maxPhase) maxPhase = p.phase; }
  if (maxPhase > 1) for (const p of pairings) if (p.phase === maxPhase) { if (p.player1) cutPlayers.add(p.player1); if (p.player2) cutPlayers.add(p.player2); }
  const firstCutRound = maxPhase > 1 ? Math.min(...pairings.filter(p => p.phase === maxPhase).map(p => p.round)) : 0;
  let cut = 0;
  if (firstCutRound) cut = new Set(pairings.filter(p => p.phase === maxPhase && p.round === firstCutRound).flatMap(p => [p.player1, p.player2]).filter(Boolean)).size;
  const ev = { id: evId, src: 'lp', name: row.name, date, players: row.players, kind: 'online', fmt: row.format, rounds: Math.max(0, ...(pairings || []).map(p => p.round || 0)), cut, url: 'https://play.limitlesstcg.com/tournament/' + row.id + '/standings' };
  const teams = [], byPlayer = {};
  for (const s of standings || []) {
    if (!s.decklist || !s.decklist.length) continue;
    const id = evId + ':' + s.player;
    const t = {
      id, ev: evId, pl: s.placing || null, pn: s.name || s.player, cc: s.country || '',
      w: (s.record && s.record.wins) || 0, l: (s.record && s.record.losses) || 0, t: (s.record && s.record.ties) || 0,
      drop: s.drop || null, cut: cutPlayers.has(s.player) ? 1 : 0,
      mons: s.decklist.map(d => mxMon(R, d.id || d.name, d.item, d.ability, d.nature, d.attacks)),
    };
    teams.push(t); byPlayer[s.player] = id;
  }
  const matches = [];
  for (const p of pairings || []) {
    if (!p.player1 || !p.player2) continue; // byes
    const a = byPlayer[p.player1], b = byPlayer[p.player2];
    if (!a || !b) continue;
    const w = p.winner === p.player1 ? 1 : p.winner === p.player2 ? 2 : 0; // 0 tie, -1 double loss counts as 0
    matches.push({ ev: evId, r: p.round, ph: p.phase || 1, a, b, w });
  }
  return { event: ev, teams, matches };
}

/* ---- Limitless VGC (official circuit) ---- */
function mxNormOfficial(ev0, data, R) {
  const evId = 'vgc:' + ev0.id;
  const ev = {
    /* Noon UTC on the first and last day: midnight UTC shows as the day before in the Americas. */
    id: evId, src: 'vgc', name: ev0.name, date: new Date(ev0.start + 12 * 3600000).toISOString(), end: new Date(ev0.end + 12 * 3600000).toISOString(),
    players: data.players || null, kind: ev0.kind === 'event' ? 'official' : ev0.kind, fmt: mxRegAt(ev0.start + 12 * 3600000),
    rounds: data.rounds, cut: data.standings.filter(s => /topcut/.test(s.cls)).length || 0, day2: data.standings.filter(s => /day2/.test(s.cls)).length || 0,
    url: 'https://standings.limitlessvgc.com/' + ev0.id + '/standings',
  };
  const teams = [], byPid = {};
  for (const s of data.standings) {
    const list = data.teams[s.pid];
    let mons;
    if (list && list.length) mons = list.map(d => mxMon(R, d.slug || d.name, d.item, d.ability, d.nature, d.moves));
    else if (s.mons && s.mons.length) mons = s.mons.map(x => mxMon(R, x, '', '', '', []));
    else continue;
    const id = evId + ':' + s.pid;
    teams.push({ id, ev: evId, pl: s.placing || null, pn: s.name, cc: s.country, w: s.w, l: s.l, t: s.t, cut: /topcut/.test(s.cls) ? 1 : 0, day2: /day2/.test(s.cls) ? 1 : 0, open: list && list.length ? 1 : 0, mons });
    byPid[s.pid] = id;
  }
  const matches = [];
  for (const p of data.pairings) {
    const a = byPid[p.a], b = byPid[p.b];
    if (!a || !b) continue;
    matches.push({ ev: evId, r: p.round, ph: 1, a, b, w: p.w });
  }
  return { event: ev, teams, matches };
}

/* ---- Showdown replays ---- */
function mxNormReplay(rp, R) {
  const side = s => ({
    n: s.name, r: s.rating,
    team: s.team.map(x => R.resolve(x)),
    brought: s.brought.map(x => R.resolve(x)),
    leads: s.leads.map(x => R.resolve(x)),
    mega: s.mega ? R.megaByName(s.mega) : null,
    moves: Object.fromEntries(Object.entries(s.moves).map(([k, v]) => [R.resolve(k), v])),
  });
  return { id: rp.id, t: rp.uploadtime, rating: rp.rating, fmt: rp.format, w: rp.winner, turns: rp.turns, p1: side(rp.sides.p1), p2: side(rp.sides.p2) };
}

/* ---- the baked snapshot's compact form ----
   Teams and matches repeat the same strings thousands of times (event ids inside every team and
   match id, item and move names), so the build stores them once in a table and refers to them
   by number: a team as [event, player key, placing, name, country, w, l, t, flags, mons], a
   match as [team a, team b, round, phase, winner]. Unpacked once at load. */
function mxPackSnap(snap) {
  const tab = [], at = new Map();
  const S = x => { x = x == null ? '' : String(x); let i = at.get(x); if (i === undefined) { i = tab.length; tab.push(x); at.set(x, i); } return i; };
  const evIndex = new Map(snap.events.map((e, i) => [e.id, i]));
  const teams = snap.teams.filter(t => evIndex.has(t.ev));
  const teamIndex = new Map(teams.map((t, i) => [t.id, i]));
  return {
    ...snap, packed: 1, tab,
    teams: teams.map(t => [evIndex.get(t.ev), S(t.id.slice(t.ev.length + 1)), t.pl || 0, S(t.pn), S(t.cc), t.w || 0, t.l || 0, t.t || 0,
      (t.cut ? 1 : 0) | (t.day2 ? 2 : 0) | (t.open === 0 ? 4 : 0) | (t.drop ? 8 : 0),
      t.mons.map(m => [S(m.s), m.m ? S(m.m) : -1, S(m.i), S(m.a), S(m.n), m.mv.map(S)])]),
    matches: snap.matches.filter(m => teamIndex.has(m.a) && teamIndex.has(m.b)).map(m => [teamIndex.get(m.a), teamIndex.get(m.b), m.r, m.ph || 1, m.w]),
  };
}
function mxUnpackSnap(snap) {
  if (!snap || !snap.packed) return snap;
  const T = snap.tab, ev = snap.events;
  const teams = snap.teams.map(r => {
    const e = ev[r[0]];
    return {
      id: e.id + ':' + T[r[1]], ev: e.id, pl: r[2] || null, pn: T[r[3]], cc: T[r[4]], w: r[5], l: r[6], t: r[7],
      cut: r[8] & 1 ? 1 : 0, day2: r[8] & 2 ? 1 : 0, open: r[8] & 4 ? 0 : 1, drop: r[8] & 8 ? 1 : null,
      mons: r[9].map(m => ({ s: T[m[0]], m: m[1] < 0 ? null : T[m[1]], i: T[m[2]], a: T[m[3]], n: T[m[4]], mv: m[5].map(i => T[i]) })),
    };
  });
  const matches = snap.matches.map(r => ({ ev: teams[r[0]].ev, a: teams[r[0]].id, b: teams[r[1]].id, r: r[2], ph: r[3], w: r[4] }));
  const out = { ...snap, teams, matches };
  delete out.packed; delete out.tab;
  return out;
}


