// The werewolf, and the change from a person into one. Same bone names and bind directions as an avatar,
// so a pose made for a person also works on the wolf. Metres; feet at y = 0, facing +z.
// Everything is one skinned mesh with one material: fur tufts, claws, eyes and torn clothes together.
import * as THREE from '/vendor/three/three.module.js';
import { BONES, lerp, smooth, measure, tube, weights, materials } from './rig.js';
import { RICH } from '../world/pbr.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PI = Math.PI, TAU = PI * 2, FRONT = PI / 2, BACK = PI * 1.5;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const _v = V(0, 0, 0), _q = new THREE.Quaternion();
const AMBER = '#ff8a10';
const PARENT = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR',
  legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR',
  cloak1: 'chest', cloak2: 'cloak1', cloak3: 'cloak2',
  jaw: 'head', tail1: 'hips', tail2: 'tail1', // only the wolf has these
};
const NAMES = [...BONES, 'jaw', 'tail1', 'tail2'];
const INDEX = Object.fromEntries(NAMES.map((b, i) => [b, i]));

function wolfJoints() {
  const J = {
    hips: V(0, 1.04, -0.01), spine: V(0, 1.16, 0), chest: V(0, 1.34, 0.01), neck: V(0, 1.62, 0.05), head: V(0, 1.74, 0.13),
    cloak1: V(0, 1.56, -0.13), cloak2: V(0, 1.12, -0.18), cloak3: V(0, 0.7, -0.2),
    jaw: V(0, 1.775, 0.235), tail1: V(0, 1.03, -0.13), tail2: V(0, 0.80, -0.36),
  };
  for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
    J[`arm${n}`] = V(s * 0.290, 1.50, 0.02);
    J[`fore${n}`] = V(s * 0.403, 1.19, -0.02);
    J[`hand${n}`] = V(s * 0.510, 0.895, 0.03);
    J[`leg${n}`] = V(s * 0.112, 0.98, -0.01);
    J[`shin${n}`] = V(s * 0.152, 0.63, 0.115);
    J[`foot${n}`] = V(s * 0.150, 0.275, -0.125);
  }
  return J;
}

/** A smooth body part swept through keys [x, y, z, half width, front depth, back depth]; `front` is its forward side. */
function sweep(keys, front = Z) {
  const n = keys.length - 1;
  const key = (t) => {
    const u = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(u), k = u - i;
    const p0 = keys[Math.max(0, i - 1)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(n, i + 2)];
    return p1.map((b, q) => { const a = p0[q], c = p2[q], d = p3[q]; return 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k); });
  };
  const ring = (t, grow = 0) => {
    const k = key(t), a = key(Math.max(0, t - 0.03)), b = key(Math.min(1, t + 0.03));
    const along = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const z = front.clone().addScaledVector(along, -front.dot(along)).normalize();
    const x = V(0, 0, 0).crossVectors(along, z); if (x.x < 0) x.negate();
    return { c: V(k[0], k[1], k[2]), x, z, along, w: Math.max(0.001, k[3] + grow), f: Math.max(0.001, k[4] + grow), b: Math.max(0.001, k[5] + grow) };
  };
  return {
    ring,
    rings: (m, grow = 0, t0 = 0, t1 = 1) => Array.from({ length: m + 1 }, (_, i) => ring(lerp(t0, t1, i / m), grow)),
    point(t, a, grow = 0) {
      const r = ring(t, grow), c = Math.cos(a), s = Math.sin(a), d = s >= 0 ? r.f : r.b;
      return { p: r.c.clone().addScaledVector(r.x, c * r.w).addScaledVector(r.z, s * d), n: r.x.clone().multiplyScalar(c / r.w).addScaledVector(r.z, s / d).normalize(), along: r.along, c: r.c };
    },
  };
}

