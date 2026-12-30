// Medieval clothes: tops (garments.js), legs, feet, gloves, cloaks, hats and belts.
import * as THREE from '/vendor/three/three.module.js';
import { tube, skin, weights, grow, lerp, smooth } from './rig.js';
import {
  V, PI, FRONT, BACK, TAU, LINEN, STEEL, IRON, GOLD, LEATHER, DARK, mix,
  sheet, slab, ringPoint, around, surface, band, roll, cord, piece, stud, hoop, buildTop, ARMS, FULL,
  tent, lame, facing, pin, button, gem, buckle, limb,
} from './garments.js';
import { block, plate, drum } from '../world/hard.js';

const HAIR = { none: 'full', circlet: 'full', crown: 'full', straw: 'under', cap: 'under', feathered: 'under', hood: 'none', coif: 'none', veil: 'none', helmet: 'none' };

/** Which skin body.js may skip. */
export function coverage(look) {
  const booted = look.feet === 'boots' || look.feet === 'tall';
  return {
    torso: true,
    arms: ARMS[look.top] ?? 0.93,
    legs: booted && !FULL[look.top] && look.legs !== 'skirt' ? 1 : 0.9,
    hands: look.gloves === 'leather' || look.gloves === 'gauntlets',
    feet: look.feet === 'boots' || look.feet === 'tall' || look.feet === 'shoes',
    hair: HAIR[look.hat] ?? 'full',
  };
}

export function buildClothes(suit, M, look, { low = false } = {}) {
  const top = buildTop(suit, M, look, low);
  buildLegs(suit, M, look, top, low);
  buildFeet(suit, M, look, low);
  buildGloves(suit, M, look, top, low);
  buildCloak(suit, M, look, top, low);
  buildBelt(suit, M, look, top, low);
  buildHat(suit, M, look, top, low);
}

const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// ---------------------------------------------------------------- legs
function buildLegs(suit, M, look, top, low) {
  if (FULL[look.top]) return;
  const c = look.legsColor, kind = look.legs, seg = low ? 9 : 13, W = weights.skirt();
  if (kind === 'skirt') {
    // under the top's own skirt it follows just inside; below that hem it flares out to the ankles
    const hem = 0.07, join = Math.min(1.06, top.S.hem + 0.02);
    const inner = (y) => { const r = top.S.ring(y); return { ...r, w: r.w - 0.006, f: r.f - 0.006, b: r.b - 0.006 }; };
    const from = inner(join);
    const ring = (y) => {
      if (y >= join) return inner(y);
      const t = Math.min(1, (join - y) / (join - hem)) ** 0.75, r = around(M, y, 0.014);
      r.w = Math.max(r.w, lerp(from.w, 0.31, t)); r.f = Math.max(r.f, lerp(from.f, 0.23, t)); r.b = Math.max(r.b, lerp(from.b, 0.25, t));
      return r;
    };
    const bump = (a, y) => 0.028 * (0.5 + 0.5 * Math.sin(a * 14 + Math.sin(a * 3))) * smooth(join, hem, y);
    const S = { ring, point: (a, y, e = 0) => ringPoint(ring(y), a, bump(a, y) + e, y) };
    band(suit, 'cloth', c, S, hem, 1.085, 0, W, { seg: low ? 20 : 32, rows: low ? 11 : 16 });
    roll(suit, 'cloth', c, S, hem, W, { seg: low ? 20 : 32, shade: 0.75 });
    return;
  }
  const booted = look.feet === 'boots' || look.feet === 'tall';
  const loose = kind === 'trousers';
  const d = loose ? 0.009 : 0.007, end = loose ? (booted ? 0.9 : 0.93) : 0.98;
  // A long top hides the upper legs; leaving them out also stops them showing through it mid-stride.
  const t0 = Math.max(0, (0.905 - (top.S.hem + 0.13)) / 0.83), hidden = top.S.hem < 0.72;
  // seat
  const S = surface(M, { d, hem: 0.95 });
  const seat = (a, y) => {
    const r = around(M, y, d);
    if (y >= 0.99) return S.point(a, y);
    return ringPoint(r, a, 0, y);
  };
  if (!hidden) {
    suit.add('cloth', sheet(low ? 4 : 7, low ? 16 : 24, (v, u) => seat(u * TAU, lerp(0.845, 1.085, v)), W, { closed: true }), c, 0.96);
    // closed underneath, between the legs
    suit.add('cloth', sheet(1, low ? 16 : 24, (v, u) => {
      const p = seat(u * TAU, 0.845);
      return V(p.x * v, lerp(0.815, 0.845, v), p.z * v);
    }, W, { closed: true }), c, 0.8);
  }
  for (const s of [1, -1]) {
    const rings = span(t0, end, low ? 8 : 14).map((t) => grow(M.leg(s, t), d + (loose ? 0.003 * Math.sin(PI * t) : 0)));
    const bump = loose ? (a, i, n) => {
      const t = lerp(t0, end, i / (n - 1));
      return 0.004 * Math.sin(a * 3 + i * 1.9) * (Math.exp(-(((t - 0.55) / 0.12) ** 2)) + Math.exp(-(((t - 0.95) / 0.1) ** 2)));
    } : undefined;
    suit.add('cloth', tube(rings, { seg, weight: weights.leg(M, s), bump }), c);
    if (loose) hoop(suit, M, 'leg', s, 'cloth', c, end - 0.025, end, d + 0.004, { seg, shade: 0.75 });
    else if (kind === 'hose' && !low) hoop(suit, M, 'leg', s, 'leather', DARK, 0.56, 0.59, d + 0.003, { seg }); // garter
    if (kind === 'wraps') {
      const wrap = mix(c, '#c2ac84', 0.45);
      const n = low ? 5 : 8;
      for (let i = 0; i < n; i++) {
        const ta = lerp(0.56, 0.94, i / n), tb = ta + 0.38 / n * 1.15, tilt = (i % 2 ? 0.014 : -0.014);
        const rs = [ta, tb].map((t, j) => {
          const r = grow(M.leg(s, t), 0.0115 + (j ? 0 : 0.004));
          return { ...r, x: V(1, tilt * 8, 0).normalize() };
        });
        suit.add('cloth', tube(rs, { seg, weight: weights.leg(M, s) }), wrap, i % 2 ? 0.8 : 1.05);
      }
      hoop(suit, M, 'leg', s, 'leather', LEATHER, 0.54, 0.58, 0.017, { seg });
    }
  }
}

