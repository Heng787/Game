// The skeleton, the body measurements that skin and clothes are both built from, and the Suit
// that merges every piece into a few skinned meshes. Metres; y up; the character faces +z, so its
// left side is +x. Bind pose: standing, arms 20 degrees out from the body.
import * as THREE from '/vendor/three/three.module.js';
import { reflection } from '../world/hard.js';
import { RICH } from '../world/pbr.js';
import { METERS, fabrics } from './fabric.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const PARENT = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR',
  legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR',
  cloak1: 'chest', cloak2: 'cloak1', cloak3: 'cloak2',
};
export const BONES = Object.keys(PARENT);
const INDEX = Object.fromEntries(BONES.map((b, i) => [b, i]));

// y, half width, depth in front, depth behind, centre z
const TORSO = {
  male: [[0.83, 0.187, 0.099, 0.112, -0.004], [0.92, 0.184, 0.101, 0.117, -0.004], [1.02, 0.151, 0.094, 0.096, 0], [1.10, 0.144, 0.092, 0.086, 0], [1.21, 0.160, 0.106, 0.097, 0], [1.32, 0.182, 0.116, 0.108, -0.004], [1.40, 0.186, 0.098, 0.106, -0.008], [1.45, 0.150, 0.070, 0.088, -0.012], [1.49, 0.074, 0.056, 0.066, -0.014], [1.55, 0.057, 0.057, 0.058, -0.006]],
  female: [[0.83, 0.191, 0.100, 0.116, -0.004], [0.92, 0.188, 0.100, 0.127, -0.004], [1.02, 0.150, 0.089, 0.095, 0], [1.10, 0.122, 0.080, 0.077, 0], [1.21, 0.136, 0.098, 0.086, 0], [1.30, 0.150, 0.126, 0.092, -0.002], [1.39, 0.152, 0.088, 0.092, -0.008], [1.45, 0.124, 0.061, 0.077, -0.012], [1.49, 0.060, 0.047, 0.055, -0.014], [1.55, 0.046, 0.047, 0.049, -0.006]],
};
// t along the limb, half width, front, behind
const ARM = [[0, 0.050, 0.056, 0.056], [0.18, 0.052, 0.055, 0.054], [0.40, 0.045, 0.047, 0.046], [0.53, 0.040, 0.039, 0.042], [0.66, 0.043, 0.041, 0.041], [0.85, 0.032, 0.030, 0.030], [1, 0.029, 0.023, 0.023]];
const LEG = [[0, 0.090, 0.092, 0.100], [0.2, 0.086, 0.090, 0.090], [0.42, 0.063, 0.066, 0.064], [0.51, 0.056, 0.058, 0.055], [0.66, 0.056, 0.050, 0.068], [0.85, 0.042, 0.040, 0.047], [1, 0.037, 0.038, 0.040]];

function sample(table, v) {
  if (v <= table[0][0]) return table[0].slice(1);
  for (let i = 1; i < table.length; i++) {
    if (v <= table[i][0]) {
      // Catmull-Rom, so profiles are smooth curves instead of straight cones.
      const p0 = table[Math.max(0, i - 2)], p1 = table[i - 1], p2 = table[i], p3 = table[Math.min(table.length - 1, i + 1)];
      const t = (v - p1[0]) / (p2[0] - p1[0]);
      return p1.slice(1).map((_, k) => {
        const a = p0[k + 1], b = p1[k + 1], c = p2[k + 1], d = p3[k + 1];
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      });
    }
  }
  return table[table.length - 1].slice(1);
}

/**
 * Body measurements for a look (everything before the overall height scale).
 *   M.joint.<bone>            bind position of each joint
 *   M.torso(y)   0.83..1.55   -> ring at that height (hips up to the top of the neck)
 *   M.arm(side, t)  t 0..1    -> ring from shoulder to wrist; side is +1 (left) or -1 (right)
 *   M.leg(side, t)  t 0..1    -> ring from hip joint to ankle (knee is t = 0.5)
 * A ring is { c: centre, x: sideways axis, z: forward axis, w, f, b } with half width w and depths f (front), b (back).
 *   M.skull  the bare head fits inside this ellipsoid from the brow up: { c, rx, ry, rz }; chin at y 1.525, crown at y 1.765
 */
