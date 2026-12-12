#!/usr/bin/env node
/* What each regulation and game update changed (2026-12-05, for Champions Meta's Formats page).
   The owner: "a page for Formats and have dropdowns for each format to show what Pokemon were added that
   update or mid-update included, then those can have a dropdown to show the items and any balance changes".

   No hand-typed lists: the data pack is rebuilt (pack/build.mjs) from Showdown's Champions mod just
   before and just after each update landed on Showdown, and the two are compared. So every change
   listed is one Showdown made in that update's commits. Dates are the days the update reached
   Showdown, which can be a day or two after the game. Showdown fixes made between updates are not
   listed (they are corrections of Showdown's copy, not changes to the game).

   node pack/history.mjs   -> pack/out/formats-history.json
   Restores the pinned Showdown commit (showdown-commit.txt) when done. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PS = path.join(HERE, '.cache', 'pokemon-showdown');
const HIST = path.join(HERE, '.cache', 'history');
const PIN_FILE = path.join(HERE, 'showdown-commit.txt');
const PIN = fs.readFileSync(PIN_FILE, 'utf8').trim();
const git = (...a) => execFileSync('git', a, { cwd: PS, encoding: 'utf8' }).trim();

/* The updates, oldest first. before/after are Showdown commits (after = the last commit of the
   update's batch); found from the commit messages ("Implement Champions (#11910)", "Implement 1.1.0
   changes", "Update Champions aliases to Reg M-B", "Add Champions Regulation M-C", "Implement Champions
   v1.3.0 data" + "December 2026 balance changes"). */
const UPDATES = [
  { reg: 'M-A', name: 'Launch', note: 'The game\'s first regulation: the roster at launch', after: 'e3a67c978' },
  { reg: 'M-B', name: 'Version 1.1.0', note: 'Added for Regulation M-B, which began July 1 (Showdown had the data from June 20; nothing changed when the regulation switched)', before: 'befbaac79^', after: '6f42080b9' },
  { reg: 'M-C', name: 'Regulation M-C', note: 'New regulation', before: '812501ede^', after: '7e34f637f' },
  { reg: 'M-D', name: 'Version 1.3.0', note: 'Regulation M-D, with the December 2026 balance changes', before: '273d6e767^', after: PIN },
];

function packAt(ref) {
  const sha = git('rev-parse', ref);
  const f = path.join(HIST, sha + '.json');
  if (!fs.existsSync(f)) {
    const tmp = path.join(HIST, 'tmp');
    fs.rmSync(tmp, { recursive: true, force: true });
    execFileSync(process.execPath, [path.join(HERE, 'build.mjs'), '--commit', sha, '--out', tmp], { stdio: 'inherit' });
    const name = fs.readFileSync(path.join(tmp, 'latest.txt'), 'utf8').trim();
    fs.renameSync(path.join(tmp, name), f);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  p._date = git('show', '-s', '--format=%cs', sha);
  p._sha = sha;
  p._formats = git('show', `${sha}:config/formats.ts`);
  return p;
}

/* A regulation's own bans on top of the mod's legality (e.g. M-C bans what M-D added) */
function regBans(cfg, reg) {
  const at = cfg.indexOf(`name: "[Gen 9 Champions] VGC 2026 Reg ${reg}"`);
  if (at < 0) return null;
  const end = cfg.indexOf('\n\t},', at);
  const block = cfg.slice(at, end);
  const m = block.match(/banlist: \[([\s\S]*?)\]/);
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]) : [];
}

const isMega = s => /^Mega/.test(s.forme || '') || !!s.requiredItem && /ite( [XYZ])?$/.test(s.requiredItem);
const legalIds = o => new Set(Object.entries(o).filter(([, x]) => x.legal).map(([k]) => k));
const MOVE_KEYS = ['type', 'category', 'basePower', 'accuracy', 'pp', 'priority', 'target'];
const norm = t => String(t || '').replace(/\u00d7/g, 'x');
const secChance = m => (m.secondary && m.secondary.chance) || (m.secondaries && m.secondaries[0] && m.secondaries[0].chance) || 0;

/* Changes that live only in Showdown's battle code (Flash Fire's boost staying after a switch, Dec 2026):
   the mod's entries are compared as text, and any entry whose code changed is listed by name. */
