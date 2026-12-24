/* Champions Deck site Worker (v7 rebuild, 2026-12-05).
   The site is still static files (index, mobile, meta, about, privacy...), served by Cloudflare's
   asset handler for free; this script runs first only for /api/* and the page addresses (wrangler.jsonc).

   /api/fetch?u=<url>  A caching relay for the public Pokémon data sites the apps read. It replaces
                       the public CORS relays (cors.eu.org, allorigins, wsrv.nl): only the hosts below,
                       GET only, cached at Cloudflare's edge, so every visitor shares one download and
                       the sources see far fewer requests. For the few "index" lists, the last good
                       copy is also kept in KV and served when the source is down.
   /mcp                The Claude connector: read-only game data, calc, team check and meta (mcp/server.js).
   /api/health         What this Worker is and when the scheduled job last ran.
   scheduled (cron)    Hourly: refresh those index lists into KV, so Meta sees a new regulation's
                       events even when a source is slow. Writes stay far under the free 1,000 a day. */

import { handleMcp } from './mcp/server.js';

const HOSTS = {
  // host: seconds a copy stays fresh at the edge
  'play.limitlesstcg.com': 1800,
  'standings.limitlessvgc.com': 3600,
  'victoryroad.pro': 3600,
  'championsbattledata.com': 3600,
  'pkmn.github.io': 21600,
  'replay.pokemonshowdown.com': 21600,
  'play.pokemonshowdown.com': 604800,   // sprites and data files
  'raw.githubusercontent.com': 604800,  // PokeAPI sprites
};
/* Lists worth keeping a last-good copy of (small, change often, everything else hangs off them). */
const KEEP = [
  /^https:\/\/play\.limitlesstcg\.com\/api\/tournaments\?game=VGC&limit=20$/,
  /^https:\/\/play\.limitlesstcg\.com\/api\/tournaments\?game=VGC&format=M-[A-Z]&limit=100&page=1$/,
  /^https:\/\/championsbattledata\.com\/data\/pokemon-index\.json$/,
  /^https:\/\/pkmn\.github\.io\/smogon\/data\/stats\/index\.json$/,
];
const PREFETCH = [
  'https://play.limitlesstcg.com/api/tournaments?game=VGC&limit=20',
  'https://championsbattledata.com/data/pokemon-index.json',
  'https://pkmn.github.io/smogon/data/stats/index.json',
];
const UA = 'ChampionsDeck/7 (+https://champions-deck.com/about)';

/* 2026-12-21 (hardening review): every /api answer is data, never a page. sandbox + nosniff mean a relayed HTML page opened
   directly can't run scripts as this site (it could otherwise read the apps' storage); fetch() in the apps is unaffected. */
const cors = h => { h.set('Access-Control-Allow-Origin', '*'); h.set('Access-Control-Expose-Headers', 'X-Relay'); h.set('X-Robots-Tag', 'noindex');
  h.set('X-Content-Type-Options', 'nosniff'); h.set('Content-Security-Policy', "sandbox; default-src 'none'"); return h; };   /* 2026-12-17: /api answers are not pages; keeps them out of Search Console */
const say = (status, msg) => new Response(msg, { status, headers: cors(new Headers({ 'content-type': 'text/plain; charset=utf-8' })) });

