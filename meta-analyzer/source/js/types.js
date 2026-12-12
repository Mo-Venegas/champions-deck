/* ===== Types, abilities and the interactions between them =====
   mult() is type against type (Champions Deck's). This file adds what a team sheet knows and a
   type chart does not: the battling form's ability and item. Standard Gen 9 rules; anything
   Champions changes would need measuring from real games first. */

/* Defensive ability effects: 0 is an immunity, other numbers multiply. 'se75' is Filter-style
   (super-effective hits x0.75); 'wg' is Wonder Guard (only super-effective hits land). */
const MX_ABILITY_DEF = {
  levitate: { Ground: 0 }, eartheater: { Ground: 0 },
  flashfire: { Fire: 0 }, wellbakedbody: { Fire: 0 },
  waterabsorb: { Water: 0 }, stormdrain: { Water: 0 }, dryskin: { Water: 0, Fire: 1.25 },
  voltabsorb: { Electric: 0 }, lightningrod: { Electric: 0 }, motordrive: { Electric: 0 },
  sapsipper: { Grass: 0 },
  thickfat: { Fire: .5, Ice: .5 }, heatproof: { Fire: .5 }, waterbubble: { Fire: .5 },
  purifyingsalt: { Ghost: .5 }, fluffy: { Fire: 2 },
  filter: 'se75', solidrock: 'se75', prismarmor: 'se75', wonderguard: 'wg',
};
const MX_ITEM_DEF = { airballoon: { Ground: 0 } };
const MX_ATE = { pixilate: 'Fairy', aerilate: 'Flying', refrigerate: 'Ice', galvanize: 'Electric', dragonize: 'Dragon', normalize: 'Normal' };

/* The form a member battles in: its Mega when it holds its own stone (unless asked for base). */
function mxForm(mon, useMega = true) { return (useMega && mon.m) ? mon.m : mon.s; }
function mxTypesOf(id) { const s = MX.dex.species[id]; return s ? s.t : []; }

/* Defensive multiplier for one battling form. abilityIds are toId'd. */
function mxDefMult(atkType, types, abilityIds = [], itemId = '', withAbilities = true) {
  let m = mult(atkType, types);
  if (!withAbilities) return m;
  for (const a of abilityIds) {
    const eff = MX_ABILITY_DEF[a];
    if (!eff) continue;
    if (eff === 'se75') { if (m > 1) m *= .75; }
    else if (eff === 'wg') { if (m <= 1) m = 0; }
    else if (atkType in eff) m *= eff[atkType];
  }
  const ie = MX_ITEM_DEF[itemId];
  if (ie && atkType in ie) m *= ie[atkType];
  return m;
}

/* A member as the type tools see it. A Mega's ability replaces the listed one; the listed one is
   kept as well for setters, but for defence only the battling ability counts. */
function mxBattler(mon, useMega = true) {
  const form = mxForm(mon, useMega);
  const sp = MX.dex.species[form] || {};
  const ab = (useMega && mon.m && sp.ab && sp.ab.length) ? [toId(sp.ab[0])] : [toId(mon.a) || toId((sp.ab || [])[0])];
  return { form, types: sp.t || [], ab: ab.filter(Boolean), it: toId(mon.i), mv: (mon.mv || []).map(toId), mon };
}

/* The type a damaging move really hits with, for this user on this team. */
function mxMoveType(moveId, b, weather) {
  const d = MX.dex.moves[moveId];
  if (!d) return null;
  let t = d.t;
  if (moveId === 'weatherball' && weather) t = { sun: 'Fire', rain: 'Water', sand: 'Rock', snow: 'Ice' }[weather] || t;
  if (t === 'Normal') for (const a of b.ab) if (MX_ATE[a]) t = MX_ATE[a];
  if (b.ab.includes('liquidvoice') && (d.f || '').includes('s')) t = 'Water';
  return t;
}

