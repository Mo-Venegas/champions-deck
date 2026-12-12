/* Any recording, any screen: where Champions' picture is inside a frame, and how to bring it to
   the layout every reader was measured on (2026-10-18, the owner: "take any resolution … whatever the
   worst resolution screen Champions would run on up").

   Every position in screens.js, summary.js and profiles.js was measured on the owner's iPhone
   recordings (2556x1180). Other screens differ in three ways, all handled here once, so the
   readers stay as they are:
   - Black borders: a re-encoded copy, a capture card or a phone recording saved as 16:9 has
     bars around the picture (the owner's 1080p copy is the iPhone picture with bars above and below).
     They are found by staying black in every sampled frame, and cut off.
   - Shape and edge margins: the HUD scales with the screen's height and sits at its edges, but
     an iPhone keeps it about 0.15 of the height in from each side (the notch), a Switch does
     not, and other phones vary. Compared on an official Switch screenshot (1920x1080): the HP
     bars are the same length relative to the height (0.207), and each sits as far from the
     screen's edge as on the iPhone once its margin is taken off.
   - Size: the picture is scaled so its height matches; the readers' OCR already scales each
     crop to a fixed text height, so 720p (Switch handheld, cheaper phones) reads like 1180.

   How: the two HP bars are the landmarks (yours bottom left, theirs top right; the same on
   every device and always on screen in battle). Sampled frames vote on where they are; the
   frame is then mapped so they land where they are on the iPhone: the parts outside the bars
   move with them, and the stretch between them (6% on a Switch) is spread evenly. A frame
   already shaped like the reference is passed through untouched. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const V = CME.vision;

  /* The reference frame's landmarks: the left end of your first HP bar and of their last one
     (on the bar's middle row), in units of the screen's height from the nearest edges: x from
     the left for yours, from the right for theirs; y from the bottom for yours, from the top for
     theirs. Measured with findBars on the owner's recordings (barFills in screens.js agrees). */
  const REF = { w: 2556, h: 1180 };
  REF.aspect = REF.w / REF.h;
  const REF_U = { you: { x: 0.317, y: 0.083 }, opp: { x: 0.433, y: 0.119 } };
  /* The same as fractions of the reference frame. */
  REF.you = { x: REF_U.you.x / REF.aspect, y: 1 - REF_U.you.y };
  REF.opp = { x: 1 - REF_U.opp.x / REF.aspect, y: REF_U.opp.y };
  /* Measured on an official Switch screenshot (1920x1080) with findBars below; used for a 16:9
     or narrower picture when no landmark could be found. */
  const SWITCH_U = { you: { x: 0.165, y: 0.064 }, opp: { x: 0.281, y: 0.119 } };
  const BAR_LEN = 0.207;   /* a full HP bar, in units of the height */

  const isBar = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 150 && mx - mn > 90 && b < 110; };
  const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const dims = src => [src.videoWidth || src.naturalWidth || src.width, src.videoHeight || src.naturalHeight || src.height];

  /* ---------- black borders ---------- */
  /* Per-row and per-column share of "live" pixels on small copies: pixels that are bright and
     differ from their own usual (median) value in several sampled frames. Black bars are never
     live, and neither is a logo the recording or streaming app lays over a bar (PRISM Live,
     OBS...), even one that comes and goes. A lone screenshot cannot show change, so there
     brightness alone counts. */
  const DARK = 24;
  function borderStats(frames) {
    const W = 480, L = [];
    let w = 0, h = 0;
    for (const f of frames) {
      const c = V.snapshot(f, W);
      w = c.width; h = c.height;
      const d = V.ctx2d(c).getImageData(0, 0, w, h).data, l = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) l[i] = lum(d, i * 4);
      L.push(l);
    }
    const rows = new Float32Array(h), cols = new Float32Array(w), n = L.length, need = Math.max(2, Math.ceil(n * 0.2)), v = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let k = 0; k < n; k++) v[k] = L[k][i];
      const sorted = v.slice().sort(), med = sorted[n >> 1];
      let live;
      if (n < 3) live = sorted[n - 1] >= DARK;
      else { let moved = 0; for (let k = 0; k < n; k++) if (Math.abs(v[k] - med) >= DARK) moved++; live = sorted[n - 1] >= DARK && moved >= need; }
      if (live) { rows[y] += 1 / w; cols[x] += 1 / h; }
    }
    return { rows, cols, w, h };
  }
  /* The picture's rectangle (0..1 of the frame): rows and columns at the edges with (almost) no
     live pixels are border. A border must be at least 1% to count, and what is left must still
     be a plausible screen. */
  function contentRect(frames) {
    const full = { x: 0, y: 0, w: 1, h: 1 };
    if (!frames.length) return full;
    const { rows, cols, w, h } = borderStats(frames);
    const edge = (arr, from, step) => { let i = from; while (i >= 0 && i < arr.length && arr[i] < 0.02) i += step; return i; };
    let y0 = edge(rows, 0, 1), y1 = edge(rows, h - 1, -1) + 1, x0 = edge(cols, 0, 1), x1 = edge(cols, w - 1, -1) + 1;
    if (y0 < h * 0.01) y0 = 0; if (h - y1 < h * 0.01) y1 = h;
    if (x0 < w * 0.01) x0 = 0; if (w - x1 < w * 0.01) x1 = w;
    if (y1 - y0 < h * 0.4 || x1 - x0 < w * 0.4) return full;
    /* One pixel in, so a soft edge of the border is not taken for picture. */
    if (y0) y0++; if (y1 < h) y1--; if (x0) x0++; if (x1 < w) x1--;
    const r = { x: x0 / w, y: y0 / h, w: (x1 - x0) / w, h: (y1 - y0) / h };
    const [FW, FH] = dims(frames[0]);
    const aspect = (r.w * FW) / (r.h * FH);
    return aspect > 1.2 && aspect < 2.6 ? r : full;
  }

  /* ---------- HP bars ---------- */
  /* Bars in a band of a canvas: runs of bar colour whose left end moves steadily from row to
     row (the plates are slanted; scenery jumps about), as {x0, len, y} in pixels, x0 being the
     left end on the bar's middle row. */
  function findBars(d, w, h, xa, xb, ya, yb, u) {
    const minLen = 0.04 * u, maxLen = (BAR_LEN + 0.02) * u, minRows = Math.max(3, Math.round(0.008 * u));
    const open = [];   /* runs being followed down the rows */
    const out = [];
    const close = o => { if (o.rows >= minRows && o.rows <= 0.045 * u) out.push({ x0: o.starts[o.starts.length >> 1], len: o.len, y: (o.ya + o.yb + 1) / 2 }); };
    for (let y = ya; y < yb; y++) {
      const runs = [];
      let s = -1, gap = 0;
      for (let x = xa; x <= xb; x++) {
        const i = (y * w + x) * 4;
        const on = x < xb && isBar(d[i], d[i + 1], d[i + 2]);
        if (on) { if (s < 0) s = x; gap = 0; }
        else if (s >= 0 && (++gap > 2 || x === xb)) { const e = x - gap + 1; if (e - s >= minLen && e - s <= maxLen) runs.push([s, e]); s = -1; gap = 0; }
      }
      for (const o of open) o.seen = false;
      for (const [a, b] of runs) {
        const o = open.find(o => !o.seen && Math.abs(o.last - a) <= 3);
        if (o) { o.seen = true; o.rows++; o.last = a; o.starts.push(a); o.len = Math.max(o.len, b - a); o.yb = y; }
        else open.push({ last: a, starts: [a], len: b - a, ya: y, yb: y, rows: 1, seen: true });
      }
      for (let i = open.length - 1; i >= 0; i--) if (!open[i].seen) { close(open[i]); open.splice(i, 1); }
    }
    for (const o of open) close(o);
    return out;
  }
  /* Bar candidates in one picture, in units of its height from the nearest edges (see REF_U):
     {opp: [{x, y, len}], you: [...]}. Which one is the landmark is settled across frames. */
  function landmarks(src, rect) {
    const [FW, FH] = dims(src);
    const p = V.px(rect, FW, FH);
    const H = Math.min(540, p.h), k = H / p.h, W = Math.round(p.w * k);
    const c = V.canvas(W, H);
    V.ctx2d(c).drawImage(src, p.x, p.y, p.w, p.h, 0, 0, W, H);
    const d = V.ctx2d(c).getImageData(0, 0, W, H).data;
    /* Height unit: on a picture narrower than 16:9 the HUD scales with the width instead. */
    const u = Math.min(H, W * 9 / 16);
    return {
      opp: findBars(d, W, H, Math.round(W * 0.45), W, Math.round(0.02 * u), Math.round(0.24 * u), u).map(b => ({ x: (W - b.x0) / u, y: b.y / u, len: b.len / u })),
      you: findBars(d, W, H, 0, Math.round(W * 0.55), Math.round(H - 0.22 * u), H, u).map(b => ({ x: b.x0 / u, y: (H - b.y) / u, len: b.len / u })),
    };
  }
  /* The landmark for one side: candidates from all frames grouped by position; a group counts
     if it turns up in at least `min` frames and was a full bar at least once (every battle
     starts at full HP; lights and scenery are rarely that exact length). In doubles a side has
     two plates PLATE_GAP apart (the HUD scales with the height, so the gap does too), and the
     sampled frames may show only the inner one (the outer Pokémon fainted): a group where only
     an inner plate can be counts as the outer plate PLATE_GAP nearer the edge. Of what is
     left, the one nearest the screen's edge, i.e. your first plate or their last.
     2026-10-19: an iPhone doubles recording whose frames showed only the owner's right-hand plate was
     taken for a different screen and remapped, and read badly. */
  const PLATE_GAP = 0.368;
  /* Where the outer plate's end can be, in height units: from the Switch (whole width) to
     the iPhone (notch margin), with room either side. */
  const OUTER = { you: [0.12, 0.36], opp: [0.24, 0.48] };
  function settle(perFrame, min, side) {
    const groups = [];
    perFrame.forEach((cands, f) => {
      for (const c of cands) {
        let g = groups.find(g => Math.abs(g.x - c.x) < 0.012 && Math.abs(g.y - c.y) < 0.012);
        if (!g) groups.push(g = { x: c.x, y: c.y, frames: new Set(), xs: [], ys: [], len: 0 });
        g.frames.add(f); g.xs.push(c.x); g.ys.push(c.y); g.len = Math.max(g.len, c.len);
      }
    });
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const [lo, hi] = OUTER[side] || [0, 9], within = x => x >= lo && x <= hi;
    const ok = groups.filter(g => g.frames.size >= min && Math.abs(g.len - BAR_LEN) < 0.025)
      .map(g => { const x = mean(g.xs); return { x: within(x) ? x : within(x - PLATE_GAP) ? x - PLATE_GAP : null, y: mean(g.ys), frames: g.frames.size }; })
      .filter(g => g.x != null).sort((a, b) => a.x - b.x);
    return ok.length ? ok[0] : null;
  }

  /* ---------- the mapping ---------- */
  /* From sampled frames (or one screenshot): the picture rectangle and the landmarks, and the
     mapping that results. `min` = how many frames must agree on a landmark. */
  function measure(frames, { min = 3, size = null } = {}) {
    /* size: the real frame's [w, h] when the frames given are smaller copies. */
    const [FW, FH] = size || dims(frames[0]);
    const rect = contentRect(frames);
    const cw = rect.w * FW, ch = rect.h * FH;
    const aspect = cw / ch;
    const marks = frames.map(f => landmarks(f, rect));
    const found = { you: settle(marks.map(m => m.you), min, 'you'), opp: settle(marks.map(m => m.opp), min, 'opp') };
    /* Missing landmarks: a picture shaped like the reference is taken to be laid out like it
       (the owner's iPhone); anything else like the Switch, which uses the whole screen. */
    const fallback = Math.abs(aspect - REF.aspect) < 0.08 ? REF_U : SWITCH_U;
    const L = { you: found.you ? { x: found.you.x, y: found.you.y } : { ...fallback.you }, opp: found.opp ? { x: found.opp.x, y: found.opp.y } : { ...fallback.opp } };
    const g = { frame: { w: FW, h: FH }, rect, aspect: +aspect.toFixed(3), landmarks: L, found: { you: found.you ? found.you.frames : 0, opp: found.opp ? found.opp.frames : 0 }, samples: frames.length };
    g.identity = isIdentity(g);
    return g;
  }
  function isIdentity(g) {
    const r = g.rect, L = g.landmarks, near = (a, b) => Math.abs(a - b) < 0.012;
    return r.x === 0 && r.y === 0 && r.w === 1 && r.h === 1 && Math.abs(g.aspect - REF.aspect) < 0.02 &&
      near(L.you.x, REF_U.you.x) && near(L.opp.x, REF_U.opp.x) && near(L.you.y, REF_U.you.y) && near(L.opp.y, REF_U.opp.y);
  }
  /* Source picture -> reference frame, per axis: three pieces (outside your bar, between the
     bars, outside theirs). Returned as [[srcFrom, srcTo, dstFrom, dstTo], ...] in pixels. */
  function pieces(g, outH) {
    const [FW, FH] = [g.frame.w, g.frame.h];
    const p = V.px(g.rect, FW, FH);
    const u = Math.min(p.h, p.w * 9 / 16);
    const k = outH / u;   /* source px -> output px */
    const outW = Math.round(outH * REF.aspect), L = g.landmarks;
    /* Landmarks in source pixels and in output pixels. */
    const sx0 = p.x + L.you.x * u, sx1 = p.x + p.w - L.opp.x * u;
    const dx0 = REF.you.x * outW, dx1 = REF.opp.x * outW;
    const sy0 = p.y + L.opp.y * u, sy1 = p.y + p.h - L.you.y * u;
    const dy0 = REF.opp.y * outH, dy1 = REF.you.y * outH;
    const axis = (s0, s1, d0, d1, from, to) => [
      [from, s0, d0 - (s0 - from) * k, d0],
      [s0, s1, d0, d1],
      [s1, to, d1, d1 + (to - s1) * k],
    ];
    return { outW, outH, xs: axis(sx0, sx1, dx0, dx1, p.x, p.x + p.w), ys: axis(sy0, sy1, dy0, dy1, p.y, p.y + p.h) };
  }
  /* A mapper for one recording: map(src) -> canvas in the reference layout (the same canvas
     each call, like a video source's). Output height: the picture's own, at least 720 and at
     most the reference's 1180. Not larger: drawn at 1080, a 720p picture lost battle-text popups
     (2 of 25 lines on one game, 5 of 71 on another). The readers that do gain from a larger
     picture (team-select items, move buttons) get one of their own in pipeline.js. */
  function mapper(g, { minH = 720 } = {}) {
    if (g.identity && g.frame.h >= minH) return Object.assign(src => src, { w: g.frame.w, h: g.frame.h });
    const p = V.px(g.rect, g.frame.w, g.frame.h);
    const u = Math.min(p.h, p.w * 9 / 16);
    const outH = Math.round(Math.min(REF.h, Math.max(minH, u)));
    const P = pieces(g, outH);
    /* Pieces on whole output pixels, each reaching one pixel into the next: drawn at fractional
       edges they leave a faint seam, and one through a nameplate stops its name being read. */
    const snap = list => list.map(([s0, s1, d0, d1]) => {
      const k = (s1 - s0) / Math.max(1e-6, d1 - d0), D0 = Math.floor(d0), D1 = Math.ceil(d1) + 1;
      return [s0 + (D0 - d0) * k, s0 + (D1 - d0) * k, D0, D1];
    }).filter(([s0, s1]) => s1 - s0 >= 0.5);
    const xs = snap(P.xs), ys = snap(P.ys);
    const out = V.canvas(P.outW, P.outH), ctx = V.ctx2d(out);
    ctx.imageSmoothingQuality = 'high';
    const map = src => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, P.outW, P.outH);
      for (const [sx0, sx1, dx0, dx1] of xs) for (const [sy0, sy1, dy0, dy1] of ys) ctx.drawImage(src, sx0, sy0, sx1 - sx0, sy1 - sy0, dx0, dy0, dx1 - dx0, dy1 - dy0);
      return out;
    };
    return Object.assign(map, { w: P.outW, h: P.outH });
  }
  /* Frames spread over a recording, for measure(): copies, since sources reuse one canvas. */
  async function sampleFrames(src, duration, n = 16, signal) {
    const out = [];
    for (let i = 0; i < n; i++) {
      if (signal && signal.aborted) break;
      const t = duration * (0.03 + 0.94 * i / Math.max(1, n - 1));
      try { out.push(V.snapshot(await src.seek(t), 1280)); } catch { }
    }
    return out;
  }
  /* For the record kept with each game. */
  function describe(g) {
    if (g.identity) return 'as recorded';
    const p = V.px(g.rect, g.frame.w, g.frame.h), parts = [];
    if (p.w !== g.frame.w || p.h !== g.frame.h) parts.push(`picture ${p.w}x${p.h} inside ${g.frame.w}x${g.frame.h}`);
    parts.push(g.found.you && g.found.opp ? 'HUD found' : g.found.you || g.found.opp ? 'HUD partly found' : 'HUD assumed');
    return parts.join(', ');
  }

  CME.geometry = { REF, REF_U, SWITCH_U, contentRect, landmarks, findBars, settle, measure, mapper, pieces, describe, sampleFrames };
})(typeof window !== 'undefined' ? window : globalThis);
