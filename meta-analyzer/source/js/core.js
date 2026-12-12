/* ===== Core helpers =====
   Names and behaviour match Champions Deck exactly ($, esc, toId, TYPES, C, I, CHART, mult,
   typeBadge, sdName, sdSprite, calcStat, rgba), so a function can move between the two apps,
   or this whole app can become a page of the other, without a rename. Everything this app adds
   is prefixed mx (or MX_) to stay clear of Champions Deck's globals. */
/* Dev or prod, read from the address: Champions Deck's CDEnv, copied byte for byte (keep it identical
   in every app; a new dev address goes into all copies). */
/*@@shared:CDEnv@@*/
/* 2.7.0: looks as options (Theme menu in the top bar), shared with the Deck and the phone. */
/*@@shared:CDTheme@@*/
/*@@shared:CDItems@@*/
CDTheme.init('meta');
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const TYPES = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'];
const C = { Normal: '#9ca3af', Fire: '#f97316', Water: '#38bdf8', Electric: '#facc15', Grass: '#22c55e', Ice: '#67e8f9', Fighting: '#ef4444', Poison: '#a855f7', Ground: '#c0844b', Flying: '#60a5fa', Psychic: '#ec4899', Bug: '#84cc16', Rock: '#a16207', Ghost: '#7c3aed', Dragon: '#6366f1', Dark: '#475569', Steel: '#94a3b8', Fairy: '#f0abfc' };
const CHART = { Normal: { Rock: .5, Ghost: 0, Steel: .5 }, Fire: { Fire: .5, Water: .5, Grass: 2, Ice: 2, Bug: 2, Rock: .5, Dragon: .5, Steel: 2 }, Water: { Fire: 2, Water: .5, Grass: .5, Ground: 2, Rock: 2, Dragon: .5 }, Electric: { Water: 2, Electric: .5, Grass: .5, Ground: 0, Flying: 2, Dragon: .5 }, Grass: { Fire: .5, Water: 2, Grass: .5, Poison: .5, Ground: 2, Flying: .5, Bug: .5, Rock: 2, Dragon: .5, Steel: .5 }, Ice: { Fire: .5, Water: .5, Grass: 2, Ice: .5, Ground: 2, Flying: 2, Dragon: 2, Steel: .5 }, Fighting: { Normal: 2, Ice: 2, Poison: .5, Flying: .5, Psychic: .5, Bug: .5, Rock: 2, Ghost: 0, Dark: 2, Steel: 2, Fairy: .5 }, Poison: { Grass: 2, Poison: .5, Ground: .5, Rock: .5, Ghost: .5, Steel: 0, Fairy: 2 }, Ground: { Fire: 2, Electric: 2, Grass: .5, Poison: 2, Flying: 0, Bug: .5, Rock: 2, Steel: 2 }, Flying: { Electric: .5, Grass: 2, Fighting: 2, Bug: 2, Rock: .5, Steel: .5 }, Psychic: { Fighting: 2, Poison: 2, Psychic: .5, Dark: 0, Steel: .5 }, Bug: { Fire: .5, Grass: 2, Fighting: .5, Poison: .5, Flying: .5, Psychic: 2, Ghost: .5, Dark: 2, Steel: .5, Fairy: .5 }, Rock: { Fire: 2, Ice: 2, Fighting: .5, Ground: .5, Flying: 2, Bug: 2, Steel: .5 }, Ghost: { Normal: 0, Psychic: 2, Ghost: 2, Dark: .5 }, Dragon: { Dragon: 2, Steel: .5, Fairy: 0 }, Dark: { Fighting: .5, Psychic: 2, Ghost: 2, Dark: .5, Fairy: .5 }, Steel: { Fire: .5, Water: .5, Electric: .5, Ice: 2, Rock: 2, Steel: .5, Fairy: 2 }, Fairy: { Fire: .5, Fighting: 2, Poison: .5, Dragon: 2, Dark: 2, Steel: .5 } };
const I = { Normal: '●', Fire: '🔥', Water: '💧', Electric: '⚡', Grass: '葉', Ice: '❄', Fighting: '拳', Poison: '☠', Ground: '⬢', Flying: '羽', Psychic: '✦', Bug: '蟲', Rock: '◆', Ghost: '☾', Dragon: '竜', Dark: '◐', Steel: '▣', Fairy: '✿' };
function rgba(hex, a) { hex = (hex || '#38b8c7').replace('#', ''); if (hex.length === 3) hex = hex.split('').map(c => c + c).join(''); const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16); return `rgba(${r},${g},${b},${a})`; }
function mult(atk, defTypes) { let m = 1; for (const d of defTypes) { const c = CHART[atk] || {}; if (d in c) m *= c[d]; } return m; }
/* Type chips take a fill white text can be read on (7.3.0, shared/CDTheme.js onWhite). */
function typeFill(t) { const c = C[t] || '#64748b'; return typeof CDTheme !== 'undefined' && CDTheme.onWhite ? CDTheme.onWhite(c) : c; }
function typeBadge(t, small = false) { return `<span class="typeBadge ${small ? 'small' : ''}" data-tip-label="${esc(t)}" style="background:${typeFill(t)}"><span>${I[t] || '•'}</span>${esc(t)}</span>`; }
/* Champions: Level 50, IVs 31, 1 Stat Point = +1. Same as Champions Deck's calcStat. */
function calcStat(base, sp, isHP) { return isHP ? base + 75 + sp : base + 20 + sp; }

