// The village's own PBR surfaces, drawn once with pbr.js. Only used on High: kit.js, landscape.js, nature.js and deaths.js ask for them.
import * as THREE from '/vendor/three/three.module.js';
import { noise, cells, mixed, drawn, blurred, bake, random } from './pbr.js';

const S = 512, M = S - 1, H = 256;
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const at = (f, x, y) => f[(y & M) * S + (x & M)];
/** Scales a color field to the average brightness of the old texture, so the village keeps its colors. `hue` -1..1 turns it cooler or warmer. */
function toned(size, c, mean, hue, k = 0.05) {
  let sum = 0;
  for (let i = 0; i < c.length; i++) sum += c[i];
  const f = mean / (sum / c.length);
  const make = (d) => mixed(size, (i) => c[i] * f * (hue ? 1 + hue[i] * d : 1));
  return hue ? [make(k), make(0), make(-k)] : make(0);
}
/** Slopes (red, green: 0.5 is flat, 4 per unit) and height (blue) in one picture, for hand-written shaders. `more` fills blue and alpha with the slopes of a second field. */
function relief(size, a, ka, more, kb) {
  const d = new Uint8Array(size * size * 4), m = size - 1, c = (v) => Math.min(255, Math.max(0, 127.5 + v * 31.9));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = i * 4, l = y * size + ((x - 1) & m), r = y * size + ((x + 1) & m), u = ((y - 1) & m) * size + x, w = ((y + 1) & m) * size + x;
    d[o] = c((a[r] - a[l]) * ka); d[o + 1] = c((a[w] - a[u]) * ka);
    d[o + 2] = more ? c((more[r] - more[l]) * kb) : a[i] * 255; d[o + 3] = more ? c((more[w] - more[u]) * kb) : 255;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

let shared;
/** soft: clouds, warp: other clouds, fine: grit, fiber: long upright streaks, pits: little cells. */
const fields = () => (shared ||= {
  soft: noise(S, 5, 5, 5, 21), warp: noise(S, 7, 7, 3, 22), fine: noise(S, 90, 90, 2, 23, 0.7), fiber: noise(S, 64, 3, 3, 24, 0.7), slabs: cells(S, 5, 7, 25),
});

function stone() { // uneven courses of chiseled blocks
  const { soft, warp, fine } = fields(), r = random(31), rows = 8, q = S / rows;
  const cut = Array.from({ length: rows }, (_, j) => Math.round(j * q + (r() - 0.5) * q * 0.3)), line = new Uint8Array(S);
  const row = cut.map((top, j) => {
    line.fill(j, Math.max(0, top)); // later rows write over it
    const w = Array.from({ length: 4 + (r() * 3 | 0) }, () => 0.6 + r()), sum = w.reduce((a, b) => a + b), start = r() * S, who = new Uint8Array(S);
    let x = 0;
    const list = w.map((v, k) => { const l = x; x += v / sum * S; for (let p = Math.floor(l); p < Math.min(S, Math.ceil(x)); p++) who[p] = k; return { l, r: x, tone: r(), hue: r() * 2 - 1, up: r(), tx: r() - 0.5, ty: r() - 0.5, wet: r() }; });
    return { start: start | 0, who, list, top, end: j < rows - 1 ? 0 : S };
  });
  row.forEach((a, j) => { a.end = j < rows - 1 ? row[j + 1].top : S + row[0].top; });
  const first = row[0].top, h = new Float32Array(S * S), c = new Float32Array(S * S), hue = new Float32Array(S * S), rough = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const n = soft[i], w = warp[i], f = fine[i];
    let yy = y + (w - 0.5) * 12; // wavy joints
    if (yy < first) yy += S; else if (yy >= S + first) yy -= S;
    const a = row[line[Math.min(M, yy >= S ? 0 : yy | 0)]], R = yy >= S && first > 0 ? row[rows - 1] : a;
    const xx = (x + R.start + (n - 0.5) * 14 + S) % S, b = R.list[R.who[xx | 0]];
    const ax = Math.min(xx - b.l, b.r - xx), ay = Math.min(yy - R.top, R.end - yy), k = 13;
    const d = (ax < k && ay < k ? k - Math.hypot(k - ax, k - ay) : Math.min(ax, ay)) - 2.5 - f * 2.5 - step(0.52, 0.7, w) * f * 9; // chipped edges
    const e = step(0, 9, d), pit = step(0.68, 0.8, f) * step(0.42, 0.6, n), damp = step(0.55, 0.85, b.wet * 0.55 + w * 0.6);
    h[i] = (0.12 + f * 0.1) * (1 - e) + e * (0.55 + b.up * 0.16 + (xx - (b.l + b.r) / 2) / 90 * b.tx * 0.22 + (yy - (R.top + R.end) / 2) / 32 * b.ty * 0.2 + (n - 0.5) * 0.5 + (f - 0.5) * 0.14 * (1 - damp * 0.7) - pit * 0.12);
    c[i] = (0.46 + f * 0.08) * (1 - e) + e * (0.7 + b.tone * 0.2 + (n - 0.5) * 0.3 + (f - 0.5) * 0.1 - pit * 0.12 - damp * 0.05 + step(12, 3, d) * 0.05);
    hue[i] = b.hue * e; rough[i] = 0.96 - e * (0.06 + damp * 0.26);
  }
  return bake({ meters: 3.2, height: h, depth: 0.035, color: toned(S, c, 0.72, hue, 0.045), rough, shadow: 0.7, spread: 0.05 });
}

