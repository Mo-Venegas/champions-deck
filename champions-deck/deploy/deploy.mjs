// Champions Deck release, with Champions Meta at /meta (since 2026-10-25): dev first, then prod.
//
//   node deploy.mjs check   which set would ship, and what dev and prod serve now
//   node deploy.mjs dev     build the whole site and upload it to the dev Worker (champions-deck-dev)
//   node deploy.mjs prod    build the same site and upload it to the prod Worker (champions-deck)
//
// Dev is a second, private Cloudflare Worker that serves the whole site exactly as prod does: the Hub,
// /extract/, /data/, /about, /privacy and the relay. The two differ only in the address, the DEV_KEY lock
// and what wrangler.jsonc's "env.dev" sets.
//
// The set is the desktop, the phone app and Champions Meta. Options: --desktop 5.7.3 --mobile 5.7.3
// --meta 1.4.0 pick versions instead of the newest; --skip-dev-check lets prod ship something dev
// doesn't have (avoid).
//
// Why a script: by hand, a release was an upload plus a rename on two sites, and the
// status page drifted from what was live. Here every step checks the one before it.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APPS = join(HERE, '..');
const META_DIR = join(HERE, '..', '..', 'meta-analyzer');   // Champions Meta's files, served beside the Deck at /meta
const SITE = join(HERE, 'site');
// The newest Match Extract and where to download it (2026-10-26). Served at /extract.json on
// prod only (dev's nginx serves just the app files); Match Extract's Settings reads it.
const EXTRACT_JSON = join(HERE, '..', '..', 'match-extractor', 'installer', 'extract.json');
const PROD_URL = 'https://champions-deck.com';
// The private test copy: its address and key live in dev.local.json beside this file (git-ignored, never published):
// {"url": "https://<dev worker address>", "key": "<DEV_KEY>"}. The key is also the Worker secret DEV_KEY on env dev.
const DEV = existsSync(join(HERE, 'dev.local.json')) ? JSON.parse(readFileSync(join(HERE, 'dev.local.json'), 'utf8')) : {};
const DEV_URL = DEV.url || '';
const SITE_DEV = join(HERE, 'site-dev');

// Each target names the apps differently (Champions page in the Configuration Reference book;
// the Worker serves /mobile from mobile.html and /meta from meta.html; dev's nginx maps them).
const KINDS = ['desktop', 'mobile', 'meta'];
const PATHS = { desktop: '/', mobile: '/mobile', meta: '/meta' };
const NAMES = {
  site: { desktop: 'index.html', mobile: 'mobile.html', meta: 'meta.html' },
};
const FILES = {
  desktop: { dir: APPS, re: /^champions_deck_v(\d+)_(\d+)_(\d+)\.html$/, ver: /APP_VERSION\s*=\s*['"]([^'"]+)['"]/ },
  mobile: { dir: APPS, re: /^champions_deck_mobile_v(\d+)_(\d+)_(\d+)\.html$/, ver: /MOBILE_VERSION\s*=\s*['"]([^'"]+)['"]/ },
  meta: { dir: META_DIR, re: /^champions_meta_v(\d+)_(\d+)_(\d+)\.html$/, ver: /const APP_VERSION = ['"]([^'"]+)['"]/ },
};

const args = process.argv.slice(2);
const cmd = args[0];
const opt = name => { const i = args.indexOf('--' + name); return i < 0 ? null : (args[i + 1] || true); };

const sha = buf => createHash('sha256').update(buf).digest('hex').slice(0, 12);
const cmpVer = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
const fail = msg => { console.error('STOP: ' + msg); process.exit(1); };

