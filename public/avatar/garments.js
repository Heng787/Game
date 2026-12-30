// Cloth-building helpers and the ten tops.
import * as THREE from '/vendor/three/three.module.js';
import { tube, skin, weights, grow, lerp, smooth } from './rig.js';
import { RICH } from '../world/pbr.js';
import { plate } from '../world/hard.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const PI = Math.PI, FRONT = PI / 2, BACK = PI * 1.5, TAU = PI * 2;
export const LINEN = '#cfc3a6', STEEL = '#9aa1a8', IRON = '#70757b', GOLD = '#c9a34e', LEATHER = '#5a3a24', DARK = '#2a1c12';
export const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

// ---------------------------------------------------------------- geometry
/**
 * A grid surface. fn(v, u) -> Vector3 with v running upward and u running like tube's angle, so faces point outward.
 * opts: closed (u wraps), col(v,u) -> brightness, inner (flip the faces).
 */
export function sheet(nv, nu, fn, weight, { closed, col, inner } = {}) {
  const pos = [], uv = [], idx = [], c = [], row = nu + 1;
  let along = 0, prev = null;
  for (let i = 0; i <= nv; i++) {
    const mid = fn(i / nv, 0.5);
    if (prev) along += mid.distanceTo(prev);
    prev = mid;
    let across = 0, last = null;
    for (let j = 0; j <= nu; j++) {
      const p = fn(i / nv, j / nu);
      if (last) across += p.distanceTo(last);
      last = p;
      pos.push(p.x, p.y, p.z); uv.push(across, along);
      if (col) { const k = col(i / nv, j / nu); c.push(k, k, k); }
    }
  }
  for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) {
    const a = i * row + j, b = a + row;
    if (inner) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.attributes.normal, n = V(0, 0, 0);
  if (closed) for (let i = 0; i <= nv; i++) {
    const a = i * row, b = a + nu;
    n.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z);
  }
  for (let i = 0; i < N.count; i++) if (Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) < 0.5) N.setXYZ(i, 0, 1, 0);
  return skin(g, weight);
}

/** A sheet with thickness: outer face, lining and the rim around the open edges. */
export function slab(suit, mat, color, nv, nu, out, inn, weight, { closed, col, shade = 1 } = {}) {
  suit.add(mat, sheet(nv, nu, out, weight, { closed, col }), color, shade);
  suit.add(mat, sheet(nv, nu, inn, weight, { closed, inner: true }), color, shade * 0.6);
  const rim = (n, f, g) => suit.add(mat, sheet(1, n, (v, u) => (v ? g(u) : f(u)), weight), color, shade * 0.8);
  rim(nu, (u) => inn(0, u), (u) => out(0, u));
  rim(nu, (u) => out(1, u), (u) => inn(1, u));
  if (!closed) {
    rim(nv, (u) => out(u, 0), (u) => inn(u, 0));
    rim(nv, (u) => inn(u, 1), (u) => out(u, 1));
  }
}

/** A point on a ring at tube's angle a, pushed out by d. */
export function ringPoint(r, a, d = 0, y = r.c.y) {
  const co = Math.cos(a), si = Math.sin(a), e = 2 / (r.shape || 2.15);
  const cx = Math.sign(co) * Math.abs(co) ** e, sz = Math.sign(si) * Math.abs(si) ** e;
  const p = r.c.clone().addScaledVector(r.x, cx * r.w + co * d).addScaledVector(r.z, sz * (si >= 0 ? r.f : r.b) + si * d);
  p.y += y - r.c.y;
  return p;
}

/** Ring around hips and both legs at height y: what hanging cloth has to clear. */
export function around(M, y, d = 0) {
  const t = y >= 0.49 ? (0.905 - y) / 0.415 * 0.5 : 0.5 + (0.49 - y) / 0.405 * 0.5;
  const leg = M.leg(1, Math.min(1, Math.max(0, t))), body = M.torso(Math.max(0.83, y));
  let { w, f, b } = body;
  if (y < 0.83) { w = 0; f = 0; b = 0; }
  if (y < 1.0) { w = Math.max(w, Math.abs(leg.c.x) + leg.w); f = Math.max(f, leg.f * 1.16); b = Math.max(b, leg.b * 1.16); }
  return { c: V(0, y, y < 0.83 ? 0 : body.c.z), x: body.x, z: body.z, w: w + d, f: f + d, b: b + d };
}

/** The outer surface of a garment from its hem to the neck: ring(y), bump(a,y) and point(a,y,extra). */
export function surface(M, { d, hem = 0.9, hemW = 0, hemF = 0, hemB = 0, folds = 0, nf = 14, bump, curve = 0.85 }) {
  const WAIST = 1.06;
  const ring = (y) => {
    if (y >= WAIST) return grow(M.torso(y), d);
    const yy = Math.max(y, hem), r = around(M, yy, d), top = grow(M.torso(WAIST), d);
    const t = Math.min(1, (WAIST - yy) / (WAIST - hem)) ** curve;
    r.w = Math.max(r.w, lerp(top.w, hemW, t)); r.f = Math.max(r.f, lerp(top.f, hemF, t)); r.b = Math.max(r.b, lerp(top.b, hemB, t));
    r.c.y = y;
    return r;
  };
  const b = (a, y) => (folds ? folds * (0.5 + 0.5 * Math.sin(a * nf + Math.sin(a * 3) * 1.5)) * smooth(1.0, Math.max(hem, 0.55), y) : 0)
    + (bump ? bump(a, y) : 0);
  return { hem, ring, bump: b, point: (a, y, e = 0) => ringPoint(ring(y), a, b(a, y) + e, y) };
}

const level = (v) => (typeof v === 'function' ? v : () => v);
/** A strip of a surface between heights lo and hi (numbers or functions of the angle). */
export function band(suit, mat, color, S, lo, hi, e, weight, { seg = 28, rows = 1, from = 0, to = TAU, shade = 1, col } = {}) {
  const L = level(lo), H = level(hi);
  suit.add(mat, sheet(rows, seg, (v, u) => { const a = lerp(from, to, u); return S.point(a, lerp(L(a), H(a), v), e); },
    weight, { closed: to - from > 6.28, col }), color, shade);
}
/** A rolled edge along the bottom (dir 1) or top (dir -1) of a garment, so cloth has thickness. */
export function roll(suit, mat, color, S, edge, weight, { h = 0.022, e = 0.004, seg = 28, from = 0, to = TAU, dir = 1, shade = 1 } = {}) {
  const E = level(edge), steps = [[h, e], [0.004, e + 0.003], [-0.004, e], [0.002, -0.008]];
  const pts = dir > 0 ? steps.reverse() : steps.map(([y, o]) => [-y, o]);
  suit.add(mat, sheet(3, seg, (v, u) => {
    const a = lerp(from, to, u), [dy, o] = pts[Math.round(v * 3)];
    return S.point(a, E(a) + dy, o);
  }, weight, { closed: to - from > 6.28 }), color, shade);
}

