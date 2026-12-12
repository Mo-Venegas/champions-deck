/* Talks to server.js. Everything persistent lives on disk in the data folder, so it survives
   browser resets and can sit in a file-sync folder with the rest of your Pokémon files. */
(function (root) {
  'use strict';
  const CME = root.CME;

  async function j(method, url, body) {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${await r.text()}`);
    return r.json();
  }

  /* Big inline images (frames, crops) are written as files next to the match and replaced by
     their URL, so match JSON stays small and quick to list. */
  async function externalise(match) {
    const put = async (name, dataUrl) => (await j('POST', `/api/matches/${match.id}/asset`, { name, dataUrl })).url;
    for (const [k, v] of Object.entries(match.frames || {})) if (typeof v === 'string' && v.startsWith('data:')) match.frames[k] = await put('frame-' + k, v);
    for (const side of ['you', 'opp']) for (const p of match[side].preview || []) {
      if (typeof p.crop === 'string' && p.crop.startsWith('data:')) p.crop = await put(`icon-${side}-${p.slot}`, p.crop);
    }
    return match;
  }

  CME.store = {
    config: () => j('GET', '/api/config'),
    deck: () => j('GET', '/api/deck'),
    list: () => j('GET', '/api/matches'),
    get: id => j('GET', `/api/matches/${id}`),
    /* fresh: a new extraction; if this game was saved before, the old version goes to trash. */
    async save(match, { fresh = false } = {}) { await externalise(match); return j('PUT', `/api/matches/${match.id}${fresh ? '?fresh=1' : ''}`, match); },
    reveal: path => j('POST', '/api/reveal', { path }),
    /* Settings: one value, or {pick: true} for the Windows picker; restart after a folder change. */
    setting: (key, opts) => j('POST', '/api/setting', { key, ...opts }),
    restart: () => j('POST', '/api/restart'),
    remove: id => j('DELETE', `/api/matches/${id}`),
    icons: () => j('GET', '/api/icons'),
    addIcon: (species, dataUrl) => j('POST', '/api/icons', { species, dataUrl }),
    removeIcon: (species, file) => j('DELETE', `/api/icons/${species}/${file}`),
    profiles: () => j('GET', '/api/profiles'),
    saveProfiles: p => j('PUT', '/api/profiles', p),
    settings: () => j('GET', '/api/settings'),
    saveSettings: s => j('PUT', '/api/settings', s),
    /* Diagnostics to logs/<date>.log; never fails the caller. */
    log: entry => j('POST', '/api/log', { ua: navigator.userAgent, ...entry }).catch(() => null),
  };

  /* Browser download of a text file (exports). */
  CME.download = (name, text, type = 'application/json') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
})(window);
