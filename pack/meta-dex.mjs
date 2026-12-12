#!/usr/bin/env node
/* Bakes Champions Meta's Pokémon data from a Deck file, the way Meta's own "Load Champions Deck file"
   does (mxDexFromDeck from meta-analyzer/source/js/sources.js, run in Node; checked 2026-12-04 to
   reproduce Meta 2.2.3's baked dex from Deck 5.9.2 exactly, timestamp aside), then builds Meta.
   node pack/meta-dex.mjs --deck <champions_deck_vX.html> --version X.Y.Z
   Bump APP_VERSION in meta-analyzer/source/js/app.js to the same version first. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const META = path.join(HERE, '..', 'meta-analyzer');
const a = process.argv.slice(2), opt = k => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; };
const deck = opt('--deck'), ver = opt('--version');
if (!deck || !ver) { console.error('give --deck and --version'); process.exit(1); }
const src = fs.readFileSync(path.join(META, 'source', 'js', 'sources.js'), 'utf8');
const s = src.indexOf('function mxDexFromDeck'); let d = 0, i = src.indexOf('{', s);
for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && !--d) break; }
const ctx = vm.createContext({ console });
vm.runInContext("const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');" + src.slice(s, i + 1) + ';this.f=mxDexFromDeck;', ctx);
const dex = JSON.stringify(ctx.f(fs.readFileSync(deck, 'utf8'), path.basename(deck)));
/* newest Meta file supplies everything else in the data block */
const v = f => (f.match(/v(\d+)_(\d+)_(\d+)/) || []).slice(1).map(Number);
const newest = fs.readdirSync(META).filter(f => /^champions_meta_v\d+_\d+_\d+\.html$/.test(f))
  .sort((x, y) => { const p = v(x), q = v(y); return p[0] - q[0] || p[1] - q[1] || p[2] - q[2]; }).pop();
const t = fs.readFileSync(path.join(META, newest), 'utf8');
const m = 'window.__MX_DEX__'; let st = t.indexOf(m) + m.length; while (/[\s=]/.test(t[st])) st++;
let dep = 0, j = st, str = false, esc = false;
for (; j < t.length; j++) { const c = t[j]; if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
  if (c === '"') str = true; else if (c === '{' || c === '[') dep++; else if (c === '}' || c === ']') { if (!--dep) break; } }
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'metadex-')), 'data.html');
fs.writeFileSync(tmp, t.slice(0, st) + dex + t.slice(j + 1));
const out = path.join(META, `champions_meta_v${ver.replace(/\./g, '_')}.html`);
if (fs.existsSync(out) && !a.includes('--out')) { console.error(path.basename(out) + ' exists: never rebuild a shipped file; bump the version'); process.exit(1); }
const target = opt('--out') || out;
execFileSync(process.execPath, ['build.mjs', '--out', target, '--data', tmp], { cwd: path.join(META, 'source'), stdio: 'inherit' });