function codeBlocks(sha, file) {
  let t = ''; try { t = git('show', `${sha}:data/mods/champions/${file}.ts`); } catch { return {}; }
  const out = {}; let key = null, buf = [];
  for (const line of t.split('\n')) {
    const m = line.match(/^\t([a-z0-9]+): \{\s*$/);
    if (m) { key = m[1]; buf = []; continue; }
    if (key && /^\t\},?\s*$/.test(line)) { out[key] = buf.join('\n'); key = null; continue; }
    if (key) buf.push(line);
  }
  return out;
}
function codeDiff(a, b) {
  const out = {};
  for (const f of ['moves', 'items', 'abilities']) {
    const A = codeBlocks(a, f), B = codeBlocks(b, f);
    const L = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter(k => A[k] !== B[k]);
    if (L.length) out[f] = L;
  }
  return out;
}

function diff(A, B) {
  const out = { species: { added: [], removed: [] }, megas: { added: [], removed: [] }, items: { added: [], removed: [], changed: [] },
    moves: { added: [], removed: [], changed: [] }, abilities: { added: [], changed: [] }, learnsets: [] };
  const sa = A ? legalIds(A.species) : new Set(), sb = legalIds(B.species);
  for (const id of sb) if (!sa.has(id)) (isMega(B.species[id]) ? out.megas : out.species).added.push(id);
  for (const id of sa) if (!sb.has(id)) (isMega(A.species[id]) ? out.megas : out.species).removed.push(id);
  if (!A) return out;
  const ia = legalIds(A.items), ib = legalIds(B.items);
  for (const id of ib) if (!ia.has(id)) out.items.added.push(id);
  for (const id of ia) if (!ib.has(id)) out.items.removed.push(id);
  for (const id of ib) if (ia.has(id) && norm(A.items[id].shortDesc) !== norm(B.items[id].shortDesc))
    out.items.changed.push({ id, desc: [A.items[id].shortDesc || '', B.items[id].shortDesc || ''] });
  const ma = legalIds(A.moves), mb = legalIds(B.moves);
  for (const id of mb) if (!ma.has(id)) out.moves.added.push(id);
  for (const id of ma) if (!mb.has(id)) out.moves.removed.push(id);
  for (const id of mb) {
    if (!ma.has(id)) continue;
    const a = A.moves[id], b = B.moves[id], f = {};
    for (const k of MOVE_KEYS) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) f[k] = [a[k], b[k]];
    if (secChance(a) !== secChance(b)) f.effectChance = [secChance(a), secChance(b)];
    const d = norm(a.shortDesc) !== norm(b.shortDesc);
    if (Object.keys(f).length || d) out.moves.changed.push({ id, fields: f, ...(d ? { desc: [a.shortDesc || '', b.shortDesc || ''] } : {}) });
  }
  const aa = legalIds(A.abilities);
  for (const id of legalIds(B.abilities)) if (!aa.has(id)) out.abilities.added.push(id);
  for (const id in B.abilities) {
    const a = A.abilities[id], b = B.abilities[id];
    if (a && b && norm(a.shortDesc) !== norm(b.shortDesc)) out.abilities.changed.push({ id, desc: [a.shortDesc || '', b.shortDesc || ''] });
  }
  for (const id of sb) {
    if (!sa.has(id)) continue;
    const la = new Set(A.learnsets[id] || []), lb = new Set(B.learnsets[id] || []);
    if (!la.size || !lb.size) continue;   /* formes without their own list */
    const gain = [...lb].filter(x => !la.has(x)), lose = [...la].filter(x => !lb.has(x));
    if (gain.length || lose.length) out.learnsets.push({ id, gain, lose });
  }
  return out;
}

