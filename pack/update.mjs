#!/usr/bin/env node
/* A Champions patch in a few commands (REBUILD.md): rebuild the data pack, write it into the apps'
   source data, rebuild the apps.
   node pack/update.mjs [--latest] --desktop-version X.Y.Z --mobile-version X.Y.Z [--reg M-E <fromISO> <toISO>] [--calc <bundle>]
   Then: node tools/check-deck.mjs (or npm run check), read pack/out/report-<version>.md, rebake Meta, deploy. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const SRC = path.join(ROOT, 'champions-deck', 'source');
const a = process.argv.slice(2);
const opt = k => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; };
const dv = opt('--desktop-version'), mv = opt('--mobile-version');
if (!dv || !mv) { console.error('give --desktop-version and --mobile-version'); process.exit(1); }
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
run(process.execPath, [path.join(HERE, 'build.mjs'), ...(a.includes('--latest') ? ['--latest'] : [])]);
run(process.execPath, [path.join(HERE, 'sprites.mjs')]);   // picture sources, fallbacks re-checked
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(require_tmp()), 'cdpatch-'));
function require_tmp() { return process.env.TMPDIR || '/tmp'; }
const vf = v => v.replace(/\./g, '_');
const dIn = path.join(tmp, 'd-in.html'), mIn = path.join(tmp, 'm-in.html');
run(process.execPath, [path.join(SRC, 'build.mjs'), 'desktop', '--out', dIn]);
run(process.execPath, [path.join(SRC, 'build.mjs'), 'mobile', '--out', mIn]);
const dOut = path.join(ROOT, 'champions-deck', `champions_deck_v${vf(dv)}.html`);
const mOut = path.join(ROOT, 'champions-deck', `champions_deck_mobile_v${vf(mv)}.html`);
const extra = [];
const ri = a.indexOf('--reg'); if (ri >= 0) extra.push(...a.slice(ri, ri + 4));
const ci = a.indexOf('--calc'); if (ci >= 0) extra.push('--calc', a[ci + 1]);
run(process.execPath, [path.join(HERE, 'to-v6.mjs'), '--desktop', dIn, '--desktop-out', dOut, '--version', dv,
  '--mobile', mIn, '--mobile-out', mOut, '--mobile-version', mv, '--report', path.join(HERE, 'out', `report-v${dv}.md`), ...extra]);
run(process.execPath, [path.join(SRC, 'build.mjs'), 'split', 'desktop', dOut]);
run(process.execPath, [path.join(SRC, 'build.mjs'), 'split', 'mobile', mOut]);
console.log(`\nDone: ${path.basename(dOut)} and ${path.basename(mOut)}, source updated. Next: npm run check in tools/, read the report, rebake Meta.`);
