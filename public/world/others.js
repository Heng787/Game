// The other players walking in the village: sends where you are, draws where they are.
import * as THREE from '/vendor/three/three.module.js';
import { createAvatar } from '../avatar/avatar.js';
import { createLantern } from '../avatar/lantern.js';
import { swims } from './collide.js';
import { swingStep } from './seats.js';

const SEND_EVERY = { good: 0.08, slow: 0.2, bad: 0.4 }; // seconds, by own connection
// Others are drawn slightly in the past so they move smoothly: longer when their news arrives rarely or unevenly.
const MIN_DELAY = 0.16, MAX_DELAY = 0.9;
const same = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z && a.turn === b.turn && a.speed === b.speed && a.flags === b.flags && a.seat === b.seat;

function nameTag(name) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const font = '600 34px "Palatino Linotype", Palatino, Georgia, serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(name).width) + 36; c.height = 52;
  g.font = font;
  g.fillStyle = 'rgba(8,5,6,.62)';
  g.beginPath(); g.roundRect(0, 0, c.width, c.height, 14); g.fill();
  g.fillStyle = '#f3e6e2'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, c.width / 2, c.height / 2 + 2);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  tag.scale.set(c.width / c.height * 0.2, 0.2, 1);
  return tag;
}

export function createOthers({ scene, camera, net, player, seats, quality }) {
  const people = new Map(); // id -> person
  const nothing = { update() {}, people, dispose() {} };
  if (!net) return nothing;
  let nextSend = 0, clock = 0, sent = '', sentAt = -9;
  const linkQuality = () => window.parent.WWLink?.quality() || 'good';

  const onWalkers = (list) => {
    const s = net.getState();
    if (!s) return;
    const seen = new Set();
    seats.taken.clear();
    for (const [id, x, y, z, turn, speed, flags, seat = 0] of list) {
      if (id === s.meId) continue;
      if (seat) seats.taken.add(seat);
      if (seat && seat === player.seat && s.meId > id) player.getUp(); // both sat down at once: the higher id gives way
      seen.add(id);
      let p = people.get(id);
      if (!p) people.set(id, p = { id, path: [], avatar: null, x, y, z, turn, speed: 0, look: null, sit: 0, still: 0, gap: 0.08, jitter: 0.02, delay: MIN_DELAY });
      arrive(p, { at: clock, x, y, z, turn, speed, flags, seat });
    }
    for (const [id, p] of people) if (!seen.has(id)) remove(id, p);
  };
  /** Add a step to someone's path, and learn how regularly their steps come in. */
  function arrive(p, step) {
    const last = p.path.at(-1);
    if (last) {
      if (same(last, step)) return;
      const wait = step.at - last.at;
      if (last.speed < 0.05 && wait > p.gap * 1.6) p.path.push({ ...last, at: step.at - p.gap }); // they stood still until now
      else if (wait < 1.5) {
        p.jitter += (Math.abs(wait - p.gap) - p.jitter) * 0.12;
        p.gap += (wait - p.gap) * 0.12;
      }
    }
    p.path.push(step);
    if (p.path.length > 30) p.path.shift();
  }
  const onLooks = (some) => {
    if (some[net.getState()?.meId]) player.setLook(net.myLook());
    for (const id of Object.keys(some)) { const p = people.get(id); if (p) p.stale = true; }
  };
  net.socket.on('walkers', onWalkers);
  net.socket.on('looks', onLooks);

  function remove(id, p) {
    people.delete(id);
    if (!p.avatar) return;
    p.lamp.dispose();
    p.avatar.dispose();
    p.tag.material.map.dispose();
    p.tag.material.dispose();
    p.tag.removeFromParent();
  }
  function build(p) {
    const who = net.getState()?.players.find((x) => x.id === p.id);
    p.avatar = createAvatar(net.looks[p.id] || window.WWLook.fromId(p.id), { low: quality !== 'high' });
    p.lamp = createLantern(p.avatar);
    p.tag = nameTag(who ? who.name : '?');
    scene.add(p.avatar.root, p.tag);
  }
  const mix = (a, b, k) => a + (b - a) * k;
  const motion = { speed: 0, air: false, wave: false, lantern: true, swim: false, sit: 0, swing: false, back: false, lean: 0, tilt: 0 };
  const spot = new THREE.Vector3();

  function move(p, dt, t) {
    const want = Math.min(MAX_DELAY, Math.max(MIN_DELAY, p.gap * 1.1 + p.jitter * 2.5 + 0.03));
    p.delay += Math.max(-0.1 * dt, Math.min(0.3 * dt, want - p.delay)); // slowly, so nobody jumps
    const path = p.path, when = clock - p.delay;
    while (path.length > 2 && path[1].at <= when) path.shift();
    const a = path[0], b = path[1] || a;
    const k = Math.hypot(b.x - a.x, b.z - a.z) > 8 ? 1 : b.at > a.at ? Math.min(1, Math.max(0, (when - a.at) / (b.at - a.at))) : 1;
    p.x = mix(a.x, b.x, k); p.y = mix(a.y, b.y, k); p.z = mix(a.z, b.z, k);
    const d = b.turn - a.turn;
    p.turn = a.turn + Math.atan2(Math.sin(d), Math.cos(d)) * k;
    const seat = seats.get(b.seat), w = seat && seat.swing;
    motion.speed = mix(a.speed, b.speed, k);
    motion.air = !!(b.flags & 1); motion.wave = !!(b.flags & 2);
    motion.swim = !motion.air && !seat && swims(p.x, p.y, p.z);
    motion.lantern = p.lamp.visible = !motion.swim && !seat;
    motion.sit = seat ? seat.top : 0; motion.swing = !!w; motion.back = !!seat?.back; motion.lean = motion.tilt = 0;

    const far = camera.position.distanceTo(p.avatar.root.position), root = p.avatar.root;
    p.sit += ((seat ? 1 : 0) - p.sit) * (1 - Math.exp(-7 * dt));
    if (w) { // the swing hangs where its rider is
      const angle = seats.angleAt(seat, p.x, p.y, p.z);
      p.still = Math.abs(angle - p.angle) < 1e-4 ? p.still + dt : 0;
      p.angle = angle;
      if (p.still > 0.6) swingStep(w, dt, 0, 0.3); // paused in mid air: let them swing out
      else { w.speed += (Math.max(-3, Math.min(3, (angle - w.angle) / Math.max(dt, 0.001))) - w.speed) * Math.min(1, dt * 14); w.angle = angle; }
      w.ridden = true;
      motion.lean = seats.lean(w);
      seats.place(seat, spot);
      p.x = spot.x; p.y = spot.y; p.z = spot.z; motion.tilt = p.tilt = w.angle;
    } else p.tilt = (p.tilt || 0) * Math.exp(-9 * dt);
    root.position.set(p.x, p.y, p.z);
    root.rotation.set(-p.tilt * p.sit, p.turn, 0, 'YXZ');
    root.visible = far < 170;
    p.tag.visible = far < 45;
    const tall = (2.02 - 0.34 * p.sit) * p.avatar.look.height, back = Math.sin(p.tilt * p.sit) * tall;
    p.tag.position.set(p.x - Math.sin(p.turn) * back, p.y + Math.cos(p.tilt * p.sit) * tall, p.z - Math.cos(p.turn) * back);
    const size = Math.max(1, far / 9);
    p.tag.scale.set(p.tag.material.map.image.width / p.tag.material.map.image.height * 0.2 * size, 0.2 * size, 1);
    // People far away move at half the frame rate.
    p.wait = (p.wait || 0) + dt;
    p.skip = !p.skip;
    if (!root.visible || (far > 35 && p.skip)) return;
    p.avatar.update(p.wait, motion);
    p.wait = 0;
    if (far < 60) p.lamp.update(t);
  }

  return {
    people,
    update(dt, t) {
      clock += dt;
      if (net.inRoom() && net.socket.connected && clock >= nextSend) {
        const p = player.position, at = [p.x, p.y, p.z, player.facing, player.speed, player.flags, player.seat];
        const key = at.map((n) => Math.round(n * 100)).join();
        if (key !== sent || clock - sentAt >= 1) { // standing still: only a sign of life each second
          sent = key; sentAt = clock;
          nextSend = clock + SEND_EVERY[linkQuality()];
          net.socket.volatile.emit('walk', at); // volatile: old positions are never sent later
        }
      }
      let built = false; // at most one new person a frame, so arrivals do not stutter
      for (const p of people.values()) {
        if (!p.avatar) { if (built) continue; build(p); built = true; }
        if (p.stale && !built) { p.stale = false; built = true; p.avatar.setLook(net.looks[p.id]); }
        move(p, dt, t);
      }
    },
    dispose() {
      net.socket.off('walkers', onWalkers);
      net.socket.off('looks', onLooks);
      seats.taken.clear();
      for (const [id, p] of people) remove(id, p);
    },
  };
}
