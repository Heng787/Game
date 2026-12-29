// Everything that is the person: skin, head and face, hands, feet, hair, beard and underwear.
import * as THREE from '/vendor/three/three.module.js';
import { tube, skin, weights, lerp, smooth } from './rig.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const G = (v) => Math.exp(-v * v);
const col = (hex) => new THREE.Color(hex);
const LINEN = '#b9ac8f';
const EYE_Y = 1.650, EYE_X = 0.031, CY = 1.665, CZ = 0.002;

// ---------------------------------------------------------------- helpers
/** rows[i][j] = Vector3. `ref(p)` is a point inside: faces are wound to look away from it. */
function grid(rows, ref, { colors, closed, weight } = {}) {
  const pos = [], uv = [], idx = [], row = rows[0].length;
  rows.forEach((r, i) => r.forEach((p, j) => { pos.push(p.x, p.y, p.z); uv.push(j / (row - 1) * 0.4, i * 0.012); }));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < row - 1; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const A = V(), B = V(), C = V(), n = V(), m = V();
  let dot = 0;
  for (let i = 0; i < idx.length; i += 3) {
    A.fromArray(pos, idx[i] * 3); B.fromArray(pos, idx[i + 1] * 3); C.fromArray(pos, idx[i + 2] * 3);
    n.subVectors(C, B).cross(m.subVectors(A, B));
    m.copy(A).add(B).add(C).divideScalar(3);
    dot += n.dot(m.sub(ref(m)));
  }
  if (dot < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (closed) { // hide the seam
    const N = g.attributes.normal;
    for (let i = 0; i < rows.length; i++) {
      const a = i * row, b = a + row - 1;
      n.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
      N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z);
    }
  }
  return weight ? skin(g, weight) : g;
}
/** A round strand along a path. radius(t), t 0..1; ends are closed. */
function strand(path, radius, { sides = 6, steps = 8, weight, flat = 1 } = {}) {
  const curve = new THREE.CatmullRomCurve3(path);
  const rows = [], mids = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = curve.getPoint(t), d = curve.getTangent(t);
    const u = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), w = V().crossVectors(d, u);
    const r = i === 0 || i === steps ? radius(t) * 0.35 : radius(t);
    mids.push(c);
    rows.push(Array.from({ length: sides + 1 }, (_, j) => {
      const a = j / sides * Math.PI * 2;
      return c.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r * flat);
    }));
  }
  const near = (p) => mids.reduce((best, c) => (c.distanceToSquared(p) < best.distanceToSquared(p) ? c : best));
  return grid(rows, near, { closed: true, weight });
}

// ---------------------------------------------------------------- the shape of a head
const FACES = {
  soft: { jaw: 1, chin: 1, cheek: 0.8, brow: 0.9, nose: 1, noseW: 1, lip: 1.05, eye: 1, full: 0.003, hollow: 0 },
  strong: { jaw: 1.13, chin: 1.45, cheek: 1.1, brow: 1.45, nose: 1.14, noseW: 1.15, lip: 0.92, eye: 0.88, full: 0, hollow: 0.002 },
  round: { jaw: 1.08, chin: 0.6, cheek: 0.4, brow: 0.65, nose: 0.82, noseW: 1.14, lip: 1.08, eye: 1.08, full: 0.009, hollow: 0 },
  sharp: { jaw: 0.87, chin: 1.3, cheek: 1.7, brow: 1.05, nose: 1.2, noseW: 0.8, lip: 0.88, eye: 0.86, full: 0, hollow: 0.005 },
  old: { jaw: 0.98, chin: 1.05, cheek: 1.4, brow: 1.2, nose: 1.15, noseW: 1.12, lip: 0.6, eye: 0.75, full: 0, hollow: 0.0065, age: 1 },
};
// y, half width, front z, back z
const PROFILE = [[1.525, 0.022, 0.068, -0.002], [1.533, 0.033, 0.081, -0.010], [1.547, 0.045, 0.084, -0.020], [1.565, 0.054, 0.083, -0.030],
  [1.582, 0.061, 0.083, -0.046], [1.600, 0.066, 0.083, -0.076], [1.620, 0.071, 0.083, -0.087], [1.650, 0.073, 0.083, -0.092], [1.672, 0.0735, 0.089, -0.093], [1.690, 0.0738, 0.0895, -0.092]];

