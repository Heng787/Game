// The player: input (keyboard, mouse, touch), movement, camera and the player's own character.
import * as THREE from '/vendor/three/three.module.js';
import { createAvatar } from '../avatar/avatar.js';
import { createLantern } from '../avatar/lantern.js';
import { clamp, lerp, heightAt, WATER_Y } from './layout.js';
import { GRAVITY } from './collide.js';
import { swingStep } from './seats.js';

const WALK = 2.4, RUN = 5.5, JUMP_V = Math.sqrt(2 * GRAVITY * 0.9);
const SWIM = 1.9, SWIM_FAST = 3.2, LEAP_V = 6.4; // the leap is high enough to climb onto the dock
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

const CSS = `
.wl-ui{position:fixed;inset:0;pointer-events:none;z-index:20;user-select:none;-webkit-user-select:none}
.wl-stick,.wl-knob{position:absolute;border-radius:50%;transform:translate(-50%,-50%)}
.wl-stick{width:120px;height:120px;border:2px solid rgba(235,225,200,.4);background:rgba(20,18,14,.25);display:none}
.wl-knob{left:50%;top:50%;width:52px;height:52px;background:rgba(235,225,200,.55)}
.wl-btn{position:absolute;pointer-events:auto;touch-action:none;width:68px;height:68px;border-radius:50%;border:2px solid rgba(235,225,200,.45);background:rgba(20,18,14,.4);color:#ebe1c8;font:600 13px system-ui,sans-serif;right:calc(20px + env(safe-area-inset-right))}
.wl-jump{bottom:calc(28px + env(safe-area-inset-bottom))}
.wl-view{bottom:calc(112px + env(safe-area-inset-bottom))}
.wl-wave{bottom:calc(196px + env(safe-area-inset-bottom))}
.wl-sit{bottom:calc(28px + env(safe-area-inset-bottom));right:calc(100px + env(safe-area-inset-right))}
.wl-hint{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);padding:7px 16px;border-radius:99px;border:1px solid rgba(235,225,200,.35);background:rgba(20,18,14,.62);color:#ebe1c8;font:600 15px system-ui,sans-serif;white-space:nowrap}
.wl-ui [hidden]{display:none}`;

