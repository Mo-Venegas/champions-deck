/* Match -> the three things you take out of this app:
   1. Champions Deck battle history import ({kind:'champions-deck-battles'}), the exact record
      shape btSave() writes, so the Battles tab's History and Analysis read it natively.
   2. The full analysis JSON (the Match itself).
   3. A readable turn-by-turn log (plain text or Markdown). */
(function (root) {
  'use strict';
  const CME = root.CME;
  const { fmtTime } = CME;

  const pad4 = a => { const o = (a || []).slice(0, 4); while (o.length < 4) o.push(''); return o; };
  const known = id => id && !String(id).startsWith('unknown:');

  /* The Champions Deck team a game belongs to (CME.deckTeams, from the owner's backup): by its
     permanent id, then its name, then a name it had before a Rename, as the builder links. */
  function deckTeamOf(match) {
    const L = CME.deckTeams || [];
    return (match.teamId && L.find(t => t.tid && t.tid === match.teamId)) ||
      (match.teamName && (L.find(t => t.name === match.teamName) || L.find(t => (t.aka || []).includes(match.teamName)))) || null;
  }

  /* One Match -> one Champions Deck battle record. */
  function toDeckRecord(match) {
    const side = s => {
      const S = match[s];
      /* mons: the six from team preview, in slot order; anything seen in battle that preview
         missed is appended so brought/leads always point at a listed mon. */
      const mons = [];
      /* Your six in the saved team's own order when the game is bound to a Champions Deck
         team (CME.deckTeams, from your backup), as the builder lays out its own records. */
      const team = s === 'you' && deckTeamOf(match);
      const seen = new Set([...S.preview.map(p => p.id), ...Object.keys(S.mons)].filter(known));
      if (team) for (const id of team.ids || []) if (seen.has(id) && !mons.includes(id)) mons.push(id);
      for (const p of S.preview) if (known(p.id) && !mons.includes(p.id)) mons.push(p.id);
      for (const id of Object.keys(S.mons)) if (known(id) && !mons.includes(id) && mons.length < 6) mons.push(id);
      const brought = S.brought.filter(known).filter(id => mons.includes(id));
      const leads = S.leads.filter(known).filter(id => brought.includes(id));
      const moves = {};
      for (const [id, m] of Object.entries(S.mons)) {
        if (!known(id)) continue;
        /* Prefer the full set read from your move menu, then fill with anything seen used. */
        const list = [...(m.knownMoves || [])];
        for (const mv of [...(m.moves || []), ...(m.buildMoves || [])]) if (!list.includes(mv)) list.push(mv);
        if (list.length) moves[id] = pad4(list);
      }
      /* Items and abilities found. Champions Deck 4.0.0 has no column for them yet: it keeps
         these fields on import, and the note spells them out where it shows them. */
      const items = {}, abilities = {};
      for (const [id, m] of Object.entries(S.mons)) {
        if (!known(id) || !mons.includes(id)) continue;
        if (m.item) items[id] = m.item;
        if (m.ability) abilities[id] = m.ability;
      }
      return { mons, brought, leads, moves, items, abilities };
    };
    const you = side('you'), opp = side('opp');
    const deckTeam = deckTeamOf(match);
    const played = Date.parse(match.playedAt || match.createdAt) || Date.now();
    const tags = [...new Set([...(match.tags || []), match.mode && match.mode !== 'unknown' ? match.mode : null, 'extracted'].filter(Boolean))];
    /* The whole game travels with the record (Champions Deck 4.4.0 keeps it apart from its
       small records, for its Replay and Game log buttons): the full log as text, and the game
       in Showdown's battle protocol. A game with no battle read (imported from Champions Deck)
       has neither. */
    const played0 = (match.turns || []).some(t => t.events && t.events.length);
    /* A game imported from a Showdown replay carries Showdown's own log: that is its replay. */
    const full = played0 ? { log: toText(match), replay: match.showdownLog || (CME.toShowdownLog ? CME.toShowdownLog(match) : '') } : {};
    return {
      /* Champions Deck merges imports by this id. Games renamed from the old random ids keep
         the id they were first exported under (deckId), so re-importing never duplicates. */
      id: match.deckId || 'b' + String(match.id),
      ts: played, edited: null,
      format: match.format || 'doubles',
      /* The saved team's permanent id (tid, Champions Deck 4.9.0+) when the backup has it, so
         the match links exactly; games read before carry the team's name, which still works. */
      teamId: (deckTeam && (deckTeam.tid || deckTeam.name)) || match.teamId || '',
      teamName: (deckTeam && deckTeam.name) || match.teamName || '',
      teamSnapshot: you.mons.slice(),
      you, opp,
      result: match.result === 'loss' ? 'loss' : 'win',
      opponent: (match.opponent && match.opponent.name) || '',
      tags,
      note: deckNote(match),
      ...full,
    };
  }

  /* The builder's note is a free-text field; put the facts it has no column for there. */
  function deckNote(match) {
    /* A game imported from Champions Deck keeps the note it came with (plus any note added
       here), rather than having facts written into it a second time. */
    if (match.deckNote) return [match.deckNote, match.note].filter(Boolean).join('. ');
    const parts = [];
    const lastOut = s => Object.entries(match[s].mons).filter(([id, m]) => match[s].brought.includes(id) && !m.fainted).map(([, m]) => m.name);
    if (match.turnCount) parts.push(`${match.turnCount} turns`);
    if (match.resultReason && !['screen', 'all-fainted', 'manual'].includes(match.resultReason)) parts.push(`result by ${match.resultReason}`);
    const yl = lastOut('you'), ol = lastOut('opp');
    if (match.result === 'win' && yl.length) parts.push(`your last standing: ${yl.join(', ')}`);
    if (match.result === 'loss' && ol.length) parts.push(`their last standing: ${ol.join(', ')}`);
    const items = Object.values(match.opp.mons).filter(m => m.item).map(m => `${m.name} @ ${m.item}`);
    if (items.length) parts.push(`their items seen: ${items.join('; ')}`);
    const ab = Object.values(match.opp.mons).filter(m => m.ability).map(m => `${m.name}: ${m.ability}`);
    if (ab.length) parts.push(`their abilities seen: ${ab.join('; ')}`);
    const myAb = Object.values(match.you.mons).filter(m => m.ability).map(m => `${m.name}: ${m.ability}`);
    if (myAb.length) parts.push(`your abilities shown: ${myAb.join('; ')}`);
    const megas = megaNote(match);
    if (megas) parts.push(megas);
    /* Where your sets in this game differed from your saved builds (the builds themselves
       are left alone; the game's own moves are on the record). */
    const diffs = Object.entries(match.you.mons).map(([id, m]) => { const d = buildDiff(match, id, m); return d ? `${m.name}: ${d}` : null; }).filter(Boolean);
    if (diffs.length) parts.push(`differs from your saved build: ${diffs.join('; ')}`);
    if (match.note) parts.push(match.note);
    return parts.join('. ');
  }

  /* Who Mega Evolved, both sides: a fact the builder's record has no column for. */
  function megaNote(match) {
    const who = s => Object.values(match[s].mons).filter(m => m.mega).map(m => m.name);
    const y = who('you'), o = who('opp');
    return y.length || o.length ? `mega evolved: ${[...y.map(n => 'your ' + n), ...o.map(n => 'their ' + n)].join(', ')}` : '';
  }

  function toDeckExport(matches, at = null) {
    return { kind: 'champions-deck-battles', version: 1, exportedAt: at || new Date().toISOString(), battles: matches.map(toDeckRecord) };
  }

  function describe(ev) {
    const n = ev.mon ? `${ev.mon.side === 'opp' ? 'Opp ' : ''}${ev.mon.name}` : '';
    switch (ev.type) {
      case 'move': return `${n} used ${ev.move}`;
      case 'switch_in': return `${n} switched in`;
      case 'switch_out': return `${n} switched out`;
      case 'faint': return `${n} fainted`;
      default: return ev.text;
    }
  }

  /* "Protect instead of Ice Punch; Focus Sash instead of Life Orb", or null. Moves count only
     when all four were seen (menus or the summary screen); fewer can't show what was left out. */
  function buildDiff(match, id, m) {
    const h = (match.raw && match.raw.hints) || {};
    /* Games read before builds were stored in full kept only the moves. */
    const sets = h.builderSets || Object.fromEntries(Object.entries(h.builderMoves || {}).map(([k, v]) => [k, { moves: v }]));
    const base = CME.lexicon ? CME.lexicon.baseIdOf(id) : id;
    const set = sets[id] || sets[base] || Object.entries(sets).find(([k]) => (CME.lexicon ? CME.lexicon.baseIdOf(k) : k) === base)?.[1];
    if (!set) return null;
    const parts = [];
    const seen = m.knownMovesFrom === 'builder' ? [] : [...new Set([...(m.knownMoves || []), ...(m.moves || [])])];
    if (seen.length >= 4 && set.moves && set.moves.length) {
      const ran = seen.filter(x => !set.moves.includes(x)), dropped = set.moves.filter(x => !seen.includes(x));
      if (ran.length) parts.push(`${ran.join(', ')} instead of ${dropped.join(', ') || 'its saved moves'}`);
    }
    const idn = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (m.item && set.item && idn(m.item) !== idn(set.item) && m.itemHow !== 'revealed') parts.push(`${m.item} instead of ${set.item}`);
    if (m.ability && set.ability && idn(m.ability) !== idn(set.ability)) parts.push(`${m.ability} instead of ${set.ability}`);
    return parts.length ? parts.join('; ') : null;
  }

  /* One side's team as lines: who led, who came from the back, who stayed home, with what. */
  function teamLines(match, side) {
    const S = match[side];
    const all = [...new Set([...S.preview.map(p => p.id).filter(Boolean), ...Object.keys(S.mons)])];
    const bringN = { singles: 3, doubles: 4 }[match.format] || 4;
    const fullyKnown = side === 'you' ? (S.picksRead || S.brought.length >= bringN) : S.brought.length >= bringN;
    /* Lead, then back in the order they were picked or came in, then the rest. */
    const rank = id => S.leads.includes(id) ? S.leads.indexOf(id) : S.brought.includes(id) ? 10 + S.brought.indexOf(id) : 100 + all.indexOf(id);
    return all.sort((a, b) => rank(a) - rank(b)).map(id => {
      const m = S.mons[id];
      const name = m ? m.name : (CME.lexicon ? CME.lexicon.speciesName(id) : id);
      const role = S.leads.includes(id) ? 'Lead' : S.brought.includes(id) ? 'Back' : fullyKnown ? 'Not brought' : 'Not seen';
      const bits = [];
      if (m && m.nickname) bits.push(`"${m.nickname}"`);
      if (m && m.item) bits.push(`@ ${m.item}`);
      if (m && m.ability) bits.push(`[${m.ability}]`);
      if (m && m.mega) bits.push('Mega Evolved');
      if (m && m.fainted) bits.push(`fainted turn ${m.faintTurn}`);
      else if (S.brought.includes(id) && match.result && match.turnCount) bits.push('still standing');
      const mv = m ? [...new Set([...(m.knownMoves || []), ...(m.moves || [])])] : [];
      const extra = m && m.buildMoves && m.buildMoves.length ? m.buildMoves : [];
      let moveNote = m && m.knownMovesFrom === 'builder' && !m.moves.length ? ' (from your saved build)'
        : extra.length ? ` + ${extra.join(' / ')} (from your saved build)` : '';
      /* Where this game's set differed from your saved build (moves actually seen, not ones
         filled in from the build). The build itself is never changed from here. */
      const diff = side === 'you' && m ? buildDiff(match, id, m) : null;
      /* Extra lines under the moves: PP left (from the last time its summary was on screen)
         and where this game's set differed from your saved build. */
      const notes = [];
      const pp = m && m.pp ? m.pp : null;
      if (pp && Object.keys(pp).length) notes.push(`PP left${m.ppTurn ? ` at turn ${m.ppTurn}` : ''}: ${mv.filter(x => pp[x]).map(x => `${x} ${pp[x].left}/${pp[x].max}`).join(', ')}`);
      if (diff) notes.push(`vs saved build: ${diff}`);
      return { role, name, bits, moves: mv, buildMoves: extra, moveNote, notes, pp, ppTurn: m && m.ppTurn, diff };
    });
  }

  /* The whole game as readable text: the main thing this app makes. */
  function toText(match, { markdown = false } = {}) {
    const L = [];
    const h = (lvl, s) => L.push(markdown ? `\n${'#'.repeat(lvl)} ${s}\n` : (lvl === 1 ? s + '\n' + '='.repeat(s.length) : `\n${s.toUpperCase()}\n${'-'.repeat(s.length)}`));
    const res = match.result === 'win' ? 'WIN' : match.result === 'loss' ? 'LOSS' : 'RESULT UNKNOWN';
    const fmt = match.format ? match.format[0].toUpperCase() + match.format.slice(1) : '';
    const mode = match.mode && match.mode !== 'unknown' ? match.mode[0].toUpperCase() + match.mode.slice(1) : '';
    h(1, `${res} vs ${match.opponent.name || 'unknown opponent'}${fmt || mode ? ` (${[mode, fmt].filter(Boolean).join(' ')})` : ''}`);
    const meta = [
      match.playedAt ? `Played ${new Date(match.playedAt).toLocaleString()}` : null,
      `Regulation ${match.regulation}`,
      match.teamName ? `Team: ${match.teamName}` : null,
      match.turnCount ? `${match.turnCount} turns` : null,
    ].filter(Boolean);
    L.push(meta.join(' · '));
    for (const side of ['you', 'opp']) {
      h(2, side === 'you' ? 'Your team' : `${match.opponent.name || 'Opponent'}'s team`);
      for (const r of teamLines(match, side)) {
        const head = `${r.role.padEnd(markdown ? 0 : 13)}${markdown ? ': ' : ''}${markdown ? '**' + r.name + '**' : r.name}${r.bits.length ? '  ' + r.bits.join(', ') : ''}`;
        const sub = markdown ? '  - ' : '               ';
        const under = [r.moves.length ? `${r.moves.join(' / ')}${r.moveNote}` : r.moveNote.trim(), ...(r.notes || [])].filter(Boolean);
        L.push(`${markdown ? '- ' : '  '}${head}${under.map(u => `\n${sub}${u}`).join('')}`);
      }
    }
    h(2, 'Battle');
    for (const t of match.turns) {
      const at = t.t != null && !match.untimed ? `  (${fmtTime(t.t)})` : '';
      L.push(markdown ? `\n**${t.n === 0 ? 'Start' : 'Turn ' + t.n}**${at}` : `\n${t.n === 0 ? 'Start' : 'Turn ' + t.n}${at}`);
      /* HP going into the turn, as the nameplates showed it while moves were picked. */
      if (t.hp) {
        const fmt = p => p.cur != null && p.max ? `${p.name} ${p.cur}/${p.max}` : `${p.name} ${p.pct}%`;
        const parts = [];
        if (t.hp.you) parts.push(t.hp.you.map(fmt).join(', '));
        if (t.hp.opp) parts.push(`${match.opponent.name || 'Opponent'}: ${t.hp.opp.map(fmt).join(', ')}`);
        L.push(`${markdown ? '- _' : '  ('}HP ${parts.join('  |  ')}${markdown ? '_' : ')'}`);
      }
      let lastRaw = null, lastLine = null;
      const evs = t.events;
      for (let i = 0; i < evs.length; i++) {
        const e = evs[i];
        /* Prompts and the switch-in screen's ability line aren't battle events (the ability
           is shown on the team list instead). */
        if (!e.text || e.type === 'prompt' || e.type === 'panel_ability') continue;
        /* Unrecognised reads are kept only when they read like a sentence; scraps of scenery
           and menus stay out of the log (they remain visible under Fix lines). */
        if (e.type === 'text' && !CME.looksLikeSentence(e.text)) continue;
        /* Several events from one line ("Go! A and B!") print that line once. */
        if (e.text === lastRaw && !CME.canonicalText(e) && e.type !== 'switch_in') continue;
        let line = CME.canonicalText(e) || e.text;
        /* Trainer names as known from team select, not as read off the battle text (a name
           like "e" is easily misread: "reacting to ¢'s Omni Ring", "You defeated el"). */
        const oppName = match.opponent && match.opponent.name;
        if (e.type === 'mega_react' && e.mon && !e.mon.unresolved) {
          const ring = (/\b(\w+ (?:Ring|Band|Bracelet))\b/i.exec(e.text) || [])[1] || 'Omni Ring';
          const trainer = e.mon.side === 'opp' ? (oppName || e.trainer) : ((match.player && match.player.name) || e.trainer);
          line = `${e.mon.side === 'opp' ? 'The opposing ' : ''}${e.mon.name}'s ${e.item} is reacting to ${trainer}'s ${ring}!`;
        }
        if (e.type === 'result' && oppName && !e.reason) line = e.result === 'win' ? `You defeated ${oppName}!` : `You lost to ${oppName}!`;
        /* A popup "[X's Chople Berry]" followed shortly by the message that spells out the same
           item or ability says it twice; keep the message. */
        if (/^\[/.test(line) && (e.type === 'item' || e.type === 'ability')) {
          const same = evs.slice(i + 1, i + 5).some(x => x.type === e.type && x.mon && e.mon && x.mon.name === e.mon.name &&
            (x.item || x.ability) === (e.item || e.ability) && !/^\[/.test(CME.canonicalText(x) || x.text));
          if (same) continue;
        }
        /* Send-outs: one line per message, with the names spelled properly. */
        if (e.type === 'switch_in' && !e.forced) {
          if (e.text === lastRaw) continue;
          const group = [e];
          while (evs[i + group.length] && evs[i + group.length].type === 'switch_in' && evs[i + group.length].text === e.text) group.push(evs[i + group.length]);
          const names = group.map(g => g.mon && !g.mon.unresolved ? g.mon.name : g.mon ? g.mon.raw : '?').join(' and ');
          line = e.mon && e.mon.side === 'opp' ? `${match.opponent.name || e.trainer || 'The opponent'} sent out ${names}!` : `Go! ${names}!`;
        }
        /* Your target, from the target picker (the game's text never says it in doubles). */
        if (e.type === 'move' && e.targets && e.targets.length) line += `  → ${e.targets.map(tg => (tg.side === 'opp' ? 'the opposing ' : 'your ') + tg.name).join(' and ')}`;
        lastRaw = e.text;
        if (line === lastLine) continue;
        lastLine = line;
        L.push(`${markdown ? '- ' : '  '}${line}`);
      }
    }
    if (match.result) L.push(`\n${match.result === 'win' ? 'You won' : 'You lost'}${match.resultReason === 'forfeit' ? ' by forfeit' : match.resultReason === 'timer' ? ' on time' : ''}.`);
    const issues = match.review.issues.filter(i => i.level !== 'info');
    if (issues.length) { h(2, 'Not certain'); for (const i of issues) L.push(`${markdown ? '- ' : '  * '}${i.msg}`); }
    return L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }

  /* The game file: everything known about one game, for reading back later (by you, by Claude
     Code over a folder of them, or pasted into notes). A header of plain facts that a program
     can read (YAML front matter; values are JSON, which YAML accepts), then the readable game:
     both teams and the turn-by-turn log. */
  function toGameFile(match) {
    const q = v => JSON.stringify(v == null ? null : v);
    const H = ['---', 'kind: "champions-match-extract-game"', 'version: 1'];
    const put = (k, v) => H.push(`${k}: ${q(v)}`);
    put('game', match.id);
    /* Local time, as you'd say it: "2026-09-27 05:04". */
    const when = new Date(match.playedAt || NaN);
    const p2 = n => String(n).padStart(2, '0');
    put('played', isNaN(when) ? null : `${when.getFullYear()}-${p2(when.getMonth() + 1)}-${p2(when.getDate())} ${p2(when.getHours())}:${p2(when.getMinutes())}`);
    put('result', match.result || null);
    put('result_how', match.resultReason || null);
    put('format', match.format || null);
    put('mode', match.mode && match.mode !== 'unknown' ? match.mode : null);
    put('regulation', match.regulation || null);
    put('opponent', (match.opponent && match.opponent.name) || null);
    put('team', match.teamName || null);
    put('turns', match.turnCount || 0);
    const src = match.source || {};
    if (src.file) put('recording', src.file);
    if (src.decoder) put('read_by', src.decoder === 'webcodecs' ? 'fast decoder' : src.decoder === 'seeking' ? 'frame by frame' : 'playback');
    for (const side of ['you', 'opp']) {
      const S = match[side];
      const lines = teamLines(match, side);
      const byName = new Map(Object.entries(S.mons).map(([id, m]) => [m.name, { id, m }]));
      H.push(`${side === 'you' ? 'you' : 'them'}:`);
      for (const r of lines) {
        const hit = byName.get(r.name), m = hit && hit.m;
        const id = hit ? hit.id : ((S.preview.find(p => p.id && (CME.lexicon ? CME.lexicon.speciesName(p.id) : p.id) === r.name) || {}).id || null);
        const used = m ? [...new Set(m.moves || [])] : [];
        H.push(`  - pokemon: ${q(r.name)}`);
        H.push(`    id: ${q(id)}`);
        H.push(`    role: ${q(r.role.toLowerCase())}`);
        H.push(`    item: ${q(m && m.item || null)}`);
        H.push(`    ability: ${q(m && m.ability || null)}`);
        H.push(`    moves: ${q(r.moves)}`);
        if (r.moves.length) H.push(`    moves_seen_used: ${q(used)}`);
        if (m && m.knownMovesFrom === 'builder') H.push('    moves_from: "your saved build"');
        if (r.buildMoves && r.buildMoves.length) H.push(`    more_moves_from_saved_build: ${q(r.buildMoves)}`);
        if (m && m.knownMovesFrom === 'summary') H.push('    moves_from: "summary screen"');
        if (r.diff) H.push(`    differs_from_saved_build: ${q(r.diff)}`);
        if (r.pp) H.push(`    pp_left: ${q(Object.fromEntries(Object.entries(r.pp).map(([k, v]) => [k, `${v.left}/${v.max}`])))}`, `    pp_seen_turn: ${q(r.ppTurn || null)}`);
        if (m && m.mega) H.push('    mega_evolved: true');
        if (r.role === 'Lead' || r.role === 'Back') H.push(`    came_out: ${!!(m && m.firstTurn != null)}`);
        if (m && m.firstTurn != null) H.push(`    first_out_turn: ${m.firstTurn}`);
        H.push(`    fainted_turn: ${q(m && m.fainted ? m.faintTurn : null)}`);
      }
    }
    const standing = side => Object.values(match[side].mons).filter(m => match[side].brought.includes(Object.keys(match[side].mons).find(k => match[side].mons[k] === m)) && !m.fainted).map(m => m.name);
    if (match.result) { put('your_last_standing', standing('you')); put('their_last_standing', standing('opp')); }
    H.push('---', '');
    return H.join('\n') + toText(match, { markdown: true });
  }

  Object.assign(CME, { toDeckRecord, toDeckExport, toText, toGameFile, teamLines, buildDiff, describeEvent: describe });
})(typeof window !== 'undefined' ? window : globalThis);