function headShape(female, F) {
  const jaw = F.jaw * (female ? 0.91 : 1.07), brow = F.brow * (female ? 0.45 : 1), chin = F.chin * (female ? 0.6 : 1);
  const lip = F.lip * (female ? 1.28 : 1), nose = F.nose * (female ? 0.85 : 1), noseW = F.noseW * (female ? 0.88 : 1);
  function base(y) {
    let w, f, b;
    if (y >= 1.69) {
      const k = Math.sqrt(Math.max(0, 1 - ((y - CY) / 0.1) ** 2)) * (y > 1.73 ? 1 : lerp(0.985, 1, smooth(1.69, 1.73, y)));
      return [0.0755 * k, CZ + 0.0945 * k, CZ - 0.095 * k];
    }
    let i = 1;
    while (i < PROFILE.length - 1 && y > PROFILE[i][0]) i++;
    const p = PROFILE[i - 1], q = PROFILE[i], t = Math.min(1, Math.max(0, (y - p[0]) / (q[0] - p[0])));
    w = lerp(p[1], q[1], t); f = lerp(p[2], q[2], t); b = lerp(p[3], q[3], t);
    const low = 1 - smooth(1.56, 1.635, y);
    w *= lerp(1, jaw, low);
    w *= 1 + (female ? 0.03 : 0.17) * (1 - smooth(1.525, 1.585, y)); // square chin or pointed
    w += F.full * G((y - 1.592) / 0.03);
    return [w, f, b];
  }
  /** a: 0 is the face, positive turns toward +x (the left side). */
  function point(a, y, out = V()) {
    const [w, f, b] = base(y), co = Math.cos(a), si = Math.sin(a), e = 2 / (y > 1.69 ? 2.02 : 2.25);
    const zc = -0.004;
    let x = Math.sign(si) * Math.abs(si) ** e * w;
    let z = zc + Math.sign(co) * Math.abs(co) ** e * (co >= 0 ? f - zc : zc - b);
    if (co > 0) {
      const ax = Math.abs(x), front = smooth(0, 0.35, co);
      let d = 0;
      d -= 0.0125 * G((ax - EYE_X) / 0.0165) * G((y - EYE_Y) / 0.0115); // eye sockets
      d += 0.0058 * brow * G((y - 1.668) / 0.0075) * G(ax / 0.052) ** 2;
      // nose: a ridge that grows toward the tip and tucks in under it
      const down = smooth(1.664, 1.618, y), under = smooth(1.602, 1.614, y);
      const h = y > 1.665 ? 0 : (0.004 * smooth(1.667, 1.655, y) + 0.019 * down * down) * under * nose;
      d += h * G(x / ((0.0062 + 0.0035 * down) * noseW));
      d += 0.0075 * noseW * G((ax - 0.0115 * noseW) / 0.0062) * G((y - 1.6145) / 0.0065);
      // mouth
      d += 0.0048 * lip * G((y - 1.5875) / 0.0042) * G(x / 0.019) * (1 - 0.18 * G(x / 0.004));
      d += 0.0056 * lip * G((y - 1.5755) / 0.0045) * G(x / 0.017);
      d -= 0.0036 * G((y - 1.5818) / 0.0022) * G(x / 0.024) ** 2;
      d -= 0.0022 * G((ax - 0.024) / 0.005) * G((y - 1.5815) / 0.005); // corners
      d -= 0.0030 * G((y - 1.563) / 0.006) * G(x / 0.02);
      d += 0.0068 * chin * G((y - 1.542) / 0.012) * G(x / (female ? 0.017 : 0.024));
      d += 0.0062 * F.cheek * G((ax - 0.049) / 0.015) * G((y - 1.627) / 0.013);
      d -= F.hollow * G((ax - 0.047) / 0.015) * G((y - 1.592) / 0.02);
      if (F.age) {
        d -= 0.0024 * G((ax - (0.016 + (1.613 - y) * 0.45)) / 0.0035) * smooth(1.566, 1.578, y) * smooth(1.622, 1.61, y);
        d += 0.0022 * G((ax - EYE_X) / 0.013) * G((y - 1.636) / 0.004);
      }
      z += d * front;
      x += Math.sign(x) * 0.0035 * F.cheek * G((y - 1.625) / 0.016) * G((ax - 0.064) / 0.018);
    }
    if (y >= 1.668) { // hats are built round the skull: stay inside it from the brow up
      const room = Math.sqrt(Math.max(0, 1 - ((y - CY) / 0.1) ** 2)), r = Math.hypot(x / 0.077, (z - CZ) / 0.097);
      if (r > room && r > 1e-6) { x *= room / r; z = CZ + (z - CZ) * room / r; }
    }
    return out.set(x, y, z);
  }
  return { point, lip, base };
}

