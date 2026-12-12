/* Where things are on screen. Regions are normalised 0..1 of the reference layout (the owner's
   iPhone, 2556x1180): since 2026-10-18 every recording is first brought to that layout by
   geometry.js (black borders cut, edge margins and shape matched), so one profile serves all.
   Profiles are still kept per shape, for a picture the geometry step leaves as it is.

   Champions has no text box: battle text floats over the arena in a band across the lower
   middle, ability/item popups appear at the left (yours) or right (theirs), and your move
   buttons stack on the right. The defaults below were measured on an iPhone recording
   (2556x1180); they are deliberately generous because the white-text filter ignores scenery.
   Team select / Standing By need no regions at all: they are located by card colour.

   profile = { key, label, w, h, version, regions: {message, popupYou, popupOpp, moveMenu},
               calibrated: {region: isoDate} } */
(function (root) {
  'use strict';
  const CME = root.CME;

  const VERSION = 3;
  const keyFor = (w, h) => (w / h).toFixed(2);

  function defaultRegions() {
    return {
      /* Text starts about 21% across on phones; starting a little left of that keeps the
         arena to its left (and its white sparkles) out of the read. */
      message: { x: 0.16, y: 0.62, w: 0.8, h: 0.16 },
      popupYou: { x: 0.0, y: 0.26, w: 0.34, h: 0.24 },
      popupOpp: { x: 0.66, y: 0.26, w: 0.34, h: 0.24 },
      /* Down to 0.97: the Switch's four buttons sit lower (no Back button). */
      moveMenu: { x: 0.66, y: 0.38, w: 0.32, h: 0.59 },
    };
  }
  function fresh(w, h) {
    return {
      key: keyFor(w, h), label: w / h > 1.9 ? `Phone ${w}x${h}` : `16:9 ${w}x${h}`, w, h,
      version: VERSION, updated: null, calibrated: {}, regions: defaultRegions(),
    };
  }

  class Profiles {
    constructor() { this.all = {}; }
    async load() { this.all = await CME.store.profiles() || {}; return this; }
    async save() { await CME.store.saveProfiles(this.all); }
    forSize(w, h) {
      const k = keyFor(w, h);
      let p = this.all[k];
      /* Layouts from before Champions' real UI was known (version 1) described a text box
         that does not exist; start those over. */
      if (!p || p.version !== VERSION) p = this.all[k] = fresh(w, h);
      p.calibrated = p.calibrated || {};
      for (const [name, r] of Object.entries(defaultRegions())) if (!p.regions[name]) p.regions[name] = r;
      return p;
    }
    static defaults() { return defaultRegions(); }
  }

  CME.Profiles = Profiles;
  CME.profileKey = keyFor;
})(window);
