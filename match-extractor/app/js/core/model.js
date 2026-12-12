/* Events + team preview -> one Match record.

   Everything the extractor reads lands here as timestamped observations; this file decides
   what they mean: which Pokémon each printed name is, who led, who was brought, what each one
   used and held, where turns start, and who won. Anything it cannot settle is written to
   match.review.issues rather than guessed silently. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const { toId } = CME;

  /* Raised whenever reading or interpreting saved reads improves: at startup the app
     rebuilds any saved game made with an older version from its stored reads. */
  const READER_VERSION = 11;   /* 11 (0.9.1): a result read before the first send-out belongs to the game before */
  /* Effects that are a Pokémon's turn not happening; they can be a turn's first line. */
  const TURN_OPENERS = new Set(['asleep', 'woke', 'recharge', 'tauntblock']);

  /* The opponent's name from the battle text. Arena lights behind the text box read as junk
     words in front of the name ("A BF No o - oo Nes 9% … Z sent out…"), so the first line naming
     them is often wrong. The name is the ending most of their lines share, word for word; among
     endings shared as widely, the longest ("Kevin QK", not "QK"). With nothing shared, the old
     choice stands (the team screen, else the first send-out line): a lone unconfirmed line is as
     likely junk ("J 17" for リュウ) and would hide the "name not read" warning.
     Measured on 2026-10-04 over 42 reads of 35 games: "A Z" became "Z", "4 - AsH" "AsH", the
     team screen's "Aga 3" and "Ocan" became "Aquila" and "Ocari" (five and seven lines each). */
  function voteName(names, fallback) {
    names = names.map(n => String(n || '').trim()).filter(Boolean);
    const count = new Map();
    /* Trainer names are one or two words of name characters; longer runs are arena scraps in
       front of them, and greyscale re-reads (2026-10-19) repeat such scraps often enough to
       outvote a real name. */
    const nameLike = x => /^[A-Za-z0-9._'-]+(?: [A-Za-z0-9._'-]+)?$/.test(x);
    for (const n of names) {
      const w = n.split(/\s+/);
      for (let k = 1; k <= Math.min(2, w.length); k++) { const s = w.slice(-k).join(' '); if (nameLike(s)) count.set(s, (count.get(s) || 0) + 1); }
    }
    let best = fallback && nameLike(fallback.trim()) ? fallback.trim() : '', bc = 1;
    for (const [s, c] of count) if (c > bc || (c === bc && c > 1 && s.length > best.length)) { best = s; bc = c; }
    return best;
  }

  const BRING = { singles: 3, doubles: 4 };
  const LEADS = { singles: 1, doubles: 2 };
  const SIDES = ['you', 'opp'];

  function emptySide() {
    return {
      preview: [],          /* team preview slots: {slot, id, confidence, candidates, crop, name} */
      brought: [], leads: [],
      mons: {},             /* id -> {id, name, moves[], knownMoves[], item, itemHow, ability, mega, fainted, faintTurn, firstTurn, lastTurn} */
    };
  }

  class MatchBuilder {
    constructor(lexicon, opts = {}) {
      this.lex = lexicon;
      this.opts = opts;
      this.parser = new CME.MessageParser(lexicon);
    }

    /* The saved form of a match keeps what was READ (raw) separately from what it MEANS, so
       fixing a misread line or an icon re-derives everything, and your manual corrections
       (overrides) are laid back on top.
       raw = {messages:[{t,text,conf}], extra:[events], moveMenus, hints, seen, leadsHint} */
    fromRaw(raw, preview, base = {}, overrides = null) {
      const events = [];
      for (const m of (raw.messages || []).slice().sort((a, b) => a.t - b.t)) {
        if (m.deleted) continue;
        for (const e of this.parser.parse(m.text)) events.push({ ...e, t: m.t, conf: m.conf });
      }
      for (const e of raw.extra || []) events.push({ ...e });
      events.sort((a, b) => a.t - b.t);
      /* Unreadable scraps before the first send-out are menu text, not battle. */
      const first = events.findIndex(e => e.type === 'switch_in' || e.type === 'move');
      if (first > 0) for (let i = first - 1; i >= 0; i--) if (events[i].type === 'text') events.splice(i, 1);
      /* Anything after the result is post-game menus or the next queue. */
      const cut = events.findIndex(e => e.type === 'result');
      const evs = cut >= 0 ? events.filter((e, i) => i <= cut || e.type === 'result') : events;
      /* Both sides' nameplates up at once = you are choosing moves = a turn is starting. Those
         moments mark turn starts even when the move menu itself was not read. */
      /* Move selection (the "Battle Info" button showing) marks each turn's start, even when
         the move menu itself was not read. One marker per stretch of selection. */
      const menus = (raw.moveMenus || []).slice();
      const hp = raw.hp || [];
      const sel = (raw.selecting || []).slice().sort((a, b) => a - b);
      for (let i = 0; i < sel.length; i++) if (i === 0 || sel[i] - sel[i - 1] > 3) menus.push({ t: sel[i], moves: [], marker: true });
      const match = this.build({ events: evs, preview, moveMenus: menus, hints: raw.hints || {}, seen: raw.seen, leadsHint: raw.leadsHint, picks: raw.picks, hp, targets: raw.targets, selecting: sel, summaries: raw.summaries || [] }, base);
      match.raw = raw;
      match.overrides = overrides || base.overrides || {};
      applyOverrides(match, this.lex);
      return match;
    }

    /* obs = {events:[{t,...}], preview:{you:[], opp:[]}, moveMenus:[{t,moves}], resultHint, hints:{format,mode,yourTeam,teamName,teamId,opponent}} */
    build(obs, base = {}) {
      const lex = this.lex;
      const hints = obs.hints || {};
      const match = {
        id: base.id || CME.gameId(base.playedAt || hints.playedAt, hints.opponent),
        deckId: base.deckId || null,
        deckNote: base.deckNote || null,     /* imported from Champions Deck: its note, kept as is */
        readerVersion: READER_VERSION,
        untimed: !!base.untimed,             /* imported without video times: turns print no clock */
        version: 1,
        createdAt: base.createdAt || new Date().toISOString(),
        playedAt: base.playedAt || hints.playedAt || null,
        source: base.source || obs.source || null,
        format: null, mode: hints.mode || 'unknown', regulation: hints.regulation || 'M-C',
        result: null, resultReason: null,
        opponent: { name: hints.opponent || '' }, player: { name: hints.playerName || '' },
        teamName: hints.teamName || '', teamId: hints.teamId || '',
        you: emptySide(), opp: emptySide(),
        turns: [], log: [], field: [],
        tags: base.tags || [], note: base.note || '',
        review: { issues: [], confirmed: false },
      };

      /* ---- species pools from team preview / your saved team ---- */
      const pools = { you: new Set(), opp: new Set() };
      for (const side of SIDES) {
        const slots = ((obs.preview || {})[side] || []);
        match[side].preview = slots.map((s, i) => ({
          slot: i, id: s.id || null, confidence: s.confidence || 0, via: s.via || null, candidates: s.candidates || [],
          crop: s.crop || null, name: s.name || null, item: s.item || null, previewId: s.previewId || null, learned: !!s.learned, types: s.types || null,
        }));
        for (const s of slots) if (s.id) pools[side].add(s.id);
      }
      for (const id of (hints.yourTeam || [])) pools.you.add(id);
      if (!match.you.preview.length && hints.yourTeam) match.you.preview = hints.yourTeam.map((id, i) => ({ slot: i, id, confidence: 1, candidates: [], crop: null, name: null }));

      /* Species each side was named with clearly somewhere in the game. */
      const seenPool = { you: new Set(), opp: new Set() };
      for (const e of obs.events || []) for (const m of [e.mon, ...(e.mons || [])]) {
        if (m && SIDES.includes(m.side) && !m.unresolved && m.ids && m.ids.length === 1 && (m.score || 0) >= 0.85) seenPool[m.side].add(m.ids[0]);
      }

      /* ---- name -> species id, per side ---- */
      const nickMap = { you: new Map(), opp: new Map() };
      findNicknames(match, obs.events || [], pools, nickMap, lex, obs.summaries || []);
      const resolve = (mon) => {
        if (!mon) return null;
        const side = mon.side;
        const pool = pools[side];
        let ids = mon.ids || [];
        if (nickMap[side].has(toId(mon.raw))) return nickMap[side].get(toId(mon.raw));
        if (!ids.length) {
          const k = toId(mon.raw);
          /* Nickname or unreadable: try the pool with a looser threshold before giving up. */
          const loose = lex.matchSpecies(mon.raw, { minScore: 0.6, pool: pool.size ? pool : null }) || poolPrefix(k, pool) ||
            /* No team preview (the recording starts late): the Pokémon this side was clearly
               named using elsewhere in the game ("mstcha fainted!" after "Sinistcha used…"). */
            (seenPool[side].size ? lex.matchSpecies(mon.raw, { minScore: 0.6, pool: seenPool[side] }) || poolPrefix(k, seenPool[side]) : null);
          if (loose) ids = loose.ids; else return 'unknown:' + (k || 'x');
        }
        const inPool = ids.filter(id => pool.has(id));
        if (inPool.length) return inPool[0];
        /* Not in the pool: prefer the plain form; a Mega message upgrades it later. */
        const plain = ids.find(id => !lex.byId.get(id) || !lex.byId.get(id).mega);
        return plain || ids[0];
      };
      const baseKey = id => (id && !id.startsWith('unknown:')) ? lex.baseIdOf(id) : id;
      /* A misread name with a title glued on ("sicistehathasleepy" for "Sinistcha the Sleepy"):
         the one known Pokémon of that side whose name its start resembles. Only against the
         side's six, never the whole Pokédex, and only when one stands clearly above the rest. */
      function poolPrefix(k, pool) {
        if (!k || k.length < 6 || !pool.size) return null;
        const scored = [...pool].map(id => {
          const name = toId(lex.speciesName(id));
          return { id, s: name.length >= 4 ? CME.similarity(k.slice(0, name.length), name) : 0 };
        }).sort((x, y) => y.s - x.s);
        const [top, next] = scored;
        return top && top.s >= 0.7 && (!next || top.s - next.s >= 0.15) ? { ids: [top.id], name: lex.speciesName(top.id), score: top.s } : null;
      }

      /* Per-side mon records are keyed by BASE species, so Baxcalibur and Mega Baxcalibur are
         one Pokémon. The final id (mega or not) is decided at the end. */
      const recs = { you: new Map(), opp: new Map() };
      const rec = (side, id) => {
        const k = baseKey(id);
        if (!recs[side].has(k)) recs[side].set(k, { id, ids: new Set([id]), name: id && !id.startsWith('unknown:') ? lex.speciesName(id) : id, moves: [], knownMoves: [], item: null, itemHow: null, ability: null, mega: false, fainted: false, faintTurn: null, firstTurn: null, lastTurn: null, firstT: null });
        const r = recs[side].get(k);
        r.ids.add(id);
        return r;
      };

      /* ---- walk the events ---- */
      const events = (obs.events || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
      /* A popup or line whose side was misread ("Kingambit's Chople Berry" taken as yours):
         when a side's six are known and the Pokémon is not among them but is among the other
         side's, it belongs to the other side. */
      const inPool = (side, m) => {
        const ids = m.ids && m.ids.length ? m.ids : [];
        return ids.some(id => [...pools[side]].some(p => baseKey(p) === baseKey(id)));
      };
      for (const ev of events) {
        for (const m of [ev.mon, ...(ev.mons || [])]) {
          if (!m || !SIDES.includes(m.side) || !(m.ids && m.ids.length)) continue;
          const other = m.side === 'you' ? 'opp' : 'you';
          if (pools[m.side].size >= 6 && !inPool(m.side, m) && inPool(other, m)) m.side = other;
        }
      }
      const active = { you: [], opp: [] };
      const leadsDone = { you: false, opp: false };
      const leads = { you: [], opp: [] };
      const oppNames = [];   /* every line naming the opponent; voted on after the loop */
      let firstName = '';
      let turn ={ n: 0, t: events.length ? events[0].t : 0, events: [] };
      const turns = [turn];
      let actedThisTurn = new Set();
      let sawMove = false;
      const firstSend = (events.find(e => e.type === 'switch_in') || {}).t;
      const menus = (obs.moveMenus || []).slice().sort((a, b) => a.t - b.t);
      let menuIdx = 0;
      let explicitTurns = events.some(e => e.type === 'turn');

      const newTurn = (t, n) => {
        if (turn.n > 0 && !turn.events.some(e => e.type === 'move')) { if (n && n > turn.n) turn.n = n; return; }
        turn = { n: n || turn.n + 1, t, events: [] };
        turns.push(turn); actedThisTurn = new Set();
      };

      /* One message read twice ("The opposing Aerodactyl used Tailwind!" three times in a
         second, once garbled): the same Pokémon using the same move again within 4 s, with no
         other move between, is the same line. Kept, it split one turn into three. */
      let lastMove = null;
      const repeat = e => {
        if (e.type !== 'move' || !e.mon) return false;
        const id = resolve(e.mon), key = e.mon.side + ':' + baseKey(id) + ':' + CME.toId(e.move || '');
        const same = lastMove && lastMove.key === key && e.t - lastMove.t < 4;
        lastMove = { key, t: e.t };
        return same;
      };

      for (const e of events) {
        if (repeat(e)) continue;
        /* A move menu means you are choosing: a new turn has started. The first one after
           both sides' leads is turn 1 (a switch before any move is then turn 1, not the lead). */
        while (menuIdx < menus.length && menus[menuIdx].t <= e.t) {
          const mm = menus[menuIdx];
          mm._active = active.you.slice();
          /* A turn cannot open on the aftermath of a move ("It's super effective…", a faint):
             a marker right before one was read mid-turn (a stray purple flash), not a turn start.
             But some effects are a Pokémon's own turn failing to happen, which can open a turn
             (2026-10-04: "Golisopod is fast asleep." after the owner picked his move was filed under the
             turn before, and that turn's HP line then took an animation-time reading). */
          const midTurn = (e.type === 'effect' && !TURN_OPENERS.has(e.effect)) || e.type === 'faint';
          if (!explicitTurns && !midTurn) {
            if (sawMove && turn.events.some(x => x.type === 'move')) newTurn(mm.t);
            else if (!sawMove && turn.n === 0 && leads.you.length && leads.opp.length) newTurn(mm.t, 1);
          }
          menuIdx++;
        }
        const x = { ...e };
        if (e.mon) { x.id = resolve(e.mon); x.side = e.mon.side; }
        /* Arena scraps read as a send-out ("Go 2% Ce RRO TR - RACISTS a SEN A , 9%, of o!"):
           no line sends out more than two, so three or more unreadable names from one line are
           junk. Odd names alone are not: an opponent's Pokémon was really called "Z #1". */
        if (e.type === 'switch_in' && e.mon && String(x.id).startsWith('unknown:') &&
          events.filter(o => o.type === 'switch_in' && o.text === e.text && o.t === e.t).length >= 3) continue;
        /* A name the parser couldn't place but the nickname checks did: no longer unresolved,
           or the replay skips every line of it (Mega Charizard "MetalGreymon" never came out). */
        if (e.mon && e.mon.unresolved && x.id && !String(x.id).startsWith('unknown:')) x.mon = { ...e.mon, unresolved: false };
        if (e.trainer && x.side === 'opp') oppNames.push(e.trainer);
        /* First line naming each Pokémon (its send-out line may have been missed). */
        if (x.id && !String(x.id).startsWith('unknown:') && e.type !== 'panel_ability') { const r0 = rec(x.side, x.id); if (r0.firstSeen == null) r0.firstSeen = e.t; }

        switch (e.type) {
          case 'turn': newTurn(e.t, e.n); break;
          case 'prompt':
            /* "What will X do?" opens a turn: the first one after the leads is turn 1, so
               start-of-turn things (Mega Evolution) land in it rather than in the lead phase. */
            if (!explicitTurns && sawMove && turn.events.some(y => y.type === 'move')) newTurn(e.t);
            else if (!explicitTurns && !sawMove && turn.n === 0 && turn.events.some(y => y.type === 'switch_in')) newTurn(e.t, 1);
            break;
          case 'switch_in': {
            const r = rec(x.side, x.id);
            if (r.firstT == null) r.firstT = e.t;
            if (r.firstTurn == null) r.firstTurn = turn.n;
            r.lastTurn = turn.n;
            if (!sawMove && turn.n === 0 && !leadsDone[x.side]) { if (!leads[x.side].includes(baseKey(x.id))) leads[x.side].push(baseKey(x.id)); }
            active[x.side] = active[x.side].filter(k => k !== baseKey(x.id));
            active[x.side].push(baseKey(x.id));
            if (e.trainer && x.side === 'opp' && !firstName) firstName = e.trainer;
            break;
          }
          case 'switch_out':
            active[x.side] = active[x.side].filter(k => k !== baseKey(x.id));
            break;
          case 'move': {
            if (!sawMove) { sawMove = true; leadsDone.you = leadsDone.opp = true; if (turn.n === 0) newTurn(e.t, 1); }
            const r = rec(x.side, x.id);
            const key = x.side + ':' + baseKey(x.id);
            /* Heuristic turn break: the same Pokémon acting twice. Explicit markers win. */
            if (!explicitTurns && actedThisTurn.has(key) && !/^(struggle)$/i.test(e.move)) newTurn(e.t);
            actedThisTurn.add(key);
            if (e.move && !r.moves.includes(e.move)) r.moves.push(e.move);
            if (r.firstTurn == null) r.firstTurn = turn.n;
            r.lastTurn = turn.n;
            if (!active[x.side].includes(baseKey(x.id))) active[x.side].push(baseKey(x.id));
            break;
          }
          case 'faint': {
            const r = rec(x.side, x.id);
            r.fainted = true; r.faintTurn = turn.n; r.lastTurn = turn.n;
            active[x.side] = active[x.side].filter(k => k !== baseKey(x.id));
            break;
          }
          case 'mega_react': case 'mega': {
            const r = rec(x.side, x.id);
            r.mega = true;
            if (e.item) { r.item = e.item; r.itemHow = 'mega'; }
            break;
          }
          case 'item': {
            const r = rec(x.side, x.id);
            if (!r.item || r.itemHow === 'received') { r.item = e.item; r.itemHow = e.how; }
            break;
          }
          case 'ability': { const r = rec(x.side, x.id); if (!r.ability) r.ability = e.ability; break; }
          case 'stat': case 'status': case 'effect':
            if (x.id && e.mon) rec(x.side, x.id);
            break;
          case 'result':
            /* 0.9.1 (the owner, 2026-12-08: "I thought I won the game against Staraptor"): a result read before this game's
               first send-out is the end of the game before it, caught by the split; it never decides this one */
            if (firstSend != null && e.t < firstSend) break;
            if (!match.result) { match.result = e.result; match.resultReason = e.reason || 'screen'; }
            if (e.reason === 'forfeit' && e.who && !/^you$/i.test(e.who)) { oppNames.push(e.who); firstName = firstName || e.who; }
            break;
          case 'opponent': oppNames.push(e.name); firstName = firstName || e.name; break;
          case 'weather': case 'terrain': case 'field':
            match.field.push({ t: e.t, turn: turn.n, kind: e.type, what: e.weather || e.terrain || e.field, phase: e.phase, side: e.side || null });
            break;
        }
        turn.events.push(x);
        match.log.push({ t: e.t, turn: turn.n, text: e.text, type: e.type });
      }
      /* The team-select read is one vote; it stands when nothing else agrees. */
      match.opponent.name = voteName([match.opponent.name, ...oppNames], match.opponent.name || firstName);

      /* ---- your full movesets from the move menu ----
         A menu belongs to a Pokémon that can learn every move on it, preferably one on the
         field when it appeared and one seen using some of those moves. Each Pokémon keeps the
         four moves its menus showed most often (a misread fifth drops out). */
      for (const mm of menus) {
        if (!mm.moves.length) continue;   /* turn markers carry no moves */
        const menuSet = new Set(mm.moves);
        let best = null, bestScore = 0;
        for (const [k, r] of recs.you) {
          if (!r.id || r.id.startsWith('unknown:') || !mm.moves.every(mv => lex.canLearn(r.id, mv))) continue;
          const overlap = r.moves.filter(m => menuSet.has(m)).length;
          const score = overlap * 2 + ((mm._active || []).includes(k) ? 3 : 0) + (mm.mon && toId(mm.mon) === toId(r.name) ? 2 : 0);
          if (score > bestScore) { best = r; bestScore = score; }
        }
        if (!best) continue;
        best.menuCounts = best.menuCounts || new Map();
        for (const m of mm.moves) best.menuCounts.set(m, (best.menuCounts.get(m) || 0) + 1);
      }
      for (const r of recs.you.values()) if (r.menuCounts) {
        /* Moves it was seen using are certain; the menus fill the rest, most-shown first. A
           partial menu shared with its partner (Taunt/Protect) then can't push out a used move. */
        r.knownMoves = [...new Set(r.moves)].slice(0, 4);
        for (const [m] of [...r.menuCounts.entries()].sort((a, b) => b[1] - a[1])) if (r.knownMoves.length < 4 && !r.knownMoves.includes(m)) r.knownMoves.push(m);
        delete r.menuCounts;
      }

      /* ---- format ---- */
      const leadCount = Math.max(leads.you.length, leads.opp.length);
      const fd = decideFormat(obs.hp || [], events, hints, leadCount, turns);
      match.format = fd.format;
      match.formatHow = fd.how;
      const fmt = match.format || 'doubles';

      /* ---- finalise mons, ids, brought, leads ---- */
      for (const side of SIDES) {
        const finalId = r => {
          if (r.id && r.id.startsWith('unknown:')) return r.id;
          /* The pool (team preview / your team) is authoritative for the form... */
          let id = r.id;
          for (const pid of pools[side]) if (baseKey(pid) === baseKey(r.id)) { id = pid; break; }
          /* ...except that a Mega Evolution seen in battle upgrades it. */
          const sp = lex.byId.get(id);
          if (r.mega && !(sp && sp.mega)) {
            const byStone = r.item && lex.megaForStone(r.item);
            const megas = lex.megaOf(baseKey(id));
            id = byStone || (megas.length === 1 ? megas[0] : id);
          }
          return id;
        };
        /* Nameplates read from screenshots: seen on the field, so brought. */
        for (const id of ((obs.seen || {})[side] || [])) {
          const r = rec(side, id);
          if (r.firstT == null) r.firstT = 1e8;
        }
        if (!leads[side].length && obs.leadsHint && obs.leadsHint[side]) leads[side] = obs.leadsHint[side].map(baseKey);
        /* Their send-out line was missed: the first of theirs seen in the battle led. */
        if (!leads[side].length) leads[side] = [...recs[side].entries()].filter(([, r]) => r.firstSeen != null)
          .sort((a, b) => a[1].firstSeen - b[1].firstSeen).slice(0, LEADS[fmt]).map(([k]) => k);
        const keyToId = new Map();
        for (const [k, r] of recs[side]) {
          const id = finalId(r);
          keyToId.set(k, id);
          match[side].mons[id] = {
            id, name: id.startsWith('unknown:') ? id.slice(8) : lex.speciesName(id),
            moves: r.moves, knownMoves: r.knownMoves, item: r.item, itemHow: r.itemHow, ability: r.ability,
            mega: r.mega, fainted: r.fainted, faintTurn: r.faintTurn, firstTurn: r.firstTurn, lastTurn: r.lastTurn,
          };
        }
        match[side].leads = leads[side].map(k => keyToId.get(k)).filter(Boolean).slice(0, LEADS[fmt]);
        /* Brought: leads first, then the rest in the order they came in. */
        const order = [...recs[side].entries()].sort((a, b) => (a[1].firstT ?? a[1].firstSeen ?? 1e9) - (b[1].firstT ?? b[1].firstSeen ?? 1e9)).map(([k]) => keyToId.get(k));
        /* A name matched to no species is often a second reading of one that was ("ZEEHIR" and
           "Z #1", one Ampharos): it only takes a place no known Pokémon needs, so it can't push
           one out (it had pushed out the Mega Gardevoir that came in last). */
        const all = [...new Set([...match[side].leads, ...order])];
        let room = BRING[fmt] - all.filter(id => !id.startsWith('unknown:')).length;
        match[side].brought = all.filter(id => !id.startsWith('unknown:') || room-- > 0).slice(0, BRING[fmt]);
        /* Your picks from Standing By are the truth for your side: all four you brought, in
           pick order, the first one or two leading, even ones that never came out. */
        if (side === 'you' && obs.picks && obs.picks.length) {
          const toFinal = id => keyToId.get(baseKey(id)) || id;
          match.you.brought = obs.picks.map(toFinal).slice(0, BRING[fmt]);
          match.you.leads = match.you.brought.slice(0, LEADS[fmt]);
          match.you.picksRead = true;
        }
        /* Keep team preview in step: the slot that showed Baxcalibur is the Mega Baxcalibur
           that battled, and export needs brought/leads to be members of the six. */
        for (const p of match[side].preview) {
          if (!p.id) continue;
          const fin = keyToId.get(baseKey(p.id));
          if (fin && fin !== p.id) { p.previewId = p.id; p.id = fin; }
          /* Items read off the team select screen (your side shows them). */
          if (p.item) {
            const m = match[side].mons[p.id] || (match[side].mons[p.id] = { id: p.id, name: lex.speciesName(p.id), moves: [], knownMoves: [], item: null, itemHow: null, ability: null, mega: false, fainted: false, faintTurn: null, firstTurn: null, lastTurn: null });
            if (!m.item || m.itemHow === 'revealed') { m.item = p.item; m.itemHow = 'team select'; }
          }
        }
        /* Abilities named on the switch-in screen go to the one of your Pokémon that can have
           them (a species' possible abilities rarely overlap within a team). */
        if (side === 'you') for (const e of events) {
          if (e.type !== 'panel_ability') continue;
          const fits = Object.values(match.you.mons).filter(m => { const sp = lex.byId.get(m.id) || lex.byId.get(baseKey(m.id)); return sp && (sp.abilities || []).includes(e.ability); });
          if (fits.length === 1 && !fits[0].ability) fits[0].ability = e.ability;
        }
        /* The summary screen (Battle Info / Show Summary): the exact moveset in its in-game
           order, PP left, ability and held item of each of your Pokémon you looked at. Each
           view is matched to its Pokémon by held item (unique in a team), ability and
           moves it can learn. The latest view of a Pokémon wins (PP only goes down). */
        if (side === 'you') applySummaries(match, obs.summaries || [], turns, lex, baseKey);
        if (side === 'opp') summaryBrought(match, obs.summaries || [], fmt, lex);
        /* Moves from your saved build, only where the move menu was never read. */
        const bm = (hints.builderMoves || {});
        /* Moves seen (menus, used) are certain; your saved build only fills the slots still
           open, and is kept apart (buildMoves) since the build may have changed since. */
        for (const m of Object.values(match[side].mons)) {
          if (side !== 'you') continue;
          const have = [...new Set([...(m.knownMoves || []), ...(m.moves || [])])];
          const set = bm[m.id] || bm[baseKey(m.id)];
          if (have.length >= 4 || !set || !set.length) continue;
          if (!have.length) { m.knownMoves = set.slice(0, 4); m.knownMovesFrom = 'builder'; continue; }
          const add = set.filter(x => x && !have.includes(x)).slice(0, 4 - have.length);
          if (add.length) m.buildMoves = add;
        }
      }

      /* ---- result by elimination if no result screen was read ---- */
      if (!match.result) {
        const fainted = side => Object.values(match[side].mons).filter(m => m.fainted).length;
        if (fainted('opp') >= BRING[fmt] && fainted('you') < BRING[fmt]) { match.result = 'win'; match.resultReason = 'all-fainted'; }
        else if (fainted('you') >= BRING[fmt] && fainted('opp') < BRING[fmt]) { match.result = 'loss'; match.resultReason = 'all-fainted'; }
        else if (obs.resultHint) { match.result = obs.resultHint.result; match.resultReason = obs.resultHint.reason || 'screen'; }
      }

      for (const side of SIDES) for (const [k, id] of nickMap[side]) {
        const m = Object.values(match[side].mons).find(x => baseKey(x.id) === baseKey(id));
        const slot = match[side].preview.find(p => p.via === 'nickname' && baseKey(p.id) === baseKey(id));
        if (m && slot) m.nickname = slot.name;
      }
      match.turns = turns.filter(t => t.events.length || t.n > 0);
      match.turnCount = Math.max(0, ...match.turns.map(t => t.n));
      attachHp(match, obs.hp || [], obs.selecting || []);
      inferTargets(match);
      attachTargets(match, obs.targets || [], obs.hp || []);
      this.review(match, fmt);
      return match;
    }

    review(match, fmt) {
      const issues = match.review.issues = [];
      const add = (level, code, msg, extra) => issues.push({ level, code, msg, ...extra });
      const src = match.source || {};
      if (src.decoder === 'playback' || src.decoder === 'seeking' || (src.samplesPerSecond != null && src.samplesPerSecond < 2.5)) {
        /* Playback that still sampled nearly every 0.2 s reads about as well as fast decoding. */
        const level = src.samplesPerSecond != null && src.samplesPerSecond >= 3.5 ? 'info' : 'warn';
        const how = src.decoder === 'seeking' ? 'frame by frame, because the window was hidden'
          : `by video playback${src.decoderNote && /cannot decode/.test(src.decoderNote) ? ", since this browser's fast decoder can't read this video format (Edge can)" : ''}`;
        add(level, 'decoder', `Read ${how}. Some text may have been missed${level === 'warn' ? '; check the log against the video' : ''}.`);
      }
      if (!match.format) add('warn', 'format', 'Could not tell singles from doubles (no nameplates or send-out lines read). Set it by hand.');
      if (!match.result) add('warn', 'result', 'No result screen was read and neither side was fully knocked out. Set the result by hand.');
      /* Opponent names in other scripts come out as scraps ("A CN ™ Zr -EF-%"); say so. */
      const on = (match.opponent && match.opponent.name || '').trim();
      if (!on) add('warn', 'opponent', "The opponent's name was not read. Set it by hand if you want it.");
      else if (/[^A-Za-z0-9 ._'-]/.test(on) || (on.split(/\s+/).length >= 3 && on.split(/\s+/).filter(w => w.length <= 2).length >= 2))
        add('warn', 'opponent', `The opponent's name reads "${on}", which looks misread (a name in another script, perhaps). Set it by hand if you want it.`);
      for (const side of SIDES) {
        const label = side === 'you' ? 'Your' : "Opponent's";
        const unk = Object.keys(match[side].mons).filter(id => id.startsWith('unknown:'));
        for (const id of unk) add('warn', 'unknown-mon', `${label} Pokémon "${id.slice(8)}" could not be matched to a species (nickname or unreadable).`, { side, id });
        if (match[side].brought.length < BRING[fmt]) add(side === 'opp' ? 'info' : 'warn', 'brought', `${label} side: only ${match[side].brought.length} of ${BRING[fmt]} brought Pokémon were seen.`, { side });
        const low = match[side].preview.filter(p => !p.id || p.confidence < 0.6);
        if (match[side].preview.length && low.length) add('warn', 'preview', `${label} team preview: ${low.length} icon(s) need confirming.`, { side, slots: low.map(p => p.slot) });
        if (!match[side].preview.length) add('info', 'preview-missing', `${label} team preview was not captured.`, { side });
      }
      const unparsed = match.log.filter(l => l.type === 'text').length;
      if (unparsed) add('info', 'unparsed', `${unparsed} message(s) were read but not understood; they are kept in the log.`);
    }
  }

  /* Singles or doubles. the owner, 2026-10-03: "just sees if it's one Pokemon or two Pokemon in the
     game", after a game read as neither. The nameplates say it directly: while moves are
     picked, a doubles game shows two on a side, a singles game never more than one. Measured
     on his 31 games: every doubles game had dozens of two-plate reads, no singles game had
     one. Then send-out lines naming two at once ("Go! A and B!"), then what the team screen
     said, then how many led. A format chosen on the New game page wins over all of it. */
  function decideFormat(snaps, events, hints, leadCount, turns = []) {
    if (hints.format && hints.format !== 'auto' && hints.formatBy === 'user') return { format: hints.format, how: 'chosen' };
    const two = snaps.filter(s => (s.plates || []).length >= 2).length;
    if (two >= 3) return { format: 'doubles', how: 'two on the field' };
    if (snaps.length >= 8 && two === 0) return { format: 'singles', how: 'one on the field' };
    const pairs = events.filter(e => e.type === 'switch_in' && !e.forced && e.mon &&
      events.some(x => x !== e && x.type === 'switch_in' && x.text === e.text && x.mon && x.mon.side === e.mon.side && x.mon.name !== e.mon.name)).length;
    if (pairs >= 2) return { format: 'doubles', how: 'two sent out at once' };
    /* Two different Pokémon of one side using moves in the same turn: only doubles allows it.
       Works when the game's start is missing (no leads, no team screen). */
    const both = turns.filter(t => ['you', 'opp'].some(side => new Set(t.events.filter(e => e.type === 'move' && e.side === side && e.id && !String(e.id).startsWith('unknown:')).map(e => e.id)).size >= 2)).length;
    if (both >= 2) return { format: 'doubles', how: 'two acted in a turn' };
    if (hints.format && hints.format !== 'auto') return { format: hints.format, how: 'team screen' };
    if (leadCount >= 2) return { format: 'doubles', how: 'two led' };
    if (leadCount === 1) return { format: 'singles', how: 'one led' };
    return { format: null, how: null };
  }

  /* Nicknames. Battle text names a Pokémon by its nickname, so one nicknamed after another
     species reads as that species: the owner's opponent had a Maushold called "Ditto", logged as
     Ditto. Two things give it away together: the name used a move its species cannot learn
     (Ditto has only Transform, and it used Population Bomb), and the icon in its team-select
     slot looked like a species that can. Then the name is that species' nickname. The slot
     keeps the nickname in .name; the Pokémon gets .nickname once built. */
  function findNicknames(match, events, pools, nickMap, lex, sums = []) {
    const base = id => lex.baseIdOf(id);
    for (const side of SIDES) {
      const slots = match[side].preview;
      const revealed = side === 'opp' ? revealLinks(slots, events, sums, lex) : new Map();
      if (slots.length < 6) { nicknamesNoSpecies(side, slots, events, pools, nickMap, lex, revealed); continue; }
      const used = new Map();
      for (const e of events) {
        if (e.type !== 'move' || !e.move || !e.mon || e.mon.side !== side || !(e.mon.ids && e.mon.ids.length)) continue;
        const k = toId(e.mon.raw);
        const u = used.get(k) || { raw: e.mon.raw, ids: e.mon.ids, moves: new Set() };
        u.moves.add(e.move);
        if (!/^[A-Z]/.test(u.raw || '') && /^[A-Z]/.test(e.mon.raw || '')) u.raw = e.mon.raw;   /* keep a capitalised reading */
        used.set(k, u);
      }
      for (const [k, u] of used) {
        const moves = [...u.moves];
        /* Rebuilt a second time, the slot already says so: keep it. */
        const known = slots.find(s => s.via === 'nickname' && s.id && toId(s.name) === k);
        if (known) { pools[side].add(known.id); nickMap[side].set(k, known.id); continue; }
        if (!moves.some(mv => !u.ids.some(id => lex.canLearn(id, mv)))) continue;
        const slot = slots.find(s => s.id && u.ids.some(id => base(id) === base(s.id)));
        if (!slot) continue;
        const pick = (slot.candidates || []).find(c => !u.ids.some(id => base(id) === base(c.id)) && moves.every(mv => lex.canLearn(c.id, mv)));
        if (!pick || slots.some(s => s !== slot && s.id && base(s.id) === base(pick.id))) continue;
        pools[side].delete(slot.id);
        slot.id = pick.id; slot.via = 'nickname'; slot.name = String(u.raw || '').replace(/^the opposing\s+/i, '').trim();
        slot.confidence = Math.max(pick.score || 0, 0.75);
        pools[side].add(pick.id);
        nickMap[side].set(k, pick.id);
      }
      nicknamesNoSpecies(side, slots, events, pools, nickMap, lex, revealed);
    }
  }

  /* What the Battle Info screen shows links a name to a picture. It lists their six in
     team-preview order (the same icons as team select) with an HP % on each one revealed so
     far, so the slot that gains a % after "X sent out <name>!" is <name>, whatever the name
     says. the owner, 2026-10-04: nicknames "won't always have a Mega line or defining move", and
     someone could "name a Maushold Sinistcha". Measured: "MetalGreymon" sent out at 245 s,
     the Charizard slot first shows a % at 251 s.
     The screen is only read when the owner opens Battle Info or picks a switch-in, so many sends have
     no summary after them; those get no link. A slot counts as revealed in a stretch only if
     most of that stretch's summary reads show it (a lone misread "0%" is not a reveal).
     Returns name key -> slot. */
  function revealLinks(slots, events, sums, lex) {
    const out = new Map();
    if (slots.length < 6 || !sums.length) return out;
    const base = id => lex.baseIdOf(id);
    /* First appearances of each name; names sent out together (doubles) are one group. */
    const groups = [], seenKeys = new Set();
    for (const e of events) {
      if (e.type !== 'switch_in' || !e.mon || e.mon.side !== 'opp') continue;
      const k = toId(e.mon.raw);
      if (!k || seenKeys.has(k)) continue;
      seenKeys.add(k);
      const g = groups[groups.length - 1];
      const one = { k, ids: e.mon.ids || [] };
      if (g && e.t - g.t < 1) g.names.push(one); else groups.push({ t: e.t, names: [one] });
    }
    const sorted = sums.filter(s => s.opp && s.opp.length).slice().sort((a, b) => a.t - b.t);
    const shown = (from, to) => {
      const win = sorted.filter(s => s.t > from && s.t < to);
      if (!win.length) return null;
      const n = new Map();
      for (const s of win) for (const o of s.opp) if (o.pct != null) n.set(o.slot, (n.get(o.slot) || 0) + 1);
      return new Set([...n].filter(([, c]) => c * 2 > win.length).map(([slot]) => slot));
    };
    let before = shown(-1, groups.length ? groups[0].t : Infinity) || new Set();
    const taken = new Set();   /* slots an earlier name already accounts for */
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i], now = shown(g.t, i + 1 < groups.length ? groups[i + 1].t : Infinity);
      if (!now) {   /* no Battle Info read in this stretch: only what the names say */
        for (const nm of g.names) { const s = slots.find(x => x.id && nm.ids.some(id => base(id) === base(x.id))); if (s) taken.add(s); }
        continue;
      }
      let fresh = [...now].filter(sl => !before.has(sl)).map(sl => slots[sl]).filter(s => s && s.id && !taken.has(s));
      let names = g.names.slice();
      /* A name that is its slot's species takes that slot; what is left is matched one to one. */
      for (const nm of g.names) {
        const s = fresh.find(x => nm.ids.some(id => base(id) === base(x.id)));
        if (s) { fresh = fresh.filter(x => x !== s); names = names.filter(x => x !== nm); }
      }
      if (names.length === 1 && fresh.length === 1) out.set(names[0].k, fresh[0]);
      for (const sl of now) { before.add(sl); if (slots[sl]) taken.add(slots[sl]); }
    }
    return out;
  }

  /* Nicknames the move check above can't catch.
     A. A species name on another species ("Sinistcha" on a Maushold): when Battle Info shows
        the name revealed a slot whose icon is something else, and that species is nowhere in
        their six (nor among the slot's icon look-alikes, which would make it an icon misread).
     B. Names that are no species at all ("MetalGreymon", 2026-10-04: a Mega Charizard Y the log
        and replay lost, while the summary screen's Charizard sat beside it with no moves).
        Strongest first:
        1. The game names it: "…has Mega Evolved into Mega Charizard!", or its Mega Stone.
        2. Battle Info: the slot it revealed (revealLinks).
        3. Elimination: the team-preview slots no other name accounts for, kept only if that
           species can learn every move it used, can Mega Evolve if it did, and has any ability
           its popups showed. Taken only when exactly one slot is left and the name was sent out
           or read more than once, so a one-off misread ("Rarctin" for Raichu) never takes a
           slot. Checked: "Z #1" in a doubles game used Cotton Guard and Charge, and was the
           Ampharos that Battle Info showed revealed. */
  function nicknamesNoSpecies(side, slots, events, pools, nickMap, lex, revealed = new Map()) {
    const base = id => lex.baseIdOf(id);
    const label = (slot, raw) => { slot.via = 'nickname'; slot.name = String(raw || '').replace(/^the opposing\s+/i, '').trim(); };
    const seen = new Map();
    const claimed = new Set();
    const named = new Map();   /* names that read as a species: key -> {raw, ids} */
    for (const e of events) {
      if (!e.mon || e.mon.side !== side) continue;
      if (e.mon.ids && e.mon.ids.length) {
        for (const id of e.mon.ids) claimed.add(base(id));
        const k = toId(e.mon.raw);
        if (k && !named.has(k)) named.set(k, { raw: e.mon.raw, ids: e.mon.ids });
        continue;
      }
      const k = toId(e.mon.raw);
      if (!k || nickMap[side].has(k)) continue;
      const u = seen.get(k) || { raw: e.mon.raw, n: 0, sentOut: false, moves: new Set(), mega: false, into: null, stone: null, abilities: new Set() };
      u.n++;
      if (e.type === 'switch_in') u.sentOut = true;
      if (e.type === 'move' && e.move) u.moves.add(e.move);
      if (e.type === 'mega' || e.type === 'mega_react') u.mega = true;
      if (e.type === 'mega' && e.into) { const sp = lex.matchSpecies(e.into, { minScore: 0.8 }); if (sp && sp.ids.length) u.into = base(sp.ids[0]); }
      if (e.type === 'mega_react' && e.item) { const st = lex.megaForStone(e.item); if (st) u.stone = base(st); }
      if (e.type === 'ability' && e.ability) u.abilities.add(e.ability);
      seen.set(k, u);
    }
    const realNames = new Set(claimed);   /* species seen under their own name */
    for (const id of nickMap[side].values()) claimed.add(base(id));
    /* A */
    for (const [k, nm] of named) {
      const slot = revealed.get(k);
      if (!slot || nickMap[side].has(k)) continue;
      const nb = new Set(nm.ids.map(base));
      if (nb.has(base(slot.id)) || slots.some(s => s.id && nb.has(base(s.id)))) continue;
      if ((slot.candidates || []).some(c => c.id && nb.has(base(c.id)))) continue;
      label(slot, nm.raw);
      pools[side].add(slot.id);
      nickMap[side].set(k, slot.id);
      claimed.add(base(slot.id));
    }
    /* B */
    for (const [k, u] of seen) {
      let slot = null, id = null;
      const said = u.stone || u.into;
      const known = slots.find(s => s.via === 'nickname' && s.id && toId(s.name) === k);   /* rebuilt: the slot already says so */
      if (known) { slot = known; id = known.id; }
      else if (said) {
        slot = slots.find(s => s.id && base(s.id) === said) || null;
        id = slot ? slot.id : said;
        /* Already seen under its own name: a misread of that name ("D ' on posing Delphox"), not a nickname. */
        if (realNames.has(said)) slot = null;
      } else if (revealed.get(k) && !claimed.has(base(revealed.get(k).id))) {
        slot = revealed.get(k); id = slot.id;
      } else {
        if (!(u.sentOut || u.n >= 2) || (!u.moves.size && !u.mega && !u.abilities.size)) continue;
        const fits = s => {
          const forms = [s.id, ...lex.species.filter(x => x.mega && base(x.id) === base(s.id)).map(x => x.id)];
          if (u.mega && forms.length < 2) return false;
          if ([...u.moves].some(mv => !forms.some(f => lex.canLearn(f, mv)))) return false;
          const abil = new Set(forms.flatMap(f => (lex.byId.get(f) || {}).abilities || []));
          return [...u.abilities].every(a => abil.has(a));
        };
        const left = slots.filter(s => s.id && !s.id.startsWith('unknown:') && !claimed.has(base(s.id)) && fits(s));
        if (left.length !== 1) continue;
        slot = left[0]; id = slot.id;
      }
      if (slot) label(slot, u.raw);
      pools[side].add(id);
      nickMap[side].set(k, id);
      claimed.add(base(id));
    }
  }

  function applySummaries(match, sums, turns, lex, baseKey) {
    const S = match.you;
    const cands = [...new Set([...S.preview.map(p => p.id), ...Object.keys(S.mons)].filter(id => id && !id.startsWith('unknown:')))];
    const abilitiesOf = id => { const a = lex.byId.get(id), b = lex.byId.get(baseKey(id)); return [...((a && a.abilities) || []), ...((b && b.abilities) || [])]; };
    const turnAt = t => { let n = 0; for (const tr of turns) if (tr.t != null && tr.t <= t) n = tr.n; return n; };
    for (const s of sums.slice().sort((a, b) => a.t - b.t)) {
      const scored = cands.map(id => {
        const m = S.mons[id];
        let sc = 0;
        if (s.item && m && m.item === s.item) sc += 3;
        if (s.ability && abilitiesOf(id).includes(s.ability)) sc += 2;
        const moves = s.moves.map(x => x.name);
        if (moves.length && moves.every(mv => lex.canLearn(id, mv) || lex.canLearn(baseKey(id), mv))) sc += 2;
        else if (moves.length) sc -= 3;
        return { id, sc };
      }).sort((a, b) => b.sc - a.sc);
      if (!scored.length || scored[0].sc < 3 || (scored[1] && scored[1].sc === scored[0].sc)) continue;
      const id = scored[0].id;
      const m = S.mons[id] || (S.mons[id] = { id, name: lex.speciesName(id), moves: [], knownMoves: [], item: null, itemHow: null, ability: null, mega: false, fainted: false, faintTurn: null, firstTurn: null, lastTurn: null });
      if (s.moves.length >= 2) { m.knownMoves = s.moves.map(x => x.name); m.knownMovesFrom = 'summary'; delete m.buildMoves; }
      const pp = s.moves.filter(x => x.max);
      if (pp.length) { m.pp = Object.fromEntries(pp.map(x => [x.name, { left: x.cur, max: x.max }])); m.ppTurn = turnAt(s.t); }
      if (s.ability) m.ability = s.ability;
      if (s.item && (!m.item || m.itemHow === 'revealed')) { m.item = s.item; m.itemHow = 'summary'; }
    }
  }

  /* Their six in team-preview order: a card showing "NN%" is a Pokémon they brought. */
  function summaryBrought(match, sums, fmt, lex) {
    const S = match.opp;
    for (const s of sums) for (const o of s.opp || []) {
      if (o.pct == null) continue;
      const p = S.preview[o.slot];
      if (!p || !p.id || p.id.startsWith('unknown:')) continue;
      if (!S.brought.includes(p.id) && S.brought.length < BRING[fmt]) S.brought.push(p.id);
      if (!S.mons[p.id]) S.mons[p.id] = { id: p.id, name: lex.speciesName(p.id), moves: [], knownMoves: [], item: null, itemHow: null, ability: null, mega: false, fainted: false, faintTurn: null, firstTurn: null, lastTurn: null };
    }
  }

  /* HP at the start of each turn, from nameplate snapshots taken while moves were being chosen
     (between the previous turn's last message and this turn's first). Your side gets exact HP;
     where the digits were missed, bar fill x the max HP seen elsewhere for that Pokémon. */
  function attachHp(match, snaps, selecting = []) {
    if (!snaps.length) return;
    const maxOf = {};
    for (const s of snaps) if (s.side === 'you') for (const p of s.plates) if (p.max) maxOf[p.name] = Math.max(maxOf[p.name] || 0, p.max);
    /* Readings taken while you were choosing (the Battle Info button up) are the reliable
       ones: during attack animations the bars are covered, flash or slide, and read as 2%.
       Those are used whenever a turn has any; other readings only fill in. */
    const selT = new Set(selecting.map(x => +(+x).toFixed(2)));
    const calm = snaps.filter(s => selT.has(+(+s.t).toFixed(2)));
    const sorted = (calm.length ? calm : snaps).slice().sort((a, b) => a.t - b.t);
    const others = snaps.slice().sort((a, b) => a.t - b.t);
    const turns = match.turns;
    for (let i = 0; i < turns.length; i++) {
      const tr = turns[i];
      if (tr.n < 1) continue;
      const evT = tr.events.map(e => e.t).filter(x => x != null);
      const start = evT.length ? Math.min(...evT) : tr.t;
      const prev = turns[i - 1];
      const prevEnd = prev && prev.events.length ? Math.max(...prev.events.map(e => e.t).filter(x => x != null)) : -1;
      const hp = {};
      for (const side of ['you', 'opp']) {
        /* Between the last message of one turn and the first of the next nothing changes
           anyone's HP, and a bar that is partly covered (move panel, switch list, animation)
           only ever reads too LOW. So each Pokémon's highest reading in that gap is its HP. */
        let inWin = sorted.filter(s => s.side === side && s.t > prevEnd && s.t <= start + 0.5);
        if (!inWin.length) inWin = others.filter(x => x.side === side && x.t > prevEnd && x.t <= start + 0.5);
        let s = null;
        if (inWin.length) {
          /* Everyone seen in the gap (one reading may miss a plate), each at its highest. */
          const best = new Map(), seen = new Map();
          for (const x of inWin) for (const q of x.plates) { const b = best.get(q.name); if (!b || q.pct > b.pct) best.set(q.name, q); seen.set(q.name, (seen.get(q.name) || 0) + 1); }
          /* At most one per field slot: a misread name seen once doesn't add a third Pokémon. */
          const perSide = LEADS[match.format] || 2;
          /* A plate still showing a Pokémon that fainted in an earlier turn is a leftover. */
          const gone = n => Object.values(match[side].mons).some(m => m.name === n && m.fainted && m.faintTurn != null && m.faintTurn < tr.n);
          const keep = [...best.keys()].filter(n => !gone(n)).sort((a, b) => seen.get(b) - seen.get(a)).slice(0, perSide);
          s = keep.length ? { plates: keep.map(n => best.get(n)).sort((a, b) => (a.slot || 0) - (b.slot || 0)) } : null;
        }
        if (!s) continue;
        hp[side] = s.plates.map(p => {
          const max = p.max || maxOf[p.name] || null;
          const cur = p.cur != null ? p.cur : max ? Math.round(p.pct / 100 * max) : null;
          return side === 'you' && max ? { name: p.name, cur, max, pct: p.pct } : { name: p.name, pct: p.pct };
        });
      }
      if (hp.you || hp.opp) tr.hp = hp;
    }
  }

  /* Targets from the text that follows a move, for both sides: "It's super effective on X",
     "X protected itself", "X had its energy drained", "X flinched", a berry that softened the
     hit, X fainting straight after. Stops at the next move or send-out. The mover itself is
     never its own target here (its Protect, its recoil). */
  const TARGET_EFFECTS = new Set(['super', 'resisted', 'immune', 'protect', 'miss', 'crit', 'drained', 'flinch']);
  /* Moves that never aim at a Pokémon: the user itself, its side, or the whole field. */
  const NO_TARGET = new Set(['self', 'allySide', 'allyTeam', 'foeSide', 'all']);
  const untargeted = e => CME.lexicon && NO_TARGET.has(CME.lexicon.moveTarget(e.move));
  function inferTargets(match) {
    for (const tr of match.turns) {
      const ev = tr.events;
      for (let i = 0; i < ev.length; i++) {
        const e = ev[i];
        if (e.type !== 'move' || !e.mon || untargeted(e)) continue;
        const found = [];
        /* Only the other side: a message about the mover's partner right after a move is
           almost always about something else (its flinch from an earlier Fake Out). */
        const add = (mon, id) => { if (!mon || mon.unresolved) return; if (mon.side === e.mon.side) return; if (!found.some(f => f.side === mon.side && f.name === mon.name)) found.push({ side: mon.side, name: mon.name, inferred: true }); };
        for (let j = i + 1; j < ev.length; j++) {
          const x = ev[j];
          if (x.type === 'move' || x.type === 'switch_in' || x.type === 'switch_out') break;
          if (x.type === 'effect' && TARGET_EFFECTS.has(x.effect) && x.mon) add(x.mon);
          else if (x.type === 'faint' && x.mon && x.mon.side !== e.mon.side) add(x.mon);
          else if (x.type === 'item' && x.how === 'consumed' && x.mon && x.mon.side !== e.mon.side) add(x.mon);
        }
        if (found.length) e.targets = found;
      }
      /* A flinch shows when the flinched Pokémon tries to move, often after other moves: it
         names the target of the Fake Out (or other flinching hit) earlier in the turn that has
         none yet (2026-10-03: Rillaboom's Fake Out, then Sableye's Gravity, then "Ditto flinched"). */
      for (let i = 0; i < ev.length; i++) {
        const x = ev[i];
        if (x.type !== 'effect' || x.effect !== 'flinch' || !x.mon || x.mon.unresolved) continue;
        let src = null;
        for (let j = i - 1; j >= 0 && !src; j--) {
          const y = ev[j];
          if (y.type === 'move' && y.mon && y.mon.side !== x.mon.side && !(y.targets && y.targets.length) && !untargeted(y) &&
            !(CME.lexicon && (CME.lexicon.moveInfo(y.move) || {}).category === 'Status')) src = y;
        }
        const fakeOut = ev.slice(0, i).reverse().find(y => y.type === 'move' && /^fake out$/i.test(y.move || '') && y.mon && y.mon.side !== x.mon.side && !(y.targets && y.targets.length));
        const m = fakeOut || src;
        if (m) m.targets = [{ side: x.mon.side, name: x.mon.name, inferred: true }];
      }
    }
  }

  /* Targets of your moves, from the target picker. The highlight follows your cursor, so the
     last look at the picker before it closed is the choice. Picker card slots follow the
     nameplate slots, whose names come from the nearest nameplate read. Each of your "used X!"
     takes the latest unused final pick for X from before it. */
  function attachTargets(match, picks, snaps) {
    if (!picks.length) return;
    const sorted = picks.slice().sort((a, b) => a.t - b.t);
    const finals = [];
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i], next = sorted[i + 1];
      if (!next || next.t - p.t > 2.5 || next.move !== p.move) finals.push(p);
    }
    const nameAt = (side, slot, t) => {
      let best = null;
      for (const s of snaps) if (s.side === side && s.t <= t + 1.5) { const pl = s.plates.find(x => x.slot === slot); if (pl && (!best || s.t > best.t)) best = { t: s.t, name: pl.name }; }
      return best && best.name;
    };
    const used = new Set();
    for (const tr of match.turns) for (const e of tr.events) {
      if (e.type !== 'move' || !e.mon || e.mon.side !== 'you') continue;
      if (untargeted(e)) { delete e.targets; continue; }
      let pick = null;
      for (let i = finals.length - 1; i >= 0; i--) {
        const f = finals[i];
        if (f.t > e.t || e.t - f.t > 90 || used.has(i) || f.move !== e.move) continue;
        pick = i; break;
      }
      if (pick == null) continue;
      used.add(pick);
      /* The picker is what you chose; it replaces anything inferred from the text. A pick
         that includes the mover itself is a self/side move (Protect, Tailwind): no target. */
      /* Nameplate snapshots are only kept when they change, so an empty slot can still carry
         the name of a Pokémon that fainted in an earlier turn; that can't be the target. */
      const gone = (side, name) => Object.values(match[side].mons).some(m => m.name === name && m.fainted && m.faintTurn != null && m.faintTurn < tr.n);
      const chosen = finals[pick].targets.map(tg => ({ side: tg.side, name: nameAt(tg.side, tg.slot, finals[pick].t) })).filter(x => x.name && !gone(x.side, x.name));
      if (chosen.some(x => x.side === 'you' && x.name === e.mon.name)) { delete e.targets; continue; }
      if (chosen.length) e.targets = chosen;
    }
  }

  /* Manual corrections from review, applied after every rebuild.
     overrides = {result, format, mode, opponent, teamName, teamId, playedAt, tags, note,
                  you:{brought, leads, mons:{id:{moves, item, ability}}}, opp:{...}} */
  function applyOverrides(match, lex) {
    const o = match.overrides || {};
    for (const k of ['result', 'format', 'mode', 'teamName', 'teamId', 'playedAt', 'note']) if (o[k] != null && o[k] !== '') match[k] = o[k];
    if (o.result) match.resultReason = 'manual';
    if (o.opponent != null) match.opponent.name = o.opponent;
    if (o.tags) match.tags = o.tags;
    for (const side of SIDES) {
      const so = o[side];
      if (!so) continue;
      if (so.brought) match[side].brought = so.brought.slice();
      if (so.leads) match[side].leads = so.leads.slice();
      for (const [id, mo] of Object.entries(so.mons || {})) {
        const m = match[side].mons[id] || (match[side].mons[id] = { id, name: lex ? lex.speciesName(id) : id, moves: [], knownMoves: [], item: null, ability: null, mega: false, fainted: false });
        if (mo.moves) { m.knownMoves = mo.moves.filter(Boolean); if (mo.movesFrom) m.knownMovesFrom = mo.movesFrom; }
        if (mo.buildMoves) m.buildMoves = mo.buildMoves.slice();
        if (mo.pp) { m.pp = { ...mo.pp }; if (mo.ppTurn) m.ppTurn = mo.ppTurn; }
        if (mo.item != null) { m.item = mo.item || null; m.itemHow = 'manual'; }
        if (mo.ability != null) m.ability = mo.ability || null;
      }
    }
    /* Re-run the checks so problems fixed by hand stop being reported. */
    MatchBuilder.prototype.review.call(null, match, match.format || 'doubles');
  }

  CME.applyOverrides = applyOverrides;
  CME.READER_VERSION = READER_VERSION;
  CME.MatchBuilder = MatchBuilder;
  CME.BRING = BRING;
  CME.LEADS = LEADS;
})(typeof window !== 'undefined' ? window : globalThis);