/** A round cord through the given points. */
export function cord(suit, mat, color, pts, r, weight, { n = 12, sides = 5, shade = 1 } = {}) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, sides, false);
  suit.add(mat, skin(g, weight), color, shade);
}
/** Any three.js geometry placed by a matrix and skinned by a weight function. */
export function piece(suit, mat, color, geo, matrix, weight, shade) {
  geo.applyMatrix4(matrix);
  suit.add(mat, skin(geo, weight), color, shade);
}
/** A small sphere-like stud, button or gem. */
export const stud = (suit, mat, color, p, r, weight, sz = 0.6, shade) =>
  piece(suit, mat, color, new THREE.SphereGeometry(r, 6, 4), new THREE.Matrix4().makeScale(1, 1, sz).setPosition(p), weight, shade);

// ---------------------------------------------------------------- arms and legs
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
/** A sleeve from the shoulder (rounded over the joint) to t1. d and shape are numbers or functions of t. */
export function sleeve(suit, M, s, mat, color, { t0 = 0, t1 = 0.93, d = 0.012, n = 14, seg = 16, bump, mod, shade } = {}) {
  const D = level(d), rings = [];
  if (t0 === 0) {
    const n0 = s > 0 ? 'L' : 'R', dir = M.joint[`fore${n0}`].clone().sub(M.joint[`arm${n0}`]).normalize();
    const top = grow(M.arm(s, 0), D(0));
    for (const [k, q] of [[0.05, 0.35], [0.035, 0.72], [0.018, 0.93]]) {
      rings.push({ ...top, c: top.c.clone().addScaledVector(dir, -k), w: top.w * q, f: top.f * q, b: top.b * q });
    }
  }
  for (const t of span(t0, t1, n)) {
    const r = grow(M.arm(s, t), D(t));
    if (mod) mod(r, t);
    rings.push(r);
  }
  suit.add(mat, tube(rings, { seg, weight: weights.arm(M, s), capStart: t0 === 0, bump }), color, shade);
}
/** A short open tube on an arm or leg between two t values: cuffs, straps, bands, plates. */
export function hoop(suit, M, kind, s, mat, color, ta, tb, d, { seg = 14, from, to, bulge = 0, shade, rows = 2 } = {}) {
  const rings = span(ta, tb, rows).map((t, i) => grow(M[kind](s, t), d + bulge * Math.sin(PI * i / rows)));
  suit.add(mat, tube(rings, { seg, from, to, weight: weights[kind](M, s) }), color, shade);
}

// ---------------------------------------------------------------- hard surface (only used up close, not in low)
/** 1 at the angle c, falling in a straight line to 0 at w away: gives a crisp ridge. */
export const tent = (a, c, w) => Math.max(0, 1 - Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) / w);
const bell = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));

/** The strips of a lame along one direction of length L: folded lip, bevel, raised border, body, and back again. */
function strips(n, L, { lo, hi, wLo, wHi, cuts, t, bev, gap, raise }) {
  const B = Math.min(bev / L, 0.2), first = [], last = [];
  let a = 0, z = 1;
  const add = (list, p, q, base, up, wear, dark) => list.push({ at: [p, q], base, up, wear, dark });
  if (lo) {
    add(first, 0, 0, [-gap, t * 0.3], [0, 0], 0, 1); add(first, 0, B, [t * 0.3, t], [0, wLo ? raise : 0], 1); a = B;
    if (wLo) { add(first, B, wLo / L, [t, t], [raise, raise], 0); a = wLo / L + B; add(first, wLo / L, a, [t, t], [raise, 0], 1); }
  }
  if (hi) {
    add(last, 1, 1, [t * 0.3, -gap], [0, 0], 0, 1); add(last, 1 - B, 1, [t, t * 0.3], [wHi ? raise : 0, 0], 1); z = 1 - B;
    if (wHi) { add(last, 1 - wHi / L, 1 - B, [t, t], [raise, raise], 0); z = 1 - wHi / L - B; add(last, z, 1 - wHi / L, [t, t], [0, raise], 1); }
  }
  const stops = [a, ...cuts, z];
  for (let i = 0; i + 1 < stops.length; i++) {
    const k = Math.max(1, Math.round(n * (stops[i + 1] - stops[i])));
    first.push({ at: Array.from({ length: k + 1 }, (_, j) => lerp(stops[i], stops[i + 1], j / k)), base: Array(k + 1).fill(t), up: Array(k + 1).fill(0), wear: 0 });
  }
  return [...first, ...last.reverse()];
}
/**
 * A bent steel plate: real thickness, beveled edges, and an edge that folds back so it throws a small shadow on the next.
 * fn(v, u, out) -> Vector3, directions as in sheet(). opts: closed (u wraps), bottom/top/sides (which edges show),
 * hem/brow (width of a raised border below/above), cu/cv (crisp creases at these u/v), t (thickness), gap (depth of the fold).
 */