/** Head mesh with all colouring, plus a look-up of its front surface for things laid on the face. */
function buildHead(shape, look, F, female, low) {
  const half = low ? [0, 0.1, 0.23, 0.4, 0.62, 0.95, 1.4, 2.2, Math.PI] : [0, 0.055, 0.115, 0.18, 0.25, 0.33, 0.42, 0.52, 0.64, 0.79, 0.98, 1.22, 1.5, 1.82, 2.2, 2.65, Math.PI];
  const angles = [...half.slice(1).reverse().map((a) => -a), ...half];
  const ys = low ? [1.525, 1.54, 1.56, 1.574, 1.5818, 1.589, 1.604, 1.616, 1.635, 1.65, 1.67, 1.69, 1.72, 1.745, 1.765]
    : [1.525, 1.531, 1.54, 1.551, 1.561, 1.569, 1.575, 1.5795, 1.5818, 1.584, 1.5885, 1.595, 1.603, 1.609, 1.615, 1.622, 1.630, 1.639, 1.645, 1.651, 1.657, 1.664, 1.670, 1.678, 1.690, 1.703, 1.718, 1.733, 1.746, 1.756, 1.762, 1.765];
  const rows = ys.map((y) => angles.map((a) => shape.point(a, y)));
  rows.unshift(angles.map(() => V(0, 1.55, -0.004))); // closes the underside inside the neck

  const tone = col(look.skin), lum = tone.r * 0.3 + tone.g * 0.6 + tone.b * 0.1;
  const lips = tone.clone().multiply(female ? col('#d9908f') : col('#dcaaa0'));
  const rosy = tone.clone().multiply(col('#f2bcb0'));
  const hair = col(look.hairColor), dark = tone.clone().multiplyScalar(0.55);
  const paint = col('#5c130f'), c = col(), colors = [];
  for (const r of rows) for (const p of r) {
    const ax = Math.abs(p.x), y = p.y, front = p.z > 0.02 ? 1 : 0;
    c.copy(tone);
    c.lerp(rosy, 0.55 * G((ax - 0.045) / 0.018) * G((y - 1.618) / 0.014) * front + 0.5 * G(ax / 0.012) * G((y - 1.617) / 0.009) * front);
    c.lerp(dark, 0.22 * G((ax - EYE_X) / 0.018) * G((y - EYE_Y) / 0.012) * front);
    if (front) {
      const band = smooth(1.5695, 1.5745, y) * smooth(1.592, 1.5875, y);
      c.lerp(lips, band * smooth(0.0255, 0.015, ax));
      c.lerp(dark, 0.6 * G((y - 1.5818) / 0.0014) * smooth(0.027, 0.019, ax));
      c.lerp(dark, 0.55 * G((ax - 0.0075) / 0.0045) * G((y - 1.6045) / 0.0028)); // nostrils
      if (F.age) {
        c.lerp(dark, 0.35 * G((y - 1.694) / 0.0035) * G(ax / 0.04) + 0.35 * G((y - 1.712) / 0.004) * G(ax / 0.03));
        c.lerp(dark, 0.3 * G((ax - (0.016 + (1.613 - y) * 0.45)) / 0.004) * smooth(1.57, 1.582, y) * smooth(1.62, 1.61, y));
      }
      if (look.marks === 'warpaint') c.lerp(paint, 0.92 * smooth(1.633, 1.641, y) * smooth(1.664, 1.657, y) * smooth(0.068, 0.058, ax));
    }
    if (look.beard !== 'none') {
      // shadow under every beard; the whole of "stubble"
      const top = 1.587 + 0.05 * smooth(0.04, 0.072, ax);
      const m = smooth(top + 0.012, top - 0.008, y) * smooth(-0.035, 0.015, p.z) * (1 - smooth(1.571, 1.576, y) * smooth(1.592, 1.588, y) * smooth(0.028, 0.022, ax));
      c.lerp(hair, m * (look.beard === 'stubble' ? 0.5 : look.beard === 'moustache' ? 0.18 : 0.6));
    }
    if (lum < 0.08) c.lerp(tone, 0.2);
    colors.push(c.r, c.g, c.b);
  }
  const mid = V(0, 1.64, -0.005);
  const geo = grid(rows, () => mid, { colors, closed: true, weight: weights.bone('head') });

  // front surface height at (x, y), taken from the real triangles so decals never sink into them
  const P = geo.attributes.position.array, ix = geo.index.array, tris = [];
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3;
    if (Math.max(P[a + 2], P[b + 2], P[d + 2]) > 0.02) tris.push([a, b, d, Math.min(P[a + 1], P[b + 1], P[d + 1]), Math.max(P[a + 1], P[b + 1], P[d + 1])]);
  }
  const zAt = (x, y) => {
    let best = -1;
    for (const [a, b, d, lo, hi] of tris) {
      if (y < lo || y > hi) continue;
      const det = (P[b + 1] - P[d + 1]) * (P[a] - P[d]) + (P[d] - P[b]) * (P[a + 1] - P[d + 1]);
      if (Math.abs(det) < 1e-12) continue;
      const u = ((P[b + 1] - P[d + 1]) * (x - P[d]) + (P[d] - P[b]) * (y - P[d + 1])) / det;
      const v = ((P[d + 1] - P[a + 1]) * (x - P[d]) + (P[a] - P[d]) * (y - P[d + 1])) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      best = Math.max(best, u * P[a + 2] + v * P[b + 2] + (1 - u - v) * P[d + 2]);
    }
    return best < 0 ? shape.point(Math.asin(Math.max(-1, Math.min(1, x / 0.075))), y).z : best;
  };
  return { geo, zAt };
}

/** Strip laid on the face along points [x, y], `width(t)` tall, floating `lift` above the skin. */
function faceStrip(zAt, pts, width, lift) {
  const n = pts.length - 1;
  const rows = [-0.5, 0, 0.5].map((v) => pts.map(([x, y], i) => {
    const yy = y + v * width(i / n);
    return V(x, yy, zAt(x, yy) + lift * (v ? 0.45 : 1));
  }));
  return grid(rows, (p) => V(p.x * 0.5, p.y, p.z - 0.05), { weight: weights.bone('head') });
}
const line = (x0, y0, x1, y1, n, sag = 0) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return [lerp(x0, x1, t), lerp(y0, y1, t) + sag * Math.sin(t * Math.PI)];
});

function face(suit, head, look, F, female, low) {
  const { zAt } = head, H = weights.bone('head');
  const tone = col(look.skin);
  const lid = tone.clone().multiplyScalar(0.8);
  for (const s of [-1, 1]) {
    const cx = s * EYE_X, open = 0.0058 * F.eye * (female ? 1.08 : 1), wide = 0.0128;
    const z0 = zAt(cx, EYE_Y);
    const top = (u) => open * Math.max(0, 1 - u * u) ** 0.65, bot = (u) => -0.82 * open * Math.max(0, 1 - u * u) ** 0.8;
    const dome = (dx, dy) => Math.max(z0 + 0.0042 * Math.max(0, 1 - (dx / 0.016) ** 2 - (dy / 0.014) ** 2), zAt(cx + dx, EYE_Y + dy) + 0.0009);
    const behind = (p) => V(p.x, p.y, p.z - 0.05);
    const nu = low ? 4 : 8;
    const white = [0, 0.5, 1].map((v) => Array.from({ length: nu + 1 }, (_, i) => {
      const u = i / nu * 2 - 1, dy = lerp(bot(u), top(u), v);
      return V(cx + u * wide, EYE_Y + dy, dome(u * wide, dy));
    }));
    suit.add('eye', grid(white, behind, { weight: H }), '#d8d2c6');
    const disc = (r, lift, color) => {
      const ns = low ? 6 : 10;
      const rows = [0, 1].map((k) => Array.from({ length: ns + 1 }, (_, i) => {
        const a = i / ns * Math.PI * 2, dx = Math.cos(a) * r * k;
        const dy = Math.max(bot(dx / wide), Math.min(top(dx / wide), Math.sin(a) * r * k));
        return V(cx + dx, EYE_Y + dy, dome(dx, dy) + lift);
      }));
      suit.add('eye', grid(rows, behind, { weight: H }), color);
    };
    disc(0.0054, 0.0006, look.eyes);
    disc(0.0024, 0.0011, '#0b0807');
    const edge = (fn, lift) => Array.from({ length: 5 }, (_, i) => {
      const u = i / 2 - 1, dy = fn(u);
      return V(cx + u * wide * 1.06, EYE_Y + dy, dome(u * wide, dy) + lift);
    });
    const thin = { sides: low ? 3 : 4, steps: low ? 4 : 7, weight: H };
    suit.add('skin', strand(edge((u) => top(u) + 0.0008, 0.0006), (t) => 0.0014 + 0.0008 * Math.sin(t * Math.PI), thin), lid);
    if (!low) {
      suit.add('plain', strand(edge((u) => top(u) - 0.0002, 0.0021), () => female ? 0.0008 : 0.0006, { ...thin, sides: 3 }), '#2a1b14');
      suit.add('skin', strand(edge((u) => bot(u) - 0.0008, 0.0002), () => 0.0011, thin), tone, 0.94);
    }
    // eyebrow
    const pts = [[s * 0.011, 1.6665], [s * 0.021, 1.6705], [s * 0.033, 1.672], [s * 0.044, 1.6705], [s * 0.053, 1.6655]];
    if (F.age) pts.forEach((p) => { p[1] -= 0.0012; });
    suit.add('plain', faceStrip(zAt, pts, (t) => (female ? 0.0036 : 0.0062) * (1 - 0.65 * t), female ? 0.0016 : 0.0026), look.hairColor, F.age ? 1.25 : 0.92);
  }
}