export function measure(look) {
  const female = look.body === 'female';
  const k = look.build;
  const wide = lerp(0.93, 1.17, k), deep = lerp(0.9, 1.25, k), limb = lerp(0.88, 1.2, k) * (female ? 0.86 : 1);
  const legs = lerp(0.9, 1.17, k) * (female ? 1.0 : 0.98);
  const belly = Math.max(0, k - 0.6) * 0.14;
  const sx = (female ? 0.162 : 0.196) * lerp(0.96, 1.1, k);
  const joint = {
    hips: V(0, 0.95, 0), spine: V(0, 1.06, 0), chest: V(0, 1.24, 0), neck: V(0, 1.485, -0.012), head: V(0, 1.56, 0),
    cloak1: V(0, 1.44, -0.11), cloak2: V(0, 1.02, -0.16), cloak3: V(0, 0.62, -0.19),
  };
  const a = 20 * Math.PI / 180, dir = V(Math.sin(a), -Math.cos(a), 0);
  for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
    const d = V(dir.x * s, dir.y, 0);
    joint[`arm${n}`] = V(s * sx, 1.398, -0.010);
    joint[`fore${n}`] = joint[`arm${n}`].clone().addScaledVector(d, female ? 0.268 : 0.285);
    joint[`hand${n}`] = joint[`fore${n}`].clone().addScaledVector(d, female ? 0.236 : 0.252);
    joint[`leg${n}`] = V(s * 0.093, 0.905, 0);
    joint[`shin${n}`] = V(s * 0.098, 0.49, 0.006);
    joint[`foot${n}`] = V(s * 0.098, 0.085, -0.012);
  }
  const side = (s) => (s > 0 ? 'L' : 'R');
  const X = V(1, 0, 0), Z = V(0, 0, 1);
  const chain = (p, q, r, t) => (t < 0.5 ? p.clone().lerp(q, t * 2) : q.clone().lerp(r, t * 2 - 1));
  const M = {
    look, female, build: k, joint,
    skull: { c: V(0, 1.665, 0.002), rx: 0.077, ry: 0.100, rz: 0.097 },
    torso(y) {
      const [w, f, b, z] = sample(TORSO[female ? 'female' : 'male'], y);
      const neck = smooth(1.43, 1.5, y), tum = belly * Math.exp(-(((y - 1.06) / 0.11) ** 2));
      return { c: V(0, y, z), x: X, z: Z, w: w * lerp(wide, lerp(0.96, 1.12, k), neck), f: f * lerp(deep, 1.02, neck) + tum, b: b * lerp(deep, 1.02, neck) };
    },
    arm(s, t) {
      const n = side(s), [w, f, b] = sample(ARM, t);
      const c = chain(joint[`arm${n}`], joint[`fore${n}`], joint[`hand${n}`], t);
      return { c, x: V(Math.cos(a), s * Math.sin(a), 0), z: Z, w: w * limb, f: f * limb, b: b * limb };
    },
    leg(s, t) {
      const n = side(s), [w, f, b] = sample(LEG, t);
      return { c: chain(joint[`leg${n}`], joint[`shin${n}`], joint[`foot${n}`], t), x: X, z: Z, w: w * legs, f: f * legs, b: b * legs };
    },
  };
  return M;
}

/** Grow a ring outward by d metres (clothes sit 6 to 12 mm outside the skin). Optional extra overrides. */
export const grow = (ring, d, extra) => ({ ...ring, w: ring.w + d, f: ring.f + d, b: ring.b + d, ...extra });