function pick(kind) {
  const F = FILES[kind], want = opt(kind);
  const found = readdirSync(F.dir).map(f => { const m = f.match(F.re); return m && { file: f, v: m.slice(1).map(Number) }; }).filter(Boolean);
  if (!found.length) fail(`no ${kind} file in ${F.dir}`);
  const hit = want ? found.find(x => x.v.join('.') === want) : found.sort((a, b) => cmpVer(b.v, a.v))[0];
  if (!hit) fail(`no ${kind} file for version ${want}`);
  return { ...hit, version: hit.v.join('.'), path: join(F.dir, hit.file) };
}

// Version rules (Working agreement): the in-app number matches the filename, and the
// phone's first two numbers follow the desktop's. Champions Meta numbers itself.
function set() {
  const p = {};
  for (const k of KINDS) {
    const x = pick(k), inApp = (readFileSync(x.path, 'utf8').match(FILES[k].ver) || [])[1];
    if (inApp !== x.version) fail(`${x.file} says ${inApp}`);
    x.bytes = readFileSync(x.path); p[k] = x;
  }
  if (p.desktop.v[0] !== p.mobile.v[0] || p.desktop.v[1] !== p.mobile.v[1]) fail(`desktop ${p.desktop.version} and mobile ${p.mobile.version} don't share their first two numbers`);
  return p;
}

// What a Worker serves now, byte for byte against the set (tries: the edge can take a few seconds to switch).
async function liveState(base, p, tries = 1) {
  if (!base) return 'no dev.local.json';
  const headers = base === DEV_URL && DEV.key ? { cookie: 'cdk=' + DEV.key } : {};
  for (let t = 0; t < tries; t++) {
    const out = [];
    for (const k of KINDS) {
      try {
        const r = await fetch(base + PATHS[k], { cache: 'no-store', headers });
        const body = Buffer.from(await r.arrayBuffer());
        out.push(r.ok && body.equals(p[k].bytes) ? `${k} = ${p[k].version}` : `${k} differs (${r.status}, ${sha(body)})`);
      } catch (e) { out.push(`${k} unreachable (${e.message})`); }
    }
    const line = out.join(', ');
    if (!line.includes('differs') || t === tries - 1) return line;
    await new Promise(r => setTimeout(r, 5000));
  }
}
const same = p => KINDS.map(k => `${k} = ${p[k].version}`).join(', ');

// The whole site in one folder: the three apps renamed, extract.json, the text pages, the Hub's theme,
// the data pack at /data/, Match Extract at /extract/. Dev and prod get the same build.
function buildSite(dir, p) {
  mkdirSync(dir, { recursive: true });
  for (const k of KINDS) writeFileSync(join(dir, NAMES.site[k]), p[k].bytes);
  if (existsSync(EXTRACT_JSON)) copyFileSync(EXTRACT_JSON, join(dir, 'extract.json'));
  /* 6.1.0: the text pages beside the apps (/about, /privacy and their stylesheet), from site-pages/. */
  const PAGES = join(HERE, '..', 'site-pages');
  if (existsSync(PAGES)) for (const f of readdirSync(PAGES)) writeFileSync(join(dir, f), readFileSync(join(PAGES, f)));
  /* 6.9.0: the suite's Theme for the Hub page, the same file the apps build in */
  writeFileSync(join(dir, 'cdtheme.js'), readFileSync(join(HERE, '..', '..', 'shared', 'CDTheme.js')));
  /* v7: the data pack (game data from Showdown's Champions mod, pack/README.md) at /data/: the newest as
     champions-latest.json, every pack by name, and the patch reports. Free static files. */
  const PACK = join(HERE, '..', '..', 'pack', 'out');
  if (existsSync(join(PACK, 'latest.txt'))) {
    mkdirSync(join(dir, 'data'), { recursive: true });
    for (const f of readdirSync(PACK)) if (/\.(json|md|png)$/.test(f))   /* png since 2026-12-12: the item sheet (pack/item-icons.mjs) */
      writeFileSync(join(dir, 'data', f), readFileSync(join(PACK, f)));
    writeFileSync(join(dir, 'data', 'champions-latest.json'), readFileSync(join(PACK, readFileSync(join(PACK, 'latest.txt'), 'utf8').trim())));
  }
  /* 2026-12-16: the connector's data (mcp/gen/), from the same pack, Deck tags and Meta snapshot; bundled into worker.js */
  execSync(`node "${join(HERE, 'mcp', 'build-data.mjs')}"`, { stdio: 'inherit' });
  /* 2026-12-17: the common builds the Deck's damage tab offers (built by the same script) */
  mkdirSync(join(dir, 'data'), { recursive: true });
  copyFileSync(join(HERE, 'mcp', 'gen', 'builds.json'), join(dir, 'data', 'builds.json'));
  /* 2026-12-21 (hardening review): where to report a security problem (RFC 9116; Expires is required, a year ahead) */
  mkdirSync(join(dir, '.well-known'), { recursive: true });
  const exp = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10) + 'T00:00:00.000Z';
  writeFileSync(join(dir, '.well-known', 'security.txt'), `Contact: mailto:momagician123@gmail.com\nExpires: ${exp}\nPreferred-Languages: en\nCanonical: https://champions-deck.com/.well-known/security.txt\nPolicy: https://github.com/Mo-Venegas/champions-deck/blob/main/SECURITY.md\n`);
  /* v7: Match Extract on the website, built from match-extractor/ into /extract/. */
  execSync(`node "${join(HERE, '..', '..', 'match-extractor', 'web', 'build.mjs')}" --out "${join(dir, 'extract')}"`, { stdio: 'inherit' });
}