/* ---- the interaction rules ----
   Each rule tests one battling member. side 'def' is what it is protected from, 'off' what it
   brings, 'punish' what backfires on the opponent. `meta` is the sentence shown beside the share
   of teams that carry it. */
const mxHasAb = (list, b) => b.ab.some(a => list.includes(a));
const MX_INTERACT = [
  { id: 'darkprank', side: 'def', label: 'Prankster-proof', test: b => b.types.includes('Dark'), text: 'Dark type: Prankster status moves fail on it (Taunt, Encore, Thunder Wave, Will-O-Wisp from a Prankster user).', meta: 'teams have a Dark type, so a Prankster Taunt, Encore or Thunder Wave has a target it cannot touch.' },
  { id: 'psyimmune', side: 'def', label: 'Psychic-immune', test: b => b.types.includes('Dark'), text: 'Dark type: immune to Psychic moves, including Expanding Force.', meta: 'teams have a Psychic-immune Dark type.' },
  { id: 'ghostfo', side: 'def', label: 'Fake Out-immune', test: b => b.types.includes('Ghost'), text: 'Ghost type: Fake Out and every Normal and Fighting move miss it (unless the user has Scrappy or Mind\'s Eye). Cannot be trapped.', meta: 'teams have a Ghost type that Fake Out cannot hit.' },
  { id: 'flinch', side: 'def', label: 'Flinch-proof', test: b => mxHasAb(['innerfocus', 'shielddust'], b) || b.it === 'covertcloak', text: 'Inner Focus, Shield Dust or Covert Cloak: Fake Out still hits but does not make it flinch.', meta: 'teams have a flinch-proof member (Inner Focus, Shield Dust, Covert Cloak).' },
  { id: 'intimmune', side: 'def', label: 'Intimidate-proof', test: b => mxHasAb(['innerfocus', 'oblivious', 'owntempo', 'scrappy', 'clearbody', 'whitesmoke', 'fullmetalbody', 'hypercutter', 'mindseye'], b) || b.it === 'clearamulet', text: 'Intimidate does not lower its Attack (Inner Focus, Oblivious, Own Tempo, Scrappy, Clear Body, Hyper Cutter or Clear Amulet).', meta: 'teams have a member Intimidate cannot weaken.' },
  { id: 'intpunish', side: 'punish', label: 'Punishes Intimidate', test: b => mxHasAb(['defiant', 'competitive', 'rattled', 'guarddog', 'mirrorarmor'], b), text: 'Intimidate backfires: Defiant +2 Attack, Competitive +2 Sp. Atk, Guard Dog +1 Attack, Rattled +1 Speed, Mirror Armor sends the drop back.', meta: 'teams punish Intimidate (Defiant, Competitive, Guard Dog, Rattled, Mirror Armor).' },
  { id: 'powder', side: 'def', label: 'Powder-proof', test: b => b.types.includes('Grass') || mxHasAb(['overcoat'], b) || b.it === 'safetygoggles', text: 'Grass type, Overcoat or Safety Goggles: immune to Spore and Sleep Powder, and Rage Powder cannot redirect it.', meta: 'teams have a Spore- and Rage Powder-proof member (Grass, Overcoat, Safety Goggles).' },
  { id: 'sleep', side: 'def', label: 'Sleep-proof', test: b => mxHasAb(['insomnia', 'vitalspirit', 'sweetveil', 'purifyingsalt', 'comatose'], b), text: 'Cannot fall asleep (Insomnia, Vital Spirit, Sweet Veil, Purifying Salt).', meta: 'teams have a sleep-proof ability.' },
  { id: 'burn', side: 'def', label: 'Burn-proof', test: b => b.types.includes('Fire') || mxHasAb(['waterveil', 'thermalexchange', 'waterbubble', 'purifyingsalt', 'comatose'], b), text: 'Cannot be burned: Will-O-Wisp fails (Fire type, Water Veil, Thermal Exchange, Water Bubble).', meta: 'teams have a Will-O-Wisp-proof member.' },
  { id: 'para', side: 'def', label: 'Paralysis-proof', test: b => b.types.includes('Electric') || b.types.includes('Ground') || mxHasAb(['limber', 'purifyingsalt'], b), text: 'Electric type or Limber cannot be paralysed; a Ground type is immune to Thunder Wave.', meta: 'teams have a Thunder Wave-proof member (Electric, Ground, Limber).' },
  { id: 'poison', side: 'def', label: 'Poison-proof', test: b => b.types.includes('Poison') || b.types.includes('Steel') || mxHasAb(['immunity', 'pastelveil', 'purifyingsalt'], b), text: 'Cannot be poisoned (Poison or Steel type, Immunity, Pastel Veil).', meta: 'teams have a Toxic-proof member.' },
  { id: 'sound', side: 'def', label: 'Soundproof', test: b => mxHasAb(['soundproof'], b), text: 'Soundproof: immune to sound moves (Hyper Voice, Boomburst, Perish Song).', meta: 'teams have Soundproof (immune to Hyper Voice and Perish Song).' },
  { id: 'bullet', side: 'def', label: 'Bulletproof', test: b => mxHasAb(['bulletproof'], b), text: 'Bulletproof: immune to ball and bomb moves (Shadow Ball, Sludge Bomb, Aura Sphere, Energy Ball).', meta: 'teams have Bulletproof.' },
  { id: 'ground', side: 'def', label: 'Ground-immune', test: b => b.types.includes('Flying') || mxHasAb(['levitate', 'eartheater'], b) || b.it === 'airballoon', text: 'Immune to Ground moves (Flying type, Levitate, Earth Eater, Air Balloon): safe beside an ally\'s Earthquake, and not grounded, so terrain does not affect it.', meta: 'teams have a Ground-immune member, so Earthquake beside it costs nothing.' },
  { id: 'gag', side: 'def', label: 'Status-proof', test: b => mxHasAb(['goodasgold', 'magicbounce'], b), text: 'Good as Gold blocks every status move aimed at it; Magic Bounce reflects them.', meta: 'teams have Good as Gold or Magic Bounce.' },
  { id: 'prioshield', side: 'def', label: 'Priority shield', test: b => mxHasAb(['queenlymajesty', 'dazzling', 'armortail'], b), text: 'Opponents\' priority moves cannot target it or its ally (Queenly Majesty, Dazzling, Armor Tail).', meta: 'teams block priority with an ability.' },
  { id: 'noredirect', side: 'off', label: 'Ignores redirection', test: b => mxHasAb(['stalwart', 'propellertail'], b), text: 'Ignores Follow Me and Rage Powder (Stalwart, Propeller Tail).', meta: 'teams ignore redirection.' },
  { id: 'taunt', side: 'def', label: 'Taunt-proof', test: b => mxHasAb(['oblivious', 'aromaveil'], b) || b.it === 'mentalherb', text: 'Taunt and Encore do not stick (Oblivious, Aroma Veil; Mental Herb cures it once).', meta: 'teams shrug off Taunt (Oblivious, Aroma Veil, Mental Herb).' },
  { id: 'absorb', side: 'def', label: 'Absorbs a type', test: b => mxHasAb(['waterabsorb', 'voltabsorb', 'stormdrain', 'lightningrod', 'flashfire', 'sapsipper', 'motordrive', 'eartheater', 'wellbakedbody', 'dryskin'], b), text: b => 'Absorbs ' + b.ab.map(a => MX_ABILITY_DEF[a] && typeof MX_ABILITY_DEF[a] === 'object' ? Object.keys(MX_ABILITY_DEF[a]).filter(t => MX_ABILITY_DEF[a][t] === 0).join('/') : '').filter(Boolean).join(', ') + ' moves' + (mxHasAb(['lightningrod', 'stormdrain'], b) ? ', and draws single-target ones away from its ally.' : '.'), meta: 'teams absorb a type with an ability (Water Absorb, Lightning Rod, Flash Fire...).' },
  { id: 'contact', side: 'punish', label: 'Punishes contact', test: b => mxHasAb(['roughskin', 'ironbarbs', 'flamebody', 'static', 'poisonpoint', 'effectspore', 'gooey', 'tanglinghair', 'cutecharm'], b) || b.it === 'rockyhelmet', text: 'Contact moves cost the attacker (Rough Skin, Iron Barbs, Static, Flame Body, Rocky Helmet...).', meta: 'teams punish contact.' },
  { id: 'sash', side: 'def', label: 'Survives a hit', test: b => mxHasAb(['sturdy'], b) || b.it === 'focussash', text: 'Survives any single hit from full HP (Focus Sash or Sturdy). Multi-hit moves and chip break it.', meta: 'teams carry a Focus Sash or Sturdy.' },
  { id: 'multiscale', side: 'def', label: 'Multiscale', test: b => mxHasAb(['multiscale', 'shadowshield'], b), text: 'Takes half damage from full HP (Multiscale).', meta: 'teams have Multiscale.' },
  { id: 'unaware', side: 'def', label: 'Unaware', test: b => mxHasAb(['unaware'], b), text: 'Unaware: ignores the attacker\'s boosts (Swords Dance, Dragon Dance) when hit, and the target\'s when attacking.', meta: 'teams have Unaware.' },
  { id: 'prankster', side: 'off', label: 'Prankster', test: b => mxHasAb(['prankster'], b), text: 'Prankster: status moves get +1 priority, but fail on Dark-type targets.', meta: 'teams have a Prankster user.' },
  { id: 'moldbreaker', side: 'off', label: 'Breaks abilities', test: b => mxHasAb(['moldbreaker', 'teravolt', 'turboblaze', 'myceliummight'], b), text: 'Mold Breaker: its moves ignore defensive abilities (Levitate, Water Absorb, Multiscale...).', meta: 'teams have Mold Breaker.' },
  { id: 'scrappy', side: 'off', label: 'Hits Ghosts', test: b => mxHasAb(['scrappy', 'mindseye'], b), text: 'Scrappy / Mind\'s Eye: Normal and Fighting moves hit Ghost types (Fake Out included).', meta: 'teams have Scrappy or Mind\'s Eye.' },
  { id: 'fakeoutuser', side: 'off', label: 'Fake Out', test: b => b.mv.includes('fakeout'), text: 'Fake Out: +3 priority, makes the target flinch, first turn out only. Ghosts are immune; Inner Focus, Shield Dust and Covert Cloak take the damage without flinching; Psychic Terrain blocks it against grounded targets.', meta: 'teams carry Fake Out.' },
  { id: 'intimidateuser', side: 'off', label: 'Intimidate', test: b => mxHasAb(['intimidate'], b), text: 'Intimidate: lowers both foes\' Attack on entry.', meta: 'teams carry Intimidate.' },
  { id: 'sporeuser', side: 'off', label: 'Sleep move', test: b => b.mv.some(m => ['spore', 'sleeppowder', 'hypnosis', 'yawn', 'darkvoid', 'lovelykiss', 'sing'].includes(m)), text: 'Sleep move: Grass types, Overcoat, Safety Goggles, sleep-proof abilities and Electric/Misty Terrain stop it.', meta: 'teams carry a sleep move.' },
  { id: 'eq', side: 'off', label: 'Earthquake', test: b => b.mv.includes('earthquake') || b.mv.includes('bulldoze'), text: 'Earthquake / Bulldoze also hit its ally unless the ally is Ground-immune; Grassy Terrain halves them.', meta: 'teams carry Earthquake or Bulldoze.' },
  { id: 'psyterrain', side: 'team', label: 'Psychic Terrain', test: b => mxHasAb(['psychicsurge'], b), text: 'Psychic Surge: grounded allies cannot be hit by priority (Fake Out, Sucker Punch, Prankster moves).', meta: 'teams set Psychic Terrain, which blocks Fake Out and Prankster moves on grounded targets.' },
  { id: 'wideguard', side: 'team', label: 'Wide Guard', test: b => b.mv.includes('wideguard'), text: 'Wide Guard: blocks spread moves (Rock Slide, Heat Wave, Earthquake, Hyper Voice) for its side this turn.', meta: 'teams carry Wide Guard.' },
  { id: 'perishuser', side: 'off', label: 'Perish Song', test: b => b.mv.includes('perishsong'), text: 'Perish Song: everything on the field faints in three turns unless it switches; Soundproof is immune.', meta: 'teams carry Perish Song.' },
];
function mxNotesFor(b) {
  return MX_INTERACT.filter(r => { try { return r.test(b); } catch (e) { return false; } })
    .map(r => ({ id: r.id, side: r.side, label: r.label, text: typeof r.text === 'function' ? r.text(b) : r.text }));
}

