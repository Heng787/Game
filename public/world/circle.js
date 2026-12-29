// The village circle: everyone in the game standing around the well, shown behind the game screens (/village.html?stage).
import * as THREE from '/vendor/three/three.module.js';
import { createAvatar } from '../avatar/avatar.js';
import { TIMES } from './sky.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** One gravestone, shared by everyone who died. */
function graveParts() {
  const stone = new THREE.MeshStandardMaterial({ color: 0x8b8880, roughness: 0.95 }), earth = new THREE.MeshStandardMaterial({ color: 0x43342a, roughness: 1 });
  const s = new THREE.Shape();
  s.moveTo(-0.27, 0); s.lineTo(-0.27, 0.55); s.absarc(0, 0.55, 0.27, Math.PI, 0, true); s.lineTo(0.27, 0); s.closePath();
  const slab = new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 8 });
  const mound = new THREE.SphereGeometry(0.5, 12, 6, 0, TAU, 0, Math.PI / 2);
  mound.scale(0.75, 0.3, 1.25); mound.translate(0, 0, 0.6);
  return [[slab, stone], [mound, earth]];
}

export function runCircle({ renderer, scene, camera, sky, parts, ambience, quality, sharp, net, focus, updateLamps, setNight }) {
  const labels = document.createElement('div');
  labels.id = 'labels';
  document.body.append(labels);
  const people = new Map(); // id -> { avatar, grave, tag, ... }
  const grave = graveParts();
  const low = quality !== 'high';
  const v = new THREE.Vector3();
  let S = null, last = '', time = '', night = 1, changing = 0, t = 0, R = 5, mine = 0, w = 0, h = 0;
  let yaw = 0, pitch = 0, toYaw = 0, toPitch = 0, over = false, stopped = false, frame = 0;
  focus.lantern.position.set(0, 3.6, 0); // the warm light over the well after dark

  function label(cls) {
    const el = document.createElement('div'), votes = document.createElement('b'), name = document.createElement('span'), hush = document.createElement('i');
    el.className = `who ${cls}`;
    hush.textContent = 'Silenced';
    el.append(votes, hush, name);
    labels.append(el);
    return { el, votes, name, hush };
  }
  const nobody = label('skip');
  nobody.name.textContent = 'No one';
  nobody.hush.hidden = nobody.el.hidden = true;

  function drop(p) {
    if (p.avatar) p.avatar.dispose();
    if (p.grave) p.grave.removeFromParent();
    p.tag.el.remove();
  }
  const timeFor = () => (S.phase === 'reveal' || S.phase === 'night' ? 'night' : S.phase === 'discussion' ? 'day' : S.phase === 'vote' || last === 'vote' ? 'dusk' : 'day');

  function update(next) {
    if (!next || stopped) return;
    S = next;
    if (S.phase === 'night' || S.phase === 'vote') last = S.phase;
    if (S.phase === 'reveal' || S.phase === 'discussion') last = '';
    const seats = S.seats && S.seats.length ? S.seats : S.players.map((p) => p.id), n = seats.length;
    R = clamp(3.5 + n * 0.18, 4.2, 7);
    mine = Math.max(0, seats.indexOf(S.meId)) / n * TAU;
    over = S.phase === 'over';
    const won = new Set(over ? (S.winners || []).flatMap((x) => x.playerIds || []) : []);
    const votes = {};
    if (S.phase === 'vote') for (const to of Object.values(S.votes || {})) votes[to] = (votes[to] || 0) + 1;
    const count = (tag, k) => { tag.votes.hidden = !k; tag.votes.textContent = k || ''; };
    for (const [id, p] of people) if (!seats.includes(id)) { drop(p); people.delete(id); }
    seats.forEach((id, i) => {
      const who = S.players.find((x) => x.id === id);
      let p = people.get(id);
      if (!who) { if (p) { drop(p); people.delete(id); } return; }
      if (!p) people.set(id, p = { id, tag: label(id === S.meId ? 'me' : ''), avatar: null, grave: null, look: null, fallen: who.alive ? 0 : 1, wait: 0 });
      const a = i / n * TAU;
      p.x = Math.sin(a) * R; p.z = Math.cos(a) * R; p.turn = a + Math.PI;
      p.away = !!who.away;
      p.wave = won.has(id);
      p.dead = !who.alive && !p.wave; // winners stand up again to wave
      p.tag.name.textContent = who.name;
      p.tag.el.classList.toggle('dead', !who.alive);
      p.tag.hush.hidden = !who.silenced || !who.alive;
      count(p.tag, votes[id]);
    });
    count(nobody, votes.skip);
    nobody.el.hidden = !votes.skip;
    const now = timeFor();
    document.body.classList.toggle('asleep', S.phase === 'night');
    if (now !== time) {
      changing = time ? 4 : 0;
      time = now;
      if (!changing) shade(1);
    }
  }

  /** Move the light a part of the way to the current time of day. */
  function shade(k) {
    sky.mix(time, k);
    night += (TIMES[time].night - night) * k;
    setNight(night);
    ambience.setNight(night);
    parts.forEach((m) => m && m.setNight && m.setNight(night));
  }

  function aim() {
    const nw = window.innerWidth, nh = window.innerHeight;
    if (!nw || !nh) return false;
    if (nw !== w || nh !== h) {
      w = nw; h = nh;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = clamp(2 * Math.atan(1.03 / camera.aspect) * 180 / Math.PI, 50, 82);
      camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }
    // Behind and above my own place, high enough to see everyone across the well.
    const r = R + 3.2;
    camera.position.set(Math.sin(mine) * r, 4.9, Math.cos(mine) * r);
    camera.rotation.set(-Math.atan2(4.1, r) + pitch, mine + yaw, 0, 'YXZ');
    return true;
  }

  function place(el, x, y, z) {
    v.set(x, y, z).project(camera);
    const seen = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    el.style.visibility = seen ? '' : 'hidden';
    if (seen) el.style.transform = `translate(${((v.x + 1) * w / 2).toFixed(1)}px,${((1 - v.y) * h / 2).toFixed(1)}px) translate(-50%,-100%)`;
  }

  function show(p, dt, motion) {
    p.fallen = clamp(p.fallen + (p.dead ? dt / 1.4 : -dt / 0.8), 0, 1);
    const up = p.fallen < 1 && !p.away, down = p.fallen > 0.6 && !p.away;
    p.tag.el.hidden = p.away;
    if (p.avatar) p.avatar.root.visible = up;
    if (up && p.avatar) {
      const root = p.avatar.root, k = p.fallen * p.fallen;
      root.position.set(p.x, -k * 0.5, p.z);
      root.rotation.set(-k * 1.5, p.turn, 0, 'YXZ'); // falls over backward
      p.wait += dt;
      if (!low || (frame + p.odd) % 2 === 0) { motion.wave = p.wave; p.avatar.update(p.wait, motion); p.wait = 0; }
    }
    if (down && !p.grave) {
      p.grave = new THREE.Group();
      for (const [g, m] of grave) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; p.grave.add(mesh); }
      scene.add(p.grave);
    }
    if (p.grave) {
      p.grave.visible = down;
      p.grave.position.set(p.x, (p.fallen - 1) * 2.2, p.z);
      p.grave.rotation.y = p.turn;
    }
    place(p.tag.el, p.x, p.dead ? 1.05 : 2 * (p.avatar ? p.avatar.look.height : 1), p.z);
  }

  function draw(dt) {
    if (stopped || !S) return;
    t += dt; frame++;
    if (changing > 0) { changing -= dt; shade(changing > 0 ? 1 - Math.exp(-dt * 1.8) : 1); }
    const ease = 1 - Math.exp(-dt * 9);
    yaw += (toYaw - yaw) * ease; pitch += (toPitch - pitch) * ease;
    if (!aim()) return;
    camera.updateMatrixWorld();
    let built = false; // at most one new person a frame, so the page stays quick
    const motion = { speed: 0, wave: false, bow: S.phase === 'night' };
    for (const p of people.values()) {
      const look = (net && net.looks[p.id]) || p.look || window.WWLook.fromId(p.id);
      if (!built && !p.away && !p.dead && look !== p.look) {
        built = true;
        p.look = look;
        if (p.avatar) p.avatar.setLook(look);
        else {
          p.avatar = createAvatar(look, { low: low || people.size > 8 });
          p.odd = people.size && Math.round(p.x * 7) & 1;
          for (let k = Math.random() * 4; k > 0; k -= 0.1) p.avatar.update(0.1, motion); // not everyone breathing in step
          scene.add(p.avatar.root);
        }
      }
      show(p, dt, motion);
    }
    if (!nobody.el.hidden) place(nobody.el, 0, 1.9, 0);
    for (const m of parts) if (m && m.update) m.update(dt, t, focus.position);
    updateLamps(dt, t, focus.position);
    sky.update(t, camera.position);
    ambience.update(t, focus.position);
    if (frame % (low ? 15 : 4) === 0 || built) renderer.shadowMap.needsUpdate = true; // nobody walks, so shadows can lag a little
    renderer.render(scene, camera);
  }

  // Slow device: draw fewer pixels, then drop the shadows.
  let frames = 0, spent = 0;
  function keepSmooth(gap) {
    if (gap > 0.5) return;
    frames++; spent += gap;
    if (spent < 2.5) return;
    const each = spent / frames;
    frames = spent = 0;
    if (each < 1 / (low ? 24 : 32)) return;
    if (sharp > 0.62) { sharp = Math.max(0.6, sharp * 0.82); renderer.setPixelRatio(sharp); w = 0; }
    else if (sky.setShadows) { sky.setShadows(false); sky.setShadows = null; }
  }

  let before = performance.now(), paused = false;
  function loop(now) {
    const gap = (now - before) / 1000;
    if (gap < (low ? 0.031 : 0.0145)) return;
    before = now;
    draw(Math.min(0.1, gap));
    keepSmooth(gap);
  }
  // Quiet village sounds, only when the page may already make sound.
  function sound() {
    const heard = window.parent.navigator.userActivation;
    if (paused || stopped || document.hidden || !heard || !heard.hasBeenActive) ambience.stop();
    else Promise.resolve(ambience.start()).catch(() => {});
  }
  function setPaused(on) {
    paused = on;
    before = performance.now();
    renderer.setAnimationLoop(on || stopped ? null : loop);
    sound();
  }
  document.addEventListener('visibilitychange', sound);
  renderer.shadowMap.autoUpdate = false;

  return {
    update, draw, setPaused, people, camera, renderer,
    /** Look around by dragging; pixels. */
    turn(dx, dy) {
      const k = 1.6 / Math.max(320, Math.min(w || 600, 900));
      toYaw = clamp(toYaw + dx * k, -1.2, 1.2); toPitch = clamp(toPitch + dy * k, -0.3, 0.45);
    },
    setVolume(x) { ambience.setVolume(x * 0.3); },
    dispose() {
      stopped = true;
      setPaused(true);
      for (const p of people.values()) drop(p);
      people.clear();
      labels.remove();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); m.dispose(); } });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