export function lame(suit, mat, color, nv, nu, fn, weight, { closed, bottom = true, top = true, sides = !closed, hem = 0, brow = 0, cu = [], cv = [], t = 0.003, bev = 0.0025, gap = 0.006, raise = 0.0025, shade } = {}) {
  const size = (f) => { let l = 0, p = f(0); for (let i = 1; i <= 6; i++) { const q = f(i / 6); l += p.distanceTo(q); p = q; } return l; };
  const o = { t, bev, gap, raise };
  const long = size((k) => fn(k, 0.4, 0)), wide = size((k) => fn(0.5, k, 0)), [su, sv] = RICH ? [wide, long] : [0.2, 0.2]; // UVs in meters on High
  const A = strips(nv, long, { ...o, lo: bottom, hi: top, wLo: hem, wHi: brow, cuts: cv });
  const B = strips(nu, wide, { ...o, lo: sides, hi: sides, cuts: cu });
  const pos = [], nor = [], uv = [], col = [], wear = [], idx = [], e1 = V(0, 0, 0), e2 = V(0, 0, 0), n = V(0, 0, 0);
  let first = null;
  for (const p of A) for (const q of B) { // each patch has its own normals, so every edge between two stays crisp
    if (p.dark && q.dark) continue;
    const base = pos.length / 3, row = q.at.length, P = [], N = [];
    p.at.forEach((v, i) => q.at.forEach((u, j) => {
      const b = Math.min(p.base[i], q.base[j]), at = fn(v, u, b + (b === t ? Math.max(p.up[i], q.up[j]) : 0));
      P.push(at); N.push(V(0, 0, 0)); pos.push(at.x, at.y, at.z); uv.push(u * su, v * sv);
      const k = (p.dark && p.base[i] < 0) || (q.dark && q.base[j] < 0) ? 0.3 : p.dark || q.dark ? 0.6 : 1;
      col.push(k, k, k); wear.push(p.wear || q.wear ? 1 : 0);
    }));
    for (let i = 0; i + 1 < p.at.length; i++) for (let j = 0; j + 1 < row; j++) {
      const a = i * row + j, b = a + row;
      for (const f of [[a, b, a + 1], [a + 1, b, b + 1]]) {
        n.crossVectors(e1.subVectors(P[f[1]], P[f[0]]), e2.subVectors(P[f[2]], P[f[0]]));
        if (n.lengthSq() < 1e-18) continue;
        f.forEach((k) => { N[k].add(n); idx.push(base + k); });
      }
    }
    for (const m of N) { if (m.lengthSq() < 1e-20) m.set(0, 1, 0); m.normalize(); }
    if (closed && q.at[0] === 0) first = { base, row, N };
    if (closed && q.at[row - 1] === 1) p.at.forEach((_, i) => { // hide the seam
      const k = i * first.row, m = first.N[k].add(N[i * row + row - 1]).normalize();
      N[i * row + row - 1].copy(m);
      if (first.N !== N) m.toArray(nor, (first.base + k) * 3);
    });
    for (const m of N) nor.push(m.x, m.y, m.z);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['wear', wear, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, k));
  g.setIndex(idx);
  suit.add(mat, skin(g, weight), color, shade);
}
/** Placement on a surface: local z looks along n, local y is as near to `up` as it can be. */
export function facing(p, n, up = V(0, 1, 0)) {
  const z = n.clone().normalize(), x = up.clone().cross(z).normalize();
  return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(p);
}
/** A small cut shape: a cone with a flat top and flat sides, standing on z = 0. Rivets, gems, button rims. */
const cut = (r0, r1, h, sides = 6) => {
  const all = new THREE.CylinderGeometry(r1, r0, h, sides).rotateX(PI / 2).translate(0, 0, h / 2).toNonIndexed(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(all.attributes.position.array.slice(0, sides * 27), 3)); // the last faces are the hidden bottom
  g.computeVertexNormals();
  return g;
};
export const pin = (suit, p, n, weight, r = 0.0045, color = STEEL, shade = 1.25) => piece(suit, 'metal', color, cut(r, r * 0.55, r * 0.6, 5), facing(p, n), weight, shade);
/** A round button or brooch with a beveled rim. */
export function button(suit, p, n, weight, r, color = GOLD) {
  piece(suit, 'metal', color, cut(r, r * 0.86, r * 0.35, 8), facing(p, n), weight, 0.85);
  piece(suit, 'metal', color, cut(r * 0.62, r * 0.3, r * 0.75, 6), facing(p, n), weight, 1.2);
}
/** A cut stone in a metal setting. */
export function gem(suit, p, n, weight, r, color, setting = GOLD) {
  piece(suit, 'metal', setting, cut(r * 1.45, r * 1.15, r * 0.6, 8), facing(p, n), weight);
  piece(suit, 'metal', color, cut(r, r * 0.5, r * 1.15, 6), facing(p, n), weight, 1.3);
}
/** A beveled buckle frame with its prong, w by h metres. */
export function buckle(suit, m, w, h, weight, color = STEEL) {
  const box = (x, y, c) => (w < 0.05 ? [[-x, -y], [x, -y], [x, y], [-x, y]] : [[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]]), b = Math.min(w, h) * 0.17;
  const hole = [[-w / 2 + b, -h / 2 + b], [w / 2 - b, -h / 2 + b], [w / 2 - b, h / 2 - b], [-w / 2 + b, h / 2 - b]];
  piece(suit, 'metal', color, plate(box(w / 2, h / 2, b), b * 0.9, b * 0.28, [hole]), m, weight);
  piece(suit, 'metal', color, new THREE.BoxGeometry(w * 0.86, b * 0.55, b * 0.6).translate(w * 0.05, 0, b * 0.45), m, weight, 1.2);
}
/**
 * Points on an arm or leg. Angles are given for the left side and mirrored for the right:
 * 0 is outward, PI/2 the front, PI toward the body, -PI/2 the back.
 */
export function limb(M, kind, s) {
  let t0 = -1, r = null;
  const ring = (t) => { if (t !== t0) { r = M[kind](s, t); t0 = t; } return r; }, turn = (a) => (s > 0 ? a : PI - a);
  const point = (t, a, out = 0) => ringPoint(ring(t), turn(a), out);
  const normal = (t, a) => { const q = ring(t), b = turn(a); return V(0, 0, 0).addScaledVector(q.x, Math.cos(b)).addScaledVector(q.z, Math.sin(b)); };
  return {
    point, normal, weight: weights[kind](M, s),
    /** A lame between two t values and two angles, off(v, a) metres outside the skin. */
    fn: (ta, tb, from, to, off) => (v, u, out) => { const a = lerp(from, to, s > 0 ? u : 1 - u); return point(lerp(tb, ta, v), a, out + off(v, a)); },
  };
}