async function relay(request, env, ctx) {
  const target = new URL(request.url).searchParams.get('u') || '';
  let url;
  try { url = new URL(target); } catch { return say(400, 'u must be a full URL'); }
  if (url.protocol !== 'https:' || !(url.host in HOSTS)) return say(403, 'not an allowed source: ' + url.host);
  /* 2026-12-21: GitHub raw is anyone's files; the apps only read PokeAPI's sprites there */
  if (url.host === 'raw.githubusercontent.com' && !url.pathname.startsWith('/PokeAPI/sprites/')) return say(403, 'not an allowed path');
  if (url.username || url.password) return say(400, 'no credentials in u');
  const ttl = HOSTS[url.host];
  const cache = caches.default;
  const key = new Request('https://relay.cache/' + url.href);
  const hit = await cache.match(key);
  /* 2026-12-05: the cached copy was stored without the CORS header, so a hit failed for any other origin (dev site, tests) */
  if (hit) { const r = new Response(hit.body, hit); cors(r.headers); r.headers.set('X-Relay', 'cache'); return r; }

  const keep = KEEP.some(re => re.test(url.href));
  let res;
  try {
    res = await fetch(url.href, { headers: { 'user-agent': UA, accept: request.headers.get('accept') || '*/*' }, cf: { cacheTtl: ttl } });
  } catch (e) { res = null; }
  /* 2026-12-21: nothing the apps read is near this size; refuse instead of buffering it */
  if (res && res.ok && +(res.headers.get('content-length') || 0) > 25e6) return say(413, 'too large');
  if (res && res.ok) {
    const body = await res.arrayBuffer();
    const headers = cors(new Headers({ 'content-type': res.headers.get('content-type') || 'application/octet-stream',
      'cache-control': `public, max-age=${Math.min(ttl, 3600)}`, 'X-Relay': 'fresh' }));
    const out = new Response(body, { status: 200, headers });
    ctx.waitUntil(cache.put(key, new Response(body, { headers: new Headers({ 'content-type': headers.get('content-type'), 'cache-control': `public, max-age=${ttl}` }) })));
    if (keep && env.KEEP && body.byteLength < 5e6) ctx.waitUntil(env.KEEP.put(url.href, body, { metadata: { type: headers.get('content-type'), at: Date.now() } }).catch(() => {}));
    return out;
  }
  /* the source failed: the last good copy, if there is one */
  if (keep && env.KEEP) {
    const { value, metadata } = await env.KEEP.getWithMetadata(url.href, 'arrayBuffer');
    if (value) return new Response(value, { status: 200, headers: cors(new Headers({ 'content-type': (metadata && metadata.type) || 'application/json',
      'X-Relay': 'kept ' + new Date((metadata && metadata.at) || 0).toISOString(), 'cache-control': 'public, max-age=300' })) });
  }
  return say(res ? res.status : 502, 'source failed: ' + url.host + (res ? ' ' + res.status : ''));
}

/* 2026-12-12: one address for the site. The old workers.dev address, www.champions-deck.com and plain http
   send pages to https://champions-deck.com with the same path (301). /api/* is answered wherever it is asked, so
   older copies of the apps keep working. Escape hatch: ?stay=1 opens the page where it is (browser data is kept
   per address). Only the page addresses run this script first (wrangler.jsonc run_worker_first), so pictures,
   data files and scripts stay static and free. */
const HOME = 'champions-deck.com';
function forward(url, env) {
  if (env.DEV_KEY || url.pathname.startsWith('/api/') || url.pathname === '/mcp' || url.searchParams.has('stay')) return null;
  const h = url.hostname;
  const moved = h.endsWith('.workers.dev') || h === 'www.' + HOME || (h === HOME && url.protocol === 'http:');
  return moved ? Response.redirect('https://' + HOME + url.pathname + url.search, 301) : null;
}

/* 2026-12-21 (hardening review, plans/site-hardening-2026-12-21.md): the page addresses' answers get the security headers
   and a canonical address as a Link header (Google reads it like the <link> tag), so copies such as ?stay=1 and
   /extract/app count as the one page. /extract/app is the app screen behind /extract/: never a search result. */
const MOVED = { '/desktop': '/', '/index.html': '/', '/mobile.html': '/mobile', '/meta.html': '/meta', '/home.html': '/home',
  '/about.html': '/about', '/privacy.html': '/privacy', '/extract': '/extract/', '/extract/index.html': '/extract/', '/extract/app.html': '/extract/app' };
const CANON = { '/': '/', '/mobile': '/mobile', '/meta': '/meta', '/home': '/home', '/about': '/about', '/privacy': '/privacy',
  '/extract/': '/extract/', '/extract/app': '/extract/' };
