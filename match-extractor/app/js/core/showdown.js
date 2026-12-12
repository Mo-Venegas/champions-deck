/* A game as a Pokémon Showdown replay.

   toShowdownLog(match) writes the game in Showdown's battle protocol (the "|move|p1a: …"
   lines its replays are made of); toShowdownReplay(match) wraps that in the same HTML page
   Showdown's own "Download replay" button saves, which loads Showdown's replay player from
   play.pokemonshowdown.com and plays the game with sprites, HP bars and the battle log.

   The recording shows each Pokémon's HP only when a turn starts (its nameplate), so the HP in
   between is worked out, not read (rewritten 2026-10-03 after the owner found the replays "ordered
   weird"; until then every change waited for the end of the turn):
   - Each turn runs twice. The first pass works out who every move hit (the target picker,
     what the text names, or in singles simply the one opponent on the field) and lists, per
     Pokémon, the turn's events that moved its HP.
   - Events with a known size take it: sandstorm 1/16, Stealth Rock by Rock's effectiveness
     on its types, Life Orb 1/10, Leftovers 1/16, burn 1/16, poison 1/8, Salt Cure 1/16 (1/8 on
     Water and Steel), Rocky Helmet 1/6, Rough Skin 1/8. Sandstorm, burn, Life Orb, Grassy
     Terrain and Infestation were checked against the owner's games; Salt Cure is Champions' own (half
     of Scarlet/Violet's), measured there too. Hits, drain and healing share the rest of the
     turn's change, so the next turn opens on exactly the HP its nameplate showed. A reading
     that cannot be right (a dip climbed out of with nothing that heals) is skipped.
   - The second pass writes the lines, each HP change straight after the event that caused it.
   - A Pokémon that replaces a fainted one goes out before the next "Turn" line, as in a real
     Showdown replay; one whose send-out line was missed goes out when the turn starts.
   - Pokémon go by the name the game showed (a nickname stays a nickname), with their species
     from the team. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const toId = CME.toId;

  const WEATHER = { rain: 'RainDance', sun: 'SunnyDay', sand: 'Sandstorm', snow: 'Snow' };
  const TERRAIN = { electric: 'Electric Terrain', grassy: 'Grassy Terrain', misty: 'Misty Terrain', psychic: 'Psychic Terrain' };
  const SIDE_COND = { tailwind: 'move: Tailwind', reflect: 'Reflect', lightscreen: 'move: Light Screen', auroraveil: 'move: Aurora Veil', stealthrock: 'move: Stealth Rock' };
  const FIELD_COND = { trickroom: 'Trick Room', gravity: 'Gravity' };
  const STAT = { atk: 'atk', def: 'def', spa: 'spa', spd: 'spd', spe: 'spe', acc: 'accuracy', eva: 'evasion' };
  const SELF_TARGETS = new Set(['self', 'allySide', 'allyTeam', 'adjacentAllyOrSelf', 'adjacentAlly', 'foeSide', 'all']);
  const SPREAD_TARGETS = new Set(['allAdjacentFoes', 'allAdjacent']);
  /* Effects that belong to the move just used; its damage is written after them. */
  const MODIFIERS = new Set(['super', 'resisted', 'immune', 'crit', 'miss', 'protect', 'drained', 'terrainblock']);
  /* Rock against each type, for Stealth Rock. */
  const ROCK = { Fire: 2, Ice: 2, Flying: 2, Bug: 2, Fighting: 0.5, Ground: 0.5, Steel: 0.5 };
  const HEAL_ITEMS = { 'Leftovers': 1 / 16, 'Black Sludge': 1 / 16, 'Sitrus Berry': 1 / 4, 'Oran Berry': 1 / 16, 'Figy Berry': 1 / 3, 'Wiki Berry': 1 / 3, 'Mago Berry': 1 / 3, 'Aguav Berry': 1 / 3, 'Iapapa Berry': 1 / 3, 'Shell Bell': null };

  function toShowdownLog(match) {
    const lex = CME.lexicon;
    const P = { you: 'p1', opp: 'p2' };
    const OTHER = { you: 'opp', opp: 'you' };
    const fmt = match.format === 'singles' ? 'singles' : 'doubles';
    const slotsPer = fmt === 'singles' ? 1 : 2;
    const letters = 'ab';
    const allEvents = match.turns.flatMap(t => t.events);
    const trainerOf = side => {
      if (side === 'opp') return (match.opponent && match.opponent.name) || 'Opponent';
      if (match.player && match.player.name) return match.player.name;
      const r = allEvents.find(e => e.type === 'mega_react' && e.mon && e.mon.side === 'you' && e.trainer);
      return r ? String(r.trainer).trim() : 'You';
    };
    const names = { you: trainerOf('you'), opp: trainerOf('opp') };
    const baseKey = id => (id && !String(id).startsWith('unknown:') && lex ? lex.baseIdOf(id) : id);
    const species = id => (lex ? lex.speciesName(id) : id);
    const recOf = (side, id) => Object.values(match[side].mons).find(m => baseKey(m.id) === baseKey(id)) || null;
    /* Species before and after Mega Evolution. */
    const forms = (side, id) => {
      const r = recOf(side, id);
      const fin = r ? r.id : id;
      const pre = lex ? lex.previewIdOf(fin) : fin;
      return { pre: species(pre), preId: pre, mega: r && r.mega && pre !== fin ? species(fin) : null, megaId: r && r.mega && pre !== fin ? fin : null };
    };
    const known = e => e && e.mon && !e.mon.unresolved && e.side && !String(e.id || '').startsWith('unknown:');

    const L = [];
    const out = s => L.push(s);
    out(`|player|p1|${names.you}|`);
    out(`|player|p2|${names.opp}|`);
    out(`|teamsize|p1|${Math.max(match.you.preview.length, Object.keys(match.you.mons).length) || 6}`);
    out(`|teamsize|p2|${Math.max(match.opp.preview.length, Object.keys(match.opp.mons).length) || 6}`);
    out(`|gametype|${fmt}`);
    out('|gen|9');
    const mode = match.mode && match.mode !== 'unknown' ? match.mode[0].toUpperCase() + match.mode.slice(1) + ' ' : '';
    out(`|tier|Pokémon Champions ${mode}${fmt === 'singles' ? 'Singles' : 'Doubles'}`);
    out('|clearpoke');
    for (const side of ['you', 'opp']) {
      const ids = match[side].preview.length ? match[side].preview.map(p => p.id).filter(Boolean) : Object.keys(match[side].mons);
      for (const id of ids) out(`|poke|${P[side]}|${forms(side, id).pre}, L50|`);
    }
    out(`|teampreview|${fmt === 'singles' ? 3 : 4}`);
    out('|');
    out('|start');

    /* ---- who is where, and their HP ---- */
    const pos = { you: new Array(slotsPer).fill(null), opp: new Array(slotsPer).fill(null) };
    const info = {};          /* side:name -> {side, name, id, fainted, cur, max, mega} */
    const key = (side, name) => side + ':' + toId(name);
    const indexOf = (side, name) => pos[side].findIndex(p => p && toId(p) === toId(name));
    const identAt = (side, i) => `${P[side]}${letters[i]}: ${pos[side][i]}`;
    const maxOf = {};
    for (const t of match.turns) for (const side of ['you', 'opp']) for (const h of ((t.hp || {})[side] || [])) if (h.max) maxOf[key(side, h.name)] = h.max;
    const infoOf = (side, name, id) => {
      const k = key(side, name);
      if (!info[k]) {
        const max = side === 'you' && maxOf[k] ? maxOf[k] : 100;
        info[k] = { side, name, id: id || null, fainted: false, cur: max, max, mega: false };
      }
      if (id && !String(id).startsWith('unknown:') && !info[k].id) info[k].id = id;
      return info[k];
    };
    const hpText = inf => inf.fainted || inf.cur <= 0 ? '0 fnt' : `${Math.max(1, Math.round(inf.cur))}/${inf.max}`;
    const isOut = (side, i) => !pos[side][i] || (info[key(side, pos[side][i])] || {}).fainted;

    /* Put a Pokémon on the field. how: 'switch' or 'drag'; slotHint: which place it takes. */
    const switchIn = (side, name, id, how = 'switch', slotHint = null) => {
      let i = indexOf(side, name);
      if (i >= 0) return i;
      if (slotHint != null && slotHint < slotsPer) i = slotHint;
      else {
        i = pos[side].findIndex(p => !p);
        if (i < 0) i = pos[side].findIndex((p, j) => isOut(side, j));
        if (i < 0) i = slotsPer - 1;
      }
      const inf = infoOf(side, name, id);
      pos[side][i] = name;
      const f = forms(side, inf.id || id);
      out(`|${how}|${identAt(side, i)}|${inf.mega && f.mega ? f.mega : f.pre}, L50|${hpText(inf)}`);
      return i;
    };
    /* The Pokémon an event names, brought out first if its send-out line was missed. */
    const ident = (side, name, id, bring = true) => {
      if (!name) return null;
      let i = indexOf(side, name);
      if (i < 0) { if (!bring) return null; i = switchIn(side, name, id); }
      return identAt(side, i);
    };
    const identOf = (e, bring = true) => (known(e) ? ident(e.side, e.mon.name, e.id, bring) : null);
    const activeNames = side => pos[side].map((p, j) => (p && !isOut(side, j) ? p : null)).filter(Boolean);

    const megaEvents = new Set(allEvents.filter(e => e.type === 'mega' && known(e)).map(e => key(e.side, e.mon.name)));
    const doMega = e => {
      const inf = info[key(e.side, e.mon.name)];
      if (inf && inf.mega) return;
      const who = identOf(e);
      if (!who) return;
      const f = forms(e.side, e.id);
      if (!f.mega) return;
      info[key(e.side, e.mon.name)].mega = true;
      const stone = e.item || (recOf(e.side, e.id) || {}).item || '';
      out(`|detailschange|${who}|${f.mega}, L50`);
      out(`|-mega|${who}|${f.pre}|${stone}`);
    };
    const typesNow = inf => {
      if (!lex || !inf.id) return [];
      const f = forms(inf.side, inf.id);
      return lex.typesOf(inf.mega && f.megaId ? f.megaId : f.preId);
    };

    /* The name the battle text used for a Pokémon (a nickname stays a nickname). */
    const nameFor = (side, id) => {
      const e = allEvents.find(x => x.side === side && known(x) && baseKey(x.id) === baseKey(id));
      return e ? e.mon.name : forms(side, id).pre;
    };
    /* The leads go out first, from what the game worked out (their send-out line may be the
       one OCR missed), then abilities: the owner saw Intimidate fire before the opponent was out. */
    for (const side of ['opp', 'you']) for (const id of (match[side].leads || []).slice(0, slotsPer)) switchIn(side, nameFor(side, id), id);

    /* A Pokémon acting in a turn with no send-out line read goes out before the turn, into a
       free place or one a fainted Pokémon left. */
    const early = t => {
      const seen = new Set();
      for (const e of t.events) {
        if (!known(e)) continue;
        const k = key(e.side, e.mon.name);
        if (e.type === 'switch_in') { seen.add(k); continue; }
        if (seen.has(k) || indexOf(e.side, e.mon.name) >= 0 || (info[k] && info[k].fainted)) continue;
        seen.add(k);
        const j = pos[e.side].findIndex((p, x) => isOut(e.side, x));
        if (j >= 0) switchIn(e.side, e.mon.name, e.id, 'switch', j);
      }
    };

    /* ---- pass 1: who each move hit, and each Pokémon's HP through the turn ---- */
    const moveHits = (e, field) => {
      const mv = lex ? lex.moveInfo(e.move) : null;
      if (mv && mv.category === 'Status') return [];
      if (e.targets && e.targets.length) return e.targets.map(tg => key(tg.side, tg.name));
      const kind = mv ? mv.target : 'normal';
      if (SELF_TARGETS.has(kind)) return [];
      const foes = field[OTHER[e.side]];
      if (SPREAD_TARGETS.has(kind)) {
        const hit = foes.map(n => key(OTHER[e.side], n));
        if (kind === 'allAdjacent') for (const n of field[e.side]) if (toId(n) !== toId(e.mon.name)) hit.push(key(e.side, n));
        return hit;
      }
      return foes.length === 1 ? [key(OTHER[e.side], foes[0])] : [];
    };
    const terrainNow = { what: null };   /* followed across turns, for Grassy Terrain's healing */
    const plan = (t, next) => {
      /* A light copy of the field to follow the turn: names on each side, still standing. */
      const field = { you: activeNames('you'), opp: activeNames('opp') };
      const put = (side, name) => { if (!field[side].some(n => toId(n) === toId(name))) { if (field[side].length >= slotsPer) field[side].shift(); field[side].push(name); } };
      const drop = (side, name) => { field[side] = field[side].filter(n => toId(n) !== toId(name)); };
      const ev = {};           /* key -> [{i, kind: 'hit'|'heal'|'fixed'|'faint', d?, from?, of?}] */
      const add = (k, x) => (ev[k] = ev[k] || []).push(x);
      const moveTargets = {};  /* event index -> keys it hit */
      const unaimed = [];      /* damaging moves with no target read: {i, foes} */
      let lastSrc = null;
      t.events.forEach((e, i) => {
        if (e.type === 'terrain') terrainNow.what = e.phase === 'end' ? null : e.terrain;
        if (!known(e) && !(e.type === 'effect' && !e.mon)) return;
        const k = known(e) ? key(e.side, e.mon.name) : null;
        const inf = known(e) ? infoOf(e.side, e.mon.name, e.id) : null;
        switch (e.type) {
          case 'switch_in': put(e.side, e.mon.name); break;
          case 'switch_out': drop(e.side, e.mon.name); break;
          case 'faint': add(k, { i, kind: 'faint' }); drop(e.side, e.mon.name); break;
          case 'move': {
            if (!field[e.side].some(n => toId(n) === toId(e.mon.name))) put(e.side, e.mon.name);
            /* Who was spared: protected, immune, missed, or shielded by terrain. */
            const spared = new Set();
            for (let j = i + 1; j < t.events.length; j++) {
              const x = t.events[j];
              if (x.type !== 'effect' || !MODIFIERS.has(x.effect)) break;
              if (['protect', 'immune', 'miss', 'terrainblock'].includes(x.effect) && known(x)) spared.add(key(x.side, x.mon.name));
            }
            const hits = moveHits(e, field).filter(h => !spared.has(h));
            moveTargets[i] = hits;
            for (const h of hits) add(h, { i, kind: 'hit' });
            /* Doubles, no target read: remember who could have been hit, settled below. */
            const mv = lex ? lex.moveInfo(e.move) : null;
            if (!hits.length && (!mv || (mv.category !== 'Status' && !SELF_TARGETS.has(mv.target) && !SPREAD_TARGETS.has(mv.target))))
              unaimed.push({ i, foes: field[OTHER[e.side]].map(n => key(OTHER[e.side], n)).filter(h => !spared.has(h)) });
            lastSrc = k;
            break;
          }
          case 'effect': {
            if (!k) break;
            const max = inf.max;
            /* Revival Blessing: back from fainted with half its HP, waiting in the party. */
            if (e.effect === 'revived') { inf.fainted = false; inf.cur = max / 2; }
            /* After the turn's last move, on Grassy Terrain, a heal is the terrain's 1/16. */
            if (e.effect === 'heal') add(k, terrainNow.what === 'grassy' && !t.events.slice(i + 1).some(x => x.type === 'move')
              ? { i, kind: 'fixed', d: max / 16, from: 'Grassy Terrain' } : { i, kind: 'heal' });
            else if (e.effect === 'recoil') add(k, { i, kind: 'hit', from: 'Recoil' });
            else if (e.effect === 'weather') add(k, { i, kind: 'fixed', d: -max / 16, from: e.weather === 'snow' ? 'Hail' : 'Sandstorm' });
            else if (e.effect === 'hazard') {
              const eff = typesNow(inf).reduce((a, ty) => a * (ROCK[ty] || 1), 1);
              add(k, { i, kind: 'fixed', d: -max / 8 * eff, from: 'Stealth Rock' });
            } else if (e.effect === 'statusdmg') add(k, { i, kind: 'fixed', d: -max / (e.status === 'brn' ? 16 : 8), from: e.status });
            else if (e.effect === 'residual') {
              /* Salt Cure is 1/16 a turn in Champions (1/8 in Scarlet/Violet), measured on the owner's
                 games: -6% on its own, and exactly cancelling Leftovers twice. Water and Steel
                 take double. Other trapping damage (Infestation) measured 1/8. */
              const salt = /salt cure/i.test(e.what);
              const strong = salt && typesNow(inf).some(ty => ty === 'Water' || ty === 'Steel');
              add(k, { i, kind: 'fixed', d: -max / (salt ? (strong ? 8 : 16) : 8), from: salt ? 'Salt Cure' : 'move: ' + e.what });
            }
            break;
          }
          case 'item': {
            if (!k) break;
            if (e.how === 'recoil') add(k, { i, kind: 'fixed', d: -inf.max / 10, from: 'item: Life Orb' });
            /* Leftovers shows only as its popup in Champions; a Frisk reveal is not a heal. */
            else if (e.item in HEAL_ITEMS && (e.how === 'heal' || e.how === 'consumed' || e.popup)) {
              const f = HEAL_ITEMS[e.item];
              add(k, f == null ? { i, kind: 'heal', from: 'item: ' + e.item } : { i, kind: 'fixed', d: inf.max * f, from: 'item: ' + e.item });
            } else if (e.item === 'Rocky Helmet' && lastSrc && lastSrc !== k) add(lastSrc, { i, kind: 'fixed', d: -(info[lastSrc] || { max: 100 }).max / 6, from: 'item: Rocky Helmet', of: k });
            break;
          }
          case 'ability': {
            if (k && (e.ability === 'Rough Skin' || e.ability === 'Iron Barbs') && lastSrc && lastSrc !== k) add(lastSrc, { i, kind: 'fixed', d: -(info[lastSrc] || { max: 100 }).max / 8, from: 'ability: ' + e.ability, of: k });
            break;
          }
        }
      });
      /* A move with no target read hit the one opponent whose HP fell by more than its known
         chip, with no hit to explain it; with two such, or none, it stays unplaced. */
      for (const u of unaimed) {
        const need = u.foes.filter(h => {
          const inf = info[h];
          if (!inf || !next.has(h) || (ev[h] || []).some(x => x.kind === 'hit' || x.kind === 'faint')) return false;
          const fixed = (ev[h] || []).filter(x => x.kind === 'fixed').reduce((a, x) => a + x.d, 0);
          return next.get(h) - inf.cur - fixed < -inf.max * 0.03;
        });
        if (need.length === 1) { moveTargets[u.i] = need; add(need[0], { i: u.i, kind: 'hit' }); ev[need[0]].sort((a, b) => a.i - b.i); }
      }
      /* A faint with no hit before it: the last move aimed at that side took it down. */
      for (const [h, list] of Object.entries(ev)) {
        const f = list.find(x => x.kind === 'faint');
        if (!f || list.some(x => x.kind === 'hit' && x.i < f.i)) continue;
        const u = unaimed.filter(x => x.i < f.i && x.foes.includes(h) && !(moveTargets[x.i] || []).length).pop();
        if (u) { moveTargets[u.i] = [h]; list.push({ i: u.i, kind: 'hit' }); list.sort((a, b) => a.i - b.i); }
      }
      return { ev, moveTargets };
    };
    /* Spread a Pokémon's change over the turn: known sizes first, the rest shared by its hits
       (when it went down) or its heals (when it went up). Returns event index -> new HP. */
    const allocate = (inf, list, end) => {
      const at = {};
      let cur = inf.cur;
      const cut = list.findIndex(x => x.kind === 'faint');
      const steps = cut >= 0 ? list.slice(0, cut) : list;
      if (cut >= 0) end = 0;
      const fixed = steps.filter(x => x.kind === 'fixed');
      const hits = steps.filter(x => x.kind === 'hit'), heals = steps.filter(x => x.kind === 'heal');
      let rest = end == null ? 0 : end - cur - fixed.reduce((a, x) => a + x.d, 0);
      const share = new Map();
      if (end != null) {
        if (rest < 0 && hits.length) hits.forEach(x => share.set(x, rest / hits.length));
        else if (rest > 0 && heals.length) heals.forEach(x => share.set(x, rest / heals.length));
        else share.set('end', rest);
      }
      for (const x of steps) {
        const d = x.kind === 'fixed' ? x.d : (share.get(x) || 0);
        if (!d) continue;
        cur = Math.min(inf.max, Math.max(cut >= 0 ? 0 : 1, cur + d));
        at[x.i] = { cur, from: x.from, of: x.of };
      }
      if (end != null) {
        /* Land exactly on the nameplate's reading. */
        const last = steps.filter(x => at[x.i]).pop();
        if (share.has('end') || !last) { if (Math.abs(end - cur) >= inf.max * 0.03 || cut >= 0) at.end = { cur: end }; }
        else at[last.i].cur = end;
      }
      return at;
    };

    /* Nameplate readings that cannot be right: a dip that the next reading climbs out of with
       nothing in between that heals (no heal line, no healing item, no switch). Seen in the owner's
       games: Hippowdon read 34%, 5%, 34%, with only Salt Cure in between; the bar was read
       mid-animation. Such a reading is skipped and the turn's events decide instead. */
    const HEAL_MOVES = /^(recover|roost|slack off|soft-boiled|milk drink|moonlight|morning sun|synthesis|shore up|strength sap|rest|wish|life dew|jungle healing|lunar blessing|heal order)$/i;
    const badReading = new Set();
    {
      const seq = {};
      match.turns.forEach((t, ti) => {
        for (const side of ['you', 'opp']) for (const h of (((t.hp || {})[side]) || [])) {
          const v = side === 'you' && h.cur != null && h.max ? h.cur / h.max * 100 : h.pct;
          if (v != null) (seq[key(side, h.name)] = seq[key(side, h.name)] || []).push({ ti, v });
        }
      });
      const healRoom = (k, a, b) => {
        let room = 0;
        for (let ti = a; ti < b; ti++) for (const e of match.turns[ti].events) {
          if (!known(e) || key(e.side, e.mon.name) !== k) continue;
          if ((e.type === 'effect' && e.effect === 'heal') || e.type === 'switch_out' || (e.type === 'switch_in' && ti > a) ||
            (e.type === 'move' && HEAL_MOVES.test(e.move || ''))) return Infinity;
          if (e.type === 'item' && HEAL_ITEMS[e.item]) room += HEAL_ITEMS[e.item] * 100;
        }
        return room;
      };
      for (const [k, s] of Object.entries(seq)) for (let j = 1; j < s.length - 1; j++) {
        const a = s[j - 1], b = s[j], c = s[j + 1];
        if (b.v < a.v && b.v < c.v && c.v - b.v > healRoom(k, b.ti, c.ti) + 4) badReading.add(b.ti + '|' + k);
      }
    }

    /* "The Pokémon was hit 6 times!" belongs to the hit; the video sometimes shows the faint
       first. Showdown writes the count before the faint. */
    const turnsIn = match.turns.map(t => {
      const evs = t.events.slice();
      for (let i = 1; i < evs.length; i++) {
        if (evs[i].type !== 'effect' || evs[i].effect !== 'multihit') continue;
        for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
          if (evs[j].type === 'move') break;
          if (evs[j].type === 'faint') { const [mh] = evs.splice(i, 1); evs.splice(j, 0, mh); break; }
        }
      }
      return { ...t, events: evs };
    });

    const winner = match.result === 'win' ? names.you : match.result === 'loss' ? names.opp : null;
    turnsIn.forEach((t, ti) => {
      if (t.n > 0) { out('|'); out('|upkeep'); }
      early(t);
      if (t.n > 0) out(`|turn|${t.n}`);

      /* What each Pokémon's nameplate showed when the next turn began. */
      const nt = match.turns[ti + 1];
      const next = new Map();
      if (nt && nt.hp) for (const side of ['you', 'opp']) for (const h of (nt.hp[side] || [])) {
        if (badReading.has((ti + 1) + '|' + key(side, h.name))) continue;
        const inf = infoOf(side, h.name);
        next.set(key(side, h.name), side === 'you' && h.cur != null && h.max ? h.cur : (h.pct == null ? null : h.pct / 100 * inf.max));
      }
      const { ev, moveTargets } = plan(t, next);
      const steps = {};        /* event index -> [{k, cur, from, of}] */
      const ends = [];
      for (const k of new Set([...Object.keys(ev), ...next.keys()])) {
        const inf = info[k];
        if (!inf || inf.fainted) continue;
        const at = allocate(inf, ev[k] || [], next.has(k) ? next.get(k) : null);
        for (const [i, v] of Object.entries(at)) {
          if (i === 'end') ends.push({ k, ...v });
          else (steps[i] = steps[i] || []).push({ k, ...v });
        }
      }

      /* ---- pass 2: the lines ---- */
      const setHp = (s, plain = false) => {
        const inf = info[s.k];
        if (!inf || inf.fainted) return;
        const i = indexOf(inf.side, inf.name);
        if (i < 0) { inf.cur = s.cur; return; }
        const before = inf.cur;
        inf.cur = s.cur;
        if (Math.round(before) === Math.round(s.cur) && s.cur > 0) return;
        const of = s.of && info[s.of] && indexOf(info[s.of].side, info[s.of].name) >= 0 ? `|[of] ${identAt(info[s.of].side, indexOf(info[s.of].side, info[s.of].name))}` : '';
        out(`|${s.cur < before ? '-damage' : '-heal'}|${identAt(inf.side, i)}|${hpText(inf)}${!plain && s.from ? `|[from] ${s.from}` : ''}${of}`);
      };
      /* Weather and terrain set by an ability on entry: one line naming the ability, as Showdown
         writes it ("[Hippowdon's Sand Stream]" with "A sandstorm kicked up!"), whichever of the
         two the video showed first. The ability's own popup is then not written again. */
      const SETTERS = { 'Sand Stream': ['weather', 'sand'], 'Drought': ['weather', 'sun'], 'Drizzle': ['weather', 'rain'], 'Snow Warning': ['weather', 'snow'],
        'Grassy Surge': ['terrain', 'grassy'], 'Psychic Surge': ['terrain', 'psychic'], 'Electric Surge': ['terrain', 'electric'], 'Misty Surge': ['terrain', 'misty'] };
      const setterOf = {}, usedPopup = new Set();
      t.events.forEach((e, i) => {
        if ((e.type !== 'weather' && e.type !== 'terrain') || e.phase !== 'start') return;
        for (let j = Math.max(0, i - 2); j <= Math.min(t.events.length - 1, i + 2); j++) {
          const a = t.events[j];
          const s = a.type === 'ability' && known(a) && SETTERS[a.ability];
          if (s && s[0] === e.type && s[1] === (e.weather || e.terrain) && !usedPopup.has(j)) { setterOf[i] = a; usedPopup.add(j); break; }
        }
      });
      const fromAbility = i => { const a = setterOf[i]; const who = a && ident(a.side, a.mon.name, a.id, true); return who ? `|[from] ability: ${a.ability}|[of] ${who}` : ''; };
      let pending = [];        /* a move's damage, written after the lines that belong to it */
      const flush = () => { const p = pending; pending = []; p.forEach(s => setHp(s, true)); };
      let lastSrc = null, lastTgt = null, lastText = null;
      t.events.forEach((e, i) => {
        if (!(e.type === 'effect' && MODIFIERS.has(e.effect))) flush();
        const here = steps[i] || [];
        const ok = known(e);
        switch (e.type) {
          case 'switch_in': if (ok) switchIn(e.side, e.mon.name, e.id, e.forced ? 'drag' : 'switch', e.forced && fmt === 'doubles' && lastTgt ? (lastTgt.startsWith(P[e.side]) ? letters.indexOf(lastTgt[2]) : null) : null); break;
          case 'switch_out': { const j = ok ? indexOf(e.side, e.mon.name) : -1; if (j >= 0) pos[e.side][j] = null; break; }
          case 'move': {
            if (!ok || !e.move) break;
            const src = identOf(e);
            const hitKeys = moveTargets[i] || [];
            let tgts = hitKeys.map(k => info[k] ? ident(info[k].side, info[k].name, null, false) : null).filter(Boolean);
            if (!tgts.length && e.targets && e.targets.length) tgts = e.targets.map(tg => ident(tg.side, tg.name, null, false)).filter(Boolean);
            if (!tgts.length) {
              const mv = lex ? lex.moveInfo(e.move) : null;
              const kind = mv ? mv.target : 'normal';
              if (SELF_TARGETS.has(kind) || (mv && mv.category === 'Status' && /self|ally/i.test(kind || ''))) tgts = [src];
              else { const foe = pos[OTHER[e.side]].findIndex((p, j) => !isOut(OTHER[e.side], j)); if (foe >= 0) tgts = [identAt(OTHER[e.side], foe)]; }
            }
            out(`|move|${src}|${e.move}|${tgts[0] || ''}${tgts.length > 1 ? `|[spread] ${tgts.map(x => x.split(':')[0]).join(',')}` : ''}${!tgts.length ? '|[notarget]' : ''}`);
            lastSrc = src; lastTgt = tgts[0] || null; lastText = e.text;
            pending.push(...here);
            return;
          }
          case 'faint': {
            if (!ok) break;
            const inf = info[key(e.side, e.mon.name)], who = identOf(e);
            if (!who || !inf || inf.fainted) break;
            if (inf.cur > 0) { inf.cur = 0; out(`|-damage|${who}|0 fnt`); }
            out(`|faint|${who}`);
            inf.fainted = true;
            break;
          }
          case 'mega': if (ok) doMega(e); break;
          case 'mega_react': if (ok && !megaEvents.has(key(e.side, e.mon.name))) doMega(e); break;
          case 'effect': {
            /* Stealth Rock hits a Pokémon as it comes in: if its send-out line was missed, it
               comes in here. */
            const who = ok ? identOf(e, e.effect === 'hazard') : lastTgt;
            const x = e.effect;
            if (x === 'super' && who) out(`|-supereffective|${who}`);
            else if (x === 'resisted' && who) out(`|-resisted|${who}`);
            else if (x === 'immune' && who) out(`|-immune|${who}`);
            else if (x === 'crit' && who) out(`|-crit|${who}`);
            else if (x === 'miss' && who) out(`|-miss|${lastSrc || who}|${who}`);
            else if (x === 'protect' && who) out(`|-activate|${who}|move: Protect`);
            else if (x === 'terrainblock' && who) out(`|-activate|${who}|move: ${e.terrain === 'misty' ? 'Misty' : 'Psychic'} Terrain`);
            else if (x === 'fail' && lastSrc) out(`|-fail|${lastSrc}`);
            else if (x === 'flinch' && who) out(`|cant|${who}|flinch`);
            else if (x === 'multihit' && lastTgt) { flush(); out(`|-hitcount|${lastTgt}|${e.n}`); }
            else if (x === 'asleep' && who) out(`|cant|${who}|slp`);
            else if (x === 'woke' && who) out(`|-curestatus|${who}|slp|[msg]`);
            else if (x === 'drowsy' && who) out(`|-start|${who}|move: Yawn`);
            else if (x === 'taunt' && who) out(`|-start|${who}|move: Taunt`);
            else if (x === 'tauntend' && who) out(`|-end|${who}|move: Taunt`);
            else if (x === 'tauntblock' && who) out(`|cant|${who}|move: Taunt|${e.move}`);
            else if (x === 'recharge' && who) out(`|cant|${who}|recharge`);
            else if (x === 'saltcure' && who) out(`|-start|${who}|Salt Cure`);
            else if (['heal', 'weather', 'hazard', 'statusdmg', 'residual', 'recoil'].includes(x)) {
              /* The HP line says it: Showdown writes "is buffeted by the sandstorm" and the rest
                 from its [from]. A change too small to show gets the game's words instead. */
              if (here.length) { here.forEach(s => setHp(s)); return; }
              if (ok && CME.canonicalText(e)) out(`|-message|${CME.canonicalText(e)}`);
            } else if (ok && CME.canonicalText(e)) out(`|-message|${CME.canonicalText(e)}`);
            break;
          }
          case 'stat': {
            const who = ok ? identOf(e, false) : null;
            if (!who || !e.stages) break;
            const stats = (e.stats || []).flatMap(s => s === 'all' ? ['atk', 'def', 'spa', 'spd', 'spe'] : [STAT[s]]).filter(Boolean);
            for (const s of stats) out(`|${e.stages > 0 ? '-boost' : '-unboost'}|${who}|${s}|${Math.abs(e.stages)}`);
            break;
          }
          case 'status': {
            const who = ok ? identOf(e, false) : null;
            if (!who) break;
            out(e.status === 'confusion' ? `|-start|${who}|confusion` : `|-status|${who}|${e.status}`);
            break;
          }
          case 'ability': {
            const who = ok ? identOf(e, false) : null;
            if (!who || usedPopup.has(i)) break;
            /* Rough Skin and Iron Barbs: the attacker's damage line names the ability itself. */
            if (here.length) { here.forEach(s => setHp(s)); return; }
            if (e.busted) out(`|-activate|${who}|ability: Disguise`);
            else out(`|-ability|${who}|${e.ability}`);
            break;
          }
          case 'item': {
            const who = ok ? identOf(e, false) : null;
            if (!who || !e.item) break;
            if (here.length) { here.forEach(s => setHp(s)); return; }
            /* A popup the next line spells out (Life Orb's recoil names the item itself). */
            if (e.popup && t.events.slice(i + 1, i + 4).some(x => x.type === 'item' && known(x) && x.item === e.item && key(x.side, x.mon.name) === key(e.side, e.mon.name))) break;
            if (e.how === 'consumed') out(`|-enditem|${who}|${e.item}${/berry$/i.test(e.item) ? '|[eat]' : ''}`);
            else if (e.how === 'removed') out(`|-enditem|${who}|${e.item}|[from] move: Knock Off`);
            else if (e.how !== 'recoil' && CME.canonicalText(e)) out(`|-message|${CME.canonicalText(e)}`);
            break;
          }
          case 'weather': {
            const w = WEATHER[e.weather];
            if (!w) break;
            out(e.phase === 'end' ? '|-weather|none' : e.phase === 'start' ? `|-weather|${w}${fromAbility(i)}` : `|-weather|${w}|[upkeep]`);
            break;
          }
          case 'terrain': {
            const tt = TERRAIN[e.terrain];
            if (tt) out(`|${e.phase === 'end' ? '-fieldend' : '-fieldstart'}|move: ${tt}${e.phase === 'end' ? '' : fromAbility(i)}`);
            break;
          }
          case 'field': {
            if (FIELD_COND[e.field]) out(`|${e.phase === 'end' ? '-fieldend' : '-fieldstart'}|move: ${FIELD_COND[e.field]}`);
            else if (SIDE_COND[e.field] && e.side) out(`|${e.phase === 'end' ? '-sideend' : '-sidestart'}|${P[e.side]}: ${names[e.side]}|${SIDE_COND[e.field]}`);
            break;
          }
          case 'info':
            if (e.what === 'forfeit') out('|-message|The battle has ended due to a forfeit.');
            break;
          case 'text':
            if (e.text && e.text !== lastText && CME.looksLikeSentence && CME.looksLikeSentence(e.text)) out(`|-message|${e.text}`);
            break;
        }
        here.forEach(s => setHp(s));
        lastText = e.text;
      });
      flush();
      /* Anything the turn's events don't explain, so the next turn opens on its nameplates. */
      for (const s of ends) setHp(s, true);
    });
    out('|');
    if (winner) out(`|win|${winner}`);
    return L.join('\n') + '\n';
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* The page Showdown's own "Download replay" saves, loading Showdown's player. Opens from
     disk or from this app; it needs the internet for the player and the sprites. */
  function toShowdownReplay(match) {
    /* A game imported from a Showdown replay keeps Showdown's own log: exact, nothing to rebuild. */
    const log = match.showdownLog || toShowdownLog(match);
    const p1 = (/^\|player\|p1\|([^|]*)/m.exec(log) || [])[1] || 'You';
    const p2 = (/^\|player\|p2\|([^|]*)/m.exec(log) || [])[1] || 'Opponent';
    const tier = (/^\|tier\|(.*)$/m.exec(log) || [])[1] || 'Pokémon Champions';
    const title = `${tier} replay: ${p1} vs. ${p2}`;
    return `<!DOCTYPE html>
<meta charset="utf-8" />
<!-- version 1 -->
<title>${esc(title)}</title>
<style>
html,body{font-family:Verdana,sans-serif;font-size:10pt;margin:0;padding:0}body{padding:12px 0}
.battle-log{font-family:Verdana,sans-serif;font-size:10pt}
.battle-log-inline{border:1px solid #AAAAAA;background:#EEF2F5;color:black;max-width:640px;margin:0 auto 80px;padding-bottom:5px}
.battle-log .inner{padding:4px 8px 0 8px}.battle-log .inner-preempt{padding:0 8px 4px 8px}.battle-log .inner-after{margin-top:.5em}
.battle-log h2{margin:.5em -8px;padding:4px 8px;border:1px solid #AAAAAA;background:#E0E7EA;border-left:0;border-right:0;font-family:Verdana,sans-serif;font-size:13pt}
.spacer{margin-top:.5em}.subtle{color:#3A4A66}
.message-effect-weak{font-weight:bold;color:#CC2222}.message-effect-resist{font-weight:bold;color:#6688AA}.message-effect-immune{font-weight:bold;color:#666666}
</style>
<div class="wrapper replay-wrapper" style="max-width:1180px;margin:0 auto">
<input type="hidden" name="replayid" value="${esc((match.source && match.source.replayId) || 'champions-' + (match.id || 'game'))}" />
<div class="battle"></div><div class="battle-log"></div><div class="replay-controls"></div><div class="replay-controls-2"></div>
<h1 style="font-weight:normal;text-align:center"><strong>${esc(tier)}</strong><br />${esc(p1)} vs. ${esc(p2)}</h1>
<script type="text/plain" class="battle-log-data">${log.replace(/\//g, '\\/')}</script>
</div>
<div class="wrapper replay-wrapper"></div>
<script>
let daily = Math.floor(Date.now()/1000/60/60/24);document.write('<script src="https://play.pokemonshowdown.com/js/replay-embed.js?version'+daily+'"></'+'script>');
</script>
`;
  }

  CME.toShowdownLog = toShowdownLog;
  CME.toShowdownReplay = toShowdownReplay;
})(typeof window !== 'undefined' ? window : globalThis);