/* ---- the group tools: what hits a set of teams, what their attacks hit ---- */
/* Every member of every team, as battlers, each weighted 1. */
function mxGroupBattlers(teams, useMega = true) {
  const out = [];
  for (const t of teams) for (const m of t.mons) { const b = mxBattler(m, useMega); b.team = t; out.push(b); }
  return out;
}

/* Members with the same form, ability and item hit the same way, so a group is reduced to its
   distinct battlers, each with a weight and its 18 multipliers. Measured on 4,000 teams: 22,842
   members, 992 distinct; the Counter-the-meta page went from 560 ms to about 150 ms. */
const mxRowsMemo = new WeakMap();
function mxDefRows(battlers, withAbilities = true) {
  let byMode = mxRowsMemo.get(battlers);
  if (!byMode) { byMode = {}; mxRowsMemo.set(battlers, byMode); }
  const mode = withAbilities ? 'a' : 't';
  if (byMode[mode]) return byMode[mode];
  const map = new Map();
  for (const b of battlers) {
    const key = b.types.join('/') + '|' + (withAbilities ? b.ab.join(',') + '|' + b.it : '');
    let r = map.get(key);
    if (!r) { r = { w: 0, row: TYPES.map(T => mxDefMult(T, b.types, b.ab, b.it, withAbilities)) }; map.set(key, r); }
    r.w++;
  }
  return (byMode[mode] = [...map.values()]);
}

