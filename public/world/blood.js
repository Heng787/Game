// Cartoon blood for the death scenes: drops that fly, splats that stay, loose parts that bounce, and spatter on the glass.
// Everything comes from fixed pools, so a massacre costs the same few draw calls as a nosebleed.
import * as THREE from '/vendor/three/three.module.js';

const TAU = Math.PI * 2, rnd = (a = 1) => (Math.random() * 2 - 1) * a, any = (a, b) => a + Math.random() * (b - a);
const RED = 0xb3000f, FLOOR = 0.03;
const SUB = { head: ['head'], armL: ['armL', 'foreL', 'handL'], armR: ['armR', 'foreR', 'handR'], legL: ['legL', 'shinL', 'footL'], legR: ['legR', 'shinR', 'footR'] };
/** Which way each part leaves the body, in its own bone's directions, and how thick the cut is. */
const OUTWARD = { head: [0, 1, 0, 0.05], armL: [0.34, -0.94, 0, 0.052], armR: [-0.34, -0.94, 0, 0.052], legL: [0, -1, 0, 0.082], legR: [0, -1, 0, 0.082] };

/** A splat seen from above, about one metre across: a wobbly pool, fingers and a few loose drops. */
function splatGeometry() {
  const round = (x, y, r, n, wobble) => {
    const s = new THREE.Shape(), k = Array.from({ length: n }, (_, i) => r * (1 + (i % 2 ? wobble : -wobble) * any(0.3, 1)));
    s.setFromPoints(new THREE.CatmullRomCurve3(k.map((d, i) => new THREE.Vector3(x + Math.cos(i / n * TAU) * d, y + Math.sin(i / n * TAU) * d, 0)), true).getPoints(n * 4).map((p) => new THREE.Vector2(p.x, p.y)));
    return s;
  };
  const all = [round(0, 0, 0.36, 22, 0.17)];
  for (let i = 0; i < 13; i++) { const a = any(0, TAU), d = any(0.47, 0.68); all.push(round(Math.cos(a) * d, Math.sin(a) * d, any(0.015, 0.05), 6, 0.1)); }
  return new THREE.ShapeGeometry(all, 1).rotateX(-Math.PI / 2);
}