// ---------------------------------------------------------------- skin weights
/** Each returns a function (THREE.Vector3 bind position) -> [[bone, weight], ...]. */
export const weights = {
  bone: (name) => () => [[name, 1]],
  torso: () => (p) => {
    const y = p.y;
    if (y < 1.13) { const t = smooth(0.95, 1.13, y); return [['hips', 1 - t], ['spine', t]]; }
    if (y < 1.31) { const t = smooth(1.13, 1.31, y); return [['spine', 1 - t], ['chest', t]]; }
    if (y < 1.51) { const t = smooth(1.45, 1.51, y); return [['chest', 1 - t], ['neck', t]]; }
    const t = smooth(1.51, 1.57, y); return [['neck', 1 - t], ['head', t]];
  },
  arm: (M, s) => {
    const n = s > 0 ? 'L' : 'R', A = M.joint[`arm${n}`], E = M.joint[`fore${n}`], H = M.joint[`hand${n}`];
    const d = E.clone().sub(A).normalize(), e = E.distanceTo(A), h = e + H.distanceTo(E), q = V(0, 0, 0);
    return (p) => {
      const t = q.copy(p).sub(A).dot(d);
      if (t < e * 0.5) { const k = smooth(-0.06, 0.05, t); return [['chest', 1 - k], [`arm${n}`, k]]; }
      if (t < (e + h) / 2) { const k = smooth(e - 0.045, e + 0.045, t); return [[`arm${n}`, 1 - k], [`fore${n}`, k]]; }
      const k = smooth(h - 0.03, h + 0.025, t); return [[`fore${n}`, 1 - k], [`hand${n}`, k]];
    };
  },
  leg: (M, s) => {
    const n = s > 0 ? 'L' : 'R';
    return (p) => {
      if (p.y > 0.7) { const k = smooth(0.97, 0.83, p.y); return [['hips', 1 - k], [`leg${n}`, k]]; }
      if (p.y > 0.28) { const k = smooth(0.55, 0.43, p.y); return [[`leg${n}`, 1 - k], [`shin${n}`, k]]; }
      const k = smooth(0.115, 0.07, p.y); return [[`shin${n}`, 1 - k], [`foot${n}`, k]];
    };
  },
  /** Hanging cloth below the waist: tunic hems, dresses and robes that follow both legs softly. */
  skirt: () => (p) => {
    if (p.y > 0.95) return weights.torso()(p);
    const l = smooth(-0.08, 0.08, p.x), down = smooth(0.96, 0.8, p.y) * 0.97, low = smooth(0.52, 0.2, p.y) * 0.55;
    return [['hips', 1 - down], ['legL', l * down * (1 - low)], ['legR', (1 - l) * down * (1 - low)], [l > 0.5 ? 'shinL' : 'shinR', down * low]];
  },
  /** Cloaks and long loose hair down the back. */
  cloak: () => (p) => {
    if (p.y > 1.24) { const k = smooth(1.46, 1.3, p.y); return [['chest', 1 - k], ['cloak1', k]]; }
    if (p.y > 0.8) { const k = smooth(1.16, 0.88, p.y); return [['cloak1', 1 - k], ['cloak2', k]]; }
    const k = smooth(0.76, 0.48, p.y); return [['cloak2', 1 - k], ['cloak3', k]];
  },
};

const DETAIL = RICH && typeof document !== 'undefined'; // full PBR textures, on High

// ---------------------------------------------------------------- geometry
/**
 * Skin a tube over a list of rings. The heart of every body part and garment.
 * opts: seg (around, default 20), weight (from `weights`), capStart, capEnd (close the ends),
 *   shape (squareness: 2 is an ellipse, 2.6 boxier), from/to (angles in radians for an open sheet;
 *   0 = the +x side, PI/2 = front, PI = the -x side, 3PI/2 = back),
 *   bump(angle, ringIndex, ringCount) -> metres pushed outward (folds, muscles, bust, quilting).
 * Rings may run up or down; faces always point outward.
 */