// ---------------------------------------------------------------- feet
// z, half width, height of the upper
const LAST = [[-0.07, 0.026, 0.062], [-0.052, 0.043, 0.1], [-0.012, 0.049, 0.125], [0.035, 0.05, 0.095], [0.08, 0.055, 0.066], [0.12, 0.052, 0.052], [0.152, 0.038, 0.042], [0.17, 0.014, 0.034]];
function footRings(M, s, grown = 0, pointed = false) {
  const k = lerp(0.95, 1.14, M.build) * (M.female ? 0.93 : 1), x = M.joint[s > 0 ? 'footL' : 'footR'].x;
  const table = pointed ? [...LAST.slice(0, 5), [0.122, 0.042, 0.048], [0.17, 0.022, 0.034], [0.215, 0.004, 0.038]] : LAST;
  return table.map(([z, w, h], i) => {
    const toe = pointed && i === table.length - 1, base = toe ? 0.026 : 0.012, mid = (base + h) / 2;
    return { c: V(x, mid, z), x: V(1, 0, 0), z: V(0, 1, 0), w: w * k + grown, f: (h - mid) + grown, b: mid - base };
  });
}
function sole(suit, M, s, color, pointed, seg, grown = 0.004) {
  const rings = footRings(M, s, grown, pointed).map((r) => ({ ...r, c: V(r.c.x, 0.009, r.c.z), f: 0.009, b: 0.009 }));
  suit.add('leather', tube(rings, { seg, shape: 3.2, weight: weights.bone(s > 0 ? 'footL' : 'footR'), capStart: true, capEnd: true }), color, 0.5);
}
function bootBuckle(suit, M, s, t, d) {
  const L = limb(M, 'leg', s);
  buckle(suit, facing(L.point(t, 0.45, d), L.normal(t, 0.45)), 0.03, 0.032, L.weight);
}
/** Steel over the top of a boot: a toe cap and lames up to the instep. */
function sabaton(suit, M, s, bone) {
  const rings = footRings(M, s, 0.004), at = (z) => {
    let i = 1;
    while (i < rings.length - 1 && rings[i].c.z < z) i++;
    const p = rings[i - 1], q = rings[i], t = (z - p.c.z) / (q.c.z - p.c.z);
    return { ...p, shape: 2.5, c: p.c.clone().lerp(q.c, t), w: lerp(p.w, q.w, t), f: lerp(p.f, q.f, t), b: lerp(p.b, q.b, t) };
  };
  [[0.172, 0.105], [0.115, 0.078], [0.088, 0.051], [0.061, 0.022]].forEach(([z0, z1], i) => lame(suit, 'metal', STEEL, i ? 1 : 4, 8, (v, u, out) => {
    const a = lerp(-0.1, PI + 0.1, u), tip = i ? 1 : smooth(-0.02, 0.3, v), r = at(lerp(z0, z1, v)), d = out + 0.004 * (1 - v) + 0.005 * tent(a, FRONT, 1), p = ringPoint(r, a, 0);
    p.add(V(Math.cos(a) * d, Math.sin(a) * d, i ? 0 : 0.006 * (1 - v))); // rings of a foot stand upright
    return p.sub(r.c).multiplyScalar(tip).add(r.c); // the toe cap closes at its tip
  }, bone, { top: false, bottom: i > 0, cu: [0.5], shade: i % 2 ? 0.88 : 1 }));
}
function buildFeet(suit, M, look, low) {
  const kind = look.feet, c = look.feetColor, seg = low ? 8 : 11;
  if (kind === 'barefoot') return;
  for (const s of [1, -1]) {
    const bone = weights.bone(s > 0 ? 'footL' : 'footR'), pointed = kind === 'shoes';
    sole(suit, M, s, c, pointed, seg, kind === 'sandals' ? 0.008 : 0.004);
    const rings = footRings(M, s, 0, pointed);
    if (kind === 'sandals') {
      for (const [a, b] of [[0.055, 0.085], [0.108, 0.128]]) { // straps over the toes and instep
        const at = (z) => {
          let i = 1;
          while (i < rings.length - 1 && rings[i].c.z < z) i++;
          const p = rings[i - 1], q = rings[i], t = (z - p.c.z) / (q.c.z - p.c.z);
          return { ...p, c: p.c.clone().lerp(q.c, t), w: lerp(p.w, q.w, t) + 0.004, f: lerp(p.f, q.f, t) + 0.006, b: lerp(p.b, q.b, t) };
        };
        suit.add('leather', tube([at(a), at(b)], { seg, shape: 2.4, from: -0.9, to: PI + 0.9, weight: bone }), c);
      }
      cord(suit, 'leather', c, [V(rings[0].c.x, 0.02, -0.066), V(rings[0].c.x, 0.085, -0.066), V(rings[0].c.x, 0.1, -0.05)], 0.006, bone, { n: 6 });
      cord(suit, 'leather', c, [V(rings[0].c.x, 0.064, 0.115), V(rings[0].c.x, 0.11, 0.045), V(rings[0].c.x, 0.135, 0.022)], 0.005, bone, { n: 6 });
      hoop(suit, M, 'leg', s, 'leather', c, 0.925, 0.96, 0.008, { seg });
      continue;
    }
    suit.add('leather', tube(rings, { seg, shape: 2.5, weight: bone, capStart: true, capEnd: true }), c);
    if (!low && look.top === 'plate' && !pointed) sabaton(suit, M, s, bone);
    const tTop = kind === 'tall' ? 0.56 : kind === 'boots' ? 0.73 : 0.945;
    const d = kind === 'shoes' ? 0.012 : 0.018;
    const shaft = span(tTop, 1, low ? 4 : 7).map((t) => grow(M.leg(s, t), d));
    const a = shaft[shaft.length - 1];
    shaft.push({ ...a, c: V(a.c.x, 0.055, -0.014), w: a.w + 0.002, b: a.b + 0.004 });
    suit.add('leather', tube(shaft, { seg, weight: weights.leg(M, s), bump: low ? undefined : (ang, i, n) => (i > n - 5 ? 0.003 * Math.sin(i * 2.6) : 0) }), c);
    if (kind === 'tall') {
      const cuff = [[0.545, 0.02], [0.558, 0.032], [0.62, 0.036], [0.655, 0.026]].map(([t, e]) => grow(M.leg(s, t), e));
      suit.add('leather', tube(cuff, { seg, weight: weights.leg(M, s) }), c, 1.3);
      hoop(suit, M, 'leg', s, 'leather', DARK, 0.84, 0.87, 0.022, { seg });
      if (!low && look.top !== 'plate') bootBuckle(suit, M, s, 0.855, 0.0235);
    } else if (kind === 'boots') {
      hoop(suit, M, 'leg', s, 'leather', c, 0.725, 0.765, d + 0.005, { seg, shade: 0.65 });
      if (!low && look.top !== 'plate') {
        hoop(suit, M, 'leg', s, 'leather', DARK, 0.86, 0.89, 0.023, { seg, rows: 1 });
        bootBuckle(suit, M, s, 0.875, 0.0245);
      }
    } else {
      hoop(suit, M, 'leg', s, 'leather', c, 0.94, 0.965, d + 0.004, { seg, shade: 0.6 });
    }
  }
}

