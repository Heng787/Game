// Things to sit on: builds the swings, benches, stools and chairs, and knows how to use every seat in the village.
// A seat: { n, x, z, floor, top, turn, back, swing }. n is the number other players receive; top is the height above the floor.
import * as THREE from '/vendor/three/three.module.js';
import { LAKE, FALLS, heightAt } from './layout.js';
import { Batch, xf, isBeveled } from './kit.js';
import { bolt } from './hard.js';
import { stud, OUT } from './trim.js';
import { ROPE_X } from '../avatar/anim.js';

const WOOD = 0x4a3222, WOOD2 = 0x6e4f33, OLD = 0x5a4a3a, ROPE = 0xa89870, IRON = 0x33333a;
const BEAM = 2.85, PLANK = 0.5; // heights above the ground
const DEG = Math.PI / 180, G = 9.8, MAX_SWING = 50 * DEG;

export function build(ctx) {
  if (ctx.staged) return null; // nobody sits down in the circle behind a game
  const { scene, colliders, seats } = ctx, b = new Batch();
  let O;
  const at = (x, z, turn) => { O = { x, z, y: heightAt(x, z), turn, c: Math.cos(turn), s: Math.sin(turn) }; b.base = xf(x, O.y, z, 0, turn); };
  const world = (lx, lz) => [O.x + lx * O.c + lz * O.s, O.z - lx * O.s + lz * O.c];
  const box = (w, h, d, x, y, z, col = WOOD, rx = 0, rz = 0) => b.box('wood', w, h, d, xf(x, y, z, rx, 0, rz), col);
  const hard = isBeveled();
  /** Peg heads on top of a board. */
  const pegs = (list) => { if (hard) for (const [x, y, z] of list) b.add('wood', stud(0.018, 6), xf(x, y, z), WOOD); };
  const solid = (lx, lz, hw, hd, y1, r = 0) => { const [x, z] = world(lx, lz); colliders.push({ type: 'box', x, z, hw, hd, rot: O.turn + r, y0: O.y - 0.2, y1: O.y + y1 }); };
  const seat = (lx, lz, top, more) => { const [x, z] = world(lx, lz); const s = { x, z, floor: O.y, top, turn: O.turn, ...more }; seats.push(s); return s; };
  /** Towards a point, as a turn. */
  const facing = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

  function bench(x, z, turn) {
    at(x, z, turn);
    box(1.7, 0.09, 0.45, 0, 0.455, 0, WOOD2);
    for (const s of [-0.65, 0.65]) box(0.12, 0.75, 0.38, s, 0.08, 0);
    box(hard ? 1.52 : 1.3, 0.09, 0.06, 0, 0.25, 0, OLD); // on High the rail runs through both legs
    pegs([-0.65, 0.65].flatMap((s) => [-0.12, 0.12].map((k) => [s, 0.5, k])));
    if (hard) for (const s of [-0.65, 0.65]) box(0.16, 0.06, 0.42, s, 0.39, 0, OLD);
    solid(0, 0, 0.85, 0.23, 0.5);
    for (const s of [-0.42, 0.42]) seat(s, 0, 0.5);
  }
  function stool(x, z, turn) {
    at(x, z, turn);
    b.cyl('wood', 0.21, 0.19, 0.08, xf(0, 0.44, 0), WOOD2, 12);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; b.cyl('wood', 0.028, 0.035, 0.6, xf(Math.sin(a) * 0.15, 0.15, Math.cos(a) * 0.15, -Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16), WOOD, 6); }
    colliders.push({ type: 'circle', x, z, r: 0.2, y0: O.y - 0.2, y1: O.y + 0.48 });
    seat(0, 0, 0.48);
  }
  function chair(x, z, turn) {
    at(x, z, turn);
    box(0.48, 0.06, 0.46, 0, 0.45, 0, WOOD2);
    for (const s of [-0.2, 0.2]) { box(0.06, 0.6, 0.06, s, 0.13, 0.18); box(0.065, 1.25, 0.06, s, 0.46, -0.235, WOOD, -0.06); }
    for (const [y, z0] of [[0.72, -0.25], [0.95, -0.264]]) box(0.42, 0.13, 0.035, 0, y, z0, OLD, -0.06);
    box(0.36, 0.05, 0.04, 0, 0.2, 0.18, OLD);
    if (hard) for (const s of [-0.2, 0.2]) { box(0.035, 0.04, 0.4, s, 0.24, -0.02, OLD); box(0.03, 0.05, 0.38, s, 0.4, -0.02, OLD); }
    pegs([[-0.2, 0.48, 0.18], [0.2, 0.48, 0.18]]);
    solid(0, 0, 0.24, 0.24, 0.48);
    solid(0, -0.25, 0.24, 0.04, 1.08);
    seat(0, 0.02, 0.48, { back: true });
  }
  /** A timber frame with one or more plank seats hanging from it. */
  function swings(x, z, turn, count) {
    at(x, z, turn);
    const gap = 1.35, half = count * gap / 2 + 0.2;
    b.cyl('wood', 0.09, 0.1, half * 2 + 0.5, xf(0, BEAM + 0.09, 0, 0, 0, Math.PI / 2), WOOD, 9);
    for (const s of [-1, 1]) {
      for (const f of [-1, 1]) {
        const [px, pz] = world(s * half, f * 0.95), low = Math.min(0, heightAt(px, pz) - O.y) - 0.25, h = BEAM + 0.2 - low, lean = Math.atan2(0.95, BEAM);
        box(0.15, h / Math.cos(lean), 0.15, s * half, (BEAM + 0.2 + low) / 2, f * Math.tan(lean) * (BEAM - (BEAM + 0.2 + low) / 2), WOOD, -f * lean);
        solid(s * half, f * 0.85, 0.09, 0.16, 1.2);
        solid(s * half, f * 0.45, 0.09, 0.3, 2.6);
      }
      box(0.1, 0.1, 1.25, s * half, 1.05, 0, OLD);
      box(0.09, 0.8, 0.09, s * (half - 0.28), BEAM - 0.24, 0, OLD, 0, -s * 0.72); // brace
      if (hard) for (const e of [-1, 1]) { // bolts through the feet's crossbar
        b.add('metal', bolt(0.02), xf(s * half + s * 0.075, 1.05, e * 0.62, ...OUT[s > 0 ? 'x' : '-x']), IRON);
        b.add('metal', bolt(0.02), xf(s * half + s * 0.075, BEAM - 0.05, e * 0.045, ...OUT[s > 0 ? 'x' : '-x']), IRON);
      }
    }
    for (let i = 0; i < count; i++) {
      const lx = (i - (count - 1) / 2) * gap, [px, pz] = world(lx, 0), m = new Batch();
      for (const s of [-1, 1]) b.cyl('metal', 0.115, 0.115, 0.05, xf(lx + s * ROPE_X, BEAM + 0.09, 0, 0, 0, Math.PI / 2), IRON, 9);
      m.box('wood', 0.66, 0.045, 0.3, xf(0, PLANK - 0.0225 - BEAM, 0), WOOD2);
      for (const s of [-1, 1]) {
        m.cyl('plain', 0.013, 0.013, BEAM - PLANK + 0.06, xf(s * ROPE_X, (PLANK - BEAM) / 2 - 0.02, 0), ROPE, 6);
        m.add('plain', new THREE.SphereGeometry(0.032, 7, 5), xf(s * ROPE_X, PLANK - BEAM - 0.06, 0), ROPE); // knot under the plank
      }
      const hung = m.build();
      hung.position.set(px, O.y + BEAM, pz);
      hung.rotation.order = 'YXZ';
      hung.rotation.y = turn;
      scene.add(hung);
      solid(lx, 0, 0.33, 0.15, 0.5);
      seat(lx, 0, PLANK, { swing: { hung, y: O.y + BEAM, rope: BEAM, angle: 0, speed: 0, ridden: false } });
    }
  }
  const ring = (deg, r) => [Math.sin(deg * DEG) * r, Math.cos(deg * DEG) * r];

  { const [x, z] = ring(42, 17.5); swings(x, z, facing(x, z, 0, 0), 2); }
  swings(37.5, 86, facing(37.5, 86, LAKE.x, LAKE.z), 1);
  for (const deg of [68, 112, 202, 338]) { const [x, z] = ring(deg, 12.2); bench(x, z, facing(x, z, 0, 0)); }
  bench(34, 84.5, facing(34, 84.5, LAKE.x, LAKE.z));
  bench(-30, -85, facing(-30, -85, FALLS.x, FALLS.z));
  { // a small round table with two chairs and two stools
    const [x, z] = ring(290, 14.8);
    at(x, z, 0.4);
    b.cyl('wood', 0.5, 0.5, 0.06, xf(0, 0.76, 0), WOOD2, 14);
    b.cyl('wood', 0.07, 0.1, 0.95, xf(0, 0.28, 0), WOOD, 8);
    box(0.7, 0.08, 0.1, 0, 0.05, 0); box(0.1, 0.08, 0.7, 0, 0.05, 0);
    b.cyl('metal', 0.05, 0.045, 0.13, xf(0.2, 0.85, 0.12), 0x8a8580, 8);
    b.cyl('metal', 0.05, 0.045, 0.13, xf(-0.22, 0.85, -0.1), 0x8a8580, 8);
    colliders.push({ type: 'circle', x, z, r: 0.45, y0: O.y - 0.2, y1: O.y + 0.8 });
    for (let i = 0; i < 4; i++) { const a = 0.4 + i * Math.PI / 2, d = i % 2 ? 0.86 : 0.92; (i % 2 ? stool : chair)(x + Math.sin(a) * d, z + Math.cos(a) * d, a + Math.PI); }
  }
  b.base = null;
  scene.add(b.build());
  return null;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** The rules of sitting, shared by the player and the others. `list` is filled by the parts of the map. */
