#!/usr/bin/env node
/* A local copy of the site's layout for looking at unreleased builds (2026-12-05):
   /  and /desktop  the newest Deck      /mobile  the newest phone app     /meta  the newest Meta
   /home, /about, /privacy, site.css...  champions-deck/site-pages/
   /data/*          pack/out/
   node tools/preview.mjs [port]   (default 8702, on 0.0.0.0, so other devices on your network can open it too) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const newest = (dir, re) => fs.readdirSync(dir).map(f => { const m = f.match(re); return m && { f, v: m.slice(1).map(Number) }; }).filter(Boolean)
  .sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2])[0].f;
const CD = path.join(ROOT, 'champions-deck'), MA = path.join(ROOT, 'meta-analyzer');
const routes = {
  '/': path.join(CD, newest(CD, /^champions_deck_v(\d+)_(\d+)_(\d+)\.html$/)),
  '/mobile': path.join(CD, newest(CD, /^champions_deck_mobile_v(\d+)_(\d+)_(\d+)\.html$/)),
  '/meta': path.join(MA, newest(MA, /^champions_meta_v(\d+)_(\d+)_(\d+)\.html$/)),
};
routes['/desktop'] = routes['/'];
const TYPES = { wasm: 'application/wasm', traineddata: 'application/octet-stream', html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', md: 'text/markdown', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
const PAGES = path.join(CD, 'site-pages'), DATA = path.join(ROOT, 'pack', 'out');
const port = +process.argv[2] || 8702;
http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const live = { '/': path.join(CD, newest(CD, /^champions_deck_v(\d+)_(\d+)_(\d+)\.html$/)), '/mobile': path.join(CD, newest(CD, /^champions_deck_mobile_v(\d+)_(\d+)_(\d+)\.html$/)), '/meta': path.join(MA, newest(MA, /^champions_meta_v(\d+)_(\d+)_(\d+)\.html$/)) };
  live['/desktop'] = live['/'];
  /* 7.6.0: the newest builds are looked up on every request, so a new build shows without restarting */
  let f = live[u];
  if (!f && u === '/cdtheme.js') f = path.join(ROOT, 'shared', 'CDTheme.js');
  if (!f && u.startsWith('/data/')) f = path.join(DATA, path.basename(u));
  /* 7.6.0: Match Extract as built by `node match-extractor/web/build.mjs` (web/out/extract/) */
  if (!f && (u === '/extract' || u.startsWith('/extract/'))) { f = path.join(ROOT, 'match-extractor', 'web', 'out', u.replace(/\/$/, '/index.html')); if (!path.extname(f)) f += '.html'; }
  if (!f) { const b = path.basename(u); f = [path.join(PAGES, b), path.join(PAGES, b + '.html')].find(x => fs.existsSync(x) && fs.statSync(x).isFile()); }
  if (!f || !fs.existsSync(f)) { r.writeHead(404); r.end('not here'); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] || 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(r);
}).listen(port, '0.0.0.0', () => console.log(`preview on http://127.0.0.1:${port}/  (${Object.entries(routes).map(([k, v]) => k + '=' + path.basename(v)).join(', ')})`));
