/* ===== The Deck's save, read on the same site (1.4.0) =====
   On the Deck's site Meta sits at /meta beside the Deck at /, and a browser gives one address one
   storage. So Meta reads the Deck's save directly: the state in localStorage (teams, box, battles)
   and the game logs in IndexedDB (database championsDeck, store battleLogs, keyed by match id,
   value {log, replay}). Read only: Meta never writes either; its own data stays in championsMeta.
   Opened as a file, or anywhere the Deck has never run, there is nothing to read and the old
   Import button still works. */
const MX_DECK_KEY = 'teamLensBuilder.v3';
const MX_DECK = { state: null, logs: new Map(), at: 0 };

function mxDeckState() {
  try { const raw = localStorage.getItem(MX_DECK_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
/* The Deck's log store, opened without ever creating it: if the database does not exist yet, the
   open is aborted inside its upgrade step, so the Deck still creates it its own way later. */
function mxDeckLogs() {
  return new Promise(ok => {
    let done = false; const fin = v => { if (!done) { done = true; ok(v); } };
    try {
      const rq = indexedDB.open('championsDeck');
      rq.onupgradeneeded = () => { try { rq.transaction.abort(); } catch (e) { } fin(new Map()); };
      rq.onerror = () => fin(new Map());
      rq.onblocked = () => fin(new Map());
      rq.onsuccess = () => {
        const db = rq.result, out = new Map();
        if (!db.objectStoreNames.contains('battleLogs')) { db.close(); return fin(out); }
        try {
          const cur = db.transaction('battleLogs', 'readonly').objectStore('battleLogs').openCursor();
          cur.onsuccess = () => { const c = cur.result; if (!c) { db.close(); return fin(out); } out.set(c.key, c.value); c.continue(); };
          cur.onerror = () => { db.close(); fin(out); };
        } catch (e) { db.close(); fin(out); }
      };
    } catch (e) { fin(new Map()); }
  });
}
async function mxDeckLoad() {
  MX_DECK.state = mxDeckState();
  MX_DECK.logs = MX_DECK.state ? await mxDeckLogs() : new Map();
  MX_DECK.at = Date.now();
}
const mxDeckOn = () => !!(MX_DECK.state && (Array.isArray(MX_DECK.state.teams) || Array.isArray(MX_DECK.state.battles)));

/* The Deck's battles as Meta's game records (the same shape Match Extract exports), with
   knockouts read from each game's replay log. */
function mxDeckGames() {
  const st = MX_DECK.state; if (!st || !Array.isArray(st.battles)) return [];
  const side = s => ({ mons: (s || {}).mons || [], brought: (s || {}).brought || [], leads: (s || {}).leads || [], moves: (s || {}).moves || {}, items: (s || {}).items || {}, abilities: (s || {}).abilities || {} });
  return st.battles.filter(b => b && b.id && b.opp).map(b => {
    const g = { id: b.id, ts: b.ts, format: b.format, result: b.result, opponent: b.opponent, teamName: b.teamName || '', tags: b.tags || [], you: side(b.you), opp: side(b.opp), from: 'deck' };
    const L = MX_DECK.logs.get(b.id);
    const r = L && mxReadReplay(L.replay, g); if (r) { g.ko = r.ko; g.turns = r.turns; }
    return g;
  });
}
/* The Deck's saved teams: [{name, ids, tid}]. */
function mxDeckTeams() { const st = MX_DECK.state; return st && Array.isArray(st.teams) ? st.teams.filter(t => t && Array.isArray(t.ids) && t.ids.length) : []; }
/* Every Pokémon in any of the Deck's boxes. */
function mxDeckOwned() {
  const st = MX_DECK.state, out = new Set(); if (!st) return out;
  const add = list => { if (Array.isArray(list)) for (const x of list) { const id = typeof x === 'string' ? x : x && x.id; if (id) out.add(id); } };
  add(st.box); if (st.boxes && typeof st.boxes === 'object') for (const b of Object.values(st.boxes)) add(Array.isArray(b) ? b : b && (b.ids || b.box));
  return out;
}

/* Another tab with the Deck open changed its save: read it again. */
window.addEventListener('storage', e => {
  if (e.key !== MX_DECK_KEY) return;
  clearTimeout(window._mxDeckT);
  window._mxDeckT = setTimeout(async () => { await mxDeckLoad(); mxMineMerge(); mxMemo.clear(); render(); }, 600);
});
