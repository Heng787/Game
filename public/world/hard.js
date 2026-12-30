// Hard surface shapes: flat faces stay perfectly flat, and every edge has a bevel that catches the light.
// Used by the village and by the characters' armor. All shapes are non-indexed and centered on the origin.
// The extra attribute `wear` is 1 on bevels and 0 on flat faces: Batch (kit.js) paints worn edges a little lighter.
import * as THREE from '/vendor/three/three.module.js';

const PI = Math.PI;
class Shell {
  constructor() { this.pos = []; this.nor = []; this.wear = []; }
  /** A triangle that faces outward along its own normals, whatever order the corners come in. */
  tri(a, b, c, na, nb, nc, wear) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < 1e-16) return;
    if (x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
    this.pos.push(...a, ...b, ...c); this.nor.push(...na, ...nb, ...nc); this.wear.push(wear, wear, wear);
  }
  quad(a, b, c, d, na, nb, nc, nd, wear = 0) { this.tri(a, b, c, na, nb, nc, wear); this.tri(a, c, d, na, nc, nd, wear); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('wear', new THREE.Float32BufferAttribute(this.wear, 1));
    return g;
  }
}
/** A bevel that always fits: at most a third of the thinnest side. */
const fit = (e, ...sides) => Math.max(1e-5, Math.min(e, Math.min(...sides) * 0.33));

/** Box with beveled edges, 44 triangles. */
export function block(w, h, d, e = 0.02) {
  const s = new Shell(), H = [w / 2, h / 2, d / 2], c = fit(e, w, h, d), S = [-1, 1];
  // the corner (sx, sy, sz) as seen from the face along `axis`
  const at = (axis, g) => g.map((v, i) => v * (H[i] - (i === axis ? 0 : c)));
  const N = (axis, sign) => [0, 1, 2].map((i) => (i === axis ? sign : 0));
  const sign = (a, x, b, y, k, z) => { const g = [0, 0, 0]; g[a] = x; g[b] = y; g[k] = z; return g; };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, k = (a + 2) % 3;
    for (const x of S) { // face
      const n = N(a, x);
      s.quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([y, z]) => at(a, sign(a, x, b, y, k, z))), n, n, n, n);
      for (const y of S) { // the edge between this face and the next
        const m = N(b, y), g0 = sign(a, x, b, y, k, -1), g1 = sign(a, x, b, y, k, 1);
        s.quad(at(a, g0), at(a, g1), at(b, g1), at(b, g0), n, n, m, m, 1);
      }
    }
  }
  for (const x of S) for (const y of S) for (const z of S) s.tri(at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z]), N(0, x), N(1, y), N(2, z), 1);
  return s.geo();
}

/**
 * Turned shape with crisp steps: `profile` is [[radius, y], ...] from bottom to top. Each band is flat along its height,
 * and every corner between two bands gets a bevel. Closed at the ends unless the radius there is 0.
 */
export function turned(profile, sides = 16, e = 0.01, { faceted = false } = {}) {
  const P = [[0, profile[0][1]], ...profile.filter(([r]) => r > 1e-6), [0, profile[profile.length - 1][1]]];
  const pts = P.filter((p, i) => !i || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 1e-6);
  const seg = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy);
    seg.push({ a: pts[i], b: pts[i + 1], d: [dx / l, dy / l], n: [dy / l, -dx / l], l });
  }
  const line = []; // [r, y, nr, ny, wear of the strip that ends here]
  seg.forEach((q, i) => {
    const c0 = i ? Math.min(e, q.l * 0.33, seg[i - 1].l * 0.33) : 0, c1 = i + 1 < seg.length ? Math.min(e, q.l * 0.33, seg[i + 1].l * 0.33) : 0;
    line.push([q.a[0] + q.d[0] * c0, q.a[1] + q.d[1] * c0, ...q.n, 1], [q.b[0] - q.d[0] * c1, q.b[1] - q.d[1] * c1, ...q.n, 0]);
  });
  const s = new Shell();
  for (let j = 0; j < sides; j++) {
    const a0 = (j / sides) * 2 * PI, a1 = ((j + 1) / sides) * 2 * PI, am = (a0 + a1) / 2;
    const p = (a, [r, y]) => [Math.sin(a) * r, y, Math.cos(a) * r], n = (a, q) => { const t = faceted ? am : a; return [Math.sin(t) * q[2], q[3], Math.cos(t) * q[2]]; };
    for (let i = 0; i + 1 < line.length; i++) {
      const A = line[i], B = line[i + 1];
      s.quad(p(a0, A), p(a1, A), p(a1, B), p(a0, B), n(a0, A), n(a1, A), n(a1, B), n(a0, B), B[4]);
    }
  }
  return s.geo();
}
/** Cylinder with beveled rims. */
export const drum = (rTop, rBottom, h, sides = 16, e = 0.015) => turned([[rBottom, -h / 2], [rTop, h / 2]], sides, fit(e, h, 2 * Math.max(rTop, rBottom)));