export function tube(rings, opts = {}) {
  const { seg = 20, weight, capStart, capEnd, shape = 2.15, from = 0, to = Math.PI * 2, bump } = opts;
  const pos = [], uv = [], idx = [], n = rings.length, row = seg + 1;
  const p = V(0, 0, 0), prev = V(0, 0, 0);
  // On High the pattern runs straight at the front (or the middle of an open sheet) and slants least elsewhere.
  const zero = !DETAIL ? from : Math.abs(to - from - Math.PI * 2) < 1e-6 ? from + Math.PI / 2 : (from + to) / 2;
  let along = 0;
  rings.forEach((r, i) => {
    if (i) along += prev.distanceTo(r.c);
    prev.copy(r.c);
    const size = (r.w + (r.f + r.b) / 2) / 2;
    for (let j = 0; j <= seg; j++) {
      const a = from + (to - from) * j / seg, co = Math.cos(a), si = Math.sin(a);
      const e = 2 / (r.shape || shape);
      const cx = Math.sign(co) * Math.abs(co) ** e, sz = Math.sign(si) * Math.abs(si) ** e;
      const out = bump ? bump(a, i, n) : 0;
      p.copy(r.c).addScaledVector(r.x, cx * r.w + co * out).addScaledVector(r.z, sz * (si >= 0 ? r.f : r.b) + si * out);
      pos.push(p.x, p.y, p.z);
      uv.push((a - zero) * size, along);
    }
  });
  const axis = V(0, 0, 0).crossVectors(rings[0].z, rings[0].x);
  const up = rings[n - 1].c.clone().sub(rings[0].c).dot(axis) > 0;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * row + j, b = a + row;
    if (up) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const cap = (i, flip) => {
    const c = pos.length / 3, r = rings[i];
    pos.push(r.c.x, r.c.y, r.c.z); uv.push(0, 0);
    for (let j = 0; j <= seg; j++) { const q = (i * row + j) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); uv.push(pos[q], pos[q + 2]); }
    for (let j = 0; j < seg; j++) if (flip) idx.push(c, c + 2 + j, c + 1 + j); else idx.push(c, c + 1 + j, c + 2 + j);
  };
  if (capStart) cap(0, !up);
  if (capEnd) cap(n - 1, up);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (Math.abs(to - from - Math.PI * 2) < 1e-6) { // hide the seam
    const N = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      const a = i * row, b = a + seg;
      p.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
      N.setXYZ(a, p.x, p.y, p.z); N.setXYZ(b, p.x, p.y, p.z);
    }
  }
  return weight ? skin(g, weight) : g;
}

