/* What a character can look like. Used by the browser (window.WWLook) and by the server (require). */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WWLook = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  // Every choice is open to every body: any clothes, hair or beard on anyone.
  const OPTIONS = {
    body: { male: 'Male', female: 'Female' },
    face: { soft: 'Soft', strong: 'Strong', round: 'Round', sharp: 'Sharp', old: 'Weathered' },
    marks: { none: 'None', freckles: 'Freckles', scar: 'Scar', warpaint: 'War paint' },
    hair: { bald: 'Bald', short: 'Short', messy: 'Messy', bowl: 'Bowl cut', long: 'Long', ponytail: 'Ponytail', braids: 'Braids', bun: 'Bun', curly: 'Curly', tonsure: 'Tonsure' },
    beard: { none: 'None', stubble: 'Stubble', moustache: 'Moustache', short: 'Short beard', full: 'Full beard', braided: 'Braided beard' },
    top: { tunic: 'Tunic', peasant: 'Peasant shirt', jerkin: 'Leather jerkin', gambeson: 'Gambeson', noble: 'Noble doublet', dress: 'Village dress', gown: 'Noble gown', robe: "Monk's robe", chainmail: 'Chainmail', plate: 'Plate armor' },
    legs: { trousers: 'Trousers', hose: 'Hose', wraps: 'Leg wraps', skirt: 'Long skirt' },
    feet: { boots: 'Boots', tall: 'Tall boots', shoes: 'Shoes', sandals: 'Sandals', barefoot: 'Barefoot' },
    gloves: { none: 'None', leather: 'Leather gloves', bracers: 'Bracers', gauntlets: 'Gauntlets' },
    cloak: { none: 'None', short: 'Short cape', long: 'Long cloak', fur: 'Fur cloak' },
    hat: { none: 'None', hood: 'Hood', coif: 'Coif', straw: 'Straw hat', cap: 'Felt cap', feathered: 'Feathered hat', veil: 'Veil', circlet: 'Circlet', crown: 'Crown', helmet: 'Iron helmet' },
    belt: { none: 'None', rope: 'Rope', leather: 'Leather belt', pouch: 'Belt and pouch', sword: 'Belt and sword' },
  };
  const COLORS = {
    skin: ['#f6d7c3', '#eabf9f', '#d9a27c', '#bd8259', '#99623e', '#74462b', '#4f2e1d', '#331d14'],
    eyes: ['#4a2f1c', '#7a5a2c', '#4d6b3a', '#3f6f8f', '#7d8a94', '#1d1713'],
    hairColor: ['#16110e', '#3a2416', '#6b4223', '#a06a35', '#d2ab66', '#8d2f16', '#8c8883', '#e6e1d8'],
    topColor: ['#6b2a25', '#8a5a2b', '#59602f', '#2f4a3a', '#2f4560', '#4b335a', '#8c8271', '#2b2725'],
    trimColor: ['#c9a34e', '#d9cdb4', '#8a5a2b', '#6b2a25', '#2f4560', '#2b2725'],
    legsColor: ['#3f372e', '#5b4a36', '#76694f', '#3b4232', '#33394a', '#241f1c'],
    feetColor: ['#2f2016', '#4c3320', '#6e4d2f', '#1d1815'],
    cloakColor: ['#3d4434', '#5a1f1f', '#26344a', '#4a3a2a', '#3f2b4a', '#1f1c1b'],
    hatColor: ['#4a3a2a', '#5a1f1f', '#3d4434', '#26344a', '#c4a565', '#8c8271'],
  };
  const RANGES = { height: [0.9, 1.1], build: [0, 1] };
  const DEFAULT = {
    body: 'male', height: 1, build: 0.45, skin: '#d9a27c', face: 'soft', marks: 'none', eyes: '#4a2f1c',
    hair: 'short', hairColor: '#3a2416', beard: 'none', top: 'tunic', topColor: '#59602f', trimColor: '#c9a34e',
    legs: 'trousers', legsColor: '#3f372e', feet: 'boots', feetColor: '#4c3320', gloves: 'none',
    cloak: 'none', cloakColor: '#5a1f1f', hat: 'none', hatColor: '#4a3a2a', belt: 'leather',
  };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /** Turn anything into a complete, valid look. Unknown or bad values fall back to `base`. */
  function clean(input, base) {
    const out = { ...DEFAULT, ...(base || {}) };
    if (!input || typeof input !== 'object') return out;
    for (const k of Object.keys(OPTIONS)) if (typeof input[k] === 'string' && has(OPTIONS[k], input[k])) out[k] = input[k];
    for (const k of Object.keys(COLORS)) if (typeof input[k] === 'string' && /^#[0-9a-f]{6}$/i.test(input[k])) out[k] = input[k].toLowerCase();
    for (const k of Object.keys(RANGES)) {
      if (typeof input[k] === 'number' && Number.isFinite(input[k])) out[k] = Math.round(Math.min(RANGES[k][1], Math.max(RANGES[k][0], input[k])) * 100) / 100;
    }
    return out;
  }
  /** A random but believable character. rand() returns 0..1. */
  function random(rand = Math.random) {
    const pick = (a) => a[Math.floor(rand() * a.length)];
    const look = {};
    for (const k of Object.keys(OPTIONS)) look[k] = pick(Object.keys(OPTIONS[k]));
    for (const k of Object.keys(COLORS)) look[k] = pick(COLORS[k]);
    look.height = 0.93 + rand() * 0.13;
    look.build = 0.15 + rand() * 0.7;
    const f = look.body === 'female';
    if (f || rand() < 0.35) look.beard = 'none';
    if (!f && (look.top === 'dress' || look.top === 'gown')) look.top = pick(['tunic', 'noble', 'jerkin', 'gambeson']);
    if (!f && look.legs === 'skirt') look.legs = 'trousers';
    if (rand() < 0.5) look.hat = 'none';
    if (rand() < 0.7) look.marks = 'none';
    if (rand() < 0.5) look.gloves = 'none';
    if (look.feet === 'barefoot' && rand() < 0.7) look.feet = 'shoes';
    return clean(look);
  }
  /** The same starting character every time for the same id, so nobody is a clone before customizing. */
  function fromId(id) {
    let s = 2166136261;
    for (const c of String(id)) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
    return random(() => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    });
  }
  // This device's own character (browser only). Made up once at random until the player saves one.
  const KEY = 'ww_look';
  function save(look) { const c = clean(look); localStorage.setItem(KEY, JSON.stringify(c)); return c; }
  function saved() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) return clean(s); } catch (e) { /* unreadable: start again */ }
    return save(random());
  }
  return { OPTIONS, COLORS, RANGES, DEFAULT, clean, random, fromId, save, saved };
});