// ---------------------------------------------------------------- one mesh for everything
class Pelt {
  constructor() { this.a = { position: [], normal: [], uv: [], color: [], aBase: [], aFx: [], skinIndex: [], skinWeight: [] }; this.idx = []; this.seed = 11; }
  rand() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  get count() { return this.a.position.length / 3; }
  vert(p, n, u, v, c, base, fx, w) {
    const a = this.a;
    a.position.push(p.x, p.y, p.z); a.normal.push(n.x, n.y, n.z); a.uv.push(u, v); a.color.push(c.r, c.g, c.b);
    a.aBase.push(base.x, base.y, base.z); a.aFx.push(fx[0], fx[1], fx[2], fx[3]);
    a.skinIndex.push(...w.i); a.skinWeight.push(...w.w);
  }
  pack(list) {
    const l = list.filter((x) => x[1] > 0.002).sort((a, b) => b[1] - a[1]).slice(0, 4), total = l.reduce((s, x) => s + x[1], 0) || 1;
    return { i: [0, 1, 2, 3].map((k) => (l[k] ? INDEX[l[k][0]] : 0)), w: [0, 1, 2, 3].map((k) => (l[k] ? l[k][1] / total : 0)) };
  }
  /** fx = [glow, fur texture, gloss, tuft]; color is a Color or (point, normal) -> Color; base(point, i) is where a point starts before it grows. */
  geo(g, weight, color, { fx = [0, 0, 0, 0], base, matrix } = {}) {
    if (matrix) g.applyMatrix4(matrix);
    const at = this.count, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, p = V(0, 0, 0), n = V(0, 0, 0);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
      this.vert(p, n, U ? U.getX(i) / 0.17 : 0, U ? U.getY(i) / 0.17 : 0, typeof color === 'function' ? color(p, n) : color, base ? base(p, i) : p, fx, this.pack(weight(p)));
    }
    if (g.index) for (const v of g.index.array) this.idx.push(at + v); else for (let i = 0; i < P.count; i++) this.idx.push(at + i);
    g.dispose();
  }
  /** A swept part; before the change it starts at `slim` of its thickness. */
  part(S, m, seg, weight, color, { fx = [0, 1, 0, 0], slim = 0.7, grow = 0, t0 = 0, t1 = 1, edit, base, ...opts } = {}) {
    const rings = S.rings(m, grow, t0, t1), g = tube(rings, { seg, ...opts });
    const row = seg + 1, last = rings.length;
    if (edit) { const P = g.attributes.position, p = V(0, 0, 0); for (let i = 0; i < last * row; i++) { p.fromBufferAttribute(P, i); edit(p, Math.floor(i / row), i % row, rings); P.setXYZ(i, p.x, p.y, p.z); } g.computeVertexNormals(); }
    this.geo(g, weight, color, { fx, base: base || ((p, i) => { const r = rings[Math.min(last - 1, Math.floor(i / row))]; return r.c.clone().lerp(p, slim); }) });
  }
  /** One lock of fur: a few thin ridged spikes fanned out from one root, the middle one longest. */
  tuft(p, n, dir, len, wide, root, tip, weight, lift, low, base) {
    const side = V(0, 0, 0).crossVectors(dir, n).normalize(), w = this.pack(weight(p)), start = base ? base(p) : p.clone().addScaledVector(n, -0.03);
    const fx = [0, 0, 0, 1], put = (q, s, c, up) => this.vert(q, n.clone().addScaledVector(side, s).addScaledVector(dir, up).normalize(), 0, 0, c, start, fx, w);
    const mean = root.clone().lerp(tip, 0.35), flip = this.rand() < 0.5 ? 1 : -1;
    for (const [fan, long, high, r] of low ? [[-0.35, 1, 1, 0.8], [0.6, 0.72, 0.8, 0.7]] : [[-0.1, 1, 1, 0.62], [-1.15, 0.74, 0.7, 0.55], [1.05, 0.62, 1.35, 0.55]]) {
      const at = this.count, f = fan * flip, foot = p.clone().addScaledVector(side, f * wide * 0.55).addScaledVector(n, -0.012), k = long * (0.88 + this.rand() * 0.24);
      put(foot.clone().addScaledVector(side, -r * wide), -0.6 + f * 0.2, root, 0); put(foot.clone().addScaledVector(n, wide * 0.55 + len * lift * 0.35).addScaledVector(dir, len * 0.12), f * 0.2, mean, 0); put(foot.clone().addScaledVector(side, r * wide), 0.6 + f * 0.2, root, 0);
      put(p.clone().addScaledVector(dir, len * k).addScaledVector(side, f * (wide * 0.9 + len * 0.1)).addScaledVector(n, len * lift * high * 1.1), 0, tip, 0.35);
      this.idx.push(at, at + 1, at + 3, at + 1, at + 2, at + 3);
    }
  }
  /** Scatter tufts over a swept part. len(t, a) in metres, 0 for none. way: +1 along the sweep, -1 against it. */
  fur(S, rows, cols, weight, colors, len, { t0 = 0, t1 = 1, way = 1, lift = 0.28, wide = 0.26, low, base, flow } = {}) {
    if (low) { rows = Math.max(2, Math.round(rows * 0.72)); cols = Math.max(4, Math.round(cols * 0.72)); wide *= 1.35; }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const t = lerp(t0, t1, (i + 0.5 + (this.rand() - 0.5) * 0.7) / rows), a = TAU * (j + (i % 2) * 0.5 + (this.rand() - 0.5) * 0.6) / cols;
      const r1 = this.rand(), r2 = this.rand(), l = len(t, ((a % TAU) + TAU) % TAU) * (0.8 + r1 * 0.6);
      if (l < 0.012) continue;
      const q = S.point(t, a), dir = q.along.clone().multiplyScalar(way);
      if (flow) dir.add(flow(q.p, q.n));
      dir.addScaledVector(S.ring(t).x, (r2 - 0.5) * 0.6).addScaledVector(q.n, -dir.dot(q.n)).normalize();
      const [root, tip] = colors(q.p, q.n), k = 0.82 + r2 * 0.36;
      this.tuft(q.p, q.n, dir, l, Math.max(0.012, l * wide), root.clone().multiplyScalar(k), tip.clone().multiplyScalar(k), weight, lift, low, base);
    }
  }
  build(material, J) {
    const g = new THREE.BufferGeometry(), size = { uv: 2, aFx: 4, skinWeight: 4 };
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, k === 'skinIndex' ? new THREE.Uint16BufferAttribute(v, 4) : new THREE.Float32BufferAttribute(v, size[k] || 3));
    g.setIndex(this.idx);
    const bones = {}, list = NAMES.map((name) => {
      const b = new THREE.Bone(), up = PARENT[name];
      b.name = name; b.position.copy(J[name]);
      if (up) { b.position.sub(J[up]); bones[up].add(b); }
      return (bones[name] = b);
    });
    const body = new THREE.Group(); body.add(bones.hips); body.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(list), mesh = new THREE.SkinnedMesh(g, material);
    mesh.name = 'wolf'; mesh.castShadow = mesh.receiveShadow = true;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(V(0, 1.1, 0), 2.6);
    body.add(mesh);
    return { body, bones, mesh, skeleton };
  }
}