function ears(suit, look, shape, low) {
  const tone = col(look.skin), n = low ? 6 : 10;
  for (const s of [-1, 1]) {
    const x0 = shape.base(1.642)[0] - 0.003;
    // radius, outward
    const prof = [[0.15, 0.003], [0.55, 0.001], [0.8, 0.012], [1, 0.010], [0.8, -0.006]];
    const rows = prof.map(([r, out]) => Array.from({ length: n + 1 }, (_, i) => {
      const a = i / n * Math.PI * 2, lobe = Math.sin(a) < 0 ? 0.82 : 1;
      const dy = Math.sin(a) * 0.029 * r, dz = Math.cos(a) * 0.017 * r * lobe + dy * -0.25;
      const flare = 0.35 + 0.65 * smooth(0.012, -0.016, dz);
      return V(s * (x0 + out * (out > 0 ? flare : 1)), 1.642 + dy, -0.012 + dz);
    }));
    const c = [tone.clone().multiplyScalar(0.62), tone.clone().multiplyScalar(0.8), tone, tone, tone];
    const colors = [];
    rows.forEach((r, i) => r.forEach(() => colors.push(c[i].r, c[i].g, c[i].b)));
    suit.add('skin', grid(rows, (p) => V(s * (x0 - 0.02), p.y, p.z), { colors, closed: true, weight: weights.bone('head') }));
  }
}

function marks(suit, head, look, low) {
  const { zAt } = head, H = weights.bone('head'), tone = col(look.skin);
  if (look.marks === 'freckles' && !low) {
    const c = tone.clone().multiply(col('#a86a48'));
    let s = 11;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 34; i++) {
      const x = (r() - 0.5) * 0.1, y = 1.613 + r() * 0.024 + Math.abs(x) * 0.05, size = 0.0011 + r() * 0.0009;
      if (Math.abs(x) < 0.006) continue;
      const rows = [0, 1].map((k) => [0, 1, 2, 3, 4].map((j) => {
        const px = x + Math.cos(j * Math.PI / 2) * size * k, py = y + Math.sin(j * Math.PI / 2) * size * k;
        return V(px, py, zAt(px, py) + 0.0009);
      }));
      suit.add('skin', grid(rows, (p) => V(p.x, p.y, p.z - 0.05), { weight: H }), c);
    }
  }
  if (look.marks === 'scar') {
    const c = tone.clone().multiply(col('#d98680')).lerp(col('#f0b0a8'), 0.25);
    suit.add('skin', faceStrip(zAt, [...line(0.046, 1.700, 0.033, 1.672, 4), ...line(0.032, 1.669, 0.029, 1.662, 1)], (t) => 0.0015 + 0.0032 * Math.sin(t * Math.PI), 0.0038), c);
    suit.add('skin', faceStrip(zAt, line(0.029, 1.638, 0.047, 1.592, low ? 4 : 9, -0.004), (t) => 0.0016 + 0.005 * Math.sin(t * Math.PI), 0.0018), c);
  }
  if (look.marks === 'warpaint') {
    for (const s of [-1, 1]) for (const d of [0, 0.011]) {
      suit.add('plain', faceStrip(zAt, line(s * 0.018, 1.622 - d, s * 0.058, 1.606 - d, low ? 3 : 6, 0.003), (t) => 0.0055 * (1 - 0.5 * t), 0.0016), '#5c130f');
    }
    if (!low) suit.add('plain', faceStrip(zAt, line(0, 1.566, 0, 1.536, 6), () => 0.002, 0.0016), '#5c130f');
  }
}

