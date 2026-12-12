/* The extraction pipeline: a recording or screenshots in, Match records out.

   Built around Pokémon Champions' real screens (see screens.js and profiles.js):
   - Team select and Standing By are spotted by their crimson card column (cheap colour test
     twice a second) and a full-resolution frame of each is kept. Afterwards they give: your
     six with held items (read), your picks in order (lime cards, numbered), their six icons,
     their trainer name.
   - Battle text floats over the arena with no box. Each sample runs the white-text filter on
     the text band; when the filtered text has changed and then held still, it is OCR'd once.
     Ability/item popups (left = yours, right = theirs) and your move buttons work the same way.
   - Every few seconds a whole-frame read catches Ranked/Casual, Double/Single Battle, names.
   The timeline is then split into matches at each team screen and each match is built.

   SCREENSHOTS: the same readers run on each image, in capture order. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const V = CME.vision;
  const S = () => CME.screens;

  const BATTLE_TYPES = new Set(['move', 'switch_in', 'switch_out', 'faint', 'effect', 'stat', 'item', 'ability', 'mega', 'mega_react', 'status', 'weather', 'terrain', 'field', 'prompt', 'turn']);
  /* White-text filter settings per region: popups and move buttons sit on panels, so their
     "dark" is lighter than the shadow under floating text. */
  const MASK = {
    message: { white: 190, dark: 140, full: 110 },
    popupYou: { white: 185, dark: 150, full: 140 },
    popupOpp: { white: 185, dark: 150, full: 140 },
    moveMenu: { white: 185, dark: 150, full: 420 },
  };
  const MIN_INK = { message: 0.003, popupYou: 0.004, popupOpp: 0.004, moveMenu: 0.006 };
  /* Is it worth OCR? (2026-10-04) Measured on the owner's recordings, about nine reads in ten were arena
     lights, sparkles and the HUD read as gibberish: in a 19-turn game 2,540 OCR calls gave 210
     useful reads. Two cheap tests now come first:
     - Your move buttons are read only while you pick a move (the purple Battle Info button is
       lit, screens.isSelecting): every useful move-menu read in three games was taken then,
       and 87% of the junk ones were not. Battle text and popups are not gated by this: the
       test fired once during Aurora Veil's purple animation, with a message on screen.
     - Battle text and popups are read only when the ink is shaped like lettering
       (vision.textMask().shape): many small blobs of about one size, where lights and the HUD
       are a few big ones. Either the largest blob holds at most 35% of the ink with at least 6
       letter-sized blobs, or there are at least 20 letter-sized blobs making up 40% of them
       (a popup on the bright casual stadium sits next to a big lit patch).
     Tuned on Diex (ranked doubles) and A Z (ranked singles), checked on Jackson (casual
     doubles, not used for tuning): 5,289 reads, no useful one lost, 37% fewer OCR calls.
     CME.noTextFilter turns both tests off, for measuring. */
  const TEXT_GATE = { biggest: 0.35, glyphs: 6, manyGlyphs: 20, glyphShare: 0.4 };
  function worthReading(name, mask, selecting) {
    if (CME.noTextFilter) return true;
    if (name === 'moveMenu') return selecting;
    const s = mask.shape, G = TEXT_GATE;
    return (s.biggest <= G.biggest && s.glyphs >= G.glyphs) || (s.glyphs >= G.manyGlyphs && s.glyphShare >= G.glyphShare);
  }
  /* A read that says something with every Pokémon named recognised. */
  function understood(parser, region, raw) {
    const text = CME.keepSentences(parser, CME.regionText(region, raw));
    if (!text) return false;
    const evs = parser.parse(text).filter(e => e.type !== 'text');
    return evs.length > 0 && !evs.some(e => e.mon && e.mon.unresolved);
  }
  /* Seconds of video between reads of each region. */
  const PERIOD = { message: 0.4, popupYou: 0.6, popupOpp: 0.6, moveMenu: 1.0 };

  /* Team select vs Standing By vs neither, from a small copy of the frame. Both have the
     crimson opponent column; team select's own column is much wider (names and items). */
  function teamScreenKind(src) {
    const c = V.snapshot(src, 320), g = V.ctx2d(c);
    const P = { c, w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
    const C = S().COLORS;
    const opp = S().findColumn(P, C.crimson, 0.5, 1.0);
    /* A column of six similar cards, not the two big panels of the in-battle target picker. */
    if (!opp || opp.x1 - opp.x0 < 0.07 || opp.x1 - opp.x0 > 0.2) return null;
    const rows = S().findRows(P, C.crimson, opp.x0, opp.x1);
    const hs = rows.map(r => r.y1 - r.y0);
    if (rows.length < 5 || rows.length > 8 || Math.max(...hs) > 0.16) return null;
    const youTest = (r, gg, b) => C.purple(r, gg, b) || C.lime(r, gg, b) || C.light(r, gg, b);
    const you = S().findColumn(P, youTest, 0.0, 0.5, 0.12, 0.85, 0.25);
    if (!you || you.x1 - you.x0 > 0.3) return null;
    return (you.x1 - you.x0) > (opp.x1 - opp.x0) * 1.4 ? 'select' : 'standby';
  }

  class Extractor {
    constructor({ lexicon, ocr, icons, profiles, deck }) {
      this.lex = lexicon; this.ocr = ocr; this.icons = icons; this.profiles = profiles; this.deck = deck || null;
      this.parser = new CME.MessageParser(lexicon);
      this.builder = new CME.MatchBuilder(lexicon);
    }

    /* Your team builder backup is re-read for every extraction, since teams change often. */
    async refreshDeck() {
      /* Teams from Google Drive: the newest save, if the sign-in from the last hour still holds. */
      if (CME.drive && CME.app && CME.app.config && CME.app.config.teamsFrom === 'drive') await CME.drive.refreshIfSignedIn();
      try { const d = await CME.store.deck(); if (d && d.ok) { this.deck = d; CME.deckTeams = d.teams || []; } } catch { }
      return this.deck;
    }

    /* ======================= VIDEO ======================= */
    async video(file, opts = {}, ui = {}) {
      const status = ui.status || (() => {}), progress = ui.progress || (() => {});
      const signal = opts.signal;
      /* WebCodecs decoding when available (fast, works with the window hidden); <video>
         playback otherwise, or if this file's format is not one it can demux. */
      let src = opts.source || null, decoder = src ? 'given' : 'webcodecs', why = null;
      if (!src && CME.CodecSource.supported()) {
        try { src = new CME.CodecSource(file); await src.ready; }
        catch (e) {
          why = String(e && e.message || e);
          /* 1.0.0: an MP4 whose frames aren't there (a stream that broke off: a header and a few KB, 2026-12-08) has
             nothing to play either; playing it hung the reader. Said and skipped. */
          if (/Could not find the frames|No video track/i.test(why)) throw new Error(`${file.name} has no video frames in it (${file.size ? Math.max(1, Math.round(file.size / 1024)) + ' KB, ' : ''}probably a piece of a stream that broke off). Nothing to read.`);
          console.warn('WebCodecs path unavailable, using <video>:', e); src = null; if (/hvc1|hev1/i.test(why) && CME.app) CME.app.hevcSeen = true;
        }
      } else if (!src) why = 'this browser has no WebCodecs';
      if (!src) { src = new CME.VideoSource(file); decoder = 'playback'; }
      await src.ready;
      src.onFallback = () => { decoder = 'seeking'; status('The window was hidden, so video playback paused; continuing frame by frame (slower). Keep this window visible for full speed.'); };
      const W = src.width, H = src.height, dur = src.duration;
      /* Any screen (2026-10-18): a few frames spread over the recording show where the picture
         is (black borders) and where the HUD sits; every sample is then brought to the layout
         the readers were measured on. the owner's iPhone recordings pass through untouched. */
      status('Measuring the picture...');
      const geo = CME.geometry.measure(await CME.geometry.sampleFrames(src, dur, 16, signal), { size: [W, H] });
      const toRef = CME.geometry.mapper(geo);
      /* Small pictures (a 720p Switch or phone): team-select items and move buttons read better
         from a copy drawn 1080 tall straight from the video (measured on 720p: items 23 of 24
         against 17 of 24; move buttons 7 of 14 reads against 2). Battle text and popups read
         better at the picture's own size, so only those two readers ask for it. */
      const toRefHi = toRef.h < 1000 ? CME.geometry.mapper(geo, { minH: 1080 }) : null;
      const profile = this.profiles.forSize(toRef.w, toRef.h);
      const report = { file: file.name, width: W, height: H, duration: dur, profile: profile.key, decoder, decoderNote: why, geometry: CME.geometry.describe(geo) };
      if (decoder === 'playback') status(`Fast decoding isn't available (${why}); reading by playback, which can miss text.`);
      CME.store.log({ kind: 'extract-start', file: file.name, size: file.size, width: W, height: H, duration: dur, decoder, why });
      CME.store.log({ kind: 'extract-geometry', file: file.name, geometry: report.geometry, rect: geo.rect, aspect: geo.aspect, landmarks: geo.landmarks, found: geo.found, mappedTo: [toRef.w, toRef.h] });

      await Promise.all([this.ocr.init(status), this.icons.loadSprites(), this.refreshDeck()]);
      status('Reading the recording...');
      const St = new ScanState(this, profile, { sweepEvery: opts.sweepEvery || 3, onLine: ui.line, onFrame: ui.frame });
      const t0 = performance.now();
      await src.scan({
        from: opts.from || 0, to: opts.to || null, interval: opts.interval || 0.2, speed: opts.speed || 4, signal,
        onSample: (v, t) => St.sample(toRef(v), t, toRefHi && (() => toRefHi(v))),
        shouldWait: () => this.ocr.pending > this.ocr.size * 4,
        waitFor: () => this.ocr.waitBelow(this.ocr.size * 4),
        onProgress: f => progress('scan', f),
      });
      status('Finishing text recognition...');
      await St.drain();
      report.scanSeconds = Math.round((performance.now() - t0) / 1000);
      report.ocrCalls = St.ocrCalls;
      report.skipped = St.skipped || 0;   /* frames the pre-OCR test judged not worth reading */
      report.reads = St.reads;
      report.decoder = decoder;
      /* Frames actually looked at per second of video: about 5 when nothing was skipped. */
      report.samplesPerSecond = +(St.samples / Math.max(1, (opts.to || dur) - (opts.from || 0))).toFixed(2);
      const ocrStats = Object.fromEntries(Object.entries(this.ocr.stats || {}).map(([k, v]) => [k, { n: v.n, avgMs: Math.round(v.ms / v.n), totalS: Math.round(v.ms / 1000) }]));
      this.ocr.stats = {};
      CME.store.log({ kind: 'extract-scan', file: file.name, decoder, why, scanSeconds: report.scanSeconds, samples: St.samples, samplesPerSecond: report.samplesPerSecond, reads: St.reads.length, ocrCalls: St.ocrCalls, skipped: report.skipped, ocrStats });

      const segs = St.segments(dur);
      const matches = [];
      /* When the recording started: from its name if it carries one (iPhone does), else
         the file's modified time minus its length. Each game is then dated by where it
         starts in the video. */
      const named = CME.recordingStart(file.name);
      const fileTime = named ? named.getTime() : file.lastModified ? file.lastModified - dur * 1000 : null;
      /* A game's id comes from the recording itself (its start time, to the second, from the
         file name, plus the game's number when a recording holds several), so reading the
         same recording again always gives the same id, and the same Champions Deck id. */
      const p2 = n => String(n).padStart(2, '0');
      const recId = named ? `${named.getFullYear()}-${p2(named.getMonth() + 1)}-${p2(named.getDate())}_${p2(named.getHours())}${p2(named.getMinutes())}${p2(named.getSeconds())}` : null;
      for (let i = 0; i < segs.length; i++) {
        status(`Reading team screens and building match ${i + 1} of ${segs.length}...`);
        const seg = segs[i];
        matches.push(await this.buildMatch(seg, opts, {
          kind: 'video', file: file.name, size: file.size, duration: dur, start: seg.start, end: seg.end, profile: profile.key, picture: report.geometry,
          decoder, decoderNote: why, samplesPerSecond: report.samplesPerSecond,
          id: recId ? recId + (segs.length > 1 ? `-g${i + 1}` : '') : null,
        }, fileTime ? new Date(fileTime + ((seg.select && seg.select.first) || seg.start) * 1000).toISOString() : null));
      }
      src.dispose();
      report.matches = matches.length;
      return { matches, report };
    }

    /* ======================= SCREENSHOTS ======================= */
    async screenshots(files, opts = {}, ui = {}) {
      const status = ui.status || (() => {}), progress = ui.progress || (() => {});
      await Promise.all([this.ocr.init(status), this.icons.loadSprites(), this.refreshDeck()]);
      const list = [...files].sort((a, b) => (a.lastModified - b.lastModified) || a.name.localeCompare(b.name));
      const seg = { start: 0, end: list.length, messages: [], moveMenus: [], facts: [], select: null, standby: null, battle: true };
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        status(`Reading screenshot ${i + 1} of ${list.length}: ${f.name}`);
        const url = URL.createObjectURL(f);
        const im = await V.loadImage(url);
        /* Any screen: borders cut and the HUD brought to the reference layout, as for videos. */
        const c0 = V.snapshot(im, 4000);
        const geo = CME.geometry.measure([c0], { min: 1 });
        const c = geo.identity ? c0 : V.snapshot(CME.geometry.mapper(geo)(c0), 4000);
        const big = c.height < 1000 ? V.snapshot(CME.geometry.mapper(geo, { minH: 1080 })(c0), 4000) : c;
        URL.revokeObjectURL(url);
        const profile = this.profiles.forSize(c.width, c.height);
        if (ui.frame) ui.frame(c, profile.regions);
        const T = i * 100;
        const kind = teamScreenKind(c);
        if (kind === 'select') seg.select = { t: T, canvas: big };
        else if (kind === 'standby') seg.standby = { t: T, canvas: big };
        /* Every region, plus a whole-image read (a View Log screenshot is all text). */
        let j = 0;
        for (const name of ['message', 'popupYou', 'popupOpp']) {
          const m = V.textMask(c, profile.regions[name], { targetHeight: MASK[name].full, white: MASK[name].white, dark: MASK[name].dark });
          if (m.ink < MIN_INK[name]) continue;
          const res = await this.ocr.recognize(m.canvas, { psm: 'block' });
          const text = regionText(name, res.text);
          if (text) seg.messages.push({ t: T + (j++) * 0.5, text, conf: res.conf });
        }
        const mm = V.textMask(c, profile.regions.moveMenu, { targetHeight: MASK.moveMenu.full, white: MASK.moveMenu.white, dark: MASK.moveMenu.dark });
        const moves = movesFrom(this.lex, (await this.ocr.recognize(mm.canvas, { psm: 'sparse', lines: true })).lines);
        if (moves.length >= 2) seg.moveMenus.push({ t: T + 50, moves });
        const lines = await this.fullRead(c);
        const facts = S().screenFacts(lines);
        seg.facts.push({ t: T, ...facts });
        for (const l of lines) {
          if (seg.messages.some(m => CME.similarity(CME.foldOcr(m.text), CME.foldOcr(l.text)) > 0.85)) continue;
          if (this.parser.parse(l.text).some(e => BATTLE_TYPES.has(e.type) || e.type === 'result')) seg.messages.push({ t: T + 10 + l.box.y * 10, text: CME.cleanBattleText(l.text), conf: l.conf });
        }
        progress('shots', (i + 1) / list.length);
      }
      const m = await this.buildMatch(seg, opts, { kind: 'screenshots', files: list.map(f => f.name), count: list.length },
        list.length && list[0].lastModified ? new Date(list[0].lastModified).toISOString() : null);
      return { matches: [m], report: { files: list.length } };
    }

    /* Whole-image read: the white-text filter (UI text) plus the raw image (dark-on-light). */
    async fullRead(c) {
      const m = V.textMask(c, null, { targetHeight: Math.min(1100, c.height), white: 190, dark: 140 });
      const [a, b] = await Promise.all([
        this.ocr.recognize(m.canvas, { psm: 'sparse', lines: true }),
        this.ocr.recognize(V.snapshot(c, 1920), { psm: 'sparse', lines: true }),
      ]);
      const out = [];
      const add = (res, W, H) => {
        for (const l of res.lines) {
          if (l.conf < 40 || !/[A-Za-z]{2}/.test(l.text)) continue;
          const box = { x: l.bbox.x0 / W, y: l.bbox.y0 / H, w: (l.bbox.x1 - l.bbox.x0) / W, h: (l.bbox.y1 - l.bbox.y0) / H };
          if (out.some(o => Math.abs(o.box.y - box.y) < 0.012 && Math.abs(o.box.x - box.x) < 0.03)) continue;
          out.push({ text: l.text.trim(), conf: l.conf, box });
        }
      };
      add(a, m.canvas.width, m.canvas.height);
      const snap = V.snapshot(c, 1920);
      add(b, snap.width, snap.height);
      return out.sort((p, q) => (p.box.y - q.box.y) || (p.box.x - q.box.x));
    }

    /* ======================= BUILD ======================= */
    async buildMatch(seg, opts, source, playedAt) {
      const lex = this.lex;
      const messages = seg.messages.slice().sort((a, b) => a.t - b.t).map(m => ({ t: +m.t.toFixed(2), text: m.text, conf: Math.round(m.conf || 0) }));

      /* ---- screen facts: format, mode, opponent ---- */
      const vote = key => { const c = {}; for (const f of seg.facts) if (f[key]) c[f[key]] = (c[f[key]] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null; };
      const hints = {
        format: opts.format && opts.format !== 'auto' ? opts.format : vote('format') || 'auto',
        formatBy: opts.format && opts.format !== 'auto' ? 'user' : 'screen',
        mode: opts.mode && opts.mode !== 'auto' ? opts.mode : vote('mode') || 'unknown',
        regulation: opts.regulation || 'M-C',
        opponent: vote('opponent') || '',
      };

      /* ---- team select: your six (names + items) and their six icons ---- */
      let sel = seg.select ? await S().readTeamSelect(seg.select.canvas, this.ocr, lex) : null;
      if (seg.select && seg.select.canvas2) {
        const sel2 = await S().readTeamSelect(seg.select.canvas2, this.ocr, lex);
        if (!sel || (sel2.you.length === 6 && sel.you.length !== 6)) sel = sel2;
        else if (sel2.you.length === sel.you.length) sel.you.forEach((y, i) => {
          const o = sel2.you[i];
          if (o.species && (!y.species || o.species.score > y.species.score)) y.species = o.species;
          if (!y.item && o.item) y.item = o.item;
        });
        if (!sel.opponent && sel2.opponent) sel.opponent = sel2.opponent;
      }
      const sb = seg.standby ? await S().readStandby(seg.standby.canvas, this.ocr) : null;
      if (sel && sel.opponent) hints.opponent = sel.opponent;

      const preview = { you: [], opp: [] };
      const learn = [];
      if (sel && sel.you.length) {
        for (let i = 0; i < sel.you.length; i++) {
          const y = sel.you[i];
          let id = null, via = y.species ? 'name' : null, conf = y.species ? Math.min(1, y.species.score) : 0;
          if (y.species) {
            id = y.species.ids[0];
            /* A group ("Rotom") needs the icon to say which form. */
            if (y.species.ids.length > 1) {
              const pool = new Set(y.species.ids.filter(x => !lex.byId.get(x).mega));
              const c = this.icons.identify(y.crop, { pool })[0];
              if (c) id = c.id;
            }
          } else if (y.crop) {
            /* Name unreadable: the card's icon, if it clearly picks one species. */
            const c = this.icons.identify(y.crop, {});
            const top = c[0], next = top && c.find(x => lex.baseIdOf(x.id) !== lex.baseIdOf(top.id));
            if (top && top.score >= 0.6 && (!next || top.score - next.score >= 0.08)) { id = top.id; via = 'icon'; conf = Math.min(0.9, top.score); }
          }
          /* Holding its own Mega Stone: the builder records it as the Mega. */
          const stoneMega = id && y.item && lex.megaForStone(y.item);
          if (stoneMega && lex.baseIdOf(stoneMega) === lex.baseIdOf(id)) id = stoneMega;
          const sbCrop = sb && sb.you[i] ? sb.you[i].crop : null;
          preview.you.push({ id, confidence: conf, via, item: y.item, crop: (sbCrop || y.crop).toDataURL('image/png') });
          if (id && y.species && y.species.score >= 0.9) {
            /* Only the team-select crop (plain purple card). Standing By crops of picked cards
               sit on a lime-to-white gradient that does not separate from the Pokémon. */
            learn.push([lex.previewIdOf(id), y.crop]);
          }
        }
      }

      /* ---- your picks, in order ---- */
      let picks = null;
      if (sb && sb.picks.length && preview.you.length) {
        picks = sb.picks.map(p => preview.you[p.row] && preview.you[p.row].id).filter(Boolean);
      }

      /* ---- your saved team (optional): name for the export, and a moves fallback ---- */
      const deck = this.deck;
      const youIds = preview.you.map(p => p.id).filter(Boolean);
      let team = opts.teamName && deck ? (deck.teams || []).find(t => t.name === opts.teamName) : null;
      if (!team && deck && youIds.length >= 4) team = this.guessTeam(youIds);
      /* Champions Deck 4.9.0 gave every saved team a permanent id (tid); a match carrying it
         links to that team exactly, through renames (Teams and matches in its book). */
      if (team) { hints.teamName = team.name; hints.teamId = team.tid || team.id || team.name; }
      if (!youIds.length && team) {
        preview.you = team.ids.filter(Boolean).map(id => ({ id, confidence: 0.9, via: 'saved-team' }));
      }
      /* Your saved build of each of your six as it was when this game was read, kept with the
         game: what the game shows is compared against it, and it is never changed from here. */
      const fillSets = () => {
        hints.yourTeam = preview.you.map(p => p.id).filter(Boolean);
        hints.builderMoves = {};
        hints.builderSets = {};
        if (deck && deck.sets) for (const p of preview.you) {
          if (!p.id) continue;
          const set = deck.sets[p.id] || deck.sets[lex.baseIdOf(p.id)];
          if (set) hints.builderSets[p.id] = { moves: (set.moves || []).filter(Boolean), item: set.item || '', ability: set.ability || '' };
          if (set && set.moves && set.moves.some(Boolean) && (!set.item || !p.item || CME.toId(set.item) === CME.toId(p.item))) hints.builderMoves[p.id] = set.moves.filter(Boolean);
        }
      };
      fillSets();

      /* ---- their six: both views combined, then battle text places what it proved ---- */
      const evs = [];
      for (const m of messages) for (const e of this.parser.parse(m.text)) evs.push({ ...e, t: m.t });
      const draft = this.builder.build({ events: evs, preview: { you: preview.you, opp: [] }, hints });
      /* No team select (the recording starts late): the Pokémon you sent out name the saved
         team they all belong to, which then fills in your six and resolves misread names. */
      if (!youIds.length && !team && deck) {
        team = this.teamFromSeen(Object.keys(draft.you.mons));
        if (team) {
          hints.teamName = team.name; hints.teamId = team.tid || team.id || team.name;
          preview.you = team.ids.filter(Boolean).map(id => ({ id, confidence: 0.7, via: 'saved-team' }));
          fillSets();
        }
      }
      const revealedOpp = Object.keys(draft.opp.mons).filter(id => !id.startsWith('unknown:'));
      const views = [sel && sel.opp, sb && sb.opp].filter(v => v && v.length === 6);
      if (views.length) {
        /* The type badges on their team-select cards narrow each icon to species of those types. */
        const typesOf = i => ((sel && sel.opp && sel.opp[i] && sel.opp[i].types) || []);
        const cands = [0, 1, 2, 3, 4, 5].map(i => mergeCands(views.map(v => this.icons.identify(v[i].crop, { types: typesOf(i) }))));
        preview.opp = this.icons.assign(cands, revealedOpp);
        preview.opp.forEach((p, i) => { p.crop = (views[views.length - 1][i].crop).toDataURL('image/png'); p.types = typesOf(i); });
      } else if (revealedOpp.length) {
        preview.opp = revealedOpp.map(id => ({ id: lex.previewIdOf(id), confidence: 0.75, via: 'battle-text' }));
      }

      /* reads: every OCR read, so a later, better merger/parser can re-derive the log from a
         saved game without the video. */
      const raw = { messages, extra: [], moveMenus: seg.moveMenus, hints, picks, hp: seg.hp || [], targets: seg.targets || [], selecting: seg.selecting || [], summaries: seg.summaries || [], reads: seg.reads || [] };
      const match = this.builder.fromRaw(raw, preview, { id: source.id || CME.gameId(playedAt, hints.opponent), source, playedAt });
      match.frames = {};
      if (seg.select) match.frames.preview = V.snapshot(seg.select.canvas, 1600).toDataURL('image/jpeg', 0.85);
      if (seg.standby) match.frames.standby = V.snapshot(seg.standby.canvas, 1600).toDataURL('image/jpeg', 0.85);
      match.extraction = { messagesRead: messages.length, teamSelect: !!sel, standingBy: !!sb, picksRead: picks ? picks.length : 0 };

      /* Your own icons, confidently named, teach the library what those species look like
         in-game, which is exactly what their icons will be compared with next time. */
      for (const [id, crop] of learn) CME.store.addIcon(id, crop.toDataURL('image/png')).catch(() => {});
      if (learn.length) this.icons.loadLibrary().catch(() => {});
      return match;
    }

    /* The one saved team holding every Pokémon you were seen using: at least three known, and
       every unreadable name must fit one of its others. A wrong team is worse than none. */
    teamFromSeen(seen) {
      const base = id => this.lex.baseIdOf(id);
      const odd = seen.filter(id => id.startsWith('unknown:')).map(id => id.slice(8));
      const mine = [...new Set(seen.filter(id => !id.startsWith('unknown:')).map(base))];
      if (mine.length < 3) return null;
      const teams = [...(this.deck.teams || [])];
      if (this.deck.team && this.deck.team.length) teams.push({ name: this.deck.teamName || '', ids: this.deck.team, current: true });
      const fits = teams.filter(t => {
        const ids = (t.ids || []).filter(Boolean);
        if (!mine.every(id => ids.some(x => base(x) === id))) return false;
        const rest = new Set(ids.filter(x => !mine.includes(base(x))));
        return odd.every(raw => rest.size && this.lex.matchSpecies(raw, { minScore: 0.6, pool: rest }));
      });
      const sixes = new Set(fits.map(t => (t.ids || []).filter(Boolean).map(base).sort().join()));
      if (sixes.size !== 1) return null;
      const t = fits.find(t => t.name) || fits[0];
      return t.name ? t : { ...t, name: '' };
    }

    guessTeam(youIds) {
      const base = id => this.lex.baseIdOf(id);
      const mine = new Set(youIds.map(base));
      const teams = [...(this.deck.teams || [])];
      /* The team open in the builder counts too, under the name it has there (unsaved: no
         name, so the game is not bound to a team Champions Deck doesn't know). */
      if (this.deck.team && this.deck.team.length) teams.push({ name: this.deck.teamName || '', ids: this.deck.team, current: true });
      const scored = teams.map(t => ({ t, n: (t.ids || []).filter(id => id && mine.has(base(id))).length })).sort((a, b) => b.n - a.n || !!a.t.current - !!b.t.current);
      /* Same six = that team. Five of six still names it, if nothing else fits as well. */
      if (!scored.length || scored[0].n < 5) return null;
      return scored[0].t.name ? scored[0].t : { ...scored[0].t, name: '' };
    }
  }

  /* Two views of the same icon: average the scores (a species seen in only one list keeps
     half its score), so one bad crop cannot outvote a good one. */
  function mergeCands(lists) {
    if (lists.length === 1) return lists[0];
    const acc = new Map();
    for (const list of lists) for (const c of list) {
      const a = acc.get(c.id) || { id: c.id, score: 0, via: c.via };
      a.score += c.score / lists.length;
      if (c.via === 'library') a.via = 'library';
      acc.set(c.id, a);
    }
    return [...acc.values()].sort((a, b) => b.score - a.score);
  }

  const regionText = (name, raw) => CME.regionText(name, raw);
  function movesFrom(lex, lines) {
    const moves = [];
    for (const l of lines) {
      const clean = l.text.replace(/[^A-Za-z' -]/g, ' ').replace(/\s+/g, ' ').trim();
      for (const v of [clean, ...clean.split(/\s{2,}/)]) {
        const mv = v.length >= 3 && lex.matchMove(v, { minScore: 0.84 });
        if (mv && !moves.includes(mv.name)) { moves.push(mv.name); break; }
      }
    }
    return moves;
  }

  /* ---------- per-video scan state ---------- */
  class ScanState {
    constructor(ex, profile, { sweepEvery, onLine, onFrame }) {
      this.ex = ex; this.profile = profile; this.sweepEvery = sweepEvery;
      this.onLine = onLine; this.onFrame = onFrame;
      this.jobs = new Set();
      this.rs = {};
      this.moveMenus = []; this.facts = []; this.teamFrames = [];
      this.reads = [];   /* every OCR read, before merging: kept for diagnosis and offline re-scoring */
      this.lastSweep = -1e9; this.lastTeamCheck = -1e9; this.lastTeamKeep = { select: -1e9, standby: -1e9 }; this.lastFrameShown = 0;
      this.ocrCalls = 0; this.samples = 0;
    }
    track(p) { this.jobs.add(p); this.ocrCalls++; p.finally(() => this.jobs.delete(p)); return p; }
    async drain() { while (this.jobs.size) await Promise.allSettled([...this.jobs]); }

    /* Whether moves are being picked in this sample: checked once, and only if a region asks. */
    selectingNow(v) {
      if (this._selFor !== this.samples) { this._selFor = this.samples; this._sel = S().isSelecting(v); }
      return this._sel;
    }

    /* hi(): the same frame drawn larger, for small pictures (only valid during this call). */
    sample(v, t, hi = null) {
      this.samples++;
      this.hi = hi;
      const R = this.profile.regions;
      /* The summary screen (Battle Info / Show Summary) covers everything else: read it, and
         nothing else, while it is up. Selecting a turn still counts (its button is lit). */
      this.onSummary = CME.summaryScreen.kind(v);   /* a few colour samples: ~0.2 ms */
      if (this.onSummary) {
        if (this.onSummary === 'moves') this.summary(v, t);
        if (t - (this.lastPlates || -9) >= 1) { this.lastPlates = t; this.selecting = this.selecting || []; this.selecting.push(+t.toFixed(2)); }
        this.maybeShowFrame(v, R, t);
        return;
      }
      if (t - this.lastTeamCheck >= 0.5) {
        this.lastTeamCheck = t;
        const kind = teamScreenKind(v);
        if (kind) { this.keepTeamFrame(v, t, kind); this.teamScreenUntil = t + 0.8; }
      }
      /* The whole-screen read (about a second of OCR each) finds team-screen facts: format,
         Ranked/Casual, the opponent's name. Only worth it while a team screen is up. */
      if (t - this.lastSweep >= this.sweepEvery && t < (this.teamScreenUntil || -9) + 2) { this.lastSweep = t; this.sweep(v, t); }
      /* Team screens have cards where battle text normally goes; nothing to read there. */
      if (t >= (this.teamScreenUntil || 0)) {
        this.picker(v, t);
        for (const name of ['message', 'popupYou', 'popupOpp', 'moveMenu']) if (R[name]) this.textRegion(name, R[name], v, t);
        if (t - (this.lastPlates || -9) >= 1) { this.lastPlates = t; this.plates(v, t); }
      }
      this.maybeShowFrame(v, R, t);
    }

    /* One read per Pokémon shown: the centre panel is re-read only when it changes (you
       moved to another Pokémon), and not while it is still sliding in. */
    summary(v, t) {
      /* Moving to another Pokémon only changes the words (measured: 0.012-0.016 on this
         fingerprint), a still panel stays under 0.003. */
      const fp = V.fingerprint(v, { x: 0.43, y: 0.24, w: 0.26, h: 0.6 }, 48, 24);
      const same = this.sumFp && V.fpDiff(fp, this.sumFp) < 0.006;
      this.sumFp = fp;
      if (!same) { this.sumStableSince = t; this.sumDone = false; return; }
      /* One unchanged frame is enough: people flick through their Pokémon in half a second. */
      if (this.sumDone || t - this.sumStableSince < 0.15) return;
      this.sumDone = true;
      const snap = V.snapshot(v, 2556);
      this.summaries = this.summaries || [];
      this.track(CME.summaryScreen.read(snap, this.ex.ocr, this.ex.lex).then(s => {
        if (s.moves.length || s.ability || s.item) this.summaries.push({ t: +t.toFixed(2), ...s });
      }));
    }

    /* The target picker, checked every sample (a cheap colour test): the lime highlight only
       shows for the moment you tap a target. When one is lit, read the move label (at most a
       few times a second) and record {move, targets}. */
    picker(v, t) {
      const st = S().pickerState(v);
      if (!st || !st.targets.length) return;
      this.targetPicks = this.targetPicks || [];
      const key = st.targets.map(x => x.side + x.slot).join(',');
      if (this.lastPick && t - this.lastPick.t < 0.6 && this.lastPick.key === key) { this.lastPick.last = t; return; }
      const snap = V.snapshot(v, 2000);
      const rec = { t: +t.toFixed(2), key, targets: st.targets };
      this.lastPick = rec;
      this.track(S().pickerMove(snap, this.ex.ocr, this.ex.lex).then(move => { if (move) this.targetPicks.push({ t: rec.t, move, targets: rec.targets }); }));
    }

    /* Nameplates once a second: who is out and their HP. Bars are measured on the spot
       (cheap); names are OCR'd only when the set of plates showing changes, and your exact
       HP digits when your bars change. */
    plates(v, t) {
      const Sc = S();
      this.hp = this.hp || [];
      this.plateMemo = this.plateMemo || { opp: { names: [null, null], sig: '', at: -9 }, you: { names: [null, null], sig: '', at: -9, nums: [null, null] } };
      /* One copy of the frame for both sides (the scan moves on while OCR runs). */
      const snap = V.snapshot(v, 2000);
      this.selecting = this.selecting || [];
      if (Sc.isSelecting(snap)) this.selecting.push(+t.toFixed(2));
      for (const side of ['opp', 'you']) {
        const fills = Sc.barFills(snap, side);
        if (!fills.some(f => f != null)) continue;
        const memo = this.plateMemo[side];
        const sig = fills.map(f => f == null ? '-' : 'x').join('');
        const needNames = sig !== memo.sig || t - memo.at > 8;
        const needNums = side === 'you' && (needNames || fills.some((f, i) => f != null && (memo.fills || [])[i] != null && Math.abs(f - memo.fills[i]) > 0.02));
        memo.fills = fills;
        const record = (names, nums) => {
          const plates = fills.map((f, i) => f == null || !names[i] ? null : { slot: i, name: names[i], pct: Math.round(f * 100), ...(nums && nums[i] ? { cur: nums[i].cur, max: nums[i].max } : {}) }).filter(Boolean);
          if (plates.length) this.hp.push({ t: +t.toFixed(2), side, plates });
        };
        if (!needNames && !needNums) { record(memo.names, side === 'you' ? memo.nums : null); continue; }
        this.track((async () => {
          if (needNames) { memo.names = await Sc.plateNames(snap, side, this.ex.ocr, this.ex.lex); memo.sig = sig; memo.at = t; }
          if (side === 'you') memo.nums = await Sc.plateNumbers(snap, fills, this.ex.ocr);
          record(memo.names, side === 'you' ? memo.nums : null);
        })());
      }
    }
    maybeShowFrame(v, R, t) {
      if (this.onFrame && performance.now() - this.lastFrameShown > 500) { this.lastFrameShown = performance.now(); this.onFrame(v, R, t); }
    }

    /* Team select is read EARLY (about 2 s in, after the cards slide in and before picking
       turns them lime and adds numbers); Standing By is read LATE (all four picks shown).
       Frames of the same kind within 60 s belong to the same team screen. */
    keepTeamFrame(v, t, kind) {
      const copy = () => V.snapshot(this.hi ? this.hi() : v, 4000);
      if (t - this.lastTeamKeep[kind] < 1) return;
      this.lastTeamKeep[kind] = t;
      const cur = this.teamFrames.find(f => f.kind === kind && t - f.last < 60);
      if (!cur) { this.teamFrames.push({ t, kind, first: t, last: t, canvas: kind === 'standby' ? copy() : null }); return; }
      cur.last = t;
      /* Two early reads of team select, merged later: one read rarely misses the same card. */
      if (kind === 'select' && !cur.canvas && t - cur.first >= 1.8) { cur.canvas = copy(); cur.t = t; }
      else if (kind === 'select' && cur.canvas && !cur.canvas2 && t - cur.first >= 4.5) cur.canvas2 = copy();
      if (kind === 'standby') { cur.canvas = copy(); cur.t = t; }
    }

    /* Floating text over a moving arena never "holds still" the way a text box does, so each
       region is read on a steady schedule instead: whenever it holds text-like pixels and
       looks different from the last read. A message stays up 1.5-2.5 s, so it is read several
       times; onMessage merges the reads and keeps the cleanest. */
    textRegion(name, r, v, t) {
      const cfg = MASK[name];
      const st = this.rs[name] || (this.rs[name] = { lastT: -9, lastGrid: null });
      if (t - st.lastT < PERIOD[name]) return;
      st.lastT = t;
      const isMenu = name === 'moveMenu';
      const full = V.textMask(isMenu && this.hi ? this.hi() : v, r, { targetHeight: cfg.full, white: cfg.white, dark: cfg.dark });
      /* A blank read is information too: it separates two identical messages in a row. */
      if (full.ink < MIN_INK[name]) { if (st.lastGrid) this.reads.push({ t: +t.toFixed(2), region: name, blank: true }); st.lastGrid = null; return; }
      /* Skip only when the lettering itself is the same as last time. */
      if (st.lastGrid && V.inkChanged(full.grid, st.lastGrid) < 0.15) return;
      /* Not lettering, or the wrong phase: no OCR. lastGrid is left alone, so if this was a real
         message read badly, the next frame of it is judged afresh. */
      const selecting = name === 'moveMenu' || CME.debugShapes ? this.selectingNow(v) : false;
      if (!worthReading(name, full, selecting)) { this.skipped = (this.skipped || 0) + 1; return; }
      st.lastGrid = full.grid;
      /* DEV: CME.debugShapes stores each read's ink shape and whether moves were being picked,
         for tuning the pre-OCR filter against real recordings. */
      const dbg = CME.debugShapes ? { shape: full.shape, sel: selecting, ink: +full.ink.toFixed(4) } : null;
      /* The same lettering as greyscale, taken now (the frame is reused for the next sample),
         read only if the cut-out read is not understood (see textGray). */
      const gray = isMenu ? null : V.cutTo(V.textGray(v, r, { targetHeight: cfg.full }), full.bbox);
      /* Only the part of the region that has lettering goes to OCR (much faster). */
      this.track(this.ex.ocr.recognize(V.cutTo(full.canvas, full.bbox), { psm: isMenu ? 'sparse' : 'block', lines: isMenu }).then(async res => {
        this.reads.push({ t: +t.toFixed(2), region: name, text: res.text, conf: Math.round(res.conf), ...(dbg || {}) });
        if (isMenu) { const moves = movesFrom(this.ex.lex, res.lines); if (moves.length >= 2) this.moveMenus.push({ t, moves }); return; }
        /* Not understood, or a name not recognised: the greyscale read goes in beside it, and
           merging keeps the better of the two (measured: 13 vs 50 usable lines on a stream,
           72 vs 74 on an iPhone recording, more with both). */
        if (!understood(this.ex.parser, name, res.text)) {
          const g = await this.ex.ocr.recognize(gray, { psm: 'block' });
          this.reads.push({ t: +t.toFixed(2), region: name, text: g.text, conf: Math.round(g.conf), gray: true, ...(dbg || {}) });
          if (understood(this.ex.parser, name, g.text)) res = g;
        }
        /* Live feed only; the real merge of all reads into messages happens at the end
           (CME.mergeReads), where reads can be put in order. */
        if (this.onLine && name === 'message') {
          const text = CME.keepSentences(this.ex.parser, CME.regionText(name, res.text));
          if (text && text !== this.lastLine) { this.lastLine = text; this.onLine(t, text, this.ex.parser.parse(text)); }
        }
      }));
    }

    /* All reads -> messages, by sequence (see core/reads.js). */
    get messages() {
      if (!this._merged || this._mergedN !== this.reads.length) { this._merged = CME.mergeReads(this.reads, this.ex.parser); this._mergedN = this.reads.length; }
      return this._merged;
    }

    sweep(v, t) {
      const m = V.textMask(v, null, { targetHeight: 640, white: 190, dark: 140 });
      if (m.ink < 0.002) return;
      this.track(this.ex.ocr.recognize(m.canvas, { psm: 'sparse', lines: true }).then(res => {
        const lines = res.lines.filter(l => l.conf >= 40 && /[A-Za-z]{2}/.test(l.text)).map(l => ({ text: l.text.trim(), conf: l.conf }));
        const facts = S().screenFacts(lines);
        if (facts.format || facts.mode || facts.opponent || facts.select || facts.standby) this.facts.push({ t, ...facts });
      }));
    }

    /* Split at team screens. A stretch with no battle text belongs to the match before it. */
    segments(duration) {
      /* Brief false positives (a crimson panel mid-battle) are not team screens: a real one
         stays up for many seconds. */
      const frames = this.teamFrames.filter(f => f.canvas && f.last - f.first >= 3);
      const starts = [];
      for (const f of frames.slice().sort((a, b) => a.first - b.first)) {
        const s = starts[starts.length - 1];
        if (!s || f.first - s.last > 60) starts.push({ t: f.first, last: f.last }); else s.last = Math.max(s.last, f.last);
      }
      /* A match starts a little before its team screen (15 s, for "You are challenged by …"), but never before the
         last lines of the match before it: 0.9.1 (the owner, 2026-12-08: "I thought I won the game against Staraptor"), games
         queued back to back put "You lost to …" 10 s before the next team screen, and the split gave that result to the
         next game. The cut now goes after any result line in those 15 s. */
      const isResult = m => this.ex.parser.parse(m.text).some(e => e.type === 'result');
      const bounds = starts.map(s => {
        const b = Math.max(0, s.t - 15), ends = this.messages.filter(m => m.t >= b && m.t < s.t && isResult(m));
        return ends.length ? Math.min(s.t, Math.max(...ends.map(m => m.t)) + 0.5) : b;
      });
      if (!bounds.length || (this.messages.length && this.messages[0].t < bounds[0])) bounds.unshift(0);
      const out = [];
      for (let i = 0; i < bounds.length; i++) {
        const a = bounds[i], b = i + 1 < bounds.length ? bounds[i + 1] : duration + 1;
        const within = x => x.t >= a && x.t < b;
        const tf = frames.filter(f => f.first >= a && f.first < b);
        const pick = kind => tf.filter(f => f.kind === kind).sort((x, y) => y.t - x.t)[0] || null;
        out.push({
          start: a, end: Math.min(b, duration),
          messages: this.messages.filter(within), moveMenus: this.moveMenus.filter(within), facts: this.facts.filter(within),
          reads: this.reads.filter(within), hp: (this.hp || []).filter(within), targets: (this.targetPicks || []).filter(within),
          summaries: (this.summaries || []).filter(within),
          selecting: (this.selecting || []).filter(x => x >= a && x < b),
          select: pick('select'), standby: pick('standby'),
          battle: this.messages.filter(within).some(m => this.ex.parser.parse(m.text).some(e => BATTLE_TYPES.has(e.type))),
        });
      }
      const merged = [];
      for (const seg of out) {
        const prev = merged[merged.length - 1];
        if (!seg.battle && !seg.select && prev) {
          prev.end = seg.end;
          for (const k of ['messages', 'moveMenus', 'facts', 'reads', 'hp', 'targets', 'selecting', 'summaries']) prev[k] = prev[k].concat(seg[k]);
        } else merged.push(seg);
      }
      return merged.filter(s => s.battle || s.select || s.standby);
    }
  }

  CME.Extractor = Extractor;
  CME.teamScreenKind = teamScreenKind;
})(window);
