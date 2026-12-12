/* ===== 2.2.0: Plan a team — strategies from stats and tags, not only from data =====
   The owner, 2026-10-26: "I'm trying to make a hard Trick Room team ... suggestions aren't showing a lot of
   Pokemon to vary type advantage and make a whole team ... strategies should sometimes be able to use
   stats and tagging to help with suggestions instead of the app only being pulled info based. A lot of
   stuff went into the team builder that should help."
   So each strategy names the roles it needs and a test for each, read from base stats, learnsets and
   abilities the way the team builder tags its roster (a Trick Room setter learns Trick Room; an
   attacker for it is slow with real offence). That reaches Pokémon nobody runs yet. Six slots; a
   suggestion is scored on the role still missing, type variety (it resists what two or more picks
   are weak to, adds no shared weakness, and hits what the team can't) and how well it fits, with its
   reasons shown. What tournament teams do is a small bonus, never the filter. */
const MX_PLAN_SPREAD = ['rockslide', 'heatwave', 'hypervoice', 'dazzlinggleam', 'expandingforce', 'eruption', 'waterspout', 'makeitrain', 'bleakwindstorm', 'muddywater', 'icywind', 'blizzard', 'snarl', 'discharge', 'surf', 'earthquake', 'lavaplume', 'sludgewave', 'boomburst', 'electroweb', 'glaciate', 'diamondstorm', 'originpulse', 'precipiceblades', 'breakingswipe', 'bulldoze', 'petalblizzard', 'razorleaf', 'matchagotcha', 'drumbeating', 'populationbomb'];
const MX_PLAN_TOOLS = { fakeout: 'Fake Out', followme: 'Follow Me', ragepowder: 'Rage Powder', wideguard: 'Wide Guard', helpinghand: 'Helping Hand', icywind: 'Icy Wind', electroweb: 'Electroweb', snarl: 'Snarl', partingshot: 'Parting Shot', spore: 'Spore', willowisp: 'Will-O-Wisp', taunt: 'Taunt', encore: 'Encore', quickguard: 'Quick Guard', allyswitch: 'Ally Switch', pollenpuff: 'Pollen Puff', healpulse: 'Heal Pulse', thunderwave: 'Thunder Wave', imprison: 'Imprison', reflect: 'Reflect', lightscreen: 'Light Screen' };

/* Every legal battling form with what the tests read. Megas take their base's learnset and their own ability. */
function mxPlanPool() {
  return mxMemoGet('planpool|' + MX.ver, () => {
    const pool = [];
    for (const [id, s] of Object.entries(MX.dex.species)) {
      if (s.tf) continue;
      const base = s.mg ? toId(s.bs) : id;
      const learn = new Set(MX.dex.learn[base] || MX.dex.learn[toId(s.bs)] || []);
      const [hp, atk, def, spa, spd, spe] = s.s;
      pool.push({ id, base, s, t: s.t, ab: (s.ab || []).map(toId), mega: !!s.mg, learn, hp, atk, def, spa, spd, spe, off: Math.max(atk, spa), phys: atk >= spa, bulk: hp + def + spd, bst: s.s.reduce((a, b) => a + b, 0) });
    }
    const sorted = k => pool.map(c => c[k]).sort((a, b) => a - b);
    const ranks = { spe: sorted('spe'), off: sorted('off'), bulk: sorted('bulk') };
    const P = (k, v) => { const a = ranks[k]; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo / a.length; };
    for (const c of pool) { c.speP = P('spe', c.spe); c.offP = P('off', c.off); c.bulkP = P('bulk', c.bulk); }
    return pool;
  });
}
const plLearns = (c, ...mv) => mv.filter(m => c.learn.has(m));
const plHasAb = (c, ...ab) => ab.filter(a => c.ab.includes(a));
const abName = a => (MX.dex.abilities[a] || { n: a }).n;
const mvName = m => mxMoveName(m);
/* A role test returns null (not this role) or { fit 0..1, why: [...] }. */
function rSlowAttacker(c, maxSpe = 70) {
  if (c.spe > maxSpe || c.off < 95) return null;
  const slow = clamp(1 - (c.spe - 25) / (maxSpe - 25), 0, 1), spread = plLearns(c, ...MX_PLAN_SPREAD).filter(m => { const d = MX.dex.moves[m]; return d && d.c !== 'X' && (c.phys ? d.c === 'P' : d.c === 'S'); });
  const why = [`Base ${c.spe} Speed`, `${c.off} ${c.phys ? 'Attack' : 'Sp. Atk'}`];
  if (c.bulkP >= .6) why.push('bulky');
  if (spread.length) why.push('spread: ' + mvName(spread[0]));
  return { fit: clamp(.45 * slow + .4 * c.offP + .15 * c.bulkP + (spread.length ? .08 : 0), 0, 1), why };
}
/* Support is read from the tools that define it in doubles (Fake Out, redirection, Wide Guard, Spore,
   Parting Shot, Intimidate); the common ones (Helping Hand, Icy Wind, Snarl...) count for a third,
   because nearly everything learns them and they don't make an attacker a support. */