export function createBlood({ scene, camera, low, play, calm }) {
  const much = low ? 0.45 : 1, MAX = low ? 170 : 460, POOLS = low ? 40 : 90;
  const wet = (o) => new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0, ...o });
  const paint = { red: wet({ color: RED, emissive: 0x2c0003 }), white: wet({ color: 0xf3ead8, roughness: 0.45, emissive: 0x1c1a16 }), iris: wet({ color: 0x3f7fc0 }), dark: wet({ color: 0x080506 }), meat: wet({ color: 0xd4606a, emissive: 0x2a0a0c }) };
  const v = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();

  // ---- drops
  const drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), wet({ emissive: 0x240002 }), MAX);
  const pos = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3), size = new Float32Array(MAX), hue = new Uint32Array(MAX);
  drops.frustumCulled = false; drops.visible = false; drops.renderOrder = 1;
  for (let i = 0; i < MAX; i++) drops.setColorAt(i, tint.setHex(RED));
  scene.add(drops);
  let next = 0, flying = false;
  function drop(x, y, z, vx, vy, vz, r = 0.03, color = RED) {
    const i = next, j = i * 3; next = (next + 1) % MAX;
    pos[j] = x; pos[j + 1] = y; pos[j + 2] = z; vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
    size[i] = r; hue[i] = color;
    drops.setColorAt(i, tint.setHex(color)); drops.instanceColor.needsUpdate = true;
    flying = true;
  }
  const count = (n) => { n *= much; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); };
  /** Everywhere at once. */
  function burst(at, n, speed = 3, color) {
    for (let i = count(n); i > 0; i--) drop(at.x + rnd(0.08), at.y + rnd(0.08), at.z + rnd(0.08), rnd(speed), any(0.1, 1) * speed, rnd(speed), any(0.014, 0.05), color);
  }
  /** A steady squirt; call every frame. dir need not be of length 1: it is the speed. */
  function jet(at, dir, dt, rate = 90, spread = 0.25, color) {
    for (let i = count(rate * dt); i > 0; i--) { const k = any(0.8, 1.1); drop(at.x, at.y, at.z, dir.x * k + rnd(spread), dir.y * k + rnd(spread), dir.z * k + rnd(spread), any(0.016, 0.042), color); }
  }

  // ---- splats on the ground
  const shapes = [0, 1, 2].map(() => { const m = new THREE.InstancedMesh(splatGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.22, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), Math.ceil(POOLS / 3)); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; scene.add(m); return m; });
  const pools = []; let turn = 0;
  function splat(x, z, wide, { grow = 0.12, y = 0, life = 75, color = RED } = {}) {
    const i = turn; turn = (turn + 1) % (shapes[0].instanceMatrix.count * 3);
    pools[i] = { x, z, y: y + FLOOR + i * 0.00012, wide, grow, life, age: 0, a: any(0, TAU), long: any(0.8, 1.25), rest: false };
    const m = shapes[i % 3], k = Math.floor(i / 3);
    m.setColorAt(k, tint.setHex(color).multiplyScalar(0.42)); m.instanceColor.needsUpdate = true;
    m.count = Math.max(m.count, k + 1);
  }

  // ---- loose parts
  const ball = new THREE.SphereGeometry(1, 14, 10), stick = new THREE.CylinderGeometry(1, 1, 1, 8);
  const piece = (g, mat, p, s, r) => { const m = new THREE.Mesh(g, mat); m.position.set(...p); m.scale.set(...s); if (r) m.rotation.set(...r); m.castShadow = true; return m; };
  const group = (...m) => { const g = new THREE.Group(); g.add(...m); return g; };
  const MAKE = {
    eye: () => group(piece(ball, paint.white, [0, 0, 0], [0.045, 0.045, 0.045]), piece(ball, paint.iris, [0, 0, 0.029], [0.022, 0.022, 0.018]), piece(ball, paint.dark, [0, 0, 0.041], [0.011, 0.011, 0.008]), piece(stick, paint.red, [0, 0, -0.07], [0.009, 0.07, 0.009], [Math.PI / 2, 0, 0])),
    bone: () => group(piece(stick, paint.white, [0, 0, 0], [0.022, 0.3, 0.022]), ...[-1, 1].flatMap((y) => [-1, 1].map((x) => piece(ball, paint.white, [x * 0.024, y * 0.155, 0], [0.034, 0.034, 0.03])))),
    skull: () => group(piece(ball, paint.white, [0, 0.03, 0], [0.095, 0.1, 0.11]), piece(ball, paint.white, [0, -0.055, 0.045], [0.058, 0.05, 0.055]), piece(ball, paint.dark, [-0.036, 0.015, 0.086], [0.026, 0.03, 0.022]), piece(ball, paint.dark, [0.036, 0.015, 0.086], [0.026, 0.03, 0.022]), piece(ball, paint.dark, [0, -0.028, 0.1], [0.011, 0.016, 0.012])),
    heart: () => group(piece(ball, paint.red, [-0.035, 0.025, 0], [0.056, 0.06, 0.05]), piece(ball, paint.red, [0.035, 0.025, 0], [0.056, 0.06, 0.05]), piece(ball, paint.red, [0, -0.03, 0], [0.052, 0.075, 0.046]), piece(stick, paint.meat, [0.02, 0.1, 0], [0.015, 0.06, 0.015], [0, 0, -0.3]), piece(stick, paint.meat, [-0.025, 0.095, 0], [0.012, 0.05, 0.012], [0, 0, 0.4])),
    guts: () => group(...[0, 1, 2, 3].map((i) => piece(ball, paint.meat, [(i - 1.5) * 0.115, Math.sin(i * 2) * 0.03, 0], [0.065, 0.036, 0.036], [0, 0, i % 2 ? 0.35 : -0.35]))),
    tooth: () => group(piece(ball, paint.white, [0, 0.008, 0], [0.018, 0.018, 0.015]), piece(ball, paint.white, [-0.008, -0.012, 0], [0.008, 0.018, 0.008]), piece(ball, paint.white, [0.008, -0.012, 0], [0.008, 0.018, 0.008])),
  };
  const RADIUS = { eye: 0.045, bone: 0.035, skull: 0.09, heart: 0.07, guts: 0.045, tooth: 0.015, head: 0.12, armL: 0.06, armR: 0.06, legL: 0.09, legR: 0.09 };
  const NOISE = { eye: 'boing', bone: 'clack', skull: 'clack', tooth: 'tick', head: 'bonk', heart: 'squelch' };
  const loose = [];
  /** Throw something. `what` is a name from MAKE, or a part from sever(). */
  function gib(what, at, vx, vy, vz, { life = 9, hop = 0, spin = 9 } = {}) {
    const kind = what.kind || what, o = what.kind ? what.group : MAKE[what]();
    if (!what.kind) { o.position.copy(at); o.rotation.set(rnd(3), rnd(3), rnd(3)); }
    scene.add(o);
    const g = { o, kind, own: !!what.kind, r: RADIUS[kind], v: new THREE.Vector3(vx, vy, vz), axis: new THREE.Vector3(rnd(), rnd(), rnd()).normalize(), spin: any(0.6, 1) * spin, life, hop, still: false, bled: 0, size: o.scale.x };
    loose.push(g);
    if (loose.length > (low ? 14 : 34)) discard(0);
    return g;
  }
  function discard(i) { const g = loose[i]; loose.splice(i, 1); g.o.removeFromParent(); if (g.own) g.o.traverse((m) => { if (m.userData.cut) m.geometry.dispose(); }); }

  /** Where a part was cut: red flesh with a stub of bone, pointing `way` (1 on the body, -1 on the part). */
  function stump(name, way) {
    const [x, y, z, r] = OUTWARD[name], g = group(piece(ball, paint.red, [0, 0, 0], [r * 1.12, r * 0.8, r * 1.12]), piece(stick, paint.white, [x * way * r * 0.9, y * way * r * 0.9, z], [r * 0.3, r * 1.3, r * 0.3], [0, 0, Math.atan2(-x, y)]));
    return g;
  }
  /** Copies one limb or the head out of a person's skin and clothes, ready to fly. Costs a few milliseconds: do it before the scene. */
  function sever(avatar, name) {
    const bones = avatar.bones, bone = bones[name], g = new THREE.Group(), middle = new THREE.Vector3(), box = new THREE.Box3();
    for (const m of bones.hips.parent.children) {
      if (!m.isSkinnedMesh || !m.visible) continue;
      const src = m.geometry, ids = new Set(SUB[name].map((n) => m.skeleton.bones.indexOf(bones[n]))), si = src.attributes.skinIndex, sw = src.attributes.skinWeight, n = si.count;
      const mine = new Uint8Array(n);
      for (let i = 0; i < n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (ids.has(si.getComponent(i, k))) w += sw.getComponent(i, k); mine[i] = w > 0.45 ? 1 : 0; }
      const idx = src.index, total = idx ? idx.count : n, map = new Map(), order = [], tri = [];
      for (let i = 0; i < total; i += 3) {
        const t = [0, 1, 2].map((k) => (idx ? idx.getX(i + k) : i + k));
        if (!t.every((x) => mine[x])) continue;
        for (const x of t) { if (!map.has(x)) { map.set(x, order.length); order.push(x); } tri.push(map.get(x)); }
      }
      if (!tri.length) continue;
      const geo = new THREE.BufferGeometry();
      for (const [key, a] of Object.entries(src.attributes)) {
        if (key === 'skinIndex' || key === 'skinWeight') continue;
        const out = new THREE.BufferAttribute(new a.array.constructor(order.length * a.itemSize), a.itemSize, a.normalized);
        order.forEach((x, i) => { for (let k = 0; k < a.itemSize; k++) out.array[i * a.itemSize + k] = a.array[x * a.itemSize + k]; });
        geo.setAttribute(key, out);
      }
      geo.setIndex(tri);
      geo.applyMatrix4(m.skeleton.boneInverses[m.skeleton.bones.indexOf(bone)]);
      geo.computeBoundingBox(); box.union(geo.boundingBox);
      const part = new THREE.Mesh(geo, m.material); part.castShadow = true; part.userData.cut = true;
      g.add(part);
    }
    if (!g.children.length) return null;
    box.getCenter(middle);
    g.children.forEach((c) => c.position.sub(middle));
    const s = stump(name, -1); s.position.sub(middle); g.add(s);
    return { kind: name, group: g, middle, free() { g.children.forEach((c) => c.userData.cut && c.geometry.dispose()); } };
  }

  // ---- spatter on the glass in front of the viewer
  const glass = document.createElement('div');
  glass.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:1';
  document.body.append(glass);
  function lens(n) {
    if (calm.matches) return;
    for (let i = Math.min(n, 9 - glass.childElementCount); i > 0; i--) {
      const e = document.createElement('div'), wide = any(5, 17), path = [];
      for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, r = k % 2 ? any(30, 48) : any(17, 25); path.push(`${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`); }
      const mid = (a, b) => { const [x, y] = a.split(','), [z, w] = b.split(','); return `${((+x + +z) / 2).toFixed(1)},${((+y + +w) / 2).toFixed(1)}`; };
      const curve = `M${mid(path[13], path[0])}${path.map((p, k) => `Q${p} ${mid(p, path[(k + 1) % 14])}`).join('')}Z`, run = any(47, 54).toFixed(1);
      e.style.cssText = `position:absolute;left:${any(2, 88)}%;top:${any(0, 60)}%;width:${wide}vmax;height:${wide}vmax;`;
      e.innerHTML = `<svg viewBox="0 0 100 160" width="100%" style="overflow:visible;filter:drop-shadow(0 2px 3px #0008)"><g fill="#a3000d"><path d="${curve}"/><path d="M${run} 55v${any(30, 75).toFixed(0)}" stroke="#a3000d" stroke-width="5" stroke-linecap="round"/></g><ellipse cx="42" cy="41" rx="7" ry="4" fill="#ff9a9a" opacity=".5"/></svg>`;
      glass.append(e);
      const film = e.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 0.92, offset: 0.03 }, { transform: 'scale(1)', opacity: 0.9, offset: 0.4 }, { transform: 'translateY(9vh) scale(1,1.15)', opacity: 0 }], { duration: any(2600, 4200), delay: any(0, 220), easing: 'ease-in', fill: 'both' });
      film.onfinish = film.oncancel = () => e.remove();
    }
  }

  // Everything is drawn once, too small to see, so the first death does not stutter.
  const warm = group(...Object.values(paint).map((m) => piece(ball, m, [0, 0, 0], [1, 1, 1]))); let cold = 8;
  warm.scale.setScalar(1e-4); warm.traverse((m) => { m.frustumCulled = false; }); scene.add(warm);
  shapes.forEach((m) => { m.setMatrixAt(0, m4.makeScale(0, 0, 0)); m.setColorAt(0, tint.setHex(RED)); m.count = 1; });
  for (let i = 0; i < MAX; i++) drops.setMatrixAt(i, m4);
  drops.visible = true;

  function update(dt) {
    if (cold && !--cold) { warm.removeFromParent(); drops.visible = flying; }
    if (flying) {
      flying = false;
      const drag = Math.exp(-dt * 0.5);
      for (let i = 0; i < MAX; i++) {
        const j = i * 3, r = size[i];
        if (r > 0) {
          flying = true;
          vel[j + 1] -= 9 * dt;
          for (let n = 0; n < 3; n++) pos[j + n] += (vel[j + n] *= n === 1 ? 1 : drag) * dt;
          if (pos[j + 1] < FLOOR) { size[i] = 0; if (r > 0.026 && Math.random() < (low ? 0.2 : 0.3)) splat(pos[j], pos[j + 2], r * any(5, 11), { color: hue[i] }); }
          d.set(vel[j], vel[j + 1], vel[j + 2]);
          const speed = d.length(), long = 1 + Math.min(1.3, speed * 0.2);
          q.setFromUnitVectors(UP, speed > 0.01 ? d.multiplyScalar(1 / speed) : UP);
          m4.compose(v.set(pos[j], pos[j + 1], pos[j + 2]), q, s3.set(size[i] / Math.sqrt(long), size[i] * long, size[i] / Math.sqrt(long)));
        } else m4.makeScale(0, 0, 0);
        drops.setMatrixAt(i, m4);
      }
      drops.instanceMatrix.needsUpdate = true;
      drops.visible = flying || cold > 0;
    }
    for (let i = 0; i < pools.length; i++) {
      const p = pools[i];
      if (!p) continue;
      p.age += dt;
      const k = Math.min(1, p.age / p.grow), left = p.life - p.age;
      if (k === 1 && left > 2 && p.rest) continue;
      p.rest = k === 1 && left > 2;
      const w = left <= 0 ? 0 : p.wide * (1 - (1 - k) ** 3) * Math.min(1, left / 2);
      q.setFromAxisAngle(UP, p.a);
      shapes[i % 3].setMatrixAt(Math.floor(i / 3), m4.compose(v.set(p.x, p.y, p.z), q, s3.set(w * p.long, 1, w / p.long)));
      shapes[i % 3].instanceMatrix.needsUpdate = true;
      if (left <= 0) pools[i] = null;
    }
    for (let i = loose.length - 1; i >= 0; i--) {
      const g = loose[i], o = g.o;
      g.life -= dt;
      if (g.life <= 0) { discard(i); continue; }
      if (g.life < 0.5) o.scale.setScalar(g.size * g.life * 2);
      if (g.still) continue;
      g.v.y -= 9.8 * dt;
      o.position.addScaledVector(g.v, dt);
      o.quaternion.premultiply(q.setFromAxisAngle(g.axis, g.spin * dt));
      const out = Math.hypot(o.position.x, o.position.z);
      if (out < 1.35 && o.position.y < 1.1 && out > 0.01) { o.position.x *= 1.35 / out; o.position.z *= 1.35 / out; g.v.x *= -0.4; g.v.z *= -0.4; } // the well is in the way
      g.bled -= dt;
      if (g.bled < 0 && g.kind !== 'tooth' && g.v.lengthSq() > 1.5) { g.bled = low ? 0.09 : 0.035; drop(o.position.x, o.position.y, o.position.z, rnd(0.4), rnd(0.4), rnd(0.4), any(0.014, 0.032)); }
      if (o.position.y < g.r + FLOOR && g.v.y < 0) {
        const hit = -g.v.y;
        o.position.y = g.r + FLOOR;
        if (hit > 1.1) { play(NOISE[g.kind] || 'splat'); if (g.kind !== 'tooth') splat(o.position.x, o.position.z, any(0.2, 0.42) * (g.r > 0.05 ? 1.3 : 0.8)); }
        if (g.hop > 0) { g.hop--; g.v.set(rnd(1.3), any(2, 2.9), rnd(1.3)); } else {
          g.v.y = hit * (g.kind === 'head' || g.kind === 'eye' ? 0.52 : 0.3); g.v.x *= 0.6; g.v.z *= 0.6; g.spin *= 0.6;
          if (g.v.y < 0.35) g.still = true;
        }
      }
    }
  }

  return {
    drop, burst, jet, splat, gib, sever, stump, lens, update, make: (n) => MAKE[n](),
    dispose() { while (loose.length) discard(0); glass.remove(); drops.dispose(); shapes.forEach((m) => m.dispose()); Object.values(paint).forEach((m) => m.dispose()); [ball, stick].forEach((g) => g.dispose()); },
  };
}
