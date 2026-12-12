/* ===== Strategies: what a team is trying to do =====
   Read from the team sheet only (moves, abilities, items, and a Mega's own ability), never from
   names or guesses, so every label can be traced back to a line on the sheet. A team carries
   several facets (sun AND Trick Room); its label joins the ones that define a game plan.

   Terrain needs an abuser that is not the setter, or a Seed: Rillaboom is on a third of all
   teams and sets Grassy Terrain every time, which would otherwise make "Grassy Terrain" the
   biggest strategy in the format when it is a side effect of one Pokémon. */
const MX_WEATHER = {
  sun: { label: 'Sun', ab: ['drought', 'desolateland', 'orichalcumpulse'], mv: ['sunnyday'], uses: ['chlorophyll', 'solarpower', 'protosynthesis', 'flowergift', 'harvest', 'leafguard'], usesMv: ['solarbeam', 'solarblade', 'weatherball', 'growth', 'morningsun', 'synthesis'] },
  rain: { label: 'Rain', ab: ['drizzle', 'primordialsea'], mv: ['raindance'], uses: ['swiftswim', 'raindish', 'dryskin', 'hydration'], usesMv: ['thunder', 'hurricane', 'weatherball', 'electroshot'] },
  sand: { label: 'Sand', ab: ['sandstream', 'sandspit'], mv: ['sandstorm'], uses: ['sandrush', 'sandforce', 'sandveil'], usesMv: ['shoreup', 'weatherball'] },
  snow: { label: 'Snow', ab: ['snowwarning'], mv: ['snowscape', 'chillyreception', 'hail'], uses: ['slushrush', 'icebody', 'snowcloak', 'icescales'], usesMv: ['blizzard', 'auroraveil', 'weatherball'] },
};
const MX_TERRAIN = {
  psychic: { label: 'Psychic Terrain', ab: ['psychicsurge'], mv: ['psychicterrain'], seed: 'psychicseed', abuse: ['expandingforce', 'psyblade'] },
  grassy: { label: 'Grassy Terrain', ab: ['grassysurge'], mv: ['grassyterrain'], seed: 'grassyseed', abuse: ['grassyglide'], abuseAb: ['grasspelt'] },
  electric: { label: 'Electric Terrain', ab: ['electricsurge', 'hadronengine'], mv: ['electricterrain'], seed: 'electricseed', abuse: ['risingvoltage'], abuseAb: ['surgesurfer', 'quarkdrive'] },
  misty: { label: 'Misty Terrain', ab: ['mistysurge'], mv: ['mistyterrain'], seed: 'mistyseed', abuse: ['mistyexplosion'] },
};
const MX_SUPPORT = {
  fakeout: { label: 'Fake Out', mv: ['fakeout'] },
  intimidate: { label: 'Intimidate', ab: ['intimidate'] },
  redirect: { label: 'Redirection', mv: ['followme', 'ragepowder', 'spotlight'] },
  helpinghand: { label: 'Helping Hand', mv: ['helpinghand'] },
  wideguard: { label: 'Wide Guard', mv: ['wideguard'] },
  speeddrop: { label: 'Speed drops', mv: ['icywind', 'electroweb', 'thunderwave', 'scaryface', 'bulldoze', 'rocktomb', 'nuzzle'] },
  sleep: { label: 'Sleep', mv: ['spore', 'sleeppowder', 'hypnosis', 'yawn', 'darkvoid', 'lovelykiss', 'sing'] },
  perish: { label: 'Perish Song', mv: ['perishsong'] },
  setup: { label: 'Setup', mv: ['swordsdance', 'dragondance', 'nastyplot', 'calmmind', 'bulkup', 'quiverdance', 'bellydrum', 'shellsmash', 'coil', 'victorydance', 'tidyup', 'shiftgear', 'geomancy', 'filletaway', 'agility', 'cottonguard', 'irondefense', 'coaching', 'howl'] },
  screens: { label: 'Screens', mv: ['reflect', 'lightscreen', 'auroraveil'] },
  pivot: { label: 'Pivoting', mv: ['partingshot', 'uturn', 'voltswitch', 'flipturn', 'teleport', 'chillyreception', 'shedtail'] },
};

/* The abilities a member battles with: its listed one, plus its Mega's once it holds the stone. */
function mxMemberAbilities(mon) {
  const out = [toId(mon.a)];
  if (mon.m && MX.dex.species[mon.m]) for (const a of MX.dex.species[mon.m].ab) out.push(toId(a));
  return out.filter(Boolean);
}

