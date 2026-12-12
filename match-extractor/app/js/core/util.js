/* Shared helpers. Every core file attaches to one namespace, CME, so the same code runs in the
   browser (classic <script> tags) and in Node (the tests require() these files). */
(function (root) {
  'use strict';
  const CME = root.CME = root.CME || {};

  const toId = s => String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

  /* Text as the game prints it, normalised for comparison: curly quotes, é, stray spacing. */
  function cleanText(s) {
    return String(s || '')
      .replace(/[‘’ʼ`´]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[…]/g, '...')
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* OCR confuses a handful of glyphs in the game font. Folding them on BOTH sides before
     comparing makes "Sneas1er" and "Sneasler" identical rather than merely close. */
  function foldOcr(s) {
    return toId(String(s || '')
      .replace(/[é]/gi, 'e')
      .replace(/0/g, 'o').replace(/[1|!]/g, 'l').replace(/5/g, 's').replace(/8/g, 'b')
      .replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/cl/g, 'd').replace(/[I]/g, 'l'))
      .replace(/i/g, 'l');
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (!al) return bl; if (!bl) return al;
    let prev = new Array(bl + 1), cur = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) prev[j] = j;
    for (let i = 1; i <= al; i++) {
      cur[0] = i;
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= bl; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      [prev, cur] = [cur, prev];
    }
    return prev[bl];
  }
  /* 1 = identical, 0 = nothing in common. */
  function similarity(a, b) {
    if (!a && !b) return 1;
    const d = levenshtein(a, b);
    return 1 - d / Math.max(a.length, b.length);
  }

  /* Fuzzy index over a list of {key, name, ...} entries. Exact folded hits are O(1); otherwise
     candidates are length-filtered and scored by edit distance. */
  class FuzzyIndex {
    constructor(entries, keyOf = e => e.name) {
      this.entries = entries.map(e => ({ e, k: foldOcr(keyOf(e)) })).filter(x => x.k);
      this.exact = new Map();
      for (const x of this.entries) {
        if (!this.exact.has(x.k)) this.exact.set(x.k, []);
        this.exact.get(x.k).push(x.e);
      }
    }
    /* Returns [{entry, score}] best first. minScore trims junk. */
    search(text, { minScore = 0.75, limit = 5, filter = null } = {}) {
      const q = foldOcr(text);
      if (!q) return [];
      const hit = this.exact.get(q);
      if (hit) {
        const ok = filter ? hit.filter(filter) : hit;
        if (ok.length) return ok.map(entry => ({ entry, score: 1 }));
      }
      const out = [];
      const lo = q.length * 0.6, hi = q.length / 0.6;
      for (const x of this.entries) {
        if (x.k.length < lo || x.k.length > hi) continue;
        if (filter && !filter(x.e)) continue;
        const s = similarity(q, x.k);
        if (s >= minScore) out.push({ entry: x.e, score: s });
      }
      out.sort((a, b) => b.score - a.score);
      return out.slice(0, limit);
    }
    best(text, opts) { const r = this.search(text, { ...opts, limit: 1 }); return r[0] || null; }
  }

  const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* Readable, sortable id for a game: 2026-09-27_0505_vs-Diex (local time it was played). */
  function gameId(when, opponent) {
    const d = new Date(when || Date.now());
    const p = n => String(n).padStart(2, '0');
    const opp = String(opponent || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '').slice(0, 20);
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${opp ? '_vs-' + opp : ''}`;
  }
  /* When a recording started, from names like "ScreenRecording_09-27-2026 05-03-51_1.MP4"
     (iPhone) or "2026-09-27 05-03-51" / "20260927_050351" (other recorders).

     A piece cut from a longer recording keeps the original's name and adds where the piece
     starts and ends. LosslessCut's default: "…12-45-35_1-00.09.46.009-00.21.35.818-seg2.MP4",
     which starts 9 min 46.009 s into the recording. That offset is added, so each piece gets
     its own start time. the owner, 2026-10-03: seven pieces of one session were all dated by the
     session's start, so every piece's game took the same id and each read replaced the last. */
  function recordingStart(name) {
    name = String(name || '');
    let d = null, m = /(\d{2})-(\d{2})-(\d{4})[ _](\d{2})-(\d{2})-(\d{2})/.exec(name);
    if (m) d = new Date(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]);
    else if ((m = /(\d{4})-?(\d{2})-?(\d{2})[ _T-]?(\d{2})[-.:]?(\d{2})[-.:]?(\d{2})/.exec(name))) d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (!d) return null;
    const off = cutOffset(name);
    return off ? new Date(d.getTime() + off * 1000) : d;
  }
  /* Seconds into the original recording where a cut piece starts, from its name, or 0. */
  function cutOffset(name) {
    const m = /-(\d{1,2})\.(\d{2})\.(\d{2})(?:\.(\d{1,3}))?-\d{1,2}\.\d{2}\.\d{2}(?:\.\d{1,3})?(?:-seg\d+)?(?:\.[A-Za-z0-9]+)?$/.exec(String(name || ''));
    return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + (m[4] ? +m[4].padEnd(3, '0') / 1000 : 0) : 0;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const fmtTime = s => {
    if (s == null || !isFinite(s)) return '';
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${m}:${String(r).padStart(2, '0')}`;
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  Object.assign(CME, { toId, cleanText, foldOcr, levenshtein, similarity, FuzzyIndex, uid, gameId, recordingStart, cutOffset, clamp, fmtTime, esc });
  if (typeof module !== 'undefined' && module.exports) module.exports = CME;
})(typeof window !== 'undefined' ? window : globalThis);
