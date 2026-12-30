// The village: a building on every plot, the market square, the wall and gates, the bridge and the lake dock.
import * as THREE from '/vendor/three/three.module.js';
import { LOTS, ROADS, ROAD_HALF, BRIDGE, WATER_Y, heightAt, roadDist, rng, lerp } from './layout.js';
import { MATERIALS, Batch, xf, isBeveled } from './kit.js';
import { block, turned, plate, strap, bolt } from './hard.js';
import { stud, OUT, band, cask } from './trim.js';

const PI = Math.PI;
const WOOD = 0x4a3222, WOOD2 = 0x6e4f33, OLD = 0x5a4a3a, STONE = 0x8a857b, STONE2 = 0x716d66, IRON = 0x33333a;
const PLASTER = [0xd9ccb0, 0xc9b896, 0xbfae92, 0xd4c3a8, 0xc7bcab, 0xbd9f7e];
const THATCH = [0x9c8450, 0x857048, 0x736444], TILE = [0x8a4a36, 0x6f4034, 0x4f5258, 0x7d5a3e];
const WARM = 0xffb055, DARKGLASS = 0x1c2430;
const EDGE = { stone: 0.03, wood: 0.014, plaster: 0.02, metal: 0.005 };

export function build(ctx) {
  const { scene, colliders, lamps } = ctx;
  const low = ctx.quality === 'low';
  const hard = isBeveled(); // High: beveled edges, joints and ironwork
  let bevel = hard; // off for long rows of small stones
  const batches = [0, 1, 2, 3].map(() => ({ solid: new Batch(), win: new Batch() }));
  const winMat = MATERIALS.glow.clone();
  let q, base, O; // current quarter, world matrix and origin

  /** Start placing pieces around a world origin. */
  function at(x, z, rot = 0, y = heightAt(x, z)) {
    q = batches[(x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0)];
    O = { x, y, z, rot, c: Math.cos(rot), s: Math.sin(rot) };
    base = xf(x, y, z, 0, rot);
    q.solid.base = q.win.base = base;
  }
  const world = (lx, lz) => [O.x + lx * O.c + lz * O.s, O.z - lx * O.s + lz * O.c];
  function solid(lx, lz, hw, hd, y0, y1, r = 0) {
    const [x, z] = world(lx, lz);
    colliders.push({ type: 'box', x, z, hw, hd, rot: O.rot + r, y0: O.y + y0, y1: O.y + y1 });
  }
  function round(lx, lz, r, y1) {
    const [x, z] = world(lx, lz);
    colliders.push({ type: 'circle', x, z, r, y0: O.y - 0.2, y1: O.y + y1 });
  }
  /** A place to sit, `top` above a floor at `floor`; turn as seen from the building. */
  function seat(lx, lz, top, turn = 0, floor = 0, back = false) {
    const [x, z] = world(lx, lz);
    ctx.seats.push({ x, z, floor: O.y + floor, top, turn: O.rot + turn, back });
  }
  function lamp(lx, y, lz, power = 1, color = 0xffa850) {
    const [x, z] = world(lx, lz);
    lamps.push({ x, y: O.y + y, z, color, power });
  }

  /** A pen draws in a local frame (prefix matrix) on top of the current origin. */
  function pen(P = new THREE.Matrix4()) {
    const add = (mat, geo, m, col) => (mat === 'win' ? q.win.add('glow', geo, P.clone().multiply(m), col) : q.solid.add(mat, geo, P.clone().multiply(m), col));
    const cut = (mat, w, h, d) => (bevel && EDGE[mat] && Math.min(w, h, d) > (mat === 'metal' ? 0.07 : 0.045) ? block(w, h, d, EDGE[mat]) : new THREE.BoxGeometry(w, h, d));
    const box = (mat, w, h, d, x, y, z, col, rz = 0, rx = 0, ry = 0) => add(mat, cut(mat, w, h, d), xf(x, y, z, rx, ry, rz), col);
    const cyl = (mat, r1, r2, h, x, y, z, col, sides = 10, rz = 0, rx = 0, ry = 0) => add(mat, bevel && mat !== 'thatch' && Math.max(r1, r2) > 0.1 && h > 0.1 ? turned([[r2, -h / 2], [r1, h / 2]], sides, 0.012, { faceted: sides < 6 }) : new THREE.CylinderGeometry(r1, r2, h, sides), xf(x, y, z, rx, ry, rz), col);
    const beam = (mat, a, b, t, col, td = t) => {
      const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va), len = d.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      add(mat, cut(mat, t, len, td), new THREE.Matrix4().compose(va.addScaledVector(d, 0.5), quat, new THREE.Vector3(1, 1, 1)), col);
    };
    /** Flat shape [[x,y],...] extruded along z, centred on z. */
    const shape = (mat, pts, depth, x, y, z, col, ry = 0) => {
      const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
      g.translate(0, 0, -depth / 2);
      add(mat, g, xf(x, y, z, 0, ry, 0), col);
    };
    /** Nail, rivet (n 6) or peg heads at [x, y, z] points, facing `out` (see OUT). */
    const studs = (list, col = IRON, r = 0.016, n = 4, out = 'z', mat = 'metal') => { if (hard) for (const [x, y, z] of list) add(mat, stud(r, n), xf(x, y, z, ...OUT[out]), col); };
    return { add, box, cyl, beam, shape, studs, P };
  }
  const P = () => pen();
  /** Pen on a wall face: u along the wall, y up, z out of the wall. ry: 0 front, PI/2 right, PI back, -PI/2 left. */
  const face = (ry, off, cx = 0, cz = 0) => pen(xf(cx, 0, cz).multiply(xf(0, 0, 0, 0, ry)).multiply(xf(0, 0, off)));
  const faces = (w, d, cz = 0) => [[face(0, d / 2, 0, cz), w, 0], [face(PI / 2, w / 2, 0, cz), d, PI / 2], [face(PI, d / 2, 0, cz), w, PI], [face(-PI / 2, w / 2, 0, cz), d, -PI / 2]];

  // ------------------------------------------------------------ helpers
  /** Sill seen from the side: sloped on top, with a groove below that makes the rain drip off. */
  const SILL = [[0, 0.05], [0.18, 0.05], [0.28, 0.015], [0.28, -0.05], [0.235, -0.05], [0.225, -0.03], [0, -0.03]];
  function windowAt(f, u, y, w, h, lit, shutters, col = WOOD) {
    f.box(lit ? 'win' : 'plain', w, h, 0.04, u, y, 0.03, lit ? WARM : DARKGLASS);
    bevel = hard && !!shutters; // windows on the sides and backs stay plainer
    for (const s of [-1, 1]) {
      f.box('wood', 0.1, h + 0.1, 0.16, u + s * (w / 2 + 0.03), y, 0.09, col);
      f.box('wood', w + 0.28, 0.1, 0.17, u, y + s * (h / 2 + 0.03), 0.095, col);
    }
    const m = hard ? 0.02 : 0; // thicker glazing bars
    bevel = false;
    f.box('wood', 0.05 + m, h, 0.05 + m, u, y, 0.07, col);
    f.box('wood', w, 0.05 + m, 0.05 + m, u, y + h * 0.1, 0.075, col);
    bevel = hard;
    if (hard) f.add('stone', plate(SILL, w + 0.36, 0.008), xf(u, y - h / 2 - 0.11, 0, 0, -PI / 2), STONE);
    else f.box('stone', w + 0.36, 0.09, 0.26, u, y - h / 2 - 0.11, 0.13, STONE);
    if (shutters && !low) for (const s of [-1, 1]) {
      const x = u + s * (w * 0.75 + 0.14);
      if (hard) for (const e of [-1, 1]) f.box('wood', w / 4 - 0.004, h, 0.06, x + e * w / 8, y, 0.12, shutters);
      else f.box('wood', w / 2, h, 0.06, x, y, 0.12, shutters);
      if (hard) for (const k of [-0.3, 0.3]) { // hinge from the frame onto the batten
        f.box('metal', 0.2, 0.034, 0.012, u + s * (w / 2 + 0.2), y + k * h, 0.194, IRON);
        f.box('metal', 0.03, 0.08, 0.05, u + s * (w / 2 + 0.11), y + k * h, 0.18, IRON);
        f.studs([[x - s * w * 0.12, y + k * h, 0.2], [x + s * w * 0.14, y + k * h, 0.19]], IRON, 0.012);
      }
      for (const k of [-0.3, 0.3]) f.box('wood', w / 2 - 0.04, 0.07, 0.04, x, y + k * h, 0.17, WOOD);
    }
  }
  function doorAt(f, u, y0, w = 1.1, h = 2.05) {
    if (hard) { // planks with gaps, on two ledges, hung on forged straps
      f.box('wood', w, h, 0.04, u, y0 + h / 2, 0.06, 0x20160f);
      const n = Math.round(w / 0.2), b = w / n;
      for (let i = 0; i < n; i++) f.box('wood', b - 0.01, h, 0.05, u - w / 2 + (i + 0.5) * b, y0 + h / 2, 0.1, i % 2 ? WOOD2 : 0x67492f);
      for (const k of [0.4, h - 0.4]) {
        f.box('wood', w, 0.15, 0.03, u, y0 + k, 0.135, OLD);
        f.add('metal', strap(w * 0.84, 0.075, 0.014), xf(u - w / 2, y0 + k, 0.156), IRON);
        f.cyl('metal', 0.02, 0.02, 0.13, u - w / 2 + 0.01, y0 + k, 0.17, IRON, 6);
        f.studs([0.12, 0.34, 0.56].map((t) => [u + (t - 0.5) * w, y0 + k, 0.163]));
        f.studs([-0.045, 0.045].map((t) => [u + w * 0.44, y0 + k + t, 0.15]));
      }
      const hx = u + w * 0.34, hy = y0 + 1;
      f.box('metal', 0.075, 0.2, 0.012, hx, hy, 0.13, IRON);
      f.studs([[hx, hy + 0.08, 0.136], [hx, hy - 0.08, 0.136]], IRON, 0.01);
      f.box('metal', 0.03, 0.035, 0.04, hx, hy + 0.045, 0.15, IRON);
      f.add('metal', new THREE.TorusGeometry(0.052, 0.009, 5, 12), xf(hx, hy - 0.007, 0.158, 0.12), 0x55555e);
      f.box('stone', w + 0.42, 0.07, 0.3, u, y0 + 0.01, 0.15, STONE);
      f.studs([-1, 1].flatMap((s) => [0.07, 0.13].map((t) => [u + s * (w / 2 + 0.07), y0 + h + t, 0.235])), WOOD2, 0.02, 6, 'z', 'wood');
    } else f.box('wood', w, h, 0.08, u, y0 + h / 2, 0.06, WOOD2);
    for (const s of [-1, 1]) f.box('wood', 0.16, h + 0.14, 0.2, u + s * (w / 2 + 0.07), y0 + h / 2 + 0.05, 0.11, WOOD);
    f.box('wood', w + 0.45, 0.18, 0.23, u, y0 + h + 0.1, 0.12, WOOD);
    if (hard) return;
    for (const k of [0.4, h - 0.4]) f.box('metal', w * 0.75, 0.08, 0.03, u - w * 0.1, y0 + k, 0.12, IRON);
    f.box('metal', 0.08, 0.12, 0.08, u + w * 0.34, y0 + 1.0, 0.14, IRON);
  }
  function step(lx, lz, w, d, h = 0.14) { P().box('stone', w, h + 0.1, d, lx, h / 2 - 0.05, lz, STONE2); solid(lx, lz, w / 2, d / 2, -0.2, h); }
  /** Iron arm out of a wall at height y, held by a quarter ring, with a curl at the tip. */
  function bracket(f, u, y, len) {
    const r = Math.min(0.4, len * 0.45);
    f.box('metal', 0.08, r + 0.14, 0.05, u, y - r / 2, 0.085, IRON);
    f.box('metal', 0.035, 0.035, len - 0.06, u, y, len / 2 + 0.03, IRON);
    f.add('metal', new THREE.TorusGeometry(r, 0.012, 5, 7, PI / 2), xf(u, y - r, r + 0.1, 0, -PI / 2, PI / 2), IRON);
    f.add('metal', new THREE.TorusGeometry(0.036, 0.01, 5, 10, PI * 1.6), xf(u, y + 0.045, len - 0.01, 0, -PI / 2, -PI / 2), IRON);
    f.studs([[u, y + 0.045, 0.11], [u, y - r - 0.045, 0.11]]);
  }
  function lantern(f, u, y, ry, cx, cz, power = 1) {
    if (hard) {
      bracket(f, u, y + 0.3, 0.4);
      f.add('metal', new THREE.TorusGeometry(0.03, 0.007, 4, 8), xf(u, y + 0.257, 0.32), IRON);
      for (const a of [-1, 1]) for (const b of [-1, 1]) f.box('metal', 0.02, 0.27, 0.02, u + a * 0.078, y, 0.32 + b * 0.078, IRON);
      f.add('metal', turned([[0.15, 0], [0.15, 0.02], [0.03, 0.095], [0.03, 0.115]], 4, 0.004, { faceted: true }), xf(u, y + 0.12, 0.32, 0, PI / 4), IRON);
    } else f.box('metal', 0.05, 0.05, 0.36, u, y + 0.26, 0.18, IRON);
    f.box('glow', 0.14, 0.2, 0.14, u, y, 0.32, 0xffc070);
    if (!hard) f.box('metal', 0.22, 0.07, 0.22, u, y + 0.15, 0.32, IRON);
    f.box('metal', 0.18, 0.04, 0.18, u, y - 0.13, 0.32, IRON);
    const v = new THREE.Vector3(u, y, 0.5).applyMatrix4(f.P);
    lamp(v.x, v.y, v.z, power);
  }
  /** Gable roof over a w by d rectangle. axis 'x' or 'z' is the ridge direction. */
  function roof({ w, d, eave, rise, axis = 'x', mat = 'tile', col, over = 0.5, gable = 'plaster', gcol, cx = 0, cz = 0 }) {
    const R = pen(xf(cx, 0, cz, 0, axis === 'x' ? 0 : PI / 2));
    const len = axis === 'x' ? w : d, half = (axis === 'x' ? d : w) / 2;
    const a = Math.atan2(rise, half), th = mat === 'thatch' ? 0.34 : 0.16;
    const run = half + over, L = run / Math.cos(a), lift = th / 2 / Math.cos(a);
    for (const s of [-1, 1]) {
      R.box(mat, len + 2 * over, th, L, 0, eave + rise - run / 2 * Math.tan(a) + lift, s * run / 2, col, 0, s * a);
      if (gable) R.shape(gable, [[-half, 0], [half, 0], [0, rise]], 0.22, s * (len / 2 - 0.12), eave, 0, gcol, PI / 2);
      for (const t of [-1, 1]) R.beam('wood', [s * (len / 2 + over + 0.02), eave - over * Math.tan(a) + lift, t * run], [s * (len / 2 + over + 0.02), eave + rise + lift, 0], 0.1, WOOD, 0.22);
    }
    R.cyl(mat, th * 0.75, th * 0.75, len + 2 * over + 0.1, 0, eave + rise + lift + 0.05, 0, col, 6, PI / 2);
    return R;
  }
  function chimney(x, z, top, y0 = 0) {
    P().box('stone', 0.8, top - y0, 0.7, x, (top + y0) / 2, z, STONE);
    P().box('stone', 0.98, 0.16, 0.88, x, top + 0.06, z, STONE2);
    for (const s of [-0.18, 0.18]) P().cyl('plain', 0.12, 0.14, 0.34, x + s, top + 0.3, z, 0x7a4a38, 8);
  }
  /** Timber framing on one face, between heights y0 and y1. */
  function framing(f, len, y0, y1, col, skip = []) {
    const n = Math.max(2, Math.round(len / 1.9)), bay = len / n, h = y1 - y0;
    for (let i = 0; i <= n; i++) {
      const u = -len / 2 + i * bay * (1 - 0.16 / len) + 0.08;
      if (!skip.some(([a, b]) => u > a && u < b)) f.box('wood', 0.16, h, 0.11, u, y0 + h / 2, 0.035, col);
      f.studs([[u, y1 - 0.09, 0.105], [u, y0 + 0.08, 0.115]], WOOD2, 0.024, 6, 'z', 'wood');
    }
    f.box('wood', len + 0.04, 0.18, 0.13, 0, y1 - 0.09, 0.04, col);
    f.box('wood', len + 0.04, 0.16, 0.14, 0, y0 + 0.08, 0.045, col);
    for (const s of [-1, 1]) f.beam('wood', [s * (len / 2 - 0.12), y0 + 0.12, 0.03], [s * (len / 2 - bay + 0.05), y1 - 0.18, 0.03], 0.11, col, 0.08);
  }
  /** Wall with openings [{u, w, y0, y1}] as separate pieces; pieces near the ground get colliders. */
  function wall(f, ry, len, th, y0, y1, holes, mat, col, collide = true, grow = 0) {
    const piece = (a, b, lo, hi) => {
      if (b - a < 0.02 || hi - lo < 0.02) return;
      bevel = false; // the pieces make one wall: no grooves between them
      f.box(mat, b - a, hi - lo, th + grow, (a + b) / 2, (lo + hi) / 2, -th / 2, col);
      bevel = hard;
      if (collide && lo < 1) {
        const v = new THREE.Vector3((a + b) / 2, 0, -th / 2).applyMatrix4(f.P);
        solid(v.x, v.z, (b - a) / 2, th / 2, lo - 0.2, hi, ry);
      }
    };
    let u = -len / 2;
    for (const o of [...holes].sort((a, b) => a.u - b.u)) {
      piece(u, o.u - o.w / 2, y0, y1);
      piece(o.u - o.w / 2, o.u + o.w / 2, y0, Math.min(o.y0, y1));
      piece(o.u - o.w / 2, o.u + o.w / 2, Math.max(o.y1, y0), y1);
      u = o.u + o.w / 2;
    }
    piece(u, len / 2, y0, y1);
  }
  function barrel(x, z, y = 0, s = 1, collide = true) {
    if (collide) round(x, z, 0.38 * s, y + 0.9 * s);
    if (hard) return cask(P().add, x, y, z, s, WOOD2, IRON);
    P().cyl('wood', 0.3 * s, 0.3 * s, 0.9 * s, x, y + 0.45 * s, z, OLD, 10);
    P().cyl('wood', 0.37 * s, 0.37 * s, 0.4 * s, x, y + 0.45 * s, z, WOOD2, 10);
    for (const k of [0.12, 0.78]) P().cyl('metal', 0.33 * s, 0.33 * s, 0.06, x, y + k * s, z, IRON, 10);
  }
  function crate(x, y, z, s, ry = 0) {
    if (hard) { // panels inside a frame of boards, with irons on the upper corners
      const c = pen(xf(x, y, z, 0, ry)), e = s / 2;
      c.add('wood', new THREE.BoxGeometry(s - 0.03, s - 0.03, s - 0.03), xf(0, e, 0), WOOD2);
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          c.box('wood', 0.07, s, 0.07, a * (e - 0.015), e, b * (e - 0.015), WOOD);
          c.box('metal', 0.078, 0.066, 0.078, a * (e - 0.015), s - 0.029, b * (e - 0.015), IRON);
        }
        for (const h of [0.05, s - 0.05]) { c.box('wood', s - 0.09, 0.08, 0.05, 0, h, a * (e - 0.012), OLD); c.box('wood', 0.05, 0.08, s - 0.09, a * (e - 0.012), h, 0, OLD); }
        c.beam('wood', [0.05 - e, 0.08, a * (e - 0.012)], [e - 0.05, s - 0.08, a * (e - 0.012)], 0.08, OLD, 0.046);
        c.studs([-1, 1].flatMap((b) => [0.05, s - 0.05].map((h) => [b * (e - 0.1), h, a * (e + 0.013)])), IRON, 0.012, 4, a > 0 ? 'z' : '-z');
      }
      return;
    }
    P().box('wood', s, s, s, x, y + s / 2, z, WOOD2, 0, 0, ry);
    P().box('wood', s + 0.04, 0.08, s + 0.04, x, y + s - 0.1, z, WOOD, 0, 0, ry);
  }
  function sack(x, y, z, s = 1) {
    P().add('plaster', new THREE.SphereGeometry(0.28 * s, 8, 6), xf(x, y + 0.26 * s, z, 0, x, 0, 1, 1.15, 0.85), 0x9a8566);
    P().cyl('plaster', 0.11 * s, 0.07 * s, 0.14 * s, x, y + 0.62 * s, z, 0x8a755a, 6);
  }
  function table(x, z, len, y = 0, turn = 0, sides = [-1, 1]) {
    const t = pen(xf(x, y, z, 0, turn));
    if (hard) {
      for (const k of [-1.5, -0.5, 0.5, 1.5]) t.box('wood', len, 0.09, 0.194, 0, 0.78, k * 0.2, k % 1 > 0 ? WOOD2 : 0x67492f);
      t.box('wood', len - 0.1, 0.1, 0.06, 0, 0.24, 0, OLD); // stretcher through both legs, held by pegs
      for (const s of [-1, 1]) {
        t.box('wood', 0.16, 0.07, 0.74, s * (len / 2 - 0.2), 0.71, 0, WOOD);
        t.studs([-0.3, -0.1, 0.1, 0.3].map((z) => [s * (len / 2 - 0.2), 0.825, z]), WOOD, 0.018, 6, 'y', 'wood');
      }
    } else t.box('wood', len, 0.09, 0.8, 0, 0.78, 0, WOOD2);
    for (const s of [-1, 1]) {
      t.box('wood', 0.12, 0.74, 0.6, s * (len / 2 - 0.2), 0.37, 0, WOOD);
      t.box('wood', len, 0.08, 0.3, 0, 0.46, s * 0.68, OLD);
      for (const e of [-1, 1]) t.box('wood', 0.1, 0.44, 0.26, e * (len / 2 - 0.25), 0.22, s * 0.68, WOOD);
      t.cyl('metal', 0.06, 0.05, 0.14, s * len * 0.25, 0.9, s * 0.15, 0x8a8580, 8);
    }
    if (!turn) for (const s of sides) for (const e of [-1, 1]) seat(x + e * len / 4, z + s * 0.72, 0.5, s > 0 ? PI : 0, y);
    solid(x, z, turn ? 0.85 : len / 2, turn ? len / 2 : 0.85, y - 0.1, y + 0.85);
  }
  function hay(x, z, y = 0, ry = 0) {
    P().box('thatch', 1.1, 0.55, 0.65, x, y + 0.275, z, 0xc4a352, 0, 0, ry);
    for (const s of [-0.3, 0.3]) P().box('wood', 0.05, 0.57, 0.67, x + s * Math.cos(ry), y + 0.28, z - s * Math.sin(ry), OLD, 0, 0, ry);
  }
  function fire(x, y, z, s = 1) {
    for (let i = 0; i < 5; i++) P().add('glow', new THREE.ConeGeometry((0.14 - i * 0.012) * s, (0.3 + (i % 3) * 0.14) * s, 6), xf(x + (i - 2) * 0.13 * s, y + 0.18 * s, z + (i % 2) * 0.1 * s), [0xff6a1a, 0xffa52a, 0xffd060][i % 3]);
    for (const r of [-0.5, 0.5]) P().cyl('wood', 0.07 * s, 0.07 * s, 0.8 * s, x, y + 0.06, z, 0x2a1c12, 6, PI / 2, 0, r);
  }

  /** Beam end under an upper floor: `out` long toward +z, with a rounded nose. */
  function joist(x, y, z, out, t = 0.15, h = 0.18) {
    if (!hard) return P().box('wood', t, h, out, x, y, z, O.joist);
    const a = out / 2, b = h / 2;
    P().add('wood', plate([[-a, -b], [a - 0.16, -b], [a - 0.12, -b * 0.55], [a - 0.05, -b * 0.35], [a, 0], [a, b], [-a, b]], t, 0.01), xf(x, y, z, 0, -PI / 2), O.joist);
  }
  // ------------------------------------------------------------ houses
  let houseNo = 0;
  function house(l) {
    const i = houseNo++, r = rng(101 + i * 37), pick = (a) => a[Math.floor(r() * a.length)];
    const two = l.type === 'house';
    const w = l.w * (0.74 + r() * 0.13), d = l.d * (0.66 + r() * 0.13);
    const g = two ? 2.75 + r() * 0.2 : 2.7 + r() * 0.4, eave = two ? g + 2.15 + r() * 0.3 : g;
    const thatch = two ? r() < 0.3 : r() < 0.7;
    const axis = r() < (two ? 0.35 : 0.3) ? 'z' : 'x';
    const jet = two && i % 3 !== 1 ? 0.4 : 0;
    const plaster = pick(PLASTER), timber = pick([WOOD, 0x3a2a1e, 0x5a3c28]), rc = thatch ? pick(THATCH) : pick(TILE);
    const stoneGround = two && r() < 0.35, shut = pick([0x5a4632, 0x4d5a45, 0x6a3830, 0x3f4a58]);
    P().box('stone', w + 0.14, 0.75, d + 0.14, 0, 0.275, 0, STONE);
    P().box(stoneGround ? 'stone' : 'plaster', w, g - 0.5, d, 0, (g + 0.5) / 2, 0, stoneGround ? STONE : plaster);
    const uw = w, ud = d + jet, uz = jet / 2;
    if (two) {
      P().box('plaster', uw, eave - g, ud, 0, (g + eave) / 2, uz, plaster);
      P().box('wood', uw + 0.12, 0.2, ud + 0.12, 0, g, uz, timber);
      if (jet) for (let x = -w / 2 + 0.15; x <= w / 2; x += (w - 0.3) / 4) {
        O.joist = timber; joist(x, g - 0.18, d / 2 + jet / 2 - 0.05, jet + 0.2, 0.14, 0.16);
        P().beam('wood', [x, g - 0.8, d / 2 + 0.03], [x, g - 0.2, d / 2 + jet - 0.05], 0.1, timber);
      }
    }
    const doorU = (r() < 0.5 ? -1 : 1) * w * (0.12 + r() * 0.1);
    const winU = -Math.sign(doorU) * w * 0.27;
    faces(w, d).forEach(([f, len], k) => {
      if (!stoneGround) bevel = hard && k !== 2, framing(f, len, 0.65, g - 0.05, timber, k === 0 ? [[doorU - 0.8, doorU + 0.8], [winU - 0.65, winU + 0.65]] : []);
    });
    faces(uw, ud, uz).forEach(([f, len], k) => {
      if (two) bevel = hard && k !== 2, framing(f, len, g + 0.1, eave, timber);
      if (two && (k !== 2 || r() < 0.5)) for (const s of k % 2 ? [0] : [-1, 1]) windowAt(f, s * len * 0.24, g + 1.15, 0.7, 0.9, r() < 0.55, k === 0 ? shut : 0, timber);
    });
    bevel = hard;
    const [front, right, back, left] = faces(w, d).map((a) => a[0]);
    doorAt(front, doorU, 0.14);
    step(doorU, d / 2 + 0.4, 1.6, 0.7);
    windowAt(front, winU, 1.55, 0.8, 0.95, r() < 0.7, shut, timber);
    bevel = hard;
    for (const f of [right, left]) if (r() < 0.75) windowAt(f, r() - 0.5, 1.55, 0.65, 0.85, r() < 0.5, 0, timber);
    if (r() < 0.6) windowAt(back, r() * 2 - 1, 1.55, 0.6, 0.7, r() < 0.4, 0, timber);
    const span = (axis === 'x' ? ud : uw) / 2, rise = span * (thatch ? 1.05 + r() * 0.25 : 0.8 + r() * 0.3);
    roof({ w: uw, d: ud, cz: uz, eave, rise, axis, mat: thatch ? 'thatch' : 'tile', col: rc, over: thatch ? 0.55 : 0.4, gcol: plaster });
    if (axis === 'z') { // gable faces the square
      const f = face(0, ud / 2, 0, uz);
      f.box('wood', uw * 0.6, 0.14, 0.1, 0, eave + rise * 0.4, 0.04, timber);
      f.box('wood', 0.14, rise * 0.9, 0.1, 0, eave + rise * 0.45, 0.035, timber);
      windowAt(f, -0.5, eave + rise * 0.2, 0.45, 0.55, r() < 0.5, 0, timber);
    } else if (!thatch && r() < 0.8) { // dormer
      const dy = eave + rise * 0.22, dz = uz + ud / 2 * 0.72;
      P().box('plaster', 1.2, 1.1, 1.1, 0, dy + 0.45, dz - 0.4, plaster);
      roof({ w: 1.2, d: 1.2, cz: dz - 0.4, eave: dy + 1, rise: 0.55, axis: 'z', col: rc, over: 0.2, gcol: plaster });
      windowAt(face(0, dz + 0.15), 0, dy + 0.55, 0.55, 0.6, r() < 0.6, 0, timber);
    }
    chimney((r() < 0.5 ? -1 : 1) * (w / 2 - 0.55), -d * 0.14, eave + rise + 0.5);
    if (r() < 0.45) { // lean-to
      const s = r() < 0.5 ? -1 : 1, lx = s * (w / 2 + 0.7);
      P().box('wood', 1.4, 1.9, d * 0.6, lx, 0.9, -d * 0.15, OLD);
      P().box(thatch ? 'thatch' : 'tile', 1.85, 0.14, d * 0.6 + 0.5, lx + s * 0.05, 2.15, -d * 0.15, rc, -s * 0.35);
      doorAt(face(0, d * 0.15, lx), 0, 0, 0.8, 1.6);
      solid(lx, -d * 0.15, 0.7, d * 0.3, -0.2, 2.1);
    } else if (r() < 0.7) { barrel(-w / 2 - 0.45, d / 2 - 0.5); crate(-w / 2 - 0.45, 0, d / 2 - 1.4, 0.55, 0.3); solid(-w / 2 - 0.45, d / 2 - 1.4, 0.3, 0.3, 0, 0.55); }
    solid(0, 0, w / 2 + 0.07, d / 2 + 0.07, -0.3, eave);
    if (i % 2 === 0) lantern(front, doorU - Math.sign(doorU) * 0.95, 2.05);
    if (l.id === 'bakery') {
      if (hard) { bracket(front, w / 2 - 0.4, 2.75, 0.85); front.box('metal', 0.02, 0.1, 0.02, w / 2 - 0.4, 2.7, 0.65, IRON); }
      else front.box('metal', 0.05, 0.05, 0.8, w / 2 - 0.4, 2.75, 0.4, IRON);
      front.add('plain', new THREE.TorusGeometry(0.24, 0.08, 6, 14), xf(w / 2 - 0.4, 2.35, 0.65, 0, PI / 2), 0xb87a30);
      table(-w * 0.28, d / 2 + 0.9, 1.6, 0, 0, [1]);
      for (let k = 0; k < 5; k++) P().add('plain', new THREE.SphereGeometry(0.13, 8, 5), xf(-w * 0.28 - 0.6 + k * 0.3, 0.9, d / 2 + 0.9, 0, 0, 0, 1.2, 0.6, 0.9), 0xb07636);
    }
  }

  // ------------------------------------------------------------ tavern
  function tavern() {
    const w = 11.4, d = 8.6, th = 0.35, H = 3.45, eave = 5.7;
    const door = { u: 0, w: 1.7, y0: 0, y1: 2.45 };
    const win = (u) => ({ u, w: 1.2, y0: 1.05, y1: 2.3 });
    faces(w, d).forEach(([f, len, ry], k) => {
      const l = k % 2 ? len - 2 * th : len;
      const holes = k === 0 ? [door, win(-3.6), win(3.6)] : k === 1 ? [win(1.8)] : k === 2 ? [win(2.8)] : [];
      wall(f, ry, l, th, 0, H, holes, 'plaster', 0xcdbb98);
      wall(f, ry, l, th, -0.2, 0.7, holes, 'stone', STONE, false, 0.1);
      framing(f, len, 0.7, H, WOOD, holes.map((o) => [o.u - o.w / 2 - 0.15, o.u + o.w / 2 + 0.15]));
      for (const o of holes) if (o !== door) {
        f.box('win', o.w, o.y1 - o.y0, 0.04, o.u, (o.y0 + o.y1) / 2, -th / 2, WARM);
        for (const z of [0.06, -th - 0.03]) {
          for (const y of [o.y0, o.y1, (o.y0 + o.y1) / 2]) f.box('wood', o.w + 0.16, 0.09, 0.12, o.u, y, z, WOOD);
          for (const s of [-0.5, 0, 0.5]) f.box('wood', 0.09, o.y1 - o.y0, 0.1, o.u + s * o.w, (o.y0 + o.y1) / 2, z, WOOD);
        }
      }
    });
    const front = face(0, d / 2);
    for (const s of [-1, 1]) front.box('wood', 0.18, 2.55, th + 0.16, s * 0.94, 1.27, -th / 2, WOOD);
    front.box('wood', 2.2, 0.22, th + 0.2, 0, 2.56, -th / 2, WOOD);
    P().box('wood', 0.08, 2.25, 0.85, -0.93, 1.28, d / 2 - th - 0.46, WOOD2); // door leaf swung in
    P().box('wood', w - 2 * th, 0.25, d - 2 * th, 0, 0.025, 0, 0x76573a);
    solid(0, 0, w / 2 - th, d / 2 - th, -0.3, 0.15);
    step(0, d / 2 - 0.1, 1.7, 0.7, 0.15);
    // ceiling, beams and upper storey
    P().box('wood', w + 0.1, 0.14, d + 0.1, 0, H - 0.01, 0, OLD);
    for (let x = -4.4; x <= 4.5; x += 2.2) P().box('wood', 0.22, 0.2, d - 2 * th, x, H - 0.17, 0, WOOD);
    P().box('plaster', w, eave - H, d + 0.7, 0, (H + eave) / 2 + 0.07, 0.35, 0xd6c6a4);
    for (let x = -5.4; x <= 5.5; x += 1.8) { O.joist = WOOD; joist(x, H - 0.02, d / 2 + 0.33, 0.7, 0.18, 0.2); }
    faces(w, d + 0.7, 0.35).forEach(([f, len], k) => {
      framing(f, len, H + 0.07, eave + 0.05, WOOD);
      for (const u of k % 2 ? [-1.6, 1.6] : [-3.4, -0.9, 2.2]) windowAt(f, u, H + 1.25, 0.8, 1.0, k !== 2 || u > 0, k === 0 ? 0x6a3830 : 0);
    });
    roof({ w, d: d + 0.7, cz: 0.35, eave: eave + 0.07, rise: 3.5, col: TILE[0], gcol: 0xd6c6a4 });
    // fireplace on the left wall
    const fx = -w / 2 + th;
    for (const s of [-1, 1]) P().box('stone', 0.7, 1.5, 0.3, fx + 0.33, 0.9, s * 0.9, STONE);
    P().box('stone', 0.85, 0.3, 2.3, fx + 0.4, 1.75, 0, STONE2);
    P().box('stone', 0.5, 1.45, 1.5, fx + 0.23, 2.6, 0, STONE);
    P().box('plain', 0.04, 1.4, 1.5, fx + 0.02, 0.85, 0, 0x14100d);
    P().box('stone', 0.9, 0.12, 2.1, fx + 0.45, 0.19, 0, STONE2);
    fire(fx + 0.4, 0.25, 0, 1.3);
    solid(fx + 0.4, 0, 0.45, 1.1, 0, 2);
    lamp(fx + 1, 1, 0, 2, 0xff8a30);
    chimney(-w / 2 - 0.1, 0, 10.4, 0);
    solid(-w / 2 - 0.3, 0, 0.3, 0.4, -0.2, 4);
    // bar, barrels and shelves
    P().box('wood', 0.6, 1.05, 4.2, 3.4, 0.67, -1.4, WOOD);
    P().box('wood', 0.85, 0.09, 4.4, 3.4, 1.23, -1.4, WOOD2);
    solid(3.4, -1.4, 0.43, 2.2, 0, 1.28);
    for (let z = -3.5; z <= 0.6; z += 0.82) { barrel(4.9, z, 0.15, 0.85); P().cyl('metal', 0.06, 0.05, 0.16, 3.4, 1.36, z, 0x8a8580, 8); }
    for (const y of [1.6, 2.15]) {
      P().box('wood', 0.3, 0.06, 4, w / 2 - th - 0.15, y, -1.4, WOOD2);
      for (let z = -3.2; z < 0.5; z += 0.34) P().cyl('plain', 0.07, 0.09, 0.22 + (z * z % 0.1), w / 2 - th - 0.15, y + 0.15, z, z * 10 % 2 ? 0x5a4a30 : 0x35503a, 7);
    }
    table(-3, -2.5, 2.2, 0.15); table(0.6, -2.5, 2.2, 0.15); table(-3, 2.4, 2, 0.15); table(3.4, 2.5, 2, 0.15);
    for (const x of [-1.6, 2]) { // hanging candle wheels
      P().box('metal', 0.03, 0.65, 0.03, x, 3.0, 0, IRON);
      P().add('wood', new THREE.TorusGeometry(0.45, 0.04, 5, 16), xf(x, 2.68, 0, PI / 2), WOOD);
      for (let a = 0; a < 6; a++) P().box('glow', 0.05, 0.14, 0.05, x + Math.cos(a) * 0.45, 2.79, Math.sin(a) * 0.45, 0xffd080);
      lamp(x, 2.6, 0, 1);
    }
    // sign, benches, lanterns
    if (hard) {
      bracket(front, 2.0, 3.25, 1.35);
      for (const s of [-1, 1]) {
        front.box('wood', 0.13, 0.07, 1.02, 2.0, 2.75 + s * 0.35, 0.8, WOOD);
        front.box('wood', 0.126, 0.7, 0.07, 2.0, 2.75, 0.8 + s * 0.47, WOOD);
        for (const e of [-1, 1]) front.studs([[2.0 + e * 0.065, 2.75 + s * 0.35, 0.33], [2.0 + e * 0.065, 2.75 + s * 0.35, 1.27]], IRON, 0.02, 6, e > 0 ? 'x' : '-x');
      }
    } else front.box('metal', 0.06, 0.06, 1.3, 2.0, 3.25, 0.65, IRON);
    front.box('wood', 0.09, 0.7, 0.95, 2.0, 2.75, 0.8, WOOD2);
    for (const s of [-1, 1]) {
      front.shape('plain', [[-0.3, 0.05], [-0.1, 0.12], [0, 0.25], [0.08, 0.1], [0.3, -0.02], [0.05, -0.05], [-0.05, -0.2], [-0.15, -0.05]], 0.02, 2.0 + s * 0.06, 2.75, 0.8, 0x1e1a18, PI / 2);
      front.box('metal', 0.02, 0.2, 0.02, 2.0, 3.15, 0.8 + s * 0.35, IRON);
    }
    for (const x of [-4.4, -2.5, 4.2]) { P().box('wood', 1.6, 0.09, 0.45, x, 0.47, d / 2 + 0.55, WOOD2); for (const s of [-0.6, 0.6]) P().box('wood', 0.12, 0.45, 0.4, x + s, 0.22, d / 2 + 0.55, WOOD); solid(x, d / 2 + 0.55, 0.8, 0.23, 0, 0.52); for (const s of [-0.4, 0.4]) seat(x + s, d / 2 + 0.57, 0.515); }
    barrel(5.2, d / 2 + 0.55);
    lantern(front, -1.45, 2.25); lantern(front, 1.45, 2.25);
  }

  // ------------------------------------------------------------ chapel
  function chapel() {
    const w = 8, L = 14.2, th = 0.6, H = 6, z0 = -0.4, S = 0x928d83;
    const lancet = (f, u, y, ww, h, z) => {
      const a = ww / 2;
      f.shape('win', [[-a, 0], [a, 0], [a, h - ww], [a * 0.6, h - ww * 0.4], [0, h], [-a * 0.6, h - ww * 0.4], [-a, h - ww]], 0.04, u, y, z, 0xd9925a);
      for (const s of [-1, 1]) {
        f.box('stone', 0.16, h - ww, 0.14, u + s * a, y + (h - ww) / 2, z, STONE2);
        f.beam('stone', [u + s * a, y + h - ww, z], [u + s * a * 0.6, y + h - ww * 0.4, z], 0.16, STONE2);
        f.beam('stone', [u + s * a * 0.6, y + h - ww * 0.4, z], [u, y + h + 0.03, z], 0.17, STONE2);
      }
      f.box('stone', ww + 0.3, 0.14, 0.24, u, y - 0.05, z, STONE2);
      f.box('metal', 0.04, h - 0.1, 0.07, u, y + h / 2, z, IRON);
      for (let k = 0.5; k < h - ww; k += 0.55) f.box('metal', ww, 0.03, 0.06, u, y + k, z, IRON);
    };
    const door = { u: 0, w: 2, y0: 0, y1: 2.9 };
    faces(w, L, z0).forEach(([f, len, ry], k) => {
      wall(f, ry, k % 2 ? len - 2 * th : len, th, -0.2, H, k === 0 ? [door] : [], 'stone', S);
      const us = k % 2 ? [-4.2, 0, 4.2] : k === 2 ? [0] : [-2.7, 2.7];
      for (const u of us) for (const z of [0.03, -th - 0.03]) lancet(f, u, k === 2 ? 2.4 : 1.7, k === 2 ? 1.5 : 0.85, k === 2 ? 4 : 3.2, z);
      if (k % 2) for (const u of [-len / 2 + 0.45, -2.1, 2.1, len / 2 - 0.45]) {
        f.box('stone', 0.6, 3.6, 0.75, u, 1.6, 0.36, STONE2);
        f.box('stone', 0.56, 2, 0.45, u, 4.3, 0.21, STONE2);
        f.box('stone', 0.62, 0.14, 0.9, u, 3.42, 0.36, S, 0, 0.6);
        solid(Math.sign(Math.sin(ry)) * (w / 2 + 0.36), z0 - Math.sign(Math.sin(ry)) * u, 0.38, 0.3, -0.2, 3.5);
      }
    });
    const front = face(0, L / 2, 0, z0);
    for (const s of [-1, 1]) {
      front.box('stone', 0.3, 2.9, th + 0.2, s * 1.14, 1.45, -th / 2, STONE2);
      front.beam('stone', [s * 1.14, 2.9, 0.05], [0, 3.9, 0.05], 0.3, STONE2);
      P().box('wood', 0.1, 2.75, 0.98, s * 1.05, 1.5, z0 + L / 2 - th - 0.52, WOOD2); // open leaves
      if (hard) for (const y of [0.6, 1.5, 2.4]) {
        P().add('metal', strap(0.86, 0.1, 0.016), xf(s * 0.993, y, z0 + L / 2 - th - 0.05, 0, PI / 2), IRON);
        P().studs([0.2, 0.45].map((t) => [s * 0.985, y, z0 + L / 2 - th - t]), IRON, 0.02, 4, s > 0 ? '-x' : 'x');
      }
    }
    front.shape('wood', [[-1, 0], [1, 0], [0, 0.85]], 0.08, 0, 2.9, 0.02, WOOD);
    lantern(front, 1.7, 2.3);
    P().box('cobble', w - 2 * th, 0.25, L - 2 * th, 0, 0.025, z0, 0x8d877c);
    solid(0, z0, w / 2 - th, L / 2 - th, -0.3, 0.15);
    step(0, z0 + L / 2 - 0.1, 2.3, 1, 0.15);
    roof({ w, d: L, cz: z0, eave: H, rise: 4.3, axis: 'z', col: TILE[2], gable: 'stone', gcol: S, over: 0.35 });
    for (let z = -5; z <= 5; z += 2.5) {
      P().box('wood', w - th, 0.22, 0.22, 0, H - 0.12, z0 + z, WOOD);
      P().box('wood', 0.16, 3.7, 0.16, 0, H + 1.85, z0 + z, WOOD);
      for (const s of [-1, 1]) P().beam('wood', [s * (w / 2 - th), H - 1.2, z0 + z], [s * 2.2, H - 0.2, z0 + z], 0.16, WOOD);
    }
    // bell tower over the entrance bay
    const tz = z0 + L / 2 - 1.9, T = 3.6;
    P().box('stone', T, 7.6, T, 0, H + 3.85, tz, S);
    P().box('stone', T + 0.35, 0.25, T + 0.35, 0, 10.6, tz, STONE2);
    P().box('stone', T + 0.4, 0.3, T + 0.4, 0, 13.7, tz, STONE2);
    if (hard) for (const a of [-1, 1]) for (const b of [-1, 1]) for (let i = 0; i < 15; i++) { // corner stones, long and short in turn
      const y = 6.4 + i * 0.5, long = i % 2 ? 0.62 : 0.36, wide = i % 2 ? 0.36 : 0.62;
      if (Math.abs(y - 10.6) > 0.36 && y < 13.4) P().box('stone', long, 0.47, wide, a * (T / 2 + 0.035 - long / 2), y, tz + b * (T / 2 + 0.035 - wide / 2), i % 3 ? STONE : STONE2);
    }
    faces(T, T, tz).forEach(([f]) => {
      for (const u of [-0.6, 0.6]) { f.shape('plain', [[-0.35, 0], [0.35, 0], [0.35, 1.4], [0, 2], [-0.35, 1.4]], 0.04, u, 11, 0.03, 0x121318); for (let y = 11.2; y < 12.5; y += 0.35) f.box('wood', 0.72, 0.07, 0.18, u, y, 0.08, OLD, 0, 0.5); }
    });
    lancet(front, 0, 6.6, 0.9, 2.6, 0.06);
    P().cyl('tile', 0.05, T * 0.74, 6.6, 0, 17.1, tz, TILE[2], 4, 0, 0, PI / 4);
    P().box('metal', 0.09, 1.1, 0.09, 0, 20.8, tz, IRON);
    P().box('metal', 0.6, 0.09, 0.09, 0, 20.95, tz, IRON);
    // pews and altar
    for (let z = -2.6; z <= 3.6; z += 1.25) for (const s of [-1, 1]) {
      const x = s * 2.1;
      P().box('wood', 2.2, 0.09, 0.42, x, 0.6, z0 + z, WOOD2);
      P().box('wood', 2.2, 0.6, 0.07, x, 0.85, z0 + z + 0.24, WOOD2);
      for (const e of [-1.08, 1.08]) P().box('wood', 0.1, 0.9, 0.55, x + e, 0.6, z0 + z + 0.03, WOOD);
      solid(x, z0 + z + 0.03, 1.13, 0.28, 0, 1.15);
      seat(x - s * 0.55, z0 + z - 0.02, 0.495, PI, 0.15, true); // the end by the aisle
    }
    const az = z0 - L / 2 + 1.6;
    P().box('stone', 3.6, 0.2, 2, 0, 0.23, az, STONE2); solid(0, az, 1.8, 1, 0, 0.33);
    P().box('stone', 1.9, 0.9, 0.8, 0, 0.78, az - 0.2, S); solid(0, az - 0.2, 0.95, 0.4, 0, 1.25);
    P().box('plain', 2, 0.05, 0.9, 0, 1.25, az - 0.2, 0xb8ae98);
    P().box('plain', 0.6, 0.6, 0.02, 0, 0.98, az + 0.27, 0x6a2622);
    P().box('metal', 0.08, 0.8, 0.08, 0, 1.68, az - 0.3, 0xa88a4a); P().box('metal', 0.42, 0.08, 0.08, 0, 1.85, az - 0.3, 0xa88a4a);
    for (const x of [-0.8, -0.6, 0.6, 0.8]) { P().cyl('plain', 0.035, 0.035, 0.34, x, 1.44, az - 0.15, 0xe6dcc0, 6); P().box('glow', 0.04, 0.09, 0.04, x, 1.66, az - 0.15, 0xffd080); }
    lamp(0, 1.9, az + 0.2, 1); lamp(0, 3.2, z0 + 1, 1);
  }

  // ------------------------------------------------------------ work buildings
  function posts(list, h, t = 0.25) {
    for (const [x, z] of list) {
      P().box('wood', t, h, t, x, h / 2, z, WOOD);
      if (hard) {
        P().add('stone', block(t + 0.2, 0.36, t + 0.2, 0.06), xf(x, 0.1, z), STONE);
        P().box('metal', t + 0.024, 0.05, t + 0.024, x, 0.33, z, IRON);
        for (const s of [-1, 1]) P().studs([[x, 0.33, z + s * (t / 2 + 0.012)]], IRON, 0.02, 6, s > 0 ? 'z' : '-z');
      } else P().box('stone', t + 0.2, 0.3, t + 0.2, x, 0.1, z, STONE);
      solid(x, z, t / 2, t / 2, -0.2, h);
    }
  }
  /** Knee braces from a row of posts up to the beam at height y, pegged at both ends. */
  function knees(xs, y, z, ends) {
    if (hard) for (const x of xs) for (const s of [-1, 1]) if (Math.abs(x + s) < ends) {
      P().beam('wood', [x + s * 0.06, y - 0.75, z], [x + s * 0.7, y - 0.06, z], 0.13, OLD, 0.13);
      P().studs([[x + s * 0.17, y - 0.63, z + 0.065], [x + s * 0.57, y - 0.2, z + 0.065]], WOOD2, 0.022, 6, 'z', 'wood');
    }
  }
  function smithy() {
    knees([-3.4, 0, 3.4], 3.15, 3, 3.4);
    posts([[-3.4, 3], [0, 3], [3.4, 3], [-3.4, -3], [3.4, -3], [0, -3]], 3.1);
    for (const z of [-3, 3]) P().box('wood', 7.2, 0.22, 0.24, 0, 3.15, z, WOOD);
    for (const x of [-3.4, 3.4]) P().box('wood', 0.22, 0.22, 6.2, x, 3.12, 0, WOOD);
    P().box('stone', 6.8, 2.4, 0.35, 0, 1.1, -3, STONE); solid(0, -3, 3.4, 0.18, -0.2, 2.3);
    P().box('wood', 0.2, 1.6, 6, -3.4, 0.75, 0, OLD); solid(-3.4, 0, 0.1, 3, -0.2, 1.55);
    roof({ w: 7.2, d: 6.4, eave: 3.26, rise: 2.1, col: TILE[1], gable: 'wood', gcol: OLD });
    P().box('stone', 2, 0.9, 1.4, -1.6, 0.4, -2, STONE2); solid(-1.6, -2, 1, 0.7, -0.2, 0.95);
    P().box('glow', 1.3, 0.06, 0.8, -1.6, 0.87, -1.9, 0xc8420e);
    fire(-1.6, 0.86, -1.9, 0.8);
    P().cyl('stone', 0.5, 1.2, 1.2, -1.6, 2.4, -2.2, STONE, 4, 0, 0, PI / 4);
    chimney(-1.6, -2.4, 6.6, 2.9);
    lamp(-1.6, 1.5, -1.2, 2, 0xff7020);
    P().cyl('wood', 0.3, 0.36, 0.55, 0.6, 0.27, -0.4, OLD);
    if (hard) {
      const steel = 0x5a5a64, n = pen(xf(0.6, 0.545, -0.4));
      n.add('metal', plate([[-0.2, 0], [0.2, 0], [0.2, 0.05], [0.1, 0.1], [0.08, 0.17], [0.17, 0.24], [0.2, 0.27], [0.2, 0.365], [-0.36, 0.365], [-0.36, 0.31], [-0.14, 0.24], [-0.08, 0.17], [-0.1, 0.1], [-0.2, 0.05]], 0.17, 0.008), xf(), steel); // side view: feet, waist, face and heel
      n.box('metal', 0.44, 0.06, 0.28, 0, 0.03, 0, IRON);
      n.add('metal', turned([[0.08, 0], [0.055, 0.2], [0.015, 0.36]], 10, 0.006), xf(0.19, 0.285, 0, 0, 0, -PI / 2 + 0.14), steel);
      n.studs([[-0.17, 0.06, 0.1], [0.17, 0.06, 0.1], [-0.17, 0.06, -0.1], [0.17, 0.06, -0.1]], IRON, 0.02, 6, 'y');
      n.add('metal', band(0.345, 0.33, 0.05, 0.02), xf(0, -0.2, 0), IRON); // hoop on the log
      n.box('metal', 0.06, 0.06, 0.15, -0.12, 0.396, 0.02, IRON, 0, 0, 0.5); // hammer
      n.cyl('wood', 0.014, 0.018, 0.34, -0.27, 0.386, -0.06, WOOD2, 6, PI / 2, 0, 0.5);
      for (const x of [1.72, 2.68]) P().box('metal', 0.05, 0.516, 0.624, x, 0.25, -2.2, IRON); // tub: bands and rim
      for (const z of [-0.27, 0.27]) P().box('wood', 1.42, 0.07, 0.08, 2.2, 0.52, -2.2 + z, WOOD);
      for (const x of [-0.67, 0.67]) P().box('wood', 0.08, 0.07, 0.5, 2.2 + x, 0.52, -2.2, WOOD);
      for (const s of [-1, 1]) P().beam('metal', [1.95 + s * 0.04, 0.35, -2.1], [1.95 - s * 0.05, 0.98, -1.86], 0.018, IRON); // tongs
      for (const s of [-1, 1]) P().box('metal', 0.05, 0.1, 1.72, -1.6 + s * 0.84, 1.83, -2.2, IRON); // edge of the hood
      P().box('metal', 1.73, 0.1, 0.05, -1.6, 1.83, -1.36, IRON);
      P().studs([-0.7, -0.35, 0, 0.35, 0.7].map((x) => [x - 1.6, 1.83, -1.335]), IRON, 0.02, 6);
      for (const s of [-1, 1]) P().box('stone', 0.12, 0.12, 1.42, -1.6 + s * 0.95, 0.9, -2, STONE);
      P().box('stone', 1.8, 0.12, 0.12, -1.6, 0.9, -1.35, STONE);
    } else {
    P().box('metal', 0.34, 0.2, 0.24, 0.6, 0.65, -0.4, IRON);
    P().box('metal', 0.75, 0.16, 0.3, 0.6, 0.83, -0.4, 0x4a4a52);
    P().add('metal', new THREE.ConeGeometry(0.11, 0.42, 8), xf(1.18, 0.84, -0.4, 0, 0, -PI / 2), 0x4a4a52);
    }
    round(0.6, -0.4, 0.45, 0.9);
    P().box('wood', 1.4, 0.5, 0.6, 2.2, 0.25, -2.2, OLD); P().box('plain', 1.25, 0.02, 0.46, 2.2, 0.51, -2.2, 0x1d2a30); solid(2.2, -2.2, 0.7, 0.3, 0, 0.5);
    P().box('wood', 2.4, 0.1, 0.1, 1.6, 1.9, -2.76, WOOD);
    for (let i = 0; i < 6; i++) { P().box('metal', 0.04, 0.7, 0.04, 0.65 + i * 0.38, 1.55, -2.74, IRON, (i % 3 - 1) * 0.08); P().box('metal', 0.2, 0.12, 0.08, 0.65 + i * 0.38, 1.2, -2.73, IRON); }
    barrel(2.9, 1.2);
  }
  function hall() {
    const w = 9.2, d = 8, g = 3, eave = 5.8;
    P().box('stone', w, g + 0.2, d, 0, g / 2 - 0.1, 0, STONE);
    P().box('plaster', w + 0.1, eave - g, d + 0.3, 0, (g + eave) / 2, 0.15, 0xc9b896);
    P().box('wood', w + 0.24, 0.24, d + 0.44, 0, g, 0.15, WOOD);
    faces(w + 0.1, d + 0.3, 0.15).forEach(([f, len], k) => {
      framing(f, len, g + 0.1, eave, WOOD, k === 1 ? [[-3.6, -1.6]] : []);
      for (const u of k === 1 ? [0.2, 2.4] : [-2.8, 0, 2.8]) windowAt(f, u, g + 1.4, 0.8, 1.2, k === 0 || u > 1, 0);
    });
    roof({ w: w + 0.1, d: d + 0.3, cz: 0.15, eave, rise: 4, col: TILE[3], gcol: 0xc9b896, over: 0.55 });
    const front = face(0, d / 2);
    doorAt(front, 0, 0.14, 1.8, 2.3); step(0, d / 2 + 0.45, 2.6, 0.8);
    for (const u of [-3, 3]) windowAt(front, u, 1.6, 0.6, 1.0, true, 0);
    lantern(front, -1.6, 2.3); lantern(front, 1.6, 2.3);
    for (const x of [-3.2, 3.2]) chimney(x, -1.6, 10.6, 5);
    // outside stair up the right side, to a door on the upper floor
    const sx = w / 2 + 0.66;
    for (let i = 0; i < 12; i++) {
      const top = 0.25 * (i + 1), z = 3.6 - i * 0.4;
      P().box('stone', 1.15, top + 0.1, 0.4, sx, top / 2 - 0.05, z, i % 2 ? STONE : STONE2);
      solid(sx, z, 0.58, 0.2, -0.2, top);
    }
    P().box('stone', 1.15, 3.1, 2.4, sx, 1.45, -2.2, STONE); solid(sx, -2.2, 0.58, 1.2, -0.2, 3);
    P().beam('wood', [sx + 0.55, 1.2, 3.6], [sx + 0.55, 3.95, -1], 0.1, WOOD);
    P().box('wood', 0.1, 0.1, 2.4, sx + 0.55, 3.95, -2.2, WOOD);
    for (let z = 3.6; z >= -3.4; z -= 1.15) P().box('wood', 0.11, 0.95, 0.11, sx + 0.55, Math.min(3.5, 0.72 + (3.6 - z) * 0.6), z, WOOD);
    P().box('wood', 1.15, 0.95, 0.1, sx, 3.5, -3.35, WOOD); solid(sx, -3.35, 0.58, 0.08, 3, 4);
    solid(sx + 0.6, -2.2, 0.06, 1.2, 3, 4);
    for (let i = 0; i < 12; i += 2) solid(sx + 0.6, 3.4 - i * 0.4, 0.06, 0.4, 0.25 * i, 0.25 * i + 1.45);
    doorAt(face(PI / 2, (w + 0.1) / 2), 2.6, 3.02, 1.1, 2.05);
    solid(0, 0, w / 2, d / 2, -0.3, eave);
  }
  function stable() {
    P().box('wood', 11.4, 2.8, 0.25, 0, 1.3, -3, OLD); solid(0, -3, 5.7, 0.13, -0.2, 2.7);
    for (const x of [-5.6, 5.6]) { P().box('wood', 0.25, 2.8, 6, x, 1.3, 0, OLD); solid(x, 0, 0.13, 3, -0.2, 2.7); }
    knees([-5.6, -2.8, 0, 2.8, 5.6], 2.95, 3, 5.6);
    posts([[-5.6, 3], [-2.8, 3], [0, 3], [2.8, 3], [5.6, 3]], 2.9);
    P().box('wood', 11.5, 0.22, 0.24, 0, 2.95, 3, WOOD);
    roof({ w: 11.5, d: 6.2, eave: 3.0, rise: 2.3, mat: 'thatch', col: THATCH[1], gable: 'wood', gcol: OLD });
    for (const x of [-2.8, 0, 2.8]) { P().box('wood', 0.14, 1.3, 3.8, x, 0.65, -1.1, WOOD2); solid(x, -1.1, 0.07, 1.9, -0.2, 1.3); }
    for (const x of [-4.2, -1.4, 1.4, 4.2]) {
      P().box('wood', 1.8, 0.35, 0.55, x, 0.75, -2.6, WOOD);
      P().box('thatch', 1.6, 0.2, 0.4, x, 0.98, -2.6, 0xc4a352);
      P().box('thatch', 2.3, 0.08, 2.8, x, 0.03, -1.2, 0x9c8448);
    }
    hay(-4.6, 1.6); hay(-4.6, 1.6, 0.55, 0.2); hay(4.5, 0.9, 0, 1.4);
    solid(-4.6, 1.6, 0.55, 0.33, 0, 1.1); solid(4.5, 0.9, 0.33, 0.55, 0, 0.55);
    lantern(face(0, 3.1), 0.05, 2.3);
  }
  function barn() {
    const w = 9, d = 10.4, H = 3.8, th = 0.25;
    faces(w, d).forEach(([f, len, ry], k) => {
      wall(f, ry, k % 2 ? len - 2 * th : len, th, -0.2, H, k === 0 ? [{ u: 0, w: 3.4, y0: 0, y1: 3.2 }] : [], 'wood', 0x6a4e38);
      for (let u = -len / 2 + 0.1; u <= len / 2; u += (len - 0.2) / 4) if (k || Math.abs(u) > 1.9) f.box('wood', 0.22, H, 0.12, u, H / 2, 0.04, WOOD);
      f.box('wood', len + 0.1, 0.2, 0.14, 0, H - 0.1, 0.05, WOOD);
    });
    for (const s of [-1, 1]) { // big doors ajar
      const a = s < 0 ? 1.15 : 0.45, hx = s * 1.72, hz = d / 2 + 0.1;
      const x = hx - s * Math.cos(a) * 0.83, z = hz + Math.sin(a) * 0.83;
      const lf = pen(xf(x, 0, z, 0, s * a));
      lf.box('wood', 1.66, 3.1, 0.1, 0, 1.6, 0, WOOD2);
      for (const y of [0.5, 2.7]) lf.box('wood', 1.66, 0.16, 0.06, 0, y, 0.08, WOOD);
      if (hard) for (const y of [0.5, 2.7]) {
        lf.add('metal', strap(1.3, 0.1, 0.016), xf(s * 0.82, y, 0.118, 0, s > 0 ? PI : 0), IRON);
        lf.studs([0.15, 0.45, 0.75].map((t) => [s * (0.82 - t), y, 0.126]), IRON, 0.02);
      }
      lf.beam('wood', [-0.75, 0.6, 0.08], [0.75, 2.6, 0.08], 0.14, WOOD, 0.05);
      solid(x, z, 0.83, 0.07, -0.2, 3.1, s * a);
    }
    roof({ w, d, eave: H, rise: 3.8, axis: 'z', mat: 'thatch', col: THATCH[0], gable: 'wood', gcol: 0x6a4e38 });
    for (let i = 0; i < 10; i++) { const x = -3.4 + (i % 3) * 1.15, z = -4.3 + Math.floor(i / 3) * 0.7; hay(x, z, i === 9 ? 0.55 : 0); }
    solid(-2.25, -3.3, 1.75, 1.5, 0, 1.1);
    crate(3.3, 0, -4, 0.9); crate(3.4, 0.9, -4, 0.6, 0.4); solid(3.3, -4, 0.45, 0.45, 0, 1.5);
    sack(3.4, 0, -2.8); sack(3.5, 0, -2.2, 0.9); barrel(3.6, -0.6);
    lantern(face(0, d / 2), -2.4, 2.4);
  }

  const kinds = { tavern, chapel, smithy, hall, stable, barn, house, cottage: house };
  for (const l of LOTS) { at(l.x, l.z, l.rot); kinds[l.type](l); }

  // ------------------------------------------------------------ market square
  at(0, 0);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * PI * 2;
    for (let k = 0; k < 3; k++) { const b = a + (k % 2) * 0.19; P().box('stone', 0.43, 0.3, 0.34, Math.sin(b) * 1.05, 0.15 + k * 0.31, Math.cos(b) * 1.05, k % 2 ? STONE2 : STONE, 0, 0, b); }
    P().box('stone', 0.5, 0.1, 0.46, Math.sin(a) * 1.05, 0.96, Math.cos(a) * 1.05, 0x9a958a, 0, 0, a);
  }
  P().cyl('metal', 0.9, 0.9, 0.04, 0, 0.3, 0, 0x151d20, 16);
  if (!ctx.staged) { // the circle behind a game leaves the roof off, so it hides nobody
    for (const s of [-1, 1]) P().box('wood', 0.16, 2.4, 0.16, s * 1.08, 1.6, 0, WOOD);
    P().cyl('wood', 0.09, 0.09, 2.3, 0, 2.05, 0, WOOD2, 8, PI / 2);
    P().box('plain', 0.025, 0.7, 0.025, 0.1, 1.65, 0, 0xa89870);
    if (hard) {
      const w = P();
      for (const s of [-1, 1]) {
        w.box('metal', 0.18, 0.16, 0.18, s * 1.08, 2.05, 0, IRON); // bearing round the post
        w.studs([[s * 1.08 - 0.05, 2.05, 0.09], [s * 1.08 + 0.05, 2.05, 0.09]], IRON, 0.018, 6);
        w.add('stone', block(0.3, 0.2, 0.3, 0.04), xf(s * 1.08, 1.06, 0), STONE);
        for (const e of [-1, 1]) { w.beam('wood', [s * 1.08, 2.2, e * 0.06], [s * 1.08, 2.62, e * 0.5], 0.08, WOOD); w.studs([[s * 1.17, 2.56, e * 0.44]], IRON, 0.018, 6, 'x'); }
      }
      w.cyl('metal', 0.025, 0.025, 0.2, 1.24, 2.05, 0, IRON, 8, PI / 2); // crank
      w.box('metal', 0.03, 0.36, 0.05, 1.32, 1.9, 0, IRON);
      w.cyl('wood', 0.026, 0.022, 0.2, 1.43, 1.76, 0, WOOD2, 8, PI / 2);
      for (let i = 0; i < 6; i++) w.add('plain', new THREE.TorusGeometry(0.095, 0.014, 4, 10), xf(0.03 + i * 0.028, 2.05, 0, 0, PI / 2), 0xa89870);
      for (const [y, r] of [[1.07, 0.168], [1.26, 0.193]]) w.add('metal', band(r, r + 0.004, 0.035, 0.012), xf(0.1, y, 0), IRON);
      w.add('metal', new THREE.TorusGeometry(0.17, 0.008, 4, 10, PI), xf(0.1, 1.29, 0, 0, 0, 0), IRON); // bail
    }
    P().cyl('wood', 0.19, 0.15, 0.3, 0.1, 1.16, 0, WOOD2); if (!hard) P().cyl('metal', 0.195, 0.195, 0.04, 0.1, 1.25, 0, IRON);
    roof({ w: 2.3, d: 1.8, eave: 2.6, rise: 0.8, col: TILE[3], gable: 'wood', gcol: OLD, over: 0.3 });
  }
  round(0, 0, 1.3, 1.0);

  [45, 135, 225, 315, 157].forEach((deg, i) => {
    const a = deg * PI / 180, x = Math.sin(a) * 9.6, z = Math.cos(a) * 9.6, r = rng(500 + i);
    at(x, z, Math.atan2(-x, -z));
    const cloth = [0x8a3a30, 0x3f5a48, 0x445578, 0xa07a30, 0x70405a][i];
    for (const px of [-1.25, 1.25]) for (const pz of [-0.75, 0.75]) { P().box('wood', 0.1, pz > 0 ? 2.2 : 2.6, 0.1, px, pz > 0 ? 1.1 : 1.3, pz, WOOD); round(px, pz, 0.08, 2.2); }
    for (let k = 0; k < 8; k++) {
      const u = -1.22 + k * 0.35, col = k % 2 ? 0xcfc2a2 : cloth;
      P().box('plain', 0.355, 0.04, 1.86, u, 2.43 + (k % 2) * 0.004, 0, col, 0, 0.25);
      P().box('plain', 0.33, 0.22, 0.025, u, 2.09, 0.92, col);
    }
    P().box('wood', 2.5, 0.1, 0.9, 0, 0.92, 0.3, WOOD2);
    P().box('wood', 2.4, 0.6, 0.06, 0, 0.58, 0.72, OLD);
    solid(0, 0.3, 1.25, 0.45, -0.2, 0.97);
    for (let c = 0; c < 3; c++) {
      const cx = -0.8 + c * 0.8, col = [0x8a2f22, 0x6f8a36, 0xc08a2a, 0x8a6a9a][Math.floor(r() * 4)];
      P().box('wood', 0.7, 0.16, 0.6, cx, 1.05, 0.3, WOOD);
      for (let k = 0; k < (low ? 5 : 11); k++) P().add('plain', new THREE.IcosahedronGeometry(0.09, 1), xf(cx + (r() - 0.5) * 0.5, 1.16 + r() * 0.07, 0.3 + (r() - 0.5) * 0.4), col);
    }
    crate(-1, 0, -0.5, 0.6, r()); crate(-0.95, 0.6, -0.5, 0.4, r()); sack(0.2, 0, -0.55); sack(0.8, 0, -0.4, 0.85);
    solid(-1, -0.5, 0.3, 0.3, 0, 1); solid(0.5, -0.5, 0.6, 0.3, 0, 0.7);
    if (i % 2 === 0) { P().box('glow', 0.13, 0.18, 0.13, 1.25, 1.85, 0.85, 0xffc070); P().box('metal', 0.2, 0.06, 0.2, 1.25, 1.98, 0.85, IRON); lamp(1.25, 1.85, 1.05); }
  });
  { // notice board and old stone cross
    let a = 22 * PI / 180;
    at(Math.sin(a) * 9.8, Math.cos(a) * 9.8, a + PI);
    posts([[-0.75, 0], [0.75, 0]], 2.1, 0.14);
    P().box('wood', 1.6, 1.0, 0.08, 0, 1.45, 0, WOOD2); solid(0, 0, 0.8, 0.06, 0.9, 2);
    roof({ w: 1.7, d: 0.3, eave: 2.1, rise: 0.25, col: OLD, mat: 'wood', gable: null, over: 0.15 });
    for (const [x, y, t] of [[-0.45, 1.55, 0.08], [0.05, 1.35, -0.05], [0.5, 1.6, 0.03], [-0.2, 1.2, 0]]) P().box('plain', 0.34, 0.42, 0.01, x, y, 0.05, 0xd6caa6, t);
    a = 248 * PI / 180;
    at(Math.sin(a) * 9.8, Math.cos(a) * 9.8, a + PI);
    for (let i = 0; i < 3; i++) { const s = 1.9 - i * 0.45; P().box('stone', s, 0.3, s, 0, 0.12 + i * 0.28, 0, STONE2); solid(0, 0, s / 2, s / 2, -0.2, 0.27 + i * 0.28); }
    P().box('stone', 0.32, 2.4, 0.26, 0, 2, 0, STONE, 0.025); P().box('stone', 1.15, 0.28, 0.24, 0, 2.65, 0, STONE, 0.025);
    P().add('stone', new THREE.TorusGeometry(0.38, 0.07, 5, 16), xf(-0.02, 2.65, 0), STONE);
    solid(0, 0, 0.18, 0.15, 0.8, 3.2);
  }

  // ------------------------------------------------------------ village wall and gates
  const R = 54, gates = [];
  for (const road of ROADS) for (let i = 1; i < road.length; i++) {
    const [ax, az] = road[i - 1], [bx, bz] = road[i];
    if (Math.hypot(ax, az) < R && Math.hypot(bx, bz) >= R) {
      let t = 0; while (Math.hypot(lerp(ax, bx, t), lerp(az, bz, t)) < R) t += 0.002;
      gates.push({ x: lerp(ax, bx, t), z: lerp(az, bz, t), rot: Math.atan2(bx - ax, bz - az) });
    }
  }
  const N = 170, wr = rng(77);
  bevel = false;
  for (let i = 0; i < N; i++) {
    const a = i / N * PI * 2, x = Math.sin(a) * R, z = Math.cos(a) * R;
    if (gates.some((g) => Math.hypot(x - g.x, z - g.z) < 4.1) || roadDist(x, z) < ROAD_HALF + 0.9) continue;
    const len = 2 * PI * R / N + 0.04;
    at(x, z, a);
    let y = -0.15;
    for (let k = 0; k < 4; k++) {
      const h = 0.24 + wr() * 0.1, split = (wr() - 0.5) * 0.9;
      for (const [u0, u1] of [[-len / 2, split], [split, len / 2]]) P().box('stone', u1 - u0 - 0.03, h - 0.02, 0.66 - k * 0.05 + wr() * 0.08, (u0 + u1) / 2, y + h / 2, 0, wr() < 0.5 ? STONE : STONE2);
      y += h;
    }
    for (let u = -len / 2 + 0.2; u < len / 2; u += 0.36) P().box('stone', 0.22, 0.26 + wr() * 0.1, 0.5, u, y + 0.1, 0, STONE2, wr() * 0.4 - 0.2);
    solid(0, 0, len / 2, 0.34, -0.4, 1.5);
  }
  bevel = hard;
  const BOLT = hard && bolt(0.028);
  for (const g of gates) {
    at(g.x, g.z, g.rot);
    for (const s of [-1, 1]) {
      P().box('stone', 1.1, 2.6, 1.1, s * 3.15, 1.1, 0, STONE); solid(s * 3.15, 0, 0.55, 0.55, -0.4, 2.4);
      P().box('stone', 1.3, 0.2, 1.3, s * 3.15, 2.45, 0, STONE2);
      P().box('wood', 0.38, 2.2, 0.38, s * 3.0, 3.6, 0, WOOD);
      P().beam('wood', [s * 2.9, 3.4, 0], [s * 1.9, 4.4, 0], 0.18, WOOD);
      const leaf = s * 2.5; // open leaves, swung in toward the village
      P().box('wood', 0.12, 2.1, 2.3, leaf, 1.2, -1.7, WOOD2); solid(leaf, -1.7, 0.08, 1.15, -0.2, 2.25);
      for (const y of [0.5, 1.9]) P().box('metal', 0.15, 0.1, 2.2, leaf, y, -1.7, IRON);
      if (hard) {
        for (const e of [-1, 1]) {
          P().box('wood', 0.144, 2.1, 0.16, leaf, 1.2, -1.7 + e * 1.07, WOOD);
          for (const y of [0.5, 1.9]) for (const z of [-2.6, -2, -1.4, -0.8]) P().add('metal', BOLT, xf(leaf + e * 0.075, y, z, ...OUT[e > 0 ? 'x' : '-x']), IRON);
        }
        P().add('metal', new THREE.TorusGeometry(0.09, 0.014, 5, 12), xf(leaf - s * 0.09, 1.15, -2.6, 0, PI / 2), IRON);
        P().box('metal', 0.03, 0.06, 0.05, leaf - s * 0.075, 1.25, -2.6, IRON);
        P().box('metal', 0.41, 0.08, 0.41, s * 3.0, 2.85, 0, IRON); // collars on the timber post
        P().box('metal', 0.41, 0.08, 0.41, s * 3.0, 4.2, 0, IRON);
        P().add('metal', BOLT, xf(s * 3.0, 4.2, 0.205, ...OUT.z), IRON);
      }
      P().box('metal', 0.06, 0.06, 0.4, s * 3.15, 2.0, 0.72, IRON);
      P().cyl('wood', 0.05, 0.04, 0.5, s * 3.15, 2.1, 0.9, OLD, 6);
      fire(s * 3.15, 2.34, 0.9, 0.35);
    }
    P().box('wood', 6.8, 0.36, 0.42, 0, 4.55, 0, WOOD);
    roof({ w: 6.8, d: 1.3, eave: 4.75, rise: 0.75, col: TILE[1], gable: 'wood', gcol: OLD, over: 0.3 });
    lamp(-3.15, 2.6, 1.2, 2, 0xff8a30);
  }

  // ------------------------------------------------------------ stone bridge
  {
    bevel = false;
    const half = BRIDGE.length / 2, hw = BRIDGE.width / 2;
    const yA = heightAt(BRIDGE.x - half, BRIDGE.z), yB = heightAt(BRIDGE.x + half, BRIDGE.z);
    const deck = (x) => { const u = Math.min(1, Math.max(0, (x + half) / BRIDGE.length)); return lerp(yA, yB, u) + 0.012 + 8.8 * u * (1 - u); };
    const under = (x) => (Math.abs(x) < 8 ? WATER_Y - 0.3 + (deck(x) - 0.45 - WATER_Y + 0.3) * Math.sqrt(1 - (x / 8) ** 2) : WATER_Y - 2.6);
    at(BRIDGE.x, BRIDGE.z, 0, 0);
    const n = 52, top = [], bot = [];
    for (let i = 0; i <= n; i++) {
      const x = -half + i / n * BRIDGE.length;
      top.push([x, deck(x)]); bot.unshift([x, Math.min(under(x), deck(x) - 0.45)]);
    }
    P().shape('stone', [...top, ...bot], BRIDGE.width + 0.1, 0, 0, 0, STONE);
    for (let i = 0; i < n; i += 2) {
      const [x0, y0] = top[i], [x1, y1] = top[i + 2], x = (x0 + x1) / 2, y = (y0 + y1) / 2;
      for (const s of [-1, 1]) {
        const z = s * (hw - 0.14);
        P().beam('stone', [x0, y0 + 0.42, z], [x1, y1 + 0.42, z], 0.95, STONE2, 0.3);
        P().beam('stone', [x0, y0 + 0.95, z], [x1, y1 + 0.95, z], 0.14, 0x9a958a, 0.42);
        solid(x, z, (x1 - x0) / 2, 0.18, y - 0.6, y + 1.05);
      }
    }
    for (let i = 0; i <= 14; i++) { // arch ring
      const a = i / 14 * PI, x = -Math.cos(a) * 8.15, y = WATER_Y - 0.3 + Math.sin(a) * (deck(x * 0.9) - 0.35 - WATER_Y + 0.3);
      for (const s of [-1, 1]) P().box('stone', 0.5, 0.6, 0.18, x, Math.min(y, deck(x) - 0.3), s * (hw + 0.1), STONE2, PI / 2 - a);
    }
    for (const x of [-half + 0.3, half - 0.3]) for (const s of [-1, 1]) {
      P().box('stone', 0.55, 1.5, 0.55, x, deck(x) + 0.6, s * (hw - 0.05), STONE2);
      solid(x, s * (hw - 0.05), 0.28, 0.28, deck(x) - 0.6, deck(x) + 1.35);
    }
    P().box('glow', 0.18, 0.24, 0.18, half - 0.3, deck(half - 0.3) + 1.55, hw - 0.05, 0xffc070);
    lamp(half - 0.3, deck(half - 0.3) + 1.7, hw - 0.4);
    colliders.push({ type: 'surface', x: BRIDGE.x, z: BRIDGE.z, hw: half, hd: hw, rot: 0, heightAt: (lx) => deck(lx) });
  }

  // ------------------------------------------------------------ lake dock
  {
    bevel = hard;
    const dx = 0.21, dz = 0.978, len = 13, sx = 11.6, sz = 82.5, y0 = heightAt(sx, sz) + 0.02, rot = Math.atan2(dx, dz);
    const deck = (t) => Math.max(lerp(y0, WATER_Y + 0.55, Math.min(1, t / 7.5)), heightAt(sx + dx * t, sz + dz * t) + 0.02);
    const n = 42, ys = Array.from({ length: n + 1 }, (_, i) => deck(i / n * len));
    const flat = (t) => { const f = Math.min(n - 1e-4, Math.max(0, t / len * n)), i = Math.floor(f); return lerp(ys[i], ys[i + 1], f - i); };
    at(sx, sz, rot, 0);
    for (let i = 0; i < n; i++) {
      const a = i / n * len, b = (i + 1) / n * len;
      P().beam('wood', [0, ys[i] - 0.05, a], [0, ys[i + 1] - 0.05, b - 0.025], 1.9, i % 3 ? WOOD2 : OLD, 0.1);
      P().studs([-0.85, 0.85].map((x) => [x, (ys[i] + ys[i + 1]) / 2 + 0.001, (a + b) / 2]), IRON, 0.018, 4, 'y');
    }
    for (let t = 1.4; t <= len; t += 2.4) for (const s of [-1, 1]) {
      const y = flat(t);
      P().cyl('wood', 0.12, 0.14, y - WATER_Y + 2.2, s * 0.9, (y + 0.15 + WATER_Y - 2) / 2, t, WOOD, 8);
    }
    const ey = flat(len - 0.3);
    P().box('wood', 0.14, 1.2, 0.14, 0.85, ey + 0.55, len - 0.2, WOOD);
    P().box('glow', 0.15, 0.2, 0.15, 0.85, ey + 1.25, len - 0.2, 0xffc070);
    lamp(0.85, ey + 1.3, len - 0.4);
    const [cx, cz] = world(0, len / 2);
    colliders.push({ type: 'surface', x: cx, z: cz, hw: 0.95, hd: len / 2, rot, heightAt: (lx, lz) => flat(lz + len / 2) });
  }

  // ------------------------------------------------------------ assemble
  for (const b of batches) {
    b.solid.base = b.win.base = null;
    scene.add(b.solid.build());
    const panes = b.win.build({ castShadow: false, receiveShadow: false });
    for (const m of panes.children) { m.material = winMat; m.castShadow = false; }
    scene.add(panes);
  }
  const setNight = (k) => winMat.color.setScalar(lerp(0.3, 1.5, k));
  setNight(0);
  return { setNight };
}
