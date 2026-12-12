/* Champions' summary screen: "Battle Info" during a battle (also shown when choosing who to
   switch in) and "Show Summary" at team select. The richest screen in the game:

     left   your six: name, HP now / max (the two you didn't bring are greyed out)
     centre the highlighted Pokémon: its two types, four moves with PP left / max, Ability,
            Held Item                                     ("Moves & More" tab)
     right  their six in team-preview order: the ones they brought show HP % and a bar

   Positions are fractions of a 2556x1180 phone frame (measured on real recordings); the
   screen is found by colour (the lime tab pill and the purple "Hide Summary" button). */
(function (root) {
  'use strict';
  const CME = root.CME, V = CME.vision;

  const R = {
    tabMoves: { x: 0.415, y: 0.085, w: 0.115, h: 0.025 },
    tabStats: { x: 0.545, y: 0.085, w: 0.11, h: 0.025 },
    hide: { x: 0.575, y: 0.895, w: 0.12, h: 0.03 },
    panel: { x: 0.37, y: 0.2, w: 0.33, h: 0.6 },
    /* centre column, Moves & More */
    moveName: i => ({ x: 0.434, y: 0.252 + i * 0.1112, w: 0.14, h: 0.04 }),
    movePP: i => ({ x: 0.615, y: 0.25 + i * 0.1112, w: 0.062, h: 0.046 }),   /* stops short of the button's curved edge */
    ability: { x: 0.55, y: 0.688, w: 0.15, h: 0.045 },
    item: { x: 0.55, y: 0.785, w: 0.15, h: 0.045 },
    /* left column: six rows */
    youName: i => ({ x: 0.137, y: 0.203 + i * 0.1167, w: 0.13, h: 0.036 }),
    youHP: i => ({ x: 0.143, y: 0.243 + i * 0.1167, w: 0.07, h: 0.04 }),
    youRow: i => ({ x: 0.114, y: 0.19 + i * 0.1167, w: 0.225, h: 0.1 }),
    /* right column: six cards */
    oppPct: i => ({ x: 0.838, y: 0.353 - 0.1167 + i * 0.1167, w: 0.046, h: 0.036 }),
    oppCard: i => ({ x: 0.756, y: 0.186 + i * 0.1167, w: 0.126, h: 0.1 }),
  };

  function frac(c, r, test) {
    const p = V.px(r, c.width, c.height);
    const d = V.ctx2d(c).getImageData(p.x, p.y, Math.max(1, p.w), Math.max(1, p.h)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 16) if (test(d[i], d[i + 1], d[i + 2])) n++;
    return n / (d.length / 16);
  }
  const lime = (r, g, b) => g > 190 && r > 140 && b < 150 && g > b + 70;
  const purple = (r, g, b) => b > 150 && b > r + 50 && b > g + 60;

  /* 'moves' | 'stats' | null */
  function kind(c) {
    if (frac(c, R.hide, purple) < 0.5) return null;
    if (frac(c, R.panel, purple) < 0.25) return null;
    if (frac(c, R.tabMoves, lime) > 0.45) return 'moves';
    if (frac(c, R.tabStats, lime) > 0.45) return 'stats';
    return null;
  }

  /* Which of your rows is highlighted (lime border). */
  function highlighted(c) {
    let best = -1, bestF = 0.04;
    for (let i = 0; i < 6; i++) {
      const r = R.youRow(i);
      const f = frac(c, { x: r.x, y: r.y, w: r.w, h: 0.012 }, lime) + frac(c, { x: r.x, y: r.y + r.h - 0.012, w: r.w, h: 0.012 }, lime);
      if (f > bestF) { bestF = f; best = i; }
    }
    return best;
  }

  /* One line of text. The panel mixes white-on-dark, white-on-lavender and dimmed rows, so a
     few preparations are tried in turn until `ok(text)` accepts one (a real name, a sane
     "14/16"); the last read is returned if none does. */
  const PREPS = [
    { invert: 'auto' }, { invert: true }, { invert: true, binarize: true }, { invert: false, binarize: true },
  ];
  async function ocrLine(ocr, c, r, whitelist, height = 64, ok = null) {
    let last = { text: '', conf: 0 };
    for (const p of ok ? PREPS : PREPS.slice(0, 1)) {
      const img = V.prepForOcr(c, r, { targetHeight: height, ...p });
      const res = await ocr.recognize(img, { psm: 'line', priority: 1, params: whitelist ? { tessedit_char_whitelist: whitelist } : null });
      last = { text: (res.text || '').replace(/\s+/g, ' ').trim(), conf: res.conf };
      if (!ok || ok(last.text)) return last;
    }
    return last;
  }
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz -'.é";
  const DIGITS = '0123456789/';
  const frac2 = s => { const m = /(\d{1,3})\s*\/\s*(\d{1,3})/.exec(s); return m && +m[1] <= +m[2] && +m[2] > 0 ? { cur: +m[1], max: +m[2] } : null; };

  /* PP "14 /16" in italic digits. Champions' max PP values seen so far are all multiples of
     4 (8, 12, 16, 20); a max that isn't one is a misread small digit (the "8" after the
     slash reads as 5 or 3). The slash itself is often lost ("65" = 6/8). */
  const PP_MAX = new Set([4, 8, 12, 16, 20, 24, 32, 40]);
  const LOOKALIKE = { 5: 8, 3: 8, 6: 8, 0: 8, 9: 8 };
  function parsePP(s) {
    const t = String(s || '').replace(/[^\d/]/g, '');
    const fix = mx => PP_MAX.has(mx) ? mx : mx < 10 && LOOKALIKE[mx] ? LOOKALIKE[mx] : mx >= 10 && PP_MAX.has(+(String(mx)[0] + (LOOKALIKE[String(mx)[1]] || String(mx)[1]))) ? +(String(mx)[0] + (LOOKALIKE[String(mx)[1]] || String(mx)[1])) : null;
    const tries = [];
    if (t.includes('/')) { const [a, b] = t.split('/'); tries.push([a, b]); }
    else for (let k = 1; k < t.length; k++) tries.push([t.slice(0, k), t.slice(k)]);
    for (const [a, b] of tries) {
      if (!a || !b || a.length > 2 || b.length > 2) continue;
      const max = fix(+b), cur = +a;
      if (max && cur <= max) return { cur, max };
    }
    return null;
  }
  /* Italic digits read far better stood upright: shear the text back before OCR. */
  function deslant(src, k = 0.22) {
    const c = V.canvas(src.width + Math.ceil(k * src.height), src.height), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(1, 0, k, 1, 0, 0); g.drawImage(src, 0, 0);
    return c;
  }
  async function readPP(ocr, c, r) {
    let best = null;
    for (const k of [0.22, 0.15, 0.3]) {
      const img = deslant(V.prepForOcr(c, r, { targetHeight: 100, invert: true, binarize: true }), k);
      const res = await ocr.recognize(img, { psm: 'line', priority: 1, params: { tessedit_char_whitelist: '0123456789/' } });
      const pp = parsePP(res.text);
      /* A read with its slash intact is trusted at once. */
      if (pp && /\//.test(res.text)) return pp;
      if (pp && !best) best = pp;
    }
    return best;
  }

  /* Everything on a Moves & More view. Names are matched against the lexicon; anything that
     doesn't resolve is left out rather than guessed. */
  async function read(c, ocr, lex) {
    const jobs = [];
    const moves = [];
    const isMove = t => { const m = lex.matchMove(t); return m && m.score >= 0.75; };
    for (let i = 0; i < 4; i++) {
      jobs.push((async () => {
        const n = await ocrLine(ocr, c, R.moveName(i), LETTERS, 64, isMove);
        const mv = lex.matchMove(n.text);
        if (!mv || mv.score < 0.75) return;
        const pp = await readPP(ocr, c, R.movePP(i));
        moves[i] = { name: mv.name, ...(pp || {}) };
      })());
    }
    let ability = null, item = null;
    jobs.push(ocrLine(ocr, c, R.ability, LETTERS, 64, t => lex.matchAbility(t, { minScore: 0.75 })).then(r => { const a = lex.matchAbility(r.text, { minScore: 0.75 }); if (a) ability = a.name; }));
    jobs.push(ocrLine(ocr, c, R.item, LETTERS, 64, t => lex.matchItem(t, { minScore: 0.75 })).then(r => { const it = lex.matchItem(r.text, { minScore: 0.75 }); if (it) item = it.name; }));
    /* Your six: a row with no readable name is one you didn't bring (greyed, empty); a
       fainted one still shows its name and 0/max. */
    const you = [];
    const isName = t => { const s = lex.matchSpecies(t); return s && s.score >= 0.75; };
    for (let i = 0; i < 6; i++) {
      jobs.push((async () => {
        const n = await ocrLine(ocr, c, R.youName(i), LETTERS, 56, isName);
        const sp = lex.matchSpecies(n.text);
        if (!sp || sp.score < 0.75) { you[i] = { slot: i, out: true }; return; }
        const hp = await ocrLine(ocr, c, R.youHP(i), DIGITS, 64, t => !!frac2(t));
        you[i] = { slot: i, name: sp.name, ids: sp.ids, ...(frac2(hp.text) || {}) };
      })());
    }
    /* Their six: a card that shows "NN%" is one they brought (and has been seen). */
    const opp = [];
    for (let i = 0; i < 6; i++) {
      jobs.push(ocrLine(ocr, c, R.oppPct(i), '0123456789%', 56, t => /^\d{1,3}\s*%$/.test(t) && parseInt(t, 10) <= 100).then(r => {
        const m = /^(\d{1,3})\s*%$/.exec(r.text);
        opp[i] = { slot: i, pct: m && +m[1] <= 100 ? +m[1] : null };
      }));
    }
    await Promise.all(jobs);
    return { moves: moves.filter(Boolean), ability, item, you, opp };
  }

  CME.summaryScreen = { kind, read, regions: R, highlighted };
})(window);
