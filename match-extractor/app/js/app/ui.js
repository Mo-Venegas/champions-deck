/* UI plumbing: one app object, one delegated event handler, small render helpers. Views set
   innerHTML and tag controls with data-act="name"; the handler calls A.act[name](el, event). */
(function (root) {
  'use strict';
  const CME = root.CME;
  const { esc } = CME;

  const A = CME.app = {
    page: 'extract', act: {}, views: {},
    lex: null, ocr: null, icons: null, profiles: null, deck: null, extractor: null, config: null,
    session: { kind: null, files: [], running: false, results: [], log: [] },
    current: null, dirty: false, history: null,
  };

  A.$ = sel => document.querySelector(sel);
  A.toast = (msg, ms = 2600) => {
    const t = A.$('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(A._toastT); A._toastT = setTimeout(() => t.classList.remove('show'), ms);
  };
  A.status = msg => { A.$('#status').textContent = msg || ''; };

  A.go = (page, arg) => {
    if (A.page === 'game' && page !== 'game' && A.dirty && !confirm('This game has unsaved changes. Leave without saving?')) return;
    if (page !== 'game') A.dirty = false;
    A.page = page;
    /* Pages fill the window and scroll inside their panels; Screen regions scrolls as a page. */
    A.$('#main').classList.toggle('scrollPage', page === 'calibrate');
    A.renderNav();
    A.views[page](A.$('#main'), arg);
    window.scrollTo(0, 0);
  };
  A.rerender = () => A.views[A.page](A.$('#main'));

  A.renderNav = () => {
    const pages = { extract: 'New Game' };
    if (A.current) pages.game = 'This Game';
    Object.assign(pages, { games: 'All Games', settings: 'Settings' });
    if (A.page === 'calibrate') pages.calibrate = 'Screen Regions';
    A.$('#nav').innerHTML = Object.entries(pages).map(([k, v]) => `<button data-act="nav" data-page="${k}" class="${A.page === k ? 'on' : ''}">${v}</button>`).join('') +
      /* 0.8.0 (The owner, 2026-12-07: "the separate import and export buttons in the header look weird ... a better Import/Export
         one button pop-up with a switch"): one button, as on the Deck's Team Builder; the window's Export / Import switch
         picks the side, and it opens on the side used last. */
      '<span class="navSep"></span>' +
      '<button data-act="ioOpen" title="Import Champions Deck files, game logs and Showdown replays; export this game or all games">Import / Export</button>';
  };
  A.act.nav = el => A.go(el.dataset.page);

  /* 0.7.0 (website): the header the Deck and Meta have. The suite strip at the left (Home, Deck, Meta,
     Extract, the same icons and order as theirs), the Theme menu (shared/CDTheme.js, one choice for all
     the apps on the site) and the version at the right. The laptop app keeps its own header. */
  A.webHeader = () => {
    if (!root.CME_WEB) return;
    /* 1.3.0 (The owner, 2026-12-11): the switcher opens apps in this tab; Ctrl or middle click for a new one (plain links) */
    const app = (k, href, name, tip) => `<a class="suiteApp ${k}" href="${href}" title="${tip}"><i class="suiteIcon ${k}"></i><span>${name}</span></a>`;
    const brand = document.querySelector('.top .brand');
    if (brand) brand.outerHTML = `<span class="suite"><span class="suiteHere"><a class="suiteLogo" href="/home" aria-label="Home: every Champions app" title="Home: every Champions app"><i class="suiteIcon extract big"></i></a><h1>Champions Match Extract</h1></span>` +
      `<span class="suiteOthers"><a class="suiteApp suiteHome" href="/home" title="Home: every Champions app, with what each is for" aria-label="Home"><i class="suiteIcon home"></i></a>` +
      app('deck', '/', 'Team builder', 'Champions Deck, the team builder', 'champions-deck') + app('meta', '/meta', 'Meta', 'Champions Meta, the meta analyzer', 'champions-meta') +
      `<span class="suiteApp extract here" aria-current="page" title="Match Extract: you are here"><i class="suiteIcon extract"></i><span>Extract</span></span></span></span>`;
    const st = A.$('#status');
    if (st && !A.$('.topEnd')) {
      const end = document.createElement('div'); end.className = 'topEnd';
      st.replaceWith(end); end.appendChild(st);
      const dev = typeof CDEnv !== 'undefined' && CDEnv.dev;
      end.insertAdjacentHTML('afterbegin', (typeof CDTheme !== 'undefined' ? CDTheme.button('btn small', false) : '') + `<span class="ver" id="verLine"></span>`);
      A.webVersion = v => { const el = A.$('#verLine'); if (el) el.innerHTML = `v${esc(String(v || '').replace(/-web$/, ''))}${dev ? '<b>dev</b>' : ''}`; };
    }
  };

  /* An extraction error as one sentence that says what to do. Decoding failures are the common
     one: iPhone recordings are HEVC, which Firefox-family browsers can only play with hardware
     acceleration on. */
  A.firefoxish = /Firefox\//.test(navigator.userAgent);
  A.hevcFix = () => A.firefoxish
    ? 'in Waterfox or Firefox, turn on Settings → General → Performance → "Use hardware acceleration when available" (untick "Use recommended performance settings" to see it) and restart the browser; or read it in Edge'
    : 'read it in Edge or Chrome, or convert it to H.264';
  A.readableError = e => {
    const m = String(e && e.message || e || 'unknown error');
    return /could not decode|cannot decode/i.test(m) ? `this browser can't decode this iPhone (HEVC) video: ${A.hevcFix()}` : m;
  };

  /* ---------- Pokémon display helpers ---------- */
  A.sprite = id => id && !String(id).startsWith('unknown:') ? `/data/sprites/${id}.png` : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"%3E%3Ctext x="5" y="7" font-size="6" text-anchor="middle" fill="%236b7d99"%3E%3F%3C/text%3E%3C/svg%3E';
  A.name = id => !id ? '' : String(id).startsWith('unknown:') ? `? ${id.slice(8)}` : A.lex.speciesName(id);
  A.img = (id, cls = 'sp', title) => `<img class="${cls}" src="${A.sprite(id)}" alt="" title="${esc(title || A.name(id))}" loading="lazy" onerror="this.style.visibility='hidden'">`;
  /* Species name typed/picked in an input -> id. Accepts full form names ("Rotom-Wash"). */
  A.idFromName = text => {
    const t = String(text || '').trim();
    if (!t) return null;
    const exact = A.lex.species.find(s => s.name.toLowerCase() === t.toLowerCase());
    if (exact) return exact.id;
    const f = A.lex.formIdx.best(t, { minScore: 0.8 });
    return f ? f.entry.id : null;
  };
  A.datalists = () => {
    if (document.getElementById('dl-species')) return '';
    const sp = A.lex.species.filter(s => s.legal).map(s => `<option value="${esc(s.name)}">`).join('');
    const mv = A.lex.moves.filter(m => m.legal).map(m => `<option value="${esc(m.name)}">`).join('');
    const it = A.lex.items.filter(i => i.legal).map(i => `<option value="${esc(i.name)}">`).join('');
    const ab = A.lex.abilities.map(a => `<option value="${esc(a.name)}">`).join('');
    const d = document.createElement('div');
    d.hidden = true;
    d.innerHTML = `<datalist id="dl-species">${sp}</datalist><datalist id="dl-moves">${mv}</datalist><datalist id="dl-items">${it}</datalist><datalist id="dl-abilities">${ab}</datalist>`;
    document.body.appendChild(d);
    return '';
  };
  A.seg = (act, value, options, extra = '') => `<div class="seg">${options.map(([v, label, cls]) =>
    `<button data-act="${act}" data-v="${esc(v)}" ${extra} class="${value === v ? 'on ' + (cls || '') : ''}">${label}</button>`).join('')}</div>`;
  A.fmtDate = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

  /* ---------- delegated events ---------- */
  function dispatch(ev, kind) {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const name = el.dataset.act;
    const on = el.dataset.on || (el.matches('input,select,textarea') ? 'change' : 'click');
    if (on !== kind) return;
    const fn = A.act[name];
    if (fn) { if (kind === 'click' && el.tagName !== 'INPUT') ev.preventDefault(); fn(el, ev); }
  }
  for (const kind of ['click', 'change', 'input']) document.addEventListener(kind, ev => dispatch(ev, kind));
})(window);
