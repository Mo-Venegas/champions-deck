/* ===== Sources: one popup for data, sharing and checks ===== */
let MX_SELFCHECK = null;
MX_RENDER.sources = () => {
  const st = mxSourceStatus();
  const counts = {
    lp: () => { const n = Object.values(MX.events).filter(e => e.src === 'lp').length; return `${num(n)} events`; },
    vgc: () => { const n = Object.values(MX.events).filter(e => e.src === 'vgc').length; return `${num(n)} events`; },
    cbd: () => { const L = MX.snap.ladder.cbd; return L ? `${Object.keys(L.Doubles || {}).length} Pokémon` : ''; },
    smogon: () => { const L = MX.snap.ladder.smogon['vgc-bo1']; return L ? `${num(L.battles)} battles` : ''; },
    replays: () => `${num(MX.replays.length)} games`,
    vr: () => `${num((MX.snap.replicas || []).length)} teams`,
  };
  const rows = MX_JOBS.map(j => {
    const s = st[j.key === 'replays' ? 'showdown' : j.key] || st[j.key];
    const running = MX_SYNC.busy && MX_SYNC.cur === j.key;
    const state = running ? 'busy' : !s ? 'none' : s.ok === false ? (j.relay ? 'warnd' : 'bad') : 'ok';
    const off = j.relay && !S.sync.relay;
    return `<div class="srcRow"><i class="dot ${off ? 'none' : state}"></i><b>${esc(j.label)}</b><span class="dim small">${esc(j.site)}</span><span class="spacer"></span><span class="small">${counts[j.key] ? counts[j.key]() : ''}</span><span class="dim small" data-tip="${s && s.error ? esc(s.error) : ''}">${off ? 'relay off' : running ? 'updating…' : s && s.ok === false ? (j.relay ? 'relay down · baked data kept, retries later' : 'failed') : s ? ago(s.at) : 'not yet'}</span></div>`;
  }).join('');
  const sc = MX_SELFCHECK;
  return `<div class="modalTop"><h2>Sources</h2><span class="spacer"></span><button class="closeBtn" data-action="closeModal">Close</button></div>
  <div class="srcList">${rows}</div>
  <div class="row" style="margin:10px 0 4px">${MX_SYNC.busy ? `<button class="btn small" data-action="syncStop">Stop</button><span class="small warn">${esc(MX_SYNC.msg)}</span>` : `<button class="btn small primary" data-action="syncNow">Update everything now</button>`}
    <button class="ftog ${S.sync.auto ? 'on' : ''}" data-action="toggle" data-path="sync.auto" data-tip="Check every source when the app opens; each one only when it is due">Update on open</button>
    <button class="ftog ${S.sync.relay ? 'on' : ''}" data-action="toggle" data-path="sync.relay" data-tip="Official events and rental codes come from sites that block direct reads, so they go through this site's own relay, which keeps a shared copy. Off: they stay as baked into this file.">Use relay</button></div>
  <div class="srcGrid">
    <div class="srcCard"><b>Share</b><span class="dim small">A new copy of this file with everything above baked in. It works on its own and keeps updating.</span><button class="btn small" data-action="saveCopy">Save a copy</button></div>
    <div class="srcCard"><b>Pokémon data</b><span class="dim small">From ${esc((MX.dex.source && MX.dex.source.file) || '?')}. For a new regulation, load the newest Champions Deck file.</span><button class="btn small" data-action="pick" data-input="deckInput">Load Champions Deck file…</button><input type="file" id="deckInput" accept=".html,.htm" data-action="deckFile" hidden></div>
    <div class="srcCard"><b>Your games</b><span class="dim small">${MX_MINE.length ? MX_MINE.length + ' imported. ' : ''}Match Extract's All-Games file or a Champions Deck backup.</span><button class="btn small" data-action="pick" data-input="mineInput">Import games…</button><input type="file" id="mineInput" accept=".json" data-action="mineFile" hidden></div>
    ${driveCardHTML()}
    <div class="srcCard"><b>Your notes</b><span class="dim small">${Object.keys(S.notes).length} Pokémon notes, kept in this browser.</span><span class="row"><button class="btn small" data-action="backup">Back up</button><button class="btn small" data-action="pick" data-input="restoreInput">Restore…</button></span><input type="file" id="restoreInput" accept=".json" data-action="restoreFile" hidden></div>
  </div>
  <div class="row" style="margin-top:10px"><button class="btn tiny" data-action="selfCheck">Self-check</button>${sc ? `<span class="small ${sc.fail.length ? 'bad' : 'good'}">${sc.pass} passed${sc.fail.length ? ', ' + sc.fail.length + ' failed: ' + esc(sc.fail.slice(0, 3).join('; ')) : ''}</span>` : ''}<span class="spacer"></span><span class="dim small">Champions Meta v${APP_VERSION} · data in this file from ${esc(shortDate(MX.baked.generatedAt))}</span></div>
  <details class="mxCredits"><summary>Credits and legal</summary><p class="dim small">Pokémon data comes from <a href="https://github.com/smogon/pokemon-showdown" target="_blank" rel="noopener">Pokémon Showdown</a> (MIT, Copyright (c) 2011-2026 Guangcong Luo and other contributors, pokemonshowdown.com) through Champions Deck. Tournament teams and results come from Limitless, Victory Road, championsbattledata.com and Pokémon Showdown replays, read directly or through this site's own relay; usage from Smogon's statistics. Each belongs to its site; this app links back to them.</p><p class="dim small">Pictures come from Pokémon Showdown and the PokeAPI sprite collection; Pokémon images are Copyright The Pokémon Company. Pokémon and Pokémon character names are trademarks of Nintendo, Creatures and Game Freak. Champions Meta is a free, unofficial fan tool, not affiliated with or endorsed by them.</p><p class="dim small">No accounts, ads or tracking; your data stays in this browser, and Google Drive (optional) only sees this app's own files. <a href="https://champions-deck.com/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="https://champions-deck.com/about" target="_blank" rel="noopener">About</a>.</p><p class="dim small">MIT License: Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</p></details>`;
};

