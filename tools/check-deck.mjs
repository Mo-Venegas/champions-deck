#!/usr/bin/env node
/* Boots a desktop Deck and a phone Deck in headless Chromium on empty scratch data, waits for the
   live Showdown load, and prints facts to compare across versions plus every page error.
   node tools/check-deck.mjs --desktop <file> --mobile <file> [--backup <deck-backup.json>] [--json out.json]
   A backup, when given, is restored inside the headless browser only (applyFullBackup); nothing
   leaves the machine and Drive stays off. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = require(process.env.PLAYWRIGHT || path.join(HERE, 'node_modules', 'playwright-core'));
const args = process.argv.slice(2);
const ROOT = path.join(HERE, '..');
/* Newest file of each app, by version in the name, unless given. */
function newest(dir, re) {
  const v = f => f.match(/v(\d+)_(\d+)_(\d+)/).slice(1).map(Number);
  const fs_ = fs.readdirSync(path.join(ROOT, dir)).filter(f => re.test(f))
    .sort((a, b) => { const x = v(a), y = v(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  return fs_.length ? path.join(ROOT, dir, fs_[fs_.length - 1]) : null;
}
const DEFAULTS = args.length && !args.every(a => a === '--strict') ? {} : {
  '--desktop': newest('champions-deck', /^champions_deck_v\d+_\d+_\d+\.html$/),
  '--mobile': newest('champions-deck', /^champions_deck_mobile_v\d+_\d+_\d+\.html$/),
  '--meta': newest('meta-analyzer', /^champions_meta_v\d+_\d+_\d+\.html$/),
};
const arg = k => { const i = args.indexOf(k); return i < 0 ? (DEFAULTS[k] || null) : args[i + 1]; };

function serve(files) {
  const srv = http.createServer((q, r) => {
    const f = files[q.url.split('?')[0]];
    if (!f) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res(srv)));
}

const DESKTOP_FACTS = () => {
  const legal = ROSTER.filter(m => m.championsLegal);
  const g = (id) => { const m = BY_ID[id]; return m ? { legal: !!m.championsLegal, s: m.s, t: m.t, ab: m.ab, mg: m.mg } : null; };
  let dmg = null;
  try {
    const one = (a, d, mv) => { const r = dmgVs(a, d, mv); return r ? JSON.stringify(r).slice(0, 160) : null; };
    dmg = { heatranmegaFlashCannonVsGarchomp: one('heatranmega', 'garchomp', 'Flash Cannon'),
      garchompRockSlideVsTalonflame: one('garchomp', 'talonflame', 'Rock Slide') };
  } catch (e) { dmg = 'error: ' + e.message; }
  const mv = k => DATA.moves[k] ? { acc: DATA.moves[k].accuracy, bp: DATA.moves[k].basePower, pp: DATA.moves[k].pp } : null;
  return {
    version: APP_VERSION, dataSource: DATA.source, legal: legal.length, roster: ROSTER.length,
    megasLegal: legal.filter(m => m.mg).length,
    heatranmega: g('heatranmega'), tatsugiricurlymega: g('tatsugiricurlymega'), latiasmega: g('latiasmega'),
    lucariomegaz: g('lucariomegaz'), indeedeef: g('indeedeef'),
    pool: { heatran: movePoolFor('heatran').length, indeedee: movePoolFor('indeedee').length,
      indeedeef: movePoolFor('indeedeef').length, alakazam: movePoolFor('alakazam').length,
      dondozo: movePoolFor('dondozo').length, tatsugiricurlymega: movePoolFor('tatsugiricurlymega').length },
    moves: { rockslide: mv('rockslide'), screech: mv('screech'), metalsound: mv('metalsound'),
      steelwing: mv('steelwing'), frostbreath: mv('frostbreath'), bonerush: mv('bonerush') },
    reg: typeof regStatus === 'function' ? regStatus() : null,
    mine: { teams: (S.teams || []).length, sets: Object.keys(S.sets || {}).length, battles: (S.battles || []).length,
      setIds: Object.keys(S.sets || {}).sort(), boxIds: (S.boxes || []).map(b => (b.ids || b.mons || b.items || []).map(x => x.id || x).sort()),
      boxKeys: (S.boxes || []).map(b => Object.keys(b)),
      boxes: (S.boxes || []).length, boxed: (S.boxes || []).reduce((n, b) => n + ((b.ids || b.mons || b.items || []).length), 0) },
    calcEngine: !!(window.SmogonCalc && window.SmogonCalc.calculate), dmg,
  };
};
const META_FACTS = async () => {
  const o = { version: typeof APP_VERSION !== 'undefined' ? APP_VERSION : null, reg: MX.reg,
    species: MX.dex && MX.dex.species ? Object.keys(MX.dex.species).length : null };
  try { o.self = await mxSelfCheck(); } catch (e) { o.self = 'error: ' + e.message; }
  return o;
};
const MOBILE_FACTS = () => ({
  version: typeof MOBILE_VERSION !== 'undefined' ? MOBILE_VERSION : null, mons: DATA.mons.length,
  megas: DATA.mons.filter(m => m.mg).length,
  heatranmega: DATA.mons.find(m => m.id === 'heatranmega') || null,
  rockslide: DATA.moves.rockslide, screech: DATA.moves.screech,
});

async function run() {
  const files = {};
  if (arg('--desktop')) files['/desktop'] = path.resolve(arg('--desktop'));
  if (arg('--mobile')) files['/mobile'] = path.resolve(arg('--mobile'));
  if (arg('--meta')) files['/meta'] = path.resolve(arg('--meta'));
  const srv = await serve(files);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  const out = {};
  for (const [route, facts, vp] of [['/desktop', DESKTOP_FACTS, { width: 1920, height: 1080 }], ['/mobile', MOBILE_FACTS, { width: 390, height: 844 }], ['/meta', META_FACTS, { width: 1600, height: 900 }]]) {
    if (!files[route]) continue;
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.goto(base + route, { waitUntil: 'load' });
    await page.waitForTimeout(route === '/desktop' ? 9000 : 3000); // live Showdown load
    if (arg('--backup') && route === '/desktop') {
      const json = fs.readFileSync(arg('--backup'), 'utf8');
      await page.evaluate(j => { window.confirm = () => true; applyFullBackup(JSON.parse(j)); save(); render(); }, json).catch(e => errors.push('restore: ' + e.message));
      await page.waitForTimeout(1500);
    }
    /* visit every page once so render errors show */
    if (route === '/desktop') {
      const pages = await page.evaluate(() => (typeof PAGES !== 'undefined' ? (Array.isArray(PAGES) ? PAGES : Object.keys(PAGES)) : []).map(p => p.id || p));
      for (const p of pages) { await page.evaluate(id => { try { S.page = id; render(); } catch (e) { throw new Error(id + ': ' + e.message); } }, p).catch(e => errors.push(e.message)); }
      const renderErr = await page.evaluate(() => document.body.innerText.includes('Render error'));
      if (renderErr) errors.push('a page shows "Render error"');
    }
    out[route] = { facts: await page.evaluate(facts).catch(e => ({ error: e.message })), errors };
    await ctx.close();
  }
  await browser.close(); srv.close();
  const j = JSON.stringify(out, null, 1);
  if (arg('--json')) fs.writeFileSync(arg('--json'), j);
  console.log(j);
  /* exit code: page errors, or Meta's self-check failing, fail the check */
  const bad = Object.entries(out).filter(([r, o]) => o.errors.length || (o.facts && o.facts.error) ||
    (r === '/meta' && o.facts && o.facts.self && o.facts.self.fail && o.facts.self.fail.length));
  console.log(bad.length ? 'CHECK FAILED: ' + bad.map(b => b[0]).join(', ') : 'CHECK PASSED: ' + Object.keys(out).map(r => `${r} ${out[r].facts.version}`).join(', '));
  if (bad.length) process.exitCode = 1;
}
run().catch(e => { console.error(e); process.exit(1); });