// ---------------------------------------------------------------- hands
function buildGloves(suit, M, look, top, low) {
  const kind = look.gloves;
  if (kind === 'none') return;
  const seg = low ? 8 : 10;
  for (const s of [1, -1]) {
    const n = s > 0 ? 'L' : 'R', H = M.joint[`hand${n}`], dir = H.clone().sub(M.joint[`fore${n}`]).normalize();
    const wrist = M.arm(s, 1), aw = weights.arm(M, s), hand = weights.bone(`hand${n}`);
    const over = (t) => top.arm(t) + 0.008;
    if (kind === 'bracers') {
      const rings = span(0.6, 0.97, 6).map((t) => grow(M.arm(s, t), over(t) - 0.001));
      suit.add('leather', tube(rings, { seg: seg + 4, weight: aw }), LEATHER);
      for (const t of [0.6, 0.945]) hoop(suit, M, 'arm', s, 'leather', DARK, t, t + 0.03, over(t) + 0.002, { seg: seg + 4 });
      if (!low) for (const t of [0.69, 0.78, 0.87]) hoop(suit, M, 'arm', s, 'leather', look.trimColor, t, t + 0.018, over(t) + 0.001, { seg: seg + 4, shade: 0.8 });
      continue;
    }
    const metal = kind === 'gauntlets', mat = metal ? 'metal' : 'leather', col = metal ? STEEL : mix(LEATHER, look.feetColor, 0.5);
    const big = lerp(0.95, 1.12, M.build) * (M.female ? 0.9 : 1);
    const r = (u, w, f, z = 0) => ({ c: H.clone().addScaledVector(dir, u).add(V(0, 0, z)), x: wrist.x, z: wrist.z, w: w * big, f: f * big, b: f * big });
    if (metal && !low) { gauntlet(suit, M, s, H, dir, r, hand, over); continue; }
    const palm = [r(-0.025, 0.033, 0.03), r(0.01, 0.028, 0.038), r(0.05, 0.024, 0.047), r(0.085, 0.019, 0.045), r(0.098, 0.011, 0.038)];
    suit.add(mat, tube(palm, { seg, weight: hand, capStart: true, capEnd: true }), col);
    const fingers = low ? [[0, 0.036, 0.07]] : [[0.031, 0.011, 0.066], [0.01, 0.0115, 0.078], [-0.011, 0.011, 0.074], [-0.031, 0.01, 0.056]];
    for (const [z, rad, len] of fingers) {
      const fr = [r(0.082, low ? 0.016 : rad, rad, z), r(0.082 + len * 0.6, low ? 0.014 : rad * 0.92, rad * 0.92, z), r(0.082 + len, low ? 0.008 : rad * 0.65, rad * 0.65, z)];
      fr[2].c.x -= s * 0.008;
      suit.add(mat, tube(fr, { seg: low ? 8 : 5, weight: hand, capEnd: true }), col, metal && z ? 0.85 : 1);
    }
    const thumb = [r(0.02, 0.017, 0.017, 0.032), r(0.055, 0.014, 0.014, 0.052), r(0.092, 0.009, 0.009, 0.056)];
    suit.add(mat, tube(thumb, { seg: low ? 6 : 8, weight: hand, capEnd: true }), col);
    // cuff, over the sleeve end
    const t0 = metal ? 0.74 : 0.86, flare = metal ? 0.022 : 0.009;
    const cuff = span(t0, 1, 4).map((t) => grow(M.arm(s, t), over(t) + flare * (1 - (t - t0) / (1 - t0))));
    suit.add(mat, tube(cuff, { seg: seg + 4, weight: aw }), col, metal ? 1 : 0.85);
    hoop(suit, M, 'arm', s, mat, metal ? GOLD : DARK, t0, t0 + 0.022, over(t0) + flare + 0.002, { seg: seg + 4 });
    if (metal) {
      hoop(suit, M, 'arm', s, 'metal', STEEL, 0.955, 1, over(1) + 0.004, { seg: seg + 4, shade: 0.75 });
      stud(suit, 'metal', STEEL, H.clone().addScaledVector(dir, 0.06).add(V(s * 0.022 * big, 0, 0)), 0.024, hand, 1.2, 1.15);
    }
  }
}

/** A steel glove: lames over the back of the hand and each finger, and a flared cuff. The palm is dark leather-grey. */
function gauntlet(suit, M, s, H, dir, r, hand, over) {
  suit.add('metal', tube([r(-0.025, 0.033, 0.03), r(0.01, 0.028, 0.038), r(0.05, 0.024, 0.047), r(0.085, 0.019, 0.045), r(0.098, 0.011, 0.038)], { seg: 10, weight: hand, capStart: true, capEnd: true }), IRON, 0.45);
  /** A lame over the back of a hand part from h0 to h1 metres past the wrist; size(h) -> [thickness, half width]. */
  const over1 = (h0, h1, size, z, wide, bulge, nu, o) => lame(suit, 'metal', STEEL, bulge ? 2 : 1, nu, (v, u, out) => {
    const a = lerp(-wide, wide, s > 0 ? u : 1 - u), h = lerp(h1, h0, v), [w, f, bend = 0] = size(h), q = r(h, w, f, z);
    q.c.x -= s * bend;
    return ringPoint(q, s > 0 ? a : PI - a, out + 0.003 + 0.002 * (1 - v) + bulge * Math.sin(PI * v));
  }, hand, { top: false, t: 0.002, bev: 0.0016, gap: 0.004, ...o });
  const back = (h) => [lerp(0.031, 0.02, Math.max(0, h) / 0.09), lerp(0.034, 0.047, Math.min(1, Math.max(0, h) / 0.05))];
  over1(-0.01, 0.034, back, 0, 1.15, 0, 6, { shade: 0.9 });
  over1(0.028, 0.062, back, 0, 1.15, 0, 6);
  over1(0.056, 0.092, back, 0, 1.15, 0.006, 6, { cv: [0.5], shade: 1.1 });
  const digit = (z, rad, h0, len, z1 = z) => {
    const size = (h) => { const k = (h - h0) / len; return [rad * lerp(1, 0.72, k * k), rad * lerp(1, 0.75, k * k), 0.008 * k * k]; }, at = (k) => { const h = h0 + len * k, [w, f, b] = size(h), q = r(h, w, f, lerp(z, z1, k)); q.c.x -= s * b; return q; };
    suit.add('metal', tube([at(0), at(0.55), at(1)], { seg: 5, weight: hand, capEnd: true }), IRON, 0.5);
    for (let i = 0; i < 3; i++) over1(h0 + len * (i / 3 - 0.03), h0 + len * ((i + 1) / 3 + (i < 2 ? 0.05 : 0.02)), size, lerp(z, z1, (i + 0.5) / 3), 1.35, 0, 3, { sides: false, shade: i % 2 ? 0.85 : 1 });
  };
  for (const [z, rad, len] of [[0.031, 0.011, 0.066], [0.01, 0.0115, 0.078], [-0.011, 0.011, 0.074], [-0.031, 0.01, 0.056]]) digit(z, rad, 0.084, len);
  digit(0.034, 0.0145, 0.022, 0.07, 0.056);
  const L = limb(M, 'arm', s), t0 = 0.735, flare = (v) => over(1) + 0.006 + 0.024 * v ** 1.6;
  lame(suit, 'metal', STEEL, 3, 12, L.fn(t0, 0.985, -PI, PI, (v, a) => flare(v) + 0.005 * tent(a, 0, 0.9)), L.weight, { closed: true, brow: 0.007, raise: 0.002, cu: [0.5] });
  lame(suit, 'metal', GOLD, 1, 12, L.fn(t0 + 0.035, t0 + 0.055, -PI, PI, (v, a) => flare(lerp(0.78, 0.86, v)) + 0.0025 + 0.005 * tent(a, 0, 0.9)), L.weight, { closed: true, t: 0.002, bev: 0.0015, gap: 0.003, cu: [0.5] });
  for (const a of [-1.9, -0.7, 0.7, 1.9]) pin(suit, L.point(0.95, a, flare(0.14) + 0.003), L.normal(0.95, a), L.weight);
}

