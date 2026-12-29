// Movement. Legs are solved from foot targets, so planted feet stay on the floor and do not slide.
import * as THREE from '/vendor/three/three.module.js';
import { lerp, smooth } from './rig.js';

/** The ropes of a swing hang this far left and right of its middle, in metres. */
export const ROPE_X = 0.27;
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const approach = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));
// heel and toe of the sole, from the ankle: [z, y]
const HEEL_Z = -0.05, HEEL_Y = -0.085, TOE_Z = 0.17, TOE_Y = -0.085;

/** Ankle height that puts the lowest end of a foot pitched by `p` (toes down is positive) on the floor. */
const standing = (p) => Math.max(-(HEEL_Y * Math.cos(p) - HEEL_Z * Math.sin(p)), -(TOE_Y * Math.cos(p) - TOE_Z * Math.sin(p)));
/** How far the ankle moves while the foot rolls about the end that is touching. */
const roll = (p) => (p > 0 ? TOE_Z - (TOE_Y * Math.sin(p) + TOE_Z * Math.cos(p)) : HEEL_Z - (HEEL_Y * Math.sin(p) + HEEL_Z * Math.cos(p)));

export function createAnimator(bones, M, state) {
  state = state || { phase: 0, speed: 0, time: 0, air: 0, wave: 0, lantern: 0, turn: 0, swim: 0, stroke: 0, sit: 0 };
  const J = M.joint;
  const hipsX = J.hips.x, hipsY = J.hips.y, hipsZ = J.hips.z;
  const hipDrop = J.hips.y - J.legL.y;
  const L1 = Math.hypot(J.shinL.y - J.legL.y, J.shinL.z - J.legL.z), L2 = Math.hypot(J.footL.y - J.shinL.y, J.footL.z - J.shinL.z);
  const bend1 = Math.atan2(J.shinL.z - J.legL.z, J.legL.y - J.shinL.y), bend2 = Math.atan2(J.footL.z - J.shinL.z, J.shinL.y - J.footL.y);
  const reach = L1 + L2 - 0.001, restZ = J.footL.z;
  const skirts = M.look.legs === 'skirt' || ['dress', 'gown', 'robe'].includes(M.look.top);
  // how far the hanging arms stand off the body (the bind pose is 20 degrees)
  const out = (M.female ? 11 : 8) * DEG + M.build * 4 * DEG + (skirts ? 4 * DEG : 0);
  const SURFACE = 1.3 / M.look.height; // height of the water above the feet while swimming (FLOAT in world/collide.js)
  const feet = [{ z: 0, y: 0, pitch: 0 }, { z: 0, y: 0, pitch: 0 }];

  /** Where one ankle is at point p (0..1) of its stride. */
  function step(f, p, stride, duty, run) {
    const travel = stride * duty, z0 = travel / 2 - 0.045 * run + restZ;
    const strike = lerp(-0.3, -0.1, run), push = lerp(0.6, 0.95, run);
    if (p < duty) { // planted: moves back exactly as fast as the body goes forward
      const u = p / duty;
      f.pitch = strike * (1 - smooth(0, 0.2, u)) + push * smooth(0.55, 1, u);
      f.z = z0 - travel * u + roll(f.pitch);
      f.y = standing(f.pitch);
    } else {
      const u = (p - duty) / (1 - duty), u2 = u * u, u3 = u2 * u;
      const a = z0 - travel + roll(push), b = z0 + roll(strike), m = -Math.min(0.5, stride * (1 - duty) * 0.5);
      f.z = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * b + (u3 - u2) * m;
      f.pitch = lerp(push, strike, smooth(0, 0.8, u));
      f.y = standing(f.pitch) + lerp(0.085, 0.2, run) * Math.sin(Math.PI * u) ** 3;
    }
  }

  function solveLeg(n, f, hipY, sway, air, airThigh, airKnee, hipZ = 0) {
    const dz = f.z - hipZ - J.legL.z, dy = f.y - hipY;
    const d = Math.max(0.2, Math.min(reach, Math.hypot(dz, dy)));
    const beta = Math.atan2(dz, -dy);
    const alpha = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
    const t1 = beta + alpha;
    const kz = Math.sin(t1) * L1, ky = -Math.cos(t1) * L1;
    const t2 = Math.atan2(Math.sin(beta) * d - kz, -(-Math.cos(beta) * d - ky));
    let thigh = -(t1 - bend1), shin = -(t2 - bend2) - thigh, foot = f.pitch - thigh - shin;
    thigh = lerp(thigh, airThigh, air); shin = lerp(shin, airKnee, air); foot = lerp(foot, 0.35, air);
    const leg = bones[`leg${n}`];
    leg.rotation.set(thigh, 0, -sway / 0.86);
    bones[`shin${n}`].rotation.set(shin, 0, 0);
    bones[`foot${n}`].rotation.set(foot, 0, sway / 0.86);
  }

  /** Blends breaststroke (moving) or treading water (still) over the pose, by s.swim. */
  function swimPose(s, dt) {
    const k = s.swim, go = smooth(0.25, 1.3, s.speed), t = s.time;
    s.stroke = (s.stroke + dt * (0.45 + s.speed * 0.13)) % 1;
    const u = s.stroke, up = (a, b) => smooth(a, b, u);
    const sweep = up(0.02, 0.32) * (1 - up(0.4, 0.6)), tuck = up(0.32, 0.52) * (1 - up(0.6, 0.85)), kick = up(0.3, 0.55) * (1 - up(0.6, 0.76)) * (skirts ? 0.4 : 1); // long skirts kick small
    const pitch = lerp(0.14, 1.28 - tuck * 0.16, go);
    const mix = (b, x, y, z) => b.rotation.set(lerp(b.rotation.x, x, k), lerp(b.rotation.y, y, k), lerp(b.rotation.z, z, k));
    const hips = bones.hips.position;
    hips.set(lerp(hips.x, hipsX, k), lerp(hips.y, lerp(hipsY - 0.05, SURFACE - 0.27 + tuck * 0.05, go), k), lerp(hips.z, hipsZ - 0.35 * go, k));
    mix(bones.hips, pitch, 0, 0);
    mix(bones.spine, -0.1 * go, 0, 0);
    mix(bones.chest, -0.14 * go - tuck * 0.12, 0, 0);
    mix(bones.neck, -0.42 * go - 0.05, 0, 0);
    mix(bones.head, -0.42 * go - 0.05, 0, 0);
    for (let i = 0; i < 2; i++) {
      const sign = i ? -1 : 1, n = i ? 'R' : 'L', tread = Math.sin(t * 3.4 + i * Math.PI), scull = Math.sin(t * 2.6 + i);
      mix(bones[`arm${n}`], lerp(-0.75 + scull * 0.1, -2.85 + sweep * 0.75 + tuck * 1.5, go), 0, sign * lerp(0.5 + scull * 0.22, -0.12 + sweep * 1.15 + tuck * 0.1, go));
      mix(bones[`fore${n}`], lerp(-0.7, -0.1 - sweep * 0.35 - tuck * 1.7, go), 0, 0);
      mix(bones[`hand${n}`], 0, 0, 0);
      mix(bones[`leg${n}`], lerp(-0.4 + tread * 0.3, 0.08 - kick * 0.75, go), 0, sign * lerp(0.08, 0.06 + kick * 0.25, go));
      mix(bones[`shin${n}`], lerp(0.65 - tread * 0.3, 0.08 + kick * 1.35, go), 0, 0);
      mix(bones[`foot${n}`], lerp(0.5, 0.95 - kick * 0.8, go), 0, 0);
    }
    const drift = Math.sin(t * 1.5) * 0.04;
    mix(bones.cloak1, 0.06 + drift, 0, 0); mix(bones.cloak2, 0.05 + drift, 0, 0); mix(bones.cloak3, 0.05 + drift, 0, 0);
  }

  // ---- sitting
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  const to = new THREE.Vector3(), pole = new THREE.Vector3(), upper = new THREE.Vector3(), lower = new THREE.Vector3(), rest = new THREE.Vector3();
  const A1 = J.armL.distanceTo(J.foreL), A2 = J.foreL.distanceTo(J.handL) + 0.07; // up to the middle of the palm
  /** Puts a palm at (x, y, z), with the elbow towards (px, py, pz). `bent` is how far the chest leans forward. */
  function reachArm(i, x, y, z, px, py, pz, bent, shoulder, k) {
    const n = i ? 'R' : 'L', sign = i ? -1 : 1;
    to.set(x - J[`arm${n}`].x, y - shoulder.y, z - shoulder.z).applyAxisAngle(X, -bent);
    pole.set(px, py, pz).applyAxisAngle(X, -bent);
    const d = Math.min(A1 + A2 - 0.004, Math.max(0.12, to.length()));
    to.normalize();
    pole.addScaledVector(to, -pole.dot(to)).normalize();
    const c = Math.max(-1, Math.min(1, (A1 * A1 + d * d - A2 * A2) / (2 * A1 * d)));
    upper.copy(to).multiplyScalar(c * A1).addScaledVector(pole, Math.sqrt(1 - c * c) * A1);
    lower.copy(to).multiplyScalar(d).sub(upper).normalize();
    upper.normalize();
    rest.set(sign * Math.sin(20 * DEG), -Math.cos(20 * DEG), 0);
    q1.setFromUnitVectors(rest, upper);
    q2.setFromUnitVectors(rest, lower);
    bones[`arm${n}`].quaternion.slerp(q1, k);
    bones[`fore${n}`].quaternion.slerp(q0.copy(q1).invert().multiply(q2), k);
  }
  const shoulder = { y: 0, z: 0 };
  /** Blends sitting on a chair or a swing over the pose, by s.sit. motion.sit is the height of the seat in metres. */
  function sitPose(s, motion) {
    const k = s.sit, sw = s.swing, H = M.look.height, t = s.time, v = s.lean;
    if (motion.sit) s.seat = motion.sit;
    const mix = (b, x, y, z) => b.rotation.set(lerp(b.rotation.x, x, k), lerp(b.rotation.y, y, k), lerp(b.rotation.z, z, k));
    const legY = s.seat / H + 0.09 + M.build * 0.012, hipY = legY + hipDrop, hips = bones.hips.position, z0 = hipsZ - 0.04;
    hips.set(lerp(hips.x, hipsX, k), lerp(hips.y, hipY, k), lerp(hips.z, z0, k));
    const breath = Math.sin(t * 1.7), b1 = lerp(0.05, -0.02 - v * 0.14, sw), b2 = lerp(0.05, -v * 0.1, sw) + breath * 0.012, bent = b1 + b2;
    mix(bones.hips, 0, 0, 0);
    mix(bones.spine, b1, 0, 0);
    mix(bones.chest, b2, 0, 0);
    mix(bones.neck, -bent * 0.45, 0, 0);
    mix(bones.head, -bent * 0.4 + Math.sin(t * 0.83) * 0.025, Math.sin(t * 0.31) * 0.12 * (1 - sw), 0);
    // legs: feet on the floor, or stretched and tucked with the swing
    for (let i = 0; i < 2; i++) {
      const n = i ? 'R' : 'L', sign = i ? -1 : 1, parts = [bones[`leg${n}`], bones[`shin${n}`], bones[`foot${n}`]];
      const was = parts.map((b) => b.rotation.x), wz = parts.map((b) => b.rotation.z), f = feet[i];
      f.z = (skirts ? 0.34 : 0.4) + z0 + i * 0.03; f.y = J.footL.y; f.pitch = 0;
      solveLeg(n, f, legY, 0, 0, 0, 0, z0);
      const air = [-1.5 - v * 0.08, lerp(1.35, 1.2, i) - v * (skirts ? 0.5 : 0.75), 0.3 + v * 0.15];
      parts.forEach((b, j) => b.rotation.set(lerp(was[j], lerp(b.rotation.x, air[j], sw), k), 0, lerp(wz[j], j ? 0 : sign * 0.07, k)));
    }
    // arms: hands on the thighs, or around the ropes
    const c1 = Math.cos(b1), s1 = Math.sin(b1), cy = J.chest.y - J.spine.y, cz = J.chest.z - J.spine.z, ay = J.armL.y - J.chest.y, az = J.armL.z - J.chest.z;
    shoulder.y = hipY + J.spine.y - J.hips.y + cy * c1 - cz * s1 + ay * Math.cos(bent) - az * Math.sin(bent);
    shoulder.z = z0 + J.spine.z - J.hips.z + cy * s1 + cz * c1 + ay * Math.sin(bent) + az * Math.cos(bent);
    const grip = hipY + 0.42;
    for (let i = 0; i < 2; i++) {
      const sign = i ? -1 : 1, free = i ? k * (1 - s.wave) : k, m = (a, b) => lerp(a, b, sw);
      reachArm(i, sign * m(0.125, ROPE_X / H), m(legY + 0.115, grip), z0 + m(0.27, 0.05), sign * m(0.6, 0.75), m(-0.2, -0.8), m(-0.8, -0.3), bent, shoulder, free);
      const hand = bones[i ? 'handR' : 'handL'];
      hand.rotation.set(lerp(hand.rotation.x, m(-0.45, 0), free), 0, lerp(hand.rotation.z, 0, free));
    }
    // the cloak falls behind the seat, or bunches up against the back of a chair
    const short = motion.back ? 0.35 : 0.72;
    mix(bones.cloak1, 0.05, 0, 0);
    mix(bones.cloak2, motion.back ? -0.05 : 0.42 + Math.max(-0.36, Math.min(0.2, (motion.tilt || 0) * 0.8)), 0, 0);
    mix(bones.cloak3, motion.back ? 0.1 : -0.4 + 0.12 * sw * (1 + v), 0, 0);
    bones.cloak2.scale.y = lerp(1, short, k);
  }

  function update(dt, motion = {}) {
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const s = state;
    s.time += dt;
    s.speed = approach(s.speed, Math.max(0, motion.speed || 0), 9, dt);
    s.air = approach(s.air, motion.air ? 1 : 0, 11, dt);
    s.wave = approach(s.wave, motion.wave ? 1 : 0, 8, dt);
    s.lantern = approach(s.lantern, motion.lantern ? 1 : 0, 8, dt);
    s.swim = approach(s.swim || 0, motion.swim ? 1 : 0, 6, dt);
    s.sit = approach(s.sit || 0, motion.sit ? 1 : 0, 8, dt);
    if (motion.sit) s.swing = s.sit < 0.05 ? +!!motion.swing : approach(s.swing || 0, motion.swing ? 1 : 0, 8, dt);
    s.lean = approach(s.lean || 0, motion.lean || 0, 9, dt);
    s.turn = approach(s.turn, Math.max(-4, Math.min(4, motion.turn || 0)), 6, dt);
    const speed = s.speed, t = s.time, air = s.air;
    const move = smooth(0.05, 0.7, speed), run = smooth(2.9, 4.8, speed);
    const stride = Math.max(0.55, lerp(0.55 + speed * 0.34, 2.1, run));
    const duty = lerp(0.56, 0.41, run);
    if (speed > 0.02) s.phase = (s.phase + speed * dt / stride) % 1;
    const p = s.phase, w = p * TAU;

    // feet
    let hipY = hipsY - hipDrop - 0.006 - move * lerp(0.022 + 0.014 * Math.cos(2 * w), 0.055 - 0.022 * Math.cos(2 * (w - duty * Math.PI)), run);
    for (let i = 0; i < 2; i++) {
      const f = feet[i];
      step(f, (p + i * 0.5) % 1, stride, duty, run);
      f.z = lerp(restZ, f.z, move);
      f.y = lerp(J.footL.y, f.y, move);
      f.pitch *= move;
      // never ask a leg to be longer than it is
      const dz = f.z - J.legL.z;
      hipY = Math.min(hipY, f.y + Math.sqrt(Math.max(0.09, reach * reach - dz * dz)));
    }

    const idle = 1 - move;
    const sway = Math.sin(t * 0.55) * 0.014 * idle * (1 - air);
    const breath = Math.sin(t * 1.7);
    bones.hips.position.set(hipsX + sway, lerp(hipY + hipDrop, hipsY, air), hipsZ);
    const twist = Math.cos(w) * move * lerp(0.07, 0.11, run);
    bones.hips.rotation.set(0, -twist * 0.6, -s.turn * 0.012 * move);
    solveLeg('L', feet[0], hipY, sway, air, -0.85, 1.25);
    solveLeg('R', feet[1], hipY, sway, air, -0.15, 0.75);

    // trunk and head
    const lean = move * lerp(0.045, 0.2, run) + air * 0.06;
    bones.spine.rotation.set(lean * 0.6 + breath * 0.006, twist * 0.7, -sway * 0.8);
    bones.chest.rotation.set(lean * 0.4 + breath * 0.016, twist * 0.9, -s.turn * 0.018 * move);
    bones.neck.rotation.set(-lean * 0.45 - breath * 0.01, -twist * 0.4 + s.turn * 0.04, 0);
    bones.head.rotation.set(-lean * 0.35 + Math.sin(t * 0.83) * 0.025 * idle, -twist * 0.6 + s.turn * 0.06 + (Math.sin(t * 0.31) * 0.11 + Math.sin(t * 0.77) * 0.04) * idle, Math.sin(t * 0.47) * 0.018 * idle + sway * 0.6);

    // head bowed, eyes on the ground
    s.bow = approach(s.bow || 0, motion.bow ? 1 : 0, 2.5, dt);
    if (s.bow > 0.001) { bones.chest.rotation.x += s.bow * 0.1; bones.neck.rotation.x += s.bow * 0.3; bones.head.rotation.x += s.bow * 0.42; }

    // arms: rest close to the body, swing against the legs
    const swing = move * lerp(0.2 + Math.min(speed, 2.4) * 0.13, 0.9, run);
    const spread = out + run * move * 0.07 + breath * 0.008 * idle;
    for (let i = 0; i < 2; i++) {
      const sign = i ? -1 : 1; // left, right
      const c = Math.cos(w) * sign; // left arm goes back when the left foot is forward
      let ax = c * swing - run * move * 0.1 + Math.sin(t * 0.9 + i * 2) * 0.02 * idle;
      let az = -sign * (20 * DEG - spread);
      let fx = -(0.14 + move * lerp(0.22 - c * 0.2, 1.25 - c * 0.25, run));
      let fz = 0, hx = -0.06 * idle, hz = 0;
      ax = lerp(ax, -0.35, air); az = lerp(az, sign * 0.55, air); fx = lerp(fx, -0.65, air);
      if (i && s.lantern > 0.001) {
        const k = s.lantern;
        ax = lerp(ax, -0.7 + c * swing * 0.08, k); az = lerp(az, 12 * DEG, k); fx = lerp(fx, -0.9, k); hx = lerp(hx, 0, k);
      }
      if (i && s.wave > 0.001) {
        const k = s.wave, q = Math.sin(t * 8.5);
        ax = lerp(ax, -0.25, k); az = lerp(az, -1.55, k); fx = lerp(fx, -0.15, k); fz = lerp(fz, -1.15 + q * 0.38, k); hz = q * 0.2 * k;
      }
      bones[i ? 'armR' : 'armL'].rotation.set(ax, 0, az);
      bones[i ? 'foreR' : 'foreL'].rotation.set(fx, 0, fz);
      bones[i ? 'handR' : 'handL'].rotation.set(hx, 0, hz);
    }

    // cloak: hangs, trails with speed, never swings forward into the legs
    const trail = Math.min(speed, 6) / 6, flap = Math.sin(w * 2 - 0.6) * move;
    const idleSway = (Math.sin(t * 1.3) + 1) * 0.5;
    bones.cloak1.rotation.set(0.004 + trail * 0.34 + air * 0.15 + flap * 0.035 * trail + idleSway * 0.008, -twist * 0.5, Math.sin(t * 0.9) * 0.008 + s.turn * 0.03);
    bones.cloak2.rotation.set(trail * 0.3 + air * 0.16 + (flap + 1) * 0.05 * trail + idleSway * 0.012, 0, s.turn * 0.035);
    bones.cloak3.rotation.set(trail * 0.24 + air * 0.18 + (Math.sin(w * 2 - 1.8) * move + 1) * 0.08 * trail + idleSway * 0.014, 0, s.turn * 0.04);
    if (s.swim > 0.001) swimPose(s, dt);
    if (s.sit > 0.001) sitPose(s, motion); else bones.cloak2.scale.y = 1;
  }

  return { state, update };
}