// ---------------------------------------------------------------- the body
function model(look, low) {
  const o = new Pelt(), J = wolfJoints(), hi = !low, q = (a, b) => (low ? b : a);
  const big = lerp(0.93, 1.1, look.build) * (look.body === 'female' ? 0.94 : 1);
  // Fur takes the person's hair colour, but never so dark that the shape is lost at night.
  const hair = new THREE.Color(look.hairColor), hsl = {}; hair.getHSL(hsl, THREE.SRGBColorSpace);
  hair.setHSL(hsl.h, hsl.s * 0.62, Math.min(0.66, Math.max(0.29, hsl.l * 0.8 + 0.13)), THREE.SRGBColorSpace);
  const dark = hair.clone().multiplyScalar(0.5), pale = hair.clone().lerp(new THREE.Color('#cbbfae'), 0.42), tipc = hair.clone().lerp(new THREE.Color('#d8d2c8'), 0.2);
  const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k), black = C('#141012'), claw = C('#2b2422'), bone = C('#efe6cf'), hide = hair.clone().multiplyScalar(0.3).lerp(C('#2a2224'), 0.5);
  const legs = C(look.legsColor), top = C(look.topColor), gown = ['dress', 'gown', 'robe'].includes(look.top) || look.legs === 'skirt';
  const robe = ['dress', 'gown', 'robe'].includes(look.top);
  const K = (rows) => rows.map((r) => [r[0], r[1], r[2], r[3] * big, r[4] * big, r[5] * big]);

  const step = (list) => (p) => { // blends along the height: [bone, from y, to y next bone]
    let i = 0; while (i < list.length - 1 && p.y > list[i][2]) i++;
    if (i === list.length - 1) return [[list[i][0], 1]];
    const k = smooth(list[i][1], list[i][2], p.y); return [[list[i][0], 1 - k], [list[i + 1][0], k]];
  };
  const wTorso = step([['hips', 1.06, 1.22], ['spine', 1.24, 1.42], ['chest', 1.57, 1.68], ['neck', 1.72, 1.80], ['head', 9, 9]]);
  const only = (b) => () => [[b, 1]];

  // torso: narrow waist, huge chest, neck reaching forward
  const torso = sweep(K([[0, 0.90, -0.02, 0.10, 0.09, 0.10], [0, 0.99, -0.02, 0.165, 0.12, 0.14], [0, 1.10, -0.01, 0.158, 0.112, 0.12], [0, 1.21, 0.005, 0.152, 0.115, 0.115], [0, 1.33, 0.02, 0.218, 0.155, 0.15],
    [0, 1.45, 0.025, 0.278, 0.185, 0.195], [0, 1.55, 0.02, 0.272, 0.155, 0.215], [0, 1.635, 0.035, 0.175, 0.115, 0.165], [0, 1.72, 0.085, 0.125, 0.105, 0.125], [0, 1.80, 0.14, 0.10, 0.09, 0.10]]));
  const belly = (p, n) => smooth(0.25, 0.9, n.z) * smooth(0.17, 0.05, Math.abs(p.x));
  const coat = (p, n) => { const b = belly(p, n); return [dark.clone().lerp(hair, 0.35 + 0.35 * b), tipc.clone().lerp(pale, b)]; };
  const skinFur = (p, n) => hair.clone().multiplyScalar(0.72).lerp(pale, 0.6 * belly(p, n));
  o.part(torso, q(16, 10), q(18, 12), wTorso, skinFur, { slim: 0.68, capStart: true });
  // coat on the torso, longest over the shoulders and round the neck (the mane)
  const down = () => V(0, -0.2, 0);
  o.fur(torso, q(9, 8), q(17, 15), wTorso, coat, (t, a) => 0.085 + 0.03 * smooth(0.45, 0.6, t), { t0: 0.24, t1: 0.66, way: -1, lift: 0.17, low, flow: down });
  o.fur(torso, q(8, 7), q(20, 17), wTorso, coat, (t, a) => (0.15 + 0.06 * Math.max(0, -Math.sin(a))), { t0: 0.62, t1: 0.93, way: -1, lift: 0.32, wide: 0.2, low, flow: (p, n) => V(n.x * 0.5, -0.3, -0.35) });

  for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
    const A = J[`arm${n}`], E = J[`fore${n}`], H = J[`hand${n}`];
    // ---- arm
    const mid = (a, b, k) => a.clone().lerp(b, k), row = (p, w, f, b) => [p.x, p.y, p.z, w, f, b];
    const arm = sweep(K([row(A.clone().add(V(-s * 0.07, 0.03, 0)), 0.085, 0.10, 0.10), row(A.clone().add(V(s * 0.012, -0.01, 0)), 0.105, 0.112, 0.112), row(mid(A, E, 0.4), 0.082, 0.088, 0.08), row(mid(A, E, 0.75), 0.062, 0.066, 0.064), row(E, 0.056, 0.054, 0.062),
      row(mid(E, H, 0.28), 0.066, 0.064, 0.066), row(mid(E, H, 0.7), 0.05, 0.046, 0.048), row(H, 0.043, 0.036, 0.036)]));
    const wArm = weights.arm({ joint: J }, s);
    const armC = (p, nn) => [dark.clone().lerp(hair, 0.35), tipc];
    o.part(arm, q(14, 9), q(11, 8), wArm, hair.clone().multiplyScalar(0.7), { slim: 0.6, capStart: true });
    const outer = (a) => 0.5 + 0.5 * Math.cos(a - (s > 0 ? -0.6 : PI + 0.6)); // back and outside of the arm
    o.fur(arm, q(6, 5), q(10, 8), wArm, armC, (t, a) => (s > 0 && t > 0.05 && t < 0.35 ? 0 : 0.08 + 0.055 * outer(a)), { t0: 0.11, t1: 0.5, lift: 0.2, low });
    o.fur(arm, 2, q(11, 9), wArm, armC, () => 0.12, { t0: 0.01, t1: 0.11, lift: 0.16, low });
    o.fur(arm, q(6, 5), q(9, 7), wArm, armC, (t, a) => 0.055 + 0.075 * outer(a), { t0: 0.52, t1: 0.97, lift: 0.24, low });
    // ---- hand: broad palm, four long hooked fingers
    const wHand = only(`hand${n}`), dir = H.clone().sub(E).normalize(), aside = V(0, 0, 0).crossVectors(dir, Z).normalize(); // aside is roughly +-x
    const palmN = aside.x * s > 0 ? aside.clone().negate() : aside.clone(); // palms face the body
    const hb = (p) => H.clone().lerp(p, 0.6);
    const palm = sweep([row(H.clone().addScaledVector(dir, -0.01), 0.036, 0.04, 0.04), row(H.clone().addScaledVector(dir, 0.05), 0.036, 0.064, 0.06), row(H.clone().addScaledVector(dir, 0.105), 0.03, 0.068, 0.062), row(H.clone().addScaledVector(dir, 0.13), 0.012, 0.045, 0.045)]);
    o.part(palm, q(5, 3), q(10, 7), wHand, hide, { fx: [0, 0.3, 0.2, 0], base: hb, capEnd: true });
    const finger = (z, spread, long, thumb) => {
      const st = H.clone().addScaledVector(dir, thumb ? 0.03 : 0.10).add(V(0, 0, z));
      const d1 = dir.clone().multiplyScalar(thumb ? 0.55 : 1).addScaledVector(Z, spread).addScaledVector(palmN, -0.12).normalize();
      const d2 = dir.clone().multiplyScalar(thumb ? 0.9 : 1).addScaledVector(Z, spread * 0.8).addScaledVector(palmN, 0.45).normalize();
      const k = st.clone().addScaledVector(d1, long * 0.52), e = k.clone().addScaledVector(d2, long * 0.48), d3 = d2.clone().addScaledVector(palmN, 0.55).normalize();
      const f = sweep([row(st, 0.019, 0.020, 0.020), row(mid(st, k, 0.6), 0.016, 0.017, 0.017), row(k, 0.019, 0.019, 0.019), row(e, 0.013, 0.014, 0.014)], V(0.02, 0.05, 1).normalize());
      o.part(f, q(5, 3), q(6, 4), wHand, hide, { fx: [0, 0.2, 0.25, 0], base: hb, capEnd: true });
      const c = sweep([row(e.clone().addScaledVector(d2, -0.012), 0.0125, 0.0135, 0.0135), row(e.clone().addScaledVector(d2, 0.035), 0.0095, 0.010, 0.010), row(e.clone().addScaledVector(d2, 0.045).addScaledVector(d3, 0.04), 0.001, 0.001, 0.001)]);
      o.part(c, q(3, 2), q(5, 4), wHand, claw, { fx: [0, 0, 0.75, 0], base: () => hb(e) });
    };
    finger(0.044, 0.24, 0.135); finger(0.014, 0.07, 0.15); finger(-0.018, -0.08, 0.145); finger(-0.045, -0.24, 0.125); finger(0.055, 0.7, 0.10, true);

    // ---- leg: thigh forward, hock back, walking on the toes
    const L = J[`leg${n}`], N = J[`shin${n}`], F = J[`foot${n}`], ball = V(F.x + s * 0.006, 0.048, -0.02);
    const leg = sweep(K([row(L.clone().add(V(-s * 0.02, 0.05, 0)), 0.085, 0.10, 0.115), row(mid(L, N, 0.25), 0.105, 0.12, 0.135), row(mid(L, N, 0.65), 0.086, 0.096, 0.105), row(N, 0.062, 0.062, 0.072), row(mid(N, F, 0.3), 0.06, 0.055, 0.072), row(mid(N, F, 0.72), 0.04, 0.04, 0.044), row(F, 0.041, 0.042, 0.046), row(mid(F, ball, 0.55), 0.037, 0.037, 0.036), row(ball, 0.05, 0.05, 0.03)]));
    const wLeg = (p) => {
      if (p.y > 0.8) { const k = smooth(1.05, 0.90, p.y); return [['hips', 1 - k], [`leg${n}`, k]]; }
      if (p.y > 0.42) { const k = smooth(0.70, 0.56, p.y); return [[`leg${n}`, 1 - k], [`shin${n}`, k]]; }
      const k = smooth(0.32, 0.23, p.y); return [[`shin${n}`, 1 - k], [`foot${n}`, k]];
    };
    o.part(leg, q(17, 11), q(11, 8), wLeg, hair.clone().multiplyScalar(0.7), { slim: 0.62, capEnd: true });
    const calf = (a) => 0.5 + 0.5 * Math.cos(a - BACK);
    o.fur(leg, q(6, 5), q(11, 8), wLeg, armC, (t, a) => 0.07 + 0.06 * calf(a), { t0: 0.29, t1: 0.68, lift: 0.2, low });
    o.fur(leg, q(3, 3), q(8, 6), wLeg, armC, (t, a) => 0.045 + 0.055 * calf(a), { t0: 0.7, t1: 0.95, lift: 0.22, low });
    const wFoot = only(`foot${n}`), fb = (p) => V(lerp(F.x, p.x, 0.7), p.y, lerp(-0.02, p.z, 0.75));
    for (const [x, spread, long] of [[-0.05, -0.16, 0.115], [-0.017, -0.05, 0.14], [0.018, 0.05, 0.14], [0.05, 0.16, 0.115]]) {
      const b = V(ball.x + x * 0.7, 0.045, -0.035), e = V(ball.x + x + spread * long * 0.8, 0.026, -0.02 + long), m = mid(b, e, 0.6); m.y = 0.052;
      const toe = sweep([row(b, 0.024, 0.03, 0.034), row(m, 0.026, 0.026, 0.03), row(e, 0.017, 0.016, 0.02)], Y);
      o.part(toe, q(5, 3), q(7, 5), wFoot, hide, { fx: [0, 0.5, 0.1, 0], base: fb, capEnd: true });
      const c = sweep([row(e.clone().add(V(0, 0.006, -0.012)), 0.012, 0.012, 0.012), row(e.clone().add(V(spread * 0.03, 0.008, 0.03)), 0.0085, 0.009, 0.009), row(e.clone().add(V(spread * 0.06, -0.018, 0.065)), 0.001, 0.001, 0.001)], Y);
      o.part(c, q(3, 2), q(5, 4), wFoot, claw, { fx: [0, 0, 0.75, 0], base: () => fb(e) });
    }

    // ---- what is left of the trousers: ends in rags at the knee
    {
      const seg = q(18, 12), tear = Array.from({ length: seg + 1 }, (_, i) => (i % 2 ? 0.075 : -0.012) * (0.5 + o.rand())); tear[seg] = tear[0];
      o.part(leg, q(8, 5), seg, wLeg, (p) => (gown ? top : legs).clone().multiplyScalar(0.72 + 0.28 * smooth(0.62, 0.82, p.y)), { fx: [0, 0.25, 0, 0], slim: 0.8, grow: 0.022, t0: 0.0, t1: s > 0 ? 0.36 : 0.29,
        edit: (p, i, j, R) => { const r = R[i], fold = Math.sin(j * 2.1 + i) * 0.005; p.addScaledVector(p.clone().sub(r.c).normalize(), fold + (i === R.length - 1 ? 0.012 : 0)); if (i === R.length - 1) p.addScaledVector(r.along, tear[j]); } });
    }
    // ---- one torn sleeve is left
    if (s > 0) {
      const seg = q(14, 10), tear = Array.from({ length: seg + 1 }, (_, i) => (i % 2 ? 0.06 : -0.015) * (0.5 + o.rand())); tear[seg] = tear[0];
      o.part(arm, 4, seg, wArm, (p) => top.clone().multiplyScalar(0.85), { fx: [0, 0.25, 0, 0], slim: 0.8, grow: 0.022, t0: 0.12, t1: 0.36,
        edit: (p, i, j, R) => { const r = R[i]; p.addScaledVector(p.clone().sub(r.c).normalize(), Math.sin(j * 2.3 + i * 1.3) * 0.005 + (i === 4 ? 0.014 : 0)); if (i === 4) p.addScaledVector(r.along, tear[j]); if (i === 0) p.addScaledVector(r.along, -tear[(j + 3) % seg] * 0.5); } });
    }
  }

  // ---- seat of the trousers, waistband, and rags hanging from the belt
  const wHips = (p) => { if (p.y > 0.95) return wTorso(p); const d = smooth(0.97, 0.75, p.y) * 0.85, l = smooth(-0.07, 0.07, p.x); return [['hips', 1 - d], ['legL', l * d], ['legR', (1 - l) * d]]; };
  o.part(torso, 4, q(18, 12), wTorso, gown ? top.clone().multiplyScalar(0.8) : legs, { fx: [0, 0.25, 0, 0], slim: 0.85, grow: 0.02, t0: 0.0, t1: 0.225, capStart: true });
  const beltC = look.belt === 'none' ? top.clone().multiplyScalar(0.7) : C(look.belt === 'rope' ? '#9a8358' : '#4a2f1c');
  o.part(torso, 2, q(18, 12), wTorso, beltC, { fx: [0, 0.15, 0.25, 0], slim: 0.85, grow: 0.03, t0: 0.2, t1: 0.245 });
  const rag = (a, wide, long, color, flare) => { // a tapering strip of cloth, split at the end
    const at = o.count, m = q(4, 3), w0 = torso.point(0.21, a, 0.034), side = V(0, 0, 0).crossVectors(Y, w0.n).normalize(), kink = o.rand() - 0.5;
    for (let i = 0; i <= m; i++) { const t = i / m;
      for (let j = 0; j < 3; j++) { const u = j - 1, d = long * t * (i === m ? (j === 1 ? 0.8 : 1 + u * kink * 0.3) : 1);
        const p = w0.p.clone().addScaledVector(side, u * wide * (1 - 0.45 * t) + kink * 0.05 * t).addScaledVector(w0.n, flare * Math.sin(t * 1.5) + (j === 1 ? 0.008 : 0) + Math.sin(t * 5 + a * 3) * 0.006); p.y -= d;
        o.vert(p, w0.n.clone().addScaledVector(side, u * 0.4).normalize(), u, t * 2, color.clone().multiplyScalar(1 - 0.35 * t), w0.p.clone().lerp(p, 0.8), [0, 0.25, 0, 0], o.pack(wHips(p))); } }
    for (let i = 0; i < m; i++) for (let j = 0; j < 2; j++) { const v = at + i * 3 + j; o.idx.push(v, v + 3, v + 1, v + 1, v + 3, v + 4); }
  };
  const strips = gown ? q(15, 11) : q(9, 7);
  for (let i = 0; i < strips; i++) {
    const a = TAU * (i + 0.3) / strips, long = gown ? 0.34 + o.rand() * 0.24 : 0.12 + o.rand() * 0.16;
    if (Math.abs(a - BACK) > 0.25 || gown) rag(a, gown ? 0.062 : 0.05, long, i % 3 === 1 && !robe && gown ? legs : top, gown ? 0.10 : 0.045);
  }
  // ---- tail
  const tail = sweep([[0, 1.05, -0.10, 0.04, 0.04, 0.04], [0, 0.985, -0.22, 0.045, 0.045, 0.045], [0, 0.83, -0.345, 0.052, 0.052, 0.052], [0, 0.65, -0.42, 0.045, 0.045, 0.045], [0, 0.50, -0.47, 0.01, 0.01, 0.01]]);
  const wTail = (p) => { const k = smooth(0.90, 0.72, p.y), h = smooth(-0.1, -0.17, p.z); return [['hips', 1 - h], ['tail1', h * (1 - k)], ['tail2', h * k]]; };
  o.part(tail, q(9, 6), q(8, 6), wTail, hair.clone().multiplyScalar(0.65), { slim: 0.2 });
  o.fur(tail, q(10, 8), q(9, 7), wTail, (p) => [dark.clone().lerp(hair, 0.35), p.y < 0.6 ? pale : tipc], (t) => 0.08 + 0.075 * Math.sin(PI * Math.min(1, t * 1.05)), { t0: 0.1, t1: 0.99, lift: 0.3, wide: 0.22, low, base: (p) => V(0, 1.0, -0.12).lerp(p, 0.25) });

  head(o, J, { q, low, hair, dark, pale, tipc, black, bone, hide, C });
  return { pelt: o, J };
}