// ---------------------------------------------------------------- cloaks
function buildCloak(suit, M, look, top, low) {
  const kind = look.cloak;
  if (kind === 'none') return;
  const fur = kind === 'fur', mat = fur ? 'fur' : 'cloth', c = look.cloakColor, W = weights.cloak();
  const hem = { short: 1.07, long: 0.14, fur: 0.45 }[kind];
  const sx = M.joint.armL.x, shoulder = sx + M.arm(1, 0).w + top.pad * 0.7 + 0.02;
  // y, half width, depth behind, depth in front
  const P = [[1.505, 0.084, 0.092, 0.08], [1.475, shoulder * 0.62, 0.125, 0.1], [1.44, shoulder + 0.012, 0.155, 0.125], [1.36, shoulder + 0.045, 0.175, 0.14],
    [1.2, shoulder + 0.05, 0.185, 0.14], [0.95, 0.3, 0.215, 0.15], [0.55, 0.34, 0.27, 0.18], [0.1, 0.38, 0.32, 0.2]];
  const ring = (y) => {
    let i = 1;
    while (i < P.length - 1 && P[i][0] > y) i++;
    const p = P[i - 1], q = P[i], t = Math.min(1, Math.max(0, (p[0] - y) / (p[0] - q[0])));
    const [w, b, f] = [1, 2, 3].map((k) => lerp(p[k], q[k], t));
    const under = top.S.ring(Math.min(1.49, Math.max(y, 0.14)));
    return { c: V(0, y, under.c.z), x: V(1, 0, 0), z: V(0, 0, 1), w: Math.max(w, under.w + 0.035), f: Math.max(f, under.f + 0.035), b: Math.max(b, under.b + (y < 1.0 ? 0.075 : 0.042)), shape: 2.3 };
  };
  const start = (y) => lerp(PI + 0.42, FRONT + 0.42, smooth(1.3, 1.45, y));
  const point = (e) => (v, u) => {
    const y = lerp(hem, 1.498, v < 0.6 ? v / 0.6 * 0.82 : 0.82 + (v - 0.6) / 0.4 * 0.18), a0 = start(y), a = lerp(a0, 3 * PI - a0, u);
    const low01 = smooth(1.36, hem, y);
    const fold = (fur ? 0.01 : 0.028) * (0.5 + 0.5 * Math.sin((a - BACK) * (fur ? 7 : 12))) * low01;
    const shag = fur ? 0.007 * Math.sin(a * 41 + y * 90) : 0;
    const p = ringPoint(ring(y), a, fold + shag + e, y);
    if (fur && v === 0) p.y += 0.02 * Math.sin(a * 29);
    return p;
  };
  const nv = low ? 10 : 13, nu = low ? 18 : 28;
  slab(suit, mat, c, nv, nu, point(0), point(-0.009), W, { col: fur ? undefined : (v, u) => 0.82 + 0.18 * (0.5 + 0.5 * Math.sin((lerp(PI, TAU, u) - BACK) * 12)) });
  if (fur) { // a thick ruff round the shoulders
    const ruff = (v, u) => {
      const q = v * PI, y = lerp(1.335, 1.5, v), a0 = lerp(FRONT + 0.3, FRONT + 0.2, v), a = lerp(a0, 3 * PI - a0, u);
      const p = ringPoint(ring(y), a, -0.004 + 0.05 * Math.sin(q) + 0.008 * Math.sin(a * 37) * Math.sin(v * 17), y);
      p.y += 0.008 * Math.sin(a * 23) * (1 - v);
      return p;
    };
    suit.add('fur', sheet(low ? 4 : 5, nu, ruff, weights.torso()), mix(c, '#cbb994', 0.4));
  } else {
    const edge = (v, u) => { const a0 = start(1.33 + 0), y = lerp(hem, hem + 0.035, v); const s0 = start(y); return ringPoint(ring(y), lerp(s0, 3 * PI - s0, u), 0.028 * (0.5 + 0.5 * Math.sin((lerp(s0, 3 * PI - s0, u) - BACK) * 12)) * smooth(1.36, hem, y) + 0.003, y); };
    suit.add('cloth', sheet(1, nu, edge, W), look.trimColor, 0.8);
  }
  // clasp and cord at the throat
  const S = top.S, y = 1.425, T = weights.torso();
  const pins = [1, -1].map((s) => {
    const at = ringPoint(ring(1.45), FRONT + s * -0.5, 0.004, 1.445);
    if (low) stud(suit, 'metal', GOLD, at, 0.022, T, 0.55); else button(suit, at, V(-s * Math.sin(-0.5), 0.25, Math.cos(0.5)), T, 0.024);
    return at;
  });
  cord(suit, 'metal', GOLD, [pins[0], S.point(FRONT - 0.2, y, 0.026), S.point(FRONT, y - 0.01, 0.028), S.point(FRONT + 0.2, y, 0.026), pins[1]], 0.0045, T, { n: low ? 8 : 16 });
}