// ---------------------------------------------------------------- hair
const noise = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Hairline height by angle: [front, temple, side, behind the ear, nape]. */
function hairline(a, L) {
  const at = [0, 0.75, 1.5, 2.15, Math.PI], x = Math.abs(a);
  let i = 1;
  while (i < 4 && x > at[i]) i++;
  return lerp(L[i - 1], L[i], smooth(at[i - 1], at[i], x));
}
/** A shell of hair over the head from `top` down to the hairline. thick(a, t) is its height above the skin. */
function cap(shape, { lines, thick, top = 1.766, seg = 30, n = 7, lift = 0.0, groove = 0.0018 }) {
  const c = V(0, CY, CZ);
  const rows = [];
  for (let i = 0; i <= n + 1; i++) {
    const t = Math.min(1, i / n);
    rows.push(Array.from({ length: seg + 1 }, (_, j) => {
      const jj = j % seg, a = jj / seg * Math.PI * 2 - Math.PI;
      const low = hairline(a, lines);
      const y = Math.min(1.765, top - (top - low) * t ** 1.5);
      const p = shape.point(a, Math.max(1.53, y));
      const out = p.clone().sub(c);
      if (y < 1.66) out.y = 0; // below the skull, grow sideways only
      out.normalize();
      // the extra last row tucks the edge back into the skin
      const th = i > n ? -0.002 : thick(a, t) + (jj % 2 ? groove : -groove * 0.4) * Math.min(1, t * 3);
      p.addScaledVector(out, Math.max(-0.002, th));
      if (i > n) p.y += 0.002;
      if (t < 0.6) p.y += lift * (1 - t / 0.6);
      return p;
    }));
  }
  const colors = [];
  rows.forEach((r, i) => r.forEach((p, j) => { const v = (j % 2 ? 1.18 : 0.86) + (noise(j % seg, i >> 1) - 0.5) * 0.22; colors.push(v, v, v); }));
  const mid = V(0, 1.65, -0.005);
  return grid(rows, () => mid, { colors, closed: true, weight: weights.bone('head') });
}