const p = set();
console.log('Set: ' + KINDS.map(k => `${p[k].file} (${sha(p[k].bytes)})`).join(' + '));

if (cmd === 'check') {
  console.log('Dev:  ' + await liveState(DEV_URL, p));
  console.log('Prod: ' + await liveState(PROD_URL, p));
} else if (cmd === 'dev') {
  buildSite(SITE_DEV, p);
  /* dev only: keep it out of search engines (Cloudflare's static assets read a _headers file) */
  writeFileSync(join(SITE_DEV, '_headers'), '/*\n  X-Robots-Tag: noindex\n');
  execSync('npx wrangler deploy --env dev', { cwd: HERE, stdio: 'inherit' });
  const s = await liveState(DEV_URL, p, 8);
  if (s !== same(p)) fail('dev did not verify: ' + s);
  console.log('Dev:  ' + s + '  (' + DEV_URL + ')');
} else if (cmd === 'prod') {
  // Dev first: prod only gets a set that dev is already serving.
  const d = await liveState(DEV_URL, p);
  if (!opt('skip-dev-check') && d !== same(p)) fail('dev is not serving this set yet (' + d + '); run dev first');
  buildSite(SITE, p);
  /* 2026-12-17: the data pack and the Extract download info are files, not pages: keep them out of search results */
  /* 2026-12-21: the security headers on every static file too (the page addresses get them from worker.js) */
  writeFileSync(join(SITE, '_headers'), '/*\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Content-Security-Policy: frame-ancestors \'self\'; object-src \'none\'; base-uri \'self\'\n'
    + '/data/*\n  X-Robots-Tag: noindex\n  Access-Control-Allow-Origin: *\n/extract.json\n  X-Robots-Tag: noindex\n/.well-known/*\n  X-Robots-Tag: noindex\n');
  execSync('npx wrangler deploy', { cwd: HERE, stdio: 'inherit' });
  const s = await liveState(PROD_URL, p, 8);
  if (s.includes('differs') || s.includes('unreachable')) fail('prod did not verify: ' + s);
  console.log('Prod: ' + s + '  (' + PROD_URL + ')');
  if (existsSync(EXTRACT_JSON)) {
    const live = await fetch(PROD_URL + '/extract.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    console.log('extract.json: ' + (live ? 'Match Extract ' + live.version : 'not served yet'));
  }
} else {
  fail('say check, dev or prod');
}
