'use strict';
/* The app's core (parser, match model, exports) for use in Node: the same files the page
   runs, loaded once, with the Pokémon data from app/data/lexicon.json. */
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app');
let CME = null;
function core() {
  if (CME) return CME;
  for (const f of ['util', 'lexicon', 'messages', 'model', 'export', 'reads', 'transfer', 'showdown', 'showdown-import']) require(path.join(APP, 'js/core', f + '.js'));
  CME = globalThis.CME;
  try { CME.lexicon = new CME.Lexicon(JSON.parse(fs.readFileSync(path.join(APP, 'data/lexicon.json'), 'utf8'))); } catch { }
  return CME;
}

/* One saved game re-derived from what was read: messages re-merged from every stored OCR
   read (unless lines were corrected by hand), then the whole game rebuilt with the current
   parser and model. Corrections made on the game page (overrides) are laid back on top. */
function rebuild(m) {
  const C = core();
  const builder = new C.MatchBuilder(C.lexicon);
  const raw = m.raw || {};
  if (Array.isArray(raw.reads) && raw.reads.length && !(raw.messages || []).some(x => x.edited || x.deleted)) {
    raw.messages = C.mergeReads(raw.reads, builder.parser);
  }
  const nm = builder.fromRaw(raw, { you: m.you.preview, opp: m.opp.preview }, m, m.overrides);
  for (const k of ['frames', 'createdAt', 'extraction', 'savedAt']) if (m[k] != null) nm[k] = m[k];
  return nm;
}

module.exports = { core, rebuild };
