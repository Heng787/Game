// The far places: castle ruins, windmill and fields, misty swamp, eagle lookout.
import * as THREE from '/vendor/three/three.module.js';
import { CASTLE, WINDMILL, SWAMP, LOOKOUT, heightAt, roadDist, waterDist, rng } from './layout.js';
import { Batch, xf, MATERIALS, isBeveled } from './kit.js';
import { strap, bolt } from './hard.js';
import { wheel, stud, OUT } from './trim.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const CREAM = [0xe6d8ba, 0xd8c8a8, 0xcdbd9f, 0xeadfc6, 0xc7b79b];
const WOOD = 0x6b4226, WOOD2 = 0x9a6a3c, DARK = 0x4a3020, GOLD = 0xf4c542, RED = 0xd9364c, BLUE = 0x2f6fd6, WHITE = 0xf6f1e4, LEAF = 0x4fa344;
const LAMP = 0xffc56b;

export function build(ctx) {
  if (ctx.staged) return null;
  const { scene, colliders, lamps, seats } = ctx, high = ctx.quality === 'high';
  const hard = isBeveled(), IRON = 0x3c3c44; // iron uses the 'plain' material here, so no place needs an extra draw call
  const pick = (r, a) => a[(r() * a.length) | 0];
  const ani = []; // per-frame updates
  let b;          // batch of the place being built

  const circle = (x, z, r, y0, y1) => colliders.push({ type: 'circle', x, z, r, y0, y1 });
  const solid = (x, z, hw, hd, rot, y0, y1) => colliders.push({ type: 'box', x, z, hw, hd, rot, y0, y1 });
  /** A box standing on height y, turned by rot. */
  const block = (m, x, y, z, w, h, d, rot, col, rx = 0, rz = 0) => b.box(m, w, h, d, xf(x, y + h / 2, z, rx, rot, rz), col);
  const cyl = (m, x, y, z, rt, rb, h, col, sides = 10) => b.cyl(m, rt, rb, h, xf(x, y + h / 2, z), col, sides);
  const ball = (m, x, y, z, r, col, sx = 1, sy = 1, sz = 1) => b.add(m, new THREE.IcosahedronGeometry(r, high ? 1 : 0), xf(x, y, z, 0, 0, 0, sx, sy, sz), col);
  /** A rod from one point to another. */
  const rod = (m, ax, ay, az, bx, by, bz, r0, r1, col, sides = 6) => {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    b.add(m, new THREE.CylinderGeometry(r1, r0, len, sides), new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)), col);
  };
  const glowBox = (x, y, z, w, h, d, rot, col = LAMP) => b.box('glow', w, h, d, xf(x, y, z, 0, rot), col);
  /** A lantern on a post; y is the ground. */
  function lantern(x, y, z, h = 2.2, col = LAMP) {
    cyl('wood', x, y - 0.2, z, 0.07, 0.1, h + 0.2, DARK, 6);
    glowBox(x, y + h + 0.18, z, 0.26, 0.32, 0.26, 0, col);
    b.cyl('wood', 0.02, 0.27, 0.18, xf(x, y + h + 0.43, z), DARK, 4);
    lamps.push({ x, y: y + h + 0.18, z, color: col, power: 1 });
    circle(x, z, 0.14, y - 0.2, y + h);
  }
  /** The copy of seats.js's bench: two seats, facing `turn`. */
  function bench(x, z, turn) {
    const y = heightAt(x, z), c = Math.cos(turn), s = Math.sin(turn);
    b.base = xf(x, y, z, 0, turn);
    b.box('wood', 1.7, 0.09, 0.45, xf(0, 0.455, 0), WOOD2);
    for (const k of [-0.65, 0.65]) b.box('wood', 0.12, 0.75, 0.38, xf(k, 0.08, 0), WOOD);
    b.box('wood', hard ? 1.52 : 1.3, 0.09, 0.06, xf(0, 0.25, 0), DARK);
    if (hard) for (const k of [-0.65, 0.65]) { b.box('wood', 0.16, 0.06, 0.42, xf(k, 0.39, 0), DARK); for (const e of [-0.12, 0.12]) b.add('wood', stud(0.018, 6), xf(k, 0.5, e), WOOD); }
    b.base = null;
    solid(x, z, 0.85, 0.23, turn, y - 0.2, y + 0.5);
    for (const k of [-0.42, 0.42]) seats.push({ x: x + k * c, z: z - k * s, floor: y, top: 0.5, turn });
  }
  // Pieces that are thinned out on Low use their own random numbers, so everything solid lands in the same spot on both.
  const own = (x, z) => rng(Math.round(Math.abs(x * 71 + z * 137)) + 5);
  function flowers(x, z, spread, n) {
    const r = own(x, z);
    for (let i = 0; i < (high ? n : n >> 1); i++) {
      const px = x + (r() - 0.5) * spread, pz = z + (r() - 0.5) * spread, y = heightAt(px, pz);
      if (roadDist(px, pz) < 1.5 || waterDist(px, pz) < 0.3) continue;
      block('plain', px, y, pz, 0.03, 0.3, 0.03, 0, LEAF);
      b.add('plain', new THREE.OctahedronGeometry(0.09), xf(px, y + 0.33, pz), pick(r, [0xff6fa8, 0xffd23f, 0xffffff, 0xb57bff, 0xff7a45]));
    }
  }
  function done() { const g = b.build(); scene.add(g); b = null; return g; }

  // ============================================================ castle ruins
  {
    b = new Batch();
    const r = rng(4101), { x: cx, z: cz, y } = CASTLE;
    const ring = (deg, d) => [cx + Math.sin(deg * DEG) * d, cz + Math.cos(deg * DEG) * d];
    const R = 25.6, GATE = 159.4;
    const near = (a, c, w) => Math.abs(((a - c + 540) % 360) - 180) < w;
    /** Coursed blocks along local x, with a ragged top, in the frame (x, z, rot). */
    const wall = (x, z, rot, len, h, thick) => {
      block('stone', x, y - 1.2, z, len, h + 1.2, thick, rot, pick(r, CREAM));
      const c = Math.cos(rot), s = Math.sin(rot);
      for (let k = -len / 2 + 0.45; k < len / 2; k += 0.95) if (r() < 0.55) block('stone', x + k * c, y + h, z - k * s, 0.85, 0.25 + r() * 0.6, thick * 0.92, rot, pick(r, CREAM));
      solid(x, z, len / 2, thick / 2, rot, y - 1.2, y + h);
    };
    const ivy = (x, z, rot, w, h, off) => {
      const c = Math.cos(rot), s = Math.sin(rot), r = own(x, z);
      for (let i = 0; i < (high ? 70 : 32); i++) {
        const k = (r() - 0.5) * w * (0.4 + r() * 0.6), up = Math.pow(r(), 1.4) * h, o = off + r() * 0.08;
        b.box('plain', 0.24, 0.2, 0.05, xf(x + k * c + o * s, y + up, z - k * s + o * c, 0, rot, r() * 3), r() < 0.04 ? 0xff7fb0 : pick(r, [0x3f8f3a, 0x55ab45, 0x6cbc4c]));
      }
    };
    /** A torn banner hanging with its top at (x, top, z). */
    const banner = (x, top, z, rot, col) => {
      const c = Math.cos(rot), s = Math.sin(rot);
      block('wood', x, top, z, 1.35, 0.09, 0.09, rot, DARK);
      for (let i = 0; i < 5; i++) {
        const k = -0.44 + i * 0.22, h = 1.5 + r() * 0.9;
        block('plain', x + k * c, top - h, z - k * s, 0.225, h, 0.04, rot, col);
      }
      b.box('plain', 0.36, 0.36, 0.07, xf(x, top - 0.75, z, 0, rot, Math.PI / 4), GOLD);
    };
    /** Two pillars and a round head; open between them. */
    const arch = (x, z, rot, half, spring, thick, pw) => {
      const c = Math.cos(rot), s = Math.sin(rot);
      for (const k of [-1, 1]) {
        const px = x + k * (half + pw / 2) * c, pz = z - k * (half + pw / 2) * s;
        block('stone', px, y - 1, pz, pw, spring + 1, thick, rot, pick(r, CREAM));
        block('stone', px, y + spring - 0.15, pz, pw + 0.2, 0.3, thick + 0.2, rot, 0xf0e6cc);
        solid(px, pz, pw / 2, thick / 2, rot, y - 1, y + spring);
      }
      const n = high ? 11 : 7, rr = half + 0.35, q = own(x, z);
      for (let i = 0; i < n; i++) {
        const a = (i + 0.5) / n * Math.PI, k = Math.cos(a) * rr;
        b.box('stone', Math.PI * rr / n + 0.08, 0.7, thick * 0.96, xf(x + k * c, y + spring + Math.sin(a) * rr, z - k * s, 0, rot, a - Math.PI / 2, 1), pick(q, CREAM));
      }
    };
    // curtain wall, open at the gate, toward the village (west) and at one small breach
    const N = 52;
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) * 360 / N;
      if (near(a, GATE, 14) || near(a, 297, 17) || near(a, 40, 6) || near(a, 75, 8) || near(a, 340, 8) || near(a, 235, 8)) continue;
      const [x, z] = ring(a, R), edge = near(a, 297, 25) || near(a, 40, 13);
      const h = edge ? 0.7 + r() * 0.9 : 2.6 + r() * 2.2;
      wall(x, z, a * DEG, TAU * R / N + 0.15, h, 1.3);
      if (i % 4 === 1 && !edge) ivy(x, z, a * DEG, 2.8, h, 0.67);
      if (i % 5 === 2 && !edge) ivy(x, z, a * DEG + Math.PI, 2.8, h, 0.67);
    }
    // gatehouse
    const [gx, gz] = ring(GATE, R), gr = GATE * DEG;
    arch(gx, gz, gr, 2.5, 3.6, 2, 1);
    if (hard) { // the portcullis, drawn up into the arch
      b.base = xf(gx, y, gz, 0, gr);
      const top = (k) => 3.75 + Math.sqrt(2.6 ** 2 - k * k);
      for (let k = -2; k <= 2; k += 0.5) {
        b.box('plain', 0.09, top(k) - 3.7, 0.07, xf(k, (top(k) + 3.7) / 2, 0), IRON);
        b.add('plain', new THREE.ConeGeometry(0.07, 0.25, 4), xf(k, 3.58, 0, Math.PI, Math.PI / 4), IRON);
      }
      for (const h of [3.95, 4.5, 5.05, 5.6]) {
        const half = Math.sqrt(2.6 ** 2 - (h - 3.7) ** 2);
        b.box('plain', half * 2, 0.09, 0.05, xf(0, h, 0.055), IRON);
        for (let k = -2; k <= 2; k += 0.5) if (Math.abs(k) < half) b.add('plain', stud(0.03, 6), xf(k, h, 0.08, ...OUT.z), 0x55555e);
      }
      b.base = null;
    }
    block('stone', gx, y + 6.6, gz, 7.4, 0.7, 2.1, gr, CREAM[1]);
    for (let k = -3; k <= 3; k += 1.5) block('stone', gx + k * Math.cos(gr), y + 7.3, gz - k * Math.sin(gr), 0.75, 0.7, 2.1, gr, CREAM[3]);
    for (const s of [-1, 1]) {
      const x = gx + s * 4.6 * Math.cos(gr), z = gz - s * 4.6 * Math.sin(gr), h = s < 0 ? 8.2 : 6.8;
      cyl('stone', x, y - 1.2, z, 1.5, 1.7, h + 1.2, CREAM[0], 12);
      circle(x, z, 1.65, y - 1.2, y + h);
      if (s < 0) { b.cyl('plain', 0, 2, 2.8, xf(x, y + h + 1.4, z), RED, 12); cyl('wood', x, y + h + 2.6, z, 0.04, 0.04, 1.4, DARK, 5); block('plain', x + 0.45, y + h + 3.5, z, 0.9, 0.45, 0.04, 0, GOLD); }
      else for (let i = 0; i < 6; i++) block('stone', x + Math.sin(i) * 1.1, y + h, z + Math.cos(i) * 1.1, 0.6, 0.3 + r() * 0.8, 0.6, i, pick(r, CREAM));
      for (const face of [1, -1]) banner(x + face * 1.75 * Math.sin(gr), y + 5.2, z + face * 1.75 * Math.cos(gr), gr, s < 0 ? BLUE : RED);
      lantern(gx + s * 3.4 * Math.cos(gr) + 2 * Math.sin(gr), y, gz - s * 3.4 * Math.sin(gr) + 2 * Math.cos(gr), 2);
    }
    // broken round towers
    for (const [a, rad, h, col] of [[75, 3, 9.5, BLUE], [340, 2.8, 6, RED]]) {
      const [x, z] = ring(a, R);
      cyl('stone', x, y - 1.5, z, rad, rad + 0.4, h + 1.5, CREAM[1], high ? 18 : 10);
      circle(x, z, rad + 0.25, y - 1.5, y + h);
      for (let i = 0; i < 14; i++) { const t = i / 14 * TAU; block('stone', x + Math.sin(t) * (rad - 0.3), y + h, z + Math.cos(t) * (rad - 0.3), 1.2, Math.max(0.2, Math.sin(t * 1.5 + a) * 2 + r()), 0.6, t, pick(r, CREAM)); }
      const back = (a + 180) * DEG;
      for (const up of [2.6, h - 2]) glowBox(x + Math.sin(back) * (rad + 0.05), y + up, z + Math.cos(back) * (rad + 0.05), 0.5, 1, 0.2, back, 0xffd98a);
      banner(x + Math.sin(back) * (rad + 0.35), y + h - 2.8, z + Math.cos(back) * (rad + 0.35), back, col);
      ivy(x, z, back + 0.6, 2.4, h * 0.8, rad + 0.15);
    }
    // the tower you can climb: a stone stair from the courtyard up to a railed top
    {
      const a = 235, [x, z] = ring(a, 23), H = 4.2, n = 14, rad = 3.2, inward = (a + 180) * DEG;
      cyl('stone', x, y - 1.5, z, rad, rad + 0.1, H + 1.5, CREAM[0], high ? 20 : 12);
      circle(x, z, rad, y - 1.5, y + H);
      for (let i = 0; i < n; i++) {
        const d = rad - 0.25 + (n - 1 - i) * 0.55 + 0.3, sx = x + Math.sin(inward) * d, sz = z + Math.cos(inward) * d, top = 0.3 * (i + 1);
        block('stone', sx, y - 0.3, sz, 1.8, top + 0.3, 0.6, inward, pick(r, CREAM));
        solid(sx, sz, 0.9, 0.3, inward, y - 0.3, y + top);
      }
      for (let i = 0; i < 16; i++) {
        const t = inward + i / 16 * TAU;
        if (Math.cos(t - inward) > 0.93) continue; // where the stair arrives
        const px = x + Math.sin(t) * (rad - 0.2), pz = z + Math.cos(t) * (rad - 0.2), h = i % 2 ? 0.7 : 1.15;
        block('stone', px, y + H, pz, 1.22, h, 0.35, t, pick(r, CREAM));
        solid(px, pz, 0.63, 0.18, t, y + H, y + H + 1.1);
      }
      const px = x - Math.sin(inward) * 1.6, pz = z - Math.cos(inward) * 1.6;
      cyl('wood', px, y + H, pz, 0.06, 0.08, 3.4, DARK, 6);
      circle(px, pz, 0.12, y + H, y + H + 3);
      block('plain', px + 0.75, y + H + 2.4, pz, 1.4, 0.85, 0.04, 0, BLUE);
      block('plain', px + 0.75, y + H + 2.7, pz, 1.4, 0.22, 0.06, 0, GOLD);
      ivy(x, z, inward + 1.5, 2.6, H, rad + 0.1);
    }
    // the roofless great hall
    {
      const hx = cx + 6, hz = cz + 7;
      for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) arch(hx + i * 4.6, hz + s * 5, 0, 1.6, 2.7, 0.8, 0.7);
      for (const s of [-1, 1]) for (let i = -2; i <= 2; i += 4) wall(hx + i * 3.6, hz + s * 5, 0, 0.9, 5.2 + r(), 0.9);
      wall(hx + 8, hz, Math.PI / 2, 10.4, 3.4, 0.9);
      arch(hx + 8, hz, Math.PI / 2, 1.1, 4.6, 0.7, 0.4);
      for (const s of [-1, 1]) { banner(hx + 7.45, y + 3.1, hz + s * 3, -Math.PI / 2, s < 0 ? RED : BLUE); ivy(hx + 8, hz + s * 2.4, -Math.PI / 2, 3, 3.4, 0.5); }
      const f = own(hx, hz);
      for (let i = 0; i < (high ? 40 : 20); i++) block('stone', hx - 7 + f() * 14, y - 0.06, hz - 4 + f() * 8, 0.9 + f() * 0.6, 0.09, 0.7 + f() * 0.5, f() * 0.3, pick(f, CREAM));
      // treasure chest, lid open, full of gold
      const tx = hx + 6, tz = hz;
      block('wood', tx, y, tz, 0.8, 0.55, 1.3, 0, WOOD);
      b.box('wood', 0.14, 0.75, 1.3, xf(tx + 0.55, y + 0.85, tz, 0, 0, -0.35), WOOD2);
      for (const k of [-0.45, 0.45]) block('plain', tx, y - 0.01, tz + k, 0.84, 0.59, 0.1, 0, GOLD);
      for (let i = 0; i < 26; i++) ball('glow', tx + (r() - 0.5) * 0.6, y + 0.56 + r() * 0.1, tz + (r() - 0.5) * 1, 0.09, pick(r, [0xffd23f, 0xffb81f, 0xffe98a, 0xff5c8a, 0x57d6ff]), 1, 0.6, 1);
      solid(tx, tz, 0.45, 0.68, 0, y, y + 0.55);
      lamps.push({ x: tx - 0.3, y: y + 0.9, z: tz, color: 0xffcf5a, power: 0.7 });
    }
    // fallen blocks
    for (let i = 0, made = 0; i < 90 && made < 30; i++) {
      const a = r() * 360, d = 12 + r() * 11, [x, z] = ring(a, d), s = 0.4 + r() * 0.8;
      if (roadDist(x, z) < 4 || near(a, GATE, 22) || near(a, 297, 20) || near(a, 235, 22) || (x > cx - 4 && x < cx + 17 && z > cz - 1 && z < cz + 15)) continue;
      made++;
      b.box('stone', s * 1.4, s * 0.8, s, xf(x, y + s * 0.25, z, r() * 0.4, r() * 3, r() * 0.4), pick(r, CREAM));
      if (s > 0.6) circle(x, z, s * 0.55, y - 0.3, y + s * 0.65);
      if (made % 3 === 0) flowers(x + 1, z + 0.5, 1.6, 8, r);
    }
    // blossom tree with a stone ring in the courtyard
    {
      const tx = cx - 4, tz = cz - 4;
      cyl('wood', tx, y - 0.2, tz, 0.3, 0.55, 3.4, DARK, 8);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + r(), ex = tx + Math.sin(a) * 2.2, ez = tz + Math.cos(a) * 2.2, ey = y + 4.2 + r() * 1.2;
        rod('wood', tx, y + 2.6, tz, ex, ey, ez, 0.18, 0.07, DARK);
        ball('plain', ex, ey + 0.3, ez, 1.35 + r() * 0.4, pick(r, [0xff9ec4, 0xffb7d5, 0xf77fb2]), 1, 0.75, 1);
      }
      ball('plain', tx, y + 6, tz, 1.8, 0xffc3dc, 1, 0.75, 1);
      for (let i = 0; i < 16; i++) { const t = i / 16 * TAU; block('stone', tx + Math.sin(t) * 1.5, y - 0.1, tz + Math.cos(t) * 1.5, 0.62, 0.5, 0.35, t, pick(r, CREAM)); }
      circle(tx, tz, 1.65, y - 0.2, y + 0.4);
      circle(tx, tz, 0.55, y - 0.2, y + 3.4);
      flowers(tx, tz, 2.6, 34, r);
    }
    for (const a of [287, 307]) { const [x, z] = ring(a, 20.5); bench(x, z, Math.atan2(-x, -z)); }
    done();
  }

  // ============================================================ windmill and fields
  {
    b = new Batch();
    const r = rng(4202), { x: cx, z: cz, y } = WINDMILL;
    const yaw = Math.atan2(7, -4), sn = Math.sin(yaw), cs = Math.cos(yaw); // the front looks at the trail
    const at = (lx, lz) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs];
    const ox = cx - sn * 2, oz = cz - cs * 2; // tower stands a little back from the pad's middle
    cyl('stone', ox, y - 1, oz, 3.7, 4.3, 5.2, CREAM[0], high ? 16 : 12);
    cyl('wood', ox, y + 4.2, oz, 4, 4, 0.35, DARK, 16);
    cyl('plain', ox, y + 4.55, oz, 2.8, 3.6, 6.4, WHITE, 8);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; rod('wood', ox + Math.sin(a) * 3.62, y + 4.5, oz + Math.cos(a) * 3.62, ox + Math.sin(a) * 2.83, y + 10.95, oz + Math.cos(a) * 2.83, 0.13, 0.13, WOOD, 5); }
    cyl('wood', ox, y + 10.95, oz, 3.25, 3.25, 0.35, DARK, 16);
    b.cyl('plain', 0, 3.5, 3.6, xf(ox, y + 13.1, oz), RED, high ? 16 : 10);
    ball('plain', ox, y + 15.1, oz, 0.3, GOLD);
    circle(ox, oz, 4.2, y - 1, y + 11);
    const front = (d, up) => [ox + sn * d, y + up, oz + cs * d];
    { // door and windows
      const [x, , z] = front(4.22, 0);
      block('wood', x, y, z, 1.7, 2.5, 0.25, yaw, WOOD);
      block('wood', x, y + 2.5, z, 2.1, 0.25, 0.45, yaw, DARK);
      if (hard) {
        b.base = xf(x, y, z, 0, yaw);
        for (const s of [-1, 1]) b.box('wood', 0.2, 2.5, 0.42, xf(s * 0.95, 1.25, 0), DARK);
        for (const h of [0.45, 2]) {
          b.add('plain', strap(1.35, 0.11, 0.018), xf(-0.84, h, 0.133), IRON);
          for (const k of [-0.7, -0.35, 0]) b.add('plain', stud(0.022), xf(k, h, 0.142, ...OUT.z), 0x55555e);
        }
        b.base = null;
      }
      block('plain', x + cs * 0.5 + sn * 0.15, y + 1.2, z - sn * 0.5 + cs * 0.15, 0.12, 0.12, 0.1, yaw, GOLD);
      for (const [a, up, d] of [[1.1, 2.4, 4.02], [-1.1, 2.4, 4.02], [2.6, 2.4, 4.02], [0, 6.2, 3.36], [1.57, 7.6, 3.2], [-1.57, 7.6, 3.2], [3.14, 6.4, 3.36]]) {
        const t = yaw + a, wx = ox + Math.sin(t) * d, wz = oz + Math.cos(t) * d;
        glowBox(wx, y + up, wz, 0.8, 0.9, 0.2, t, 0xffdf8c);
        block('wood', wx, y + up - 0.04, wz, 0.09, 0.95, 0.28, t, DARK); // bars
        block('wood', wx, y + up - 0.65, wz, 1.1, 0.16, 0.4, t, DARK);
        block('plain', wx, y + up - 0.55, wz, 0.9, 0.14, 0.45, t, 0xff6fa8);
      }
      const [lx, lz] = at(1.5, 2.6);
      glowBox(lx, y + 2.6, lz, 0.22, 0.3, 0.22, yaw);
      lamps.push({ x: lx, y: y + 2.6, z: lz, color: LAMP, power: 1.1 });
    }
    // sails, turning on their own
    {
      const [hx, hy, hz] = front(4.1, 10);
      rod('wood', ...front(2.4, 10), hx, hy, hz, 0.4, 0.4, DARK, 8);
      const trunk = b;
      b = new Batch();
      for (let i = 0; i < 4; i++) {
        b.base = xf(0, 0, 0, 0, 0, i * Math.PI / 2);
        b.box('wood', 0.22, 8.4, 0.18, xf(0, 4.2, 0), WOOD);
        for (let k = 1.8; k <= 8.3; k += 0.92) b.box('wood', 1.9, 0.09, 0.09, xf(0.95, k, 0.05), WOOD2);
        b.box('wood', 0.09, 6.5, 0.09, xf(1.85, 5.05, 0.05), WOOD2);
        if (hard) { // clamps and bolts that hold the arm on the hub, and a lath along the whip
          b.box('wood', 0.09, 6.5, 0.07, xf(0.95, 5.05, 0.09), WOOD2);
          for (const k of [0.75, 1.35]) { b.box('plain', 0.26, 0.09, 0.22, xf(0, k, 0), IRON); b.add('plain', bolt(0.035), xf(0, k, 0.11, ...OUT.z), 0x55555e); }
          b.add('plain', bolt(0.045), xf(0.27, 0.27, 0.25, ...OUT.z), IRON);
        }
        b.box('plain', 1.6, 6.4, 0.04, xf(0.98, 5.05, 0), i % 2 ? 0xfff6e0 : 0xffe2c4);
      }
      b.base = null;
      b.cyl('wood', 0.55, 0.55, 0.5, xf(0, 0, 0, Math.PI / 2), GOLD, 12);
      if (hard) b.cyl('plain', 0.12, 0.2, 0.12, xf(0, 0, 0.3, Math.PI / 2), IRON, 10);
      const sails = b.build();
      sails.position.set(hx, hy, hz);
      sails.rotation.order = 'YXZ';
      sails.rotation.y = yaw;
      scene.add(sails);
      ani.push((dt) => { sails.rotation.z += dt * 0.32; });
      b = trunk;
    }
    { // miller's cart and flour sacks
      const [x, z] = at(-6.8, 2.5), t = yaw + 0.5, c = Math.cos(t), s = Math.sin(t);
      block('wood', x, y + 0.6, z, 1.4, 0.15, 2.3, t, WOOD2);
      for (const k of [-0.7, 0.7]) block('wood', x + k * c, y + 0.75, z - k * s, 0.1, 0.45, 2.3, t, WOOD);
      if (hard) {
        for (const k of [-0.85, 0.85]) wheel((...a) => b.add(...a), xf(x + k * c, y + 0.64, z - k * s, 0, t), 0.64, DARK, WOOD2, 'plain');
        b.base = xf(x, y, z, 0, t);
        b.box('wood', 1.6, 0.11, 0.11, xf(0, 0.6, 0), DARK); // axle
        for (const e of [-1, 1]) {
          b.box('wood', 1.3, 0.35, 0.07, xf(0, 0.92, e * 1.1), WOOD);
          for (const q of [-0.8, 0, 0.8]) { b.box('wood', 0.07, 0.5, 0.09, xf(e * 0.78, 0.94, q), DARK); b.add('plain', stud(0.018, 6), xf(e * 0.815, 1.08, q, ...OUT[e > 0 ? 'x' : '-x']), IRON); }
        }
        b.base = null;
      } else for (const k of [-0.85, 0.85]) {
        b.add('wood', new THREE.TorusGeometry(0.55, 0.09, 5, 14), xf(x + k * c, y + 0.62, z - k * s, 0, t + Math.PI / 2), DARK);
        for (const a of [0, Math.PI / 3, -Math.PI / 3]) b.box('wood', 0.07, 1.05, 0.07, xf(x + k * c, y + 0.62, z - k * s, a, t), WOOD2);
      }
      for (const k of [-0.5, 0.5]) rod('wood', x + k * c + s * 1.1, y + 0.66, z - k * s + c * 1.1, x + k * c + s * 2.6, y + 0.15, z - k * s + c * 2.6, 0.06, 0.06, WOOD);
      solid(x, z, 0.95, 1.2, t, y, y + 1.2);
      const sack = (px, py, pz) => { ball('plain', px, py + 0.34, pz, 0.38, 0xf1e3c0, 1, 1.05, 1); ball('plain', px, py + 0.76, pz, 0.13, 0xd8c08c); };
      for (const k of [-0.6, 0.2]) sack(x + s * k, y + 0.75, z + c * k);
      for (const [lx, lz] of [[3.4, 2.4], [4.1, 2], [3.9, 2.9]]) { const [px, pz] = at(lx, lz); sack(px, y, pz); circle(px, pz, 0.36, y, y + 0.8); }
    }
    // fence round the yard
    for (let i = 0, n = 30; i < n; i++) {
      const a = i / n * TAU, c = (i + 1) / n * TAU, d = 12.6;
      const ax = cx + Math.sin(a) * d, az = cz + Math.cos(a) * d, bx = cx + Math.sin(c) * d, bz = cz + Math.cos(c) * d, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (roadDist(mx, mz) < 4 || i % 10 === 4) continue;
      const ya = heightAt(ax, az), yb = heightAt(bx, bz), len = Math.hypot(bx - ax, bz - az);
      for (const [px, py, pz] of [[ax, ya, az], [bx, yb, bz]]) cyl('wood', px, py - 0.2, pz, 0.07, 0.09, 1.25, WHITE, 6);
      for (const h of [0.45, 0.85]) rod('wood', ax, ya + h, az, bx, yb + h, bz, 0.045, 0.045, WHITE, 4);
      solid(mx, mz, len / 2, 0.08, Math.atan2(-(bz - az), bx - ax), Math.min(ya, yb) - 0.2, Math.max(ya, yb) + 1);
    }
    for (const [lx, lz] of [[6, 7.5], [-4.5, 8]]) { const [x, z] = at(lx, lz); bench(x, z, yaw + (lx > 0 ? 0.35 : -0.35)); }
    for (const [lx, lz] of [[-2.6, 3.4], [2.6, 3.4], [-6, -4]]) { const [x, z] = at(lx, lz); flowers(x, z, 2, 24, r); }
    done();

    // wheat and lavender in rows: one instanced mesh each
    const tuft = (kind) => {
      const t = new Batch(), q = rng(kind);
      for (let i = 0; i < 5; i++) {
        const x = (q() - 0.5) * 0.55, z = (q() - 0.5) * 0.55, h = (kind === 1 ? 0.85 : 0.5) + q() * 0.2, rx = (q() - 0.5) * 0.35, rz = (q() - 0.5) * 0.35;
        const tip = (m) => new THREE.Vector3(0, m, 0).applyEuler(new THREE.Euler(rx, 0, rz));
        const s = tip(h / 2), e = tip(h);
        t.add('plain', new THREE.CylinderGeometry(0.012, 0.022, h, 3, 1, true), xf(x + s.x, s.y, z + s.z, rx, 0, rz), kind === 1 ? 0xe2b53c : 0x6ea653);
        t.add('plain', new THREE.TetrahedronGeometry(0.11), xf(x + e.x, e.y, z + e.z, rx, 0, rz, 0.8, kind === 1 ? 2.3 : 2, 0.8), kind === 1 ? 0xffd75a : q() < 0.5 ? 0x9b6bea : 0xb98cff);
      }
      return t.build().children[0].geometry;
    };
    const spots = [[], []], step = high ? 0.78 : 1.4;
    for (let lx = -34; lx <= 34; lx += high ? 1.35 : 2) for (let lz = -34; lz <= 34; lz += step) {
      const x = cx + lx + (r() - 0.5) * 0.25, z = cz + lz + (r() - 0.5) * 0.4, d = Math.hypot(x - cx, z - cz);
      if (d < 14.2 || d > 34 || roadDist(x, z) <= 4 || waterDist(x, z) < 1.5) continue;
      const a = Math.atan2(x - cx, z - cz), sector = Math.floor(((a + TAU) % TAU) / (TAU / 6));
      if (Math.abs((((a + TAU) % (TAU / 6))) - TAU / 12) > TAU / 12 - 2.2 / d / 2) continue; // grass path between fields
      spots[sector % 2].push([x, z, r()]);
    }
    const m = new THREE.Matrix4(), col = new THREE.Color();
    spots.forEach((list, k) => {
      const mesh = new THREE.InstancedMesh(tuft(k + 1), MATERIALS.plain, list.length);
      list.forEach(([x, z, u], i) => {
        mesh.setMatrixAt(i, m.copy(xf(x, heightAt(x, z) - 0.03, z, 0, u * TAU, 0, 0.9 + u * 0.3)));
        mesh.setColorAt(i, col.setScalar(0.9 + u * 0.2));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    });
  }

  // ============================================================ misty swamp
  const shrooms = new Batch();
  {
    b = new Batch();
    const r = rng(4303), ground = heightAt;
    const HX = 157, HZ = 147, yaw = Math.atan2(159 - HX, 135 - HZ), sn = Math.sin(yaw), cs = Math.cos(yaw);
    const at = (lx, lz) => [HX + lx * cs + lz * sn, HZ - lx * sn + lz * cs];
    const gy = ground(HX, HZ), deck = gy + 1.2;
    // deck on stilts
    block('wood', HX, deck - 0.2, HZ, 5, 0.2, 5, yaw, WOOD2);
    solid(HX, HZ, 2.5, 2.5, yaw, deck - 0.2, deck);
    for (const lx of [-2.2, 0, 2.2]) for (const lz of [-2.2, 2.2]) { const [x, z] = at(lx, lz); rod('wood', x + (r() - 0.5) * 0.3, ground(x, z) - 0.8, z + (r() - 0.5) * 0.3, x, deck - 0.2, z, 0.16, 0.13, DARK); circle(x, z, 0.18, gy - 2, deck - 0.3); }
    for (let i = 0; i < 4; i++) { // steps
      const [x, z] = at(0, 2.5 + (3 - i) * 0.5 + 0.25), top = gy + 0.3 * (i + 1);
      block('wood', x, gy - 0.3, z, 1.5, top - gy + 0.3, 0.52, yaw, i % 2 ? WOOD : WOOD2);
      solid(x, z, 0.75, 0.26, yaw, gy - 0.3, top);
    }
    { // crooked hut
      const [x, z] = at(0, -0.7);
      b.box('wood', 3.4, 2.5, 3, xf(x, deck + 1.25, z, 0, yaw, 0.035), 0x8a6a9c);
      solid(x, z, 1.75, 1.55, yaw, deck, deck + 2.5);
      b.cyl('thatch', 1.3, 3, 1.5, xf(x, deck + 3.2, z, 0, yaw + Math.PI / 4, 0.07), 0xd9b25a, 4);
      b.cyl('thatch', 0, 1.35, 2.2, xf(x - cs * 0.25, deck + 4.95, z + sn * 0.25, 0, yaw + Math.PI / 4, 0.3), 0xc79b48, 4);
      block('wood', x - cs * 1, deck + 3.3, z + sn * 1, 0.4, 1.6, 0.4, yaw, DARK);
      const [dx, dz] = at(-0.55, 0.83);
      block('wood', dx, deck, dz, 1, 1.8, 0.14, yaw, DARK);
      for (const [lx, lz, t, up] of [[0.9, 0.84, 0, 1.4], [1.73, -0.7, Math.PI / 2, 1.3], [-1.73, -0.7, -Math.PI / 2, 1.3], [-0.2, 0.3, 0, 3.15]]) {
        const [wx, wz] = at(lx, lz);
        b.add('glow', new THREE.CircleGeometry(0.4, 10), xf(wx + Math.sin(yaw + t) * (up > 3 ? 1.55 : 0.06), deck + up, wz + Math.cos(yaw + t) * (up > 3 ? 1.55 : 0.06), 0, yaw + t), 0xffc94f);
        b.add('wood', new THREE.TorusGeometry(0.43, 0.07, 4, 12), xf(wx + Math.sin(yaw + t) * (up > 3 ? 1.57 : 0.08), deck + up, wz + Math.cos(yaw + t) * (up > 3 ? 1.57 : 0.08), 0, yaw + t), DARK);
      }
      const [wx, wz] = at(0.9, 1.3);
      lamps.push({ x: wx, y: deck + 1.4, z: wz, color: 0xffc94f, power: 1.1 });
    }
    // cauldron over a little fire, with two log seats
    const KX = 163.5, KZ = 140.5, ky = ground(KX, KZ);
    ball('plain', KX, ky + 0.72, KZ, 0.68, 0x3a3346, 1, 0.82, 1);
    b.add('plain', new THREE.TorusGeometry(0.55, 0.08, 6, 16), xf(KX, ky + 1.13, KZ, Math.PI / 2), 0x4a4258);
    b.add('glow', new THREE.CircleGeometry(0.52, 16), xf(KX, ky + 1.15, KZ, -Math.PI / 2), 0x6dff5a);
    for (let i = 0; i < 5; i++) { const a = i * 1.257; rod('wood', KX + Math.sin(a) * 0.95, ky + 0.05, KZ + Math.cos(a) * 0.95, KX, ky + 0.2, KZ, 0.09, 0.09, DARK); b.add('glow', new THREE.ConeGeometry(0.13, 0.42, 5), xf(KX + Math.sin(a + 0.6) * 0.5, ky + 0.22, KZ + Math.cos(a + 0.6) * 0.5), i % 2 ? 0xff8a2b : 0xffc23a); }
    circle(KX, KZ, 0.75, ky - 0.2, ky + 1.15);
    lamps.push({ x: KX, y: ky + 1.6, z: KZ, color: 0x7dff6a, power: 1 });
    for (const [dx, dz] of [[1.9, -0.5], [0.4, 1.9]]) {
      const x = KX + dx, z = KZ + dz, fy = ground(x, z);
      cyl('wood', x, fy - 0.2, z, 0.27, 0.32, 0.68, WOOD2, 10);
      circle(x, z, 0.28, fy - 0.2, fy + 0.48);
      seats.push({ x, z, floor: fy, top: 0.5, turn: Math.atan2(KX - x, KZ - z) });
    }
    // plank walk down the end of the trail and up to the hut steps
    const [fx, fz] = at(0, 5);
    const route = [[149.3, 106], [152, 116], [159, 135], [fx, fz]];
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i], len = Math.hypot(bx - ax, bz - az), t = Math.atan2(bx - ax, bz - az), s = Math.sin(t), c = Math.cos(t);
      for (let d = 0; d < len; d += 0.48) {
        const x = ax + s * d, z = az + c * d;
        block('wood', x, ground(x, z) - 0.02, z, 1.9 + r() * 0.3, 0.12, 0.42, t + (r() - 0.5) * 0.12, r() < 0.5 ? WOOD2 : 0xb08050);
      }
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      colliders.push({ type: 'surface', x: mx, z: mz, hw: 1.05, hd: len / 2, rot: t, heightAt: (lx, lz) => ground(mx + lx * c + lz * s, mz - lx * s + lz * c) + 0.1 });
    }
    for (const [x, z] of [[153.2, 109], [152.4, 126], [161.8, 133.4], [153.8, 139.6]]) lantern(x, ground(x, z), z, 1.9);
    // twisted bare trees
    const clear = (x, z, m) => roadDist(x, z) > m && waterDist(x, z) > 0.6 && Math.hypot(x - HX, z - HZ) > 6.5 && Math.hypot(x - KX, z - KZ) > 4;
    for (let i = 0, made = 0; i < 300 && made < 22; i++) {
      const x = SWAMP.x + (r() - 0.5) * 68, z = SWAMP.z + (r() - 0.5) * 68;
      if (!clear(x, z, 4.5)) continue;
      made++;
      let px = x, py = ground(x, z) - 0.3, pz = z, w = 0.42;
      const col = pick(r, [0x6d5470, 0x7a5c58, 0x5f5a72]);
      for (let k = 0; k < 4; k++) {
        const nx = px + (r() - 0.5) * 1.5, ny = py + 1.2 + r() * 0.5, nz = pz + (r() - 0.5) * 1.5;
        rod('wood', px, py, pz, nx, ny, nz, w, w * 0.72, col);
        if (k) {
          const bx = nx + (r() - 0.5) * 3.4, by = ny + 0.4 + r(), bz = nz + (r() - 0.5) * 3.4;
          rod('wood', nx, ny, nz, bx, by, bz, w * 0.45, 0.04, col, 5);
          rod('wood', bx, by, bz, bx + (r() - 0.5) * 1.4, by + 0.6, bz + (r() - 0.5) * 1.4, 0.04, 0.01, col, 4);
        }
        px = nx; py = ny; pz = nz; w *= 0.72;
      }
      circle(x, z, 0.45, py - 8, ground(x, z) + 3);
    }
    // big glowing mushrooms
    const cap = (x, z, h, rad, col) => {
      const y = ground(x, z);
      rod('plain', x, y - 0.1, z, x, y + h, z, rad * 0.22, rad * 0.16, 0xf3e8d4, 7);
      shrooms.add('glow', new THREE.SphereGeometry(rad, high ? 12 : 7, high ? 5 : 3, 0, TAU, 0, Math.PI / 2), xf(x, y + h - 0.05, z, 0, 0, 0, 1, 0.7, 1), col);
      shrooms.add('glow', new THREE.CircleGeometry(rad, high ? 12 : 7), xf(x, y + h - 0.05, z, Math.PI / 2), 0xfff0cf);
      for (let i = 0; i < 5; i++) { const a = r() * TAU, q = 0.3 + r() * 0.5; shrooms.add('glow', new THREE.IcosahedronGeometry(rad * 0.09, 0), xf(x + Math.sin(a) * rad * q, y + h - 0.04 + rad * 0.7 * Math.sqrt(1 - q * q), z + Math.cos(a) * rad * q, 0, 0, 0, 1, 0.4, 1), 0xffffff); }
      if (rad > 0.35) circle(x, z, rad * 0.25, y - 0.2, y + h);
    };
    const GLOW = [0x35e0c8, 0xb574ff, 0xff6fc4];
    const clusters = [[154.5, 137], [166, 135], [150, 122], [158.5, 127], [165, 147.5], [154, 156]];
    for (let i = 0; i < 200 && clusters.length < 22; i++) { const x = SWAMP.x + (r() - 0.5) * 64, z = SWAMP.z + (r() - 0.5) * 64; if (clear(x, z, 4)) clusters.push([x, z]); }
    clusters.forEach(([x, z], i) => {
      const col = GLOW[i % 3];
      if (!clear(x, z, 3)) return;
      cap(x, z, 1.1 + r() * 1.3, 0.6 + r() * 0.55, col);
      for (let k = 0; k < 4; k++) { const mx = x + (r() - 0.5) * 3, mz = z + (r() - 0.5) * 3; if (clear(mx, mz, 2.8)) cap(mx, mz, 0.25 + r() * 0.55, 0.14 + r() * 0.22, col); }
      if (i < 6 && i % 2 === 0) lamps.push({ x, y: ground(x, z) + 1, z, color: col, power: 0.8 });
    });
    done();

    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const caps = shrooms.build().children[0];
    caps.material = glowMat;
    caps.castShadow = caps.receiveShadow = false;
    scene.add(caps);
    ani.night = (k) => glowMat.color.setScalar(0.85 + k * 0.45);
    ani.night(0);

    // cauldron bubbles
    const bubbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 1), new THREE.MeshBasicMaterial({ color: 0xa8ff7a, transparent: true, opacity: 0.8 }), 14);
    const bm = new THREE.Matrix4();
    const rise = (t) => {
      for (let i = 0; i < 14; i++) {
        const u = (t * (0.3 + (i % 5) * 0.06) + i * 0.137) % 1, a = i * 2.4;
        const s = (0.4 + (i % 3) * 0.35) * Math.sin(u * Math.PI);
        bm.makeScale(s, s, s).setPosition(KX + Math.sin(a) * 0.38 + Math.sin(t * 2 + i) * 0.08 * u, ky + 1.15 + u * 1.5, KZ + Math.cos(a) * 0.38);
        bubbles.setMatrixAt(i, bm);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    };
    rise(0);
    bubbles.computeBoundingSphere();
    scene.add(bubbles);

    // low drifting mist: soft puffs that always face the camera, one draw call
    const pos = [], corner = [], seed = [], index = [];
    for (let i = 0; i < (high ? 60 : 28); i++) {
      const x = SWAMP.x + (r() - 0.5) * 76, z = SWAMP.z + (r() - 0.5) * 76, y = Math.max(ground(x, z), -1.6) + 0.55, s = 3.5 + r() * 4, ph = r() * TAU;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); corner.push(u * s, v * s * 0.24); seed.push(ph); }
      const o = i * 4;
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    geo.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    geo.boundingSphere.radius += 14;
    const mist = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: { value: 0 }, tint: { value: new THREE.Color() } },
      vertexShader: `attribute vec2 corner; attribute float seed; uniform float time; varying vec2 vUv; varying float vA;
        void main() {
          vec3 p = position + vec3(sin(time * 0.11 + seed) * 4.0, sin(time * 0.3 + seed) * 0.12, cos(time * 0.08 + seed * 2.0) * 4.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = length(mv.xyz);
          vA = smoothstep(2.0, 11.0, d) * (1.0 - smoothstep(60.0, 150.0, d));
          mv.xy += corner;
          vUv = vec2(sign(corner.x), sign(corner.y));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 tint; varying vec2 vUv; varying float vA;
        void main() {
          float a = max(0.0, 1.0 - dot(vUv, vUv));
          gl_FragColor = vec4(tint, a * a * vA * 0.3);
          #include <colorspace_fragment>
        }`,
    });
    const fog = new THREE.Mesh(geo, mist);
    scene.add(fog);
    const dayTint = new THREE.Color(0xe4f4ff), nightTint = new THREE.Color(0x46618c);
    ani.mist = (k) => mist.uniforms.tint.value.lerpColors(dayTint, nightTint, k);
    ani.mist(0);
    ani.push((dt, t) => { mist.uniforms.time.value = t; rise(t); });
  }

  // ============================================================ eagle lookout
  {
    b = new Batch();
    const r = rng(4404), y = LOOKOUT.y;
    // railing along the cliff edge, ends turned back
    const posts = [[-29.5, -123], [-28, -119.6], [-25, -118.9], [-22, -118.9], [-19, -118.9], [-16, -119], [-13.6, -120.2], [-12.6, -123.4]];
    posts.forEach(([x, z], i) => {
      const py = heightAt(x, z);
      block('wood', x, py - 0.4, z, 0.18, 1.6, 0.18, 0, WOOD);
      ball('plain', x, py + 1.28, z, 0.12, GOLD);
      if (!i) return;
      const [ax, az] = posts[i - 1], ay = heightAt(ax, az), len = Math.hypot(x - ax, z - az), rot = Math.atan2(-(z - az), x - ax);
      for (const h of [0.6, 1.05]) rod('wood', ax, ay + h, az, x, py + h, z, 0.06, 0.06, WOOD2);
      solid((ax + x) / 2, (az + z) / 2, len / 2 + 0.08, 0.1, rot, Math.min(ay, py) - 0.5, Math.max(ay, py) + 1.15);
    });
    { // eagle shrine
      const x = -26, z = -127, t = Math.atan2(5, -1.5), s = Math.sin(t), c = Math.cos(t);
      block('stone', x, y - 0.3, z, 2.6, 0.55, 2.6, t, CREAM[1]);
      solid(x, z, 1.3, 1.3, t, y - 0.3, y + 0.25);
      for (const lx of [-1, 1]) for (const lz of [-1, 1]) { const px = x + lx * c + lz * s, pz = z - lx * s + lz * c; cyl('plain', px, y + 0.25, pz, 0.11, 0.13, 2.3, WHITE, 8); circle(px, pz, 0.14, y, y + 2.5); }
      b.cyl('plain', 0, 2.1, 1.3, xf(x, y + 3.2, z, 0, t + Math.PI / 4), RED, 4);
      cyl('stone', x, y + 0.25, z, 0.3, 0.45, 0.9, CREAM[3], 8);
      circle(x, z, 0.45, y, y + 1.2);
      // golden eagle, wings spread
      ball('plain', x, y + 1.5, z, 0.25, GOLD, 1, 1.35, 1);
      ball('plain', x + s * 0.1, y + 1.93, z + c * 0.1, 0.15, WHITE);
      b.add('plain', new THREE.ConeGeometry(0.06, 0.2, 6), xf(x + s * 0.28, y + 1.9, z + c * 0.28, Math.PI / 2, 0, -t), 0xff9a1f);
      for (const k of [-1, 1]) for (let i = 0; i < 4; i++) b.box('plain', 0.62 - i * 0.1, 0.13, 0.07, xf(x + k * c * (0.45 + i * 0.1), y + 1.72 - i * 0.14, z - k * s * (0.45 + i * 0.1), 0, t, k * (0.55 - i * 0.12)), i % 2 ? 0xe0a526 : GOLD);
      ball('plain', x, y + 2.4, z, 0.14, GOLD);
    }
    bench(-19.5, -120.7, 0);
    lantern(-23.6, heightAt(-23.6, -121), -121, 2.1);
    for (let i = 0; i < 5; i++) flowers([-28, -14, -27, -15, -12][i], [-124, -126, -133, -133, -130][i], 3, 22, r);
    // flag pole with strings of little flags
    const px = -14.6, pz = -122.6, py = heightAt(px, pz);
    cyl('wood', px, py - 0.3, pz, 0.07, 0.11, 6.6, WHITE, 8);
    ball('plain', px, py + 6.4, pz, 0.17, GOLD);
    circle(px, pz, 0.15, py - 0.3, py + 6);
    for (const [ex, ez] of [[-25.3, -126.3], [-12.8, -127]]) {
      const ey = y + 2.6;
      if (ex > -20) { cyl('wood', ex, ey - 2.9, ez, 0.06, 0.08, 2.9, WHITE, 6); circle(ex, ez, 0.1, y - 0.3, ey); }
      for (let i = 1; i < 14; i++) {
        const u = i / 14, sag = Math.sin(u * Math.PI) * 0.5;
        const fx = px + (ex - px) * u, fy = py + 5.8 + (ey - py - 5.8) * u - sag, fz = pz + (ez - pz) * u;
        b.add('plain', new THREE.ConeGeometry(0.17, 0.36, 3), xf(fx, fy - 0.18, fz, Math.PI, 0, 0, 1, 1, 0.2), [RED, GOLD, BLUE, 0x3fbf6a, WHITE][i % 5]);
        const v = (i - 1) / 14;
        rod('wood', px + (ex - px) * v, py + 5.8 + (ey - py - 5.8) * v - Math.sin(v * Math.PI) * 0.5, pz + (ez - pz) * v, fx, fy, fz, 0.012, 0.012, DARK, 3);
      }
    }
    done();
    const pennant = new Batch();
    for (let i = 0; i < 6; i++) pennant.box('plain', 0.3, 0.9 - i * 0.12, 0.04, xf(0.22 + i * 0.29, 0, 0), i % 2 ? GOLD : RED);
    const flag = pennant.build();
    flag.position.set(px, py + 5.75, pz);
    scene.add(flag);
    ani.push((dt, t) => { flag.rotation.y = 0.35 + Math.sin(t * 1.7) * 0.22 + Math.sin(t * 4.1) * 0.06; });
  }

  return {
    update(dt, t) { for (const f of ani) f(dt, t); },
    setNight(k) { ani.night(k); ani.mist(k); },
  };
}
