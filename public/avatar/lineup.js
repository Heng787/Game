// Everyone in the room, standing together by torchlight in the lobby.
import * as THREE from '/vendor/three/three.module.js';
import { createAvatar } from './avatar.js';

export function createLineup() {
  const el = document.createElement('div');
  el.className = 'lineup';
  el.id = 'lineup';
  let renderer = null;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' }); } catch (e) { el.hidden = true; }
  if (!renderer) return { el, show() {}, setPaused() {}, dispose() { el.remove(); } };
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  el.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0809);
  scene.fog = new THREE.Fog(0x0b0809, 7, 17);
  const camera = new THREE.PerspectiveCamera(28, 2, 0.1, 40);
  scene.add(new THREE.HemisphereLight(0x8c93b8, 0x3a2418, 1.5));
  const key = new THREE.DirectionalLight(0xffc48a, 3.2);
  key.position.set(-3, 4.5, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 4, bottom: -3 });
  key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight(0x7f9be0, 2.4);
  rim.position.set(3, 3, -5);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 40), new THREE.MeshStandardMaterial({ color: 0x2b211d, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(key, rim, ground);

  const people = new Map(); // id -> { avatar, tag, look }
  const v = new THREE.Vector3(), motion = { speed: 0 };
  let paused = false, last = 0, raf = 0, w = 0, h = 0;

  function show(state, looks) {
    if (!state) return;
    const ids = new Set(state.players.map((p) => p.id));
    for (const [id, p] of people) if (!ids.has(id)) { p.avatar.dispose(); p.tag.remove(); people.delete(id); }
    // You stand in the middle; the others fan out on both sides, and further rows stand behind.
    const order = [...state.players].sort((a, b) => (b.id === state.meId) - (a.id === state.meId));
    const perRow = Math.min(7, Math.max(5, Math.ceil(order.length / 2)));
    order.forEach((pl, i) => {
      const look = looks[pl.id] || window.WWLook.fromId(pl.id);
      let p = people.get(pl.id);
      if (!p) {
        const tag = document.createElement('span');
        tag.className = 'lineup-name';
        el.append(tag);
        people.set(pl.id, p = { avatar: createAvatar(look, { low: order.length > 6 }), tag });
        for (let k = Math.random() * 4; k > 0; k -= 0.1) p.avatar.update(0.1, motion); // not everyone breathing in step
        scene.add(p.avatar.root);
      } else if (p.look !== look) p.avatar.setLook(look);
      p.look = look;
      p.tag.textContent = pl.name;
      p.tag.classList.toggle('me', pl.id === state.meId);
      const row = Math.floor(i / perRow), n = i % perRow, side = n % 2 ? 1 : -1;
      const x = side * Math.ceil(n / 2) * 0.86 + (row % 2 ? 0.43 : 0);
      p.avatar.root.position.set(x, 0, -row * 0.95 - Math.abs(x) * 0.12);
      p.avatar.root.rotation.y = -x * 0.13;
      p.avatar.root.visible = pl.connected;
      p.tag.hidden = !pl.connected;
    });
    const count = Math.min(order.length, perRow);
    fit = Math.max(1.5, (count + (order.length > perRow ? 0.5 : 0)) * 0.86 + 0.5);
    w = 0; // frame everyone again
  }
  let fit = 2;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (paused || document.hidden || !el.isConnected || now - last < 30) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const cw = el.clientWidth, ch = el.clientHeight;
    if (!cw || !ch) return;
    if (cw !== w || ch !== h) {
      w = cw; h = ch;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const half = Math.tan(camera.fov * Math.PI / 360);
      const dist = Math.max(2.25 / 2 / half, fit / 2 / half / camera.aspect) + 0.5;
      camera.position.set(0, 1.25 + dist * 0.05, dist);
      camera.lookAt(0, 0.98, 0);
      camera.updateProjectionMatrix();
      scene.fog.near = dist + 1; scene.fog.far = dist + 9;
    }
    for (const p of people.values()) {
      if (!p.avatar.root.visible) continue;
      p.avatar.update(dt, motion);
      v.copy(p.avatar.root.position); v.y += 1.93 * p.avatar.look.height;
      v.project(camera);
      p.tag.style.transform = `translate(${((v.x + 1) * w / 2).toFixed(1)}px,${((1 - v.y) * h / 2).toFixed(1)}px) translate(-50%,-50%)`;
    }
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    el, show, people,
    setPaused(on) { paused = on; },
    dispose() {
      cancelAnimationFrame(raf);
      for (const p of people.values()) p.avatar.dispose();
      people.clear();
      ground.geometry.dispose(); ground.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      el.remove();
    },
  };
}