// ---------------------------------------------------------------- belts
function buildBelt(suit, M, look, top, low) {
  const kind = look.belt;
  if (kind === 'none') return;
  const S = top.S, y = top.waist, W = weights.skirt(), seg = low ? 22 : 30;
  if (kind === 'rope') {
    const col = '#a8905f';
    for (const [dy, sh] of [[-0.008, 0.85], [0.008, 1]]) {
      const pts = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * TAU; return S.point(a, y + dy + 0.002 * Math.sin(a * 24), 0.011); });
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), seg, 0.0085, low ? 3 : 4, true);
      suit.add('cloth', skin(g, W), col, sh);
    }
    stud(suit, 'cloth', col, S.point(FRONT + 0.25, y, 0.022), 0.024, W, 0.8);
    for (const [a, end] of [[FRONT + 0.2, 0.72], [FRONT + 0.34, 0.8]]) {
      const pts = [y, lerp(y, end, 0.33), lerp(y, end, 0.66), end].map((h) => S.point(a, h, 0.02));
      cord(suit, 'cloth', col, pts, 0.0075, W, { n: low ? 6 : 14 });
      stud(suit, 'cloth', col, pts[3], 0.014, W, 1);
    }
    return;
  }
  band(suit, 'leather', LEATHER, S, y - 0.024, y + 0.024, 0.01, W, { seg });
  for (const [dy, dir] of [[-0.024, 1], [0.024, -1]]) roll(suit, 'leather', DARK, S, y + dy, W, { e: 0.009, h: 0.006, dir, seg });
  // buckle and tongue
  const steel = look.top === 'plate' ? 0.014 : 0;
  if (low) {
  const b = S.point(FRONT, y, 0.02);
  piece(suit, 'metal', GOLD, new THREE.TorusGeometry(0.031, 0.0065, 5, 4), new THREE.Matrix4().makeRotationZ(PI / 4).setPosition(b), W);
  piece(suit, 'metal', GOLD, new THREE.BoxGeometry(0.04, 0.006, 0.006), new THREE.Matrix4().makeTranslation(b.x + 0.008, b.y, b.z + 0.002), W);
  cord(suit, 'leather', LEATHER, [S.point(FRONT - 0.3, y, 0.018), S.point(FRONT - 0.36, y - 0.06, 0.018), S.point(FRONT - 0.38, y - 0.15, 0.02)], 0.01, W, { n: 8 });
  } else {
    const out = (a) => V(Math.cos(a), 0, Math.sin(a)), on = (a, e) => facing(S.point(a, y, e), out(a));
    buckle(suit, on(FRONT, 0.0165), 0.066, 0.066, W, GOLD);
    piece(suit, 'metal', GOLD, block(0.011, 0.058, 0.006, 0.002), on(FRONT - 0.33, 0.014), W, 0.9); // keeper loop
    for (const a of [0.46, 0.56, 0.66]) pin(suit, S.point(FRONT - a, y, 0.0115), out(FRONT - a), W, 0.005, GOLD);
    // the loose end hangs down flat, with a metal tip
    const hang = (lo, hi, e, k) => (v, u, d) => S.point(FRONT - 0.33 + (u - 0.5) * k * (v < 0.3 ? 0.55 + v * 1.5 : 1), lerp(lo, hi, v), e + steel + d);
    lame(suit, 'leather', LEATHER, 3, 2, hang(y - 0.165, y - 0.022, 0.012, 0.2), W, { top: false, gap: 0.002 });
    lame(suit, 'metal', GOLD, 2, 2, hang(y - 0.18, y - 0.14, 0.0135, 0.215), W, { gap: 0.004 });
  }

  if (kind === 'pouch') {
    const a = FRONT + 0.95, at = S.point(a, y - 0.085, 0.045); // right hip
    const out = V(Math.cos(a), 0, Math.sin(a)), turn = new THREE.Matrix4().makeRotationY(Math.atan2(out.x, out.z));
    const place = (dy, dz, sx, sy, sz) => turn.clone().scale(V(sx, sy, sz)).setPosition(at.x + out.x * dz, at.y + dy, at.z + out.z * dz);
    if (!low) { // a boxed pouch with a stiff flap and a clasp
      const put = (mat, col, g, dy, dz, sh) => piece(suit, mat, col, g, place(dy, dz + steel, 1, 1, 1), W, sh);
      put('leather', mix(LEATHER, '#8a5a2b', 0.6), block(0.1, 0.096, 0.05, 0.015), -0.018, -0.004);
      put('leather', LEATHER, block(0.108, 0.014, 0.06, 0.005), 0.034, -0.002);
      put('leather', LEATHER, plate([[-0.053, 0.03], [-0.053, -0.012], [-0.03, -0.03], [0.03, -0.03], [0.053, -0.012], [0.053, 0.03]], 0.007, 0.0025), 0.005, 0.0245);
      put('metal', GOLD, plate([[-0.013, 0.014], [-0.013, -0.01], [0, -0.022], [0.013, -0.01], [0.013, 0.014]], 0.005, 0.0015), -0.018, 0.03);
      for (const x of [-0.036, 0.036]) pin(suit, V(x, 0.02, 0).applyMatrix4(place(0, 0.028 + steel, 1, 1, 1)), out, W, 0.004, GOLD);
      for (const x of [-0.028, 0.028]) put('leather', DARK, block(0.016, 0.075, 0.007, 0.002).translate(x, 0, 0), 0.075, -0.02);
      return;
    }
    const ball = () => new THREE.SphereGeometry(1, low ? 8 : 14, low ? 6 : 10);
    piece(suit, 'leather', mix(LEATHER, '#8a5a2b', 0.6), ball(), place(-0.01, 0, 0.056, 0.062, 0.036), W);
    piece(suit, 'leather', LEATHER, ball(), place(0.022, 0.006, 0.061, 0.033, 0.042), W);
    stud(suit, 'metal', GOLD, at.clone().addScaledVector(out, 0.046), 0.009, W);
    cord(suit, 'leather', DARK, [S.point(a, y, 0.016), at.clone().add(V(0, 0.05, 0))], 0.008, W, { n: 3 });
  }
  if (kind === 'sword') {
    // scabbard on the left hip (+x), angled back, clear of whatever skirt is under it
    const reach = (h) => S.ring(Math.max(h, S.hem)).w + 0.045;
    const hip = Math.max(reach(y), reach(0.9));
    const end = Math.max(reach(0.45), hip + 0.03);
    const p0 = V(hip, y - 0.01, 0.045), p1 = V(Math.max(end, hip + 0.04), 0.42, -0.07);
    const dir = p1.clone().sub(p0).normalize(), side = V(0, 0, 1).cross(dir).normalize();
    const zed = dir.clone().cross(side).normalize(), w = weights.bone('hips');
    const r = (u, hw, th) => ({ c: p0.clone().addScaledVector(dir, u), x: side, z: zed, w: th, f: hw, b: hw });
    const len = p0.distanceTo(p1);
    suit.add('leather', tube([r(0, 0.03, 0.014), r(len * 0.85, 0.022, 0.011), r(len, 0.008, 0.006)], { seg: 8, weight: w, capStart: true, capEnd: true }), DARK, 1.3);
    cord(suit, 'leather', LEATHER, [S.point(0.55, y, 0.014), p0.clone().addScaledVector(dir, 0.06)], 0.012, w, { n: 3 });
    if (!low) { swordFittings(suit, p0, dir, side, zed, len, w, r); return; }
    for (const u of [0.02, len * 0.35, len - 0.08]) suit.add('metal', tube([r(u, 0.033, 0.017), r(u + 0.028, 0.032, 0.016)], { seg: 8, weight: w }), IRON);
    suit.add('metal', tube([r(len - 0.05, 0.02, 0.012), r(len + 0.012, 0.006, 0.006)], { seg: 8, weight: w, capEnd: true }), STEEL);
    suit.add('metal', tube([r(-0.016, 0.088, 0.012), r(0.004, 0.088, 0.012)], { seg: 8, weight: w, capStart: true, capEnd: true }), STEEL); // crossguard
    suit.add('leather', tube([r(-0.12, 0.015, 0.014), r(-0.07, 0.018, 0.016), r(-0.016, 0.015, 0.014)], { seg: 8, weight: w }), LEATHER);
    stud(suit, 'metal', GOLD, p0.clone().addScaledVector(dir, -0.138), 0.024, w, 0.75);
  }
}

