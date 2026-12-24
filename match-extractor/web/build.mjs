#!/usr/bin/env node
/* Builds Champions Match Extract for the website (served at /extract/ on the Champions Deck site).
   The same app/ the laptop runs, plus:
     sw.js        answers the laptop server's API in the browser (IndexedDB)
     index.html   installs the service worker, then opens app.html
     app.html     app/index.html with window.CME_WEB = true, and a check that the worker is running
   The app's root paths for its own files (/vendor/, /data/) are pointed at /extract/ at build time.
   node web/build.mjs [--out <dir>]   (default web/out/extract) */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const APP = path.join(ROOT, 'app');
const NM = path.join(ROOT, 'node_modules');
const i = process.argv.indexOf('--out');
const OUT = path.resolve(i > 0 ? process.argv[i + 1] : path.join(HERE, 'out', 'extract'));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
function copyDir(from, to, skip = () => false) {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const f = path.join(from, e.name), t = path.join(to, e.name);
    if (skip(f, e)) continue;
    if (e.isDirectory()) copyDir(f, t, skip); else copy(f, t);
  }
}
/* the app, without its developer pages */
copyDir(APP, OUT, (f, e) => e.isDirectory() && e.name === 'dev');
/* the vendored engines: only what the page loads */
const V = path.join(OUT, 'vendor');
for (const f of ['tesseract.min.js', 'worker.min.js']) copy(path.join(NM, 'tesseract.js', 'dist', f), path.join(V, 'tesseract', f));
for (const f of fs.readdirSync(path.join(NM, 'tesseract.js-core'))) if (/^tesseract-core.*\.wasm\.js$/.test(f)) copy(path.join(NM, 'tesseract.js-core', f), path.join(V, 'core', f));
copy(path.join(NM, '@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'), path.join(V, 'lang', 'eng.traineddata.gz'));
/* mp4box.all.mjs imports its own chunk files (rolldown-runtime-*.mjs, styp-*.mjs...): ship every .mjs beside it.
   Without them the demuxer fails and the app falls back to its slower playback reader (found 2026-12-05). */
for (const f of fs.readdirSync(path.join(NM, 'mp4box', 'dist'))) if (f.endsWith('.mjs')) copy(path.join(NM, 'mp4box', 'dist', f), path.join(V, 'mp4box', f));
for (const lic of [['tesseract.js', 'LICENSE.md'], ['tesseract.js-core', 'LICENSE'], ['mp4box', 'LICENSE']]) {
  const f = path.join(NM, ...lic); if (fs.existsSync(f)) copy(f, path.join(V, 'licenses', lic[0] + '-' + lic[1]));
}
/* root paths for the app's own files -> /extract/ */
let n = 0;
function rebase(file) {
  let t = fs.readFileSync(file, 'utf8');
  const before = t;
  t = t.replace(/(['"`(])\/(vendor|data)\//g, '$1/extract/$2/');
  if (t !== before) { fs.writeFileSync(file, t); n++; }
}
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'data') walk(f); } else if (/\.(js|html|css)$/.test(e.name)) rebase(f); } })(OUT);
/* app.html: the app page, marked as the web build, opened only once the worker runs */
let html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
/* 1.2.0 (The owner, 2026-12-11, saw "v1.0.0" after a release): the page is always fresh, but its scripts came from the
   worker that was running, so the first visit after a release ran the old code. Now the release id (BUILD, stamped in
   below) is in the worker's address and here: under an older worker the page goes back through index.html once,
   which installs the new worker before opening the app (sessionStorage stops it from looping). */
/* 2026-12-21: the app screen is not a search result; /extract/ is the page (Search Console counted the two as duplicates) */
html = html.replace('<head>', `<head>\n<meta name="robots" content="noindex"><link rel="canonical" href="https://champions-deck.com/extract/">\n<script>window.CME_WEB=true;(function(){var B='__CME_BUILD__',sw=navigator.serviceWorker,c=sw&&sw.controller;if(!c){location.replace('/extract/'+location.hash);return}if(c.scriptURL.indexOf('b='+B)<0){try{if(sessionStorage.getItem('cmeBuild')===B)return;sessionStorage.setItem('cmeBuild',B)}catch(e){return}location.replace('/extract/'+location.hash)}})();</script>`);
/* 0.7.0: the suite's shared modules, the same files the other apps build in: CDEnv (dev or prod, so the dev
   site keeps its Drive files under Champions_Deck/dev/) and CDTheme (the Theme menu, one choice for every app) */
for (const f of ['CDEnv.js', 'CDTheme.js']) copy(path.join(ROOT, '..', 'shared', f), path.join(OUT, 'js', 'shared', f));
html = html.replace('<link rel="stylesheet" href="css/app.css">', `<link rel="stylesheet" href="css/app.css">\n<script src="js/shared/CDEnv.js"></script>\n<script src="js/shared/CDTheme.js"></script>\n<script>CDTheme.init('extract');</script>`);
if (!html.includes("CDTheme.init('extract')")) throw new Error('app.html: the stylesheet line moved; the Theme was not added');
fs.writeFileSync(path.join(OUT, 'app.html'), html);
fs.unlinkSync(path.join(OUT, 'index.html'));
copy(path.join(HERE, 'index.html'), path.join(OUT, 'index.html'));
/* 0.8.1: sw.js caches the app's files per release; the release is a hash of every file built above */
{
  const h = crypto.createHash('sha1');
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name !== 'sw.js') { h.update(path.relative(OUT, f)); h.update(fs.readFileSync(f)); } } };
  walk(OUT);
  const sw = fs.readFileSync(path.join(HERE, 'sw.js'), 'utf8');
  if (!sw.includes("const BUILD = 'dev';")) throw new Error('sw.js: the BUILD line moved');
  const BUILD = h.digest('hex').slice(0, 12);
  fs.writeFileSync(path.join(OUT, 'sw.js'), sw.split("const BUILD = 'dev';").join(`const BUILD = '${BUILD}';`));
  /* 1.2.0: the same id in the worker's address (index.html) and in app.html's check (hashed above with the placeholder) */
  for (const f of ['index.html', 'app.html']) {
    const p = path.join(OUT, f), t = fs.readFileSync(p, 'utf8');
    if (!t.includes('__CME_BUILD__')) throw new Error(f + ': the build placeholder is missing');
    fs.writeFileSync(p, t.split('__CME_BUILD__').join(BUILD));
  }
}
const count = (d => { let c = 0; (function w(x) { for (const e of fs.readdirSync(x, { withFileTypes: true })) e.isDirectory() ? w(path.join(x, e.name)) : c++; })(d); return c; })(OUT);
console.log(`Match Extract web -> ${OUT} (${count} files; ${n} rebased)`);
