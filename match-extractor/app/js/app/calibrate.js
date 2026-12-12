/* Screen regions (advanced): check or move the areas the reader watches, on a real frame.
   The defaults fit Champions on phones; this exists for a device where something is missed.
   Team select and Standing By need no regions (they are found by card colour). */
(function (root) {
  'use strict';
  const CME = root.CME, A = CME.app, V = CME.vision;
  const { esc } = CME;

  const REGIONS = {
    message: { label: 'Battle text', color: '#38b8c7', help: 'The band where "The opposing X used Y!" appears. Generous is fine: only white lettering is read.' },
    popupYou: { label: 'Your popups', color: '#3fbf7f', help: 'Where your ability/item banners appear ("Annihilape\'s Defiant").' },
    popupOpp: { label: 'Their popups', color: '#e35d6a', help: 'Where their ability/item banners appear.' },
    moveMenu: { label: 'Your move buttons', color: '#e8b04b', help: 'The four move buttons shown when you pick a move. Gives your full movesets.' },
  };
  const MASK = { message: [190, 140], popupYou: [185, 150], popupOpp: [185, 150], moveMenu: [185, 150] };
  const C = A.cal = { src: null, video: null, sel: 'message', drag: null, draft: {}, ocrText: '' };

  A.views.calibrate = (main, arg) => {
    if (arg && arg.imageUrl) loadImageUrl(arg.imageUrl);
    const prof = C.src ? A.profiles.forSize(C.w, C.h) : null;
    const regs = prof ? { ...prof.regions, ...C.draft } : C.draft;
    const sel = REGIONS[C.sel];
    main.innerHTML = `
      <div class="panel">
        <div class="row">
          <label class="btn">Open a video<input type="file" accept="video/*,.mov,.mp4" hidden data-act="calVideo"></label>
          <label class="btn">Open a screenshot<input type="file" accept="image/*" hidden data-act="calImage"></label>
          ${C.video ? `<input type="range" class="grow" min="0" max="${C.video.duration}" step="0.1" value="${C.t || 0}" data-act="calScrub" data-on="input"><span class="small muted" id="calT">${CME.fmtTime(C.t || 0)}</span>` : '<span class="small muted">Pick a frame with battle text, a popup or your move buttons showing.</span>'}
        </div>
        ${prof ? `<div class="small faint" style="margin-top:6px">Applies to every recording and screenshot: each is first brought to this same layout (borders cut, the HUD matched to its place on a phone).</div>` : ''}
      </div>
      ${C.src ? `<div class="cal" style="margin-top:14px">
        <div>
          <div class="calStage"><canvas id="calCanvas"></canvas></div>
          <h3>What the reader sees in "${esc(sel.label)}"</h3>
          <div class="row"><button class="btn small" data-act="calTest">Read it</button></div>
          <div id="calMask" style="margin-top:6px"></div>
          <div class="ocrOut" id="calOcr">${esc(C.ocrText)}</div>
        </div>
        <div class="calTools panel">
          ${Object.entries(REGIONS).map(([k, d]) => `<button class="btn regionBtn ${C.sel === k ? 'on' : ''}" data-act="calSel" data-k="${k}"><span><span class="swatch" style="background:${d.color}"></span>${d.label}</span><span class="small ${C.draft[k] ? '' : 'faint'}">${C.draft[k] ? 'changed' : prof && prof.calibrated[k] ? 'adjusted' : 'default'}</span></button>`).join('')}
          <div class="small muted">${esc(sel.help)} Drag on the frame to redraw it.</div>
          <button class="btn small" data-act="calReset">Back to default</button>
          <button class="btn primary" data-act="calSave" ${Object.keys(C.draft).length ? '' : 'disabled'}>Save</button>
        </div>
      </div>` : ''}`;
    if (C.src) paint();
  };

  /* Frames are shown as the reader sees them: brought to the reference layout by geometry.js
     (borders cut, HUD matched), so a region drawn here is where the reader looks. */
  const mapped = src => V.snapshot(C.map ? C.map(src) : src, 4000);
  function setSource(src) { C.src = src; C.w = src.width; C.h = src.height; C.draft = {}; C.ocrText = ''; }
  async function loadImageUrl(url) {
    const im = await V.loadImage(url);
    const c = V.snapshot(im, 4000);
    C.map = CME.geometry.mapper(CME.geometry.measure([c], { min: 1 }));
    setSource(mapped(c));
    C.video = null;
    A.rerender();
  }
  A.act.calImage = async el => { const f = el.files[0]; if (f) await loadImageUrl(URL.createObjectURL(f)); };
  A.act.calVideo = async el => {
    const f = el.files[0]; if (!f) return;
    if (C.video) C.video.dispose();
    const v = new CME.VideoSource(f);
    try { await v.ready; } catch (e) { A.toast(e.message, 6000); return; }
    C.video = v;
    A.toast('Measuring the picture…');
    C.map = CME.geometry.mapper(CME.geometry.measure(await CME.geometry.sampleFrames(v, v.duration, 10), { size: [v.width, v.height] }));
    C.t = Math.min(100, v.duration / 3);
    await v.seek(C.t);
    setSource(mapped(v.video));
    A.rerender();
  };
  let scrubT;
  A.act.calScrub = el => {
    C.t = +el.value;
    const lab = A.$('#calT'); if (lab) lab.textContent = CME.fmtTime(C.t);
    clearTimeout(scrubT);
    scrubT = setTimeout(async () => { await C.video.seek(C.t); C.src = mapped(C.video.video); paint(); }, 80);
  };
  A.act.calSel = el => { C.sel = el.getAttribute('data-k'); C.ocrText = ''; A.rerender(); };
  A.act.calReset = () => { C.draft[C.sel] = CME.Profiles.defaults()[C.sel]; A.rerender(); };
  A.act.calTest = async () => {
    const r = cur(); if (!r) return;
    A.$('#calOcr').textContent = 'Reading…';
    await A.ocr.init();
    const [white, dark] = MASK[C.sel];
    const m = V.textMask(C.src, r, { targetHeight: C.sel === 'moveMenu' ? 420 : 120, white, dark });
    const box = A.$('#calMask'); box.innerHTML = ''; m.canvas.style.maxWidth = '100%'; box.appendChild(m.canvas);
    const res = await A.ocr.recognize(m.canvas, { psm: C.sel === 'moveMenu' ? 'sparse' : 'block' });
    const evs = A.extractor.parser.parse(res.text.replace(/\n+/g, ' '));
    C.ocrText = `${res.text || '(nothing read)'}\n\n→ ${evs.map(e => e.type).join(', ')}`;
    A.$('#calOcr').textContent = C.ocrText;
  };
  A.act.calSave = async () => {
    const prof = A.profiles.forSize(C.w, C.h);
    for (const [k, v] of Object.entries(C.draft)) { prof.regions[k] = v; prof.calibrated[k] = new Date().toISOString(); }
    prof.updated = new Date().toISOString();
    await A.profiles.save();
    C.draft = {};
    A.toast('Saved.');
    A.rerender();
  };

  function cur() { return C.sel in C.draft ? C.draft[C.sel] : A.profiles.forSize(C.w, C.h).regions[C.sel]; }

  function paint() {
    const c = A.$('#calCanvas'); if (!c || !C.src) return;
    const W = 1280, H = Math.round(W * C.h / C.w);
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(C.src, 0, 0, W, H);
    const prof = A.profiles.forSize(C.w, C.h);
    for (const [k, d] of Object.entries(REGIONS)) {
      const r = k in C.draft ? C.draft[k] : prof.regions[k];
      if (!r) continue;
      g.strokeStyle = d.color; g.lineWidth = k === C.sel ? 3 : 1.5;
      g.strokeRect(r.x * W, r.y * H, r.w * W, r.h * H);
      g.fillStyle = d.color; g.font = '600 14px Segoe UI'; g.fillText(d.label, r.x * W + 4, r.y * H - 6 < 12 ? r.y * H + 16 : r.y * H - 6);
    }
    if (C.drag) { g.strokeStyle = '#fff'; g.setLineDash([6, 4]); g.strokeRect(C.drag.x * W, C.drag.y * H, C.drag.w * W, C.drag.h * H); g.setLineDash([]); }
    bindDrag(c);
  }

  let dragStart = null;
  function bindDrag(c) {
    if (c._bound) return; c._bound = true;
    c.addEventListener('mousedown', e => { dragStart = pos(c, e); C.drag = { ...dragStart, w: 0, h: 0 }; });
  }
  const pos = (c, e) => { const b = c.getBoundingClientRect(); return { x: CME.clamp((e.clientX - b.left) / b.width, 0, 1), y: CME.clamp((e.clientY - b.top) / b.height, 0, 1) }; };
  window.addEventListener('mousemove', e => {
    const c = A.$('#calCanvas');
    if (!dragStart || !c) return;
    const p = pos(c, e);
    C.drag = { x: Math.min(dragStart.x, p.x), y: Math.min(dragStart.y, p.y), w: Math.abs(p.x - dragStart.x), h: Math.abs(p.y - dragStart.y) };
    paint();
  });
  window.addEventListener('mouseup', () => {
    if (!dragStart) return;
    dragStart = null;
    const d = C.drag; C.drag = null;
    if (!d || d.w < 0.01 || d.h < 0.01) { paint(); return; }
    C.draft[C.sel] = { x: +d.x.toFixed(4), y: +d.y.toFixed(4), w: +d.w.toFixed(4), h: +d.h.toFixed(4) };
    A.rerender();
  });
})(window);