/** Guard, ridged grip, wheel pommel, and the metal mouth, bands and tip of the scabbard. */
function swordFittings(suit, p0, dir, side, zed, len, w, r) {
  const put = (mat, col, g, u, sh) => piece(suit, mat, col, g, new THREE.Matrix4().makeBasis(zed, dir.clone().negate(), side.clone().negate()).setPosition(p0.clone().addScaledVector(dir, u)), w, sh);
  const both = (half) => [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
  put('metal', STEEL, plate(both([[0, -0.016], [0.022, -0.009], [0.07, -0.006], [0.092, -0.014], [0.096, 0.008], [0.07, 0.006], [0.022, 0.009], [0, 0.012]]).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6).slice(0, -1), 0.024, 0.005), -0.008);
  suit.add('leather', tube(Array.from({ length: 11 }, (_, i) => r(lerp(-0.12, -0.016, i / 10), i % 2 ? 0.0175 : 0.0145, i % 2 ? 0.0155 : 0.013)), { seg: 8, weight: w }), LEATHER);
  put('metal', GOLD, drum(0.025, 0.025, 0.02, 10, 0.005).rotateX(PI / 2), -0.138);
  put('metal', GOLD, drum(0.012, 0.015, 0.027, 8, 0.004).rotateX(PI / 2), -0.138, 1.2);
  put('metal', STEEL, block(0.07, 0.05, 0.036, 0.005), 0.03); // throat
  put('metal', GOLD, block(0.074, 0.008, 0.04, 0.003), 0.052);
  put('metal', IRON, block(0.064, 0.016, 0.034, 0.004), len * 0.4);
  put('metal', STEEL, plate(both([[0, -0.05], [0.012, -0.044], [0.027, 0.03], [0, 0.044]]).filter((p, i) => i !== 7).filter((p, i) => i !== 4), 0.028, 0.005), len - 0.035); // chape
}