function hair(suit, M, shape, look, mode, low) {
  const style = look.hair;
  if (mode === 'none' || style === 'bald') return;
  const under = mode === 'under';
  const color = col(look.hairColor), H = weights.bone('head');
  const cloaked = look.cloak !== 'none';
  const behind = (y, extra = 0) => { const r = M.torso(Math.min(1.45, y)); return r.c.z - r.b - (cloaked ? 0.052 : 0.026) - extra; };
  const hang = (p) => {
    if (p.y >= 1.56) return H();
    const k = smooth(1.56, 1.45, p.y);
    const rest = cloaked ? weights.cloak()(p) : p.y > 1.31 ? [['chest', 1]] : weights.torso()(p);
    return [['head', 1 - k], ...rest.map(([n, w]) => [n, w * k])];
  };
  const add = (g, shade = 1) => suit.add('hair', g, color, shade);
  const seg = low ? 14 : 30, n = low ? 4 : 7, sides = low ? 4 : 6;
  // one helper so every style gets the same treatment under a hat
  const shell = (lines, thick, more = {}) => add(cap(shape, {
    lines, seg, n: under ? Math.max(3, n - 2) : n, ...more,
    top: under ? 1.700 : more.top ?? 1.766,
    thick: under ? (a, t) => Math.min(thick(a, t), 0.0055) : thick,
    lift: under ? 0 : more.lift ?? 0, groove: under ? 0.001 : more.groove ?? 0.0018,
  }));
  const tight = [1.726, 1.712, 1.672, 1.655, 1.612];

  if (style === 'short') shell([1.722, 1.708, 1.668, 1.648, 1.608], (a, t) => lerp(0.011, 0.0035, t * t) + 0.006 * G(a / 0.8) * G((t - 0.8) / 0.25));
  if (style === 'messy') {
    shell([1.712, 1.690, 1.655, 1.625, 1.575], (a, t) => 0.012 + 0.009 * noise(Math.round(a * 4), Math.round(t * 5)) - 0.007 * t ** 4, { seg: low ? 14 : 28 });
    const count = under ? 9 : low ? 8 : 26;
    for (let i = 0; i < count; i++) {
      const a = (under ? 0.7 + i / count * 4.9 : i * 2.4) % (Math.PI * 2) - (under ? 0 : Math.PI);
      const aa = a > Math.PI ? a - Math.PI * 2 : a;
      const low0 = hairline(aa, [1.718, 1.69, 1.655, 1.625, 1.58]);
      const y = under ? low0 + 0.012 : lerp(1.757, low0 + 0.01, noise(i, 3) * 0.9);
      const p = shape.point(aa, y), d = p.clone().sub(V(0, CY, CZ)).normalize();
      const from = p.clone().addScaledVector(d, 0.006);
      const tip = p.clone().addScaledVector(d, under ? 0.012 : 0.031);
      tip.y -= 0.02 + noise(i, 7) * 0.012; tip.x += (noise(i, 1) - 0.5) * 0.025;
      add(strand([from, p.clone().addScaledVector(d, under ? 0.011 : 0.025), tip], (t) => 0.0085 * (1 - t * 0.85), { sides: low ? 3 : 4, steps: 3, weight: H, flat: 0.6 }), 0.9 + noise(i, 9) * 0.25);
    }
  }
  if (style === 'bowl') shell([1.684, 1.668, 1.628, 1.615, 1.604], (a, t) => 0.008 + 0.010 * smooth(0.25, 1, t), { groove: 0.0022 });
  if (style === 'curly') {
    shell([1.718, 1.695, 1.660, 1.625, 1.578], (a, t) => 0.016 - 0.007 * t ** 4, { seg: low ? 14 : 22, n: low ? 4 : 5 });
    const blob = new THREE.IcosahedronGeometry(1, 0);
    const count = low ? 20 : 55;
    for (let i = 0; i < count; i++) {
      const a = ((i * 2.39996) % (Math.PI * 2)) - Math.PI;
      const low0 = hairline(a, [1.720, 1.697, 1.662, 1.628, 1.582]) + 0.008;
      const y = lerp(under ? Math.max(1.69, low0) : 1.764, low0, Math.sqrt((i + 0.5) / count));
      if (under && y > 1.695) continue;
      const p = shape.point(a, y), d = p.clone().sub(V(0, CY, CZ)).normalize();
      p.addScaledVector(d, under ? 0.008 : 0.018);
      const r = (under ? 0.011 : 0.016) * (0.8 + noise(i, 2) * 0.45);
      const g = blob.clone().applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, i * 3)), V(r, r, r)));
      add(skin(g, H), 0.8 + noise(i, 4) * 0.4);
    }
    blob.dispose();
  }
  if (style === 'tonsure') {
    add(cap(shape, {
      lines: [1.690, 1.680, 1.658, 1.632, 1.592], top: under ? 1.700 : 1.722, seg, n: low ? 3 : 4,
      thick: (a, t) => (under ? 0.005 : 0.001 + 0.012 * smooth(0, 0.75, t) - 0.006 * t ** 4),
    }));
  }
  if (style === 'long') {
    shell([1.722, 1.700, 1.610, 1.585, 1.565], (a, t) => 0.013 - 0.004 * t ** 4, { groove: 0.0024 });
    // the fall of hair from behind the ears down the back
    const stations = [[1.69, 0.078, 0], [1.63, 0.088, 0], [1.56, 0.092, 0], [1.49, 0.104, 1], [1.42, 0.112, 1], [1.35, 0.100, 1], [1.29, 0.070, 1]];
    const nx = low ? 6 : 16;
    const rows = stations.map(([y, w, back], i) => Array.from({ length: nx + 1 }, (_, j) => {
      const u = j / nx * 2 - 1, wave = (j % 2 ? 0.004 : -0.002) * (i ? 1 : 0);
      const zc = back ? behind(y) : [-0.075, -0.115, -0.108][i];
      const curve = (back ? 0.028 : [0.058, 0.082, 0.068][i]) * u * u * u * u + (back ? 0.012 * u * u : 0);
      return V(u * w, y + (i === stations.length - 1 ? noise(j, 5) * 0.045 : 0), zc + curve - wave);
    }));
    add(grid(rows, (p) => V(p.x * 0.3, p.y, p.z + 0.1), { weight: hang }), 0.94);
    // locks framing the face
    for (const s of [-1, 1]) {
      add(strand([V(s * 0.066, 1.71, 0.038), V(s * 0.083, 1.65, 0.022), V(s * 0.082, 1.58, 0.01), V(s * 0.085, 1.50, -0.004)], (t) => 0.012 * (1 - t * 0.6), { sides, steps: low ? 4 : 8, weight: hang, flat: 0.55 }));
    }
  }
  if (style === 'ponytail') {
    shell(tight, (a, t) => lerp(0.009, 0.004, t * t));
    const root = under ? V(0, 1.625, -0.088) : V(0, 1.675, -0.098);
    const path = [root, V(0, root.y - 0.005, -0.140), V(0, 1.56, Math.min(-0.135, behind(1.45) + 0.02)), V(0, 1.45, behind(1.45, 0.02)), V(0, 1.33, behind(1.33, 0.012)), V(0, 1.25, behind(1.25))];
    add(strand(path, (t) => 0.012 + 0.022 * Math.sin(Math.min(1, t * 1.25) * Math.PI) * (1 - t * 0.35), { sides: low ? 5 : 9, steps: low ? 7 : 16, weight: hang, flat: 0.75 }));
    add(strand([root.clone().add(V(0, 0.001, 0.004)), root.clone().add(V(0, -0.002, -0.022))], () => 0.021, { sides: 8, steps: 2, weight: H }), 0.45);
  }
  if (style === 'braids') {
    shell([1.718, 1.694, 1.648, 1.632, 1.610], (a, t) => 0.011 - 0.005 * t ** 3 - 0.006 * G(a / 0.12) * (1 - t) - 0.006 * G((Math.abs(a) - Math.PI) / 0.15));
    for (const s of [-1, 1]) {
      const path = [V(s * 0.052, 1.615, -0.072), V(s * 0.062, 1.54, behind(1.45, -0.004)), V(s * 0.066, 1.44, behind(1.44)), V(s * 0.068, 1.33, behind(1.33)), V(s * 0.068, 1.22, behind(1.22, 0.004))];
      const steps = low ? 8 : 22;
      add(strand(path, (t) => (0.022 - 0.008 * t) * (low ? 1 : 0.8 + 0.34 * Math.abs(Math.sin(t * Math.PI * 11))), { sides, steps, weight: hang }));
      const end = path[4];
      add(strand([end.clone().add(V(0, 0.012, 0)), end.clone().add(V(0, -0.008, 0))], () => 0.0165, { sides, steps: 2, weight: hang }), 0.45);
      add(strand([end.clone().add(V(0, -0.006, 0)), end.clone().add(V(0, -0.055, -0.002))], (t) => 0.016 * (1 - t * 0.8), { sides, steps: 3, weight: hang }));
    }
  }
  if (style === 'bun') {
    shell(tight, (a, t) => lerp(0.009, 0.004, t * t));
    const c = under ? V(0, 1.615, -0.105) : V(0, 1.712, -0.098);
    const ns = low ? 8 : 18, nr = low ? 5 : 10;
    const rows = Array.from({ length: nr + 1 }, (_, i) => Array.from({ length: ns + 1 }, (_, j) => {
      const u = i / nr * Math.PI, a = (j % ns) / ns * Math.PI * 2;
      const r = 0.042 + 0.004 * Math.sin((j % ns) / ns * Math.PI * 12 + i * 1.9);
      return V(c.x + Math.sin(u) * Math.cos(a) * r * 1.05, c.y + Math.sin(u) * Math.sin(a) * r * 0.95, c.z - Math.cos(u) * r * 0.8);
    }));
    add(grid(rows, () => c, { closed: true, weight: H }));
  }
}