export function createSeats(list, collision) {
  list.length = Math.min(list.length, 99);
  list.forEach((s, i) => { s.n = i + 1; s.fx = Math.sin(s.turn); s.fz = Math.cos(s.turn); });
  const taken = new Set(); // seats other players are on
  const ray = new THREE.Vector3(), dir = new THREE.Vector3();
  /** Nothing tall, such as a wall, between two points on the same floor. */
  const open = (ax, az, bx, bz, y) => {
    const d = Math.hypot(bx - ax, bz - az);
    return d < 0.05 || collision.rayDistance(ray.set(ax, y + 1.4, az), dir.set((bx - ax) / d, 0, (bz - az) / d), d) >= d - 0.01;
  };

  return {
    list, taken,
    get: (n) => list[n - 1] || null,
    /** The free seat a player standing at p and looking along yaw would take. */
    near(p, yaw) {
      const px = p.x - Math.sin(yaw) * 0.4, pz = p.z - Math.cos(yaw) * 0.4;
      let best = null, bestD = Infinity;
      for (const s of list) {
        if (Math.abs(s.x - p.x) > 1.6 || Math.abs(s.z - p.z) > 1.6 || Math.abs(s.floor - p.y) > 0.6 || taken.has(s.n)) continue;
        if (Math.hypot(s.x - p.x, s.z - p.z) > 1.6) continue;
        const d = Math.hypot(s.x - px, s.z - pz);
        if (d < bestD && open(p.x, p.z, s.x, s.z, p.y)) { best = s; bestD = d; }
      }
      return best;
    },
    /** Free ground beside a seat, or `from`, where the player stood before. */
    exit(s, from) {
      for (const d of s.swing ? [0.9, 1.2] : [0.65, 0.85, 1.1]) for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
        const x = s.x + Math.sin(s.turn + a) * d, z = s.z + Math.cos(s.turn + a) * d, y = collision.groundAt(x, z, s.floor);
        if (Math.abs(y - s.floor) < 0.25 && !collision.blocked(x, z, y) && open(s.x, s.z, x, z, s.floor)) return { x, y, z };
      }
      return from;
    },
    /** Where the feet of someone on the seat are; on a swing they hang below the seat and lean along with the ropes. */
    place(s, out) {
      const w = s.swing;
      if (!w) return out.set(s.x, s.floor, s.z);
      const k = Math.sin(w.angle) * w.rope;
      return out.set(s.x + s.fx * k, w.y - Math.cos(w.angle) * w.rope, s.z + s.fz * k);
    },
    /** The reverse: the angle of a swing from the feet of its rider. */
    angleAt: (s, x, y, z) => clamp(Math.atan2((x - s.x) * s.fx + (z - s.z) * s.fz, Math.max(0.2, s.swing.y - y)), -MAX_SWING, MAX_SWING),
    /** How hard the rider leans, -1 (back) to 1 (forward), from how fast the swing goes. */
    lean: (w) => clamp(w.speed / 1.5, -1, 1),
    /** Moves the ropes and lets empty swings come to rest. Call after everybody has moved. */
    update(dt) {
      for (const s of list) {
        const w = s.swing;
        if (!w) continue;
        if (!w.ridden && (w.angle || w.speed)) {
          swingStep(w, dt, 0, 0.55);
          if (Math.abs(w.angle) < 0.002 && Math.abs(w.speed) < 0.005) w.angle = w.speed = 0;
        }
        w.ridden = false;
        w.hung.rotation.x = -w.angle;
      }
    },
  };
}

/** One step of a pendulum. push: -1..1 from the rider, only helping while the swing moves that way. */
export function swingStep(w, dt, push = 0, drag = 0.045, max = MAX_SWING) {
  const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n, k = G / (w.rope * 0.86); // the weight sits above the feet
  for (let i = 0; i < n; i++) {
    const helps = push && w.speed * push >= -0.02 ? push * 0.75 : 0;
    w.speed += (-k * Math.sin(w.angle) - drag * w.speed + helps) * h;
    w.angle += w.speed * h;
    const energy = w.speed * w.speed / 2 + k * (1 - Math.cos(w.angle)), most = k * (1 - Math.cos(max));
    if (energy > most) { // at the top: no higher
      w.angle = clamp(w.angle, -max, max);
      w.speed = Math.sign(w.speed) * Math.sqrt(Math.max(0, 2 * (most - k * (1 - Math.cos(w.angle)))));
    }
  }
}
