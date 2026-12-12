/* ===== Google Drive (1.4.0) =====
   Champions Deck's CDDrive, copied byte for byte from 5.9.0 (keep it identical in every app; change all copies
   together). Meta keeps its own numbered saves in Champions_Deck/meta/ (dev: Champions_Deck/dev/meta/): your notes,
   pins and settings and any games imported here. The meta data itself is public and refetched, so it is never saved. */
const CD_DRIVE_APP={folder:'meta',kind:'cm-meta-save',keys:'cdDrive.meta'};
/*@@shared:CDDrive@@*/

/*@@shared:CDMerge@@*/

/* What Meta keeps in Drive: its settings, pins and notes, and games imported here (games the Deck
   already has come from the Deck's own save).
   3.7.0 (The owner, 2026-12-08: "I'd rather just merge to the most up to date or accurate thing both between apps and for google
   drive"): Sync merges the newest save with this browser item by item (shared/CDMerge.js): each note, the pins, the team
   planner, the fetch settings and each imported game; the newest change of each wins, nothing is removed for being
   missing, a deletion travels only when newer than any change elsewhere. Where you are in the app (page, filters, tabs)
   stays this browser's own. Restore puts a save back exactly. After one tap it syncs by itself while the tab is open. */
let MX_DRIVE = { busy: false, rows: [], msg: '' };
function mxDriveObj() { return { kind: 'champions-meta-save', version: 1, app: 'Champions Meta ' + APP_VERSION, createdAt: new Date().toISOString(), state: S, mine: MX_MINE_IMP }; }
const MX_SYNCED = ['plan', 'sync'], MX_MT_ONLY = k => !k.startsWith('mine:');
function mxRecs(st, mine) {
  const R = {};
  for (const [id, v] of Object.entries((st && st.notes) || {})) if (v) R['note:' + id] = v;
  if (st && Array.isArray(st.pins)) R.pins = st.pins;
  for (const k of MX_SYNCED) if (st && st[k] && typeof st[k] === 'object') R['set:' + k] = st[k];
  for (const g of mine || []) if (g && g.id) R['mine:' + g.id] = g;
  return R;
}
const mxWhen = (k, v) => { const t = v && (Date.parse(v.at || '') || v.ts); return typeof t === 'number' && t > 0 ? t : 0; };
function mxStamp(withMine) { try { if (!S._mt || typeof S._mt !== 'object') S._mt = {}; return CDMerge.stamp(mxRecs(S, withMine ? MX_MINE_IMP : null), S._mt, Date.now(), mxWhen, withMine ? null : MX_MT_ONLY); } catch (e) { mxWarn('stamp', e); return 0; } }
function mxSyncState(v) { const K = 'cdDrive.meta.sync'; try { if (v) localStorage.setItem(K, JSON.stringify(v)); return JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { return v || {}; } }
async function mxTakeRecs(R) {
  S.notes = {}; for (const k in R) if (k.startsWith('note:')) S.notes[k.slice(5)] = R[k];
  if (R.pins) S.pins = R.pins;
  for (const k of MX_SYNCED) if (R['set:' + k]) S[k] = { ...S[k], ...R['set:' + k] };
  MX_MINE_IMP = Object.keys(R).filter(k => k.startsWith('mine:')).map(k => R[k]).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  await mxIdbPut('mine', MX_MINE_IMP); mxMineMerge(); mxMemo.clear();
}
async function mxDriveSync(quiet) {
  mxStamp(true);
  const st = mxSyncState(), L = await CDDrive.list(), top = L[0] || null;
  let took = 0, dropped = 0, need = !top;
  if (top && top.n !== st.n) {
    const o = await CDDrive.read(top.id);
    if (!o || o.kind !== 'champions-meta-save') throw new Error('The newest save is not a Champions Meta save');
    const RR = mxRecs(o.state, o.mine), rm = (o.state && o.state._mt) || null;
    const m = CDMerge.merge(mxRecs(S, MX_MINE_IMP), S._mt, RR, rm || {});
    took = m.took.length; dropped = m.dropped.length;
    if (took || dropped) { await mxTakeRecs(m.recs); CDMerge.keep(m.dropped, 'meta', 'elsewhere'); }
    S._mt = m.mt; need = !CDMerge.sameAs(m, RR, rm);
  } else if (top) need = CDMerge.sig(mxRecs(S, MX_MINE_IMP)) !== st.mine;
  let out = top;
  if (need) out = await CDDrive.save(mxDriveObj(), { app: 'Meta ' + APP_VERSION, matches: MX_MINE_IMP.length, note: Object.keys(S.notes).length + ' notes' });
  else if (top) CDDrive.loaded(top.n);
  st.n = out ? out.n : st.n; st.mine = CDMerge.sig(mxRecs(S, MX_MINE_IMP)); st.at = new Date().toISOString(); mxSyncState(st);
  mxSave(); if (took || dropped) render();
  const said = [took ? `${took} change${took === 1 ? '' : 's'} from Drive` : '', dropped ? `${dropped} deleted elsewhere` : ''].filter(Boolean).join(', ');
  if (!quiet || said) toast(said ? `Synced: ${said}` : need && out ? `Synced with Google Drive as #${out.n}` : 'Already in sync with Google Drive');
  if (!quiet) MX_DRIVE.rows = [];
}
async function mxDriveRun(fn) {
  if (MX_DRIVE.busy) return; MX_DRIVE.busy = true; MX_DRIVE.msg = ''; renderModal();
  try { await CDDrive.signIn(); await fn(); }
  catch (e) { MX_DRIVE.msg = e.message || String(e); toast(MX_DRIVE.msg, 4000); }
  MX_DRIVE.busy = false; renderModal();
}
let mxAutoT = null;
function mxDriveAuto() { clearTimeout(mxAutoT); try { if (!CDDrive.on() || !CDDrive.signedIn()) return; } catch (e) { return; } mxAutoT = setTimeout(mxDriveQuiet, 45000); }
async function mxDriveQuiet() {
  if (MX_DRIVE.busy || !CDDrive.on() || !CDDrive.signedIn()) return;
  MX_DRIVE.busy = true; try { await mxDriveSync(true); } catch (e) { mxWarn('drive auto sync', e); } MX_DRIVE.busy = false;
}
try { setInterval(mxDriveQuiet, 600000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') mxDriveQuiet(); }); } catch (e) { }
/* 3.8.0: Recently deleted, the same in every app (shared/CDMerge.js keeps what a deletion removed, here or arriving from
   another device; Put back makes it a new change that the next sync carries everywhere). The owner, 2026-12-11: "figure and
   build a way to delete stuff if the Google Drive connection is meant to protect from things being deleted". */
const MX_KEPT_WHY = { here: 'deleted here', elsewhere: 'deleted on another device' };
try { CDMerge.setApp('meta'); setTimeout(() => mxStamp(false), 1500); } catch (e) { }   /* without imported games: they may not be loaded yet */
MX_ACT.keptList = () => { MX_DRIVE.kept = !MX_DRIVE.kept; MX_DRIVE.rows = []; renderModal(); };
MX_ACT.keptBack = async el => {
  const x = CDMerge.kept('meta')[+el.dataset.i]; if (!x) return;
  const R = mxRecs(S, MX_MINE_IMP); R[x.k] = x.v; await mxTakeRecs(R);
  CDMerge.unkeep(x); mxStamp(true); mxSave(); render(); renderModal();
  const n = CDMerge.label(x.k, x.v); toast(`${n.kind} put back: ${n.name}${CDDrive.on() ? '. It comes back on your other devices at the next sync.' : ''}`, 4000);
};
function mxKeptHTML() {
  const L = CDMerge.kept('meta');
  if (!L.length) return '<div class="dim small">Nothing deleted yet. Notes and games deleted here or on another device are kept here to put back.</div>';
  return `<div class="dim small">Newest first, kept in this browser. Put back brings it back on every device at the next sync.</div>` + L.slice(0, 40).map((x, i) => { const n = CDMerge.label(x.k, x.v);
    return `<div class="driveRow"><b>${esc(n.kind)}</b><span class="dim small">${esc(n.name)} · ${esc(MX_KEPT_WHY[x.why] || MX_KEPT_WHY.elsewhere)} · ${esc(new Date(x.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span><button class="btn tiny" data-action="keptBack" data-i="${i}">Put back</button></div>`; }).join('');
}
MX_ACT.driveOn = el => { CDDrive.setOn(el.dataset.v === '1'); if (CDDrive.on()) CDDrive.warm(); MX_DRIVE.rows = []; renderModal(); };
MX_ACT.driveSave = () => mxDriveRun(() => mxDriveSync(false));
MX_ACT.driveList = () => mxDriveRun(async () => { MX_DRIVE.kept = false; MX_DRIVE.rows = await CDDrive.list(); if (!MX_DRIVE.rows.length) toast('No Champions Meta saves in Google Drive yet'); });
MX_ACT.driveLoad = el => mxDriveRun(async () => {
  const row = MX_DRIVE.rows.find(r => r.id === el.dataset.id); if (!row) return;
  if (!confirm(`Restore save #${row.n} (${row.device}, ${new Date(row.at).toLocaleString()})? This browser's Meta settings, notes and imported games are saved to Drive first, then replaced.`)) return;
  mxStamp(true); const prev = { ...S._mt };
  const pre = await CDDrive.save(mxDriveObj(), { app: 'Meta ' + APP_VERSION, matches: MX_MINE_IMP.length, note: 'before loading #' + row.n });
  const o = await CDDrive.read(row.id);
  if (!o || o.kind !== 'champions-meta-save') throw new Error('That file is not a Champions Meta save');
  for (const k of Object.keys(S)) if (k !== '_mt' && o.state && o.state[k] != null) S[k] = (typeof S[k] === 'object' && !Array.isArray(S[k])) ? { ...S[k], ...o.state[k] } : o.state[k];
  MX_MINE_IMP = Array.isArray(o.mine) ? o.mine : []; await mxIdbPut('mine', MX_MINE_IMP); mxMineMerge();
  /* 3.7.0: a restore is a choice to go back: it counts as the newest change, so the next Sync carries it everywhere */
  S._mt = CDMerge.restampRecs(mxRecs(S, MX_MINE_IMP), prev, Date.now());
  CDDrive.loaded(row.n); mxSyncState({ ...mxSyncState(), n: pre.n, mine: '' }); mxSave(); mxMemo.clear(); render(); toast(`Restored save #${row.n}`); MX_DRIVE.rows = await CDDrive.list();
});
function driveCardHTML() {
  if (!mxOnSite()) return `<div class="srcCard"><b>Google Drive</b><span class="dim small">Works on the Deck's site, with the same Google sign-in and the same Champions_Deck folder.</span></div>`;
  const on = CDDrive.on(), L = CDDrive.lastKnown();
  if (on) try { CDDrive.warm(); } catch (e) { }
  const rows = MX_DRIVE.rows.slice(0, 6).map(r => `<div class="driveRow"><b>#${r.n}</b><span class="dim small">${esc(new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))} · ${esc(r.device)}</span><button class="btn tiny" data-action="driveLoad" data-id="${esc(r.id)}">Load</button></div>`).join('');
  return `<div class="srcCard"><b>Google Drive</b>${seg('', on ? '1' : '0', [['1', 'On'], ['0', 'Off']], 'sm').replace(/data-action="set" data-path=""/g, 'data-action="driveOn"')}
    <span class="dim small">${on ? (L ? `Newest save: #${L.n} · ${esc(L.device)}. ` : '') + 'Your notes, pins, settings and imported games, numbered, in Champions_Deck/meta/. Sync merges them with this browser item by item: the newest change of each wins, and nothing is removed just because one side doesn\'t have it. Deleting something removes it everywhere; Recently deleted puts it back everywhere.' : 'Off. On keeps your notes, pins, settings and imported games in your own Google Drive, merged with every device you use.'}</span>
    <span class="row">${on ? `<button class="btn small" data-action="driveSave"${MX_DRIVE.busy ? ' disabled' : ''} title="Merges the newest save on Drive with this browser (the newest change of each note, pin and game wins) and saves the result. Keeps syncing by itself after one tap.">Sync now</button><button class="btn small" data-action="driveList"${MX_DRIVE.busy ? ' disabled' : ''} title="Pick a save to put back exactly as it was">Restore a save…</button>` : ''}<button class="btn small" data-action="keptList" title="What was deleted here or on another device, kept in this browser">Recently deleted…</button></span>${MX_DRIVE.kept ? `<div class="driveList">${mxKeptHTML()}</div>` : rows ? `<div class="driveList">${rows}</div>` : ''}</div>`;
}