function mxTagTeam(t) {
  /* setters: for each facet, the members that provide it (1.3.0: the owner, "Tailwind doesn't have a
     tailwind setter" - the strategy rows showed the teams' most common Pokémon, not who sets it). */
  const f = { weather: [], terrain: [], terrainSet: [], speed: [], support: {}, megas: [], counts: {}, setters: {} };
  const members = t.mons.map(m => ({ m, ab: mxMemberAbilities(m), mv: m.mv.map(toId), it: toId(m.i) }));
  const hasAb = (list, x) => x.ab.some(a => list.includes(a));
  const hasMv = (list, x) => x.mv.some(a => list.includes(a));
  /* The setter is shown in the form that sets it: Mega Charizard Y for Drought, Charizard for Sunny Day. */
  const who = (xs, abList) => [...new Set(xs.map(x => (x.m.m && abList && MX.dex.species[x.m.m] && MX.dex.species[x.m.m].ab.some(a => abList.includes(toId(a)))) ? x.m.m : x.m.s))];
  for (const [k, w] of Object.entries(MX_WEATHER)) {
    const s = members.filter(x => hasAb(w.ab, x) || hasMv(w.mv, x));
    if (s.length) { f.weather.push(k); f.setters['weather:' + k] = who(s, w.ab); }
  }
  for (const [k, tr] of Object.entries(MX_TERRAIN)) {
    const setters = members.filter(x => hasAb(tr.ab, x) || hasMv(tr.mv, x));
    if (!setters.length) continue;
    f.terrainSet.push(k);
    const abused = members.some(x => x.it === tr.seed) ||
      members.some(x => !setters.includes(x) && (hasMv(tr.abuse || [], x) || hasAb(tr.abuseAb || [], x)));
    if (abused) { f.terrain.push(k); f.setters['terrain:' + k] = who(setters, tr.ab); }
  }
  const trS = members.filter(x => x.mv.includes('trickroom')), twS = members.filter(x => x.mv.includes('tailwind'));
  if (trS.length) { f.speed.push('tr'); f.setters['speed:tr'] = who(trS); }
  if (twS.length) { f.speed.push('tw'); f.setters['speed:tw'] = who(twS); }
  const per = members.filter(x => x.mv.includes('perishsong'));
  if (per.length) f.setters['support:perish'] = f.setters['Perish Trap'] = who(per);
  for (const [k, s] of Object.entries(MX_SUPPORT)) {
    const n = members.filter(x => (s.mv && hasMv(s.mv, x)) || (s.ab && hasAb(s.ab, x))).length;
    if (n) f.support[k] = n;
  }
  f.megas = t.mons.filter(m => m.m).map(m => m.m);
  /* Hyper Offense: no weather, terrain or speed control, and four or more fast attackers
     (base Speed 100+ in the form it battles in, or a Choice Scarf). */
  const fast = t.mons.filter(m => {
    const sp = MX.dex.species[m.m || m.s];
    return (sp && sp.s[5] >= 100) || toId(m.i) === 'choicescarf';
  }).length;
  f.fast = fast;
  if (fast >= 4) f.setters['Hyper Offense'] = t.mons.filter(m => { const sp = MX.dex.species[m.m || m.s]; return (sp && sp.s[5] >= 100) || toId(m.i) === 'choicescarf'; }).map(m => m.m || m.s);
  t.facets = f;
  t.arch = mxArchLabel(f, t.open !== 0);
  return t;
}

const MX_SPEED_LABEL = { tr: 'Trick Room', tw: 'Tailwind', both: 'Trick Room + Tailwind' };
function mxArchLabel(f, open) {
  if (!open) return 'Unknown (no sheet)';
  const parts = [];
  if (f.weather.length) parts.push(f.weather.map(w => MX_WEATHER[w].label).join(' + '));
  if (f.terrain.length) parts.push(f.terrain.map(w => MX_TERRAIN[w].label).join(' + '));
  const tr = f.speed.includes('tr'), tw = f.speed.includes('tw');
  if (tr && tw) parts.push(MX_SPEED_LABEL.both); else if (tr) parts.push(MX_SPEED_LABEL.tr); else if (tw) parts.push(MX_SPEED_LABEL.tw);
  if (!parts.length) {
    if (f.support.perish) return 'Perish Trap';
    if (f.fast >= 4) return 'Hyper Offense';
    return 'Balance';
  }
  return parts.join(' · ');
}

/* ---- 1.3.0: strategies as families ----
   The owner: "the strategies can be more generalized and given sub-strategies instead of such a boring
   list". A team sits in every family it has a part of (Rain + Tailwind is in Weather and in Speed
   control); the exact combination stays as the team's label. Keys are the facet keys
   mxTeamHasStrategy already reads, so every row opens its teams. */
