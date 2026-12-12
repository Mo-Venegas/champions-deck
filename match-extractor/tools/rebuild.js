/* node tools/rebuild.js <match.json> [--save]
   Re-derives a saved game from the reads stored in it, with the current parser and model, and
   prints the game log. No video needed: use it after a fix to the text side. --save writes the
   rebuilt game back through the running app (the previous version goes to trash/).
   (The app also does this by itself at startup for games built by an older reader.) */
'use strict';
const fs = require('fs');
const { core, rebuild } = require('./core');

const file = process.argv[2];
if (!file) { console.log('usage: node tools/rebuild.js <match.json> [--save]'); process.exit(1); }
const CME = core();
const nm = rebuild(JSON.parse(fs.readFileSync(file, 'utf8')));
process.stdout.write(CME.toText(nm));

if (process.argv.includes('--save')) {
  const cfg = require('./config.js').load();
  fetch(`http://127.0.0.1:${cfg.port}/api/matches/${encodeURIComponent(nm.id)}?fresh=1`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nm),
  }).then(r => r.json()).then(r => console.log('\nsaved:', JSON.stringify(r)), e => console.log('\nsave failed (is the app running?):', e.message));
}
