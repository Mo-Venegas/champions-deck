#!/usr/bin/env node
/* Champions Deck source build (REBUILD.md, phase 4/5: refactor in place, not a rewrite).
   The shipped single-file apps are assembled from:
     source/<app>/shell.html     everything else, with /*@@name@@*​/ placeholders
     source/<app>/data/*.json    the data blobs (written by pack/to-v6.mjs from the data pack)
     ../shared/*.js              modules every app must carry byte for byte (CDDrive, CDEnv)
     ../meta-analyzer/source/js/extract.js   CDExtract's source (Meta owns it)
     ../pack/calc/<bundle>       the @smogon/calc bundle
   node build.mjs <desktop|mobile> --out <file.html>
   node build.mjs split <desktop|mobile> <shipped.html>   (one-time: makes the source from a shipped file)
   A build of the split must equal the shipped file byte for byte; `split` checks that before writing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const SHARED = path.join(ROOT, 'shared');
const EXTRACT = path.join(ROOT, 'meta-analyzer', 'source', 'js', 'extract.js');
const CALC_DIR = path.join(ROOT, 'pack', 'calc');

const read = f => fs.readFileSync(f, 'utf8');
function jsonEnd(t, s) {
  let depth = 0, str = false, esc = false;
  for (let i = s; i < t.length; i++) {
    const c = t[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return i + 1; }
  }
  throw new Error('unterminated JSON at ' + s);
}

/* What is cut out of each app, and how to find it. Order doesn't matter; each is found once. */
const BLOBS = {
  desktop: ['__ROSTER__', '__USAGE__', '__USAGE_META__', '__FLAGS__', '__MOVES__', '__ITEMS__', '__ABILITIES__',
    '__DEX__', '__ORIGINS__', '__MEGASTONES__', '__CHAMP_MOVES__', '__SPRITES__', '__LEARNSETS__', '__SD_LEARNSETS__'].map(n => ({ name: n, marker: `window.${n}=` })),
  mobile: [{ name: 'DATA', marker: 'const DATA=' }, { name: 'MEGA_STONE', marker: 'const MEGA_STONE=' }],
};
const MODULES = {
  CDDrive: t => { const a = t.indexOf('const CDDrive=(()=>{'); const r = t.indexOf('  return {on,setOn,', a); const e = t.indexOf('})();', r) + 5; return [a, e]; },
  CDEnv: t => { const a = t.indexOf('const CDEnv=(()=>{'); const e = t.indexOf('})();', a) + 5; return [a, e]; },
};

function regions(app, t) {
  const out = [];
  for (const b of BLOBS[app]) {
    const at = t.indexOf(b.marker);
    if (at < 0) throw new Error(`${app}: no ${b.marker}`);
    let s = at + b.marker.length;
    out.push({ kind: 'data', name: b.name, s, e: jsonEnd(t, s) });
  }
  for (const [name, find] of Object.entries(MODULES)) {
    const [s, e] = find(t);
    if (s < 0 || e < s) throw new Error(`${app}: no ${name}`);
    out.push({ kind: 'shared', name, s, e });
  }
  const ex = read(EXTRACT).trim(), xs = t.indexOf(ex);
  if (xs >= 0) out.push({ kind: 'extract', name: 'CDExtract', s: xs, e: xs + ex.length });
  const calc = t.indexOf('/* @smogon/calc master');
  if (calc >= 0) {
    const s = t.indexOf('*/', calc) + 2 + 1; // after the comment and its newline
    const e = t.lastIndexOf('\n', t.indexOf('</script>', s));
    out.push({ kind: 'calc', name: 'calc', s, e });
  }
  return out.sort((a, b) => a.s - b.s);
}

function split(app, shipped) {
  const t = read(shipped);
  const rs = regions(app, t);
  const dir = path.join(HERE, app);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.mkdirSync(SHARED, { recursive: true });
  let shell = '', at = 0;
  const calcFiles = fs.existsSync(CALC_DIR) ? fs.readdirSync(CALC_DIR).filter(f => f.endsWith('.min.js')) : [];
  for (const r of rs) {
    const body = t.slice(r.s, r.e);
    shell += t.slice(at, r.s) + `/*@@${r.kind}:${r.name}@@*/`;
    at = r.e;
    if (r.kind === 'data') fs.writeFileSync(path.join(dir, 'data', r.name + '.json'), body);
    if (r.kind === 'shared') {
      const f = path.join(SHARED, r.name + '.js');
      if (fs.existsSync(f) && read(f) !== body) throw new Error(`${r.name} differs from shared/${r.name}.js: the apps have drifted`);
      fs.writeFileSync(f, body);
    }
    if (r.kind === 'calc') {
      const hit = calcFiles.find(f => read(path.join(CALC_DIR, f)).trim() === body.trim());
      if (!hit) throw new Error('calc bundle not found in pack/calc');
      fs.writeFileSync(path.join(dir, 'calc.txt'), hit + '\n');
    }
  }
  shell += t.slice(at);
  fs.writeFileSync(path.join(dir, 'shell.html'), shell);
  const rebuilt = build(app);
  if (rebuilt !== t) throw new Error('split does not rebuild byte for byte');
  console.log(`${app}: split ${rs.length} regions from ${path.basename(shipped)}; rebuild is byte-identical`);
}

function build(app) {
  const dir = path.join(HERE, app);
  let shell = read(path.join(dir, 'shell.html'));
  return shell.replace(/\/\*@@(data|shared|extract|calc):([A-Za-z_]+)@@\*\//g, (m, kind, name) => {
    if (kind === 'data') return read(path.join(dir, 'data', name + '.json'));
    if (kind === 'shared') return read(path.join(SHARED, name + '.js'));
    if (kind === 'extract') return read(EXTRACT).trim();
    if (kind === 'calc') {
      const f = read(path.join(dir, 'calc.txt')).trim();
      const js = read(path.join(CALC_DIR, f));
      return js.trim();
    }
    return m;
  });
}

const [cmd, a1, a2] = process.argv.slice(2);
if (cmd === 'split') split(a1, a2);
else if (cmd === 'desktop' || cmd === 'mobile') {
  const i = process.argv.indexOf('--out');
  const out = i > 0 ? process.argv[i + 1] : null;
  const html = build(cmd);
  if (!out) { process.stdout.write(html); }
  else { fs.writeFileSync(out, html); console.log(`built ${cmd} -> ${out} (${(html.length / 1048576).toFixed(2)} MB)`); }
} else {
  console.error('node build.mjs <desktop|mobile> --out <file> | node build.mjs split <desktop|mobile> <shipped.html>');
  process.exit(1);
}