const MX_FAMILIES = [
  { id: 'speed', label: 'Speed control', glyph: '💨', keys: ['speed:tw', 'speed:tr'], tip: 'Teams that change who moves first: Tailwind doubles their Speed, Trick Room makes the slow move first.' },
  { id: 'weather', label: 'Weather', glyph: '☀', keys: ['weather:sun', 'weather:rain', 'weather:sand', 'weather:snow'], tip: 'Teams that set a weather and carry Pokémon that use it.' },
  { id: 'terrain', label: 'Terrain', glyph: '◈', keys: ['terrain:psychic', 'terrain:grassy', 'terrain:electric', 'terrain:misty'], tip: 'Teams that set a terrain and carry something that uses it (not only the setter).' },
  { id: 'none', label: 'No field control', glyph: '⚔', keys: ['Hyper Offense', 'Perish Trap', 'Balance'], tip: 'No weather, terrain or speed-control move: they win with the Pokémon themselves.' },
];
/* Which family keys a team carries. */
function mxTeamFamilyKeys(t) {
  const f = t.facets, out = [];
  for (const w of f.weather) out.push('weather:' + w);
  for (const w of f.terrain) out.push('terrain:' + w);
  for (const s of f.speed) out.push('speed:' + s);
  if (['Hyper Offense', 'Perish Trap', 'Balance'].includes(t.arch)) out.push(t.arch);
  return out;
}

/* What each strategy is for and what usually beats it. General doubles mechanics, written once
   here; the numbers beside them on screen are measured from the data in scope. */
const MX_ARCH_NOTES = {
  'Sun': 'Drought (Torkoal, Mega Charizard Y, Ninetales) powers Fire moves by 50% and halves Water. Chlorophyll doubles Speed; Solar Beam needs no charge. Answers: changing the weather (Drizzle, Sand Stream, Snow Warning switch-ins), Rock Slide and Water attackers that survive, Wide Guard against Heat Wave.',
  'Rain': 'Drizzle (Pelipper, Politoed) powers Water by 50%, halves Fire, makes Thunder and Hurricane always hit. Swift Swim doubles Speed. Answers: weather change, Grass and Electric attackers, Lightning Rod / Storm Drain redirection, Water Absorb.',
  'Sand': 'Sand Stream (Tyranitar, Hippowdon) gives Rock types 1.5x Special Defense and chips non-Rock/Ground/Steel. Sand Rush doubles Speed (Excadrill). Answers: weather change, Water and Fighting attackers, Wide Guard against Rock Slide.',
  'Snow': 'Snow Warning (Abomasnow, Ninetales-Alola) gives Ice types 1.5x Defense and lets Aurora Veil go up; Blizzard never misses. Answers: weather change, Fire, Fighting, Steel and Rock attackers.',
  'Trick Room': 'Slower Pokémon move first for five turns (four after the turn it is set). Answers: Fake Out or Taunt on the setter, Imprison, attacking the setter before it moves, Protect stalling the turns, your own Trick Room to cancel it, priority moves.',
  'Tailwind': 'Doubles your side\'s Speed for four turns (three after the turn it is set). Prankster Tailwind (Whimsicott) is +1 priority. Answers: Fake Out the setter, your own Tailwind, Trick Room (Tailwind makes them slower under it), Icy Wind / Electroweb, Dark types (immune to Prankster status moves aimed at them, not to Tailwind itself).',
  'Trick Room + Tailwind': 'Carries both speed modes and picks one for the matchup. Read the team preview: the slow half wants Trick Room, the fast half Tailwind.',
  'Psychic Terrain': 'Psychic Surge (Indeedee) powers Psychic moves for grounded users, makes Expanding Force a spread move, and blocks priority aimed at grounded Pokémon (Fake Out, Sucker Punch, Prankster). Psychic Seed raises Special Defense. Answers: Dark types, Flying or Levitate Pokémon (not grounded), changing the terrain.',
  'Grassy Terrain': 'Grassy Surge (Rillaboom) heals grounded Pokémon 1/16 each turn, powers Grass moves, gives Grassy Glide priority, and halves Earthquake and Bulldoze. Grassy Seed raises Defense (and triggers Unburden). Answers: changing the terrain, Fire and Flying attackers.',
  'Electric Terrain': 'Electric Surge powers Electric moves and stops grounded Pokémon falling asleep. Answers: Ground types, changing the terrain.',
  'Misty Terrain': 'Misty Surge halves Dragon moves on grounded targets and blocks status on them. Answers: changing the terrain, Steel and Poison attackers.',
  'Hyper Offense': 'No speed control, four or more fast attackers: wins by out-speeding and out-damaging before the opponent sets up. Answers: Trick Room, Intimidate and Fake Out cycling, priority, Wide Guard.',
  'Balance': 'No weather, terrain or speed-control move: a mix of attackers and support (Fake Out, Intimidate, redirection) that plays positionally. Its plan is in the members, so read its cores and Megas.',
  'Perish Trap': 'Perish Song with trapping: everything on the field faints in three turns unless it switches out. Answers: switching, Ghost types (cannot be trapped), Soundproof (immune to Perish Song).',
};
function mxArchNote(label) {
  const parts = String(label).split(' · ');
  return parts.map(p => MX_ARCH_NOTES[p] || MX_ARCH_NOTES[p.split(' + ')[0]] || '').filter(Boolean);
}