export function createPlayer({ scene, camera, dom, collision, seats, spawn, look: myLook, onToggleView }) {
  const position = new THREE.Vector3(spawn.x, 0, spawn.z);
  position.y = collision.groundAt(spawn.x, spawn.z, heightAt(spawn.x, spawn.z));
  collision.move(position, 0, 0, 0); // push out of anything at the spawn point
  const state = { vy: 0, grounded: true, swim: false };
  let yaw = spawn.yaw || 0, pitch = -0.08, view = 'first', enabled = true, facing = yaw + Math.PI;
  let speed = 0, vx = 0, vz = 0, phase = 0, moveK = 0, runK = 0, time = 0;
  const motion = { speed: 0, air: false, wave: false, lantern: true, swim: false, sit: 0, swing: false, back: false, lean: 0, tilt: 0 };
  let seat = null, stood = null, near = null, use = false; // the seat you are on, where you stood before, a free seat in reach, E pressed
  let sitting = 0, sitK = 0, rested = false, tilt = 0, eyeH = 0; // seconds seated, how far into it, keys let go, lean of the swing, eye height
  const slip = new THREE.Vector3(), root = new THREE.Vector3(); // slip fades out, so sitting down and getting up are smooth
  let wantDist = 4, camDist = 4, visY = position.y, jump = false;

  const body = createAvatar(myLook), lamp = createLantern(body);
  const eye = () => 1.64 * body.look.height;
  let wave = false;
  eyeH = eye();
  body.root.rotation.order = 'YXZ';
  body.root.visible = false;
  scene.add(body.root);
  const lantern = new THREE.Object3D();
  scene.add(lantern);
  camera.rotation.order = 'YXZ';
  if (camera.near > 0.1) { camera.near = 0.08; camera.updateProjectionMatrix(); }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const keys = new Set(), events = new AbortController(), on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal: events.signal, ...opts });
  let stick = null, look = null; // active pointers
  let free = false; // the mouse is loose for clicking buttons, so it does not turn the view

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const ui = document.createElement('div');
  ui.className = 'wl-ui';
  const el = (tag, cls, parent, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; parent.append(e); return e; };
  const base = el('div', 'wl-stick', ui), knob = el('div', 'wl-knob', base);
  const setView = (v) => { view = v === 'third' ? 'third' : 'first'; body.root.visible = view === 'third'; camDist = wantDist; };
  const toggle = () => { setView(view === 'first' ? 'third' : 'first'); onToggleView?.(view); };
  let hint, sitButton;
  if (window.matchMedia('(pointer: coarse)').matches) {
    for (const [cls, label, act] of [['wl-jump', 'Jump', () => { jump = true; }], ['wl-view', 'View', toggle], ['wl-wave', 'Wave', () => { wave = true; setTimeout(() => { wave = false; }, 2000); }]]) {
      const b = el('button', `wl-btn ${cls}`, ui, label);
      b.type = 'button';
      on(b, 'pointerdown', (e) => { e.preventDefault(); if (enabled) act(); });
    }
    sitButton = el('button', 'wl-btn wl-sit', ui);
    sitButton.type = 'button';
    on(sitButton, 'pointerdown', (e) => { e.preventDefault(); if (enabled) use = true; });
  } else hint = el('div', 'wl-hint', ui);
  let shown = null;
  /** The line at the bottom of the screen, or the extra button on touch screens. */
  function prompt() {
    const text = sitButton ? (seat ? 'Get up' : near ? (near.swing ? 'Swing' : 'Sit') : '')
      : seat ? (sitting > 5 ? '' : seat.swing ? 'W / S: swing higher, E: get off' : 'E: get up') : near ? (near.swing ? 'E: swing' : 'E: sit') : '';
    if (text === shown) return;
    shown = text;
    const e = sitButton || hint;
    e.textContent = text; e.hidden = !text;
  }

  function sit(s) {
    stood = position.clone();
    slip.copy(root).sub(seats.place(s, position));
    seat = s;
    near = null;
    sitting = 0; rested = false;
    vx = vz = state.vy = speed = moveK = 0;
    state.grounded = true; state.swim = false;
    if (s.swing) s.swing.speed += calm.matches ? 0.12 : 0.35; // a little push to begin with
  }
  /** Stand on free ground beside the seat. */
  function getUp() {
    if (!seat) return;
    const to = seats.exit(seat, stood);
    slip.copy(root);
    position.set(to.x, to.y, to.z);
    slip.sub(position);
    visY = position.y;
    seat = null;
    sitting = 0;
  }
  document.body.append(ui);
  const oldTouchAction = dom.style.touchAction;
  dom.style.touchAction = 'none';

  const release = () => { keys.clear(); jump = wave = use = false; stick = look = null; base.style.display = 'none'; };
  const turn = (dx, dy, k) => { yaw -= dx * k; pitch = clamp(pitch - dy * k, -1.35, 1.25); };
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
  on(window, 'keydown', (e) => {
    if (!enabled || typing(e) || e.ctrlKey || e.metaKey || (e.altKey && !free)) return;
    if (e.altKey) e.preventDefault(); // no browser shortcuts while walking with Alt held
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat && e.code === 'Space') jump = true;
    if (!e.repeat && e.code === 'KeyV') toggle();
    if (!e.repeat && e.code === 'KeyE') use = true;
    if (e.code === 'KeyG') wave = true;
    keys.add(e.code);
  });
  on(window, 'keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyG') wave = false; });
  on(window, 'blur', release);
  let wasLocked = false;
  on(document, 'pointerlockchange', () => { const locked = document.pointerLockElement === dom; if (wasLocked && !locked && !free) release(); wasLocked = locked; });
  on(document, 'mousemove', (e) => { if (enabled && document.pointerLockElement === dom) turn(e.movementX, e.movementY, 0.0023); });
  on(dom, 'contextmenu', (e) => e.preventDefault());
  on(dom, 'wheel', (e) => {
    e.preventDefault();
    if (enabled && view === 'third') wantDist = clamp(wantDist + Math.sign(e.deltaY) * 0.5, 1.8, 7);
  }, { passive: false });
  on(dom, 'pointerdown', (e) => {
    const touch = e.pointerType === 'touch';
    if (!enabled || (free && !touch)) return;
    if (!touch) {
      if (document.pointerLockElement === dom) return;
      try { dom.requestPointerLock?.()?.catch?.(() => {}); } catch { /* denied: drag to look */ }
    }
    const r = dom.getBoundingClientRect();
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    if (touch && !stick && e.clientX - r.left < r.width / 2) {
      stick = p;
      base.style.display = 'block';
      base.style.left = `${p.x}px`; base.style.top = `${p.y}px`;
      knob.style.transform = 'translate(-50%,-50%)';
    } else if (!look) look = p;
    try { dom.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  on(dom, 'pointermove', (e) => {
    if (stick && e.pointerId === stick.id) {
      const dx = e.clientX - stick.x, dy = e.clientY - stick.y, k = Math.min(1, 60 / (Math.hypot(dx, dy) || 1));
      stick.dx = dx * k / 60; stick.dy = dy * k / 60;
      knob.style.transform = `translate(calc(-50% + ${dx * k}px),calc(-50% + ${dy * k}px))`;
    } else if (look && e.pointerId === look.id) {
      if (document.pointerLockElement !== dom) turn(e.clientX - look.x, e.clientY - look.y, e.pointerType === 'touch' ? 0.0055 : 0.004);
      look.x = e.clientX; look.y = e.clientY;
    }
  });
  const up = (e) => {
    if (stick && e.pointerId === stick.id) { stick = null; base.style.display = 'none'; }
    if (look && e.pointerId === look.id) look = null;
  };
  on(dom, 'pointerup', up);
  on(dom, 'pointercancel', up);
  on(dom, 'lostpointercapture', up);

  const up3 = new THREE.Vector3(), pivot = new THREE.Vector3(), head = new THREE.Vector3(), dir = new THREE.Vector3(), target = new THREE.Vector3();
  let pivotSet = false;

  function update(dt) {
    const EYE = eye();
    dt = Math.min(dt, 0.1);
    if (dt <= 0) return;
    time += dt;
    const axis = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
    let side = axis('KeyD', 'ArrowRight') - axis('KeyA', 'ArrowLeft');
    let fwd = axis('KeyW', 'ArrowUp') - axis('KeyS', 'ArrowDown');
    let pace = keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN : WALK;
    let amount = Math.min(1, Math.hypot(side, fwd));
    if (stick) {
      const m = Math.hypot(stick.dx, stick.dy);
      if (m > 0.12) { side = stick.dx; fwd = -stick.dy; pace = m > 0.92 ? RUN : WALK; amount = m > 0.92 ? 1 : Math.min(1, m / 0.75); }
    }
    if (use || (seat && jump)) { if (seat) getUp(); else if (near) sit(near); jump = false; }
    use = false;
    if (seat) {
      sitting += dt;
      if (amount < 0.2) rested = true;
      else if (rested && !seat.swing) getUp(); // walking off
    }
    if (seat) ride(clamp(fwd, -1, 1), dt); else walk(side, fwd, pace, amount, dt);
    near = seat || state.swim || !state.grounded ? null : seats.near(position, yaw);
    prompt();
    show(dt, EYE);
  }

  /** Sitting still, or swinging. */
  function ride(push, dt) {
    const w = seat.swing;
    if (w) {
      swingStep(w, dt, rested ? push : 0, 0.045, (calm.matches ? 14 : 50) * Math.PI / 180);
      w.ridden = true;
    }
    seats.place(seat, position);
    visY = position.y;
    const turnBy = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    facing += turnBy(facing, seat.turn) * damp(9, dt);
    if (sitting < 0.7 && !look) yaw += turnBy(yaw, seat.turn + Math.PI) * damp(8, dt); // look where the seat looks
    speed = 0;
  }

  function walk(side, fwd, pace, amount, dt) {
    if (state.swim) pace = pace === RUN ? SWIM_FAST : SWIM;
    const len = Math.hypot(side, fwd) || 1, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const wx = (cos * side - sin * fwd) / len * pace * amount, wz = (-sin * side - cos * fwd) / len * pace * amount;
    const k = damp(state.grounded ? 11 : state.swim ? 3.5 : 2.5, dt);
    vx += (wx - vx) * k; vz += (wz - vz) * k;
    if (jump && (state.grounded || state.swim)) { state.vy = state.swim ? LEAP_V : JUMP_V; state.grounded = state.swim = false; }
    jump = false;
    const px = position.x, pz = position.z;
    collision.move(position, vx * dt, vz * dt, dt, state);
    const dx = position.x - px, dz = position.z - pz, dist = Math.hypot(dx, dz);
    speed = dist / dt;
    if (speed < Math.hypot(vx, vz) - 0.05) { vx = dx / dt; vz = dz / dt; } // lost to a wall

    runK += (clamp((speed - WALK) / (RUN - WALK), 0, 1) - runK) * damp(8, dt);
    moveK += (clamp(speed / 1.4, 0, 1) - moveK) * damp(10, dt);
    phase = (phase + dist * 3.4) % (Math.PI * 2); // head bob
    if (speed > 0.25) {
      const goal = Math.atan2(dx, dz);
      facing += Math.atan2(Math.sin(goal - facing), Math.cos(goal - facing)) * damp(10, dt);
    }
    visY = state.grounded && Math.abs(position.y - visY) < 0.7 ? visY + (position.y - visY) * damp(16, dt) : position.y;
    if (state.swim && !calm.matches) visY += Math.sin(time * 1.9) * 0.025; // bob on the water
  }

  /** The body and the camera, wherever the player is. */
  function show(dt, EYE) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw), w = seat && seat.swing;
    slip.multiplyScalar(Math.exp(-9 * dt));
    if (slip.lengthSq() < 1e-6) slip.set(0, 0, 0);
    sitK += ((seat ? 1 : 0) - sitK) * damp(9, dt);
    tilt = w ? w.angle * sitK : tilt * Math.exp(-9 * dt);
    eyeH += ((seat ? seat.top + 0.82 * body.look.height : EYE) - eyeH) * (seat || sitK > 0.01 ? damp(9, dt) : 1);
    up3.set(-Math.sin(facing) * Math.sin(tilt), Math.cos(tilt), -Math.cos(facing) * Math.sin(tilt)); // leans back while going forward
    root.set(position.x, visY, position.z).add(slip);
    body.root.position.copy(root);
    body.root.rotation.set(-tilt, facing, 0);
    motion.speed = speed; motion.air = !state.grounded && !state.swim; motion.wave = wave;
    motion.swim = state.swim; motion.lantern = lamp.visible = !state.swim && !seat; // the lantern is put away in the water and on a seat
    motion.sit = seat ? seat.top : 0; motion.swing = !!w; motion.back = !!seat?.back; motion.lean = w ? seats.lean(w) : 0; motion.tilt = tilt;
    body.update(dt, motion);
    lamp.update(time);

    const ex = root.x + up3.x * eyeH, ez = root.z + up3.z * eyeH, eyeY = state.swim ? Math.max(root.y + eyeH, WATER_Y + 0.3) : root.y + up3.y * eyeH;
    camera.rotation.set(view === 'first' && !calm.matches ? pitch + tilt * 0.3 * -Math.cos(yaw - facing) : pitch, yaw, 0); // the view tips a little with the swing
    if (view === 'first') {
      const bob = calm.matches || !state.grounded ? 0 : moveK * lerp(0.028, 0.05, runK);
      const sway = Math.sin(phase) * bob * 0.6;
      camera.position.set(ex + cos * sway, eyeY + Math.sin(phase * 2) * bob, ez - sin * sway);
      lantern.position.set(0.28, -0.42, -0.5).applyQuaternion(camera.quaternion).add(camera.position);
      pivotSet = false;
    } else {
      head.set(ex, eyeY - 0.04, ez);
      dir.set(cos, 0, -sin);
      const shoulder = Math.max(0, Math.min(0.45, collision.rayDistance(head, dir, 0.6) - 0.1));
      target.copy(head).addScaledVector(dir, shoulder);
      if (!pivotSet || pivot.distanceToSquared(target) > 4) pivot.copy(target);
      else pivot.lerp(target, damp(18, dt));
      pivotSet = true;
      dir.set(0, 0, 1).applyQuaternion(camera.quaternion);
      const free = collision.rayDistance(pivot, dir, wantDist);
      camDist = free < camDist ? free : camDist + (free - camDist) * damp(4, dt);
      camera.position.copy(pivot).addScaledVector(dir, camDist);
      camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.15);
      body.root.visible = camDist > 0.6; // don't look out from inside the head
      body.root.updateMatrixWorld(true);
      if (state.swim || seat) lantern.position.copy(head); else lamp.flame.getWorldPosition(lantern.position);
    }
  }

  return {
    update, position, lantern, setView,
    get yaw() { return yaw; },
    setYaw(v, p = pitch) { yaw = v; pitch = p; },
    get speed() { return speed; },
    /** Number of the seat you are on, 0 for none. */
    get seat() { return seat ? seat.n : 0; },
    get near() { return near; },
    sit(n) { if (seats.get(n) && !seat) sit(seats.get(n)); },
    getUp,
    get swimming() { return state.swim; },
    /** Puts the player on the ground somewhere else, standing still. */
    teleport(x, z, turnTo) {
      seat = near = null;
      slip.set(0, 0, 0);
      tilt = sitK = 0; eyeH = eye();
      position.set(x, heightAt(x, z), z);
      visY = position.y;
      vx = vz = state.vy = 0;
      state.grounded = true; state.swim = jump = pivotSet = false;
      yaw = turnTo; pitch = -0.08; facing = yaw + Math.PI;
    },
    get view() { return view; },
    get facing() { return facing; },
    get flags() { return (state.grounded || state.swim ? 0 : 1) | (wave ? 2 : 0); },
    setLook(l) { body.setLook(l); },
    setFree(v) { free = !!v; if (free) look = null; },
    setEnabled(v) {
      enabled = !!v;
      ui.style.display = enabled ? '' : 'none';
      if (!enabled) { release(); if (document.pointerLockElement === dom) document.exitPointerLock(); }
    },
    dispose() {
      events.abort();
      if (document.pointerLockElement === dom) document.exitPointerLock();
      dom.style.touchAction = oldTouchAction;
      ui.remove(); style.remove();
      scene.remove(lantern);
      lamp.dispose();
      body.dispose();
    },
  };
}