function wood() { // six upright planks: rings, knots, cracks
  const { soft, fine, fiber } = fields(), r = random(41), n = 6, q = S / n;
  const P = Array.from({ length: n }, () => ({ x: r() * S | 0, y: r() * S | 0, tone: r(), hue: r() * 2 - 1, up: r(), k: [0, 1].map((j) => ({ x: q * (0.25 + r() * 0.5), y: (j * 0.5 + r() * 0.38) * S, s: j && r() < 0.5 ? 0 : 5 + r() * 5 })) }));
  const h = new Float32Array(S * S), c = new Float32Array(S * S), hue = new Float32Array(S * S), rough = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const p = P[Math.min(n - 1, x / q | 0)], u = x % q, g = at(fiber, x + p.x, y + p.y), wave = at(soft, (x >> 1) + p.x, (y >> 2) * 4 + p.y);
    let bend = 0, core = 0;
    for (const k of p.k) if (k.s) {
      const dy = Math.abs(y - k.y), d = Math.hypot(u - k.x, Math.min(dy, S - dy) * 0.55) / k.s;
      if (d < 6) { bend += Math.exp(-d * 0.7) * 3; core = Math.max(core, step(1.15, 0.75, d)); }
    }
    const ring = 0.5 + 0.5 * Math.sin((u / q * 5 + wave * 3.4 + bend) * 6.283), crack = step(0.68, 0.76, g) * (1 - core), edge = step(0.5, 5, Math.min(u, q - u) + (fine[i] - 0.5) * 2);
    h[i] = edge * (0.62 + p.up * 0.14 + ring * 0.09 + (g - 0.5) * 0.42 - crack * 0.24 + core * 0.1);
    c[i] = (0.3 + edge * 0.7) * (0.76 + p.tone * 0.14 + ring * 0.07 + (g - 0.5) * 0.4 - crack * 0.17 - core * 0.24);
    hue[i] = p.hue * 0.7 + core * 0.8; rough[i] = 0.92 - edge * (ring * 0.1 + step(0.4, 0.65, g) * 0.1) + crack * 0.1;
  }
  return bake({ meters: 1.6, height: h, depth: 0.014, color: toned(S, c, 0.73, hue, 0.05), rough, shadow: 0.7, spread: 0.02 });
}

function plaster() { // trowel waves, hairline cracks, stains
  const { soft, warp, fine, slabs } = fields(), sweep = noise(S, 9, 22, 2, 51);
  const crack = mixed(S, (i, x, y) => { const k = (((y + (soft[i] - 0.5) * 90) & M) * S) + ((x + (warp[i] - 0.5) * 70) & M); return step(0.022, 0.004, slabs.edge[k]) * step(0.53, 0.62, soft[i]); });
  const stain = mixed(S, (i) => step(0.5, 0.72, warp[i] * 0.6 + soft[i] * 0.4));
  const height = mixed(S, (i, x, y) => 0.3 + at(sweep, x + soft[i] * 60, y + warp[i] * 80) * 0.45 + soft[i] * 0.25 + (fine[i] - 0.5) * 0.1 - crack[i] * 0.22);
  const color = mixed(S, (i) => 0.9 + (height[i] - 0.6) * 0.16 + (fine[i] - 0.5) * 0.03 - stain[i] * 0.06 - crack[i] * 0.2);
  return bake({ meters: 4, height, depth: 0.03, color: toned(S, color, 0.9, stain, 0.02), rough: mixed(S, (i) => 0.93 - stain[i] * 0.05 - (height[i] - 0.5) * 0.12), shadow: 0.5, spread: 0.05 });
}