/**
 * Flat plate cut from an outline [[x, y], ...] (any simple shape, holes: more outlines), `depth` thick along z,
 * beveled round every edge. For hinges, brackets, blades, armor plates, signs.
 */
export function plate(outline, depth, e = 0.006, holes = []) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  holes.forEach((h) => shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
  const c = fit(e, depth);
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelOffset: -c, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -(depth - 2 * c) / 2);
  const p = g.attributes.position, n = g.attributes.normal, wear = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 3) {
    const slant = Math.abs(n.getZ(i));
    if (slant > 0.02 && slant < 0.98) wear[i] = wear[i + 1] = wear[i + 2] = 1;
  }
  g.setAttribute('wear', new THREE.BufferAttribute(wear, 1));
  g.deleteAttribute('uv');
  return g;
}

/** Round rivet head on a surface: sits at y = 0 and points along +y. */
export const rivet = (r = 0.012, sides = 8) => turned([[r, 0], [r * 0.94, r * 0.32], [r * 0.55, r * 0.66]], sides, r * 0.12);
/** Six-sided bolt head on a washer: sits at y = 0 and points along +y. */
export const bolt = (r = 0.02) => turned([[r * 1.35, 0], [r * 1.35, r * 0.18], [r, r * 0.181], [r, r * 0.75]], 6, r * 0.1, { faceted: true });
/** Square nail head, as on old doors. Points along +y. */
export const nail = (r = 0.014) => turned([[r, 0], [r, r * 0.3], [r * 0.25, r * 0.75]], 4, r * 0.08, { faceted: true });
/** Forged strap along +x from the origin, with a spear-shaped tip: for hinges and chests. Lies in the xy plane. */
export function strap(length, width = 0.07, depth = 0.014, e = 0.004) {
  const w = width / 2, t = Math.min(length * 0.4, width * 2);
  return plate([[0, -w], [length - t, -w * 0.72], [length - t * 0.8, -w * 0.5], [length - t * 0.45, -w * 1.15], [length, 0], [length - t * 0.45, w * 1.15], [length - t * 0.8, w * 0.5], [length - t, w * 0.72], [0, w]], depth, e);
}

let sky = null;
/** A soft painted sky for metal to reflect, so steel and iron read as metal. Shared by every metal material. */
export function reflection() {
  if (sky) return sky;
  const W = 64, H = 32, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // row 0 is straight down
    const v = y / (H - 1), u = x / W, i = (y * W + x) * 4;
    const ground = [58, 50, 42], low = [214, 204, 188], high = [96, 122, 158];
    const t = v < 0.5 ? Math.max(0, (v - 0.4) / 0.1) : 1, k = v > 0.5 ? Math.min(1, (v - 0.5) / 0.35) : 0;
    const window = v > 0.56 && v < 0.82 && (Math.abs(u - 0.3) < 0.05 || Math.abs(u - 0.72) < 0.09) ? 1.7 : 1; // two bright patches give moving highlights
    for (let n = 0; n < 3; n++) d[i + n] = Math.min(255, (ground[n] * (1 - t) + (low[n] * (1 - k) + high[n] * k) * t) * window);
    d[i + 3] = 255;
  }
  sky = new THREE.DataTexture(d, W, H);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.SRGBColorSpace;
  sky.magFilter = sky.minFilter = THREE.LinearFilter;
  sky.wrapS = THREE.RepeatWrapping;
  sky.needsUpdate = true;
  return sky;
}
