/* Raw OCR reads -> battle messages.

   The text band is read every 0.4 s, so each message is read several times while it is on
   screen, and junk reads (sparkles, move buttons) come in between. Messages are recovered by
   SEQUENCE, not by time windows: consecutive reads that say the same thing are one message;
   a blank read or a different message ends it. That keeps "Talonflame protected itself!"
   twice in one turn (with a Fake Out between) as two messages, which a time window merged.

   read = {t, region: 'message'|'popupYou'|'popupOpp'|'moveMenu', text, conf, blank?} */
(function (root) {
  'use strict';
  const CME = root.CME;

  /* Popups print "Gholdengo's" over "Life Orb": join the lines, and mark the opponent's side
     (their popups are on the right, and popups never say "The opposing"). */
  function regionText(region, raw) {
    if (region === 'popupYou' || region === 'popupOpp') {
      /* A popup is exactly two lines, "Name's" over "Ability/Item"; take that pair and ignore
         whatever else the read picked up around it, THEN mark the side (trimming junk after
         adding "The opposing" would trim the side off with it). */
      const lines = String(raw || '').split('\n').map(l => CME.cleanBattleText(l)).filter(Boolean);
      const i = lines.findIndex(l => /['’]s$/.test(l.trim()) || /['’]s\s+\S/.test(l));
      if (i < 0) return null;
      /* A name can come split where a thin letter was lost to the arena lights ("Sa amence's",
         2026-10-04: both of a game's Intimidate popups). Only a short capital start and a
         lowercase rest, so junk in front ("PE x Salamence's") still stays out of the name. */
      const m = /((?:[A-Z][a-z]{0,3} [a-z]{3,}|[A-Z][A-Za-z.\-]*(?:[ -][A-Z][A-Za-z.\-]*)*)['’]s)(?:\s+(.*))?$/.exec(lines[i]);
      if (!m) return null;
      /* What follows the name on its own line: kept only if it has a real word in it
         ("Gholdengo's Life Orb" read as one line); scraps like "8° =." mean the thing is on
         the next line. The thing's line stops at the first scrap ("Lite Orb NETO"). */
      const rest = (m[2] || '').trim();
      /* The words of an ability/item name: scraps before them are skipped ("»* Defiart"),
         scraps after them end it ("Lite Orb NETO"). */
      const thing = s => {
        const out = [];
        for (const w of String(s || '').split(/\s+/)) {
          const word = /^[A-Za-z'’.\-]+$/.test(w) && !/^[A-Z]{3,}$/.test(w);
          if (!word) { if (out.length) break; continue; }
          out.push(w);
        }
        return out.join(' ');
      };
      /* With the lexicon at hand, whichever of the two candidates is a real ability or item
         wins ("Incireroar's han" over "Intimidate": han is a scrap). */
      const lex = CME.lexicon;
      const real = t => t && lex && (lex.matchAbility(t, { minScore: 0.75 }) || lex.matchItem(t, { minScore: 0.75 }));
      const a = thing(rest), b = lines[i + 1] ? thing(lines[i + 1]) : '';
      const text = real(a) ? `${m[1]} ${a}` : real(b) ? `${m[1]} ${b}`
        : /[A-Za-z]{3}/.test(rest) ? `${m[1]} ${a || rest}` : b ? `${m[1]} ${b}` : m[1];
      return region === 'popupOpp' ? 'The opposing ' + text : text;
    }
    const text = CME.cleanBattleText(String(raw || '').replace(/\n+/g, ' '));
    return /[A-Za-z]{3}/.test(text) ? text : null;
  }

  /* Keep the sentences that mean something, or at least read like a real sentence. */
  function keepSentences(parser, text) {
    if (!text) return null;
    /* "The opposing X's Y" from a popup is already exact; trimming must not eat the side. */
    if (/^The opposing [A-Z][^!.]*['’]s /.test(text)) { const evs = parser.parse(text); if (evs.some(e => e.type !== 'text')) return text; }
    const keep = CME.splitSentences(text).map(s => parser.bestStart(s))
      .filter(s => parser.parseSentence(s).some(e => e.type !== 'text') || CME.looksLikeSentence(s));
    return keep.length ? keep.join(' ') : null;
  }

  /* What a read means, so two reads with different noise still match. */
  function signature(evs) {
    return evs.filter(e => e.type !== 'text').map(e => [e.type, e.mon && e.mon.side, e.mon && !e.mon.unresolved ? e.mon.name : '',
      e.move || e.item || e.ability || e.effect || e.status || e.field || e.weather || e.terrain || (e.stats || []).join('') || ''].join(':')).join('|');
  }
  /* Best of several reads of one message: understood, names resolved, then the most complete
     and confident. (Junk around a read is already trimmed, so a longer understood read is a
     fuller one: a read taken while the text faded can lose "The opposing" but never add it.) */
  function quality(evs, text, conf) {
    const u = evs.filter(e => e.type !== 'text');
    if (!u.length) return conf / 10;
    return 1000 + u.length * 50 - u.filter(e => e.mon && e.mon.unresolved).length * 400 + text.length * 0.3 + conf / 5 +
      (u.some(e => e.mon && e.mon.side === 'opp') ? 15 : 0);
  }

  /* Is this read the message already being read? Same meaning; or nearly the same letters;
     or a garbled read (text fading in or out) that is loosely similar; or a read with its
     start or end cut off, which matches the front or back of the other. */
  function alike(k, sig, cur) {
    if (sig && sig === cur.sig) return true;
    const sim = CME.similarity(k, cur.k);
    if (sim > 0.8) return true;
    if ((!sig || !cur.sig) && sim > 0.6) return true;
    const [a, b] = k.length <= cur.k.length ? [k, cur.k] : [cur.k, k];
    if (a.length >= 12 && (CME.similarity(a, b.slice(-a.length)) > 0.8 || CME.similarity(a, b.slice(0, a.length)) > 0.8)) return true;
    return false;
  }

  function mergeReads(reads, parser, { popups = true } = {}) {
    const out = [];
    const streams = popups ? ['message', 'popupYou', 'popupOpp'] : ['message'];
    for (const region of streams) {
      const rs = reads.filter(r => r.region === region).sort((a, b) => a.t - b.t);
      let cur = null;
      const close = () => { if (cur) out.push(cur); cur = null; };
      for (const r of rs) {
        if (r.blank) { close(); continue; }
        const text = keepSentences(parser, regionText(region, r.text));
        /* Junk does not end a message. Popups sit among arena scraps that pull OCR confidence
           down, but they only count when they name a known Pokémon's known ability or item,
           which is a far stronger test than confidence. */
        if (!text || r.conf < (region === 'message' ? 30 : 15)) continue;
        const evs = parser.parse(text);
        if (region !== 'message' && !evs.some(e => (e.type === 'ability' || e.type === 'item') && e.mon && !e.mon.unresolved)) continue;
        const sig = signature(evs), k = CME.foldOcr(text), q = quality(evs, text, r.conf);
        const same = cur && r.t - cur.last < 3.5 && alike(k, sig, cur);
        if (same) {
          cur.last = r.t; cur.reads++;
          if (q > cur.q) Object.assign(cur, { text, k, sig, q, conf: r.conf });
          continue;
        }
        close();
        cur = { t: r.t, last: r.t, text, k, sig, q, conf: r.conf, reads: 1, region };
      }
      close();
    }
    return out.sort((a, b) => a.t - b.t).map(m => ({ t: m.t, text: m.text, conf: m.conf, reads: m.reads, region: m.region }));
  }

  Object.assign(CME, { mergeReads, regionText, keepSentences, readSignature: signature });
})(typeof window !== 'undefined' ? window : globalThis);
