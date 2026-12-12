/* Battle text -> structured events.

   Input is whatever OCR read out of a message box (or a View Log screenshot): one or more
   sentences. Output is a list of events. Nothing is ever dropped: a sentence no template
   recognises becomes {type:'text'} so it still shows in the log and can be fixed in review.

   Templates follow the English wording the mainline games have used since Gen 8, which
   Champions inherits ("The opposing X used Y!"). Wording that turns out to differ in Champions
   is a one-line change here, and test/messages.test.js pins the behaviour. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const { cleanText } = CME;

  /* "The opposing", tolerant of the usual OCR slips (0 for o, 1 for i, a dropped letter). */
  const OPP_PREFIX = /^(?:the\s+)?(?:opp?[o0]s[il1]n[g9]|foe'?s?|enemy)\s+/i;
  const OWN_PREFIX = /^(?:your|ally|the\s+ally)\s+/i;

  const STAT_NAMES = {
    'attack': 'atk', 'defense': 'def', 'sp. atk': 'spa', 'special attack': 'spa', 'sp. def': 'spd',
    'special defense': 'spd', 'speed': 'spe', 'accuracy': 'acc', 'evasiveness': 'eva', 'stats': 'all',
  };
  const STAT_VERBS = [
    ['rose drastically', 3], ['rose sharply', 2], ['rose', 1],
    ['severely fell', -3], ['harshly fell', -2], ['fell', -1],
    ["won't go any higher", 0], ["won't go any lower", 0],
  ];

  const WEATHER = [
    [/^it started to rain!?$/i, 'rain', 'start'], [/^a heavy rain began to fall!?$/i, 'rain', 'start'],
    [/^the sunlight turned (?:extremely )?harsh!?$/i, 'sun', 'start'],
    [/^a sandstorm kicked up!?$/i, 'sand', 'start'],
    [/^it started to (?:snow|hail)!?$/i, 'snow', 'start'],
    [/^the rain (?:stopped|continues to fall)\.?!?$/i, 'rain', null],
    [/^(?:the )?harsh sunlight (?:faded|is strong)\.?!?$/i, 'sun', null],
    [/^the sunlight is strong\.?$/i, 'sun', 'continue'],
    [/^the sandstorm (?:subsided|is raging|rages)\.?!?$/i, 'sand', null],
    [/^(?:the )?(?:snow|hail) (?:stopped|continues to fall)\.?!?$/i, 'snow', null],
  ];
  const TERRAIN = [
    [/electric current ran across the battlefield/i, 'electric', 'start'],
    [/grass grew to cover the battlefield/i, 'grassy', 'start'],
    [/mist swirled (?:around|about) the battlefield/i, 'misty', 'start'],
    [/the battlefield got weird/i, 'psychic', 'start'],
    [/the electricity disappeared from the battlefield/i, 'electric', 'end'],
    [/the grass disappeared from the battlefield/i, 'grassy', 'end'],
    [/the mist disappeared from the battlefield/i, 'misty', 'end'],
    [/the weirdness disappeared from the battlefield/i, 'psychic', 'end'],
  ];
  const FIELD = [
    [/twisted the dimensions/i, 'trickroom', 'start'],
    [/twisted dimensions returned to normal/i, 'trickroom', 'end'],
    [/tailwind blew from behind (your|the opposing) team/i, 'tailwind', 'start'],
    [/tailwind started blowing on (your|the opposing) side/i, 'tailwind', 'start'],   /* Champions wording */
    /* Champions says "side's"; the rest of the series "team's". Tolerant of the usual misreads
       ("The opsosing side's taitwind petered out."). */
    [/(your|the op[a-z]{3,6}ng) (?:team|side)['’]s ta[a-z]{2,4}nd petered out/i, 'tailwind', 'end'],
    /* Champions says "side" where the series said "team" ("Light Screen made the opposing side
       stronger against special moves!", "The opposing side's Aurora Veil wore off!"). */
    [/reflect made (your|the opposing) (?:team|side) stronger/i, 'reflect', 'start'],
    [/light screen made (your|the opposing) (?:team|side) stronger/i, 'lightscreen', 'start'],
    [/aurora veil made (your|the opposing) (?:team|side) stronger/i, 'auroraveil', 'start'],
    [/(your|the opposing) (?:team|side)['’]s (reflect|light screen|aurora veil) wore off/i, null, 'end'],
    [/gravity intensified/i, 'gravity', 'start'],
    [/gravity returned to normal/i, 'gravity', 'end'],
    /* Stealth Rock, set: "Pointed stones float in the air on the opposing side!" */
    [/pointed stones float in the air (?:all )?(?:on|around) (your|the opposing) (?:team|side)/i, 'stealthrock', 'start'],
  ];
  const STATUS = [
    [/^(.+?) was burned!?$/i, 'brn'], [/^(.+?) (?:is|was) paralyzed[,!].*$/i, 'par'],
    [/^(.+?) was badly poisoned!?$/i, 'tox'], [/^(.+?) was poisoned!?$/i, 'psn'],
    [/^(.+?) fell asleep!?$/i, 'slp'], [/^(.+?) was frozen solid!?$/i, 'frz'],
    [/^(.+?) became confused!?$/i, 'confusion'],
  ];
  const RESULT = [
    [/^you (?:won|defeated|beat)\b/i, 'win'], [/^(?:victory|you win|win)!?$/i, 'win'],
    [/^you (?:lost|were defeated)\b/i, 'loss'], [/^(?:defeat|you lose|lose)!?$/i, 'loss'],
    [/^you (?:forfeited|surrendered|gave up)/i, 'loss', 'forfeit'],
    [/^(.+?) (?:forfeited|surrendered|gave up)/i, 'win', 'forfeit'],
    [/^(?:your time is up|you ran out of time)/i, 'loss', 'timer'],
    [/^(?:your opponent|(.+?)) ran out of time/i, 'win', 'timer'],
  ];

  /* Split a text box into sentences. "Mr. Mime" and "..." must not split. */
  /* Box borders and UI edges come through OCR as | [ ] = _ ~; battle text never uses them. */
  /* Words a battle message can start with that are only 1-3 letters long. Any other short
     scrap at the start ("hs", "NR", "N\ EN") is scenery the filter let through. */
  /* Short first words that are real starts ("It's…" and its misreads "I's", "lt's"). */
  const SHORT_STARTS = new Set(['a', 'it', "it's", "it’s", "i's", "i’s", "lt's", 'the', 'go', 'go!', 'you', 'but', 'hit', 'its', 'mr.', 'mr', 'mew']);
  function cleanBattleText(text) {
    let t = cleanText(String(text || '').replace(/[|\[\]{}=_~<>«»©®°•\\]/g, ' '))
      .replace(/^[^A-Za-z0-9"']+/, '').replace(/[^A-Za-z0-9!?.'")]+$/, '');
    const words = t.split(' ');
    while (words.length > 2 && (!/[A-Za-z]/.test(words[0]) || (words[0].replace(/[^A-Za-z'!.]/g, '').length <= 3 && !SHORT_STARTS.has(words[0].toLowerCase())))) words.shift();
    /* Trailing scraps after the final punctuation. */
    t = words.join(' ').replace(/([!?.])\s+\S{1,3}$/, '$1');
    return t;
  }
  function sentences(text) {
    const t = cleanBattleText(text);
    if (!t) return [];
    const out = [];
    let cur = '';
    for (let i = 0; i < t.length; i++) {
      cur += t[i];
      const c = t[i], next = t[i + 1];
      if ((c === '!' || c === '?' || c === '.') && (next === ' ' || next === undefined)) {
        if (c === '.' && /(?:\bMr|\bMt|\bSt|\bSp|\bJr)\.$/.test(cur)) continue;
        if (c === '.' && t[i - 1] === '.' && t[i + 2] && /[a-z]/.test(t[i + 2])) continue;
        if (next === ' ' && t[i + 2] && /[a-z]/.test(t[i + 2]) && c !== '!') continue;
        out.push(cur.trim()); cur = '';
      }
    }
    if (cur.trim()) out.push(cur.trim());
    /* Some messages are two exclamations that only mean something together:
       "Go! Garchomp!", "Your foe's weak! Get 'em, X!", "X, switch out! Come back!". */
    const merged = [];
    for (const s of out) {
      const prev = merged[merged.length - 1];
      if (prev && /^(?:go|your foe's weak|just a little more|.+, switch out|.+, that's enough)!$/i.test(prev)) merged[merged.length - 1] = prev + ' ' + s;
      else merged.push(s);
    }
    return merged;
  }

  class MessageParser {
    constructor(lexicon, opts = {}) {
      this.lex = lexicon;
      this.playerName = opts.playerName || null;
    }

    mon(phrase) {
      let p = cleanText(phrase).replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.'\-)]+$/g, '').replace(/\s+/g, ' ');
      let side = 'you';
      if (OPP_PREFIX.test(p)) { side = 'opp'; p = p.replace(OPP_PREFIX, ''); }
      else if (OWN_PREFIX.test(p)) p = p.replace(OWN_PREFIX, '');
      else {
        /* "Opposing" mangled past the pattern above ("the epacsing Basculegion"): a word close
           to it, followed by a Pokémon name, is still the opponent's. */
        const g = /^(?:the\s+)?([A-Za-z0-9]{5,10})\s+(.+)$/i.exec(p);
        /* …or split in two ("toe opaesieg Incineroar"): the two words together against
           "theopposing". */
        const g2 = /^([A-Za-z0-9]{2,4})\s+([A-Za-z0-9]{5,10})\s+(.+)$/.exec(p);
        /* The name after it may be garbled too ("The cppaung Toaapes", 2026-10-19 streams): a
           loose match is enough once "opposing" is this close.
           Under 0.7 a loose match is often another species ("Sirtera" is closer to Torterra
           than to Sinistcha); those stay unresolved for the team-aware step in model.js. */
        const loose = s => this.lex.matchSpecies(s) || this.lex.matchSpecies(s, { minScore: 0.6 });
        const named = s => { const m = this.lex.matchSpecies(s) || this.lex.matchSpecies(s, { minScore: 0.7 }); return m ? m.name : s; };
        /* Very close to "opposing" settles the side on its own ("The appoung Prana"); the name
           is then left to model.js, which knows their six. */
        const d1 = g ? CME.levenshtein(g[1].toLowerCase(), 'opposing') : 9, d2 = g2 ? CME.levenshtein((g2[1] + g2[2]).toLowerCase(), 'theopposing') : 9;
        if (g && (d1 <= 2 || (d1 <= 3 && loose(g[2])))) { side = 'opp'; p = named(g[2]); }
        else if (g2 && (d2 <= 3 || (d2 <= 4 && loose(g2[3])))) { side = 'opp'; p = named(g2[3]); }
        /* …or run together into one word ("theopnosirggarchon", 2026-10-03): a front close to
           "theopposing" and a Pokémon name after it. */
        else if (/^[A-Za-z]{14,}$/.test(p) && !this.lex.matchSpecies(p)) {
          for (let n = 9; n <= 13; n++) {
            const head = p.slice(0, n).toLowerCase(), rest = p.slice(n), sp = rest.length >= 4 && this.lex.matchSpecies(rest, { minScore: 0.75 });
            if (sp && sp.score >= 0.75 && CME.levenshtein(head, 'theopposing') <= 3) { side = 'opp'; p = sp.name; break; }
          }
        }
        /* …or one run-together word with both halves garbled, perhaps behind a scrap (
           "aaastreopposingirceedee", 2026-10-19 streams): a clear "theopposing" or "opposing"
           near the start still settles the side, and the rest is matched loosely. Without
           this the opponent's Pokémon was filed as an unknown one of yours. */
        if (side === 'you' && /^[A-Za-z]{12,}$/.test(p) && !this.lex.matchSpecies(p, { minScore: 0.85 })) {
          const f = p.toLowerCase().replace(/[^a-z0-9]/g, '');
          let best = null;
          for (let i = 0; i <= Math.min(6, f.length - 12); i++) {
            for (const [word, slack] of [['theopposing', 3], ['opposing', 2]]) {
              for (let n = word.length - 2; n <= word.length + 2; n++) {
                const d = CME.levenshtein(f.slice(i, i + n), word);
                if (d <= slack && (!best || d < best.d)) best = { d, end: i + n };
              }
            }
          }
          if (best && f.length - best.end >= 4) {
            const rest = f.slice(best.end), sp = this.lex.matchSpecies(rest, { minScore: 0.6 });
            side = 'opp';
            p = sp ? sp.name : rest;
          }
        }
      }
      let sp = this.lex.matchSpecies(p);
      /* Champions gives Pokémon titles: "Archaludon the Sociable", "Incineroar the Sleepy". */
      let title = null;
      /* Up to two words: "Garchomp the Rank Master". */
      const tm = /^(.+?)\s+the\s+([A-Za-z'-]+(?:\s+[A-Za-z'-]+)?)$/i.exec(p);
      if (tm && (!sp || sp.score < 0.9)) { const s2 = this.lex.matchSpecies(tm[1]); if (s2) { sp = s2; title = tm[2]; p = tm[1]; } }
      return sp
        ? { side, raw: p, name: sp.name, ids: sp.ids, score: sp.score, title }
        : { side, raw: p, name: p, ids: [], score: 0, unresolved: true };
    }
    monList(phrase, side) {
      return phrase.split(/\s+and\s+|,\s*/i).filter(Boolean).map(p => {
        const m = this.mon(p); if (side) m.side = side; return m;
      });
    }

    /* One text box (possibly several sentences) -> events. */
    parse(text) {
      const out = [];
      for (const s of sentences(text)) out.push(...this.parseSentence(this.bestStart(s)));
      return out;
    }

    /* Floating text is read with scraps of the arena in front of it ("OSEAN Ve LTE ' The
       opposing Incineroar fainted!"). If a sentence does not read cleanly, drop leading words
       one at a time and take the first version that does: every name resolves, and it is
       not just unrecognised text. Dropping stops at the first clean start, so "The opposing"
       is never stripped off a sentence that already parses. */
    bestStart(s) {
      /* Trainer names are one or two words; anything longer is arena noise in front of it. */
      const clean = evs => evs.length && evs.some(e => e.type !== 'text') && !evs.some(e => e.mon && e.mon.unresolved) &&
        !evs.some(e => e.trainer && (/[^A-Za-z0-9 ._'-]/.test(e.trainer) || e.trainer.trim().split(/\s+/).length > 2));
      /* OCR often reads the closing "!" as l, I or 1 ("Attack felll", "fairy aural"). */
      /* A lone letter in front of a name is a scrap ("A Annihilape and Rillaboom's Attack
         fell!"); game text that starts with "A" goes on in lower case ("A tailwind…"). */
      if (/^[A-Za-z]\s+[A-Z][a-z]/.test(s) && clean(this.parseSentence(s.slice(2)))) s = s.slice(2);
      const variants = [s];
      if (!/[!?.]$/.test(s)) variants.push(s.replace(/[lI1|]$/, '!'), s + '!');
      for (const v of variants) if (clean(this.parseSentence(v))) return v;
      const words = s.split(' ');
      for (let k = 1; k <= Math.min(10, words.length - 2); k++) {
        for (const v of variants) {
          const t = v.split(' ').slice(k).join(' ');
          if (clean(this.parseSentence(t))) return t;
        }
      }
      /* Not a known message, but a real sentence once its "!" is restored: keep that form. */
      for (const v of variants.slice(1)) if (looksLikeSentence(v) && !looksLikeSentence(s)) return v;
      return s;
    }
    /* A read cleaned up for storing: each sentence from its best start. */
    cleanRead(text) { return sentences(text).map(s => this.bestStart(s)).join(' '); }

    parseSentence(s) {
      const lex = this.lex;
      let m;
      const ev = (type, extra) => [{ type, text: s, ...extra }];

      /* ---- turn structure ---- */
      if ((m = s.match(/^turn\s*(\d+)\s*[:.]?$/i))) return ev('turn', { n: +m[1] });
      if ((m = s.match(/^what will (.+?) do\??$/i))) return ev('prompt', { mon: this.mon(m[1]) });

      /* ---- results and match framing ---- */
      for (const [re, result, reason] of RESULT) if ((m = s.match(re))) {
        if (result === 'win' && reason && m[1] && /^you$/i.test(m[1])) continue;
        return ev('result', { result, reason: reason || null, who: m[1] || null });
      }
      if ((m = s.match(/^you are challenged by (.+?)!?$/i)) || (m = s.match(/^(.+?) would like to battle!?$/i)))
        return ev('opponent', { name: m[1].trim() });

      /* ---- switching ---- */
      if ((m = s.match(/^(?:go|go for it|you're in charge|do it|your foe's weak! get 'em|just a little more! hang in there)[,!]?\s+(.+?)!$/i)))
        return this.monList(m[1], 'you').map(mon => ({ type: 'switch_in', text: s, mon }));
      /* "Go! Golisopod!" read as "Goli Gol Golisopod!": short Go-like scraps, then a name. */
      if ((m = s.match(/^(?:[Gg][o0][a-z]{0,2}!?\s+){1,3}([A-Z][A-Za-z.'’-]+)!$/)) && lex.matchSpecies(m[1]) && lex.matchSpecies(m[1]).score >= 0.9)
        return [{ type: 'switch_in', text: s, mon: { ...this.mon(m[1]), side: 'you' } }];
      if ((m = s.match(/^you sent out (.+?)!$/i)))
        return this.monList(m[1], 'you').map(mon => ({ type: 'switch_in', text: s, mon }));
      if ((m = s.match(/^(.+?) sent out (.+?)!$/i))) {
        const own = this.playerName && CME.toId(m[1]) === CME.toId(this.playerName);
        return this.monList(m[2], own ? 'you' : 'opp').map(mon => ({ type: 'switch_in', text: s, mon, trainer: own ? null : m[1].trim() }));
      }
      if ((m = s.match(/^(.+?), (?:switch out! )?come back!$/i)) || (m = s.match(/^(.+?), that's enough! come back!$/i)))
        return ev('switch_out', { mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) withdrew (.+?)!$/i))) {
        const mon = this.mon(m[2]); mon.side = 'opp';
        return ev('switch_out', { mon, trainer: m[1].trim() });
      }
      if ((m = s.match(/^(.+?) went back to (.+?)!$/i))) return ev('switch_out', { mon: this.mon(m[1]) });
      /* Whirlwind, Roar, Dragon Tail: "Golisopod was dragged out!" brings it in (forced). */
      if ((m = s.match(/^(.+?) was dragged out!?$/i))) return ev('switch_in', { mon: this.mon(m[1]), forced: true });

      /* ---- moves ---- */
      if ((m = s.match(/^(.+?) used (.+?)!?$/i))) {
        const mv = lex.matchMove(m[2]);
        return ev('move', { mon: this.mon(m[1]), move: mv ? mv.name : cleanText(m[2]), moveScore: mv ? mv.score : 0 });
      }
      if ((m = s.match(/^(.+?) fainted!?$/i))) return ev('faint', { mon: this.mon(m[1]) });

      /* ---- move outcome ---- */
      /* "It's" is often read as "I's", "Its" or "lt's". */
      if ((m = s.match(/^[il1]t?['’]?s super effective(?: on (.+?))?!$/i))) return ev('effect', { effect: 'super', mon: m[1] ? this.mon(m[1]) : null });
      /* Champions' wording for a 4x hit. */
      if ((m = s.match(/^[il1]t?['’]?s extremely effective(?: on (.+?))?!$/i))) return ev('effect', { effect: 'super', x4: true, mon: m[1] ? this.mon(m[1]) : null });
      if ((m = s.match(/^[il1]t?['’]?s not very effective(?: on (.+?))?\.*!?$/i))) return ev('effect', { effect: 'resisted', mon: m[1] ? this.mon(m[1]) : null });
      /* Champions' wording for a quarter-damage hit. */
      if ((m = s.match(/^[il1]t?['’]?s mostly ineffective(?: on (.+?))?\.*!?$/i))) return ev('effect', { effect: 'resisted', x4: true, mon: m[1] ? this.mon(m[1]) : null });
      if ((m = s.match(/^it doesn't affect (.+?)\.*!?$/i))) return ev('effect', { effect: 'immune', mon: this.mon(m[1]) });
      if ((m = s.match(/^a critical hit(?: on (.+?))?!$/i))) return ev('effect', { effect: 'crit', mon: m[1] ? this.mon(m[1]) : null });
      if ((m = s.match(/^(.+?) avoided the attack!?$/i))) return ev('effect', { effect: 'miss', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?)'s attack missed!?$/i))) return ev('effect', { effect: 'miss', mon: this.mon(m[1]) });
      /* "itself" often comes back as "itselft" or "itseli". */
      if ((m = s.match(/^(.+?) protected itsel[a-z]{0,3}!?$/i))) return ev('effect', { effect: 'protect', mon: this.mon(m[1]) });
      if (/^but it failed!?$/i.test(s)) return ev('effect', { effect: 'fail' });
      if ((m = s.match(/^(.+?) had its energy drained!?$/i))) return ev('effect', { effect: 'drained', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) was damaged by the recoil!?$/i))) return ev('effect', { effect: 'recoil', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) flinched and couldn't move!?$/i))) return ev('effect', { effect: 'flinch', mon: this.mon(m[1]) });
      if ((m = s.match(/^(?:the pok[eé]mon was )?hit (\d+) times?!?\.?$/i))) return ev('effect', { effect: 'multihit', n: +m[1] });
      /* The game's Life Orb message: the holder loses HP after its own attack. */
      if ((m = s.match(/^(.+?) lost some of its hp!?$/i))) return ev('item', { mon: this.mon(m[1]), item: 'Life Orb', how: 'recoil' });

      /* ---- HP over time, and conditions (2026-10-03) ----
         Lines the owner's games showed that were being kept as plain text, most common first. Each
         names one Pokémon, so the log can spell it properly and the replay can move its HP. */
      if ((m = s.match(/^(.+?) had its hp restored\.?!?$/i))) return ev('effect', { effect: 'heal', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) is buffeted by the (sandstorm|hail)!?$/i))) return ev('effect', { effect: 'weather', weather: /hail/i.test(m[2]) ? 'snow' : 'sand', mon: this.mon(m[1]) });
      if ((m = s.match(/^pointed stones dug into (.+?)!?$/i))) return ev('effect', { effect: 'hazard', hazard: 'stealthrock', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) was hurt by its (burn|poisoning)!?$/i))) return ev('effect', { effect: 'statusdmg', status: /burn/i.test(m[2]) ? 'brn' : 'psn', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) is be[a-z]{2,3}g salt cured!?$/i))) return ev('effect', { effect: 'saltcure', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) is hurt by ([A-Z][A-Za-z' -]+?)!?$/)) && !/'s /.test(m[2])) {
        const mv = lex.matchMove(m[2]);
        return ev('effect', { effect: 'residual', what: mv && mv.score >= 0.8 ? mv.name : cleanText(m[2]), mon: this.mon(m[1]) });
      }
      if ((m = s.match(/^(.+?) (?:has|"as) been afflic\w* w\w+ an infestation by (.+?)!?$/i))) return ev('effect', { effect: 'trapped', what: 'Infestation', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) grew drowsy!?$/i))) return ev('effect', { effect: 'drowsy', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) is fast asleep\.?!?$/i))) return ev('effect', { effect: 'asleep', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) woke up!?$/i))) return ev('effect', { effect: 'woke', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) stays wide awake!?$/i))) return ev('effect', { effect: 'awake', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) fell for the taunt!?$/i))) return ev('effect', { effect: 'taunt', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) shook off the taunt!?$/i))) return ev('effect', { effect: 'tauntend', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) can['’]t use (.+?) after the taunt!?$/i))) { const mv = lex.matchMove(m[2]); return ev('effect', { effect: 'tauntblock', move: mv ? mv.name : cleanText(m[2]), mon: this.mon(m[1]) }); }
      if ((m = s.match(/^(.+?) must recharge!?$/i))) return ev('effect', { effect: 'recharge', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) is protected by the (psychic|misty) terrain!?$/i))) return ev('effect', { effect: 'terrainblock', terrain: m[2].toLowerCase(), mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) is ready to help (.+?)!?$/i))) return ev('effect', { effect: 'helping', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) vanished instantly!?$/i))) return ev('effect', { effect: 'vanish', mon: this.mon(m[1]) });
      if ((m = s.match(/^(.+?) was revived and is ready to fight again!?$/i))) return ev('effect', { effect: 'revived', mon: this.mon(m[1]) });
      /* Abilities the game announces in words instead of a popup. */
      if ((m = s.match(/^(.+?) breaks the mold!?$/i))) return ev('ability', { mon: this.mon(m[1]), ability: 'Mold Breaker' });
      if ((m = s.match(/^(.+?) is radiating a fairy aura!?$/i))) return ev('ability', { mon: this.mon(m[1]), ability: 'Fairy Aura' });
      if ((m = s.match(/^(.+?) is radiating a dark aura!?$/i))) return ev('ability', { mon: this.mon(m[1]), ability: 'Dark Aura' });
      if ((m = s.match(/^(.+?)['’]s disguise was busted!?$/i))) return ev('ability', { mon: this.mon(m[1]), ability: 'Disguise', busted: true });
      if (/^the battle has ended due to a forfeit\.?!?$/i.test(s)) return ev('info', { what: 'forfeit' });

      /* The switch-in screen (choosing who comes in) lists each of your Pokémon's moves and
         "Ability  Gale Wings". Not battle text, but it names your Pokémon's ability. */
      if ((m = s.match(/^[A4][a-z]{2,5}[il1][it]y\s+(.+?)[!.]?$/)) && lex.matchAbility(m[1], { minScore: 0.8 }))
        return ev('panel_ability', { ability: lex.matchAbility(m[1], { minScore: 0.8 }).name });

      /* ---- Mega Evolution ---- */
      if ((m = s.match(/^(.+?)'s (.+?) is reacting to (.+?)'s (.+?)!$/i))) {
        const it = lex.matchItem(m[2]);
        return ev('mega_react', { mon: this.mon(m[1]), item: it ? it.name : m[2], trainer: m[3] });
      }
      if ((m = s.match(/^(.+?) has mega evolved into mega (.+?)!$/i)))
        return ev('mega', { mon: this.mon(m[1]), into: cleanText(m[2]) });

      /* ---- stats ---- */
      /* The last word of a stat line misread by a letter ("fefl", "rcse"). */
      s = s.replace(/^(.+['’]s (?:[A-Za-z. ]+)) (\w{3,5})([!.]?)$/, (all, head, verb, end) => {
        const v = verb.toLowerCase();
        const to = CME.levenshtein(v, 'fell') <= 1 ? 'fell' : CME.levenshtein(v, 'rose') <= 1 ? 'rose' : null;
        return to && /(attack|defense|def|atk|speed|accuracy|evasiveness|stats)$/i.test(head) ? `${head} ${to}${end || '!'}` : all;
      });
      if ((m = s.match(/^(.+?)'s (attack|defense|sp\. atk|sp\. def|special attack|special defense|speed|accuracy|evasiveness|stats)(?: and (attack|defense|sp\. atk|sp\. def|speed))? (rose drastically|rose sharply|rose|severely fell|harshly fell|fell|won't go any higher|won't go any lower)!?$/i))) {
        const stages = STAT_VERBS.find(([v]) => v === m[4].toLowerCase())[1];
        const stats = [m[2], m[3]].filter(Boolean).map(x => STAT_NAMES[x.toLowerCase()]);
        /* Intimidate on both: "Talonflame and Annihilape's Attack fell!" */
        const mons = / and /.test(m[1]) && !this.mon(m[1]).ids.length ? this.monList(m[1]) : [this.mon(m[1])];
        return mons.map(mon => ({ type: 'stat', text: s, mon, stats, stages }));
      }

      /* ---- status ---- */
      for (const [re, status] of STATUS) if ((m = s.match(re))) return ev('status', { mon: this.mon(m[1]), status });

      /* ---- field ---- */
      for (const [re, kind, phase] of WEATHER) if (re.test(s)) return ev('weather', { weather: kind, phase: phase || (/stopped|faded|subsided/i.test(s) ? 'end' : 'continue') });
      /* Terrain lines are matched anywhere in the read, so scraps in front ("A TRAN Grass
         grew…") are cut off for the log. */
      for (const [re, kind, phase] of TERRAIN) if (re.test(s)) {
        const at = s.search(re), lead = /(?:^|\s)(an?|the)\s+$/i.exec(s.slice(0, at));
        const canon = s.slice(lead ? at - lead[0].trimStart().length : at);
        return ev('terrain', { terrain: kind, phase, canon: canon.charAt(0).toUpperCase() + canon.slice(1) });
      }
      for (const [re, kind, phase] of FIELD) if ((m = s.match(re))) {
        const side = m[1] ? (/^your/i.test(m[1]) ? 'you' : 'opp') : null;
        return ev('field', { field: kind || CME.toId(m[2] || ''), phase, side });
      }

      /* ---- items ---- */
      const itemEv = (monPhrase, itemText, how, extra) => {
        const it = lex.matchItem(itemText);
        if (!it) return null;
        return ev('item', { mon: this.mon(monPhrase), item: it.name, how, ...extra });
      };
      let r;
      if ((m = s.match(/^(.+?) restored (?:a little |some of its |its )?(?:hp|health) using its (.+?)!$/i)) && (r = itemEv(m[1], m[2], 'heal'))) return r;
      if ((m = s.match(/^(.+?) ate its (.+?)!$/i)) && (r = itemEv(m[1], m[2], 'consumed'))) return r;
      /* Leppa Berry: "X restored PP to its move Revival Blessing using its Leppa Berry!" */
      if ((m = s.match(/^(.+?) restored pp to its move .+? u[sc]ing it[se] (.+?)!?$/i)) && (r = itemEv(m[1], m[2], 'consumed'))) return r;
      if ((m = s.match(/^(.+?) hung on using its (.+?)!$/i)) && (r = itemEv(m[1], m[2], 'consumed'))) return r;
      if ((m = s.match(/^the (.+?) weakened the damage to (.+?)!$/i)) && (r = itemEv(m[2], m[1], 'consumed'))) return r;
      /* Champions: "The opposing Kingambit's Chople Berry lessened the damage it took!" */
      if ((m = s.match(/^(.+?)'s (.+?) (?:lessened|weakened|reduced) the damage/i)) && (r = itemEv(m[1], m[2], 'consumed'))) return r;
      if ((m = s.match(/^(.+?) was hurt by (.+?)'s (.+?)!$/i)) && (r = itemEv(m[2], m[3], 'revealed'))) return r;
      if ((m = s.match(/^(.+?) knocked off (.+?)'s (.+?)!$/i)) && (r = itemEv(m[2], m[3], 'removed'))) return r;
      if ((m = s.match(/^(.+?) frisked (.+?) and found its (.+?)!$/i)) && (r = itemEv(m[2], m[3], 'revealed'))) return r;
      if ((m = s.match(/^(.+?) (?:obtained|received) (?:an? |the )?(.+?)(?: from (.+?))?!$/i)) && (r = itemEv(m[1], m[2], 'received'))) return r;

      /* ---- "X's <something>" : an item or an ability popup ---- */
      if ((m = s.match(/^(.+?)'s ([A-Z][A-Za-z0-9' .-]+?)(?:\s+(?:activated|made|weakened|raised|boosted|cuts|lowered|prevents|was|is)\b.*)?[!.]?$/))) {
        /* 0.84 lets one wrong letter through in a short name ("Lite Orb" = Life Orb). */
        const ab = lex.matchAbility(m[2], { minScore: 0.84 });
        const it = lex.matchItem(m[2], { minScore: 0.84 });
        /* Nothing after the name: the two-line popup ("Gholdengo's" / "Life Orb"). */
        const popup = !/\b(?:activated|made|weakened|raised|boosted|cuts|lowered|prevents|was|is)\b/i.test(s.slice(m[1].length));
        if (ab && (!it || ab.score >= it.score)) return ev('ability', { mon: this.mon(m[1]), ability: ab.name, popup });
        if (it) return ev('item', { mon: this.mon(m[1]), item: it.name, how: 'revealed', popup });
      }
      /* Last resort: "... its <Item>!" anywhere names a held item. */
      if ((m = s.match(/^(.+?)\b(?:is|was|restored|lost|became)\b.*\bits (.+?)[!.]$/i)) && (r = itemEv(m[1], m[2], 'revealed'))) return r;

      return ev('text', {});
    }
  }

  /* Does an unrecognised read look like a real sentence (worth keeping) rather than scraps?
     Mostly words of 3+ letters, ends with ! or ., no stray space before the end. */
  function looksLikeSentence(s) {
    s = String(s || '').trim();
    if (!/^[A-Z"']/.test(s) || !/[A-Za-z][!.]$/.test(s)) return false;
    const words = s.split(/\s+/);
    if (words.length < 3 || words.some(w => !/[A-Za-z]/.test(w))) return false;
    /* Scraps of scenery read as text ("NFIGHT a NON!", "Terminology Cose A!"): battle text has
       no shouted words and never ends on a lone letter. */
    if (words.some(w => /^[A-Z]{3,}[!.,]?$/.test(w) && !/^(HP|PP)/.test(w))) return false;
    if (/^[A-Za-z][!.]$/.test(words[words.length - 1])) return false;
    /* A sentence has at least two real words ("A A evan!" does not). */
    if (words.filter(w => /[A-Za-z]{3,}/.test(w)).length < 2) return false;
    const real = words.filter(w => /^[A-Za-z'’-]{3,}[!.,]?$/.test(w) || /^(a|A|an|to|of|on|in|is|it|HP|by|up)[!.,]?$/.test(w)).length;
    return real / words.length >= 0.8;
  }

  /* An understood event written out cleanly, with the names as the lexicon spells them. */
  function canonical(e) {
    if (e.type === 'terrain' && e.canon) return e.canon;
    /* Singles: effectiveness without a target ("It's super effective!"). */
    if (e.type === 'effect' && !e.mon) {
      if (e.effect === 'super') return `It's ${e.x4 ? 'extremely' : 'super'} effective!`;
      if (e.effect === 'resisted') return e.x4 ? "It's mostly ineffective..." : "It's not very effective...";
    }
    if (e.type === 'info' && e.what === 'forfeit') return 'The battle has ended due to a forfeit.';
    if (e.type === 'field' && e.side) {
      const whose = e.side === 'you' ? 'your' : 'the opposing', Whose = whose[0].toUpperCase() + whose.slice(1);
      const NAME = { reflect: 'Reflect', lightscreen: 'Light Screen', auroraveil: 'Aurora Veil' };
      const AGAINST = { reflect: 'physical moves', lightscreen: 'special moves', auroraveil: 'physical and special moves' };
      if (e.field === 'tailwind' && e.phase === 'start') return `A tailwind started blowing on ${whose} side!`;
      if (e.field === 'tailwind' && e.phase === 'end') return `${Whose} side's tailwind petered out!`;
      if (e.field === 'stealthrock' && e.phase === 'start') return `Pointed stones float in the air on ${whose} side!`;
      if (NAME[e.field] && e.phase === 'start') return `${NAME[e.field]} made ${whose} side stronger against ${AGAINST[e.field]}!`;
      if (NAME[e.field] && e.phase === 'end') return `${Whose} side's ${NAME[e.field]} wore off!`;
    }
    if (e.type === 'field' && e.field === 'gravity') return e.phase === 'end' ? 'Gravity returned to normal!' : 'Gravity intensified!';
    if (!e.mon || e.mon.unresolved) return null;
    const who = (e.mon.side === 'opp' ? 'The opposing ' : '') + e.mon.name;
    const whoLower = (e.mon.side === 'opp' ? 'the opposing ' : '') + e.mon.name;
    switch (e.type) {
      case 'move': return e.moveScore ? `${who} used ${e.move}!` : null;
      case 'faint': return `${who} fainted!`;
      case 'ability':
        if (e.busted) return `${who}'s disguise was busted!`;
        if (e.ability === 'Mold Breaker' && !/^\[|'s /.test(e.text || '')) return `${who} breaks the mold!`;
        return `[${who}'s ${e.ability}]`;
      case 'switch_in': return e.forced ? `${who} was dragged out!` : null;
      case 'item':
        if (e.how === 'recoil') return `${who} lost some of its HP!`;
        if (e.how === 'consumed' && /lessened the damage/i.test(e.text)) return `${who}'s ${e.item} lessened the damage it took!`;
        if (e.popup) return `[${who}'s ${e.item}]`;
        return e.how === 'revealed' && /'s /.test(e.text) && !/ /.test(e.text.split("'s ")[1].replace(e.item, '').trim()) ? `[${who}'s ${e.item}]` : null;
      case 'mega': return `${who} has Mega Evolved into Mega ${e.mon.name}!`;
      case 'effect':
        if (e.effect === 'super') return `It's ${e.x4 ? 'extremely' : 'super'} effective on ${whoLower}!`;
        if (e.effect === 'resisted') return e.x4 ? `It's mostly ineffective on ${whoLower}.` : `It's not very effective on ${whoLower}...`;
        if (e.effect === 'immune') return `It doesn't affect ${whoLower}...`;
        if (e.effect === 'protect') return `${who} protected itself!`;
        if (e.effect === 'drained') return `${who} had its energy drained!`;
        if (e.effect === 'recoil') return `${who} was damaged by the recoil!`;
        if (e.effect === 'heal') return `${who} had its HP restored.`;
        if (e.effect === 'weather') return `${who} is buffeted by the ${e.weather === 'snow' ? 'hail' : 'sandstorm'}!`;
        if (e.effect === 'hazard') return `Pointed stones dug into ${whoLower}!`;
        if (e.effect === 'statusdmg') return `${who} was hurt by its ${e.status === 'brn' ? 'burn' : 'poisoning'}!`;
        if (e.effect === 'saltcure') return `${who} is being salt cured!`;
        if (e.effect === 'residual') return `${who} is hurt by ${e.what}!`;
        if (e.effect === 'trapped') return `${who} has been afflicted with an infestation!`;
        if (e.effect === 'drowsy') return `${who} grew drowsy!`;
        if (e.effect === 'asleep') return `${who} is fast asleep.`;
        if (e.effect === 'woke') return `${who} woke up!`;
        if (e.effect === 'awake') return `${who} stays wide awake!`;
        if (e.effect === 'taunt') return `${who} fell for the taunt!`;
        if (e.effect === 'tauntend') return `${who} shook off the taunt!`;
        if (e.effect === 'tauntblock') return `${who} can't use ${e.move} after the taunt!`;
        if (e.effect === 'recharge') return `${who} must recharge!`;
        if (e.effect === 'terrainblock') return `${who} is protected by the ${e.terrain === 'misty' ? 'Misty' : 'Psychic'} Terrain!`;
        if (e.effect === 'vanish') return `${who} vanished instantly!`;
        if (e.effect === 'revived') return `${who} was revived and is ready to fight again!`;
        return null;
      default: return null;
    }
  }

  CME.looksLikeSentence = looksLikeSentence;
  CME.canonicalText = canonical;
  CME.MessageParser = MessageParser;
  CME.splitSentences = sentences;
  CME.cleanBattleText = cleanBattleText;
})(typeof window !== 'undefined' ? window : globalThis);