/* ---- sprites: Champions Deck's chain (exact form -> plain Mega -> base species) ---- */
const SD_SPRITE = 'https://play.pokemonshowdown.com/sprites/';
function sdName(m) {
  if (!m) return '';
  return toId(m.bs || m.n || m.name) + (m.fo ? '-' + toId(m.fo) : '');
}
function sdSprite(m) {
  if (!m) return '';
  const SP = (MX.dex && MX.dex.sprite) || {};
  const full = sdName(m), bare = toId(m.bs || m.n);
  let name = (SP.alias || {})[full] || full;
  if ((SP.pokeapiPixel || {})[full]) return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/' + SP.pokeapiPixel[full] + '.png';
  if ((SP.noGen5 || {})[name]) name = (MX.dex.species[bare + 'mega'] && !(SP.noGen5 || {})[bare + '-mega']) ? bare + '-mega' : bare;
  return SD_SPRITE + 'gen5/' + name + '.png';
}

/* ---- small numeric helpers ---- */
const pct = (x, d = 1) => x == null || isNaN(x) ? '—' : (100 * x).toFixed(d) + '%';
const num = x => x == null ? '—' : Number(x).toLocaleString('en-US');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/* Wilson 95% interval for a win rate. Small samples get wide intervals instead of a confident
   number: 3-0 is not a 100% win rate. */
function wilson(w, n) {
  if (!n) return [0, 1];
  const z = 1.96, p = w / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
function dayKey(ms) { return new Date(ms).toISOString().slice(0, 10); }
function ago(iso) {
  if (!iso) return 'never';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400 * 1.5) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' days ago';
}
function shortDate(iso) { if (!iso) return ''; const d = new Date(iso); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }

/* ---- storage: Champions Deck's Store pattern, own key ---- */
const MX_KEY = 'championsMeta.v1';
const MXStore = (() => {
  let ok = false, mem = {};
  try { localStorage.setItem('__mxt', '1'); localStorage.removeItem('__mxt'); ok = true; } catch (e) { /* private mode: memory only */ }
  return {
    get() { try { return ok ? localStorage.getItem(MX_KEY) : mem[MX_KEY] || null; } catch (e) { return mem[MX_KEY] || null; } },
    set(v) { mem[MX_KEY] = v; if (ok) { try { localStorage.setItem(MX_KEY, v); } catch (e) { ok = false; } } },
    get ok() { return ok; },
  };
})();

function toast(msg, ms = 2600) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), ms);
}
function mxWarn(where, e) { try { console.warn('[Champions Meta] ' + where + ':', e); } catch (_) { } }