/** Attach skin weights to any geometry that is already in bind-pose position. */
export function skin(g, weight) {
  const P = g.attributes.position, si = [], sw = [], p = V(0, 0, 0);
  for (let i = 0; i < P.count; i++) {
    const w = weight(p.fromBufferAttribute(P, i)).filter((x) => x[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = w.reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) { si.push(w[k] ? INDEX[w[k][0]] : 0); sw.push(w[k] ? w[k][1] / total : 0); }
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

const _e = new THREE.Euler(), _q = new THREE.Quaternion();
export const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V(sx, sy, sz));

// ---------------------------------------------------------------- materials
function texture(draw, size = 128) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
  let s = 7;
  draw(g, size, () => { s = (s * 16807) % 2147483647; return s / 2147483647; });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const SCALE = DETAIL ? METERS : { cloth: 0.05, leather: 0.16, mail: 0.045, hair: 0.09, fur: 0.12 }; // metres per texture repeat
let shared = null;
/** Material keys: skin, cloth, leather, metal, mail, hair, fur, plain, eye. All tinted by vertex colour. */
export function materials() {
  if (shared) return shared;
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o });
  const both = THREE.DoubleSide;
  if (DETAIL) {
    const f = fabrics(), shiny = (envMapIntensity) => ({ side: both, envMap: reflection(), envMapIntensity });
    return shared = {
      skin: std(f.skin), cloth: std({ ...f.cloth, side: both }), leather: std({ ...f.leather, side: both }),
      metal: std({ ...f.metal, ...shiny(0.8) }), mail: std({ ...f.mail, ...shiny(0.6) }),
      hair: std({ ...f.hair, side: both }), fur: std({ ...f.fur, side: both }), plain: std(f.plain), eye: std({ roughness: 0.12 }),
    };
  }
  const maps = {
    cloth: texture((g, s) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#fff' : '#d6d6d6'; g.fillRect(x * s / 16, y * s / 16, s / 16, s / 16); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x * s / 16, y * s / 16, (x + y) % 2 ? 1 : s / 16, (x + y) % 2 ? s / 16 : 1); } }),
    leather: texture((g, s, r) => { for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.1})`; g.beginPath(); g.arc(r() * s, r() * s, 1 + r() * 4, 0, 7); g.fill(); } }),
    mail: texture((g, s) => { g.fillStyle = '#444'; g.fillRect(0, 0, s, s); g.lineWidth = s / 26; const n = 6, q = s / n; for (let y = -1; y <= n; y++) for (let x = -1; x <= n; x++) { g.strokeStyle = (y & 1) ? '#fff' : '#cfcfcf'; g.beginPath(); g.arc((x + ((y & 1) ? 0.5 : 0) + 0.5) * q, (y + 0.5) * q, q * 0.46, 0, 7); g.stroke(); } }),
    hair: texture((g, s, r) => { for (let i = 0; i < 260; i++) { const v = 120 + r() * 135 | 0; g.fillStyle = `rgba(${v},${v},${v},.7)`; g.fillRect(r() * s, 0, 1 + r() * 2, s); } }),
    fur: texture((g, s, r) => { g.fillStyle = '#aaa'; g.fillRect(0, 0, s, s); for (let i = 0; i < 1500; i++) { const v = 90 + r() * 165 | 0, x = r() * s, y = r() * s; g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 6, y + 5 + r() * 8); g.stroke(); } }),
  };
  shared = {
    skin: std({ roughness: 0.62 }),
    cloth: std({ map: maps.cloth, bumpMap: maps.cloth, bumpScale: 0.5, roughness: 0.96, side: both }),
    leather: std({ map: maps.leather, bumpMap: maps.leather, bumpScale: 0.8, roughness: 0.6, side: both }),
    metal: std({ roughness: 0.36, metalness: 0.8, side: both, envMap: reflection(), envMapIntensity: 0.8 }),
    mail: std({ map: maps.mail, bumpMap: maps.mail, bumpScale: 1.5, roughness: 0.5, metalness: 0.6, side: both, envMap: reflection(), envMapIntensity: 0.6 }),
    hair: std({ map: maps.hair, bumpMap: maps.hair, bumpScale: 0.8, roughness: 0.7, side: both }),
    fur: std({ map: maps.fur, bumpMap: maps.fur, bumpScale: 2, roughness: 1, side: both }),
    plain: std({ roughness: 0.85 }),
    eye: std({ roughness: 0.12 }),
  };
  return shared;
}

/** A copy with UVs in meters, projected along each triangle's main direction. Points are split where that direction changes. */
export function boxed(g) {
  const P = g.attributes.position, ix = g.index ? g.index.array : [...Array(P.count).keys()], seen = new Map(), from = [], uv = [], idx = [];
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(P, ix[i]); b.fromBufferAttribute(P, ix[i + 1]).sub(a); c.fromBufferAttribute(P, ix[i + 2]).sub(a); b.cross(c);
    const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z), side = x > y && x > z ? 0 : y > z ? 1 : 2;
    for (let j = i; j < i + 3; j++) {
      const v = ix[j], key = v * 3 + side;
      if (!seen.has(key)) { seen.set(key, from.length); from.push(v); uv.push(side ? P.getX(v) : P.getZ(v), side === 1 ? P.getZ(v) : P.getY(v)); }
      idx.push(seen.get(key));
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, { array, itemSize: n }] of Object.entries(g.attributes)) {
    const to = new array.constructor(from.length * n);
    from.forEach((v, i) => { for (let k = 0; k < n; k++) to[i * n + k] = array[v * n + k]; });
    out.setAttribute(name, new THREE.BufferAttribute(to, n));
  }
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

// ---------------------------------------------------------------- Suit
const _c = new THREE.Color();
/**
 * Collects pieces for one character.
 *   suit.add('cloth', tube(rings, { weight }), '#6b2a25')     skinned geometry in bind-pose position
 *   suit.rigid('metal', geometry, 'head', at(0, 1.7, 0.1), 0x888888)   a stiff piece fixed to one bone;
 *                                                              the matrix places it in bind-pose world space
 * `shade` (optional last argument) multiplies the colour, for example 0.7 for a darker trim. A geometry may carry
 * its own 'color' attribute, which multiplies too.
 */
export class Suit {
  constructor() { this.parts = {}; }
  add(material, g, color = 0xffffff, shade = 1) {
    if (!g.attributes.normal) g.computeVertexNormals();
    // Pieces from world/hard.js have no UVs, and three.js shapes have 0..1 ones: both get UVs in meters.
    if (DETAIL && material !== 'eye' && (!g.attributes.uv || (g.type !== 'BufferGeometry' && material !== 'hair' && material !== 'fur'))) g = boxed(g);
    const a = (this.parts[material] ||= { pos: [], nor: [], uv: [], col: [], si: [], sw: [], idx: [] });
    const base = a.pos.length / 3, P = g.attributes.position, count = P.count, own = g.attributes.color, worn = g.attributes.wear, light = material === 'metal' ? 0.5 : 0.2, k = 1 / (SCALE[material] || 1);
    if (!g.attributes.skinIndex) throw new Error(`Suit.add(${material}): geometry has no skin weights`);
    for (const [to, name] of [['pos', 'position'], ['nor', 'normal'], ['si', 'skinIndex'], ['sw', 'skinWeight']]) for (const v of g.attributes[name].array) a[to].push(v);
    _c.set(color).multiplyScalar(shade);
    for (let i = 0; i < count; i++) {
      a.uv.push(g.attributes.uv ? g.attributes.uv.getX(i) * k : 0, g.attributes.uv ? g.attributes.uv.getY(i) * k : 0);
      const w = worn ? 1 + worn.getX(i) * light : 1; // bevels from world/hard.js look worn bright
      a.col.push(_c.r * w * (own ? own.getX(i) : 1), _c.g * w * (own ? own.getY(i) : 1), _c.b * w * (own ? own.getZ(i) : 1));
    }
    if (g.index) for (const v of g.index.array) a.idx.push(base + v); else for (let i = 0; i < count; i++) a.idx.push(base + i);
    return this;
  }
  rigid(material, geometry, bone, matrix, color, shade) {
    const g = geometry.clone();
    if (matrix) {
      g.applyMatrix4(matrix);
      if (matrix.determinant() < 0) { // a mirrored piece: turn its faces the right way round
        if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      }
    }
    return this.add(material, skin(g, weights.bone(bone)), color, shade);
  }
  /** Returns { root, bones, meshes }. */
  build(M) {
    const bones = {};
    const list = BONES.map((name) => {
      const b = new THREE.Bone();
      b.name = name;
      const parent = PARENT[name];
      b.position.copy(M.joint[name]);
      if (parent) { b.position.sub(M.joint[parent]); bones[parent].add(b); }
      bones[name] = b;
      return b;
    });
    const root = new THREE.Group();
    root.add(bones.hips);
    root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(list);
    const mats = materials();
    const meshes = Object.entries(this.parts).map(([key, a]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(a.sw, 4));
      g.setIndex(a.idx);
      const mesh = new THREE.SkinnedMesh(g, mats[key]);
      mesh.name = key;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = new THREE.Sphere(V(0, 0.95, 0), 1.5); // roomy, so moving limbs are never culled
      root.add(mesh);
      return mesh;
    });
    this.parts = {};
    return { root, bones, meshes, skeleton };
  }
}
