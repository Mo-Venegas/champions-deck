/* ===== Reading each source (pure functions: text or JSON in, records out) =====
   The network side is in sync.js. Kept pure so the self-check can run them on fixed inputs. */

/* ---- official events: standings.limitlessvgc.com embeds its data as JSON in each page ----
   a script element of type application/json with data-url=".../vgc/standings?..." holding {"body":"..."}. */
function mxParseEmbedded(html) {
  const out = {};
  const re = /data-url="([^"]+)">([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(String(html)))) {
    try {
      const key = m[1].replace(/&amp;/g, '&').replace(/^.*\/vgc\//, '').split('?')[0];
      const body = JSON.parse(JSON.parse(m[2]).body);
      if (body && body.ok) out[key] = body.message;
    } catch (e) { /* one bad block does not stop the rest */ }
  }
  return out;
}
const MX_OFFICIAL_KIND = { regional: 'Regional Championship', international: 'International Championship', worlds: 'World Championship', special: 'Special Event' };
/* The event list (home page): [{id, type, city, date, utc_start, completed}] -> event shells. */
function mxOfficialEvents(list) {
  return (list || []).map(e => {
    const id = String(e.id).padStart(4, '0');
    const start = Date.parse(String(e.utc_start || '').replace(' ', 'T') + 'Z');
    return { id, kind: e.type || 'official', name: (MX_OFFICIAL_KIND[e.type] || 'Championship') + ' ' + (e.city || ''), country: e.country || '', dateText: e.date || '', start, completed: !!e.completed };
  }).filter(e => !isNaN(e.start));
}
/* One event from its standings, team lists and pairings (all JSON). Player keys are the
   four-digit ids the site uses in its URLs, the same as the HTML reader used before. */
function mxNormOfficialJson(ev0, info, standings, lists, pairingsByRound, R) {
  const evId = 'vgc:' + ev0.id;
  const pid = x => String(x).padStart(4, '0');
  const ev = {
    id: evId, src: 'vgc', name: ev0.name, date: new Date(ev0.start).toISOString(), players: (info && info.players) || null,
    kind: ev0.kind, fmt: mxRegAt(ev0.start), rounds: (info && info.round) || 0,
    cut: standings.filter(s => s.topcut).length, day2: standings.filter(s => s.day2).length,
    url: 'https://standings.limitlessvgc.com/' + ev0.id + '/standings', final: ev0.completed ? 1 : 0,
  };
  const teams = [], byPid = {};
  for (const s of standings) {
    const list = lists[pid(s.tp_id)];
    let mons, open = 1;
    if (list && list.length) mons = list.map(d => mxMon(R, d.id || d.name, d.item, d.ability, d.nature, d.moves));
    else if (s.team) { mons = String(s.team).split(',').map(x => mxMon(R, x, '', '', '', [])); open = 0; }
    else continue;
    const id = evId + ':' + pid(s.tp_id);
    teams.push({ id, ev: evId, pl: s.placement || null, pn: s.name, cc: s.country || '', w: s.wins || 0, l: s.losses || 0, t: s.ties || 0, cut: s.topcut ? 1 : 0, day2: s.day2 ? 1 : 0, open, mons });
    byPid[s.tp_id] = id;
  }
  const matches = [];
  for (const [r, rows] of Object.entries(pairingsByRound)) for (const p of rows || []) {
    const a = byPid[p.player1], b = byPid[p.player2];
    if (!a || !b) continue;
    matches.push({ ev: evId, r: +r, ph: 1, a, b, w: p.winner === p.player1 ? 1 : p.winner === p.player2 ? 2 : 0 });
  }
  return { event: ev, teams, matches };
}