/* For each attacking type, the share of members it hits x4, x2, neutral, resisted, x1/4, immune. */
function mxDefProfile(battlers, withAbilities = true) {
  const rows = mxDefRows(battlers, withAbilities);
  const n = battlers.length || 1;
  const out = {};
  TYPES.forEach((T, i) => {
    const row = { x4: 0, x2: 0, x1: 0, xh: 0, xq: 0, x0: 0, avg: 0 };
    for (const r of rows) {
      const m = r.row[i], w = r.w;
      row.avg += m * w;
      if (m === 0) row.x0 += w; else if (m >= 4) row.x4 += w; else if (m >= 2) row.x2 += w; else if (m > .5) row.x1 += w; else if (m > .25) row.xh += w; else row.xq += w;
    }
    for (const k in row) row[k] /= n;
    out[T] = row;
  });
  return out;
}

/* The best one, two or three attacking types against a group: the share of members at least one
   of them hits super-effectively, then the average best multiplier, then fewest walled. */
function mxBestAttackCombos(battlers, size, withAbilities = true, limit = 8) {
  const n = battlers.length || 1;
  const rows = mxDefRows(battlers, withAbilities);
  const combos = [];
  const pick = (start, cur) => {
    if (cur.length === size) {
      let se = 0, x4 = 0, walled = 0, sum = 0;
      for (const r of rows) {
        let best = 0;
        for (const i of cur) if (r.row[i] > best) best = r.row[i];
        if (best >= 2) se += r.w; if (best >= 4) x4 += r.w; if (best <= .5) walled += r.w;
        sum += best * r.w;
      }
      combos.push({ types: cur.map(i => TYPES[i]), se: se / n, x4: x4 / n, walled: walled / n, avg: sum / n });
      return;
    }
    for (let i = start; i < TYPES.length; i++) pick(i + 1, [...cur, i]);
  };
  pick(0, []);
  combos.sort((a, b) => b.se - a.se || b.avg - a.avg || a.walled - b.walled);
  return combos.slice(0, limit);
}
/* The group's damaging attacks by the type they really hit with, weighted so each member's
   attacks add up to 1 (a member with one attack is not worth a quarter of one with four). */