function head(o, J, { q, low, hair, dark, pale, tipc, black, bone, C }) {
  const HS = 1.2, O = J.head, big = new THREE.Matrix4().makeTranslation(O.x, O.y, O.z).multiply(new THREE.Matrix4().makeScale(HS, HS, HS)).multiply(new THREE.Matrix4().makeTranslation(-O.x, -O.y, -O.z));
  const S = (x, y, z) => V(x, y, z).applyMatrix4(big), W = (p) => [[p, 1]];
  const row = (x, y, z, w, f, b) => { const p = S(x, y, z); return [p.x, p.y, p.z, w * HS, f * HS, b * HS]; };
  // Before the change the muzzle is pushed back into the face and the ears lie inside the skull.
  const flatZ = S(0, 0, 0.255).z, flatY = S(0, 1.9, 0).y;
  const squash = (p) => V(p.x * 0.72, p.y > flatY ? flatY - 0.03 + (p.y - flatY) * 0.08 : p.y - 0.01, p.z > flatZ ? flatZ + (p.z - flatZ) * 0.12 : p.z);
  const wHead = () => W('head'), wJaw = () => W('jaw');
  const face = (p, n) => { const under = smooth(0.1, -0.7, n.y), snout = smooth(S(0, 0, 0.27).z, S(0, 0, 0.36).z, p.z); return hair.clone().multiplyScalar(0.8 - 0.2 * snout).lerp(pale, 0.75 * under * (1 - snout * 0.4)); };
  // skull and upper muzzle, from the back of the head to the nose
  const skull = sweep([row(0, 1.79, 0.030, 0.022, 0.022, 0.022), row(0, 1.81, 0.075, 0.092, 0.084, 0.085), row(0, 1.82, 0.145, 0.118, 0.105, 0.10), row(0, 1.82, 0.215, 0.114, 0.10, 0.082), row(0, 1.818, 0.268, 0.092, 0.078, 0.055), row(0, 1.806, 0.315, 0.060, 0.050, 0.036), row(0, 1.80, 0.375, 0.049, 0.039, 0.030), row(0, 1.796, 0.435, 0.044, 0.033, 0.028), row(0, 1.793, 0.478, 0.036, 0.028, 0.026), row(0, 1.792, 0.498, 0.014, 0.012, 0.012)], Y);
  o.part(skull, q(20, 13), q(16, 11), wHead, face, { base: squash, capEnd: true, capStart: true });
  // lower jaw, hanging a little open, on its own bone
  const jaw = sweep([row(0, 1.752, 0.215, 0.066, 0.028, 0.034), row(0, 1.742, 0.29, 0.050, 0.018, 0.028), row(0, 1.735, 0.37, 0.038, 0.014, 0.022), row(0, 1.735, 0.44, 0.030, 0.012, 0.018), row(0, 1.738, 0.464, 0.010, 0.006, 0.008)], Y);
  o.part(jaw, q(8, 5), q(10, 7), wJaw, (p, n) => (n.y > 0.55 ? C('#3a1a1e') : pale.clone().multiplyScalar(0.62)), { base: squash, capStart: true, capEnd: true });
  const tongue = sweep([row(0, 1.756, 0.28, 0.026, 0.008, 0.006), row(0, 1.752, 0.36, 0.024, 0.008, 0.006), row(0, 1.746, 0.425, 0.012, 0.005, 0.005)], Y);
  o.part(tongue, 4, 6, wJaw, C('#8a4a50'), { fx: [0, 0, 0.5, 0], base: squash });
  const ball = (x, y, z, sx, sy, sz, color, fx, rot = [0, 0, 0], w = wHead, n = q(8, 6)) => o.geo(new THREE.SphereGeometry(1, n, Math.max(4, n - 2)), w, color, { fx, base: squash, matrix: new THREE.Matrix4().multiplyMatrices(big, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(sx, sy, sz))) });
  ball(0, 1.808, 0.494, 0.021, 0.017, 0.017, black, [0, 0, 0.8, 0]);
  const tooth = (x, y, z, r, len, up, w) => o.geo(new THREE.ConeGeometry(r, len, q(5, 4)), w, bone, { fx: [0, 0, 0.5, 0], base: squash, matrix: new THREE.Matrix4().multiplyMatrices(big, new THREE.Matrix4().compose(V(x, y + (up ? len / 2 : -len / 2), z), new THREE.Quaternion().setFromEuler(new THREE.Euler(up ? 0.1 : PI + 0.12, 0, 0)), V(1, 1, 1))) });
  for (const s of [1, -1]) {
    // eyes: amber, slanted, in a dark socket
    const turn = [-0.12, s * 0.62, s * 0.38];
    ball(s * 0.0600, 1.846, 0.2830, 0.036, 0.023, 0.015, black, [0, 0, 0.2, 0], turn);
    ball(s * 0.0640, 1.8465, 0.2905, 0.0255, 0.0150, 0.0130, C(AMBER), [1, 0, 0.6, 0], turn);
    if (!low) ball(s * 0.0672, 1.8465, 0.3025, 0.0040, 0.0110, 0.003, black, [0, 0, 0.6, 0], turn, wHead, 5);
    tooth(s * 0.031, 1.776, 0.452, 0.0088, 0.050, false, wHead); tooth(s * 0.0145, 1.772, 0.474, 0.0048, 0.020, false, wHead);
    for (let i = 0; i < 4; i++) tooth(s * (0.040 + i * 0.0028), 1.776, 0.425 - i * 0.03, 0.0066, 0.021, false, wHead);
    tooth(s * 0.0235, 1.742, 0.436, 0.0078, 0.038, true, wJaw);
    for (let i = 0; i < 3; i++) tooth(s * (0.030 + i * 0.004), 1.743, 0.405 - i * 0.035, 0.0058, 0.017, true, wJaw);
    // ears: tall, pointed, hollow at the front
    const ear = sweep([row(s * 0.066, 1.885, 0.155, 0.047, 0.018, 0.034), row(s * 0.083, 1.945, 0.150, 0.045, 0.010, 0.030), row(s * 0.099, 2.005, 0.142, 0.029, 0.006, 0.020), row(s * 0.111, 2.062, 0.135, 0.002, 0.002, 0.002)]);
    o.part(ear, q(6, 4), q(10, 7), wHead, (p, n) => (n.z > 0.45 ? C('#57403c').lerp(dark, 0.4) : hair.clone().multiplyScalar(0.72)), { base: squash });
    // brow, cheek ruff and tufts at the ear roots
    const colors = [dark.clone().lerp(hair, 0.4), tipc], put = (x, y, z, n, d, len, wide = 0.24, c = colors) => o.tuft(S(s * x, y, z), V(s * n[0], n[1], n[2]).normalize(), V(s * d[0], d[1], d[2]).normalize(), len * HS, len * wide * HS, c[0], c[1], wHead, 0.12, low, squash);
    put(0.036, 1.872, 0.272, [0.2, 0.6, 0.8], [0.75, 0.42, -0.2], 0.075, 0.2, [dark, hair]); put(0.058, 1.876, 0.255, [0.4, 0.6, 0.7], [0.7, 0.5, -0.4], 0.075, 0.2, [dark, hair]);
    for (let i = 0; i < 7; i++) { const u = i / 6; put(0.104 + 0.006 * Math.sin(u * PI), 1.86 - u * 0.115, 0.215 - 0.02 * u, [0.85, 0, 0.5], [0.55, -0.45 - u * 0.45, -0.6 + u * 0.15], 0.10 + 0.03 * Math.sin(u * PI), 0.25, [hair, pale]); }
    for (let i = 0; i < 4; i++) put(0.045 + i * 0.016, 1.895, 0.165, [0.1, 0.2, 1], [0.1 + i * 0.12, 1, 0.05], 0.05 + 0.03 * o.rand(), 0.16);
    for (let i = 0; i < 3; i++) o.tuft(S(s * (0.05 - i * 0.012), 1.722 - i * 0.002, 0.25 + i * 0.035), V(s * 0.5, -0.8, 0.1).normalize(), V(s * 0.2, -0.75, -0.6).normalize(), 0.075, 0.02, hair, pale, wJaw, 0.1, low, squash);
  }
  // fur over the skull and down the back of the head, short in front
  o.fur(skull, q(6, 5), q(15, 12), wHead, (p, n) => [dark.clone().lerp(hair, 0.45), tipc.clone().lerp(pale, smooth(0.1, -0.6, n.y))], (t, a) => lerp(0.15, 0.045, smooth(0.12, 0.42, t)) * (t > 0.36 && Math.sin(a) > -0.2 && Math.sin(a) < 0.75 ? 0 : 1), { t0: 0.02, t1: 0.46, way: -1, lift: 0.2, low, base: squash, flow: (p, n) => V(0, p.z < 0.12 ? -1.1 : n.y > 0 ? 0.05 : -0.7, -0.3) });
}