/* ---- self-check: the app's logic against fixed cases, run in the page ----
   Outcomes, not mechanisms: what a name resolves to, what a team is classified as, what a type
   does to a Pokémon, that packing round-trips. */
function mxSelfCheck() {
  let pass = 0; const fail = [];
  const eq = (a, b, what) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else fail.push(`${what}: ${JSON.stringify(a)}`); };
  const ok = (c, what) => { if (c) pass++; else fail.push(what); };
  try {
    const R = mxResolver(MX.dex);
    eq(R.resolve('Indeedee-F'), 'indeedeef', 'Indeedee-F');
    eq(R.resolve('Floette'), 'floetteeternal', 'Floette');
    eq(R.resolve('Charizard-Mega-Y'), 'charizard', 'Mega name');
    eq(R.resolve('Alcremie Rainbow Swirl'), 'alcremie', 'cosmetic form');
    eq(R.megaOf('charizard', 'Charizardite Y'), 'charizardmegay', 'stone');
    eq(R.megaOf('garchomp', 'Charizardite Y'), null, 'wrong stone');
    const mk = (p, pl, w, l, mons) => ({ player: p, name: p, placing: pl, record: { wins: w, losses: l, ties: 0 }, decklist: mons.map(([id, item, ability, attacks]) => ({ id, item, ability, attacks, nature: 'Jolly' })) });
    const P = mxNormLimitless({ id: 'x', name: 'T', date: '2026-10-01T15:00:00Z', players: 4, format: 'M-C' }, [
      mk('a', 1, 3, 0, [['charizard', 'Charizardite Y', 'Blaze', ['Heat Wave', 'Protect']], ['farigiraf', 'Sitrus Berry', 'Armor Tail', ['Trick Room', 'Psychic']]]),
      mk('b', 2, 2, 1, [['pelipper', 'Focus Sash', 'Drizzle', ['Hurricane', 'Tailwind']], ['archaludon', 'Leftovers', 'Stamina', ['Electro Shot']]]),
      mk('c', 3, 1, 2, [['rillaboom', 'Life Orb', 'Grassy Surge', ['Fake Out', 'Grassy Glide']], ['sneasler', 'Grassy Seed', 'Unburden', ['Close Combat', 'Fake Out']]]),
    ], [{ round: 1, phase: 1, player1: 'a', player2: 'b', winner: 'a' }, { round: 2, phase: 2, player1: 'a', player2: 'c', winner: 'a' }, { round: 2, phase: 2, player1: 'b', player2: 'x' }], R);
    eq(P.matches.length, 2, 'matches between known teams');
    const back = mxUnpackSnap(JSON.parse(JSON.stringify(mxPackSnap({ events: [P.event], teams: P.teams, matches: P.matches }))));
    eq(back.teams.map(t => t.mons.map(m => m.mv)), P.teams.map(t => t.mons.map(m => m.mv)), 'pack round trip');
    for (const t of P.teams) { t.E = P.event; t.ids = t.mons.map(m => m.s); for (const m of t.mons) m._mv = m.mv.map(toId); mxTagTeam(t); }
    eq(P.teams.map(t => t.arch), ['Sun · Trick Room', 'Rain · Tailwind', 'Grassy Terrain'], 'strategies');
    /* 1.3.0: who sets each part, and the families a team sits in. */
    eq([P.teams[0].facets.setters['weather:sun'], P.teams[0].facets.setters['speed:tr'], P.teams[1].facets.setters['speed:tw'], P.teams[2].facets.setters['terrain:grassy']], [['charizardmegay'], ['farigiraf'], ['pelipper'], ['rillaboom']], 'setters');
    eq(P.teams.map(mxTeamFamilyKeys), [['weather:sun', 'speed:tr'], ['weather:rain', 'speed:tw'], ['terrain:grassy']], 'families');
    /* Who knocked out whom, from a replay log: a move KO, recoil (nobody's KO), Rocky Helmet ([of]). */
    const rr = mxReadReplay('|player|p1|Me|\n|player|p2|Them|\n|poke|p1|Talonflame, L50|\n|poke|p1|Garchomp, L50|\n|poke|p2|Sneasler, L50|\n|poke|p2|Gholdengo, L50|\n|switch|p1a: Bird|Talonflame, L50|100/100\n|switch|p1b: Garchomp|Garchomp, L50|100/100\n|switch|p2a: Sneasler|Sneasler, L50|100/100\n|switch|p2b: Gholdengo|Gholdengo, L50|100/100\n|turn|1\n|move|p1a: Bird|Brave Bird|p2a: Sneasler\n|-damage|p2a: Sneasler|0 fnt\n|faint|p2a: Sneasler\n|-damage|p1a: Bird|0 fnt|[from] Recoil\n|faint|p1a: Bird\n|turn|2\n|move|p1b: Garchomp|Dragon Claw|p2b: Gholdengo\n|-damage|p1b: Garchomp|0 fnt|[from] item: Rocky Helmet|[of] p2b: Gholdengo\n|faint|p1b: Garchomp\n|win|Them', { opponent: 'Them', you: { mons: ['talonflame', 'garchomp'] }, opp: { mons: ['sneasler', 'gholdengo'] } });
    eq(rr && rr.ko.map(k => [k.t, k.side, k.on, k.by]), [[1, 'opp', 'sneasler', 'talonflame'], [1, 'you', 'talonflame', null], [2, 'you', 'garchomp', 'gholdengo']], 'knockouts from a replay');
    /* 2.0.0: the rough damage read. Immunities give nothing; full bulk never takes more than none; a
       super-effective STAB hit outdoes a resisted one; spread moves are cut to 0.75. */
    const u = (form, nature, ab) => ({ id: form, form, nature, ab: ab || [], item: '', attacks: [] });
    const eqk = mxDamage(u('garchomp', 'Jolly'), u('salamence', 'Jolly'), 'earthquake'), stone = mxDamage(u('garchomp', 'Jolly'), u('incineroar', 'Adamant'), 'earthquake');
    ok(eqk && eqk.eff === 0 && eqk.hi === 0, 'damage: Ground into Flying is nothing');
    ok(stone && stone.eff === 2 && stone.lo < stone.hi && stone.spread, `damage: Earthquake into Incineroar ${Math.round(stone.lo * 100)}–${Math.round(stone.hi * 100)}%, spread`);
    ok(mxDamage(u('garchomp', 'Jolly'), u('incineroar'), 'dragonclaw').hi < stone.hi, 'damage: neutral Dragon Claw below super-effective Earthquake');
    /* top-cut conversion averages to 1 over every team in events with a cut; on-paper power stays in 0–1 */
    const cv = mxConversion(mxScope()), pw = mxPower(mxScope());
    ok(cv.base > 0 && cv.base < 1, `conversion base ${pct(cv.base, 0)} of teams reach top cut`);
    ok(pw.rows.length > 100 && pw.rows.every(r => r.score >= 0 && r.score <= 1), `power on paper for ${pw.rows.length} Pokémon, all 0–100`);
    eq(mxDefMult('Ground', ['Dragon'], ['levitate'], '', true), 0, 'Levitate');
    eq(mxDefMult('Fire', ['Grass', 'Steel'], ['thickfat'], '', true), 2, 'Thick Fat');
    eq(mxDefMult('Ice', ['Dragon', 'Ground'], ['filter'], '', true), 3, 'Filter');
    eq(mxBattler({ s: 'garchomp', m: 'garchompmegaz', a: 'Rough Skin', i: 'Garchompite Z', mv: [] }).ab, ['levitate'], 'Mega ability');
    ok(mxNotesFor(mxBattler({ s: 'kingambit', m: null, a: 'Defiant', i: '', mv: [] })).some(n => n.id === 'darkprank'), 'Prankster vs Dark');
    const G = mxGroupBattlers(P.teams, true), c = mxBestAttackCombos(G, 1, true, 18);
    ok(c.every(x => Math.abs(x.se - G.filter(b => mxDefMult(x.types[0], b.types, b.ab, b.it, true) >= 2).length / G.length) < 1e-9), 'coverage weights');
    ok(wilson(3, 3)[0] < .5, 'Wilson');
    const lg = mxParseReplayLog('|player|p1|A|1|1500\n|player|p2|B|2|1400\n|poke|p1|Charizard, L50|\n|poke|p2|Pelipper, L50|\n|switch|p1a: Z|Charizard, L50|100/100\n|turn|1\n|detailschange|p1a: Z|Charizard-Mega-Y, L50\n|win|A');
    eq([lg.sides.p1.leads, lg.sides.p1.mega, lg.winner], [['Charizard'], 'Charizard-Mega-Y', 1], 'replay log');
    const emb = mxParseEmbedded('<scr' + 'ipt type="application/json" data-sveltekit-fetched data-url="https://mew.limitlesstcg.com/labs/data/vgc/teamlist?x=1">' + JSON.stringify({ body: JSON.stringify({ ok: true, message: [{ id: 'excadrill' }] }) }) + '<' + '/script>');
    eq(emb.teamlist, [{ id: 'excadrill' }], 'official page data');
    ok(!!(MX_SELF && MX_SELF.main && MX_SELF.main.includes('const APP_VERSION')), 'the app can copy itself');
    /* And/Or type filter: Dragon And Ground is a dual type; Or is either. State restored after. */
    const keep = { types: S.pk.types, tmode: S.pk.tmode, q: S.pk.q };
    S.pk.q = ''; S.pk.types = ['Dragon', 'Ground']; S.pk.tmode = 'and';
    const andList = mxPickList(); S.pk.tmode = 'or'; const orList = mxPickList();
    Object.assign(S.pk, keep);
    ok(andList.includes('garchomp') && !andList.includes('salamence'), 'And: Dragon/Ground only');
    ok(orList.includes('garchomp') && orList.includes('salamence') && orList.length > andList.length, 'Or: either type');
    /* Baked and fetched data merge without counting anything twice. */
    eq(new Set(MX.matches.map(m => m.a + '|' + m.b + '|' + m.r)).size, MX.matches.length, 'no match counted twice');
    eq(new Set(MX.teams.map(t => t.id)).size, MX.teams.length, 'no team counted twice');
    /* 2.2.0: the team planner reads stats, learnsets and abilities. An empty Trick Room plan starts
       with a setter that learns Trick Room; its slow attackers are slow; a team weak to Fighting twice
       is offered something that doesn't add a third; a second Mega is never the top pick. */
    const trTop = mxPlanSuggest('speed:tr', [], { n: 5 });
    ok(trTop[0] && trTop[0].role.id === 'setter' && mxPlanPool().find(c => c.id === trTop[0].id).learn.has('trickroom'), 'plan: Trick Room starts with a setter');
    ok(mxPlanSuggest('speed:tr', [], { role: 'attacker', n: 20 }).every(x => x.c.spe <= 65 && x.c.off >= 95), 'plan: slow attackers are slow and strong');
    const two = ['kingambit', 'tyranitar'].filter(id => mxSp(id)), weak2 = mxPlanWeak(two).weak.Fighting || 0;
    ok(weak2 < 2 || mxPlanSuggest('speed:tr', two, { n: 1 }).every(x => mxDefMult('Fighting', x.c.t, x.c.ab.slice(0, 1), '', true) < 2), 'plan: no third Fighting weakness on top');
    const megaPick = mxPlanPool().find(c => c.mega && c.spe <= 65);
    ok(!megaPick || !(mxPlanSuggest('speed:tr', [megaPick.id], { n: 1 })[0] || { c: {} }).c.mega, 'plan: no second Mega on top');
  } catch (e) { fail.push('threw: ' + e.message); }
  return { pass, fail };
}