const SECURITY = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};
function page(res, pathname, env) {
  if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) if (!(env.DEV_KEY && k === 'Strict-Transport-Security')) out.headers.set(k, v);
  const c = CANON[pathname];
  if (c && !env.DEV_KEY) out.headers.set('Link', `<https://${HOME}${c}>; rel="canonical"`);
  if (pathname === '/extract/app') out.headers.set('X-Robots-Tag', 'noindex');
  /* Not no-transform (tried 2026-12-21 to stop Cloudflare injecting its Web Analytics snippet): it also stops
     Cloudflare compressing the page, and the Deck went from 4.9 to 8.8 MB. The snippet is switched off in the dashboard. */
  return out;
}

/* A private test copy (DEV_KEY set as a Worker secret on that copy only; prod has none, so this does nothing
   there). Open it once as /?key=<DEV_KEY>: that sets a cookie for a year and drops the key from the address.
   Anyone without the cookie gets a plain 404. */
function gate(request, url, env) {
  const k = env.DEV_KEY;
  if (!k) return null;
  const cookies = (request.headers.get('cookie') || '').split(/;\s*/);
  if (cookies.includes('cdk=' + k)) return null;
  if (url.searchParams.get('key') === k) {
    url.searchParams.delete('key');
    return new Response(null, { status: 302, headers: { Location: url.pathname + url.search,
      'Set-Cookie': `cdk=${k}; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax` } });
  }
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain', 'X-Robots-Tag': 'noindex' } });
}

export default {
  async fetch(request, env, ctx) {
    const url0 = new URL(request.url);
    const g = gate(request, url0, env); if (g) return g;
    const fw = forward(url0, env); if (fw) return fw;
    const { pathname } = url0;
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(new Headers({ 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*' })) });
    /* 2026-12-16: the Claude connector (read-only MCP server, mcp/server.js) */
    if (pathname === '/mcp') return handleMcp(request);
    if (pathname === '/api/fetch' && request.method === 'GET') return relay(request, env, ctx);
    if (pathname === '/api/health') {
      const last = env.KEEP ? await env.KEEP.get('_cron') : null;
      return new Response(JSON.stringify({ worker: 'champions-deck', relayHosts: Object.keys(HOSTS), lastCron: last }), { headers: cors(new Headers({ 'content-type': 'application/json' })) });
    }
    if (pathname.startsWith('/api/')) return say(404, 'no such api');
    /* 2026-12-21: old and file-style page addresses move for good (301; the asset handler's own answer is a temporary 307),
       and /desktop (the phone app's link to the desktop) is the Deck */
    const to = MOVED[pathname];
    if (to) return Response.redirect(new URL(to + url0.search, url0).href, 301);
    return page(await env.ASSETS.fetch(request), pathname, env);
  },
  async scheduled(event, env, ctx) {
    const done = [];
    for (const u of PREFETCH) {
      try {
        const r = await fetch(u, { headers: { 'user-agent': UA } });
        if (!r.ok) { done.push(u + ' ' + r.status); continue; }
        const body = await r.arrayBuffer();
        await env.KEEP.put(u, body, { metadata: { type: r.headers.get('content-type') || 'application/json', at: Date.now() } });
        done.push(u + ' ok');
        /* the current regulation's first event page, named by the newest events */
        if (u.includes('limit=20')) {
          const fmts = JSON.parse(new TextDecoder().decode(body)).map(x => x.format).filter(f => /^M-[A-Z]$/.test(f || ''));
          if (fmts[0]) {
            const p = `https://play.limitlesstcg.com/api/tournaments?game=VGC&format=${fmts[0]}&limit=100&page=1`;
            const r2 = await fetch(p, { headers: { 'user-agent': UA } });
            if (r2.ok) { await env.KEEP.put(p, await r2.arrayBuffer(), { metadata: { type: 'application/json', at: Date.now() } }); done.push(p + ' ok'); }
          }
        }
      } catch (e) { done.push(u + ' ' + e.message); }
    }
    await env.KEEP.put('_cron', JSON.stringify({ at: new Date().toISOString(), done }));
  },
};