function beard(suit, head, shape, look, low) {
  const style = look.beard;
  if (style === 'none' || style === 'stubble') return;
  const color = col(look.hairColor), H = weights.bone('head'), { zAt } = head;
  const add = (g, shade = 1) => suit.add('hair', g, color, shade);
  const big = style === 'full';
  const moustache = () => {
    for (const s of [-1, 1]) {
      const drop = style === 'moustache' ? 0.028 : 0.014;
      const pts = [[0.001, 1.5985], [0.012, 1.595], [0.023, 1.588], [0.032, 1.588 - drop]].map(([x, y]) => V(s * x, y, zAt(s * x, y) + (y > 1.59 ? 0.005 : big ? 0.012 : 0.005)));
      add(strand(pts, (t) => (style === 'moustache' ? 0.0068 : 0.0062) * (1 - 0.75 * t * t), { sides: low ? 4 : 6, steps: low ? 4 : 9, weight: H, flat: 0.75 }), 1.05);
    }
  };
  moustache();
  if (style === 'moustache') return;
  // shell over the jaw: from the upper edge of the beard round to under the chin
  const seg = low ? 12 : 28, n = low ? 4 : 7, span = 1.62;
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    rows.push(Array.from({ length: seg + 1 }, (_, j) => {
      const u = j / seg * 2 - 1, a = u * span, au = Math.abs(u);
      const top = lerp(1.5665, 1.598, smooth(0.14, 0.34, au)) + 0.052 * smooth(0.55, 0.95, au);
      const bottom = 1.526 + 0.05 * smooth(0.45, 1, au);
      const y = lerp(top, bottom, t);
      const p = shape.point(a, y);
      const out = V(p.x, 0, p.z + 0.004).normalize();
      const edge = Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) * (1 - 0.8 * smooth(0.8, 1, au));
      let th = 0.001 + (big ? 0.017 : 0.0085) * edge + (j % 2 ? 0.0022 : 0) * edge;
      p.addScaledVector(out, th);
      p.y -= (big ? 0.022 : 0.006) * smooth(0.4, 1, t) * G(u / 0.5);
      return p;
    }));
  }
  // last rows close underneath, back into the throat
  rows.push(rows[n].map((p) => V(p.x * 0.6, p.y + 0.004 - (big ? 0.012 * G(p.x / 0.04) : 0), p.z * 0.55)));
  const mid = V(0, 1.60, -0.01);
  add(grid(rows, () => mid, { weight: H }), 0.92);
  if (big) {
    for (let i = 0; i < (low ? 3 : 7); i++) {
      const x = (i / (low ? 2 : 6) - 0.5) * 0.07, z = 0.09 - x * x * 8;
      add(strand([V(x, 1.542, z), V(x * 0.92, 1.505, z + 0.006), V(x * 0.7, 1.47 + Math.abs(x) * 0.5 + noise(i, 8) * 0.012, z - 0.004)], (t) => 0.014 * (1 - t * 0.85), { sides: low ? 4 : 5, steps: low ? 3 : 4, weight: H, flat: 0.7 }), 0.85 + noise(i, 6) * 0.3);
    }
  }
  if (style === 'braided') {
    const path = [V(0, 1.535, 0.085), V(0, 1.49, 0.105), V(0, 1.43, 0.132), V(0, 1.385, 0.142)];
    add(strand(path, (t) => (0.022 - 0.01 * t) * (low ? 1 : 0.76 + 0.4 * Math.abs(Math.sin(t * Math.PI * 7))), { sides: low ? 5 : 8, steps: low ? 6 : 15, weight: H, flat: 0.8 }));
    suit.add('metal', strand([V(0, 1.399, 0.139), V(0, 1.383, 0.142)], () => 0.0145, { sides: 8, steps: 2, weight: H }), '#b08a3e');
    add(strand([V(0, 1.385, 0.142), V(0, 1.352, 0.143)], (t) => 0.013 * (1 - t * 0.7), { sides: 5, steps: 3, weight: H }));
  }
}

// ---------------------------------------------------------------- body
function torso(suit, M, look, covers, low) {
  const top = 1.55, from = covers.torso ? 1.35 : 0.83;
  const marks = covers.torso ? [1.35, 1.39, 1.43, 1.46, 1.49, 1.52, 1.55]
    : [0.83, 0.87, 0.92, 0.97, 1.02, 1.065, 1.072, 1.12, 1.17, 1.23, 1.29, 1.34, 1.385, 1.392, 1.43, 1.46, 1.49, 1.52, 1.55];
  const ys = low ? marks.filter((y, i) => i % 2 === 0 || y === top) : marks;
  const rings = ys.map(M.torso);
  // the neck carries on up inside the head, so there is never a gap
  const n = M.torso(top);
  rings.push({ ...n, c: V(0, 1.595, -0.01), w: n.w * 0.94, f: n.f * 0.85, b: n.b * 0.94 });
  const g = tube(rings, { seg: low ? 12 : 22, weight: weights.torso(), capStart: from < 0.9 });
  const tone = col(look.skin), linen = col(LINEN), P = g.attributes.position, colors = [];
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i);
    const c = !covers.torso && y < 1.388 ? linen : tone;
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  suit.add('skin', g);
}