function mxAttackTypes(battlers) {
  const w = {};
  let total = 0;
  for (const b of battlers) {
    const weather = (b.team && b.team.facets && b.team.facets.weather[0]) || null;
    const types = b.mv.map(mv => { const d = MX.dex.moves[mv]; return d && d.c !== 'X' && d.bp ? mxMoveType(mv, b, weather) : null; }).filter(Boolean);
    if (!types.length) continue;
    for (const t of types) { w[t] = (w[t] || 0) + 1 / types.length; }
    total++;
  }
  for (const k in w) w[k] /= total || 1;
  return w;
}

/* Every typing in the legal pool, scored against an attack mix: the average multiplier it takes
   and the share of attacks that are super-effective on it. Lower is better. */
function mxDefTypings(attack, { onlyExisting = true } = {}) {
  const seen = new Map();
  for (const [id, s] of Object.entries(MX.dex.species)) {
    const key = s.t.slice().sort().join('/');
    if (!seen.has(key)) seen.set(key, { types: s.t.slice(), ids: [] });
    seen.get(key).ids.push(id);
  }
  if (!onlyExisting) for (let i = 0; i < TYPES.length; i++) for (let j = i; j < TYPES.length; j++) {
    const t = i === j ? [TYPES[i]] : [TYPES[i], TYPES[j]];
    const key = t.slice().sort().join('/');
    if (!seen.has(key)) seen.set(key, { types: t, ids: [] });
  }
  const out = [];
  for (const [key, v] of seen) {
    let avg = 0, se = 0, imm = 0;
    for (const [t, w] of Object.entries(attack)) { const m = mult(t, v.types); avg += w * m; if (m >= 2) se += w; if (m === 0) imm += w; }
    out.push({ key, types: v.types, ids: v.ids, avg, se, imm });
  }
  return out.sort((a, b) => a.avg - b.avg || a.se - b.se);
}

