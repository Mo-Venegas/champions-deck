/* Readers for Pokémon Champions' own screens, measured from a real iPhone recording.

   Team select ("Select 4 Pokémon to send into battle."): your six on the left as purple cards
   with name + held item; theirs on the right as crimson cards with icon + type badges.
   Standing By ("Preparing for Battle"): same two columns, your picks turn lime and carry the
   order you picked them in (1-4; the first two lead in doubles).

   Nothing here needs calibrating: card columns are found by colour, rows by the gaps between
   cards, text by the white-letters-on-dark filter. Positions are relative to what is found,
   so the same code handles phone (wide) and Switch (16:9) layouts. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const V = CME.vision;

  const KEYWORDS = {
    select: /select\s*\d\s*pok[eé]mon|send into battle/i,
    standby: /preparing for battle|standing by/i,
    lobby: /opponent has been found|get ready to battle|matchmaking/i,
    format: /(double|single)\s*battle/i,
    mode: /\b(ranked|casual|private)\s*battles?\b/i,
    result: /you defeated|you lost to|\bwon!|lost\.\.\./i,
  };

  /* Colour tests for the card backgrounds. */
  const COLORS = {
    /* Their cards: crimson, shading to magenta lower down. The cards are slightly see-through,
       so over casual battles' bright stadium they read lighter and pinker (114,33,101) than
       over ranked's dark arena (91,8,38): red clearly above green, and above blue. */
    crimson: (r, g, b) => r > 85 && g < 70 && r > g * 2 && r > b * 1.05 && b < 140,
    purple: (r, g, b) => b > 100 && b > r * 1.7 && g < r * 1.3 && r < 140,
    lime: (r, g, b) => g > 140 && r > 110 && b < g * 0.8,
    light: (r, g, b) => r > 215 && g > 215 && b > 180,
  };

  function pixels(src, maxW = 960) {
    const c = V.snapshot(src, maxW);
    return { c, w: c.width, h: c.height, d: V.ctx2d(c).getImageData(0, 0, c.width, c.height).data };
  }

  /* Longest horizontal run of columns (within x range a..b) where the colour covers enough of
     the rows between y0..y1. Returns {x0, x1} in 0..1 or null. */
  function findColumn(P, test, a, b, y0 = 0.1, y1 = 0.88, minFrac = 0.12) {
    const { w, h, d } = P;
    const ya = Math.round(y0 * h), yb = Math.round(y1 * h);
    const xa = Math.round(a * w), xb = Math.round(b * w);
    /* Runs of columns with enough card colour; icons and type badges punch holes in a card,
       so runs separated by small gaps are one column. */
    const runs = [];
    let start = -1;
    for (let x = xa; x <= xb; x++) {
      let n = 0;
      if (x < xb) for (let y = ya; y < yb; y += 2) { const i = (y * w + x) * 4; if (test(d[i], d[i + 1], d[i + 2])) n++; }
      const on = x < xb && n / ((yb - ya) / 2) >= minFrac;
      if (on && start < 0) start = x;
      if (!on && start >= 0) { runs.push({ x0: start, x1: x }); start = -1; }
    }
    const merged = [];
    for (const r of runs) {
      const p = merged[merged.length - 1];
      if (p && r.x0 - p.x1 < w * 0.03) p.x1 = r.x1; else merged.push({ ...r });
    }
    const best = merged.sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0];
    return best && (best.x1 - best.x0) / w > 0.03 ? { x0: best.x0 / w, x1: best.x1 / w } : null;
  }

  /* Card rows inside a column: runs of rows where the colour dominates. */
  function findRows(P, test, x0, x1, y0 = 0.08, y1 = 0.92) {
    const { w, h, d } = P;
    const xa = Math.round((x0 + (x1 - x0) * 0.1) * w), xb = Math.round((x1 - (x1 - x0) * 0.1) * w);
    const rows = [];
    let start = -1;
    for (let y = Math.round(y0 * h); y <= Math.round(y1 * h); y++) {
      let n = 0;
      for (let x = xa; x < xb; x += 2) { const i = (y * w + x) * 4; if (test(d[i], d[i + 1], d[i + 2])) n++; }
      const on = n / ((xb - xa) / 2) > 0.25;
      if (on && start < 0) start = y;
      if (!on && start >= 0) { if ((y - start) / h > 0.035) rows.push({ y0: start / h, y1: y / h }); start = -1; }
    }
    /* Merge rows split by an icon or text band running across a card. */
    const merged = [];
    for (const r of rows) {
      const p = merged[merged.length - 1];
      if (p && r.y0 - p.y1 < 0.012 && r.y1 - p.y0 < 0.13) p.y1 = r.y1; else merged.push({ ...r });
    }
    return merged;
  }
  /* Six cards expected; if detection found a different number, rebuild the grid from the
     column's extent and the typical card pitch. */
  function sixRows(rows) {
    if (rows.length > 6) {
      /* Extra rows are header bars and buttons: keep the six evenly spaced, full-height ones. */
      const hs = rows.map(r => r.y1 - r.y0).sort((a, b) => a - b), med = hs[hs.length >> 1];
      const full = rows.filter(r => r.y1 - r.y0 > med * 0.75);
      let best = null, bestVar = Infinity;
      for (let i = 0; i + 6 <= full.length; i++) {
        const win = full.slice(i, i + 6), pitches = win.slice(1).map((r, k) => r.y0 - win[k].y0);
        const mean = pitches.reduce((a, b) => a + b, 0) / 5, v = pitches.reduce((a, b) => a + (b - mean) ** 2, 0);
        if (v < bestVar) { bestVar = v; best = win; }
      }
      if (best) return best;
      rows = full;
    }
    if (rows.length === 6) return rows;
    if (rows.length < 3) return null;
    const hs = rows.map(r => r.y1 - r.y0).sort((a, b) => a - b), ch = hs[hs.length >> 1];
    const starts = rows.map(r => r.y0);
    const pitch = (starts[starts.length - 1] - starts[0]) / Math.max(1, Math.round((starts[starts.length - 1] - starts[0]) / (ch * 1.2)));
    return Array.from({ length: 6 }, (_, i) => ({ y0: starts[0] + pitch * i, y1: starts[0] + pitch * i + ch }));
  }

  /* ---------- type badges on their cards ----------
     Each opponent card shows its types as coloured badges, top right (a single type sits in
     the right-hand spot). Colours measured on real team-select frames (the white symbol left
     out); the six types not seen yet follow the official type colours with the same shift. */
  const TYPE_RGB = {
    Fairy: [229, 140, 229], Fire: [220, 72, 73], Dark: [92, 81, 81], Steel: [135, 174, 190], Ghost: [129, 101, 130],
    Fighting: [239, 170, 105], Poison: [145, 79, 199], Grass: [97, 166, 82], Dragon: [113, 123, 215], Flying: [140, 184, 233],
    Water: [73, 137, 231], Ground: [150, 98, 66],
    Normal: [169, 171, 169], Electric: [240, 195, 45], Ice: [93, 206, 235], Psychic: [231, 96, 139], Bug: [158, 171, 65], Rock: [181, 177, 146],
  };
  function badgeType(frame, box) {
    const p = V.px(box, frame.width, frame.height);
    const d = V.ctx2d(frame).getImageData(Math.round(p.x + p.w * 0.15), Math.round(p.y + p.h * 0.15), Math.max(1, Math.round(p.w * 0.7)), Math.max(1, Math.round(p.h * 0.7))).data;
    let R = 0, G = 0, B = 0, n = 0;
    for (let j = 0; j < d.length; j += 4) { if (Math.min(d[j], d[j + 1], d[j + 2]) > 200) continue; R += d[j]; G += d[j + 1]; B += d[j + 2]; n++; }
    if (!n) return null;
    const c = [R / n, G / n, B / n];
    /* Card showing through (no badge here): card crimson is much darker than the Fire badge. */
    if (COLORS.crimson(c[0], c[1], c[2]) && c[0] < 170) return null;
    let best = null, bestD = 55;
    for (const [t, ref] of Object.entries(TYPE_RGB)) { const dd = Math.hypot(c[0] - ref[0], c[1] - ref[1], c[2] - ref[2]); if (dd < bestD) { bestD = dd; best = t; } }
    return best;
  }
  function cardTypes(frame, col, row) {
    const cw = col.x1 - col.x0, ch = row.y1 - row.y0;
    return [[0.65, 0.80], [0.82, 0.975]].map(([a, b]) => badgeType(frame, { x: col.x0 + cw * a, y: row.y0 + ch * 0.1, w: cw * (b - a), h: ch * 0.43 })).filter(Boolean);
  }

  /* ---------- team select ---------- */
  async function readTeamSelect(frame, ocr, lex) {
    const P = pixels(frame);
    const opp = findColumn(P, COLORS.crimson, 0.5, 1.0);
    const you = findColumn(P, COLORS.purple, 0.0, 0.5, 0.1, 0.85, 0.25);
    const out = { you: [], opp: [], layout: { you, opp } };
    if (opp) {
      const rows = sixRows(findRows(P, COLORS.crimson, opp.x0, opp.x1)) || [];
      out.layout.oppRows = rows;
      out.opp = rows.map(r => ({ crop: iconCrop(frame, opp, r, 0.06, 0.64), types: cardTypes(frame, opp, r) }));
      /* Their trainer name sits in the red bar just above their column. */
      if (rows.length) {
        const cw = opp.x1 - opp.x0, top = rows[0].y0;
        const m = V.textMask(frame, { x: opp.x0 - cw * 0.1, y: Math.max(0, top - 0.075), w: cw * 1.2, h: 0.07 }, { targetHeight: 70, dark: 150, white: 185 });
        const res = await ocr.recognize(m.canvas, { psm: 'line' });
        const name = res.text.replace(/[^A-Za-z0-9 ._-]/g, '').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').trim();
        /* Names can be a single letter ("e"); those need a confident read. Not read from a
           greyscale copy: Japanese and Korean names come out of it as confident junk. */
        if ((name.length >= 2 && res.conf > 50) || (name.length === 1 && res.conf > 70)) out.opponent = name;
      }
    }
    if (you) {
      const rows = sixRows(findRows(P, COLORS.purple, you.x0, you.x1)) || [];
      out.layout.youRows = rows;
      for (const r of rows) {
        const cw = you.x1 - you.x0, chh = r.y1 - r.y0;
        const box = { x: you.x0 + cw * 0.08, y: r.y0 + chh * 0.02, w: cw * 0.72, h: chh * 0.96 };
        const read = async img => {
          const res = await ocr.recognize(img, { psm: 'block' });
          const lines = res.text.split('\n').map(s => s.replace(/[^A-Za-z0-9'.:\- ]/g, ' ').replace(/\s+/g, ' ').trim()).filter(s => s.length >= 3);
          let sp = null, item = null;
          for (const l of lines) {
            const variants = [l, ...l.split(' ').filter(x => x.length > 2)];
            for (const v of variants) {
              const s = lex.matchSpecies(v, { minScore: 0.8 });
              if (s && (!sp || s.score > sp.score)) sp = s;
            }
            const it = lex.matchItem(l.replace(/^\S{1,2}\s/, ''), { minScore: 0.8 });
            if (it && (!item || it.score > item.score) && !(sp && lex.matchSpecies(l, { minScore: 0.9 }))) item = it;
          }
          return { sp, item, text: lines.join(' / ') };
        };
        let a = await read(V.textMask(frame, box, { targetHeight: 110, dark: 150, white: 185 }).canvas);
        /* Soft or tinted lettering (streams, re-encodes) fails the cut-out: read it as greyscale
           too, and keep the better species and item of the two reads. */
        if (!a.sp || a.sp.score < 0.95 || !a.item || a.item.score < 0.95) {
          const b = await read(V.textGray(frame, box, { targetHeight: 110 }));
          a = {
            sp: b.sp && (!a.sp || b.sp.score > a.sp.score) ? b.sp : a.sp,
            item: b.item && (!a.item || b.item.score > a.item.score) ? b.item : a.item,
            text: [a.text, b.text].filter(Boolean).join(' // '),
          };
        }
        /* Still no item: its line alone, larger, past the item's little icon. */
        if (!a.item) {
          const res = await ocr.recognize(V.textGray(frame, { x: you.x0 + cw * 0.17, y: r.y0 + chh * 0.5, w: cw * 0.63, h: chh * 0.46 }, { targetHeight: 64 }), { psm: 'line' });
          const it = lex.matchItem(res.text.replace(/[^A-Za-z0-9'.\- ]/g, ' ').replace(/\s+/g, ' ').trim(), { minScore: 0.75 });
          if (it) a.item = it;
        }
        out.you.push({ species: a.sp, item: a.item ? a.item.name : null, text: a.text, crop: iconCrop(frame, you, r, 0.8, 1.0) });
      }
    }
    return out;
  }

  /* ---------- standing by: your picks ---------- */
  async function readStandby(frame, ocr) {
    const P = pixels(frame);
    const youTest = (r, g, b) => COLORS.purple(r, g, b) || COLORS.lime(r, g, b) || COLORS.light(r, g, b);
    const you = findColumn(P, youTest, 0.0, 0.5, 0.12, 0.85, 0.3);
    const opp = findColumn(P, COLORS.crimson, 0.5, 1.0);
    const out = { picks: [], opp: [], you: [], layout: { you, opp } };
    if (opp) {
      const rows = sixRows(findRows(P, COLORS.crimson, opp.x0, opp.x1)) || [];
      out.opp = rows.map(r => ({ crop: iconCrop(frame, opp, r, 0.08, 0.62) }));
    }
    if (!you) return out;
    const rows = sixRows(findRows(P, youTest, you.x0, you.x1)) || [];
    const { w, h, d } = P;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      /* Picked = the card is lime/white rather than purple. */
      let lime = 0, purple = 0;
      for (let y = Math.round((r.y0 + 0.01) * h); y < Math.round((r.y1 - 0.01) * h); y += 2)
        for (let x = Math.round(you.x0 * w); x < Math.round(you.x1 * w); x += 2) {
          const k = (y * w + x) * 4;
          if (COLORS.lime(d[k], d[k + 1], d[k + 2]) || COLORS.light(d[k], d[k + 1], d[k + 2])) lime++;
          else if (COLORS.purple(d[k], d[k + 1], d[k + 2])) purple++;
        }
      out.you.push({ crop: iconCrop(frame, you, r, 0.2, 0.58) });
      if (lime <= purple) continue;
      /* The pick number: a dark italic digit at the card's left edge. */
      const cw = you.x1 - you.x0;
      const glyph = digitGlyph(frame, { x: you.x0 + cw * 0.01, y: r.y0 + (r.y1 - r.y0) * 0.12, w: cw * 0.17, h: (r.y1 - r.y0) * 0.76 });
      const n = readDigit(glyph);
      out.picks.push({ row: i, n, glyph });
    }
    /* Fill unread numbers in card order if the digits could not be read. */
    const used = new Set(out.picks.map(p => p.n).filter(Boolean));
    let next = 1;
    for (const p of out.picks) if (!p.n) { while (used.has(next)) next++; p.n = next; used.add(next); p.guessed = true; }
    out.picks.sort((a, b) => a.n - b.n);
    return out;
  }

  /* ---------- pick numbers ----------
     The 1-4 on a picked card is a white italic numeral with a thick navy outline. Its dark
     outline, cut to its bounding box and scaled to GW x GH, is compared with templates taken
     from a real recording (DIGITS, built by digitGlyph on known picks). */
  const GW = 12, GH = 18;
  function digitGlyph(frame, box) {
    const c = V.crop(frame, box, 1);
    const w = c.width, h = c.height, d = V.ctx2d(c).getImageData(0, 0, w, h).data;
    const m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      m[i] = (0.299 * r + 0.587 * g + 0.114 * b) < 110 && b >= r ? 1 : 0;
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (n < 20 || (y1 - y0) < h * 0.3) return null;
    const g = new Array(GW * GH).fill(0);
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      let on = 0, tot = 0;
      const ya = y0 + (y1 - y0 + 1) * gy / GH, yb = y0 + (y1 - y0 + 1) * (gy + 1) / GH;
      const xa = x0 + (x1 - x0 + 1) * gx / GW, xb = x0 + (x1 - x0 + 1) * (gx + 1) / GW;
      for (let y = Math.floor(ya); y < Math.ceil(yb); y++) for (let x = Math.floor(xa); x < Math.ceil(xb); x++) { tot++; on += m[y * w + x]; }
      g[gy * GW + gx] = tot && on / tot > 0.35 ? 1 : 0;
    }
    return g;
  }
  /* 12x18 outline masks of the pick numbers, cut from a real iPhone recording (2026-09-26,
     picks known from the battle). Identical across 8 sampled frames. */
  const DIGITS = {
    1: ['000000111111000001100011000111000011001110000111011000000111110000000110111100000110111110001100011100001100001100011000001000011000011000111000011000111000011000110000110000110000110001100000111111100000011111000000'],
    2: ['000000111110000001110111000010000001000110000001000100010001000100111001000111110011000111100011000111000111000100001110001000111100011001111100010001111100110000000100100000001100100000001100111111111100011111111000'],
    3: ['000000111100000011111110000010000011000100000011000100110011000111110011000111100011000110000110000110000110000110000100001111100110011111100110110011000100100000001100110000011100110000111000011111110000001111100000'],
    4: ['000000001111000000011111000000110011000001100011000011000011000010000011000110000110001100100110001001100110011001100110110000000010110000000010110000000110111110001110011110011100000110011000000011111000000001110000'],
  };
  for (const k of Object.keys(DIGITS)) DIGITS[k] = DIGITS[k].map(s => [...s].map(Number));
  function readDigit(glyph) {
    if (!glyph) return null;
    let best = null, bestS = 0;
    for (const [dgt, tpls] of Object.entries(DIGITS)) for (const t of tpls) {
      let inter = 0, uni = 0;
      for (let i = 0; i < t.length; i++) { if (t[i] && glyph[i]) inter++; if (t[i] || glyph[i]) uni++; }
      const s = uni ? inter / uni : 0;
      if (s > bestS) { bestS = s; best = +dgt; }
    }
    return bestS >= 0.5 ? best : null;
  }

  function iconCrop(frame, col, row, a, b) {
    const cw = col.x1 - col.x0, ch = row.y1 - row.y0;
    return V.crop(frame, { x: col.x0 + cw * a, y: row.y0 + ch * 0.04, w: cw * (b - a), h: ch * 0.92 });
  }

  /* ---------- nameplates: who is out, and their HP ----------
     Their plates (top right) show name, an HP bar and HP%; yours (bottom left) show name, a
     bar and exact HP. The digits are italic and OCR confuses 1 with 7, so HP comes from the
     BAR LENGTH (a full bar is a fixed length) and your exact numbers are read and checked
     against it. Geometry measured on an iPhone recording, normalised to the frame. */
  const PLATES = {
    opp: { barY: 0.115, starts: [0.6305, 0.8005], len: 0.0958, names: { x: 0.55, y: 0.03, w: 0.4, h: 0.07 } },
    you: { barY: 0.905, starts: [0.148, 0.318], len: 0.0955, names: { x: 0.07, y: 0.825, w: 0.38, h: 0.075 }, nums: { x: 0.07, y: 0.885, w: 0.38, h: 0.085 } },
  };
  const isBar = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 150 && mx - mn > 90 && b < 110; };
  /* Fill fraction (0..1) of each plate's bar, or null where no bar is showing. */
  function barFills(src, side) {
    const P = PLATES[side];
    const c = V.snapshot(src, 2000), g = V.ctx2d(c), W = c.width, H = c.height;
    /* The bar's row, and a band just above and below: a recording brought to this layout from
       another screen (geometry.js) can land a pixel or two off, and the bar's edge rows are
       blended. The longest reading wins (the plate around the bar is never bar-coloured). */
    const bands = [0, -0.007, 0.007].map(dy => barRow(g, W, Math.round((P.barY + dy) * H), P));
    return P.starts.map((_, i) => bands.reduce((best, b) => b[i] != null && (best == null || b[i] > best) ? b[i] : best, null));
  }
  function barRow(g, W, y, P) {
    const d = g.getImageData(0, y - 2, W, 5).data;
    return P.starts.map(sx => {
      const x0 = Math.round(sx * W), full = Math.round(P.len * W);
      let run = 0, gap = 0;
      for (let x = x0 - 6; x < x0 + full + 6 && x < W; x++) {
        let n = 0;
        for (let k = 0; k < 5; k++) { const i = (k * W + x) * 4; if (isBar(d[i], d[i + 1], d[i + 2])) n++; }
        if (n >= 3) { run += 1 + gap; gap = 0; } else if (run) { if (++gap > 3) break; }
      }
      /* The bar's rounded end reads a pixel or two short of full: 98.5%+ is full. */
      return run > 3 ? (run / full >= 0.985 ? 1 : Math.min(1, run / full)) : null;
    });
  }
  /* Names on the plates, left to right, matched to plate slots by position. */
  async function plateNames(src, side, ocr, lex) {
    const P = PLATES[side];
    const names = [null, null];
    /* The cut-out first; a greyscale copy (soft lettering on streams) if a name is missing. */
    for (const img of [() => V.textMask(src, P.names, { targetHeight: 110, white: 185, dark: 150 }).canvas, () => V.textGray(src, P.names, { targetHeight: 110 })]) {
      if (names[0] && names[1]) break;
      const c = img(), res = await ocr.recognize(c, { psm: 'sparse', lines: true });
      for (const l of res.lines) for (const w of l.text.split(/\s{2,}/)) {
        const sp = lex.matchSpecies(w.replace(/[^A-Za-z' .-]/g, '').trim(), { minScore: 0.8 });
        if (!sp) continue;
        const xc = P.names.x + (l.bbox.x0 / c.width) * P.names.w;
        const slot = Math.abs(xc - P.starts[0]) < Math.abs(xc - P.starts[1]) ? 0 : 1;
        if (!names[slot]) names[slot] = sp.name;
      }
    }
    return names;
  }
  /* Your exact HP "cur/max" per plate, sanity-checked against the bar fill. */
  async function plateNumbers(src, fills, ocr) {
    const P = PLATES.you;
    const out = [null, null];
    /* The cut-out first; a greyscale copy if a plate with a bar still has no exact number. */
    const missing = () => fills.some((f, i) => f != null && (!out[i] || out[i].fromBar));
    for (const img of [() => V.textMask(src, P.nums, { targetHeight: 110, white: 185, dark: 150 }).canvas, () => V.textGray(src, P.nums, { targetHeight: 110 })]) {
      if (!missing()) break;
      const c = img(), res = await ocr.recognize(c, { psm: 'sparse', lines: true, params: { tessedit_char_whitelist: '0123456789/ ' } });
      for (const l of res.lines) {
        for (const mm of l.text.matchAll(/(\d{1,4})\s*\/\s*(\d{2,3})/g)) {
          let cur = mm[1]; const max = +mm[2];
          while (cur.length > 1 && +cur > max) cur = cur.slice(1);   /* italic border read as a digit */
          const xc = P.nums.x + (l.bbox.x0 / c.width) * P.nums.w;
          const slot = Math.abs(xc - (P.starts[0] + 0.02)) < Math.abs(xc - (P.starts[1] + 0.02)) ? 0 : 1;
          const f = fills[slot];
          if (+cur <= max && (f == null || Math.abs(+cur / max - f) < 0.06)) out[slot] = { cur: +cur, max };
          else if (f != null && max >= 50 && !out[slot]) out[slot] = { cur: Math.round(f * max), max, fromBar: true };
        }
      }
    }
    return out;
  }

  /* ---------- target picker ----------
     When you choose a target in doubles, a panel shows their two (crimson, top) and your two
     (purple, bottom); the chosen target turns lime, the move's name sits in a label between
     the rows, and the Pokémon using it is greyed out. Card slots follow nameplate order. */
  const PICK = {
    cards: { opp: [[0.31, 0.22, 0.165, 0.2], [0.51, 0.22, 0.19, 0.2]], you: [[0.30, 0.54, 0.185, 0.22], [0.515, 0.54, 0.185, 0.22]] },
    /* The move label sits above whichever of your Pokémon is moving: left or right. */
    labels: [{ x: 0.335, y: 0.47, w: 0.15, h: 0.045 }, { x: 0.555, y: 0.47, w: 0.15, h: 0.045 }],
  };
  function fraction(P, rect, test) {
    const { w, h, d } = P;
    let n = 0, all = 0;
    for (let y = Math.round(rect[1] * h); y < Math.round((rect[1] + rect[3]) * h); y += 2)
      for (let x = Math.round(rect[0] * w); x < Math.round((rect[0] + rect[2]) * w); x += 2) {
        const i = (y * w + x) * 4; all++; if (test(d[i], d[i + 1], d[i + 2])) n++;
      }
    return all ? n / all : 0;
  }
  /* Cheap, every sample: is the picker open, and which cards are lit? null when closed. */
  function pickerState(src) {
    const c = V.snapshot(src, 480), P = { w: c.width, h: c.height, d: V.ctx2d(c).getImageData(0, 0, c.width, c.height).data };
    /* The panel: crimson band above, purple band below, across the middle of the screen.
       It is translucent, so its colours are dim versions mixed with the arena. */
    const dimCrimson = (r, g, b) => r > 40 && r > g * 1.8 && r > b * 1.15;
    const dimPurple = (r, g, b) => b > 45 && b > r * 1.7 && b > g * 1.7;
    if (fraction(P, [0.26, 0.1, 0.48, 0.08], dimCrimson) < 0.4 || fraction(P, [0.26, 0.8, 0.48, 0.06], dimPurple) < 0.4) return null;
    const limeish = (r, g, b) => COLORS.lime(r, g, b) || (g > 170 && r > 150 && b < 120);
    const targets = [];
    for (const side of ['opp', 'you']) PICK.cards[side].forEach((rc, slot) => { if (fraction(P, rc, limeish) > 0.3) targets.push({ side, slot }); });
    return { targets };
  }
  /* The move being aimed, from its label (white on a dark pill: a plain inverted crop). */
  async function pickerMove(src, ocr, lex) {
    for (const r of PICK.labels) {
      const res = await ocr.recognize(V.prepForOcr(src, r, { targetHeight: 90 }), { psm: 'line' });
      const words = res.text.replace(/[^A-Za-z' -]/g, ' ').replace(/\s+/g, ' ').trim();
      const mv = lex.matchMove(words, { minScore: 0.75 }) || lex.matchMove(words.split(' ').filter(w => w.length > 2).join(' '), { minScore: 0.75 });
      if (mv) return mv.name;
    }
    return null;
  }
  async function readTargetPick(src, ocr, lex) {
    const st = pickerState(src);
    if (!st || !st.targets.length) return null;
    const move = await pickerMove(src, ocr, lex);
    return move ? { move, targets: st.targets } : null;
  }

  /* Is this move selection? The purple "Battle Info" button (top right) only shows while you
     are choosing: below the timer on the move screens, at the very top on the target picker.
     Never during animations, so it marks turn starts reliably. On the Switch (no Back button)
     the move screen's stack sits lower: Battle Info at 0.375-0.41 (official screenshot, mapped
     by geometry.js); on a phone that spot is Move Info, which also shows only while choosing. */
  function isSelecting(src) {
    const c = V.snapshot(src, 400), P = { w: c.width, h: c.height, d: V.ctx2d(c).getImageData(0, 0, c.width, c.height).data };
    const purple = (r, g, b) => b > 150 && b > r * 1.5 && g < r * 1.3 && r > 40;
    return fraction(P, [0.80, 0.27, 0.12, 0.035], purple) > 0.2 || fraction(P, [0.80, 0.005, 0.13, 0.035], purple) > 0.2 || fraction(P, [0.80, 0.375, 0.12, 0.035], purple) > 0.2;
  }

  /* What a whole-frame read says about the screen. lines: [{text, box}] */
  function screenFacts(lines) {
    const all = lines.map(l => l.text).join(' \n ');
    const f = {
      select: KEYWORDS.select.test(all), standby: KEYWORDS.standby.test(all), lobby: KEYWORDS.lobby.test(all),
      format: null, mode: null, opponent: null,
    };
    let m;
    if ((m = all.match(KEYWORDS.format))) f.format = m[1].toLowerCase() === 'double' ? 'doubles' : 'singles';
    if ((m = all.match(KEYWORDS.mode))) f.mode = m[1].toLowerCase();
    if ((m = all.match(/get ready to battle (.+?)!/i))) f.opponent = m[1].trim();
    return f;
  }

  CME.screens = { readTeamSelect, cardTypes, TYPE_RGB, readStandby, screenFacts, barFills, plateNames, plateNumbers, PLATES, readTargetPick, pickerState, pickerMove, isSelecting, KEYWORDS, COLORS, findColumn, findRows, digitGlyph, readDigit, DIGITS };
})(window);