/* ---- Victory Road's replica teams page: the current regulation's tables only ---- */
function mxParseVR(html, reg) {
  const h = String(html);
  const text = s => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&#8217;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const start = h.search(new RegExp('Regulation Set ' + reg.replace('-', '\\-') + '\\s*<'));
  if (start < 0) return [];
  const endRel = h.slice(start).search(/>\s*Past formats\s*</);
  const part = h.slice(start, endRel > 0 ? start + endRel : undefined);
  const out = [];
  let section = '', m;
  const re = /<h3[^>]*>([\s\S]*?)<\/h3>|<tr>([\s\S]*?)<\/tr>/g;
  while ((m = re.exec(part))) {
    if (m[1]) { section = text(m[1]); continue; }
    const tds = [...m[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => x[1]);
    if (tds.length < 5) continue;
    const mons = [...tds[3].matchAll(/title="([^"]+)"/g)].map(x => x[1]);
    if (mons.length < 4) continue;
    const result = text(tds[2]);
    /* The ladder table still carries Scarlet/Violet rows ("29 Jan 2023"). */
    const yr = +(result.match(/\b(20\d\d)\b/) || [])[1];
    if (yr && yr < 2026) continue;
    out.push({
      section, country: (tds[0].match(/title="([^"]+)"/) || [])[1] || '', player: text(tds[1]), result,
      eventUrl: (tds[2].match(/href="([^"]+)"/) || [])[1] || '', mons, code: text(tds[4]).replace(/\s+/g, ''),
      paste: (tds[5] && (tds[5].match(/href="([^"]+)"/) || [])[1]) || '',
    });
  }
  return out;
}
/* "Garchomp Mega Z" -> garchompmegaz; "Indeedee F" -> indeedeef. */
function mxVrIds(names, R) {
  return names.map(n => R.megaByName(n.replace(/ Mega( [XYZ])?$/, '-Mega$1').replace(/ /g, '-')) || R.resolve(n.replace(/ Mega( [XYZ])?$/, '')));
}

/* ---- Smogon usage through pkmn.github.io (the same files, mirrored with CORS) ----
   Fractions per species; usage.weighted is the share of teams at the top cutoff. */
function mxCompactPkmn(j, R) {
  const top = (o, n, mapKey) => Object.entries(o || {}).map(([k, v]) => [mapKey ? mapKey(k) : k, +(100 * v).toFixed(1)]).filter(x => x[1] >= .5 && x[0] && toId(x[0]) !== 'nothing').sort((a, b) => b[1] - a[1]).slice(0, n);
  const mons = {};
  for (const [name, d] of Object.entries(j.pokemon || {})) {
    const u = d.usage && d.usage.weighted || 0;
    if (u < .002) continue;
    const id = R.megaByName(name) || R.resolve(name);
    mons[id] = {
      usage: +(100 * u).toFixed(2), lead: d.lead ? +(100 * d.lead.weighted).toFixed(2) : null,
      moves: top(d.moves, 14, toId), items: top(d.items, 8, toId), abilities: top(d.abilities, 3),
      spreads: top(d.spreads, 5), mates: top(d.teammates, 14, n => R.megaByName(n) || R.resolve(n)),
    };
  }
  return { battles: j.battles || 0, mons };
}

/* ---- championsbattledata: one species, one format, with its day-by-day position ---- */
const MX_CBD_CATS = { move: 'moves', held_item: 'items', ability: 'abilities', stat_alignment: 'natures', teammate: 'mates', stat_points: 'spreads' };
function mxCbdSpecies(j) {
  const daily = (j.daily || []).filter(d => d.rows && d.rows.length);
  if (!daily.length) return null;
  const today = daily[0];
  const out = { rank: today.rows[0].column_position || null, date: today.date, moves: [], items: [], abilities: [], natures: [], mates: [], spreads: [], trend: [] };
  for (const r of today.rows) {
    const k = MX_CBD_CATS[r.category];
    if (!k) continue;
    const pct = r.percentage_value != null ? r.percentage_value : (parseFloat(r.percentage) || null);
    if (k === 'spreads') out.spreads.push([[r.hp_points, r.attack_points, r.defense_points, r.sp_atk_points, r.sp_def_points, r.speed_points].map(x => +x || 0), pct]);
    else if (k === 'mates') out.mates.push(r.name);
    else out[k].push([r.name, pct]);
  }
  for (const d of daily.slice().reverse()) {
    const p = d.rows[0] && d.rows[0].column_position;
    const [dd, mm, yy] = String(d.date).split('_');
    if (p) out.trend.push([`${yy}-${mm}-${dd}`, p]);
  }
  return out;
}

/* ---- Showdown replay log: team preview, leads, the four brought, the Mega, the winner ---- */
function mxParseReplayLog(log) {
  const sides = { p1: { name: '', rating: null, team: [], brought: [], leads: [], mega: null, moves: {} }, p2: { name: '', rating: null, team: [], brought: [], leads: [], mega: null, moves: {} } };
  const nick = {};
  const species = d => String(d || '').split(',')[0].trim();
  let turn = 0, winner = null;
  for (const line of String(log).split('\n')) {
    const p = line.split('|'), tag = p[1];
    if (tag === 'player' && sides[p[2]] && p[3]) { sides[p[2]].name = p[3]; if (p[5]) sides[p[2]].rating = +p[5] || null; }
    else if (tag === 'poke' && sides[p[2]]) sides[p[2]].team.push(species(p[3]).replace(/-\*$/, ''));
    else if (tag === 'turn') turn = +p[2];
    else if ((tag === 'switch' || tag === 'drag') && p[2]) {
      const side = p[2].slice(0, 2), sp = species(p[3]);
      if (!sides[side]) continue;
      nick[p[2].replace(/^(p\d)[ab]:/, '$1:')] = sp;
      if (!sides[side].brought.includes(sp)) sides[side].brought.push(sp);
      if (turn === 0 && sides[side].leads.length < 2) sides[side].leads.push(sp);
    } else if (tag === 'detailschange' && p[2] && /-Mega/.test(p[3] || '')) {
      const side = p[2].slice(0, 2);
      if (sides[side]) sides[side].mega = species(p[3]);
      nick[p[2].replace(/^(p\d)[ab]:/, '$1:')] = species(p[3]);
    } else if (tag === 'move' && p[2] && p[3]) {
      const side = p[2].slice(0, 2), sp = nick[p[2].replace(/^(p\d)[ab]:/, '$1:')];
      if (sides[side] && sp && !/\[from\]/.test(line)) {
        const base = sp.replace(/-Mega(-[XYZ])?$/, '');
        (sides[side].moves[base] = sides[side].moves[base] || []);
        if (!sides[side].moves[base].includes(p[3])) sides[side].moves[base].push(p[3]);
      }
    } else if (tag === 'win') winner = p[2];
  }
  return { sides, winner: winner == null ? 0 : winner === sides.p1.name ? 1 : winner === sides.p2.name ? 2 : 0, turns: turn };
}

/* ---- Pokémon data from a Champions Deck build (same rules as Match Extract's lexicon) ----
   Champions Deck carries the roster, legality, Mega stats, moves, items, abilities, learnsets,
   move flags and sprite fixes. Reading them from its file keeps species ids identical across
   the apps, and lets a new regulation arrive by loading a newer Champions Deck file. */
function mxDexFromDeck(html, fileName) {
  const literalAt = (text, start) => {
    const open = text[start];
    if (open !== '{' && open !== '[') throw new Error('not a literal at ' + start);
    let depth = 0;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (c === '"' || c === "'" || c === '`') { for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++; continue; }
      if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; continue; }
      if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); continue; }
      if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') { depth--; if (depth === 0) return text.slice(start, i + 1); }
    }
    throw new Error('unbalanced literal at ' + start);
  };
  const grab = (marker, js, optional) => {
    const at = html.indexOf(marker);
    if (at < 0) { if (optional) return null; throw new Error('this is not a Champions Deck file (missing ' + marker + ')'); }
    let s = at + marker.length;
    while (/\s/.test(html[s])) s++;
    const lit = literalAt(html, s);
    /* JS literals (single quotes) are object/array literals from the user's own Champions Deck
       file; Function evaluates the literal only, never the file. */
    return js ? Function('"use strict";return (' + lit + ')')() : JSON.parse(lit);
  };
  const ROSTER = grab('window.__ROSTER__='), DEX = grab('window.__DEX__='), MOVES = grab('window.__MOVES__='), ITEMS = grab('window.__ITEMS__='), ABIL = grab('window.__ABILITIES__='), STONES = grab('window.__MEGASTONES__='), LEARN = grab('window.__LEARNSETS__=');
  const MC = grab('const CHAMPIONS_MC=', true, true) || [], EXTRA = grab('const CHAMPIONS_EXTRA=', true, true) || {}, ZMEGAS = grab('const CHAMPIONS_Z_MEGAS=', true, true) || [];
  const NOT_IN = grab('const CHAMPIONS_NOT_IN_GAME=', true, true) || {}, TRANSFORM = grab('const CHAMPIONS_TRANSFORM=', true, true) || {};
  const FLAGS = grab('const MOVE_FLAGS=', false, true) || {};
  const alias = grab('const SD_FILE_ALIAS=', true, true) || {}, noGen5 = grab('const SD_NO_GEN5=', true, true) || {}, pixel = grab('const POKEAPI_PIXEL=', true, true) || {};
  const ver = (String(fileName || '').match(/v(\d+(?:_\d+)*)/) || [])[1];
  const byId = new Map();
  for (const r of ROSTER) byId.set(r.id, r);
  for (const z of ZMEGAS) if (!byId.has(z.id)) byId.set(z.id, { ...z, mg: 1, championsLegal: true });
  const legal = new Set();
  for (const r of byId.values()) if (r.championsLegal) legal.add(r.id);
  for (const k of Object.keys(EXTRA)) legal.add(k);
  for (const k of MC) legal.add(k);
  for (const z of ZMEGAS) legal.add(z.id);
  for (const k of Object.keys(NOT_IN)) legal.delete(k);
  const statsOf = d => d && d.baseStats ? ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].map(k => d.baseStats[k]) : null;
  const fromDex = id => {
    const d = DEX[id]; if (!d) return null;
    const bs = d.baseSpecies || d.name.split('-')[0];
    const fo = d.forme || (d.name.includes('-') && !d.baseSpecies ? d.name.slice(d.name.indexOf('-') + 1) : '');
    return { id, num: d.num, name: d.name, bs, fo, t: d.types, s: statsOf(d), ab: Object.values(d.abilities || {}), mg: /mega/i.test(fo) ? 1 : 0, championsLegal: true };
  };
  for (const id of [...legal]) if (!byId.has(id)) { const r = fromDex(id); if (r) byId.set(id, r); }
  for (const r of [...byId.values()]) if (r.mg) { const b = toId(r.bs); if (!byId.has(b)) { const d = fromDex(b); if (d) { byId.set(b, d); legal.add(b); } } }
  for (const r of byId.values()) if (r.mg && legal.has(toId(r.bs))) legal.add(r.id);
  const stoneToMega = {};
  for (const [megaId, stone] of Object.entries(STONES)) stoneToMega[toId(stone)] = megaId;
  const species = {};
  for (const r of byId.values()) {
    if (!legal.has(r.id)) continue;
    const d = DEX[r.id];
    species[r.id] = { n: r.name, num: r.num, bs: r.bs || r.name, fo: r.fo || '', t: r.t || (d && d.types) || [], s: (r.s && r.s.length === 6) ? r.s : (statsOf(d) || [0, 0, 0, 0, 0, 0]), ab: (r.ab && r.ab.length) ? r.ab : Object.values((d || {}).abilities || {}), mg: r.mg ? 1 : 0, tf: TRANSFORM[r.id] ? 1 : 0, stone: STONES[r.id] || null, w: r.w || (d && d.weightkg) || null };
  }
  const legalMoves = new Set();
  for (const id of Object.keys(species)) for (const key of [id, toId(species[id].bs)]) for (const m of (LEARN[key] || [])) legalMoves.add(m);
  const moves = {};
  for (const id of legalMoves) { const m = MOVES[id]; if (!m || m.isZ || m.isMax) continue; moves[id] = { n: m.name, t: m.type, c: m.category === 'Physical' ? 'P' : m.category === 'Special' ? 'S' : 'X', bp: m.basePower || 0, acc: m.accuracy === true ? 0 : (m.accuracy || 0), pr: m.priority || 0, tg: m.target || 'normal', f: FLAGS[id] || '', d: m.shortDesc || '' }; }
  const items = {};
  for (const [id, it] of Object.entries(ITEMS)) { if (it.isNonstandard && !it.megaStone) continue; items[id] = { n: it.name, d: it.shortDesc || '' }; }
  for (const stone of Object.values(STONES)) { const id = toId(stone); if (!items[id]) items[id] = { n: stone, d: 'Mega Stone.' }; }
  const abilities = {};
  for (const sp of Object.values(species)) for (const a of sp.ab) { const id = toId(a), x = ABIL[id]; abilities[id] = { n: (x && x.name) || a, d: (x && x.shortDesc) || '' }; }
  const learn = {};
  for (const id of Object.keys(species)) { if (species[id].mg) continue; const own = LEARN[id] || LEARN[toId(species[id].bs)] || []; if (own.length) learn[id] = own.filter(m => moves[m]); }
  return { source: { file: fileName || '', builderVersion: ver ? ver.replace(/_/g, '.') : null, builtAt: new Date().toISOString() }, species, stoneToMega, moves, items, abilities, learn, sprite: { alias, noGen5, pokeapiPixel: pixel } };
}