function tile() { // rows of round-ended tiles; the lower end lies on the next row
  const { soft, fine, warp } = fields(), r = random(61), n = 8, q = S / n;
  const T = Array.from({ length: n * n }, () => ({ tone: r(), hue: r() * 2 - 1, up: r(), tilt: r() - 0.5, short: r() < 0.1 ? 0.12 + r() * 0.1 : r() * 0.04, side: r() - 0.5 }));
  const h = new Float32Array(S * S), c = new Float32Array(S * S), hue = new Float32Array(S * S), rough = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    let j = y / q | 0, t = y / q - j, a, s, w;
    const pick = () => { const v = x / q + (j % 2) * 0.5; a = T[(j % n) * n + (Math.floor(v) % n)]; s = (v % 1) * 2 - 1; w = Math.abs(s); };
    pick();
    if (t > 0.98 - w ** 4 * 0.2 - a.short * (a.short > 0.05 ? 0.4 + warp[i] * 1.2 + s * a.side : 1)) { j++; t -= 1; pick(); } // past the end: the tile below shows
    const gap = step(1, 0.93, w), under = step(-0.28, 0.05, t), moss = step(0.6, 0.75, soft[i]) * step(0.5, 0.2, t);
    h[i] = gap * (0.12 + Math.max(0, t) * 0.5 + Math.sqrt(1 - w * w * 0.96) * 0.26 + a.up * 0.08 + s * a.tilt * 0.14 + (fine[i] - 0.5) * 0.05 + (soft[i] - 0.5) * 0.08);
    c[i] = (0.4 + gap * 0.6) * (0.55 + under * 0.45) * (0.68 + a.tone * 0.24 + (soft[i] - 0.5) * 0.22 + (fine[i] - 0.5) * 0.08 + step(0.8, 0.97, t) * 0.05 - moss * 0.08);
    hue[i] = a.hue - moss; rough[i] = 0.86 - a.tone * 0.12 + moss * 0.1 + (fine[i] - 0.5) * 0.1;
  }
  return bake({ meters: 2.2, height: h, depth: 0.035, color: toned(S, c, 0.68, hue, 0.07), rough, shadow: 0.7, spread: 0.035 });
}

function thatch() { // straw in four ragged layers
  const { soft, fiber } = fields();
  const straw = drawn(S, 71, (g, s, r) => {
    for (let i = 0; i < 4200; i++) {
      const x = r() * s, y = r() * s, l = 30 + r() * 60, v = 70 + (i / 4200) * 90 + r() * 95 | 0, dx = (r() - 0.5) * 12;
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.4 + r() * 2;
      for (const ox of x < 12 ? [0, s] : x > s - 12 ? [0, -s] : [0]) for (const oy of y + l > s ? [0, -s] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + dx + ox, y + l + oy); g.stroke(); }
    }
  }, '#444');
  const layer = mixed(S, (i, x, y) => ((y + at(fiber, x * 2, 40) * 34 + (soft[i] - 0.5) * 30 + S) % (S / 4)) / (S / 4)); // 0 under the layer above .. 1 its cut ends
  const height = mixed(S, (i) => layer[i] * step(1, 0.96, layer[i]) * 0.5 + straw[i] * 0.34 + soft[i] * 0.16);
  const color = mixed(S, (i) => (0.42 + straw[i] * 0.5 + (soft[i] - 0.5) * 0.2) * (0.72 + 0.28 * step(0, 0.22, layer[i])));
  return bake({ meters: 2.4, height, depth: 0.05, color: toned(S, color, 0.69, mixed(S, (i) => (soft[i] - 0.5) * 3), 0.05), rough: mixed(S, (i) => 1 - straw[i] * 0.2), shadow: 0.6, spread: 0.05 });
}

function cobble() { // worn round stones in sand
  const { soft, warp, fine } = fields(), { edge, id } = cells(S, 10, 10, 81, 0.6);
  const top = mixed(S, (i, x, y) => step(0.05, 0.5, edge[((y + (soft[i] - 0.5) * 20) & M) * S + ((x + (warp[i] - 0.5) * 20) & M)] + (fine[i] - 0.5) * 0.05));
  const height = mixed(S, (i) => Math.sqrt(top[i]) * (0.7 + id[i] * 0.16) + (soft[i] - 0.5) * 0.14 + (fine[i] - 0.5) * 0.08);
  const color = mixed(S, (i) => 0.36 + fine[i] * 0.1 + step(0, 0.5, top[i]) * (0.16 + id[i] * 0.2 + (soft[i] - 0.5) * 0.2));
  return bake({ meters: 3, height, depth: 0.045, color: toned(S, color, 0.56, mixed(S, (i) => (id[i] * 7 % 1) * 2 - 1), 0.04), rough: mixed(S, (i) => 0.96 - top[i] * (0.22 + soft[i] * 0.16)), shadow: 0.8, spread: 0.05 });
}

