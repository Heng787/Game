// PBR texture maker: draws seamless color, bump (normal), roughness and shadow (ambient occlusion) maps in code.
// Used by the village (kit.js, landscape.js, nature.js) and by the characters (avatar/rig.js, wolf.js).
import * as THREE from '/vendor/three/three.module.js';

/** Full PBR only on High. Low keeps its small, cheap textures. Read once, when the page or frame loads. */
export const RICH = (() => {
  const s = (w) => { try { return w.WWSettings; } catch { return null; } };
  const set = typeof window === 'undefined' ? null : (window.parent !== window && s(window.parent)) || s(window);
  return !!set && set.get().graphics === 'high';
})();

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export function random(seed) { // always the same for the same seed
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Seamless square fields, all Float32Array(size * size) with values about 0..1, row by row from the top.
 * noise: soft clouds. `cx`, `cy` = whole number of blobs across and down (use different numbers for stretched grain).
 */
export function noise(size, cx, cy = cx, octaves = 4, seed = 1, fall = 0.5) {
  const out = new Float32Array(size * size), r = random(seed);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves && Math.max(cx, cy) <= size / 2; o++, cx *= 2, cy *= 2, amp *= fall) {
    const g = new Float32Array(cx * cy).map(() => r()), X = new Int32Array(size), X1 = new Int32Array(size), F = new Float32Array(size);
    for (let x = 0; x < size; x++) { const u = (x / size) * cx, i = Math.floor(u), f = u - i; X[x] = i; X1[x] = (i + 1) % cx; F[x] = f * f * (3 - 2 * f); }
    for (let y = 0; y < size; y++) {
      const v = (y / size) * cy, j = Math.floor(v), f = v - j, fy = f * f * (3 - 2 * f), a = j * cx, b = ((j + 1) % cy) * cx;
      for (let x = 0, k = y * size; x < size; x++, k++) {
        const p = g[a + X[x]], q = g[b + X[x]], m = p + (g[a + X1[x]] - p) * F[x], n = q + (g[b + X1[x]] - q) * F[x];
        out[k] += (m + (n - m) * fy) * amp;
      }
    }
    sum += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/** Cells, for cobbles, scales, cracks and pores: { near: distance to the nearest center, edge: distance to the border (0 on it), id: 0..1 per cell }. */
export function cells(size, nx, ny = nx, seed = 1, jitter = 0.85) {
  const r = random(seed), P = Array.from({ length: nx * ny }, () => [0.5 + (r() - 0.5) * jitter, 0.5 + (r() - 0.5) * jitter, r()]);
  const near = new Float32Array(size * size), edge = new Float32Array(size * size), id = new Float32Array(size * size);
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k++) {
    const u = (x / size) * nx, v = (y / size) * ny, i = Math.floor(u), j = Math.floor(v);
    let a = 9, b = 9, who = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const p = P[((j + dj + ny) % ny) * nx + ((i + di + nx) % nx)], d = Math.hypot(i + di + p[0] - u, j + dj + p[1] - v);
      if (d < a) { b = a; a = d; who = p[2]; } else if (d < b) b = d;
    }
    near[k] = a; edge[k] = b - a; id[k] = who;
  }
  return { near, edge, id };
}
/** A field drawn with the normal canvas tools in greys: black 0, white 1. paint(ctx, size, rand). Draw over the borders on both sides to stay seamless. */
export function drawn(size, seed, paint, back = '#000') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = back; g.fillRect(0, 0, size, size);
  paint(g, size, random(seed));
  const d = g.getImageData(0, 0, size, size).data, out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] / 255;
  return out;
}
/** New field from others: mixed(size, (i, x, y) => value). */
export function mixed(size, f) {
  const out = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) out[i] = f(i, x, y);
  return out;
}
/** Seamless soft blur, `r` pixels wide. */
export function blurred(a, size, r) {
  r = Math.max(1, Math.round(r));
  const pass = (from, step, line) => {
    const to = new Float32Array(from.length), n = 2 * r + 1;
    for (let l = 0; l < size; l++) {
      const at = (k) => from[l * line + (((k % size) + size) % size) * step];
      let s = 0;
      for (let k = -r; k <= r; k++) s += at(k);
      for (let k = 0; k < size; k++) { to[l * line + k * step] = s / n; s += at(k + r + 1) - at(k - r); }
    }
    return to;
  };
  return pass(pass(a, 1, size), size, 1);
}

function texture(data, size, srgb, anisotropy) {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
/**
 * Turns fields into the settings of a MeshStandardMaterial: new MeshStandardMaterial({ vertexColors: true, ...bake({...}) }).
 *   size    pixels, a power of two (512 for big surfaces, 256 for small ones)
 *   meters  how much of the world one repeat covers
 *   height  field 0..1, and `depth`: how many meters lie between 0 and 1 (0.01 = 1 cm). Makes the bumps.
 *   color   field (grey) or [r, g, b] fields, 0..1 as seen on screen. It multiplies the vertex color, so stay light: about 0.6..1.
 *   rough   field or number, 0 mirror .. 1 dull;  metal  field or number
 *   shadow  0..1, how dark cracks and pits get;  spread  size of those shadows in meters
 */
export function bake({ size = 512, meters = 1, height, depth = 0.01, color = 1, rough = 0.9, metal = 0, shadow = 0.7, spread = meters / 40, anisotropy = 8 }) {
  const n = size * size, get = (f) => (typeof f === 'number' ? () => f : (i) => f[i]);
  const rgb = Array.isArray(color) ? color.map(get) : [get(color), null, null];
  const C = new Uint8Array(n * 4), N = new Uint8Array(n * 4), O = new Uint8Array(n * 4);
  const R = get(rough), M = get(metal), k = (depth * size) / meters / 2, mask = size - 1;
  const wide = blurred(height, size, (spread / meters) * size), dark = (shadow * depth) / spread * 3;
  // DataTexture row 0 is v = 0, the bottom, so rows are written upside down: fields read like a picture.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = ((size - 1 - y) * size + x) * 4;
    const dx = (height[y * size + ((x + 1) & mask)] - height[y * size + ((x - 1) & mask)]) * k;
    const dy = (height[((y + 1) & mask) * size + x] - height[((y - 1) & mask) * size + x]) * k; // positive: rises downward
    const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
    N[o] = 127.5 - dx * l; N[o + 1] = 127.5 + dy * l; N[o + 2] = 127.5 + l; N[o + 3] = 255;
    const a = rgb[0](i);
    C[o] = clamp(a) * 255; C[o + 1] = clamp(rgb[1] ? rgb[1](i) : a) * 255; C[o + 2] = clamp(rgb[2] ? rgb[2](i) : a) * 255; C[o + 3] = 255;
    O[o] = clamp(1 - Math.max(0, wide[i] - height[i]) * dark, 0.15) * 255; O[o + 1] = clamp(R(i)) * 255; O[o + 2] = clamp(M(i)) * 255; O[o + 3] = 255;
  }
  const map = texture(C, size, true, anisotropy), normalMap = texture(N, size, false, anisotropy), orm = texture(O, size, false, Math.min(4, anisotropy));
  // One picture holds shadow (red), roughness (green) and metal (blue), as three.js reads them.
  return { map, normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 };
}