function limbs(suit, M, look, covers, low) {
  const tone = col(look.skin), linen = col(LINEN);
  for (const s of [1, -1]) {
    for (const [kind, cover, n, past] of [['arm', covers.arms, 13, 0.06], ['leg', covers.legs, 14, 0.04]]) {
      if (cover >= 0.999) continue;
      const t0 = Math.max(0, cover - past);
      const count = Math.max(2, Math.ceil((low ? n / 2 : n) * (1 - t0)));
      const ts = Array.from({ length: count + 1 }, (_, i) => lerp(t0, 1, i / count));
      const shorts = kind === 'leg' && t0 < 0.2;
      if (shorts) ts.push(0.22, 0.226), ts.sort((a, b) => a - b);
      const rings = ts.map((t) => M[kind](s, t));
      const seg = low ? 8 : kind === 'arm' ? 12 : 14;
      let dome = 0;
      if (kind === 'arm' && t0 === 0) { // round the shoulder off into the torso
        const r = rings[0], up = r.c.clone().sub(rings[1].c).normalize();
        const at = (d, k) => ({ ...r, c: r.c.clone().addScaledVector(up, d), w: r.w * k, f: r.f * k, b: r.b * k });
        rings.unshift(at(0.042, 0.3), at(0.03, 0.72));
        dome = 2;
      }
      const g = tube(rings, { seg, weight: weights[kind](M, s), capStart: t0 === 0 && !dome });
      if (dome) suit.add('skin', tube(rings.slice(0, 1), { seg, weight: weights[kind](M, s), capStart: true }), tone);
      if (shorts) {
        const colors = [];
        for (let i = 0; i < g.attributes.position.count; i++) {
          // ring vertices first, then the cap: it sits inside the shorts
          const ring = Math.floor(i / (seg + 1));
          const c = ring >= ts.length || ts[ring] < 0.223 ? linen : tone;
          colors.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        suit.add('skin', g);
      } else suit.add('skin', g, tone);
    }
  }
}

function hands(suit, M, look, low) {
  const tone = col(look.skin);
  const k = (M.female ? 0.89 : 1) * lerp(0.95, 1.08, M.build);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'L' : 'R';
    const H = M.joint[`hand${n}`], d = H.clone().sub(M.joint[`fore${n}`]).normalize();
    const ring = M.arm(s, 1), x = ring.x, z = ring.z;
    const inward = x.clone().multiplyScalar(-s); // the palm faces the body
    const p = (along, side = 0, curl = 0) => H.clone().addScaledVector(d, along * k).addScaledVector(z, side * k).addScaledVector(inward, curl * k);
    const w = weights.bone(`hand${n}`);
    const R = (along, thick, depth, curl = 0) => ({ c: p(along, 0, curl), x, z, w: thick * k, f: depth * k, b: depth * k });
    const wrist = { ...ring, w: ring.w * 0.96, f: ring.f, b: ring.b };
    const palm = [wrist, R(0.022, 0.017, 0.031), R(0.055, 0.0155, 0.039), R(0.085, 0.0125, 0.039, 0.003), R(0.095, 0.007, 0.033, 0.005)];
    suit.add('skin', tube(palm, { seg: low ? 8 : 10, weight: w, capEnd: true, shape: 2.6 }), tone);
    const finger = (path, r, sides, steps) => suit.add('skin', strand(path, (t) => r * k * (1 - 0.25 * t), { sides, steps, weight: w }), tone);
    if (low) suit.add('skin', tube([R(0.085, 0.011, 0.036, 0.003), R(0.125, 0.009, 0.033, 0.012), R(0.155, 0.006, 0.024, 0.028)], { seg: 8, weight: w, capEnd: true }), tone);
    else [[0.0285, 0.066], [0.0095, 0.076], [-0.0095, 0.072], [-0.028, 0.056]].forEach(([side, len]) => {
      finger([p(0.082, side, 0.003), p(0.082 + len * 0.42, side * 1.03, 0.008), p(0.082 + len * 0.74, side * 1.05, 0.019), p(0.082 + len * 0.94, side * 1.05, 0.034)], 0.0097, 5, 4);
    });
    finger([p(0.022, 0.022, 0.004), p(0.05, 0.047, 0.012), p(0.073, 0.052, 0.018), p(0.092, 0.051, 0.027)], 0.0125, low ? 4 : 6, low ? 3 : 4);
  }
}

function feet(suit, M, look, low) {
  const tone = col(look.skin);
  const k = (M.female ? 0.9 : 1) * lerp(0.96, 1.07, M.build), X = V(1, 0, 0), Y = V(0, 1, 0);
  for (const s of [1, -1]) {
    const n = s > 0 ? 'L' : 'R', a = M.joint[`foot${n}`], w = weights.bone(`foot${n}`);
    // z from the ankle, half width, centre height, up, down
    const R = ([z, hw, y, up, down]) => ({ c: V(a.x, y, a.z + z * k), x: X, z: Y, w: hw * k, f: up, b: down });
    const rings = [[-0.053, 0.022, 0.033, 0.026, 0.029], [-0.035, 0.034, 0.042, 0.048, 0.042], [0, 0.039, 0.052, 0.054, 0.052], [0.04, 0.040, 0.036, 0.037, 0.036], [0.085, 0.047, 0.025, 0.022, 0.025], [0.122, 0.048, 0.019, 0.015, 0.019]].map(R);
    suit.add('skin', tube(rings, { seg: low ? 8 : 12, weight: w, capStart: true, capEnd: true, shape: 2.4 }), tone);
    // five toes, big one on the inside
    [[-0.028, 0.0145, 0.172], [-0.006, 0.0100, 0.168], [0.011, 0.0095, 0.160], [0.027, 0.0090, 0.151], [0.041, 0.0085, 0.141]].forEach(([dx, r, end], i) => {
      if (low && i % 2) return;
      const x = a.x + s * dx * k, rr = (low ? r * 1.4 : r) * k;
      suit.add('skin', strand([V(x, rr, a.z + 0.112 * k), V(x, rr * 1.05, a.z + (end - 0.022) * k), V(x, rr * 0.85, a.z + end * k)], () => rr, { sides: low ? 4 : 5, steps: 3, weight: w }), tone, 0.98);
    });
  }
}

export function buildBody(suit, M, look, covers, { low = false } = {}) {
  torso(suit, M, look, covers, low);
  limbs(suit, M, look, covers, low);
  if (!covers.hands) hands(suit, M, look, low);
  if (!covers.feet) feet(suit, M, look, low);

  const F = FACES[look.face] || FACES.soft;
  const shape = headShape(M.female, F);
  const head = buildHead(shape, look, F, M.female, low);
  suit.add('skin', head.geo);
  face(suit, head, look, F, M.female, low);
  ears(suit, look, shape, low);
  marks(suit, head, look, low);
  hair(suit, M, shape, look, covers.hair, low);
  beard(suit, head, shape, look, low);
}
