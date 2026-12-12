// Builds out\Champions-Match-Extract-Setup-<version>.exe (version from ..\package.json).
//   node installer\build.js            build
//   node installer\build.js --install  build, then install it quietly on this PC (an update
//                                      keeps the shortcut choices, settings and games)
// Needs Inno Setup 6 (ISCC.exe) and Node.js on the building PC; the installer brings its own
// copy of this PC's node.exe, so the person installing needs neither.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

const HERE = __dirname, ROOT = path.join(HERE, '..'), STAGE = path.join(HERE, 'stage');
const version = require(path.join(ROOT, 'package.json')).version;

/* What the installed app needs. Not copied: config.json (personal), test/, installer/, and
   the .cmd files (they expect Node.js on the PATH; the .vbs uses the bundled one). */
const TOP = ['app', 'tools', 'server.js', 'package.json', 'README.md', 'Champions Match Extract.vbs'];
/* The browser reads with the LSTM engines only (tesseract.js picks *-lstm.wasm.js) and the
   4.0.0_best_int English data (server.js serves /vendor/lang/ from it). */
const SKIP = [
  /^node_modules[\\/]tesseract\.js-core[\\/]tesseract-core(?:-simd|-relaxedsimd)?\.(?:js|wasm|wasm\.js)$/,
  /^node_modules[\\/]tesseract\.js-core[\\/]tesseract-core(?:-simd|-relaxedsimd)?-lstm\.(?:js|wasm)$/,
  /^node_modules[\\/]@tesseract\.js-data[\\/]eng[\\/]4\.0\.0[\\/]/,
  /^node_modules[\\/]\.package-lock\.json$/,
];

function copy(rel) {
  const src = path.join(ROOT, rel), dst = path.join(STAGE, rel);
  if (SKIP.some(r => r.test(rel))) return;
  const st = fs.statSync(src);
  if (st.isDirectory()) { for (const f of fs.readdirSync(src)) copy(path.join(rel, f)); return; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function iscc() {
  const c = [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe', 'C:\\Program Files\\Inno Setup 6\\ISCC.exe'];
  const f = c.find(p => fs.existsSync(p));
  if (!f) throw new Error('Inno Setup 6 is not installed (winget install JRSoftware.InnoSetup --scope user).');
  return f;
}

fs.rmSync(STAGE, { recursive: true, force: true });
for (const f of TOP) copy(f);
copy('node_modules');
fs.mkdirSync(path.join(STAGE, 'node'), { recursive: true });
fs.copyFileSync(process.execPath, path.join(STAGE, 'node', 'node.exe'));
for (const f of ['tesseract.js', 'tesseract.js-core', 'mp4box', '@tesseract.js-data']) if (!fs.existsSync(path.join(STAGE, 'node_modules', f))) throw new Error('missing node_modules/' + f + ' (run npm install)');
if (!fs.existsSync(path.join(STAGE, 'app', 'data', 'lexicon.json'))) throw new Error('missing app/data/lexicon.json (run update-data.cmd)');

execFileSync(iscc(), ['/Q', `/DAppVersion=${version}`, path.join(HERE, 'setup.iss')], { stdio: 'inherit' });
const exe = path.join(HERE, 'out', `Champions-Match-Extract-Setup-${version}.exe`);
console.log(`Built ${path.relative(ROOT, exe)} (${(fs.statSync(exe).size / 1048576).toFixed(1)} MB), Node.js ${process.version} inside.`);
fs.rmSync(STAGE, { recursive: true, force: true });

if (process.argv.includes('--install')) {
  execFileSync(exe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { stdio: 'inherit' });
  console.log('Installed.');
}