/** Breast and back plate, gorget and fauld. S is the surface of the fauld. */
function cuirass(suit, M, S, W, waist) {
  const chest = surface(M, { d: 0.025, hem: 0.9, bump: (a, y) => (0.022 * tent(a, FRONT, 1.05) + 0.009 * tent(a, BACK, 0.8)) * smooth(waist, waist + 0.12, y) * bell(y, 1.24, 0.15) + 0.008 * bell(y, 1.3, 0.1) });
  const flat = (a) => V(Math.cos(a), 0, Math.sin(a)), rivet = (a, y, e, r) => pin(suit, chest.point(a, y, e), flat(a), W, r);
  for (const mid of [FRONT, BACK]) {
    const f = mid === FRONT, from = mid - PI / 2 + 0.03, to = mid + PI / 2 - 0.03, fn = (lo, hi, e) => (v, u, out) => { const a = lerp(from, to, u); return chest.point(a, lerp(lo(a), hi(a), v), out + e); };
    const edge = (a) => { const x = Math.abs(Math.cos(a)); return lerp(1.455 - (f ? 0.034 : 0.006) * (1 - smooth(0, 0.5, x)), 1.33, smooth(0.8, 1, x)); };
    lame(suit, 'metal', STEEL, 7, 12, fn(() => waist + 0.02, edge, 0), W, { bottom: false, brow: 0.011, raise: 0.004, cu: [0.5], gap: 0.004 });
    // the plackart: a second plate over the belly, rising to a point
    const peak = (a) => waist + 0.075 + (f ? 0.085 : 0.05) * tent(a, mid, 1.1) ** 1.6;
    lame(suit, 'metal', STEEL, 2, 12, fn(() => waist - 0.026, peak, 0.0045), W, { brow: 0.007, cu: [0.5], raise: 0.002, shade: 0.9 });
    for (const k of [-1.05, -0.55, 0, 0.55, 1.05]) rivet(mid + k, peak(mid + k) - 0.014, 0.0075);
    for (const s of [1, -1]) rivet(mid + s * 1.2, 1.3, 0.003);
  }
  for (const side of [0, PI]) for (const y of [waist + 0.05, waist + 0.13]) { // straps that close the sides
    band(suit, 'leather', DARK, chest, y - 0.011, y + 0.011, 0.0095, W, { from: side - 0.42, to: side + 0.42, seg: 4, shade: 1.5 });
    const a = side + (side ? -0.2 : 0.2);
    buckle(suit, facing(chest.point(a, y, 0.012), flat(a)), 0.026, 0.03, W);
  }
  // gorget: two collars, the upper one with a turned edge
  const g = surface(M, { d: 0.022 }), ring = (lo, hi, e) => (v, u, out) => { const a = u * TAU, p = g.point(a, lerp(lo, hi, v) - 0.012 * tent(a, FRONT, 0.7) * (1 - v), out + e); p.y += out * 0.6; return p; };
  lame(suit, 'metal', STEEL, 2, 18, ring(1.436, 1.478, 0.006), W, { closed: true, top: false, cu: [0.25], shade: 0.95 });
  lame(suit, 'metal', STEEL, 2, 18, ring(1.47, 1.507, 0.004), W, { closed: true, brow: 0.008, raise: 0.003, cu: [0.25] });
  // fauld: hoops over the hips, each one's lower edge standing off the next
  for (let i = 0; i < 4; i++) {
    const hi = waist - 0.013 - i * 0.05, lo = (a) => hi - 0.062 - 0.012 * tent(a, FRONT, 0.5);
    lame(suit, 'metal', STEEL, 1, 20, (v, u, out) => { const a = u * TAU; return S.point(a, lerp(lo(a), hi, v), out + lerp(0.015, 0.001, v) + 0.006 * tent(a, FRONT, 0.6)); }, W, { closed: true, top: false, cu: [0.25], hem: i === 3 ? 0.008 : 0, shade: i % 2 ? 0.88 : 1 });
    for (const a of [FRONT - 0.95, FRONT + 0.95, BACK - 0.9, BACK + 0.9]) pin(suit, S.point(a, hi - 0.047, 0.015), flat(a), W);
  }
}
/** Shoulder, arm and elbow plates. */
function armPlates(suit, M, s) {
  const L = limb(M, 'arm', s), w = L.weight, n = s > 0 ? 'L' : 'R', T = 0.5 / M.joint[`fore${n}`].distanceTo(M.joint[`arm${n}`]);
  const dir = M.joint[`fore${n}`].clone().sub(M.joint[`arm${n}`]).normalize(), put = (ta, tb, from, to, off, nv, nu, o) => lame(suit, 'metal', STEEL, nv, nu, L.fn(ta, tb, from, to, off), w, o);
  // pauldron: a cap with a ridge, then two lames that slide under it
  const cap = (v, a, out) => { // v = 1 is the top of the shoulder
    const q = Math.cos(v * PI / 2) ** 0.8, k = lerp(0.044, -0.066, Math.sin(v * PI / 2) ** 1.1), r = M.arm(s, 0.04), wide = 0.042 + 0.007 * tent(a, 0, 0.9) + out, b = s > 0 ? a : PI - a;
    return ringPoint({ ...r, w: (r.w + wide) * q, f: (r.f + wide) * q, b: (r.b + wide) * q, c: r.c.clone().addScaledVector(dir, k - out * v).add(V(s * 0.008, 0, 0)) }, b);
  };
  const turn = (u) => lerp(-PI, PI, s > 0 ? u : 1 - u);
  lame(suit, 'metal', STEEL, 4, 14, (v, u, out) => cap(v * 0.97, turn(u), out), w, { closed: true, top: false, hem: 0.009, raise: 0.003, cu: [0.5] });
  put(0.036 * T, 0.036 * T + 0.09, -2, 2, (v, a) => 0.037 + 0.005 * tent(a, 0, 0.9) - 0.004 * v, 1, 8, { top: false, cu: [0.5], shade: 0.9 });
  put(0.036 * T + 0.075, 0.036 * T + 0.16, -2, 2, (v, a) => 0.030 + 0.005 * tent(a, 0, 0.9) - 0.003 * v, 1, 8, { top: false, cu: [0.5] });
  // haute edge: a low wall that guards the neck
  lame(suit, 'metal', STEEL, 1, 6, (v, u, out) => { const a = lerp(PI - 1.15, PI + 1.15, s > 0 ? u : 1 - u), p = cap(0.7, a, 0.002 + 0.008 * v), k = Math.sin(PI * lerp(0.06, 0.94, u)); p.y += v * 0.055 * k - 0.004; p.x += s * 0.022; return p.add(V(Math.cos(s > 0 ? a : PI - a) * out, 0, Math.sin(a) * out)); }, w, { bottom: false, brow: 0.006, gap: 0.001, raise: 0.002 });
  for (const a of [-1.25, 1.25]) for (const t of [0.036 * T + 0.075, 0.036 * T + 0.145]) pin(suit, L.point(t, a, t > 0.036 * T + 0.1 ? 0.034 : 0.041), L.normal(t, a), w);
  // rerebrace, elbow and vambrace
  put(0.2, 0.425, -PI, PI, (v, a) => 0.018 + 0.004 * tent(a, 0, 0.8), 1, 12, { closed: true, top: false, hem: 0.007, cu: [0.5] });
  const C = -0.55, open = 1.95;
  put(0.425, 0.475, C - open, C + open, () => 0.024, 1, 6, { bottom: false, shade: 0.88 });
  put(0.535, 0.59, C - open, C + open, () => 0.024, 1, 6, { top: false, shade: 0.88 });
  put(0.455, 0.56, C - open, C + open, (v, a) => 0.028 + (0.008 + 0.017 * tent(a, C, 1.3)) * (1 - Math.abs(v - 0.5) * 2) ** 0.8, 4, 8, { cu: [0.5], cv: [0.5] });
  wing(suit, L, 0.507, 0.75, 0.034, 0.033, weights.bone(`fore${n}`), dir);
  put(0.6, 0.93, -PI, PI, (v, a) => 0.017 + 0.005 * tent(a, 0, 0.8) + 0.004 * v * v, 2, 12, { closed: true, brow: 0.007, hem: 0.006, raise: 0.002, cu: [0.5] });
  strapOn(suit, L, 'arm', M, s, 0.675, 0.0255, 1.0, dir);
}
/** The fan-shaped plate at the side of an elbow or knee. */
function wing(suit, L, t, a, e, r, w, dir) {
  const fan = [[-0.55, -0.35], [0, -0.95], [0.75, -0.8], [1.1, 0], [0.75, 0.8], [0, 0.95], [-0.55, 0.35]].map(([y, x]) => [x * r, y * r]);
  const m = facing(L.point(t, a, e), L.normal(t, a), dir.clone().negate());
  piece(suit, 'metal', STEEL, plate(fan, 0.005, 0.0016), m, w, 0.95);
  pin(suit, L.point(t, a, e + 0.0025), L.normal(t, a), w, 0.008);
}
/** A leather strap round a limb with a buckle on it. */
function strapOn(suit, L, kind, M, s, t, d, a, dir) {
  hoop(suit, M, kind, s, 'leather', DARK, t, t + 0.026, d, { seg: 14, rows: 1, shade: 1.5 });
  buckle(suit, facing(L.point(t + 0.013, a, d + 0.002), L.normal(t, a), dir), 0.024, 0.027, L.weight);
}
/** Thigh, knee and shin plates. */
function legPlates(suit, M, s, tall) {
  const L = limb(M, 'leg', s), down = V(0, -1, 0), put = (ta, tb, off, nv, nu, o, from = -0.6, to = 2.7) => lame(suit, 'metal', STEEL, nv, nu, L.fn(ta, tb, from, to, off), L.weight, { cu: [(FRONT - from) / (to - from)].map((k) => (s > 0 ? k : 1 - k)), ...o });
  put(0.25, 0.435, (v, a) => 0.024 + 0.008 * tent(a, FRONT, 1), 1, 9, { bottom: false }); // starts just under the mail hem
  put(0.415, 0.47, (v, a) => 0.029 + 0.006 * tent(a, FRONT, 1), 1, 6, { bottom: false, shade: 0.88 });
  if (!tall) put(0.55, 0.605, (v, a) => 0.029 + 0.006 * tent(a, FRONT, 1), 1, 6, { top: false, shade: 0.88 });
  put(0.45, 0.57, (v, a) => (tall ? 0.043 : 0.033) + (0.008 + 0.018 * tent(a, FRONT, 1.2)) * (1 - Math.abs(v - 0.5) * 2) ** 0.8, 4, 8, { cv: [0.5] });
  wing(suit, L, 0.51, 0.05, tall ? 0.056 : 0.046, 0.04, weights.bone(s > 0 ? 'shinL' : 'shinR'), down);
  put(tall ? 0.665 : 0.59, 0.925, (v, a) => 0.024 + 0.008 * tent(a, FRONT, 1) + 0.004 * (1 - v) ** 3, 3, 9, { top: tall, hem: 0.007, brow: tall ? 0.006 : 0 });
  for (const t of [0.27, 0.37, ...(tall ? [] : [0.68])]) hoop(suit, M, 'leg', s, 'leather', DARK, t, t + 0.025, 0.017, { seg: 12, rows: 1, shade: 1.5 });
  for (const [t, a] of [[0.27, -0.35], [0.39, -0.35], [0.27, 2.4], [0.39, 2.4]]) pin(suit, L.point(t, a, 0.0275), L.normal(t, a), L.weight);
}

