/* ===== The three apps as one suite (1.4.0) =====
   The owner, 2026-10-25: a dropdown under the logo is what a competitor does, "think of some other ways".
   So there is no menu to open: the top-left corner is a small strip of the three apps, the one
   you are in named and the others one click away. More useful than the strip are the hand-offs
   that carry what you are looking at across: a tournament team goes to the Deck as a saved team
   with its sets, a Pokémon in the Deck opens here at that Pokémon (meta#mon=id).
   The same strip and hand-off reader are in Champions Deck; keep the two in step. */
const MX_SUITE = {
  deck: { name: 'Team builder', tip: 'Champions Deck, the team builder' },
  meta: { name: 'Meta', tip: 'Champions Meta, the meta analyzer' },
  extract: { name: 'Extract', tip: 'Match Extract: your game recordings into game logs and Battles' },
};
const MX_EXTRACT_URL = CDExtract.WEB;   /* 2.4.0: Match Extract on the website, in a new tab */
/* The Deck lives one folder up from /meta on both sites; opened as a file there is no site. */
const mxOnSite = () => /^https?:$/.test(location.protocol);
function mxDeckURL(hash) { return mxOnSite() ? new URL('./' + (hash ? '#' + hash : ''), location.href).href : ''; }
/* 2.6.0 (The owner, 2026-12-05): Meta opens in its own tab from the Deck, and there is a home page (/home) to go
   back to, by a home button that never widens or by the logo. Each app names its tab (champions-deck,
   champions-meta) and links aim at those names, so going back and forth reuses the two tabs. */
function mxHomeURL() { return mxOnSite() ? new URL('home', location.href).href : ''; }
try { if (mxOnSite()) window.name = 'champions-meta'; } catch (e) { }
function suiteHTML() {
  const deck = mxDeckURL();
  /* 4.0.0 (The owner, 2026-12-11: "just switch in the same tab ... make sure ctrl clicking work correctly to open it in a new tab"):
     plain links, no target and no click handler, so Ctrl, Cmd, Shift and middle click work like on any link */
  const link = (k, href) => href
    ? `<a class="suiteApp ${k}" href="${esc(href)}" data-tip="${esc(MX_SUITE[k].tip)}"><i class="suiteIcon ${k}"></i><span>${MX_SUITE[k].name}</span></a>`
    : `<span class="suiteApp ${k} off" data-tip="${esc(MX_SUITE[k].tip)}: open this app from its site to switch"><i class="suiteIcon ${k}"></i><span>${MX_SUITE[k].name}</span></span>`;
  const home = mxHomeURL();
  const logo = home ? `<a class="suiteLogo" href="${esc(home)}" aria-label="Home: every Champions app" data-tip="Home: every Champions app"><i class="suiteIcon meta big"></i></a>` : '<i class="suiteIcon meta big"></i>';
  return `<span class="suiteHere">${logo}<h1>Champions Meta</h1></span><span class="suiteOthers">${home ? `<a class="suiteApp suiteHome" href="${esc(home)}" data-tip="Home: every Champions app, with what each is for" aria-label="Home"><i class="suiteIcon home"></i></a>` : ''}${link('deck', deck, false, 'champions-deck')}<span class="suiteApp meta here" aria-current="page" data-tip="${esc(MX_SUITE.meta.tip)}: you are here"><i class="suiteIcon meta"></i><span>${MX_SUITE.meta.name}</span></span>${link('extract', MX_EXTRACT_URL, true)}</span>`;
}

/* ---- hand-offs ----
   One key in the shared storage, read once by the app it is addressed to and removed. Ten minutes
   to live, so a hand-off left behind (the Deck never opened) does not surprise anyone later. */
const MX_HANDOFF_KEY = 'champions.handoff';
function mxHandoff(to, kind, payload, label) {
  try { localStorage.setItem(MX_HANDOFF_KEY, JSON.stringify({ v: 1, from: 'meta', to, kind, at: Date.now(), label: label || '', payload })); }
  catch (e) { toast('This browser blocks storage, so the hand-off could not be made'); return false; }
  /* the Deck's own tab: it reads the hand-off as it arrives (or on load if it was closed) */
  let w = null;
  try { w = window.open('', 'champions-deck'); } catch (e) { }
  if (!w) { location.href = mxDeckURL(); return true; }
  try { if (!/^https?:/.test(w.location.href) || w.location.href === 'about:blank') w.location.href = mxDeckURL(); } catch (e) { w.location.href = mxDeckURL(); }
  try { w.focus(); } catch (e) { }
  return true;
}
/* A tournament team as the Deck's team import reads it: the six (Megas as their Mega ids, as the
   Deck stores them) and a build for each from the open team sheet. */
function mxTeamForDeck(t, name) {
  const ids = [], sets = {};
  for (const m of t.mons) {
    const id = m.m || m.s; ids.push(id);
    const mv = (m.mv || []).slice(0, 4); while (mv.length < 4) mv.push('');
    sets[id] = { moves: mv, item: m.i || '', ability: m.a || '', nature: m.n || '', sp: [0, 0, 0, 0, 0, 0] };
  }
  return { name, ids, sets, savedAt: new Date().toISOString() };
}
MX_ACT.toDeck = el => {
  const t = MX.byId[el.dataset.team]; if (!t) return;
  const name = `${t.pn || 'Team'}${t.pl ? ' ' + ordinal(t.pl) : ''} · ${shortEvent(t.E.name)}`.slice(0, 60);
  if (!mxOnSite()) { navigator.clipboard.writeText(mxPaste(t)).then(() => toast('Copied as a paste: open the Deck and use Import'), () => toast('Copy failed')); return; }
  mxHandoff('deck', 'teams', { teams: [mxTeamForDeck(t, name)] }, name);
};

/* ---- arriving with a hash: meta#mon=garchomp, #team=<id>, #page=tournaments ---- */
function mxRoute() {
  if (location.hash.startsWith('#/')) return mxFromHash(location.hash);   /* 2.1.0 addresses */
  const h = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  if (!h.toString()) return false;
  const mon = toId(h.get('mon') || ''), team = h.get('team'), page = h.get('page');
  if (mon && mxSp(mon)) { const s = mxSp(mon); S.page = 'pokemon'; S.pk.view = 'detail'; S.pk.sel = s.mg ? toId(s.bs) : mon; S.pk.form = s.mg ? mon : ''; S.pk.cmpMode = false; }
  else if (team && MX.byId[team]) { S.page = 'tournaments'; S.tr.sub = 'team'; S.tr.team = team; S.tr.ev = MX.byId[team].ev; }
  else if (page && MX_PAGES.some(p => p.id === page)) S.page = page;
  else return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
  return true;
}
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/') && mxRoute()) render(); });   /* #/ addresses come through popstate */
