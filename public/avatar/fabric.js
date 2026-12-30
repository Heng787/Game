// Detailed character textures for High graphics: each entry is one bake() from world/pbr.js.
// Colors are light greys around the brightness of the simple textures, because the player's color multiplies them.
import { noise, cells, drawn, mixed, bake } from '../world/pbr.js';

export const METERS = { cloth: 0.1, leather: 0.16, mail: 0.066, hair: 0.09, fur: 0.12, metal: 0.22, skin: 0.12, plain: 0.15 }; // per repeat
const S = 256, PI = Math.PI;
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The field moved to an average of `mean`, with `range` between its 0 and 1. */
const tone = (f, mean, range) => { let m = 0; for (const v of f) m += v; m /= f.length; return f.map((v) => Math.min(1, mean + (v - m) * range)); };
const make = (key, o) => bake({ size: S, meters: METERS[key], ...o });
/** Runs a drawing at every place where it crosses the border, so it stays seamless. */
const wrap = (x, y, r, f) => { for (const a of [-S, 0, S]) for (const b of [-S, 0, S]) if (x + a > -r && x + a < S + r && y + b > -r && y + b < S + r) f(x + a, y + b); };

function cloth() { // plain weave: each thread goes over one, under one
  const T = 8, slub = noise(S, 32, 3, 2, 3), slubY = noise(S, 3, 32, 2, 4), fuzz = noise(S, 60, 60, 2, 5);
  const height = mixed(S, (i, x, y) => {
    const u = (x + 0.5) / T, v = (y + 0.5) / T, a = Math.floor(u) & 1 ? -1 : 1, b = Math.floor(v) & 1 ? -1 : 1;
    const warp = Math.sqrt(Math.sin(PI * (u % 1))) * (0.62 + 0.38 * a * Math.sin(PI * v)) * (0.8 + 0.4 * slub[i]);
    const weft = Math.sqrt(Math.sin(PI * (v % 1))) * (0.62 - 0.38 * b * Math.sin(PI * u)) * (0.8 + 0.4 * slubY[i]);
    return Math.max(warp, weft) * 0.85 + fuzz[i] * 0.1;
  });
  return make('cloth', { height, depth: 0.0011, color: tone(height, 0.915, 0.4), rough: mixed(S, (i) => 0.99 - 0.12 * height[i] + 0.1 * (fuzz[i] - 0.5)), shadow: 0.6, spread: 0.002 });
}
function leather() { // pebbles, creases, smoother worn patches
  const c = cells(S, 34, 34, 11, 0.95), big = noise(S, 3, 3, 3, 12), fold = noise(S, 4, 5, 3, 13), worn = noise(S, 2, 3, 3, 14);
  const crease = fold.map((v) => 1 - step(0, 0.045, Math.abs(v - 0.5))), smoothed = worn.map((v) => step(0.45, 0.68, v));
  const height = mixed(S, (i) => 0.25 + (step(0, 0.35, c.edge[i]) * 0.5 + c.id[i] * 0.08) * (1 - 0.6 * smoothed[i]) + 0.3 * smoothed[i] + 0.15 * big[i] - 0.2 * crease[i]);
  return make('leather', { height, depth: 0.0011, color: tone(height, 0.935, 0.3), rough: mixed(S, (i) => 0.7 - 0.2 * smoothed[i] - 0.1 * step(0.1, 0.4, c.edge[i]) + 0.15 * crease[i]), shadow: 0.7, spread: 0.003 });
}
function metal() { // calm bumps, so big plates mirror cleanly; most of the wear is in the shine
  const brush = noise(S, 8, 128, 1, 21), stain = noise(S, 4, 4, 4, 22), hit = cells(S, 6, 6, 23, 1);
  const cut = drawn(S, 24, (g, s, r) => {
    g.lineWidth = 1;
    for (let i = 0; i < 46; i++) { const x = r() * s, y = r() * s, a = (r() - 0.5) * 1.5, l = 10 + r() * 45, b = (r() - 0.5) * 8; g.strokeStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`; wrap(x, y, 60, (x, y) => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l / 2, y + Math.sin(a) * l / 2 + b, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }); }
  });
  const dull = stain.map((v) => step(0.5, 0.72, v)), dent = mixed(S, (i) => (hit.id[i] > 0.8 ? 1 - step(0, 0.36, hit.near[i]) : 0));
  const height = mixed(S, (i) => 0.8 - 0.4 * dent[i] - 0.13 * cut[i] + 0.02 * brush[i]);
  return make('metal', { height, depth: 0.0012, metal: 0.8, color: mixed(S, (i) => 0.985 - 0.07 * dull[i] - 0.05 * cut[i] + 0.015 * (brush[i] - 0.5)), rough: mixed(S, (i) => 0.32 + 0.06 * brush[i] + 0.15 * dull[i] + 0.12 * cut[i]), shadow: 0.3, spread: 0.008 });
}
function mail() { // rings leaning left and right by row, so each one passes over two neighbors and under two
  const q = S / 6, wire = 0.105, R = 0.45;
  const height = mixed(S, (i, x, y) => {
    let top = 0;
    const row = Math.round((y / q) * 2);
    for (let j = row - 1; j <= row + 1; j++) {
      const odd = j & 1, off = odd ? 0.5 : 0, k = Math.round(x / q - off);
      for (let n = k - 1; n <= k + 1; n++) {
        const dx = x / q - off - n, dy = y / q - j / 2, d = (Math.hypot(dx, dy) - R) / wire;
        if (d > -1 && d < 1) top = Math.max(top, 0.55 + 0.3 * Math.sqrt(1 - d * d) + (odd ? 0.3 : -0.3) * dx);
      }
    }
    return top;
  });
  const grime = noise(S, 5, 5, 3, 31);
  return make('mail', { height, depth: 0.0034, metal: height.map((v) => (v ? 0.75 : 0.2)), color: mixed(S, (i) => (height[i] ? 0.5 + 0.55 * height[i] : 0.2)), rough: mixed(S, (i) => (height[i] ? 0.36 + 0.2 * grime[i] : 0.95)), shadow: 0.8, spread: 0.004 });
}
function hair() { // strands along v, gathered in locks
  const fine = noise(S, 85, 2, 1, 41), mid = noise(S, 32, 1, 2, 42), lock = noise(S, 9, 1, 2, 43);
  const height = mixed(S, (i) => 0.35 * fine[i] + 0.35 * mid[i] + 0.3 * step(0.2, 0.7, lock[i]));
  return make('hair', { height, depth: 0.0022, color: tone(height, 0.78, 0.62), rough: mixed(S, (i) => 0.74 - 0.3 * height[i]), shadow: 0.7, spread: 0.004 });
}
function fur() { // overlapping tufts, each a few hairs that meet in one tip
  const height = drawn(S, 51, (g, s, r) => {
    g.lineCap = 'round';
    for (let i = 0; i < 620; i++) {
      const x = r() * s, y = r() * s, l = 24 + r() * 20, bend = (r() - 0.5) * 16, w = 5 + r() * 5, v = 95 + r() * 90, hairs = Array.from({ length: 6 }, () => [(r() - 0.5) * 2 * w, v + (r() - 0.4) * 90, r() * 5]);
      wrap(x, y, 50, (x, y) => {
        g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.moveTo(x - w - 1, y); g.quadraticCurveTo(x - w, y + l * 0.6, x + bend, y + l + 3); g.quadraticCurveTo(x + w, y + l * 0.6, x + w + 1, y); g.fill();
        for (const [h, c, e] of hairs) { g.strokeStyle = `rgb(${c | 0},${c | 0},${c | 0})`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + h, y); g.quadraticCurveTo(x + h, y + l * 0.55, x + bend + h * 0.15, y + l - e); g.stroke(); }
      });
    }
  }, '#444');
  return make('fur', { height, depth: 0.004, color: tone(height, 0.68, 0.6), rough: mixed(S, (i) => 1 - 0.22 * height[i]), shadow: 0.5, spread: 0.005 });
}
function skin() { // hardly there: pores and a little change in shine
  const c = cells(S, 60, 60, 61, 1), soft = noise(S, 4, 4, 3, 62);
  const height = mixed(S, (i) => 0.7 * step(0, 0.45, c.near[i]) + 0.3 * soft[i]);
  return make('skin', { height, depth: 0.00022, color: mixed(S, (i) => 0.975 + 0.02 * height[i]), rough: mixed(S, (i) => 0.64 - 0.05 * height[i] + 0.12 * (soft[i] - 0.5)), shadow: 0.3, spread: 0.002 });
}
function plain() {
  const a = noise(S, 40, 10, 3, 71), b = noise(S, 5, 5, 3, 72), height = mixed(S, (i) => 0.7 * a[i] + 0.3 * b[i]);
  return make('plain', { height, depth: 0.0008, color: tone(height, 0.97, 0.14), rough: mixed(S, (i) => 0.85 + 0.16 * (a[i] - 0.5)), shadow: 0.4, spread: 0.004 });
}
/** All sets, by material key. Called once, by materials() in rig.js. */
export const fabrics = () => ({ cloth: cloth(), leather: leather(), metal: metal(), mail: mail(), hair: hair(), fur: fur(), skin: skin(), plain: plain() });