function metal() { // hammered iron, brushed, with dull rusty patches
  const { near } = cells(H, 11, 11, 91), dent = blurred(near, H, 2), soft = noise(H, 4, 4, 4, 92), brush = noise(H, 5, 90, 1, 93), grit = noise(H, 60, 60, 2, 94);
  const rust = mixed(H, (i) => step(0.54, 0.72, soft[i] * 0.85 + grit[i] * 0.15));
  return { envMapIntensity: 0.7, ...bake({
    size: H, meters: 0.6, depth: 0.004, height: mixed(H, (i) => dent[i] * 0.7 + brush[i] * 0.06 + rust[i] * grit[i] * 0.2), shadow: 0.4,
    color: toned(H, mixed(H, (i) => 0.92 + (dent[i] - 0.4) * 0.12 + (brush[i] - 0.5) * 0.08 - rust[i] * 0.08), 0.95, rust, 0.12),
    rough: mixed(H, (i) => 0.4 + (brush[i] - 0.5) * 0.16 + rust[i] * 0.3), metal: mixed(H, (i) => 0.74 - rust[i] * 0.35),
  }) };
}
function plain() { // a hint of grain, so nothing looks like plastic
  const soft = noise(H, 5, 5, 4, 95), grit = noise(H, 50, 50, 2, 96, 0.6), height = mixed(H, (i) => soft[i] * 0.6 + grit[i] * 0.4);
  return bake({ size: H, meters: 1, height, depth: 0.007, color: mixed(H, (i) => 0.97 + (height[i] - 0.5) * 0.12), rough: mixed(H, (i) => 0.9 + (soft[i] - 0.5) * 0.16), shadow: 0.3 });
}
function rock() { // tilted layers, split by cracks
  const { soft, warp, fine, slabs } = fields(), bed = noise(S, 2, 16, 3, 97, 0.6);
  const crack = mixed(S, (i, x, y) => step(0.05, 0, slabs.edge[((y + (soft[i] - 0.5) * 170) & M) * S + ((x + (warp[i] - 0.5) * 120) & M)]) * step(0.44, 0.6, warp[i])); // only here and there
  const layer = mixed(S, (i, x, y) => { const v = at(bed, x, y + (soft[i] - 0.5) * 70) * 7, k = Math.floor(v); return (k + step(0.55, 1, v - k)) / 7; }); // steps
  const height = mixed(S, (i) => layer[i] * 0.8 + soft[i] * 0.3 + (fine[i] - 0.5) * 0.1 - crack[i] * 0.3);
  const set = bake({ meters: 1.6, height, depth: 0.09, color: toned(S, mixed(S, (i) => 0.86 + (layer[i] - 0.5) * 0.45 + (fine[i] - 0.5) * 0.12 - crack[i] * 0.2), 0.86, mixed(S, (i) => (warp[i] - 0.5) * 2), 0.05), rough: mixed(S, (i) => 0.95 - layer[i] * 0.16), shadow: 0.6, spread: 0.05 });
  for (const t of [set.map, set.normalMap, set.aoMap]) t.repeat.set(4, 2); // the boulder's own UVs go around it once
  return set;
}
/** Upright bark ridges as slopes and height. */
function bark() {
  const ridge = noise(H, 9, 3, 3, 98, 0.6), split = noise(H, 26, 5, 2, 99);
  return relief(H, mixed(H, (i) => step(0.02, 0.2, Math.abs(ridge[i] - 0.5)) * 0.7 + split[i] * 0.3), 11);
}
/** Slopes of the stones in the ground's detail picture (red, green) and of its soil and grass (blue, alpha). */
function ground(detail) {
  const { data, width: n } = detail.image, { fine, soft } = fields();
  const up = (c) => mixed(S, (i, x, y) => { // twice the pixels, softly
    const X = x >> 1, Y = y >> 1, X1 = (X + 1) % n, Y1 = (Y + 1) % n, u = (x & 1) / 2, v = (y & 1) / 2, g = (a, b) => data[(b * n + a) * 4 + c] / 255;
    return (g(X, Y) * (1 - u) + g(X1, Y) * u) * (1 - v) + (g(X, Y1) * (1 - u) + g(X1, Y1) * u) * v;
  });
  const b = blurred(up(2), S, 2), a = blurred(up(3), S, 2), g = up(1);
  return relief(S, mixed(S, (i) => Math.sqrt(step(0.02, 0.75, b[i])) * (0.8 + a[i] * 0.2) + (fine[i] - 0.5) * 0.09 + (soft[i] - 0.5) * 0.16), 5, mixed(S, (i) => g[i] * 0.8 + fine[i] * 0.2), 3.2);
}

const MAKE = { stone, wood, plaster, thatch, tile, cobble, metal, plain, rock, bark, ground }, made = {};
/** A surface by name, made the first time it is asked for: material settings, or one texture for bark and ground. */
export function surface(name, arg) {
  if (made[name]) return made[name];
  const t = performance.now(), out = (made[name] = MAKE[name](arg));
  performance.measure('pbr ' + name, { start: t, end: performance.now() }); // shown in the browser's profiler
  return out;
}