fs.mkdirSync(HIST, { recursive: true });
const res = { kind: 'champions-format-history', v: 1, built: null, source: 'Showdown data/mods/champions, compared before and after each update', regs: [] };
try {
  for (const u of UPDATES) {
    const A = u.before ? packAt(u.before) : null, B = packAt(u.after);
    const d = diff(A, B);
    if (A) {   /* code-only changes: not the entries this update added, nor ones already listed with their numbers */
      const seen = new Set([...d.moves.added, ...d.moves.changed.map(x => x.id), ...d.items.added, ...d.items.changed.map(x => x.id), ...d.abilities.added, ...d.abilities.changed.map(x => x.id)]);
      const c = codeDiff(A._sha, B._sha); d.code = {};
      for (const k in c) { const L = c[k].filter(id => !seen.has(id)); if (L.length) d.code[k] = L; }
    }
    const bans = regBans(B._formats, u.reg);
    let reg = res.regs.find(r => r.id === u.reg);
    if (!reg) { reg = { id: u.reg, name: 'Regulation ' + u.reg, updates: [] }; res.regs.push(reg); }
    reg.updates.push({ name: u.name, kind: u.kind, note: u.note, date: B._date, before: A ? A._sha.slice(0, 9) : null, after: B._sha.slice(0, 9),
      roster: legalIds(B.species).size, ...(bans && bans.length ? { bans } : {}), changes: d });
    const n = o => o.added.length;
    console.log(`${u.name} (${B._date}): +${n(d.species)} Pokemon, +${n(d.megas)} Megas, +${d.items.added.length} items, ` +
      `${d.moves.changed.length} moves changed, ${d.items.changed.length} items changed, ${d.abilities.changed.length} abilities changed, ` +
      `${d.learnsets.length} learnsets changed, -${d.species.removed.length} Pokemon${bans ? `, ${bans.length} format bans` : ''}`);
  }
  /* A regulation's ban list as it stands now (later updates add bans to older formats, e.g. M-C's) */
  const now = packAt(PIN);
  for (const r of res.regs) { const b = regBans(now._formats, r.id); if (b && b.length) r.bansNow = b; }
  res.built = now._date;
  /* names and what each thing does now, so the page needs nothing else (any snapshot that has the entry) */
  const all = [now, ...UPDATES.slice().reverse().flatMap(u => [u.after, u.before]).filter(Boolean).map(packAt)];
  const pick = (k, id) => { for (const p of all) if (p[k][id]) return p[k][id]; return null; };
  res.names = { species: {}, items: {}, moves: {}, abilities: {} };
  for (const r of res.regs) for (const u of r.updates) {
    const c = u.changes;
    for (const id of [...c.species.added, ...c.species.removed, ...c.megas.added, ...c.megas.removed, ...c.learnsets.map(l => l.id)]) {
      const s = pick('species', id); if (s) res.names.species[id] = { n: s.name, t: s.types, num: s.num, ...(s.requiredItem ? { st: s.requiredItem } : {}), ...(s.baseSpecies ? { b: s.baseSpecies } : {}) };
    }
    for (const id of [...c.items.added, ...c.items.removed, ...c.items.changed.map(x => x.id), ...(c.code && c.code.items || [])]) {
      const x = pick('items', id); if (x) res.names.items[id] = { n: x.name, d: x.shortDesc || '' };
    }
    for (const id of [...c.moves.added, ...c.moves.removed, ...c.moves.changed.map(x => x.id), ...(c.code && c.code.moves || []), ...c.learnsets.flatMap(l => [...l.gain, ...l.lose])]) {
      const x = pick('moves', id); if (x) res.names.moves[id] = { n: x.name, t: x.type, c: x.category, bp: x.basePower, a: x.accuracy, d: x.shortDesc || '' };
    }
    for (const id of [...c.abilities.added, ...c.abilities.changed.map(x => x.id), ...(c.code && c.code.abilities || [])]) {
      const x = pick('abilities', id); if (x) res.names.abilities[id] = { n: x.name, d: x.shortDesc || '' };
    }
  }
} finally {
  git('checkout', '-q', PIN);
  fs.writeFileSync(PIN_FILE, PIN + '\n');
}
fs.writeFileSync(path.join(HERE, 'out', 'formats-history.json'), JSON.stringify(res, null, 1));
/* Champions Meta bakes the same history (its Formats page), and refreshes it from /data/ on the site */
fs.writeFileSync(path.join(HERE, '..', 'meta-analyzer', 'source', 'js', 'formats-data.js'),
  "/* Written by pack/history.mjs (2.6.0): what each regulation and update changed, from Showdown's Champions data. Do not edit by hand. */\nconst MX_FORMATS = " + JSON.stringify(res) + ';\n');
console.log('-> pack/out/formats-history.json, meta-analyzer/source/js/formats-data.js');
