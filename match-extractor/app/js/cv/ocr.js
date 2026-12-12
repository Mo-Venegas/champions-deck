/* OCR: a small pool of Tesseract workers (WebAssembly, fully local, served by server.js from
   node_modules). The pool size follows the CPU; jobs queue and whoever is free takes one. */
(function (root) {
  'use strict';
  const CME = root.CME;

  const PSM = { block: '6', line: '7', sparse: '11', auto: '3', word: '8' };

  /* Tesseract joins everything on one baseline into a "line", so two move buttons side by side
     come back as "Fake Out Wood Hammer". A gap wider than about one text height between words
     means they are separate things on screen; split there. */
  function splitOnGaps(line) {
    const ws = line.words.filter(w => w.text.trim());
    if (ws.length < 2) return [line];
    /* Median word height, not line height: a stray tall fragment (an icon edge read as a
       "letter") would otherwise inflate the gap needed to split. */
    const hs = ws.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
    const h = Math.max(1, hs[hs.length >> 1]);
    const parts = [[ws[0]]];
    for (let i = 1; i < ws.length; i++) {
      if (ws[i].bbox.x0 - ws[i - 1].bbox.x1 > h * 1.1) parts.push([]);
      parts[parts.length - 1].push(ws[i]);
    }
    if (parts.length === 1) return [line];
    return parts.map(p => ({
      text: p.map(w => w.text).join(' '),
      conf: p.reduce((a, w) => a + w.conf, 0) / p.length,
      bbox: { x0: Math.min(...p.map(w => w.bbox.x0)), y0: Math.min(...p.map(w => w.bbox.y0)), x1: Math.max(...p.map(w => w.bbox.x1)), y1: Math.max(...p.map(w => w.bbox.y1)) },
      words: p,
    }));
  }

  /* A canvas as an uncompressed grayscale PGM file (which Tesseract reads natively), made
     synchronously. Tesseract.js would otherwise PNG-encode every canvas with toBlob(), which
     browsers throttle to about once a second in a hidden or background window: that alone
     made each read take ~1 s instead of ~25 ms. It also skips the PNG compression work. */
  function toPGM(c) {
    const w = c.width, h = c.height;
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`);
    const out = new Uint8Array(head.length + w * h);
    out.set(head);
    for (let i = 0, j = head.length; i < d.length; i += 4, j++) out[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return out;
  }

  class OcrPool {
    constructor(size) {
      const cores = navigator.hardwareConcurrency || 4;
      this.size = size || Math.max(1, Math.min(4, Math.floor(cores / 2)));
      this.workers = [];
      this.queue = [];
      this.ready = null;
      this.busy = 0;
      this.done = 0;
    }
    init(onProgress) {
      if (this.ready) return this.ready;
      const opts = {
        workerPath: '/vendor/tesseract/worker.min.js',
        corePath: '/vendor/core',
        langPath: '/vendor/lang',
        cacheMethod: 'write',
        gzip: true,
      };
      this.ready = (async () => {
        for (let i = 0; i < this.size; i++) {
          if (onProgress) onProgress(`Starting OCR worker ${i + 1}/${this.size}`);
          const w = await Tesseract.createWorker('eng', 1, opts);
          await w.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '300' });
          this.workers.push({ w, psm: null, busy: false });
        }
      })();
      return this.ready;
    }
    get pending() { return this.queue.length + this.busy; }
    /* Resolves once the backlog is at or below n. Event-driven rather than polled, because
       browsers throttle timers in hidden windows to about one tick per second. */
    waitBelow(n) {
      if (this.pending <= n) return Promise.resolve();
      return new Promise(r => (this.waiters = this.waiters || []).push({ n, r }));
    }
    _wake() {
      if (!this.waiters || !this.waiters.length) return;
      this.waiters = this.waiters.filter(w => { if (this.pending <= w.n) { w.r(); return false; } return true; });
    }

    /* image: canvas / ImageData / URL. psm: 'block' | 'line' | 'sparse' | 'auto'.
       Resolves to {text, conf, lines:[{text, conf, bbox:{x0,y0,x1,y1}}]} in image pixels. */
    /* params: extra Tesseract parameters for this job only (e.g. a character whitelist). */
    recognize(image, { psm = 'block', lines = false, priority = 0, params = null } = {}) {
      return new Promise((resolve, reject) => {
        const size = image && image.width ? image.width * image.height : 0;
        if (image && typeof image.getContext === 'function') image = toPGM(image);
        const job = { image, size, psm: PSM[psm] || psm, lines, resolve, reject, priority, params };
        if (priority > 0) this.queue.unshift(job); else this.queue.push(job);
        this._pump();
      });
    }
    async _pump() {
      await this.init();
      for (const slot of this.workers) {
        if (slot.busy || !this.queue.length) continue;
        const job = this.queue.shift();
        slot.busy = true; this.busy++;
        (async () => {
          const t0 = performance.now();
          const tag = `${job.psm}:${job.size > 200000 ? 'big' : job.size > 60000 ? 'mid' : job.size ? 'small' : '?'}`;
          try {
            if (slot.psm !== job.psm) { await slot.w.setParameters({ tessedit_pageseg_mode: job.psm }); slot.psm = job.psm; }
            if (job.params) await slot.w.setParameters(job.params);
            let data;
            try { ({ data } = await slot.w.recognize(job.image, {}, { text: true, blocks: job.lines })); }
            finally { if (job.params) await slot.w.setParameters(Object.fromEntries(Object.keys(job.params).map(k => [k, '']))); }
            const out = { text: (data.text || '').trim(), conf: data.confidence, lines: [] };
            if (job.lines && data.blocks) {
              for (const b of data.blocks) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
                const t = (l.text || '').trim();
                if (t) out.lines.push(...splitOnGaps({ text: t, conf: l.confidence, bbox: l.bbox, words: (l.words || []).map(w => ({ text: w.text, conf: w.confidence, bbox: w.bbox })) }));
              }
            }
            job.resolve(out);
          } catch (e) { job.reject(e); }
          finally {
            /* Where OCR time goes, by page mode and image size (for the run log). */
            const st = this.stats = this.stats || {};
            const s = st[tag] = st[tag] || { n: 0, ms: 0 };
            s.n++; s.ms += performance.now() - t0;
            slot.busy = false; this.busy--; this.done++; this._pump(); this._wake();
          }
        })();
      }
    }
    async terminate() {
      for (const s of this.workers) await s.w.terminate();
      this.workers = []; this.ready = null;
    }
  }

  CME.OcrPool = OcrPool;
})(window);