// ---------------------------------------------------------------- shaders
const NOISE = `
float wwHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wwNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wwHash(i), wwHash(i + vec3(1,0,0)), f.x), mix(wwHash(i + vec3(0,1,0)), wwHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(wwHash(i + vec3(0,0,1)), wwHash(i + vec3(1,0,1)), f.x), mix(wwHash(i + vec3(0,1,1)), wwHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
// When each spot changes: 0 first (the chest), 1 last (face and feet), in ragged streaks like torn cloth.
float wwOrder(vec3 b){ float n = wwNoise(b * vec3(17.0, 8.0, 17.0)) * 0.7 + wwNoise(b * vec3(46.0, 22.0, 46.0)) * 0.3;
  return clamp(0.62 * (n * 1.7 - 0.35) + 0.42 * smoothstep(0.0, 0.62, abs(b.y - 0.70)), 0.0, 1.0); }`;
const EDGE = 'vec3(1.0, 0.27, 0.03)';

function wolfMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, map: materials().fur.map });
  const f = RICH && materials().fur; // High: the fur's bumps, shine and shadows, only where vFx.y says fur
  if (f) Object.assign(m, { normalMap: f.normalMap, normalScale: new THREE.Vector2(1.5, 1.5), roughnessMap: f.roughnessMap, aoMap: f.aoMap });
  m.customProgramCacheKey = () => 'ww-wolf';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aBase; attribute vec4 aFx; uniform float uGrow, uFur; varying vec4 vFx; varying vec3 vB;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = aBase + (position - aBase) * mix(uGrow, uFur, aFx.w); vFx = aFx; vB = position / 1.95;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uSwap, uGlow; varying vec4 vFx; varying vec3 vB; ${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float wwEdge = 0.0;
      if (uSwap < 1.05) { float o = wwOrder(vB); if (o > uSwap) discard; wwEdge = smoothstep(uSwap - 0.05, uSwap, o); }`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(0.82), texture2D(map, vMapUv).rgb * 1.25, vFx.y);')
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(roughness${f ? ' * mix(1.0, texture2D(roughnessMap, vRoughnessMapUv).g, vFx.y)' : ''}, 0.22, vFx.z);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if (vFx.w > 0.5) normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float wwRim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * step(vFx.x, 0.5);
      totalEmissiveRadiance += diffuseColor.rgb * (vFx.x * uGlow + wwRim * 0.22) + ${EDGE} * wwEdge * 0.45;`);
    if (f) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'vec3 wwFlat = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(wwFlat, normal, vFx.y));')
      .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('* aoMapIntensity', '* aoMapIntensity * vFx.y'));
  };
  return m;
}
/** A private copy of one of the person's materials that can swell, tear away and (for eyes) glow. */
function personMaterial(source, u, eye) {
  const m = source.clone();
  m.customProgramCacheKey = () => (eye ? 'ww-change-eye' : 'ww-change');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n uniform float uSwell, uPulse; varying vec3 vB;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vB = position / 1.765;
      { float body = smoothstep(0.86, 0.70, vB.y) * smoothstep(0.36, 0.62, vB.y);
        float knots = sin(position.y * 31.0 + uPulse) * sin(position.x * 27.0 - uPulse * 0.7) * sin(position.z * 23.0 + uPulse * 0.5);
        transformed += normal * uSwell * (body * (0.024 + 0.026 * knots) + 0.004 * knots); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n uniform float uTear, uEyes; varying vec3 vB; ${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float wwEdge = 0.0;
      if (uTear > 0.0) { float o = wwOrder(vB); if (o < uTear) discard; wwEdge = 1.0 - smoothstep(uTear, uTear + 0.045, o); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += ${EDGE} * (wwEdge * 0.9${eye ? ' + uEyes * 2.6' : ''});${eye ? ' diffuseColor.rgb *= 1.0 - 0.9 * uEyes;' : ''}`);
  };
  return m;
}

function make(look, low) {
  const u = { uGrow: { value: 1 }, uFur: { value: 1 }, uSwap: { value: 2 }, uGlow: { value: 2 } };
  const { pelt, J } = model(look, low), material = wolfMaterial(u), rig = pelt.build(material, J), root = new THREE.Group();
  rig.body.scale.setScalar(look.height);
  root.add(rig.body);
  return { root, ...rig, J, u, dispose() { root.removeFromParent(); rig.mesh.geometry.dispose(); material.dispose(); rig.skeleton.dispose(); } };
}

/** createWolf(look, { low }) -> { root, bones, dispose() }. Pose it by writing to bones, like an avatar. */
export function createWolf(look, { low = false } = {}) {
  const w = make(window.WWLook.clean(look), low);
  return { root: w.root, bones: w.bones, dispose: w.dispose };
}

/**
 * createChange(avatar, { low }) -> { set(k), wolf, dispose() }. Call set(k) every frame after posing avatar.bones:
 * 0 is the person, 1 the werewolf. The person's bone rotations and positions are only read, never written.
 */
export function createChange(avatar, { low = false } = {}) {
  const look = avatar.look, w = make(look, low), P = measure(look).joint;
  const u = { uSwell: { value: 0 }, uPulse: { value: 0 }, uTear: { value: 0 }, uEyes: { value: 0 } };
  avatar.root.add(w.root);
  const rest = {}; // bone offsets from the parent, for the person and the wolf
  for (const n of BONES) { const up = PARENT[n]; rest[n] = [P[n].clone().sub(up ? P[up] : V(0, 0, 0)), w.bones[n].position.clone()]; }
  let held = null, warm = false, done = false;
  w.mesh.onBeforeRender = () => { warm = true; };
  /** Give the person our private materials, and remember exactly what was there. */
  function hold() {
    const bones = avatar.bones;
    if (held && held.bones === bones) return;
    if (held) drop();
    const body = bones.hips.parent, own = new Map();
    const meshes = body.children.filter((c) => c.isSkinnedMesh).map((mesh) => {
      const was = mesh.material;
      if (!own.has(was)) own.set(was, personMaterial(was, u, mesh.name === 'eye'));
      const saved = { mesh, was, visible: mesh.visible, cast: mesh.castShadow };
      mesh.material = own.get(was);
      return saved;
    });
    held = { bones, body, meshes, own, at: body.position.clone(), scales: ['chest', 'neck', 'armL', 'armR', 'foreL', 'foreR'].map((n) => [bones[n], bones[n].scale.clone()]) };
  }
  function drop() {
    for (const s of held.meshes) { s.mesh.material = s.was; s.mesh.visible = s.visible; s.mesh.castShadow = s.cast; }
    for (const [b, s] of held.scales) b.scale.copy(s);
    held.body.position.copy(held.at);
    held.own.forEach((m) => m.dispose());
    held = null;
  }
  function set(k) {
    if (done) return;
    k = Math.min(1, Math.max(0, k || 0));
    hold();
    const bell = (a, b, c) => smooth(a, b, k) * (1 - smooth(b, c, k));
    const swell = smooth(0, 0.3, k) * (1 - 0.7 * smooth(0.38, 0.62, k)), swap = smooth(0.26, 0.76, k), size = smooth(0.24, 0.84, k), shake = bell(0.02, 0.4, 0.92);
    // the person: swelling, straining, tearing
    const jerk = Math.sin(k * 118) * Math.sin(k * 47), beat = 1 + 0.03 * shake * Math.sin(k * 150);
    u.uSwell.value = swell * 1.15; u.uPulse.value = k * 70; u.uEyes.value = smooth(0.03, 0.2, k);
    u.uTear.value = k > 0.26 ? swap * 1.12 - 0.06 : 0;
    const s = held.scales, base = (i, v, c = 1) => s[i][0].scale.copy(s[i][1]).multiplyScalar(v * c);
    const chest = (1 + 0.19 * swell) * beat, arm = 1 + 0.15 * swell;
    base(0, chest); base(1, 1 / chest); base(2, arm); base(3, arm); base(4, 1 + 0.05 * swell); base(5, 1 + 0.05 * swell);
    held.body.position.copy(held.at); held.body.position.x += 0.012 * shake * jerk; held.body.position.z += 0.010 * shake * Math.sin(k * 97);
    const person = k < 0.78;
    for (const m of held.meshes) { m.mesh.visible = m.visible && person; m.mesh.castShadow = m.cast && k < 0.5; }
    // the wolf: pushes out through the gaps, then fills out. At k = 0 it is drawn once, unseen, so the first change does not stutter.
    w.root.visible = k > 0.24 || !warm;
    w.mesh.castShadow = k >= 0.5;
    w.u.uSwap.value = k >= 0.78 ? 2 : k > 0.24 ? swap * 1.12 - 0.02 : -1;
    w.u.uGrow.value = size; w.u.uFur.value = smooth(0.3, 0.6, k) * (1 + 0.45 * bell(0.45, 0.62, 0.9));
    w.u.uGlow.value = 2 + 3 * bell(0.4, 0.7, 1);
    if (!w.root.visible) return;
    for (const n of BONES) {
      const b = w.bones[n], from = avatar.bones[n], [a, z] = rest[n];
      b.quaternion.copy(from.quaternion);
      if (n !== 'hips') b.position.lerpVectors(a, z, size);
    }
    // Standing hips rise with the longer legs; low hips (lying down) rise a little, for the thicker body.
    const h = avatar.bones.hips.position, up = rest.hips[1].y - rest.hips[0].y, high = Math.min(1, Math.max(0, h.y / rest.hips[0].y));
    w.bones.hips.position.set(h.x, h.y + size * lerp(0.07, up, high), h.z + size * rest.hips[1].z);
    w.body.position.copy(held.body.position);
    // small twitches of its own while it changes, and a silent howl
    const twitch = (n, x, zz) => { w.bones[n].rotateX(x * shake); w.bones[n].rotateZ(zz * shake); };
    twitch('chest', 0.05 * jerk, 0.04 * Math.sin(k * 83)); twitch('head', 0.07 * Math.sin(k * 101), 0.09 * jerk);
    twitch('armL', 0.08 * jerk, 0.08 * Math.sin(k * 71)); twitch('armR', 0.08 * Math.sin(k * 89), -0.08 * jerk);
    w.bones.jaw.rotation.x = 0.42 * bell(0.45, 0.72, 0.98);
    // lying on the back, the tail swings down between the legs instead of into the ground
    const back = Math.max(0, _v.set(0, 0, 1).applyQuaternion(avatar.bones.hips.getWorldQuaternion(_q)).y);
    w.bones.tail1.rotation.set(0.25 * bell(0.5, 0.75, 1) - 0.95 * back, 0, 0.12 * jerk * shake);
  }
  set(0);
  return {
    set,
    get wolf() { return w; },
    dispose() { if (done) return; done = true; if (held) drop(); w.dispose(); },
  };
}