const MX_PLAN_CORE_SUPPORT = ['fakeout', 'followme', 'ragepowder', 'wideguard', 'spore', 'partingshot', 'allyswitch', 'pollenpuff'];
const MX_PLAN_MINOR_SUPPORT = ['helpinghand', 'icywind', 'snarl', 'willowisp', 'taunt', 'encore', 'thunderwave', 'electroweb', 'quickguard'];
function rSupport(c, { maxSpe = 200, slow = false } = {}) {
  if (c.spe > maxSpe) return null;
  const core = plLearns(c, ...MX_PLAN_CORE_SUPPORT), minor = plLearns(c, ...MX_PLAN_MINOR_SUPPORT);
  const intim = plHasAb(c, 'intimidate', 'friendguard', 'armortail', 'queenlymajesty', 'dazzling');
  const n = core.length + intim.length * 1.2 + minor.length / 3;
  if (!core.length && !intim.length) return null;
  const why = [...intim.map(abName), ...core.slice(0, 3).map(m => MX_PLAN_TOOLS[m] || mvName(m)), ...minor.slice(0, 1).map(m => MX_PLAN_TOOLS[m] || mvName(m))];
  /* the tools carry it; a very strong attacking stat pulls it toward the attacker role instead */
  return { fit: clamp(.45 * Math.min(1, n / 3) + .25 * c.bulkP + (slow ? .2 * (1 - c.speP) : .2 * c.speP) + .1 - .3 * Math.max(0, c.offP - .6), 0, 1), why: slow ? [`Base ${c.spe} Speed`, ...why] : why };
}
function rSetterMove(c, mv, extra = {}) {
  if (!c.learn.has(mv)) return null;
  const why = ['Learns ' + mvName(mv)];
  let fit = .45 * c.bulkP + .25 * (extra.slow ? 1 - c.speP : c.speP) + .1;
  for (const [ab, [bonus, note]] of Object.entries(extra.ab || {})) if (c.ab.includes(ab)) { fit += bonus; why.push(note); }
  const helps = plLearns(c, 'fakeout', 'followme', 'ragepowder', 'helpinghand', 'wideguard');
  if (helps.length) { fit += .08; why.push('also ' + MX_PLAN_TOOLS[helps[0]]); }
  if (extra.slow) why.splice(1, 0, `Base ${c.spe} Speed`);
  if (c.bulkP >= .6) why.push('bulky');
  return { fit: clamp(fit, 0, 1), why };
}
function rSetterAb(c, abs, label) {
  const has = plHasAb(c, ...abs); if (!has.length) return null;
  return { fit: clamp(.5 + .25 * c.bulkP + .25 * c.offP, 0, 1), why: [abName(has[0]) + (c.mega ? ' (as a Mega)' : '')] };
}
function rAbuser(c, { ab = [], types = [], learn = [], minOff = 95, label = '' }) {
  const a = plHasAb(c, ...ab), ty = c.t.filter(t => types.includes(t)), mv = plLearns(c, ...learn);
  if (!a.length && !((ty.length || mv.length) && c.off >= minOff)) return null;
  const why = [...a.map(abName), ...ty.map(t => t + ' STAB'), ...mv.slice(0, 1).map(mvName), `${c.off} ${c.phys ? 'Attack' : 'Sp. Atk'}`];
  return { fit: clamp((a.length ? .35 : 0) + (ty.length ? .2 : 0) + (mv.length ? .1 : 0) + .45 * c.offP, 0, 1), why };
}
/* The strategies with a plan. need: how many of the six the role wants. */
const MX_PLANS = {
  'speed:tr': {
    label: 'Trick Room', blurb: 'Two setters so the room still goes up if one is stopped, three slow attackers that move first under it, and a slow support to protect the setting turn.',
    roles: [
      { id: 'setter', label: 'Trick Room setter', need: 2, weight: 1.2, test: c => rSetterMove(c, 'trickroom', { slow: true, ab: { armortail: [.25, 'Armor Tail: no priority on the setting turn'], magicbounce: [.2, 'Magic Bounce: Taunt bounces back'], innerfocus: [.12, 'Inner Focus: Fake Out can\'t flinch it'], oblivious: [.1, 'Oblivious: immune to Taunt'], psychicsurge: [.1, 'Psychic Surge: no priority on grounded allies'] } }) },
      { id: 'attacker', label: 'Slow attacker', need: 3, test: c => rSlowAttacker(c, 65) },
      { id: 'support', label: 'Slow support', need: 1, weight: .85, test: c => rSupport(c, { maxSpe: 70, slow: true }) },
    ] },
  'speed:tw': {
    label: 'Tailwind', blurb: 'A setter (Prankster is fastest), attackers in the middle Speed range that Tailwind doubles past everything, and support to buy the turn.',
    roles: [
      { id: 'setter', label: 'Tailwind setter', need: 1, test: c => rSetterMove(c, 'tailwind', { ab: { prankster: [.3, 'Prankster: Tailwind goes first'], galewings: [.12, 'Gale Wings'] } }) },
      { id: 'attacker', label: 'Attacker', need: 4, test: c => c.off >= 100 && c.spe >= 55 && c.spe <= 115 ? { fit: clamp(.55 * c.offP + .3 * (1 - Math.abs(c.spe - 85) / 60) + .15 * c.bulkP, 0, 1), why: [`${c.off} ${c.phys ? 'Attack' : 'Sp. Atk'}`, `Base ${c.spe} Speed → ${c.spe * 2} in Tailwind`] } : null },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'weather:sun': {
    label: 'Sun', blurb: 'A Drought setter, attackers that use the sun (Chlorophyll, Fire moves, Solar Beam), and support.',
    roles: [
      { id: 'setter', label: 'Sun setter', need: 1, test: c => rSetterAb(c, ['drought', 'orichalcumpulse']) },
      { id: 'attacker', label: 'Sun attacker', need: 4, test: c => rAbuser(c, { ab: ['chlorophyll', 'solarpower', 'protosynthesis', 'flowergift'], types: ['Fire'], learn: ['solarbeam', 'solarblade', 'weatherball'] }) },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'weather:rain': {
    label: 'Rain', blurb: 'A Drizzle setter, attackers that use the rain (Swift Swim, Water moves, Thunder and Hurricane), and support.',
    roles: [
      { id: 'setter', label: 'Rain setter', need: 1, test: c => rSetterAb(c, ['drizzle']) },
      { id: 'attacker', label: 'Rain attacker', need: 4, test: c => rAbuser(c, { ab: ['swiftswim', 'raindish', 'dryskin'], types: ['Water'], learn: ['thunder', 'hurricane', 'weatherball', 'electroshot'] }) },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'weather:sand': {
    label: 'Sand', blurb: 'A Sand Stream setter, attackers sand helps or can\'t hurt (Sand Rush, Rock, Ground, Steel), and support.',
    roles: [
      { id: 'setter', label: 'Sand setter', need: 1, test: c => rSetterAb(c, ['sandstream', 'sandspit']) },
      { id: 'attacker', label: 'Sand attacker', need: 4, test: c => rAbuser(c, { ab: ['sandrush', 'sandforce'], types: ['Rock', 'Ground', 'Steel'], learn: ['shoreup'] }) },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'weather:snow': {
    label: 'Snow', blurb: 'A Snow Warning setter, Ice attackers and Slush Rush, Aurora Veil support.',
    roles: [
      { id: 'setter', label: 'Snow setter', need: 1, test: c => rSetterAb(c, ['snowwarning']) },
      { id: 'attacker', label: 'Snow attacker', need: 4, test: c => rAbuser(c, { ab: ['slushrush', 'icebody', 'icescales'], types: ['Ice'], learn: ['blizzard'] }) },
      { id: 'support', label: 'Veil or support', need: 1, test: c => c.learn.has('auroraveil') ? { fit: .6 + .4 * c.speP, why: ['Learns Aurora Veil', `Base ${c.spe} Speed`] } : rSupport(c) },
    ] },
  'terrain:psychic': {
    label: 'Psychic Terrain', blurb: 'Psychic Surge, attackers that use it (Expanding Force, grounded Psychic types), and support (the terrain already blocks priority).',
    roles: [
      { id: 'setter', label: 'Terrain setter', need: 1, test: c => rSetterAb(c, ['psychicsurge']) },
      { id: 'attacker', label: 'Terrain attacker', need: 4, test: c => rAbuser(c, { types: ['Psychic'], learn: ['expandingforce', 'psyblade'] }) },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'terrain:grassy': {
    label: 'Grassy Terrain', blurb: 'Grassy Surge, Grassy Glide and Grass attackers, and support that likes the healing.',
    roles: [
      { id: 'setter', label: 'Terrain setter', need: 1, test: c => rSetterAb(c, ['grassysurge']) },
      { id: 'attacker', label: 'Terrain attacker', need: 4, test: c => rAbuser(c, { ab: ['grasspelt'], types: ['Grass'], learn: ['grassyglide'] }) },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'terrain:electric': {
    label: 'Electric Terrain', blurb: 'Electric Surge, Rising Voltage and Electric attackers, and support.',
    roles: [
      { id: 'setter', label: 'Terrain setter', need: 1, test: c => rSetterAb(c, ['electricsurge', 'hadronengine']) },
      { id: 'attacker', label: 'Terrain attacker', need: 4, test: c => rAbuser(c, { ab: ['surgesurfer', 'quarkdrive'], types: ['Electric'], learn: ['risingvoltage'] }) },
      { id: 'support', label: 'Support', need: 1, test: c => rSupport(c) },
    ] },
  'Hyper Offense': {
    label: 'Hyper Offense', blurb: 'Fast, strong attackers and a Fake Out or priority user to clear the way; no speed control of its own.',
    roles: [
      { id: 'attacker', label: 'Fast attacker', need: 4, test: c => c.spe >= 90 && c.off >= 100 ? { fit: clamp(.5 * c.offP + .5 * c.speP, 0, 1), why: [`Base ${c.spe} Speed`, `${c.off} ${c.phys ? 'Attack' : 'Sp. Atk'}`] } : null },
      { id: 'support', label: 'Fake Out / priority', need: 2, test: c => { const t = plLearns(c, 'fakeout', 'extremespeed', 'suckerpunch', 'aquajet', 'machpunch', 'bulletpunch', 'grassyglide', 'iceshard', 'shadowsneak', 'firstimpression'); return t.length ? { fit: clamp(.5 * c.offP + .3 * c.speP + .2 * (t.length / 3), 0, 1), why: t.slice(0, 2).map(mvName) } : null; } },
    ] },
  'Balance': {
    label: 'Balance', blurb: 'Bulky attackers that trade well, Intimidate and Fake Out to cycle, a redirector, and a pivot.',
    roles: [
      { id: 'attacker', label: 'Bulky attacker', need: 3, test: c => c.off >= 90 && c.bulkP >= .45 ? { fit: clamp(.5 * c.bulkP + .5 * c.offP, 0, 1), why: [`${c.off} ${c.phys ? 'Attack' : 'Sp. Atk'}`, `bulk ${c.bulk}`] } : null },
      { id: 'support', label: 'Intimidate / Fake Out', need: 2, test: c => rSupport(c) },
      { id: 'pivot', label: 'Pivot', need: 1, test: c => { const p = plLearns(c, 'uturn', 'voltswitch', 'partingshot', 'flipturn', 'teleport'); return p.length ? { fit: clamp(.4 * c.speP + .3 * c.bulkP + .3 * c.offP, 0, 1), why: p.slice(0, 2).map(mvName) } : null; } },
    ] },
};
/* Strategies without a plan of their own borrow the closest one (a combination by its first part). */
function mxPlanKey(key) {
  if (MX_PLANS[key]) return key;
  const lbl = String(key || '');
  const hit = Object.keys(MX_PLANS).find(k => lbl.includes(MX_PLANS[k].label));
  return hit || 'speed:tr';
}
/* Setters first (a team without its setter has no plan), support last, unless a plan says otherwise. */
function mxRoleWeight(r) { return r.weight || (r.id === 'setter' ? 1.2 : r.id === 'support' ? .85 : 1); }
function mxPlanAssign(plan, picks) {
  /* Each pick takes the role it fits best that still has room; picks that fit nothing are "flex". */
  const pool = mxPlanPool(), filled = {}, roleOf = {};
  for (const r of plan.roles) filled[r.id] = 0;
  const scored = picks.map(id => { const c = pool.find(x => x.id === id); return { id, c, fits: c ? plan.roles.map(r => ({ r, x: r.test(c) })).filter(o => o.x) : [] }; });
  scored.sort((a, b) => a.fits.length - b.fits.length);
  const w = o => o.x.fit * mxRoleWeight(o.r);
  for (const s of scored) {
    const open = s.fits.filter(o => filled[o.r.id] < o.r.need).sort((a, b) => w(b) - w(a))[0] || s.fits.sort((a, b) => w(b) - w(a))[0];
    roleOf[s.id] = open ? open.r : null; if (open) filled[open.r.id]++;
  }
  return { filled, roleOf };
}
function mxPlanWeak(picks) {
  const pool = mxPlanPool(), weak = {}, stab = new Set();
  for (const id of picks) { const c = pool.find(x => x.id === id); if (!c) continue;
    for (const T of TYPES) if (mxDefMult(T, c.t, c.ab.slice(0, 1), '', true) >= 2) weak[T] = (weak[T] || 0) + 1;
    for (const t of c.t) stab.add(t); }
  const hitByTeam = new Set(TYPES.filter(T => [...stab].some(a => mult(a, [T]) >= 2)));
  return { weak, stab, hitByTeam };
}
/* The suggestions for the next slot, best first, each with its reasons. */
function mxPlanSuggest(key, picks, { role = '', n = 40 } = {}) {
  const pk = mxPlanKey(key), plan = MX_PLANS[pk], pool = mxPlanPool(), scope = mxScope(), A = mxArchAgg(scope);
  const fa = A.facet[key] || A.arch[key] || A.arch[plan.label] || A.facet[pk];
  const all = mxAgg(scope).sp;
  const { filled } = mxPlanAssign(plan, picks), W = mxPlanWeak(picks);
  const fams = new Set(picks.map(id => (pool.find(x => x.id === id) || {}).base));
  const hasMega = picks.some(id => (mxSp(id) || {}).mg);
  const out = [];
  for (const c of pool) {
    if (fams.has(c.base)) continue;
    const fits = plan.roles.map(r => ({ r, x: r.test(c) })).filter(o => o.x && (!role || o.r.id === role));
    if (!fits.length) continue;
    /* the role it would fill: the best fit among roles with room, setters first (a team without its
       setter has no plan), support last */
    const ranked = fits.map(o => ({ ...o, w: o.x.fit * mxRoleWeight(o.r) * (filled[o.r.id] < o.r.need ? 1 : .35) })).sort((a, b) => b.w - a.w), best = ranked[0];
    let score = best.w * 50; const good = [], bad = [];
    const also = ranked.slice(1).filter(o => o.x.fit >= .45).map(o => 'also ' + o.r.label.toLowerCase());
    /* type variety: resist what the picks share, don't add to it, hit what they can't */
    for (const T of TYPES) {
      const m = mxDefMult(T, c.t, c.ab.slice(0, 1), '', true), k = W.weak[T] || 0;
      if (k >= 2 && m < 1) { score += 7; good.push(`${m === 0 ? 'immune to' : 'resists'} ${T} (${k} picks weak)`); }
      else if (k === 1 && m < 1) score += 2;
      if (m >= 2 && k >= 1) { score -= k >= 2 ? 10 : 6; bad.push(`${k + 1}${k + 1 === 2 ? 'nd' : 'rd'} weak to ${T}`); }
    }
    if (picks.length) {
      const adds = TYPES.filter(T => !W.hitByTeam.has(T) && c.t.some(a => mult(a, [T]) >= 2));
      if (adds.length) { score += Math.min(8, adds.length * 1.5); good.push('hits ' + adds.slice(0, 3).join(', ') + ' super-effectively'); }
      const dup = c.t.filter(t => W.stab.has(t));
      if (dup.length) { score -= 3 * dup.length; bad.push('another ' + dup.join('/') + ' type'); }
    }
    if (c.mega && hasMega) { score -= 14; bad.push('a second Mega (only one Mega Evolves)'); }
    /* what tournament teams do: a small bonus, and a tag either way */
    const used = fa ? ((c.mega ? fa.megas[c.id] : fa.mons[c.base]) || 0) / (fa.n || 1) : 0;
    const usage = (all[c.base] || {}).usage || 0;
    score += Math.min(6, used * 30);
    const tag = used >= .02 ? `on ${pct(used, 0)} of ${plan.label} teams` : usage < .01 ? 'rarely used' : '';
    out.push({ id: c.id, c, role: best.r, fit: best.x.fit, why: [...best.x.why, ...also], good, bad, score, used, tag, rare: usage < .01 });
  }
  out.sort((a, b) => b.score - a.score);
  /* one entry per species: its best form */
  const seen = new Set(), res = [];
  for (const x of out) { if (seen.has(x.c.base)) continue; seen.add(x.c.base); res.push(x); if (res.length >= n) break; }
  return res;
}

/* ---- the panel ---- */
function planSlotsHTML(key, picks, assign) {
  const cells = [0, 1, 2, 3, 4, 5].map(i => {
    const id = picks[i]; if (!id) return `<div class="plSlot empty"><span>${i + 1}</span></div>`;
    const r = assign.roleOf[id];
    return `<div class="plSlot">${spriteImg(id)}<b>${esc(formName(id))}</b><span class="plRole">${r ? esc(r.label) : 'flex'}</span><button class="plX" data-action="planDel" data-id="${esc(id)}" data-tip="Remove">✕</button></div>`;
  }).join('');
  return `<div class="plSlots">${cells}</div>`;
}
function planCheckHTML(plan, picks, assign) {
  const W = mxPlanWeak(picks);
  const roles = plan.roles.map(r => { const f = assign.filled[r.id] || 0; return `<span class="plNeed ${f >= r.need ? 'ok' : ''}" data-tip="${esc(r.label)}: ${f} of ${r.need}">${f >= r.need ? '✓' : f + '/' + r.need} ${esc(r.label)}</span>`; }).join('');
  const shared = Object.entries(W.weak).filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1]);
  const gaps = TYPES.filter(T => !W.hitByTeam.has(T));
  return `<div class="plCheck"><div class="plRow"><span class="tiny dim">ROLES</span>${roles}</div>
    <div class="plRow"><span class="tiny dim">SHARED WEAKNESSES</span>${shared.length ? shared.map(([T, k]) => `<span class="plWeak">${typeBadge(T, true)}<b>${k}</b></span>`).join('') : `<span class="dim small">${picks.length ? 'none yet' : 'add a Pokémon'}</span>`}</div>
    ${picks.length ? `<div class="plRow"><span class="tiny dim" data-tip="Types none of the picks' own types hit super-effectively">NOT HIT BY ITS TYPES</span>${gaps.slice(0, 9).map(T => typeBadge(T, true)).join('') || '<span class="dim small">nothing: the types cover the chart</span>'}</div>` : ''}</div>`;
}
function planRowHTML(x) {
  const L = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'], s = x.c.s;
  return `<div class="plSug" data-action="planAdd" data-id="${esc(x.id)}" data-tip="${esc(formName(x.id))} · ${s.s.map((v, i) => L[i] + ' ' + v).join(' / ')}<br>Click to add">
    <img class="spr" src="${esc(sdSprite(x.c.s))}" loading="lazy" alt="" onerror="this.style.visibility='hidden'"><div class="plSm"><div class="plN"><b>${esc(formName(x.id))}</b>${typesHTML(x.id)}<span class="plRoleTag">${esc(x.role.label)}</span>${x.tag ? `<span class="plTag ${x.rare ? 'rare' : ''}">${esc(x.tag)}</span>` : ''}</div>
      <div class="plWhy">${x.why.map(w => `<span>${esc(w)}</span>`).join('')}${x.good.slice(0, 2).map(w => `<span class="good">${esc(w)}</span>`).join('')}${x.bad.slice(0, 2).map(w => `<span class="bad">${esc(w)}</span>`).join('')}</div></div>
    <span class="plFit" data-tip="How well it fits the role on its stats and moves: ${Math.round(x.fit * 100)} of 100. The order also weighs type variety and the roles still missing.">${bar(x.fit, 1, x.fit >= .75 ? 'gold' : '')}</span><button class="plAdd" data-action="planAdd" data-id="${esc(x.id)}">＋</button></div>`;
}
/* The planner: slots, the team check, and suggestions by role. */
function planHTML(key) {
  const pk = mxPlanKey(key), plan = MX_PLANS[pk];
  if (S.plan.key !== key) { S.plan.key = key; }
  const picks = (S.plan.ids || []).filter(id => mxSp(id)).slice(0, 6), assign = mxPlanAssign(plan, picks);
  const roleOpts = [['', 'Best next', 'Whatever helps most now: the role still missing, type variety, then fit'], ...plan.roles.map(r => [r.id, r.label])];
  const role = ptab('plan.role', roleOpts);
  const list = picks.length >= 6 ? [] : mxPlanSuggest(key, picks, { role, n: 40 });
  const acts = `<button class="btn small primary" data-action="planDeck" ${picks.length ? '' : 'disabled'} data-tip="Opens the team builder with these six saved, with their usual sets where tournaments have them">Build it in the Deck ›</button><button class="btn small" data-action="planCounter" ${picks.length ? '' : 'disabled'} data-tip="Read this team against the meta on Counter">Check it in Counter ›</button><button class="btn small" data-action="planClear" ${picks.length ? '' : 'disabled'}>Clear</button>`;
  return `<div class="plan"><p class="plBlurb">${esc(plan.blurb)}${pk !== key ? ` <span class="dim">(using the ${esc(plan.label)} plan)</span>` : ''}</p>${planSlotsHTML(key, picks, assign)}<div class="plActs">${acts}</div>${planCheckHTML(plan, picks, assign)}
    <div class="plSugHead">${ptabsHTML('plan.role', roleOpts)}<span class="dim small">${picks.length >= 6 ? 'Six picked.' : 'click one to add it · tags say how tournament teams use it'}</span></div>
    <div class="plList">${list.map(planRowHTML).join('') || (picks.length >= 6 ? '<div class="empty">The team is full. Remove one to see suggestions.</div>' : '<div class="empty">Nothing fits this role.</div>')}</div></div>`;
}
MX_ACT.planAdd = el => { const a = S.plan.ids || []; if (a.length < 6 && !a.includes(el.dataset.id)) S.plan.ids = [...a, el.dataset.id]; render(); };
MX_ACT.planDel = el => { S.plan.ids = (S.plan.ids || []).filter(x => x !== el.dataset.id); render(); };
MX_ACT.planClear = () => { S.plan.ids = []; render(); };
MX_ACT.planCounter = () => { if (!(S.plan.ids || []).length) return; S.page = 'counter'; S.ct.target = 'list'; S.ct.mons = S.plan.ids.slice(); render(); };
/* To the Deck as a saved team: usual sets where tournaments have them, otherwise the species alone. */
MX_ACT.planDeck = () => {
  const ids = (S.plan.ids || []).filter(id => mxSp(id)); if (!ids.length) return;
  const label = (MX_PLANS[mxPlanKey(S.plan.key)] || {}).label || 'Plan';
  const sets = {};
  for (const id of ids) {
    const s = mxSp(id), base = s.mg ? toId(s.bs) : id, u = mxUsual(base);
    const mv = u && u.a ? u.moves.slice(0, 4).map(mxMoveName) : []; while (mv.length < 4) mv.push('');
    sets[id] = { moves: mv, item: s.mg ? (MX.dex.items[toId(s.stone)] || { n: s.stone || '' }).n : (u && u.a ? u.item : ''), ability: s.mg ? s.ab[0] : (u && u.a ? u.ability : s.ab[0]), nature: u && u.a ? u.nature : '', sp: [0, 0, 0, 0, 0, 0] };
  }
  const name = `${label} plan`;
  if (!mxOnSite()) { toast('Open Meta from its site to send a team to the Deck'); return; }
  mxHandoff('deck', 'teams', { teams: [{ name, ids, sets, savedAt: new Date().toISOString() }] }, name);
};
