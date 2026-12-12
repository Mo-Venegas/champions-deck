/* Import and export of games, in the app's two file kinds:
   - Champions Deck battles (JSON): what the team builder's Battles page imports and exports.
     Accepted in every shape the builder writes (all battles, one battle, a bare record) and
     from a full Champions Deck backup (its state.battles).
   - Game files (Markdown, "…_game.md"): a header of facts, then the readable game. Several can
     sit in one file one after another; each starts with its own header.
   Older exports of this app (a whole match as JSON) are read too.

   Importing rebuilds real games: a game file's log lines go back through the same parser and
   model as a recording's reads, so an imported game shows its turns, HP and targets like any
   other. A Champions Deck record becomes a game with both teams and no log. */
(function (root) {
  'use strict';
  const CME = root.CME;

  const GAME_START = /^---\r?\nkind: "champions-match-extract-game"/m;

  /* ---------------- export ---------------- */
  /* kind: 'deck' | 'game'. Returns {name, text, mime}. */
  function exportText(matches, kind) {
    const one = matches.length === 1 ? matches[0] : null;
    /* Oldest first, so a file of many games reads in the order they were played. */
    const list = matches.slice().sort((a, b) => (Date.parse(a.playedAt || a.createdAt) || 0) - (Date.parse(b.playedAt || b.createdAt) || 0));
    /* Same names as the files the app keeps in the export folder. */
    if (kind === 'deck') return { name: one ? `${baseName(one)}_champions-deck.json` : 'All-Games_champions-deck.json', text: JSON.stringify(CME.toDeckExport(list), null, 2), mime: 'application/json' };
    return { name: one ? `${baseName(one)}_game.md` : 'All-Games_full-game.md', text: list.map(m => CME.toGameFile(m)).join('\n\n'), mime: 'text/markdown' };
  }
  function baseName(m) {
    return `${String(m.id).replace(/_vs-.*$/, '')}_${(m.result || 'game').toUpperCase()}-vs-${((m.opponent && m.opponent.name) || 'opponent').replace(/[^A-Za-z0-9]+/g, '')}`;
  }

  /* ---------------- import: recognise ---------------- */
  /* Any text -> {deck:[records], games:[{facts, body}], matches:[full match objects], unknown} */
  function parseImport(text) {
    const out = { deck: [], games: [], matches: [], unknown: false };
    const s = String(text || '').replace(/^﻿/, '').trim();
    if (!s) return out;
    if (s[0] === '{' || s[0] === '[') {
      let obj;
      try { obj = JSON.parse(s); } catch { out.unknown = true; return out; }
      const isRecord = r => r && r.id && (r.you || r.opp) && (r.result || r.format || r.ts);
      const isMatch = r => r && r.id && r.you && r.opp && Array.isArray(r.turns);
      if (Array.isArray(obj)) for (const r of obj) (isMatch(r) ? out.matches : isRecord(r) ? out.deck : []).push(r);
      else if (obj.kind === 'champions-deck-battles' || Array.isArray(obj.battles)) out.deck.push(...(obj.battles || []).filter(isRecord));
      else if (obj.state && Array.isArray(obj.state.battles)) out.deck.push(...obj.state.battles.filter(isRecord));   /* a Champions Deck backup */
      else if (obj.kind === 'champions-match-extract' && Array.isArray(obj.matches)) out.matches.push(...obj.matches.filter(isMatch));
      else if (isMatch(obj)) out.matches.push(obj);
      else if (isRecord(obj)) out.deck.push(obj);
      else out.unknown = true;
      return out;
    }
    if (!GAME_START.test(s)) { out.unknown = true; return out; }
    /* Split before each game's header. */
    const starts = [];
    const re = new RegExp(GAME_START.source, 'gm');
    let m;
    while ((m = re.exec(s))) starts.push(m.index);
    for (let i = 0; i < starts.length; i++) {
      const chunk = s.slice(starts[i], starts[i + 1] == null ? s.length : starts[i + 1]);
      const end = chunk.indexOf('\n---', 4);
      if (end < 0) continue;
      out.games.push({ facts: readFacts(chunk.slice(4, end)), body: chunk.slice(end + 4) });
    }
    return out;
  }

  /* The header is the small YAML subset toGameFile writes: `key: <json>`, and two lists (you:
     and them:) of `  - pokemon: <json>` items with `    key: <json>` lines. */
  function readFacts(head) {
    const facts = {};
    let list = null, item = null;
    const val = v => { try { return JSON.parse(v); } catch { return v.trim(); } };
    for (const line of head.split(/\r?\n/)) {
      let m;
      if ((m = /^(\w+):\s*$/.exec(line))) { list = facts[m[1]] = []; item = null; continue; }
      if ((m = /^\s+-\s+(\w+):\s*(.*)$/.exec(line)) && list) { item = { [m[1]]: val(m[2]) }; list.push(item); continue; }
      if ((m = /^\s+(\w+):\s*(.*)$/.exec(line)) && item) { item[m[1]] = val(m[2]); continue; }
      if ((m = /^(\w+):\s*(.*)$/.exec(line))) { facts[m[1]] = val(m[2]); list = null; item = null; }
    }
    return facts;
  }

  /* ---------------- import: rebuild ---------------- */
  const slots = list => (list || []).map((id, i) => ({ slot: i, id, confidence: 1, candidates: [], crop: null, name: null }));

  /* Header facts -> the corrections layer (overrides): teams, roles, items, abilities, moves. */
  function factsOverrides(f) {
    const o = {};
    if (f.result) o.result = f.result;
    if (f.format) o.format = f.format;
    if (f.mode) o.mode = f.mode;
    if (f.opponent) o.opponent = f.opponent;
    if (f.team) o.teamName = f.team;
    for (const [side, key] of [['you', 'you'], ['opp', 'them']]) {
      const mons = (f[key] || []).filter(p => p.id);
      if (!mons.length) continue;
      const so = o[side] = { brought: [], leads: [], mons: {} };
      for (const p of mons) {
        if (p.role === 'lead') { so.leads.push(p.id); so.brought.push(p.id); }
        else if (p.role === 'back') so.brought.push(p.id);
        so.mons[p.id] = { moves: p.moves && p.moves.length ? p.moves : undefined, item: p.item || undefined, ability: p.ability || undefined,
          movesFrom: p.moves_from === 'your saved build' ? 'builder' : p.moves_from === 'summary screen' ? 'summary' : undefined,
          buildMoves: p.more_moves_from_saved_build || undefined,
          pp: p.pp_left ? Object.fromEntries(Object.entries(p.pp_left).map(([k, v]) => { const [l, m] = String(v).split('/').map(Number); return [k, { left: l, max: m }]; })) : undefined,
          ppTurn: p.pp_seen_turn || undefined };
      }
    }
    return o;
  }

  /* The readable log back into timed lines. A turn heading's clock ("Turn 2 (2:57)") is the
     time of its first line and each line after it is 0.01 s later, so order and video times
     both survive; a log without clocks just counts lines. "Turn N" headings become turn
     markers, HP lines nameplate snapshots, and "→ target" suffixes are kept. */
  function logToRaw(body) {
    const raw = { messages: [], extra: [], hp: [], hints: {} };
    const targets = new Map();
    const at = body.search(/^#+\s*Battle\s*$|^BATTLE\s*$/m);
    const lines = (at >= 0 ? body.slice(at) : body).split(/\r?\n/).slice(1);
    const clock = s => { const p = s.split(':').map(Number); return p.reduce((a, x) => a * 60 + x, 0); };
    let t = 0, timed = false;
    for (let line of lines) {
      t = Math.round((t + 0.01) * 1000) / 1000;
      line = line.trim();
      if (!line) continue;
      if (/^#+\s*Not certain|^NOT CERTAIN/i.test(line)) break;
      if (/^You (won|lost)/.test(line)) break;
      let m;
      if ((m = /^\**\s*(Start|Turn (\d+))\b\**(?:\s*\((\d+(?::\d+)+)\))?/.exec(line))) {
        if (m[3]) { const c = clock(m[3]); if (c >= t || !raw.messages.length) { t = c; timed = true; } }
        if (!timed) t = Math.ceil(t) + 1;
        if (m[2]) raw.extra.push({ type: 'turn', t, n: +m[2] });
        continue;
      }
      const plain = line.replace(/^[-*]\s+/, '').replace(/^_(.*)_$/, '$1').replace(/^\((HP .*)\)$/, '$1');
      if ((m = /^HP (.*)$/.exec(plain))) { hpSnaps(m[1], t).forEach(s => raw.hp.push(s)); continue; }
      let text = plain;
      const arrow = text.split(/\s+→\s+/);
      if (arrow.length > 1) { text = arrow[0]; targets.set(t, arrow[1]); }
      text = text.replace(/^\[(.*)\]$/, '$1');
      raw.messages.push({ t, text, conf: 100 });
    }
    return { raw, targets, timed };
  }
  function hpSnaps(s, t) {
    const [you, opp] = s.split(/\s+\|\s+/);
    const plates = part => part.split(/,\s*/).map((x, slot) => {
      const m = /^(.+?)\s+(?:(\d+)\/(\d+)|(\d+)%)$/.exec(x.trim());
      if (!m) return null;
      return m[2] != null ? { slot, name: m[1], cur: +m[2], max: +m[3], pct: Math.round(+m[2] / +m[3] * 100) } : { slot, name: m[1], pct: +m[4] };
    }).filter(Boolean);
    const out = [];
    const ownPart = you && !/:/.test(you) ? you : null;
    const oppPart = opp || (you && /:/.test(you) ? you : null);
    if (ownPart) out.push({ t: t - 0.005, side: 'you', plates: plates(ownPart) });
    if (oppPart) out.push({ t: t - 0.005, side: 'opp', plates: plates(oppPart.replace(/^[^:]*:\s*/, '')) });
    return out;
  }

  function matchFromGame(g, builder) {
    const f = g.facts;
    const { raw, targets, timed } = logToRaw(g.body);
    raw.hints = { format: f.format || undefined, opponent: f.opponent || '', teamName: f.team || '', mode: f.mode || undefined };
    const preview = { you: slots((f.you || []).map(p => p.id).filter(Boolean)), opp: slots((f.them || []).map(p => p.id).filter(Boolean)) };
    const played = f.played ? new Date(String(f.played).replace(' ', 'T')) : null;
    const playedAt = played && !isNaN(played) ? played.toISOString() : null;
    const base = { id: f.game || CME.gameId(playedAt, f.opponent), playedAt, untimed: !timed, source: { kind: 'import', file: f.recording || null } };
    const m = builder.fromRaw(raw, preview, base, factsOverrides(f));
    if (f.result_how) m.resultReason = f.result_how;
    /* Targets as the file stated them. */
    for (const tr of m.turns) for (const e of tr.events) {
      if (e.type !== 'move' || !targets.has(e.t)) continue;
      e.targets = targets.get(e.t).split(/\s+and\s+/).map(x => {
        const opp = /^the opposing /i.test(x);
        return { side: opp ? 'opp' : 'you', name: x.replace(/^(the opposing|your)\s+/i, '').trim() };
      });
    }
    return m;
  }

  function matchFromDeck(r, builder) {
    const playedAt = r.ts ? new Date(r.ts).toISOString() : null;
    const o = { result: r.result || undefined, format: r.format || undefined, opponent: r.opponent || '', teamName: r.teamName || '', teamId: r.teamId || '', tags: r.tags || [] };
    for (const side of ['you', 'opp']) {
      const S = r[side] || {};
      o[side] = { brought: (S.brought || []).slice(), leads: (S.leads || []).slice(), mons: {} };
      for (const id of S.mons || []) {
        const mv = (S.moves || {})[id];
        o[side].mons[id] = { moves: mv && mv.some(Boolean) ? mv : undefined, item: (S.items || {})[id], ability: (S.abilities || {})[id] };
      }
    }
    /* A record that carries its full log (this app's records since Champions Deck 4.4.0) comes
       back as the whole game: turns, HP and targets, read from the log like a game file. */
    const full = typeof r.log === 'string' && r.log ? logToRaw(r.log) : null;
    const hints = { format: r.format, opponent: r.opponent || '', teamName: r.teamName || '' };
    const base = { id: CME.gameId(playedAt, r.opponent), deckId: r.id, deckNote: r.note || null, playedAt, untimed: full ? !full.timed : true, source: { kind: 'champions-deck', id: r.id } };
    const raw = full ? Object.assign(full.raw, { hints }) : { messages: [], hints };
    const m = builder.fromRaw(raw, { you: slots((r.you || {}).mons), opp: slots((r.opp || {}).mons) }, base, o);
    if (full) for (const tr of m.turns) for (const e of tr.events) {
      if (e.type !== 'move' || !full.targets.has(e.t)) continue;
      e.targets = full.targets.get(e.t).split(/\s+and\s+/).map(x => ({ side: /^the opposing /i.test(x) ? 'opp' : 'you', name: x.replace(/^(the opposing|your)\s+/i, '').trim() }));
    }
    return m;
  }

  Object.assign(CME, { exportText, exportBaseName: baseName, parseImport, readGameFacts: readFacts, matchFromGame, matchFromDeck });
})(typeof window !== 'undefined' ? window : globalThis);