/* One species against a group: how much of the group its STAB hits super-effectively, how much
   more its learnable attacks add, and what multiplier the group's attacks average on it. */
function mxSpeciesVsGroup(id, battlers, attack, withAbilities = true) {
  const s = MX.dex.species[id];
  if (!s) return null;
  const n = battlers.length || 1;
  const stab = s.t;
  const learn = (MX.dex.learn[id] || MX.dex.learn[toId(s.bs)] || []);
  const covTypes = [...new Set(learn.map(m => MX.dex.moves[m]).filter(d => d && d.c !== 'X' && d.bp >= 60).map(d => d.t))];
  let stabSE = 0, covSE = 0;
  const si = stab.map(T => TYPES.indexOf(T)), ci = covTypes.map(T => TYPES.indexOf(T));
  for (const r of mxDefRows(battlers, withAbilities)) {
    if (si.some(i => r.row[i] >= 2)) stabSE += r.w;
    if (ci.some(i => r.row[i] >= 2)) covSE += r.w;
  }
  let avg = 0, se = 0;
  const abIds = s.ab.map(toId);
  for (const [t, w] of Object.entries(attack)) {
    /* Best ability for defence among the ones it can have: Levitate on a Ground-weak typing counts. */
    const m = withAbilities ? Math.min(...abIds.map(a => mxDefMult(t, s.t, [a], '', true)), mult(t, s.t)) : mult(t, s.t);
    avg += w * m; if (m >= 2) se += w;
  }
  return { id, stabSE: stabSE / n, covSE: covSE / n, takeAvg: avg, takeSE: se, covTypes };
}

