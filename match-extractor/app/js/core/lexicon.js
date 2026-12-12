/* Name resolution against the Champions roster, moves, items and abilities.

   The game never prints form names in battle text: Mega Baxcalibur is "Baxcalibur", Rotom-Wash
   is "Rotom", Alolan Ninetales is "Ninetales". So a printed name resolves to a GROUP of species
   ids, and the form is settled later from team preview, Mega Evolution messages or your team. */
(function (root) {
  'use strict';
  const CME = root.CME;
  const { toId, FuzzyIndex } = CME;

  class Lexicon {
    constructor(data) {
      this.data = data;
      this.species = data.species;
      this.byId = new Map(this.species.map(s => [s.id, s]));
      this.moves = data.moves;
      this.moveById = new Map(this.moves.map(m => [m.id, m]));
      this.items = data.items;
      this.itemById = new Map(this.items.map(i => [i.id, i]));
      this.abilities = data.abilities;

      /* Printed name -> every species id that prints that way. */
      const groups = new Map();
      for (const s of this.species) {
        const printed = s.base;
        if (!groups.has(printed)) groups.set(printed, { name: printed, ids: [] });
        groups.get(printed).ids.push(s.id);
      }
      this.nameGroups = [...groups.values()];
      for (const g of this.nameGroups) {
        g.legal = g.ids.some(id => this.byId.get(id).legal);
        g.usage = Math.max(...g.ids.map(id => this.byId.get(id).usage || 0));
      }
      this.speciesIdx = new FuzzyIndex(this.nameGroups);
      /* Full form names too ("Rotom-Wash"), for team lists and the View Log if it prints them. */
      this.formIdx = new FuzzyIndex(this.species);
      this.moveIdx = new FuzzyIndex(this.moves);
      this.itemIdx = new FuzzyIndex(this.items);
      this.abilityIdx = new FuzzyIndex(this.abilities);
    }

    /* A printed Pokémon name -> {name, ids, score} or null. Legal groups win ties. */
    matchSpecies(text, { minScore = 0.78, pool = null } = {}) {
      const filter = pool ? (g => g.ids.some(id => pool.has(id))) : null;
      let hits = this.speciesIdx.search(text, { minScore, limit: 5, filter });
      if (!hits.length) {
        const p = this.prefixHit(this.speciesIdx, text, 5, e => e.legal && (!filter || filter(e)));
        if (p) hits = [{ entry: p, score: 0.72 }];
      }
      if (!hits.length) {
        /* "Rotom-Wash" or "Mega Garchomp Z" style printing. */
        const f = this.formIdx.best(String(text).replace(/^mega\s+/i, ''), { minScore: Math.max(minScore, 0.85) });
        if (f) return { name: f.entry.base, ids: [f.entry.id], score: f.score };
        return null;
      }
      hits.sort((a, b) => (b.score - a.score) || ((b.entry.legal ? 1 : 0) - (a.entry.legal ? 1 : 0)) || (b.entry.usage - a.entry.usage));
      const h = hits[0];
      let ids = h.entry.ids;
      if (pool) ids = ids.filter(id => pool.has(id));
      else if (ids.some(id => this.byId.get(id).legal)) ids = ids.filter(id => this.byId.get(id).legal);
      return { name: h.entry.name, ids, score: h.score };
    }
    /* A read cut off at the edge ("Parti", "Baxcalik") still names one thing if exactly one
       legal entry starts with it. */
    prefixHit(idx, text, minLen, filter) {
      const q = CME.foldOcr(text);
      if (q.length < minLen) return null;
      let hit = null;
      for (const x of idx.entries) {
        if (!x.k.startsWith(q) || (filter && !filter(x.e))) continue;
        if (hit && hit !== x.e) return null;
        hit = x.e;
      }
      return hit;
    }
    matchMove(text, { minScore = 0.8 } = {}) {
      let r = this.moveIdx.search(text, { minScore, limit: 3 });
      if (!r.length) { const p = this.prefixHit(this.moveIdx, text, 4, e => e.legal); if (p) r = [{ entry: p, score: 0.7 }]; }
      if (!r.length) return null;
      r.sort((a, b) => (b.score - a.score) || ((b.entry.legal ? 1 : 0) - (a.entry.legal ? 1 : 0)));
      return { name: r[0].entry.name, id: r[0].entry.id, score: r[0].score };
    }
    matchItem(text, { minScore = 0.82 } = {}) {
      const r = this.itemIdx.best(text, { minScore });
      return r ? { name: r.entry.name, id: r.entry.id, score: r.score } : null;
    }
    matchAbility(text, { minScore = 0.82 } = {}) {
      const r = this.abilityIdx.best(text, { minScore });
      return r ? { name: r.entry.name, id: r.entry.id, score: r.score } : null;
    }

    speciesName(id) { const s = this.byId.get(id); return s ? s.name : id; }
    /* Who a move can hit ("normal", "self", "allySide"…), from the builder's move data. */
    moveTarget(name) {
      const m = this.moveInfo(name);
      return m ? m.target || null : null;
    }
    /* A move's data by name: {name, type, category, bp, target, pp}, or null. */
    moveInfo(name) {
      if (!this._mvByName) this._mvByName = new Map(this.moves.map(m => [m.name.toLowerCase(), m]));
      return this._mvByName.get(String(name || '').toLowerCase()) || null;
    }
    /* A species' types (["Rock"]), or []. */
    typesOf(id) { const s = this.byId.get(id); return (s && s.types) || []; }
    /* Can this species know this move (by name)? Unknown learnset: assume yes. */
    canLearn(id, moveName) {
      const ls = this.data.learnsets && (this.data.learnsets[id] || this.data.learnsets[toId((this.byId.get(id) || {}).base)]);
      if (!ls) return true;
      if (!this._lsSets) this._lsSets = new Map();
      let set = this._lsSets.get(id);
      if (!set) { set = new Set(ls); this._lsSets.set(id, set); }
      return set.has(toId(moveName));
    }
    /* The species a Mega Stone belongs to, e.g. "Baxcalibrite" -> "baxcaliburmega". */
    megaForStone(stoneName) {
      const k = toId(stoneName);
      for (const s of this.species) if (s.stone && toId(s.stone) === k) return s.id;
      return null;
    }
    baseIdOf(id) {
      const s = this.byId.get(id);
      return s ? toId(s.base) : id;
    }
    /* The form shown at team preview: Megas appear as their base, every other form as itself. */
    previewIdOf(id) {
      const s = this.byId.get(id);
      if (!s || !s.mega) return id;
      const b = toId(s.base);
      return this.byId.has(b) ? b : id;
    }
    megaOf(baseId) {
      return this.species.filter(s => s.mega && toId(s.base) === toId(baseId)).map(s => s.id);
    }
  }

  CME.Lexicon = Lexicon;
})(typeof window !== 'undefined' ? window : globalThis);
