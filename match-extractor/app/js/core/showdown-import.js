/* Showdown replays in: the page Showdown's "Download replay" saves (or its bare log) becomes a
   game like any recorded one. the owner, 2026-10-04: "I'm playing Showdown a bit more and with teams
   imported from the team builder, could you make a way that I can upload the downloaded
   showdown replays to the extractor to add to the file?"

   The replay page carries the whole battle in Showdown's protocol (`|move|p2a: X|Tackle|…`),
   including both open team sheets. That is better than anything read off a video, so:
   - the battle is written out as the game's own text from the owner's side ("X used Y!", "The opposing
     X…") and goes through the same parser and model as a recording's reads, so turns, leads,
     brought, Megas and targets come out the same way;
   - HP at each turn's start is exact, from the log;
   - both sides' moves, items and abilities come from the team sheets, exact;
   - its Showdown replay is the original log, untouched.
   Which player is the owner: a name he has used before, else the side whose six match a saved
   Champions Deck team, else player 1. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  /* The protocol inside a replay page, or the text itself if it is a bare log. */
  function protocolOf(text) {
    const s = String(text || '');
    const m = /<script[^>]*class="battle-log-data"[^>]*>([\s\S]*?)<\/script>/i.exec(s);
    const log = (m ? m[1] : s).replace(/\\\//g, '/');
    return /^\|(?:player|switch|turn)\|/m.test(log) ? log : null;
  }
  function isShowdown(text) { return !!protocolOf(text); }

  function matchFromShowdown(text, builder, opts = {}) {
    const lex = builder.lex;
    const log = protocolOf(text);
    if (!log) throw new Error('Not a Showdown replay.');
    const lines = log.split(/\r?\n/).map(l => l.split('|').slice(1)).filter(p => p.length);
    const replayId = (/name="replayid" value="([^"]+)"/.exec(String(text)) || [])[1] || null;

    /* ---- names, species, sides ---- */
    const speciesId = name => {
      const n = String(name || '').trim();
      if (lex.byId.has(toId(n))) return toId(n);
      const parts = n.split('-');
      for (let k = parts.length - 1; k >= 1; k--) { const id = toId(parts.slice(0, k).join('-')); if (lex.byId.has(id)) return id; }
      const r = lex.matchSpecies(n, { minScore: 0.7 });
      return r && r.ids.length ? r.ids[0] : toId(n);
    };
    const players = {}, team = { p1: [], p2: [] }, sheets = {};
    let gametype = null, tier = '', rated = false;
    for (const p of lines) {
      if (p[0] === 'player' && p[2]) players[p[1]] = p[2];
      else if (p[0] === 'poke') team[p[1]].push(speciesId(p[2].split(',')[0]));
      else if (p[0] === 'gametype') gametype = p[1];
      else if (p[0] === 'tier') tier = p[1];
      else if (p[0] === 'rated') rated = true;
      else if (p[0] === 'showteam') sheets[p[1]] = p.slice(2).join('|');
    }
    if (!players.p1 || !players.p2) throw new Error('The replay has no players.');
    const known = new Set((opts.names || []).map(toId));
    const base = id => lex.baseIdOf(id);
    const teamScore = pl => Math.max(0, ...(opts.teams || []).map(t => team[pl].filter(id => (t.ids || []).some(x => base(x) === base(id))).length));
    const me = known.has(toId(players.p1)) ? 'p1' : known.has(toId(players.p2)) ? 'p2'
      : teamScore('p2') > teamScore('p1') ? 'p2' : 'p1';
    const them = me === 'p1' ? 'p2' : 'p1';
    const sideOf = pl => (pl === me ? 'you' : 'opp');
    /* The saved team it was: five or six of the six in common. */
    const myTeam = (opts.teams || []).map(tm => ({ t: tm, n: team[me].filter(id => (tm.ids || []).some(x => base(x) === base(id))).length }))
      .sort((a, b) => b.n - a.n)[0];

    /* ---- the battle, as the game's own lines ---- */
    const raw = { messages: [], extra: [], hp: [], selecting: [], hints: {} };
    const targets = new Map();
    const megaOf = {};                       /* player:baseId -> mega id */
    const species = {};                      /* "p2a: Name" ident key -> species id (as sent out) */
    const hp = {};                           /* player:name -> {cur, max} */
    const active = { p1: {}, p2: {} };       /* player -> position -> name */
    let t0 = null, t = 0, winner = null, forfeit = null;
    const plOf = ident => (/^(p[12])/.exec(ident) || [])[1];
    const posOf = ident => (/^p[12]([a-c])/.exec(ident) || [])[1] || 'a';
    const nameOf = ident => String(ident || '').replace(/^p[12][a-c]?:\s*/, '').trim();
    const keyOf = ident => plOf(ident) + ':' + nameOf(ident);
    const display = ident => { const id = species[keyOf(ident)]; return id && lex.byId.has(id) ? lex.speciesName(base(id)) : nameOf(ident); };
    const who = ident => (sideOf(plOf(ident)) === 'opp' ? 'The opposing ' : '') + display(ident);
    const whoLower = ident => (sideOf(plOf(ident)) === 'opp' ? 'the opposing ' : '') + display(ident);
    const say = text => { t = Math.round((t + 0.01) * 1000) / 1000; raw.messages.push({ t, text, conf: 100 }); return t; };
    const hpOf = s => { const m = /^(\d+)\/(\d+)/.exec(s || ''); return m ? { cur: +m[1], max: +m[2] } : /^0/.test(s || '') ? { cur: 0, max: 100 } : null; };
    const tag = (p, k) => { const x = p.find(v => v.startsWith('[' + k + ']')); return x ? x.slice(k.length + 2).trim() : null; };
    const STAT = { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', accuracy: 'accuracy', evasion: 'evasiveness' };
    const UP = ['won\'t go any higher', 'rose', 'rose sharply', 'rose drastically'], DOWN = ['won\'t go any lower', 'fell', 'harshly fell', 'severely fell'];
    const STATUS = { brn: 'was burned!', par: 'is paralyzed, so it may be unable to move!', psn: 'was poisoned!', tox: 'was badly poisoned!', slp: 'fell asleep!', frz: 'was frozen solid!' };
    const WEATHER = { raindance: 'It started to rain!', primordialsea: 'A heavy rain began to fall!', sunnyday: 'The sunlight turned harsh!', desolateland: 'The sunlight turned extremely harsh!', sandstorm: 'A sandstorm kicked up!', snow: 'It started to snow!', snowscape: 'It started to snow!', hail: 'It started to hail!' };
    const TERRAIN = { grassyterrain: 'Grass grew to cover the battlefield!', electricterrain: 'An electric current ran across the battlefield!', psychicterrain: 'The battlefield got weird!', mistyterrain: 'Mist swirled about the battlefield!' };
    const SIDECOND = { tailwind: 'tailwind', reflect: 'reflect', lightscreen: 'lightscreen', auroraveil: 'auroraveil', stealthrock: 'stealthrock' };
    const fieldLine = (sideKey, field, phase) => CME.canonicalText({ type: 'field', side: sideKey, field, phase });
    const popup = (ident, what) => say(`[${who(ident)}'s ${what}]`);
    const snapshot = () => {
      for (const pl of ['p1', 'p2']) {
        const plates = Object.entries(active[pl]).sort().map(([pos, name], i) => {
          const h = hp[pl + ':' + name]; if (!h) return null;
          const id = species[pl + ':' + name], nm = id && lex.byId.has(id) ? lex.speciesName(base(id)) : name;
          const pct = Math.round(h.cur / h.max * 100);
          return h.max !== 100 && sideOf(pl) === 'you' ? { slot: i, name: nm, cur: h.cur, max: h.max, pct } : { slot: i, name: nm, pct };
        }).filter(Boolean);
        if (plates.length) raw.hp.push({ t: t + 0.005, side: sideOf(pl), plates });
      }
      raw.selecting.push(+(t + 0.005).toFixed(2));
    };

    for (const p of lines) {
      const [cmd] = p;
      if (cmd === 't:') { const s = +p[1]; if (t0 == null) t0 = s; t = Math.max(t, s - t0); continue; }
      switch (cmd) {
        case 'switch': case 'drag': {
          const pl = plOf(p[1]), pos = posOf(p[1]), name = nameOf(p[1]);
          species[pl + ':' + name] = speciesId(p[2].split(',')[0]);
          const h = hpOf(p[3]); if (h) hp[pl + ':' + name] = h;
          const prev = active[pl][pos];
          if (prev && prev !== name && cmd === 'switch' && (hp[pl + ':' + prev] || {}).cur > 0)
            say(sideOf(pl) === 'you' ? `${display(pl + 'a: ' + prev)}, come back!` : `${players[pl]} withdrew ${display(pl + 'a: ' + prev)}!`);
          active[pl][pos] = name;
          if (cmd === 'drag') say(`${who(p[1])} was dragged out!`);
          else say(sideOf(pl) === 'you' ? `Go! ${display(p[1])}!` : `${players[pl]} sent out ${display(p[1])}!`);
          break;
        }
        case 'detailschange': { const id = speciesId(p[2].split(',')[0]); if (lex.byId.get(id) && lex.byId.get(id).mega) megaOf[plOf(p[1]) + ':' + base(id)] = id; break; }
        case '-mega': {
          const pl = plOf(p[1]);
          say(`${who(p[1])}'s ${p[3] || 'Mega Stone'} is reacting to ${players[pl]}'s Omni Ring!`);
          say(`${who(p[1])} has Mega Evolved into Mega ${display(p[1])}!`);
          break;
        }
        case 'move': {
          const at = say(`${who(p[1])} used ${p[2]}!`);
          const spread = tag(p, 'spread');
          const tg = spread != null ? spread.split(',').map(s => s.trim() + ':') : p[3] && p[3] !== p[1] && /^p[12]/.test(p[3]) ? [p[3]] : [];
          const named = tg.map(x => {
            const pl = plOf(x), pos = posOf(x), name = /:\s*\S/.test(x) ? nameOf(x) : active[pl][pos];
            return name ? whoLower(`${pl}${pos}: ${name}`) : null;
          }).filter(Boolean);
          if (named.length) targets.set(at, named.join(' and '));
          break;
        }
        case 'cant':
          if (p[2] === 'slp') say(`${who(p[1])} is fast asleep.`);
          else if (p[2] === 'recharge') say(`${who(p[1])} must recharge!`);
          else if (p[2] === 'flinch') say(`${who(p[1])} flinched and couldn't move!`);
          break;
        case 'faint': { const k = keyOf(p[1]); if (hp[k]) hp[k].cur = 0; say(`${who(p[1])} fainted!`); break; }
        case '-supereffective': say(`It's super effective on ${whoLower(p[1])}!`); break;
        case '-resisted': say(`It's not very effective on ${whoLower(p[1])}...`); break;
        case '-immune': say(`It doesn't affect ${whoLower(p[1])}...`); break;
        case '-crit': say(`A critical hit on ${whoLower(p[1])}!`); break;
        case '-miss': if (p[2]) say(`${who(p[2])} avoided the attack!`); break;
        case '-boost': case '-unboost': {
          const n = Math.min(3, Math.abs(+p[3] || 0)), words = (cmd === '-boost') === (+p[3] >= 0) ? UP : DOWN;
          if (STAT[p[2]]) say(`${who(p[1])}'s ${STAT[p[2]]} ${words[n]}!`);
          break;
        }
        case '-status': if (STATUS[p[2]]) say(`${who(p[1])} ${STATUS[p[2]]}`); break;
        case '-curestatus': if (p[2] === 'slp') say(`${who(p[1])} woke up!`); break;
        case '-start': {
          const what = toId(String(p[2]).replace(/^move:\s*/, ''));
          if (what === 'taunt') say(`${who(p[1])} fell for the taunt!`);
          else if (what === 'yawn') say(`${who(p[1])} grew drowsy!`);
          else if (what === 'saltcure') say(`${who(p[1])} is being salt cured!`);
          break;
        }
        case '-end': if (toId(String(p[2]).replace(/^move:\s*/, '')) === 'taunt') say(`${who(p[1])} shook off the taunt!`); break;
        case '-singleturn': case '-activate': {
          const what = toId(String(p[2]).replace(/^move:\s*/, ''));
          if (/^(protect|detect|spikyshield|kingsshield|banefulbunker|silktrap|burningbulwark)$/.test(what)) say(`${who(p[1])} protected itself!`);
          break;
        }
        case '-ability': popup(p[1], p[2]); break;
        case '-item': popup(p[1], p[2]); break;
        case '-enditem': if (!/\[from\] stealeat|\[silent\]/.test(p.join('|'))) popup(p[1], p[2]); break;
        case '-weather': {
          const w = toId(p[1]);
          if (p.some(v => v === '[upkeep]') || w === 'none') break;
          const of = tag(p, 'of'), from = tag(p, 'from');
          if (of && from && /^ability:/.test(from)) popup(of, from.replace(/^ability:\s*/, ''));
          if (WEATHER[w]) say(WEATHER[w]);
          break;
        }
        case '-fieldstart': {
          const f = toId(String(p[1]).replace(/^move:\s*/, ''));
          const of = tag(p, 'of'), from = tag(p, 'from');
          if (of && from && /^ability:/.test(from)) popup(of, from.replace(/^ability:\s*/, ''));
          if (TERRAIN[f]) say(TERRAIN[f]);
          else if (f === 'trickroom' && of) say(`${who(of)} twisted the dimensions!`);
          else if (f === 'gravity') say('Gravity intensified!');
          break;
        }
        case '-sidestart': case '-sideend': {
          const f = SIDECOND[toId(String(p[2]).replace(/^move:\s*/, ''))];
          const line = f && fieldLine(sideOf(p[1].slice(0, 2)), f, cmd === '-sidestart' ? 'start' : 'end');
          if (line) say(line);
          break;
        }
        case '-damage': case '-heal': case '-sethp': {
          const k = keyOf(p[1]), h = hpOf(p[2]);
          if (h) hp[k] = h;
          const from = tag(p, 'from') || '';
          if (cmd === '-damage') {
            if (/^item:\s*Life Orb/i.test(from)) say(`${who(p[1])} lost some of its HP!`);
            else if (/^brn$/i.test(from)) say(`${who(p[1])} was hurt by its burn!`);
            else if (/^(psn|tox)$/i.test(from)) say(`${who(p[1])} was hurt by its poisoning!`);
            else if (/Stealth Rock/i.test(from)) say(`Pointed stones dug into ${whoLower(p[1])}!`);
            else if (/^Sandstorm$/i.test(from)) say(`${who(p[1])} is buffeted by the sandstorm!`);
            else if (/Salt Cure/i.test(from)) say(`${who(p[1])} is hurt by Salt Cure!`);
          } else if (cmd === '-heal') {
            const item = /^item:\s*(.+)$/i.exec(from);
            if (item) say(`${who(p[1])} restored a little HP using its ${item[1]}!`);
            else if (/^drain$/i.test(from)) { const of = tag(p, 'of'); if (of) say(`${who(of)} had its energy drained!`); }
            else if (from) say(`${who(p[1])} had its HP restored.`);
          }
          break;
        }
        case 'turn': {
          t = Math.round((t + 0.01) * 1000) / 1000;
          raw.extra.push({ type: 'turn', t, n: +p[1] });
          snapshot();
          break;
        }
        case '-message': { const m = /^(.+?) forfeited\.?$/.exec(p[1] || ''); if (m) forfeit = m[1]; break; }
        case 'win': winner = p[1]; break;
      }
    }
    const result = winner == null ? null : toId(winner) === toId(players[me]) ? 'win' : 'loss';
    if (result) say(result === 'win' ? `You defeated ${players[them]}!` : `You lost to ${players[them]}!`);

    /* ---- team sheets: exact moves, items, abilities, keyed by the form that battled ---- */
    const moveName = s => { const m = lex.moveById.get(toId(s)); return m ? m.name : s; };
    const itemName = s => { const i = lex.itemById.get(toId(s)); return i ? i.name : s; };
    const abilityName = s => { const a = (lex.abilities || []).find(x => toId(x.name || x) === toId(s)); return a ? (a.name || a) : s; };
    const overrides = { format: gametype === 'singles' ? 'singles' : 'doubles', mode: 'showdown', opponent: players[them], result: result || undefined };
    if (myTeam && myTeam.n >= Math.min(5, team[me].length)) { overrides.teamName = myTeam.t.name; overrides.teamId = myTeam.t.tid || myTeam.t.id || myTeam.t.name; }
    for (const pl of ['p1', 'p2']) {
      if (!sheets[pl]) continue;
      const so = overrides[sideOf(pl)] = { mons: {} };
      for (const packed of sheets[pl].split(']')) {
        const f = packed.split('|');
        if (!f[0] && !f[1]) continue;
        const id = speciesId(f[1] || f[0]);
        const key = megaOf[pl + ':' + base(id)] || id;
        so.mons[key] = { moves: (f[4] || '').split(',').filter(Boolean).map(moveName), item: f[2] ? itemName(f[2]) : undefined, ability: f[3] ? abilityName(f[3]) : undefined };
      }
    }

    /* ---- the game ---- */
    const slots = list => list.map((id, slot) => ({ slot, id, confidence: 1, candidates: [], crop: null, name: null }));
    const preview = { you: slots(team[me]), opp: slots(team[them]) };
    const playedAt = t0 != null ? new Date(t0 * 1000).toISOString() : null;
    /* The id is the battle's first timestamp, the same in the page and in a bare pasted log, and
       the one Champions Deck 5.1.0+ gives a replay imported there: one game, one match. */
    raw.hints = { format: overrides.format, formatBy: 'user', mode: 'showdown', opponent: players[them], playerName: players[me], teamName: overrides.teamName || '', teamId: overrides.teamId || '' };
    const baseInfo = {
      id: t0 != null ? `showdown-${t0}` : CME.gameId(playedAt, players[them]), playedAt,
      source: { kind: 'showdown', file: opts.file || null, replayId, tier, rated },
    };
    const m = builder.fromRaw(raw, preview, baseInfo, overrides);
    if (forfeit) m.resultReason = 'forfeit';
    else if (result) m.resultReason = 'showdown';
    m.player = { name: players[me] };
    m.showdownLog = log.trim();
    for (const tr of m.turns) for (const e of tr.events) {
      if (e.type !== 'move' || !targets.has(e.t)) continue;
      e.targets = targets.get(e.t).split(/\s+and\s+/).map(x => ({ side: /^the opposing /i.test(x) ? 'opp' : 'you', name: x.replace(/^the opposing\s+/i, '').trim() }));
    }
    return { match: m, me: players[me], them: players[them] };
  }

  Object.assign(CME, { matchFromShowdown, isShowdownReplay: isShowdown });
})(typeof window !== 'undefined' ? window : globalThis);
