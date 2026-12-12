// Champions Meta: build the one-file app from these sources.
//
//   node build.mjs --out ..\champions_meta_v1_4_0.html [--data <file.html>]
//
// The app is still one HTML file (the owner: nothing to build or run on his side). This folder is only
// where Claude edits it: shell.html (the page with three slots), app.css, and js/ in order.json's
// order. The data block (Pokémon data and the baked meta snapshot) is taken whole from an
// existing app file, by default the newest champions_meta_v*.html one folder up, because data is
// refreshed in the browser and baked by the app's own "Save a copy", never by a build.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const fail = m => { console.error('STOP: ' + m); process.exit(1); };

const SCRIPT = '<scr' + 'ipt>', END = '</scr' + 'ipt>';
function newest() {
  const re = /^champions_meta_v(\d+)_(\d+)_(\d+)\.html$/;
  const f = readdirSync(APP).map(x => { const m = x.match(re); return m && { x, v: m.slice(1).map(Number) }; }).filter(Boolean)
    .sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2])[0];
  if (!f) fail('no champions_meta_v*.html to take the data from');
  return join(APP, f.x);
}
const dataFrom = opt('data') ? resolve(opt('data')) : newest();
const base = readFileSync(dataFrom, 'utf8');
const d1 = base.indexOf(SCRIPT), d2 = base.indexOf(END, d1);
const data = base.slice(d1 + SCRIPT.length, d2);
if (!data.includes('window.__MX_DEX__')) fail('no data block in ' + dataFrom);

const order = JSON.parse(readFileSync(join(HERE, 'order.json'), 'utf8'));
const mainSrc = '\n' + order.map(f => `/* ======== ${f} ======== */\n` + readFileSync(join(HERE, 'js', f), 'utf8')).join('');
/* 2.2.4: CDDrive and CDEnv live once, in ../../shared/, for all three apps (pokemon/shared). */
const main = mainSrc.replace(/\/\*@@shared:([A-Za-z]+)@@\*\//g, (m, n) => readFileSync(join(HERE, '..', '..', 'shared', n + '.js'), 'utf8'));
if (/<\/?script/i.test(main)) fail('the main block contains a literal script tag; build it from pieces');
const css = '\n' + readFileSync(join(HERE, 'app.css'), 'utf8');
const shell = readFileSync(join(HERE, 'shell.html'), 'utf8');
const html = shell.replace('/*@@CSS@@*/', () => css).replace('/*@@DATA@@*/', () => data).replace('/*@@MAIN@@*/', () => main);

const ver = (main.match(/const APP_VERSION = '([^']+)'/) || [])[1];
const out = opt('out') ? resolve(opt('out')) : fail('say --out <file>');
const fileVer = (out.match(/champions_meta_v(\d+)_(\d+)_(\d+)\.html$/) || []).slice(1).join('.');
if (fileVer && fileVer !== ver) fail(`APP_VERSION ${ver} does not match the file name (${fileVer})`);
writeFileSync(out, html);
console.log(`Built ${out} (${(html.length / 1048576).toFixed(2)} MB), version ${ver}, data from ${dataFrom}`);