/* ---- Roles, from what a species actually runs ----
   Each role names the moves, abilities or items that make it, so the share shown is "of the
   teams that bring this Pokémon, how many run it this way". Measured, not judged. */
const MX_ROLES = [
  { id: 'fakeout', label: 'Fake Out', mv: ['fakeout'] },
  { id: 'intimidate', label: 'Intimidate', ab: ['intimidate'] },
  { id: 'tailwind', label: 'Tailwind setter', mv: ['tailwind'] },
  { id: 'trickroom', label: 'Trick Room setter', mv: ['trickroom'] },
  { id: 'redirect', label: 'Redirector', mv: ['followme', 'ragepowder', 'spotlight'] },
  { id: 'weather', label: 'Weather setter', ab: ['drought', 'drizzle', 'sandstream', 'snowwarning'], megaAb: true },
  { id: 'terrain', label: 'Terrain setter', ab: ['psychicsurge', 'grassysurge', 'electricsurge', 'mistysurge'] },
  { id: 'speeddrop', label: 'Speed control (drops)', mv: ['icywind', 'electroweb', 'thunderwave', 'scaryface', 'nuzzle'] },
  { id: 'pivot', label: 'Pivot', mv: ['partingshot', 'uturn', 'voltswitch', 'flipturn', 'teleport', 'chillyreception'] },
  { id: 'setup', label: 'Setup sweeper', mv: MX_SUPPORT.setup.mv },
  { id: 'helping', label: 'Helping Hand', mv: ['helpinghand'] },
  { id: 'guard', label: 'Wide / Quick Guard', mv: ['wideguard', 'quickguard'] },
  { id: 'sleep', label: 'Sleep', mv: MX_SUPPORT.sleep.mv },
  { id: 'status', label: 'Status spreader', mv: ['willowisp', 'thunderwave', 'toxic', 'nuzzle', 'glare', 'stunspore'] },
  { id: 'disrupt', label: 'Disruption', mv: ['taunt', 'encore', 'imprison', 'disable', 'quash', 'afteryou', 'snarl', 'feint', 'knockoff'] },
  { id: 'priority', label: 'Priority attacker', priority: true },
  { id: 'spread', label: 'Spread attacker', spread: true },
  { id: 'choice', label: 'Choice item', it: ['choicescarf', 'choiceband', 'choicespecs'] },
  { id: 'recovery', label: 'Recovery', mv: ['recover', 'roost', 'slackoff', 'synthesis', 'moonlight', 'morningsun', 'strengthsap', 'shoreup', 'softboiled', 'milkdrink', 'lifedew', 'junglehealing', 'leechseed', 'drainpunch', 'hornleech', 'gigadrain', 'drainingkiss'] },
  { id: 'perish', label: 'Perish Song', mv: ['perishsong'] },
  { id: 'screens', label: 'Screens', mv: ['reflect', 'lightscreen', 'auroraveil'] },
];
const MX_SPREAD_TARGETS = { allAdjacentFoes: 1, allAdjacent: 1 };
function mxMemberHasRole(role, mon) {
  const mv = mon._mv || mon.mv.map(toId);
  if (role.mv && mv.some(x => role.mv.includes(x))) return true;
  if (role.ab && mxMemberAbilities(mon).some(a => role.ab.includes(a))) return true;
  if (role.it && role.it.includes(toId(mon.i))) return true;
  if (role.priority) return mv.some(x => { const d = MX.dex.moves[x]; return d && d.c !== 'X' && d.pr > 0; });
  if (role.spread) return mv.some(x => { const d = MX.dex.moves[x]; return d && d.c !== 'X' && MX_SPREAD_TARGETS[d.tg]; });
  return false;
}

