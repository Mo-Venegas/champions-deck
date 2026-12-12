/* Pixel-level helpers. Everything here is cheap on purpose: it runs on every sampled frame,
   and its job is to decide when the EXPENSIVE step (OCR) is worth running. */
(function (root) {
  'use strict';
  const CME = root.CME;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }
  const ctx2d = c => c.getContext('2d', { willReadFrequently: true });

  /* Normalised rect {x,y,w,h} in 0..1 -> pixel rect on a source of size W x H. */
  function px(r, W, H) {
    const x = Math.round(CME.clamp(r.x, 0, 1) * W), y = Math.round(CME.clamp(r.y, 0, 1) * H);
    return { x, y, w: Math.max(1, Math.min(W - x, Math.round(r.w * W))), h: Math.max(1, Math.min(H - y, Math.round(r.h * H))) };
  }
  function crop(src, r, scale = 1) {
    const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    const p = px(r, W, H);
    const c = canvas(p.w * scale, p.h * scale);
    const g = ctx2d(c);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, p.x, p.y, p.w, p.h, 0, 0, c.width, c.height);
    return c;
  }

  /* Tiny grayscale fingerprint (w x h floats 0..1) of a region, for change detection and
     screen matching. */
  function fingerprint(src, r = { x: 0, y: 0, w: 1, h: 1 }, w = 32, h = 18) {
    const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    const p = px(r, W, H);
    const c = fingerprint._c || (fingerprint._c = canvas(64, 64));
    c.width = w; c.height = h;
    const g = ctx2d(c);
    g.drawImage(src, p.x, p.y, p.w, p.h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const out = new Float32Array(w * h);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) out[j] = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    return out;
  }
  /* Share of pixels that changed noticeably. Mean difference misses a few new letters in a
     wide text box; counting changed pixels does not. */
  function fpChanged(a, b, thr = 0.1) {
    if (!a || !b || a.length !== b.length) return 1;
    let n = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > thr) n++;
    return n / a.length;
  }
  function fpDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 1;
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  }

  /* Shape similarity of two fingerprints (Pearson correlation, -1..1). Unlike fpDiff it is not
     fooled by two different screens that are both mostly dark. */
  function fpCorr(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let ma = 0, mb = 0;
    for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; }
    ma /= a.length; mb /= b.length;
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
    return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
  }

  /* How much a region looks like it holds text: the share of pixels on a strong horizontal
     edge. Plain panels and 3D battle scenes score low, a line of text scores high. */
  function textScore(src, r) {
    const c = crop(src, r, 1);
    const w = Math.min(c.width, 480), h = Math.max(8, Math.round(c.height * w / c.width));
    const s = canvas(w, h);
    const g = ctx2d(s);
    g.drawImage(c, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let edges = 0;
    for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) {
      const i = (y * w + x) * 4, j = i - 4;
      const a = d[i] + d[i + 1] + d[i + 2], b = d[j] + d[j + 1] + d[j + 2];
      if (Math.abs(a - b) > 180) edges++;
    }
    return edges / (w * h);
  }

  /* OCR preprocessing: scale so text is ~40px tall, grayscale, make the text dark on light
     (Tesseract's best case) and stretch contrast. Polarity is decided from the region's own
     histogram: game text boxes are usually light text on a dark panel. */
  /* stretch:false = grayscale (+invert) only. Use that for whole frames: text is a tiny share
     of a full frame, so percentile clipping would flatten it into its background. */
  function prepForOcr(src, r, { targetHeight = null, scale = 2, invert = 'auto', binarize = false, stretch = true } = {}) {
    const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    const p = r ? px(r, W, H) : { x: 0, y: 0, w: W, h: H };
    const k = targetHeight ? targetHeight / p.h : scale;
    const c = canvas(p.w * k, p.h * k);
    const g = ctx2d(c);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, p.x, p.y, p.w, p.h, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = v; hist[v]++;
    }
    const n = d.length / 4;
    let acc = 0, lo = 0, hi = 255, mean = 0;
    for (let v = 0; v < 256; v++) mean += v * hist[v];
    mean /= n;
    if (stretch) {
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.005) { lo = v; break; } }
      acc = 0;
      for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.005) { hi = v; break; } }
    }
    /* Mostly dark region = light text on dark panel -> invert. */
    const inv = invert === 'auto' ? mean < 128 : !!invert;
    const span = Math.max(1, hi - lo);
    const thr = binarize ? otsu(hist, n) : null;
    for (let i = 0; i < d.length; i += 4) {
      let v = (d[i] - lo) * 255 / span;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      if (thr != null) v = d[i] > thr ? 255 : 0;
      if (inv) v = 255 - v;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function otsu(hist, n) {
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, thr = 127;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
    return thr;
  }

  /* Champions prints battle text as white letters with a dark shadow floating over the moving
     3D arena, with no panel behind it. This keeps only pixels that are (a) near-white and
     unsaturated and (b) within a few pixels of something dark (the shadow), which is what
     letters look like and what white fur, sparkles and stage lights mostly don't.
     Returns {canvas: black text on white, ink: share of text pixels, grid: coarse mask for
     change detection}. */
  function textMask(src, r, { targetHeight = 120, white = 190, maxSat = 60, dark = 95, radius = 3, gridW = 160, gridH = 16 } = {}) {
    const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    const p = r ? px(r, W, H) : { x: 0, y: 0, w: W, h: H };
    const k = targetHeight / p.h;
    const w = Math.max(8, Math.round(p.w * k)), h = Math.max(8, Math.round(p.h * k));
    const c = canvas(w, h);
    const g = ctx2d(c);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, p.x, p.y, p.w, p.h, 0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data, n = w * h;
    const isWhite = new Uint8Array(n), isDark = new Uint8Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B), lum = 0.299 * R + 0.587 * G + 0.114 * B;
      if (lum >= white && mx - mn <= maxSat) isWhite[j] = 1;
      else if (lum <= dark) isDark[j] = 1;
    }
    /* Dilate "dark" by radius (separable box max) to ask "is there shadow nearby?". */
    const tmp = new Uint8Array(n), near = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let dx = -radius; dx <= radius && !v; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && isDark[y * w + xx]) v = 1; }
        tmp[y * w + x] = v;
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dy = -radius; dy <= radius && !v; dy++) { const yy = y + dy; if (yy >= 0 && yy < h && tmp[yy * w + x]) v = 1; }
      near[y * w + x] = v;
    }
    let ink = 0;
    const grid = new Float32Array(gridW * gridH);
    const rowInk = new Uint32Array(h), colInk = new Uint32Array(w);
    for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j++) {
      const on = isWhite[j] && near[j];
      const v = on ? 0 : 255;
      d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = v; d[j * 4 + 3] = 255;
      if (on) { ink++; rowInk[y]++; colInk[x]++; grid[Math.min(gridH - 1, (y * gridH / h) | 0) * gridW + Math.min(gridW - 1, (x * gridW / w) | 0)] += 1; }
    }
    const cell = (w / gridW) * (h / gridH);
    for (let i = 0; i < grid.length; i++) grid[i] = Math.min(1, grid[i] / cell);
    g.putImageData(img, 0, 0);
    const out = { canvas: c, ink: ink / n, grid, bbox: inkBox(rowInk, colInk, w, h) };
    /* Lazily: the shape of the ink, to tell lettering from arena lights before paying for OCR. */
    Object.defineProperty(out, 'shape', { get() { return this._shape || (this._shape = inkShape(d, w, h)); } });
    return out;
  }

  /* White lettering as a greyscale image (dark ink on white) instead of textMask's hard cut.
     Streamed and re-encoded video blurs thin letters and tints them with the colour behind
     them, so they fail textMask's fixed "white and colourless" test while still reading fine
     as a picture. Whiteness = brightness minus colourfulness, stretched between the region's
     usual level (the background) and its brightest pixels; OCR does its own thresholding. */
  function textGray(src, r, { targetHeight = 110, lo = 0.6, hi = 0.995 } = {}) {
    const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    const p = r ? px(r, W, H) : { x: 0, y: 0, w: W, h: H };
    const k = targetHeight / p.h;
    const c = canvas(Math.max(8, Math.round(p.w * k)), Math.max(8, Math.round(p.h * k)));
    const g = ctx2d(c);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, p.x, p.y, p.w, p.h, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data, n = c.width * c.height, v = new Float32Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      v[j] = 0.299 * R + 0.587 * G + 0.114 * B - (Math.max(R, G, B) - Math.min(R, G, B));
    }
    /* Percentiles from a histogram (whiteness runs -255..255): no sort, cheap enough per read. */
    const hist = new Uint32Array(512);
    for (let j = 0; j < n; j++) hist[Math.max(0, Math.min(511, Math.round(v[j]) + 256))]++;
    const at = f => { let k = 0, acc = 0; const want = f * n; while (k < 511 && acc + hist[k] < want) acc += hist[k++]; return k - 256; };
    const a = at(lo), b = at(hi), span = Math.max(1, b - a);
    for (let j = 0; j < n; j++) {
      const o = 255 - Math.round(255 * Math.max(0, Math.min(1, (v[j] - a) / span)));
      d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = o; d[j * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /* The shape of the ink in a text mask (black ink on white, RGBA): its blobs (8-connected),
     and how letter-like they are. Lettering is many blobs of about one height, side by side
     on one or two lines; stage lights, sparkles and the HUD are a few big or scattered blobs.
       blobs    blobs of at least 4 pixels
       glyphs   blobs within 0.5-1.7x the median blob height and no wider than 2.5x their height
       glyphShare  glyphs / blobs
       lineShare   glyphs whose bottom edge sits within 25% of a glyph height of a shared baseline
       biggest  the largest blob's share of all ink
       medH     median blob height in pixels (the mask is scaled to a fixed region height) */
  function inkShape(d, w, h) {
    const lab = new Int32Array(w * h).fill(-1), boxes = [];
    const stack = [];
    for (let s = 0; s < w * h; s++) {
      if (d[s * 4] !== 0 || lab[s] !== -1) continue;
      const id = boxes.length; let x0 = w, y0 = h, x1 = 0, y1 = 0, area = 0;
      lab[s] = id; stack.push(s);
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = (p / w) | 0;
        area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (lab[q] === -1 && d[q * 4] === 0) { lab[q] = id; stack.push(q); }
        }
      }
      boxes.push({ x0, y0, x1, y1, area, bw: x1 - x0 + 1, bh: y1 - y0 + 1 });
    }
    const blobs = boxes.filter(b => b.area >= 4);
    const total = blobs.reduce((a, b) => a + b.area, 0) || 1;
    if (!blobs.length) return { blobs: 0, glyphs: 0, glyphShare: 0, lineShare: 0, line2Share: 0, biggest: 0, medH: 0 };
    const hs = blobs.map(b => b.bh).sort((a, b) => a - b), medH = hs[hs.length >> 1];
    const glyphs = blobs.filter(b => b.bh >= medH * 0.5 && b.bh <= medH * 1.7 && b.bw <= b.bh * 2.5);
    /* The commonest bottom edge, in bins of a quarter glyph height, and its neighbours. */
    const bin = Math.max(1, Math.round(medH * 0.25)), counts = new Map();
    for (const b of glyphs) { const k = Math.round(b.y1 / bin); counts.set(k, (counts.get(k) || 0) + 1); }
    const around = k => (counts.get(k - 1) || 0) + (counts.get(k) || 0) + (counts.get(k + 1) || 0);
    let best = 0, bestK = null;
    for (const [k] of counts) if (around(k) > best) { best = around(k); bestK = k; }
    /* A second line (popups are two: "Name's" over "Thing"), at least two bins away. */
    let second = 0;
    for (const [k] of counts) if (Math.abs(k - bestK) >= 3) second = Math.max(second, around(k));
    return {
      blobs: blobs.length, glyphs: glyphs.length, glyphShare: +(glyphs.length / blobs.length).toFixed(3),
      lineShare: glyphs.length ? +(best / glyphs.length).toFixed(3) : 0,
      line2Share: glyphs.length ? +(Math.min(glyphs.length, best + second) / glyphs.length).toFixed(3) : 0,
      biggest: +(Math.max(...blobs.map(b => b.area)) / total).toFixed(3), medH,
    };
  }

  /* Where the lettering is: rows and columns with more than a speck of ink, padded. OCR time
     grows with image size, and text rarely fills its region. */
  function inkBox(rowInk, colInk, w, h) {
    const rowMin = Math.max(2, Math.round(w * 0.002)), colMin = 1;
    let y0 = 0, y1 = h - 1, x0 = 0, x1 = w - 1;
    while (y0 < h && rowInk[y0] < rowMin) y0++;
    while (y1 > y0 && rowInk[y1] < rowMin) y1--;
    while (x0 < w && colInk[x0] < colMin) x0++;
    while (x1 > x0 && colInk[x1] < colMin) x1--;
    if (y0 >= h || x0 >= w) return null;
    const pad = Math.round(h * 0.08) + 6;
    return { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad), w: Math.min(w, x1 + pad) - Math.max(0, x0 - pad), h: Math.min(h, y1 + pad) - Math.max(0, y0 - pad) };
  }
  /* A canvas cut down to a box (the ink box of a text mask). */
  function cutTo(c, b) {
    if (!b || (b.w >= c.width * 0.9 && b.h >= c.height * 0.9)) return c;
    const o = canvas(b.w, b.h);
    ctx2d(o).drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    return o;
  }

  /* Has the lettering changed? Share of the inked cells whose ink changed, so one sentence
     replacing another of the same length in the same place counts as a change (measured over
     the whole region it would be a sliver and get missed). 0 = same text, ~1 = new text. */
  function inkChanged(a, b, thr = 0.12) {
    if (!a || !b || a.length !== b.length) return 1;
    let inked = 0, changed = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] < 0.02 && b[i] < 0.02) continue;
      inked++;
      if (Math.abs(a[i] - b[i]) > thr) changed++;
    }
    return inked ? changed / inked : 0;
  }

  function toDataUrl(c, type = 'image/jpeg', q = 0.85) { return c.toDataURL(type, q); }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('could not load image ' + String(src).slice(0, 60)));
      im.src = src;
    });
  }
  /* Draw any source (video frame, image) into a canvas of at most maxW width. */
  function snapshot(src, maxW = 1920) {
    const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
    const k = Math.min(1, maxW / W);
    const c = canvas(W * k, H * k);
    ctx2d(c).drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  CME.vision = { canvas, ctx2d, px, crop, fingerprint, fpDiff, fpChanged, inkChanged, fpCorr, textScore, textMask, textGray, inkShape, cutTo, prepForOcr, toDataUrl, loadImage, snapshot };
})(typeof window !== 'undefined' ? window : globalThis);