// ---------------------------------------------------------------- tops
/** Covered fraction of the arm for each top. */
export const ARMS = { tunic: 0.93, peasant: 0.52, jerkin: 0.92, gambeson: 0.93, noble: 0.94, dress: 0.93, gown: 0.92, robe: 0.92, chainmail: 0.92, plate: 0.95 };
export const FULL = { dress: true, gown: true, robe: true };

/**
 * Builds the top and returns what other layers need:
 * { S (outer surface), arm(t) (sleeve thickness), pad (extra shoulder width), waist (belt height) }.
 */
export function buildTop(suit, M, look, low) {
  const c = look.topColor, tr = look.trimColor, female = M.female;
  const W = weights.skirt(), seg = low ? 18 : 30, aseg = low ? 8 : 10, an = low ? 6 : 9;
  const waist = female ? 1.115 : 1.07;
  const round = (base, front, back = 0) => (a) => base - front * Math.max(0, Math.sin(a)) ** 6 - back * Math.max(0, -Math.sin(a)) ** 6;

  /** The torso and skirt of a garment. */
  const body = (mat, color, S, neck, { col, sg = seg, rows = low ? 10 : 15, shade, bottom } = {}) => {
    const lo = level(bottom ?? S.hem), top = level(neck);
    suit.add(mat, sheet(rows, sg, (v, u) => {
      const a = u * TAU, h = lo(a), mid = 1.3, k = 0.68;
      const y = v < k ? lerp(h, mid, v / k) : lerp(mid, top(a), (v - k) / (1 - k));
      return S.point(a, y);
    }, W, { closed: true, col: col && ((v, u) => col(u * TAU, v)) }), color, shade);
  };
  const sleeves = (mat, color, opts) => { for (const s of [1, -1]) sleeve(suit, M, s, mat, color, { seg: aseg, n: an, ...opts }); };
  const cuffs = (mat, color, t, d, wide = 0.05) => { for (const s of [1, -1]) hoop(suit, M, 'arm', s, mat, color, t - wide, t + 0.008, d, { seg: aseg, bulge: 0.002 }); };
  const trim = (S, color, y, h = 0.03, mat = 'cloth') => { band(suit, mat, color, S, y + 0.01, y + 0.01 + h, 0.003, W, { seg }); roll(suit, mat, color, S, y, W, { seg }); };
  const collar = (S, color, neck, h = 0.018) => {
    band(suit, 'cloth', color, S, (a) => neck(a) - h, neck, 0.004, W, { seg });
    roll(suit, 'cloth', color, S, neck, W, { dir: -1, seg, h: 0.006 });
  };
  /** Criss-cross lacing up the front. */
  const lacing = (S, color, y0, y1, half, n) => {
    if (low) return;
    for (let i = 0; i < n; i++) {
      const a = lerp(y0, y1, i / n), b = lerp(y0, y1, (i + 1) / n);
      for (const s of [1, -1]) cord(suit, 'leather', color, [S.point(FRONT + s * half, a, 0.004), S.point(FRONT, (a + b) / 2, 0.007), S.point(FRONT - s * half, b, 0.004)], 0.0028, W, { n: 4, sides: 3 });
    }
  };

  let S, arm, pad = 0;
  switch (look.top) {
    case 'tunic': {
      S = surface(M, { d: 0.013, hem: 0.54, hemW: 0.235, hemF: 0.16, hemB: 0.17, folds: 0.014 });
      const neck = round(1.48, 0.045);
      body('cloth', c, S, neck);
      trim(S, tr, S.hem, 0.035);
      collar(S, tr, neck);
      arm = () => 0.012;
      sleeves('cloth', c, { t1: 0.93, d: arm });
      cuffs('cloth', tr, 0.93, 0.015);
      break;
    }
    case 'peasant': {
      S = surface(M, { d: 0.018, hem: 0.76, hemW: 0.2, hemF: 0.135, hemB: 0.145, folds: 0.012, nf: 11,
        bump: (a, y) => 0.006 * Math.exp(-(((y - 1.13) / 0.05) ** 2)) * (1 + Math.sin(a * 17)) / 2 });
      const neck = (a) => 1.482 - 0.118 * Math.max(0, 1 - Math.abs(Math.atan2(Math.cos(a), Math.sin(a))) / 0.55);
      body('cloth', c, S, neck);
      roll(suit, 'cloth', c, S, S.hem, W, { seg, shade: 0.85 });
      collar(S, tr, neck, 0.012);
      lacing(S, DARK, 1.36, 1.45, 0.2, 4);
      arm = (t) => 0.014 + 0.014 * Math.sin(PI * Math.min(1, t / 0.55));
      sleeves('cloth', c, { t1: 0.5, d: arm, bump: low ? undefined : (a, i) => (i > 8 ? 0.004 * Math.sin(a * 6 + i) : 0) });
      for (const s of [1, -1]) { // rolled up to the elbow
        hoop(suit, M, 'arm', s, 'cloth', c, 0.465, 0.53, 0.016, { bulge: 0.012, seg: aseg, rows: 4, shade: 0.85 });
        hoop(suit, M, 'arm', s, 'cloth', c, 0.43, 0.475, 0.016, { bulge: 0.008, seg: aseg, rows: 3 });
      }
      break;
    }
    case 'jerkin': {
      const shirt = surface(M, { d: 0.009, hem: 0.95 });
      body('cloth', LINEN, shirt, round(1.485, 0.04), { bottom: 1.28, rows: 8 });
      S = surface(M, { d: 0.019, hem: 0.76, hemW: 0.198, hemF: 0.135, hemB: 0.145 });
      const neck = (a) => 1.462 - 0.14 * Math.max(0, 1 - Math.abs(Math.atan2(Math.cos(a), Math.sin(a))) / 0.6);
      body('leather', c, S, neck);
      band(suit, 'leather', c, S, (a) => neck(a) - 0.02, neck, 0.004, W, { seg, shade: 0.65 });
      roll(suit, 'leather', c, S, S.hem, W, { seg, shade: 0.65 });
      band(suit, 'leather', c, S, 0.78, 1.31, 0.003, W, { from: FRONT - 0.045, to: FRONT + 0.045, seg: 2, rows: 16, shade: 0.6 });
      for (const y of [1.14, 1.21, 1.28]) {
        band(suit, 'leather', tr, S, y - 0.011, y + 0.011, 0.007, W, { from: FRONT - 0.42, to: FRONT + 0.42, seg: 8, shade: 0.7 });
        if (low) continue;
        buckle(suit, facing(S.point(FRONT, y, 0.0105), V(0, 0, 1)), 0.032, 0.034, W);
        for (const s of [1, -1]) pin(suit, S.point(FRONT + s * 0.36, y, 0.007), V(Math.cos(FRONT + s * 0.36), 0, Math.sin(FRONT + s * 0.36)), W);
      }
      for (const s of [1, -1]) hoop(suit, M, 'arm', s, 'leather', c, 0.02, 0.11, 0.021, { seg: aseg, shade: 0.75 });
      arm = () => 0.011;
      sleeves('cloth', LINEN, { t1: 0.92, d: arm });
      cuffs('cloth', tr, 0.92, 0.014, 0.03);
      pad = 0.012;
      break;
    }
    case 'gambeson': {
      const groove = (a) => Math.abs(Math.sin(a * 8)) ** 0.4;
      S = surface(M, { d: 0.016, hem: 0.64, hemW: 0.22, hemF: 0.15, hemB: 0.16, bump: (a) => 0.011 * groove(a) });
      const neck = round(1.497, 0.012);
      body('cloth', c, S, neck, { sg: low ? 32 : 64, col: (a) => 0.6 + 0.4 * groove(a) });
      roll(suit, 'leather', tr, S, S.hem, W, { seg: 48 });
      roll(suit, 'leather', tr, S, neck, W, { dir: -1, seg, h: 0.02 });
      band(suit, 'leather', tr, S, 0.66, 1.485, 0.006, W, { from: FRONT - 0.03, to: FRONT + 0.03, seg: 2, rows: 20 });
      arm = (t) => 0.022 - 0.007 * t;
      sleeves('cloth', c, { t1: 0.93, d: arm, seg: low ? 10 : 20, n: low ? 7 : 11, bump: (a) => 0.006 * Math.abs(Math.sin(a * 4)) ** 0.4 });
      cuffs('leather', tr, 0.93, 0.024);
      pad = 0.015;
      break;
    }
    case 'noble': {
      S = surface(M, { d: 0.014, hem: 0.76, hemW: 0.205, hemF: 0.14, hemB: 0.15, folds: 0.018, nf: 18 });
      const neck = round(1.5, 0.014);
      body('cloth', c, S, neck);
      trim(S, tr, S.hem, 0.028);
      collar(S, tr, neck, 0.028);
      band(suit, 'cloth', tr, S, 0.79, 1.48, 0.004, W, { from: FRONT - 0.13, to: FRONT + 0.13, seg: 4, rows: 22 });
      band(suit, 'leather', tr, S, waist - 0.05, waist - 0.035, 0.005, W, { seg });
      if (!low) for (let y = 0.84; y < 1.45; y += 0.065) button(suit, S.point(FRONT, y, 0.004), V(0, 0, 1), W, 0.0095);
      arm = (t) => 0.011 + 0.038 * Math.sin(PI * Math.min(1, (t + 0.05) / 0.34)) * (t < 0.29 ? 1 : 0);
      sleeves('cloth', c, { t1: 0.94, d: arm, n: low ? 8 : 15, bump: (a, i) => (i > 2 && i < 9 ? 0.006 * Math.abs(Math.sin(a * 5)) : 0) });
      for (const s of [1, -1]) hoop(suit, M, 'arm', s, 'cloth', tr, 0.27, 0.32, 0.015, { seg: aseg, bulge: 0.003 });
      cuffs('cloth', tr, 0.94, 0.015);
      pad = 0.035;
      break;
    }
    case 'dress': {
      S = surface(M, { d: 0.012, hem: 0.065, hemW: 0.315, hemF: 0.235, hemB: 0.255, folds: 0.032, nf: 15, curve: 0.7 });
      const neck = round(1.47, 0.075, 0.025);
      body('cloth', c, S, neck, { rows: low ? 12 : 18 });
      trim(S, tr, S.hem, 0.03);
      collar(S, tr, neck, 0.016);
      band(suit, 'cloth', c, S, waist - 0.02, 1.33, 0.003, W, { from: FRONT - 0.62, to: FRONT + 0.62, seg: 10, rows: 8, shade: 0.62 });
      band(suit, 'cloth', tr, S, waist - 0.035, waist - 0.01, 0.006, W, { seg });
      lacing(S, tr, waist, 1.32, 0.19, 6);
      const apron = (e) => (v, u) => { const y = lerp(0.3, waist - 0.035, v), k = lerp(0.95, 0.6, v); return ringPoint(S.ring(y), FRONT - k + 2 * k * u, e + 0.034 * smooth(1.04, 0.8, y), y); };
      slab(suit, 'cloth', LINEN, low ? 6 : 11, low ? 6 : 10, apron(0.014), apron(0.007), W);
      arm = () => 0.01;
      sleeves('cloth', c, { t1: 0.93, d: arm });
      cuffs('cloth', tr, 0.93, 0.013, 0.035);
      break;
    }
    case 'gown':
    case 'robe': {
      const gown = look.top === 'gown';
      S = surface(M, gown
        ? { d: 0.012, hem: 0.035, hemW: 0.34, hemF: 0.25, hemB: 0.34, folds: 0.036, nf: 17, curve: 1.05 }
        : { d: 0.022, hem: 0.06, hemW: 0.3, hemF: 0.225, hemB: 0.24, folds: 0.028, nf: 10, curve: 0.75 });
      const neck = gown ? round(1.466, 0.07, 0.01) : round(1.488, 0.02);
      body('cloth', c, S, neck, { rows: low ? 12 : 18 });
      if (gown) {
        trim(S, tr, S.hem, 0.07);
        collar(S, tr, neck, 0.035);
        const high = female ? 1.17 : 1.1;
        band(suit, 'cloth', tr, S, high - 0.022, high + 0.022, 0.005, W, { seg });
        band(suit, 'cloth', tr, S, 0.12, high, 0.004, W, { from: FRONT - 0.07, to: FRONT + 0.07, seg: 3, rows: 20 });
        if (!low) button(suit, S.point(FRONT, high, 0.005), V(0, 0, 1), W, 0.02);
      } else {
        roll(suit, 'cloth', c, S, S.hem, W, { seg, shade: 0.75 });
        // a thick folded cowl lying round the neck
        suit.add('cloth', sheet(6, seg, (v, u) => {
          const a = u * TAU, y = lerp(1.39, 1.5, v) - 0.05 * Math.max(0, Math.sin(a)) ** 4;
          return S.point(a, y, 0.004 + 0.024 * Math.sin(PI * v));
        }, W, { closed: true }), c, 0.78);
      }
      arm = () => 0.01;
      sleeves('cloth', gown ? LINEN : c, { t1: 0.92, d: 0.007, shade: gown ? 1 : 0.6 }); // the tight sleeve inside
      const flare = gown ? { w: 0.035, f: 0.035, b: 0.14, drop: 0.11 } : { w: 0.045, f: 0.045, b: 0.065, drop: 0.035 };
      const mod = (s) => (r, t) => {
        const q = smooth(0.25, 1, t) ** 1.4;
        r.w += flare.w * q; r.f += flare.f * q; r.b += flare.b * q;
        r.c.x += s * flare.w * q * 0.7; r.c.y -= flare.drop * q * q; r.c.z -= (flare.b - flare.f) * q * 0.15;
      };
      for (const s of [1, -1]) {
        sleeve(suit, M, s, 'cloth', c, { t1: 0.9, d: gown ? 0.012 : 0.022, mod: mod(s), seg: aseg + 4, n: an, bump: (a, i, n) => 0.006 * Math.sin(a * 7) * smooth(0.4, 1, i / n) });
        const rim = [0.855, 0.9].map((t) => { const r = grow(M.arm(s, t), (gown ? 0.012 : 0.022) + 0.004); mod(s)(r, t); return r; });
        suit.add('cloth', tube(rim, { seg: aseg + 4, weight: weights.arm(M, s) }), gown ? tr : c, gown ? 1 : 0.7);
      }
      pad = gown ? 0 : 0.012;
      break;
    }
    case 'chainmail': {
      const mail = surface(M, { d: 0.014, hem: 0.64, hemW: 0.21, hemF: 0.14, hemB: 0.15, folds: 0.008 });
      const neck = round(1.502, 0.01);
      body('mail', STEEL, mail, neck);
      roll(suit, 'mail', STEEL, mail, mail.hem, W, { seg, shade: 0.7 });
      roll(suit, 'mail', STEEL, mail, neck, W, { dir: -1, seg, h: 0.016 });
      S = surface(M, { d: 0.027, hem: 0.52, hemW: 0.245, hemF: 0.17, hemB: 0.18, folds: 0.01, nf: 9 });
      const top = round(1.468, 0.035);
      for (const mid of [FRONT, BACK]) { // the surcoat, open at the sides
        const at = (e) => (v, u) => {
          const y = lerp(S.hem, 1, v), k = lerp(1.0, 0.8, smooth(1.05, 1.3, y)), a = mid - k + 2 * k * u;
          return S.point(a, v < 0.55 ? lerp(S.hem, 1.1, v / 0.55) : lerp(1.1, top(a), (v - 0.55) / 0.45), e);
        };
        slab(suit, 'cloth', c, low ? 9 : 14, low ? 6 : 10, at(0), at(-0.006), W);
        const k = 1.0;
        band(suit, 'cloth', tr, S, S.hem + 0.006, S.hem + 0.045, 0.003, W, { from: mid - k, to: mid + k, seg: 16 });
      }
      // a cross-shaped badge on the breast
      band(suit, 'cloth', tr, S, 1.17, 1.37, 0.004, W, { from: FRONT - 0.09, to: FRONT + 0.09, seg: 3, rows: 8 });
      band(suit, 'cloth', tr, S, 1.27, 1.31, 0.0055, W, { from: FRONT - 0.34, to: FRONT + 0.34, seg: 8 });
      arm = () => 0.014;
      sleeves('mail', STEEL, { t1: 0.92, d: arm });
      cuffs('mail', IRON, 0.92, 0.017, 0.03);
      break;
    }
    case 'plate': {
      const mail = surface(M, { d: 0.017, hem: 0.7, hemW: 0.215, hemF: 0.145, hemB: 0.155, bump: low ? undefined : (a, y) => -0.026 * smooth(1.39, 1.44, y) * smooth(1.5, 1.47, y) });
      body('mail', IRON, mail, round(1.497, 0.012), { rows: low ? 9 : 13, sg: low ? 16 : 28 });
      roll(suit, 'mail', IRON, mail, mail.hem, W, { seg });
      if (!low) { // every plate a separate piece
        S = surface(M, { d: 0.029, hem: 0.84, hemW: 0.238, hemF: 0.163, hemB: 0.173 });
        cuirass(suit, M, S, W, waist);
        arm = () => 0.01;
        sleeves('mail', IRON, { t1: 0.95, d: arm });
        for (const s of [1, -1]) { armPlates(suit, M, s); if (look.legs !== 'skirt') legPlates(suit, M, s, look.feet === 'tall'); }
        pad = 0.055;
        break;
      }
      // breast and back plate, with a ridge down the front
      const chest = surface(M, { d: 0.026, hem: 0.9, bump: (a, y) => 0.016 * Math.max(0, Math.sin(a)) ** 24 * Math.exp(-(((y - 1.25) / 0.16) ** 2)) + 0.008 * Math.exp(-(((y - 1.3) / 0.1) ** 2)) });
      const neck = round(1.45, 0.035);
      body('metal', STEEL, chest, neck, { bottom: waist - 0.025, rows: low ? 8 : 12 });
      roll(suit, 'metal', STEEL, chest, neck, W, { dir: -1, seg, h: 0.012, shade: 1.2 });
      roll(suit, 'metal', STEEL, chest, waist - 0.025, W, { seg, h: 0.016, shade: 0.8 });
      // gorget
      const g = surface(M, { d: 0.022 });
      band(suit, 'metal', STEEL, g, 1.445, 1.502, 0.004, W, { seg, rows: 3, shade: 0.85 });
      // fauld: overlapping hoops over the hips
      S = surface(M, { d: 0.029, hem: 0.84, hemW: 0.238, hemF: 0.163, hemB: 0.173 });
      for (let i = 0; i < 4; i++) {
        const lo = waist - 0.075 - i * 0.05, hi = lo + 0.062;
        suit.add('metal', sheet(2, seg, (v, u) => S.point(u * TAU, lerp(lo, hi, v), lerp(0.016, 0.001, v)), W, { closed: true }), STEEL, i % 2 ? 0.82 : 1);
      }
      arm = () => 0.01;
      sleeves('mail', IRON, { t1: 0.95, d: arm });
      for (const s of [1, -1]) {
        hoop(suit, M, 'arm', s, 'metal', STEEL, 0.17, 0.43, 0.021, { seg: aseg, rows: 4, bulge: 0.003 });
        hoop(suit, M, 'arm', s, 'metal', STEEL, 0.59, 0.93, 0.021, { seg: aseg, rows: 4, bulge: 0.004 });
        hoop(suit, M, 'arm', s, 'metal', STEEL, 0.455, 0.57, 0.024, { seg: aseg, rows: 4, bulge: 0.016, shade: 1.15 });
        // pauldron: a domed cap and two lames
        const n = s > 0 ? 'L' : 'R', dir = M.joint[`fore${n}`].clone().sub(M.joint[`arm${n}`]).normalize();
        const r0 = M.arm(s, 0.04), dome = [[-0.062, 0.12], [-0.052, 0.55], [-0.032, 0.86], [0, 1], [0.045, 1.03]].map(([k, q]) => ({
          ...r0, c: r0.c.clone().addScaledVector(dir, k).add(V(s * 0.008, 0, 0)), w: (r0.w + 0.042) * q, f: (r0.f + 0.042) * q, b: (r0.b + 0.042) * q,
        }));
        suit.add('metal', tube(dome, { seg: aseg + 2, weight: weights.arm(M, s), capStart: true }), STEEL);
        hoop(suit, M, 'arm', s, 'metal', STEEL, 0.11, 0.19, 0.033, { seg: aseg, shade: 0.85 });
        hoop(suit, M, 'arm', s, 'metal', STEEL, 0.17, 0.25, 0.027, { seg: aseg, shade: 1.1 });
        // cuisses over the front and side of each thigh, and knee cops
        hoop(suit, M, 'leg', s, 'metal', STEEL, 0.13, 0.44, 0.029, { seg: aseg, rows: 5, from: -0.5, to: PI + 0.5, bulge: 0.004 });
        hoop(suit, M, 'leg', s, 'metal', STEEL, 0.45, 0.57, 0.027, { seg: aseg, rows: 4, from: -0.3, to: PI + 0.3, bulge: 0.02, shade: 1.15 });
        for (const t of [0.22, 0.4, 0.58]) hoop(suit, M, 'leg', s, 'leather', DARK, t, t + 0.025, 0.015, { seg: aseg });
      }
      pad = 0.055;
      break;
    }
  }
  return { S, arm, pad, waist };
}
