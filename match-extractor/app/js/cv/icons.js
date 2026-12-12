/* Team preview icon recognition.

   Two sources of truth, in order:
   1. The LEARNED LIBRARY: real in-game crops you confirmed before. The game draws a species'
      icon identically every time, so a library hit is close to certain (thumbnail compare
      with a small shift search).
   2. REFERENCE SPRITES (Showdown HOME renders): only for species never confirmed before.
      Different art, so this compares colour make-up and silhouette rather than pixels. It
      ranks candidates; you confirm the top one in review, and that confirmation is what feeds
      the library. After a few matches the common meta is all library hits. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const V = CME.vision;

  const THUMB = 32;          /* library thumbnail size */
  const FEAT = 48;           /* silhouette grid size for sprite comparison */

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    return [h, mx ? d / mx : 0, mx];
  }

  /* Foreground mask. Sprites have alpha; in-game crops have a card background, estimated from
     the crop's border ring and removed by colour distance. */
  function maskOf(d, w, h, useAlpha) {
    const m = new Uint8Array(w * h);
    if (useAlpha) { for (let i = 0; i < w * h; i++) m[i] = d[i * 4 + 3] > 100 ? 1 : 0; return m; }
    const ring = [];
    for (let x = 0; x < w; x++) ring.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) ring.push(y * w, y * w + w - 1);
    const med = ch => { const a = ring.map(i => d[i * 4 + ch]).sort((p, q) => p - q); return a[a.length >> 1]; };
    const br = med(0), bg = med(1), bb = med(2);
    for (let i = 0; i < w * h; i++) {
      const dr = d[i * 4] - br, dg = d[i * 4 + 1] - bg, db = d[i * 4 + 2] - bb;
      m[i] = (dr * dr + dg * dg + db * db) > 45 * 45 ? 1 : 0;
    }
    return m;
  }

  /* Colour histogram + silhouette grid, computed on the foreground only and after cropping
     to the foreground's bounding box, so scale and position differences between a sprite and
     an in-game icon mostly cancel out. */
  function spriteFeatures(src, useAlpha) {
    const c = V.canvas(96, 96), g = V.ctx2d(c);
    const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    const k = Math.min(96 / W, 96 / H);
    g.drawImage(src, (96 - W * k) / 2, (96 - H * k) / 2, W * k, H * k);
    let d = g.getImageData(0, 0, 96, 96).data;
    const m = maskOf(d, 96, 96, useAlpha);
    let x0 = 96, y0 = 96, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) if (m[y * 96 + x]) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (n < 30) return null;
    const hist = new Float32Array(12 * 2 * 2 + 4);
    for (let i = 0; i < 96 * 96; i++) {
      if (!m[i]) continue;
      const [hh, s, v] = rgbToHsv(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      if (s < 0.22 || v < 0.18) hist[48 + Math.min(3, Math.floor(v * 4))]++;
      else hist[Math.floor(hh / 30) * 4 + (s > 0.6 ? 2 : 0) + (v > 0.65 ? 1 : 0)]++;
    }
    for (let i = 0; i < hist.length; i++) hist[i] /= n;
    /* Silhouette grid on the tight box. */
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, side = Math.max(bw, bh);
    const grid = new Float32Array(FEAT / 8 * FEAT / 8);
    const cells = FEAT / 8;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!m[y * 96 + x]) continue;
      const gx = Math.min(cells - 1, Math.floor(((x - x0) + (side - bw) / 2) / side * cells));
      const gy = Math.min(cells - 1, Math.floor(((y - y0) + (side - bh) / 2) / side * cells));
      grid[gy * cells + gx]++;
    }
    const cellArea = (side / cells) * (side / cells);
    for (let i = 0; i < grid.length; i++) grid[i] = Math.min(1, grid[i] / cellArea);
    return { hist, grid, aspect: bw / bh };
  }
  function featureDistance(a, b) {
    let chi = 0;
    for (let i = 0; i < a.hist.length; i++) { const s = a.hist[i] + b.hist[i]; if (s > 0) chi += (a.hist[i] - b.hist[i]) ** 2 / s; }
    chi /= 2;
    let g = 0;
    for (let i = 0; i < a.grid.length; i++) g += Math.abs(a.grid[i] - b.grid[i]);
    g /= a.grid.length;
    const asp = Math.abs(Math.log(a.aspect / b.aspect));
    return 0.6 * chi + 0.3 * g + 0.1 * Math.min(1, asp);
  }

  /* The Pokémon alone: background removed (alpha for sprites, card colour for crops), cropped
     to its bounding box and fitted into an N x N square on neutral grey. Two pictures of the
     same model then line up regardless of card colour, icon size or where it sat in the crop. */
  const NORM = 40;
  function normThumb(src, useAlpha, mode = 'z') {
    const S = 128;
    const c = V.canvas(S, S), g = V.ctx2d(c);
    const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    const k = Math.min(S / W, S / H);
    g.drawImage(src, (S - W * k) / 2, (S - H * k) / 2, W * k, H * k);
    const img = g.getImageData(0, 0, S, S), d = img.data;
    let m;
    if (useAlpha) { m = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) m[i] = d[i * 4 + 3] > 100 ? 1 : 0; }
    else {
      /* Only the drawn area counts as border (the crop may not be square). */
      const x0 = Math.round((S - W * k) / 2), y0 = Math.round((S - H * k) / 2), x1 = Math.round(x0 + W * k) - 1, y1 = Math.round(y0 + H * k) - 1;
      const ring = [];
      for (let x = x0; x <= x1; x++) ring.push(y0 * S + x, y1 * S + x);
      for (let y = y0; y <= y1; y++) ring.push(y * S + x0, y * S + x1);
      /* Background = the card colour, measured robustly from the border (median, and median
         absolute deviation per channel). A pixel is the Pokémon if ANY channel sits well
         outside the card's own spread. A fixed colour distance lost Incineroar's red arms on
         a crimson card; the card's green channel is ~0 with little spread, and red fur isn't. */
      const stat = ch => {
        const a = ring.map(i => d[i * 4 + ch]).sort((p, q) => p - q), med = a[a.length >> 1];
        const dev = ring.map(i => Math.abs(d[i * 4 + ch] - med)).sort((p, q) => p - q)[ring.length >> 1] * 1.4826;
        return [med, Math.max(dev, 7)];
      };
      const [br, sr] = stat(0), [bgc, sg] = stat(1), [bb, sb] = stat(2);
      m = new Uint8Array(S * S);
      /* Two ways to separate the Pokémon from its card, each better on different icons
         (spread-based keeps red-on-crimson; plain distance ignores faint laser lines). The
         caller asks for one; identify() tries both. */
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * S + x;
        if (mode === 'dist') {
          const dr = d[i * 4] - br, dg = d[i * 4 + 1] - bgc, db = d[i * 4 + 2] - bb;
          m[i] = dr * dr + dg * dg + db * db > 60 * 60 ? 1 : 0;
        } else {
          const z = Math.max(Math.abs(d[i * 4] - br) / sr, Math.abs(d[i * 4 + 1] - bgc) / sg, Math.abs(d[i * 4 + 2] - bb) / sb);
          m[i] = z > 4 ? 1 : 0;
        }
      }
      /* Drop specks: keep pixels with at least 3 foreground neighbours. */
      const m2 = new Uint8Array(S * S);
      for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
        const i = y * S + x; if (!m[i]) continue;
        const n = m[i - 1] + m[i + 1] + m[i - S] + m[i + S] + m[i - S - 1] + m[i - S + 1] + m[i + S - 1] + m[i + S + 1];
        if (n >= 3) m2[i] = 1;
      }
      m = keepMainShape(m2, S);
    }
    let bx0 = S, by0 = S, bx1 = -1, by1 = -1, n = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (m[y * S + x]) { n++; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    if (n < 40) return null;
    for (let i = 0; i < S * S; i++) if (!m[i]) d[i * 4 + 3] = 0; else d[i * 4 + 3] = 255;
    g.putImageData(img, 0, 0);
    const out = V.canvas(NORM, NORM), og = V.ctx2d(out);
    const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1, kk = (NORM - 4) / Math.max(bw, bh);
    og.drawImage(c, bx0, by0, bw, bh, (NORM - bw * kk) / 2, (NORM - bh * kk) / 2, bw * kk, bh * kk);
    const data = og.getImageData(0, 0, NORM, NORM).data;
    /* The silhouette at thumbnail size, so comparisons can ignore background entirely. */
    const mask = new Uint8Array(NORM * NORM);
    let on = 0;
    for (let i = 0; i < NORM * NORM; i++) if (data[i * 4 + 3] > 128) { mask[i] = 1; on++; }
    /* fill: how much of the crop the "Pokémon" covered. Near-full means the background was
       not separated (e.g. a lime-to-white gradient card) and the thumb is unreliable. */
    return { data, mask, aspect: bw / bh, fill: n / Math.max(1, (x1of(W, k, S) * y1of(H, k, S))) };
  }
  const x1of = (W, k, S) => Math.min(S, Math.round(W * k));
  const y1of = (H, k, S) => Math.min(S, Math.round(H * k));
  /* Laser lines and sparkles crossing a card leave thin fragments that would stretch the
     bounding box. Keep the biggest connected shape and anything touching its neighbourhood
     (a separate wing or tail), drop the rest. */
  function keepMainShape(m, S) {
    const lab = new Int32Array(S * S), comps = [];
    const stack = [];
    for (let i = 0; i < S * S; i++) {
      if (!m[i] || lab[i]) continue;
      const id = comps.length + 1;
      let area = 0, x0 = S, y0 = S, x1 = -1, y1 = -1;
      stack.push(i); lab[i] = id;
      while (stack.length) {
        const j = stack.pop(), x = j % S, y = (j / S) | 0;
        area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const k of [j - 1, j + 1, j - S, j + S]) {
          if (k < 0 || k >= S * S || lab[k] || !m[k]) continue;
          if ((k === j - 1 && x === 0) || (k === j + 1 && x === S - 1)) continue;
          lab[k] = id; stack.push(k);
        }
      }
      comps.push({ id, area, x0, y0, x1, y1 });
    }
    if (!comps.length) return m;
    const main = comps.reduce((a, b) => (b.area > a.area ? b : a));
    const pad = 6;
    const keep = new Set(comps.filter(c => c === main || (c.area >= main.area * 0.03 &&
      c.x1 >= main.x0 - pad && c.x0 <= main.x1 + pad && c.y1 >= main.y0 - pad && c.y0 <= main.y1 + pad)).map(c => c.id));
    const out = new Uint8Array(S * S);
    for (let i = 0; i < S * S; i++) if (lab[i] && keep.has(lab[i])) out[i] = 1;
    return out;
  }

  /* 0..1 similarity with a +-2px shift search, on the Pokémon's own pixels only: how well the
     silhouettes overlap (IoU) and how close the colours are where both have the Pokémon.
     (Comparing whole thumbnails let the shared grey background make any two similar-sized
     shapes look alike, which is how a Rillaboom once matched a remembered Baxcalibur.) */
  function normSimilarity(a, b) {
    if (!a || !b) return 0;
    let best = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      let inter = 0, uni = 0, diff = 0;
      for (let y = 2; y < NORM - 2; y++) for (let x = 2; x < NORM - 2; x++) {
        const p = y * NORM + x, q = (y + dy) * NORM + (x + dx);
        const ma = a.mask[p], mb = b.mask[q];
        if (!ma && !mb) continue;
        uni++;
        if (ma && mb) {
          inter++;
          const i = p * 4, j = q * 4;
          diff += Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]);
        }
      }
      if (!uni || !inter) continue;
      const iou = inter / uni, colour = 1 - Math.min(1, diff / (inter * 3 * 255) * 3);
      const s = 0.5 * iou + 0.5 * colour;
      if (s > best) best = s;
    }
    return best;
  }

  /* Library thumbnail: the whole crop, colour, small. */
  function thumb(src, size = THUMB + 4) {
    const c = V.canvas(size, size), g = V.ctx2d(c);
    g.drawImage(src, 0, 0, size, size);
    return g.getImageData(0, 0, size, size).data;
  }
  /* Compare with a +-2px shift search; returns 0..1 similarity. */
  function thumbSimilarity(a, b) {
    const S = THUMB + 4, best = { v: Infinity };
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      let s = 0;
      for (let y = 2; y < S - 2; y++) for (let x = 2; x < S - 2; x++) {
        const i = (y * S + x) * 4, j = ((y + dy) * S + (x + dx)) * 4;
        s += Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]);
      }
      if (s < best.v) best.v = s;
    }
    const mad = best.v / (THUMB * THUMB * 3 * 255);
    return Math.max(0, 1 - mad * 5);
  }

  class IconMatcher {
    constructor(lexicon) {
      this.lex = lexicon;
      this.sprites = null;        /* id -> features */
      this.library = new Map();   /* id -> [{url, thumb}] */
    }
    /* References: Champions' own menu icons (tools/fetch-champions-icons.js), several per
       species where cosmetic variants exist; HOME sprites only for species with none. */
    async loadSprites(onProgress) {
      if (this.sprites) return;
      this.sprites = new Map();
      let manifest = {};
      try { manifest = await (await fetch('/data/icons-champs/manifest.json')).json(); } catch { }
      const list = this.lex.species.filter(s => s.legal && !s.mega && !s.transform);
      let n = 0;
      await Promise.all(list.map(async s => {
        const files = manifest[s.id] ? manifest[s.id].map(f => ({ url: `/data/icons-champs/${f}`, kind: 'champions' })) : [{ url: `/data/sprites/${s.id}.png`, kind: 'home' }];
        const refs = [];
        for (const f of files) {
          try { const im = await V.loadImage(f.url); const t = normThumb(im, true); if (t) refs.push({ ...t, kind: f.kind }); }
          catch { /* missing art: that species can still be learned from the library */ }
        }
        if (refs.length) this.sprites.set(s.id, refs);
        if (onProgress && ++n % 40 === 0) onProgress(n / list.length);
      }));
    }
    async loadLibrary() {
      const lib = await CME.store.icons();
      this.library = new Map();
      await this.loadSprites();
      /* A remembered crop is trusted only if it looks at least nearly as much like its own
         species' Champions icon as like any other species'. That drops crops saved under the
         wrong name (an early bug saved a Rillaboom as "Baxcalibur", which then outvoted the
         real references). */
      const consistent = (id, norm) => {
        const own = this.sprites.get(id);
        if (!own || !own.length) return true;
        const mine = Math.max(...own.map(r => normSimilarity(norm, r)));
        let other = 0;
        for (const [oid, refs] of this.sprites) if (oid !== id) for (const r of refs) { const s = normSimilarity(norm, r); if (s > other) other = s; }
        return mine >= other - 0.03;
      };
      await Promise.all(Object.entries(lib).map(async ([id, urls]) => {
        const entries = [];
        /* A crop whose background could not be separated (fill near full) would match
           anything of similar size; leave it out. */
        for (const url of urls) {
          try {
            const im = await V.loadImage(url);
            const norm = normThumb(im, false);
            if (norm && norm.fill < 0.6 && consistent(id, norm)) entries.push({ url, norm });
            else this.rejected = (this.rejected || 0) + 1;
          } catch { }
        }
        if (entries.length) this.library.set(id, entries);
      }));
    }
    libraryCount() { let n = 0; for (const v of this.library.values()) n += v.length; return { species: this.library.size, icons: n }; }

    /* crop: canvas of one icon. pool: optional Set of ids to restrict to (e.g. your team).
       Returns [{id, score, via}] best first; score is 0..1. */
    /* types: the type badges shown on that card, when read. Only species of exactly those
       types are considered then (few share a type pair), unless none has them (a misread
       badge), in which case the icon alone decides. */
    identify(crop, { pool = null, limit = 8, types = null } = {}) {
      const out = new Map();
      const put = (id, score, via) => { const o = out.get(id); if (!o || o.score < score) out.set(id, { id, score, via }); };
      const cuts = [normThumb(crop, false, 'z'), normThumb(crop, false, 'dist')].filter(Boolean);
      if (!cuts.length) return [];
      const sim = r => Math.max(...cuts.map(c => normSimilarity(c, r)));
      /* Team preview shows Megas in base form, so a pool of mega ids admits their base. */
      let allowed = pool ? new Set([...pool].map(id => this.lex.previewIdOf(id))) : null;
      if (types && types.length) {
        const want = [...types].sort().join('/');
        const ids0 = [...new Set([...(this.sprites ? this.sprites.keys() : []), ...this.library.keys()])];
        const fit = ids0.filter(id => { const sp = this.lex.byId.get(id); return sp && sp.legal !== false && [...(sp.types || [])].sort().join('/') === want && (!allowed || allowed.has(id)); });
        if (fit.length) allowed = new Set(fit);
      }
      /* Champions' own icons and remembered in-game crops are scored the same way, on one
         scale; a remembered crop only helps a species it genuinely resembles more closely. */
      const scored = [];
      const ids = new Set([...(this.sprites ? this.sprites.keys() : []), ...this.library.keys()]);
      for (const id of ids) {
        if (allowed && !allowed.has(id)) continue;
        let s = 0, via = 'sprite';
        for (const r of (this.sprites && this.sprites.get(id)) || []) s = Math.max(s, sim(r));
        for (const e of this.library.get(id) || []) { const ls = sim(e.norm); if (ls > s) { s = ls; via = 'library'; } }
        const usage = (this.lex.byId.get(id) || {}).usage || 0;
        /* Usage is a mild prior: among near-ties, the Pokémon people actually bring. */
        scored.push({ id, s: s + Math.min(0.01, Math.log1p(usage) * 0.003), raw: s, via });
      }
      scored.sort((a, b) => b.s - a.s);
      for (const s of scored.slice(0, limit * 2)) put(s.id, Math.max(0, Math.min(1, s.raw)), s.via);
      return [...out.values()].sort((a, b) => b.score - a.score).slice(0, limit);
    }

    /* Slots -> one id each, no duplicates (species clause), and every species the battle text
       proved was on that team is placed somewhere. revealed: array of species ids. */
    assign(slotCands, revealed = []) {
      const n = slotCands.length;
      const chosen = new Array(n).fill(null);
      const taken = new Set();
      /* Species clause is by Pokédex number, so duplicates are judged on the printed base name;
         the id kept is the actual form (Ninetales-Alola stays Ninetales-Alola). */
      const base = id => this.lex.baseIdOf(id);
      const candOf = (i, id) => slotCands[i].find(x => base(x.id) === base(id));
      /* Revealed species first, each to the slot where it scores best. */
      const rev = [];
      for (const id of revealed) if (!rev.some(r => base(r) === base(id))) rev.push(this.lex.previewIdOf(id));
      const pairs = [];
      for (const id of rev) for (let i = 0; i < n; i++) { const c = candOf(i, id); pairs.push({ i, id: c ? c.id : id, s: c ? c.score : 0 }); }
      pairs.sort((a, b) => b.s - a.s);
      for (const p of pairs) if (!chosen[p.i] && !taken.has(base(p.id))) { chosen[p.i] = { id: p.id, score: Math.max(p.s, 0.75), via: 'battle-text' }; taken.add(base(p.id)); }
      /* A revealed species no slot claimed goes to the least certain remaining slot. */
      for (const id of rev) if (!taken.has(base(id))) {
        let worst = -1, ws = 2;
        for (let i = 0; i < n; i++) if (!chosen[i]) { const s = (slotCands[i][0] || { score: 0 }).score; if (s < ws) { ws = s; worst = i; } }
        if (worst >= 0) { chosen[worst] = { id, score: 0.75, via: 'battle-text' }; taken.add(base(id)); }
      }
      /* The rest: best remaining candidate per slot, most confident slots first. */
      const order = [...Array(n).keys()].filter(i => !chosen[i]).sort((a, b) => ((slotCands[b][0] || {}).score || 0) - ((slotCands[a][0] || {}).score || 0));
      for (const i of order) {
        const c = slotCands[i].find(x => !taken.has(base(x.id)));
        if (c) { chosen[i] = c; taken.add(base(c.id)); }
      }
      return chosen.map((c, i) => {
        const cands = slotCands[i];
        const second = cands.find(x => c && base(x.id) !== base(c.id));
        /* Confidence: absolute score, reduced when the runner-up is close. */
        /* Confidence: a clear margin over the runner-up matters more than the raw score. */
        const conf = !c ? 0 : c.via === 'battle-text' ? c.score
          : Math.max(0, Math.min(1, 0.5 + (c.score - (second ? second.score : 0)) * 6 + (c.score - 0.75) * 1.5));
        return { id: c ? c.id : null, confidence: +conf.toFixed(2), via: c ? c.via : null, candidates: cands.slice(0, 6).map(x => ({ id: x.id, score: +x.score.toFixed(3), via: x.via })) };
      });
    }

    /* Cut a grid region into per-slot crops. region: {x,y,w,h,cols,rows,inset} normalised. */
    static slotCrops(src, region) {
      const cols = region.cols || 1, rows = region.rows || 6, inset = region.inset == null ? 0.06 : region.inset;
      const out = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const cw = region.w / cols, ch = region.h / rows;
        const iconW = region.iconW != null ? cw * region.iconW : cw;   /* icon may occupy only part of a card */
        const x = region.x + c * cw + (region.iconAlign === 'right' ? cw - iconW : 0);
        out.push(V.crop(src, { x: x + iconW * inset, y: region.y + r * ch + ch * inset, w: iconW * (1 - 2 * inset), h: ch * (1 - 2 * inset) }));
      }
      return out;
    }
  }

  IconMatcher.normThumb = normThumb;
  IconMatcher.normSimilarity = normSimilarity;
  CME.IconMatcher = IconMatcher;
})(window);