// ---------------------------------------------------------------- hats
function buildHat(suit, M, look, top, low) {
  const kind = look.hat;
  if (kind === 'none') return;
  const K = M.skull, c = look.hatColor, T = weights.torso(), H = weights.bone('head');
  const nu = low ? 16 : 24;
  /** A point on the head at angle a and height y, d outside the skull. */
  const head = (a, y, d) => {
    const ry = K.ry + d;
    const k = y >= K.c.y ? Math.sqrt(Math.max(0, 1 - ((y - K.c.y) / ry) ** 2)) : lerp(1, 0.9, Math.min(1, (K.c.y - y) / 0.12));
    return V((K.rx + d) * k * Math.cos(a), Math.min(y, K.c.y + ry), K.c.z + (K.rz + d) * k * Math.sin(a));
  };
  /** 0 at the front, 1 at the back. */
  const behind = (a) => 0.5 - 0.5 * Math.sin(a);
  /** Height along a cap from lo to the top, evenly over the dome. */
  const domeY = (lo, v, d) => {
    const ry = K.ry + d, q = Math.asin(Math.min(1, Math.max(-1, (lo - K.c.y) / ry)));
    return K.c.y + ry * Math.sin(lerp(q, PI / 2, v));
  };
  const dome = (mat, color, lo, d, shape, { shade, col } = {}) => suit.add(mat, sheet(low ? 5 : 8, nu, (v, u) => {
    const a = u * TAU, p = head(a, domeY(lo(a), v, d), d);
    if (shape) shape(p, a, v);
    return p;
  }, H, { closed: true, col }), color, shade);
  /** A band round the head following lo(a). */
  const rim = (mat, color, lo, h, d, { shade, bulge = 0.004, w = H } = {}) => suit.add(mat, sheet(2, nu, (v, u) => {
    const a = u * TAU;
    return head(a, lo(a) + h * v, d + bulge * Math.sin(PI * v) - (v === 0 ? 0.004 : 0));
  }, w, { closed: true }), color, shade);
  /** The same band for a lame: h(a) high, all the way round. */
  const wrap = (lo, h, d) => (v, u, out) => { const a = u * TAU; return head(a, lo(a) + h(a) * v, d + out); };
  /** Cloth over the head with an opening for the face, down to bottom(a). */
  const wimple = (mat, color, bottom, d, face, shape, shade) => {
    const at = (e) => (v, u) => {
      const ya = (a) => lerp(bottom(a), K.c.y + K.ry + d + e, v);
      // the face opening closes above the brow and under the chin
      const open = (y) => face * (1 - smooth(1.69, 1.725, y)) * smooth(1.475, 1.535, y);
      let y = ya(FRONT + u * TAU);
      const a = FRONT + open(y) + u * (TAU - 2 * open(y));
      y = ya(a);
      const p = head(a, y, d + e);
      if (shape) shape(p, a, y);
      return p;
    };
    suit.add(mat, sheet(low ? 8 : 11, nu, at(0), T), color, shade);
    suit.add(mat, sheet(low ? 8 : 11, nu, at(-0.005), T, { inner: true }), color, (shade || 1) * 0.55);
    if (!low) { // turned edge round the face
      const open = (y) => face * (1 - smooth(1.69, 1.725, y)) * smooth(1.475, 1.535, y);
      const pts = [];
      for (let i = 0; i <= 14; i++) { const y = lerp(1.515, 1.722, i / 14), a = FRONT - open(y), p = head(a, y, d); if (shape) shape(p, a, y); pts.push(p); }
      for (let i = 13; i >= 0; i--) { const y = lerp(1.515, 1.722, i / 14), a = FRONT + open(y), p = head(a, y, d); if (shape) shape(p, a, y); pts.push(p); }
      cord(suit, mat, color, pts, 0.006, T, { n: 20, shade: (shade || 1) * 0.8 });
    }
  };

  switch (kind) {
    case 'hood': {
      const d = 0.03;
      wimple('cloth', c, () => 1.482, d, 0.98, (p, a, y) => {
        const b = behind(a) ** 3, peak = Math.exp(-(((y - 1.715) / 0.045) ** 2));
        p.z -= b * peak * 0.085; p.y -= b * peak * 0.02;                  // pointed back
        p.z += Math.max(0, Math.sin(a)) ** 2 * 0.016 * smooth(1.66, 1.72, y) * (1 - smooth(1.74, 1.8, y));
        const flare = smooth(1.54, 1.48, y);
        p.x *= 1 + 0.12 * flare; p.z -= 0.012 * flare;
      });
      cord(suit, 'cloth', c, [V(0, 1.705, -0.178), V(0, 1.63, -0.155), V(0, 1.54, -0.138), V(0, 1.44, -0.16)], 0.016, T, { n: 10 });
      // shoulder mantle with a dagged edge
      const S = top.S, sx = M.joint.armL.x;
      const extra = look.cloak === 'none' ? 0.038 : 0.062;
      const mantle = (e) => (v, u) => {
        const a = u * TAU, dag = 0.018 * Math.abs(Math.sin(a * 9));
        const lo = 1.335 - 0.035 * Math.abs(Math.sin(a)) - dag * (1 - v);
        const y = lerp(lo, 1.508, v);
        const r = S.ring(Math.min(1.49, y));
        const wide = y < 1.44 ? sx + M.arm(1, 0).w + top.pad * 0.8 + extra : lerp(sx + M.arm(1, 0).w + top.pad * 0.8 + extra, 0.088, smooth(1.44, 1.508, y));
        const rr = { ...r, c: V(0, y, r.c.z), w: Math.max(wide, r.w + extra), f: Math.max(r.f + extra, 0.09), b: Math.max(r.b + extra, 0.098), shape: 2.6 };
        return ringPoint(rr, a, e, y);
      };
      slab(suit, 'cloth', c, low ? 3 : 4, low ? 18 : 30, mantle(0), mantle(-0.006), T, { closed: true, shade: 0.9 });
      break;
    }
    case 'coif': {
      const col = mix(c, '#e8e0cc', 0.6);
      wimple('cloth', col, () => 1.512, 0.01, 1.02, (p, a, y) => { if (y < 1.6) { p.x *= 1 - 0.04 * smooth(1.6, 1.52, y); } });
      for (const s of [1, -1]) cord(suit, 'cloth', col, [head(FRONT - s * 1.0, 1.545, 0.012), V(s * 0.025, 1.51, 0.085), V(s * 0.006, 1.503, 0.088), V(s * 0.018, 1.455, 0.105)], 0.0045, T, { n: 8 });
      if (!low) cord(suit, 'cloth', col, [head(0.15, 1.7, 0.012), head(FRONT, 1.77, 0.01), head(PI - 0.15, 1.7, 0.012)].map((p) => p), 0.004, H, { shade: 0.8 });
      break;
    }
    case 'straw': {
      const lo = (a) => lerp(1.702, 1.69, behind(a));
      dome('cloth', c, lo, 0.024, (p, a, v) => { p.y += 0.012 * v * v; }, { col: (v) => (Math.round(v * 12) % 2 ? 0.86 : 1) });
      const brim = (e) => (v, u) => {
        const a = u * TAU, q = 1 - v; // v = 1 is the crown edge
        const p = head(a, lo(a), 0.022);
        p.x += Math.cos(a) * 0.135 * q; p.z += Math.sin(a) * 0.13 * q;
        p.y += -0.035 * q * q + 0.006 * Math.sin(a * 5) * q + e;
        return p;
      };
      slab(suit, 'cloth', c, 3, nu, brim(0.004), brim(-0.004), H, { closed: true, col: (v) => (Math.round(v * 6) % 2 ? 0.84 : 1.04) });
      rim('cloth', look.trimColor, (a) => lo(a) + 0.006, 0.022, 0.027);
      break;
    }
    case 'cap': {
      const lo = (a) => lerp(1.705, 1.665, behind(a));
      dome('cloth', c, lo, 0.022, (p, a, v) => { const s = Math.sin(PI * v); p.x *= 1 + 0.1 * s; p.z = p.z * (1 + 0.12 * s) - 0.014 * v; p.y += 0.022 * v; });
      rim('cloth', c, lo, 0.028, 0.026, { shade: 0.7, bulge: 0.007 });
      stud(suit, 'cloth', c, V(0, K.c.y + K.ry + 0.045, -0.012), 0.012, H, 1, 0.7);
      break;
    }
    case 'feathered': {
      const lo = (a) => lerp(1.708, 1.668, behind(a));
      dome('cloth', c, lo, 0.022, (p, a, v) => { p.y += 0.04 * v * v; p.z -= 0.016 * v; });
      const brim = (e) => (v, u) => { // turned up at the back, a long peak in front
        const a = u * TAU, q = 1 - v, fr = Math.max(0, Math.sin(a)) ** 3;
        const p = head(a, lo(a), 0.022), out = 0.035 + 0.06 * fr;
        p.x += Math.cos(a) * out * q; p.z += Math.sin(a) * out * q;
        p.y += q * (0.055 * behind(a) - 0.012 * fr) + e;
        return p;
      };
      slab(suit, 'cloth', c, 2, nu, brim(0.004), brim(-0.004), H, { closed: true, shade: 0.8 });
      rim('cloth', look.trimColor, (a) => lo(a) + 0.008, 0.016, 0.027);
      const quill = new THREE.CatmullRomCurve3([V(0.096, 1.715, 0.03), V(0.114, 1.79, -0.015), V(0.11, 1.845, -0.09), V(0.09, 1.84, -0.19)]);
      suit.add('cloth', sheet(low ? 8 : 16, 4, (v, u) => {
        const p = quill.getPoint(v), t = quill.getTangent(v), n = V(0, -t.z, t.y).normalize();
        const w = 0.032 * Math.sin(PI * Math.min(0.97, v * 0.9 + 0.08)) * (1 - 0.14 * (Math.round(v * 16) % 2));
        return p.addScaledVector(n, (u - 0.5) * 2 * w);
      }, H), mix(look.trimColor, '#f2ead8', 0.35));
      cord(suit, 'cloth', '#e8e0cc', quill.getPoints(8), 0.0032, H, { n: 12 });
      stud(suit, 'metal', GOLD, V(0.1, 1.72, 0.035), 0.012, H);
      break;
    }
    case 'veil': {
      const col = mix(c, '#efe9da', 0.65);
      wimple('cloth', col, (a) => lerp(1.56, 1.37, behind(a) ** 0.6), 0.02, 1.08, (p, a, y) => {
        const t = smooth(1.66, 1.4, y), b = behind(a);
        p.x *= 1 + 0.65 * t; p.z += t * (Math.sin(a) < 0 ? -0.085 * b : 0.01);
        p.x += 0.008 * Math.sin(a * 13) * t * Math.cos(a); p.z += 0.01 * Math.sin(a * 13) * t * Math.sin(a);
      });
      rim('cloth', look.trimColor, (a) => lerp(1.712, 1.69, behind(a)), 0.02, 0.025, { bulge: 0.003 });
      if (!low) stud(suit, 'metal', GOLD, head(FRONT, 1.722, 0.032), 0.01, H);
      break;
    }
    case 'circlet': {
      const lo = (a) => lerp(1.705, 1.68, behind(a));
      if (!low) {
        lame(suit, 'metal', GOLD, 2, nu, wrap(lo, () => 0.017, 0.024), H, { closed: true, hem: 0.004, brow: 0.004, raise: 0.0015, t: 0.002, bev: 0.0015, gap: 0.003 });
        gem(suit, head(FRONT, lo(FRONT) + 0.0085, 0.025), V(0, 0, 1), H, 0.01, look.trimColor);
        for (const s of [0.3, -0.3, 0.6, -0.6]) { const a = FRONT + s; pin(suit, head(a, lo(a) + 0.0085, 0.026), V(Math.cos(a), 0, Math.sin(a)), H, 0.005, GOLD); }
        break;
      }
      rim('metal', GOLD, lo, 0.013, 0.024, { bulge: 0.006 });
      rim('metal', GOLD, (a) => lo(a) + 0.016, 0.004, 0.022, { bulge: 0.002 });
      stud(suit, 'metal', look.trimColor, head(FRONT, lo(FRONT) + 0.01, 0.033), 0.012, H, 0.7, 1.3);
      for (const s of [1, -1]) stud(suit, 'metal', GOLD, head(FRONT + s * 0.45, lo(FRONT + s * 0.45) + 0.008, 0.03), 0.006, H);
      break;
    }
    case 'crown': {
      const lo = () => 1.712, d = 0.022;
      if (!low) {
        lame(suit, 'metal', GOLD, 2, nu, wrap(lo, () => 0.032, d + 0.002), H, { closed: true, hem: 0.006, brow: 0.005, raise: 0.002 });
        const leaf = [[-0.017, 0], [0.017, 0], [0.012, 0.02], [0.021, 0.031], [0.01, 0.037], [0, 0.062], [-0.01, 0.037], [-0.021, 0.031], [-0.012, 0.02]];
        for (let i = 0; i < 8; i++) {
          const a = FRONT + i * PI / 4, n = V(Math.cos(a), 0, Math.sin(a));
          piece(suit, 'metal', GOLD, plate(leaf, 0.0055, 0.0018), facing(head(a, 1.736, d + 0.002), V(n.x, -0.16, n.z)), H, i % 2 ? 0.92 : 1);
          gem(suit, head(a, 1.728, d + 0.004), n, H, i % 2 ? 0.006 : 0.008, i % 2 ? '#2f5f9a' : '#9a2330');
        }
        break;
      }
      rim('metal', GOLD, lo, 0.028, d, { bulge: 0.002 });
      rim('metal', GOLD, lo, 0.006, d + 0.005, { shade: 0.8 });
      // eight points standing on the band
      const peak = (u) => Math.max(0, 1 - Math.abs(((u * 8) % 1) - 0.5) * 2.6);
      const wall = (e) => (v, u) => {
        const a = FRONT + (u - 1 / 16) * TAU, p = head(a, 1.738, d + e);
        p.y += v * peak(u) * 0.052;
        p.x *= 1 + 0.12 * v * peak(u); p.z *= 1 + 0.12 * v * peak(u);
        return p;
      };
      slab(suit, 'metal', GOLD, 1, 48, wall(0.002), wall(-0.004), H, { closed: true });
      for (let i = 0; i < 8; i++) {
        const u = (i + 0.5) / 8;
        stud(suit, 'metal', GOLD, wall(0)(1.08, u), 0.008, H, 1);
        if (!low) stud(suit, 'metal', i % 2 ? '#2f5f9a' : '#9a2330', head(FRONT + i * PI / 4, 1.727, d + 0.006), 0.008, H, 0.9);
      }
      break;
    }
    case 'helmet': {
      const lo = (a) => lerp(1.7, 1.655, behind(a)), d = 0.022;
      if (!low) { ironHelmet(suit, head, domeY, wrap, lo, d, H); break; }
      dome('metal', IRON, lo, d, (p, a, v) => { p.y += 0.042 * v ** 3; });
      rim('metal', STEEL, lo, 0.026, d + 0.004, { shade: 0.85, bulge: 0.003 });
      // ridge over the top, rivets and the nasal
      cord(suit, 'metal', STEEL, [head(FRONT, 1.72, d), V(0, 1.77, 0.08), V(0, K.c.y + K.ry + d + 0.042, K.c.z), V(0, 1.765, -0.085), head(BACK, 1.675, d)], 0.007, H, { n: 18, shade: 0.9 });
      const nasal = [[1.725, 0.015, 0.123], [1.69, 0.012, 0.12], [1.645, 0.0105, 0.113], [1.605, 0.014, 0.114]];
      suit.add('metal', tube(nasal.map(([y, w, z]) => ({ c: V(0, y, z), x: V(1, 0, 0), z: V(0, 0, 1), w, f: 0.006, b: 0.004 })), { seg: 8, weight: H, capStart: true, capEnd: true }), STEEL);
      if (!low) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + 0.3; stud(suit, 'metal', STEEL, head(a, lo(a) + 0.013, d + 0.008), 0.0055, H, 1, 1.3); }
      break;
    }
  }
}
/** Skull with a comb, riveted brow band, nasal, hinged cheek plates and a neck guard of two lames. */
function ironHelmet(suit, head, domeY, wrap, lo, d, H) {
  const put = (color, nv, nu, fn, o) => lame(suit, 'metal', color, nv, nu, fn, H, o), flat = (a) => V(Math.cos(a), 0, Math.sin(a));
  const skull = (v, a, out) => { const p = head(a, domeY(lo(a), v, d), d + out + 0.004 * Math.max(tent(a, 0, 0.8), tent(a, PI, 0.8)) * Math.sin(PI * v)); p.y += 0.042 * v ** 3 + out * v; return p; };
  put(IRON, 6, 20, (v, u, out) => skull(v * 0.99, lerp(-PI / 2, 1.5 * PI, u), out), { closed: true, bottom: false, top: false, cu: [0.25, 0.75] });
  // comb: a wedge from the brow over the top to the neck
  put(STEEL, 12, 2, (v, u, out) => { const f = v < 0.5, k = f ? v * 2 : 2 - v * 2, p = skull(lerp(0.12, 1, k), f ? FRONT : BACK, 0), w = lerp(0.008, 0.013, k), h = out + (0.006 + 0.012 * k) * (1 - Math.abs(u - 0.5) * 2) - 0.002, n = V(0, k * k, (f ? 1 : -1) * Math.sqrt(1 - k ** 4)); return p.addScaledVector(n, h).setX((0.5 - u) * 2 * w); }, { cu: [0.5], gap: 0.003 });
  put(STEEL, 1, 20, wrap(lo, (a) => 0.028 + 0.012 * tent(a, FRONT, 0.35), d + 0.003), { closed: true, raise: 0.002, shade: 0.9 });
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; pin(suit, head(a, lo(a) + 0.014, d + 0.006), flat(a), H, 0.005); }
  // nasal: widens at the brow and again at the tip
  put(STEEL, 5, 2, (v, u, out) => { const y = lerp(1.6, 1.728, v), w = 0.0095 + 0.007 * (1 - v) ** 3 + 0.012 * smooth(0.6, 1, v), x = (0.5 - u) * 2; return V(x * w, y - 0.006 * Math.abs(x) * (v - 0.5), lerp(0.118, 0.13, v) + out + 0.006 * (1 - Math.abs(x))); }, { cu: [0.5] });
  for (const s of [1, -1]) { // cheek plates
    put(STEEL, 4, 5, (v, u, out) => {
      const k = s > 0 ? u : 1 - u, y = lerp(1.552 + 0.028 * Math.abs(k - 0.55) * 2, lo(0) + 0.004, v), a = lerp(-0.3, 0.86 - 0.2 * Math.sin(PI * v) * k, k);
      return head(s > 0 ? a : PI - a, y, d - 0.001 + out);
    }, { hem: 0.005, raise: 0.0018, top: false });
    const a = s > 0 ? 0.25 : PI - 0.25;
    pin(suit, head(a, 1.655, d + 0.002), flat(a), H, 0.007);
  }
  for (const [y0, y1, e0, e1] of [[1.608, 1.665, 0.012, 0], [1.562, 1.62, 0.026, 0.009]]) put(STEEL, 1, 10, (v, u, out) => { const a = lerp(PI + 0.3, TAU - 0.3, u); return head(a, lerp(y0, y1, v), d + out + lerp(e0, e1, v) - 0.002); }, { top: false, hem: y0 < 1.6 ? 0.006 : 0, shade: y0 < 1.6 ? 1 : 0.88 });
}
