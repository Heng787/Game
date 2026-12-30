// Walkable village: loads every part of the map, then runs the walk.
import * as THREE from '/vendor/three/three.module.js';
import { heightAt, FALLS, LAKE, BRIDGE, LOTS, CASTLE, WINDMILL, SWAMP, LOOKOUT } from './layout.js';
import { createSky, TIMES } from './sky.js';
import { createAmbience } from './ambience.js';
import { MATERIALS, setBeveled } from './kit.js';
import { materials } from '../avatar/rig.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#view');
const panel = $('#panel');
// Opened from the menu or a room, the village runs in a frame and shares that page's connection.
const net = window.parent !== window ? window.parent.WWNet : null;
const settings = (net && window.parent.WWSettings) || window.WWSettings; // one copy, so changes reach voice chat at once
const myLook = () => (net ? net.myLook() : window.WWLook.saved());
const quality = settings && settings.get().graphics !== 'high' ? 'low' : 'high';
const staged = !!net && new URLSearchParams(location.search).has('stage'); // the circle behind a running game: no walking, no panels
const paint = () => new Promise((r) => setTimeout(r, 30));

function fatal(message) {
  if (staged) window.parent.WWStage.failed();
  $('#status').textContent = message;
  $('#ready').hidden = false;
  $('[data-do=play]').hidden = true;
}

async function boot() {
  panel.classList.add('loading');
  $('[data-quality]').textContent = quality === 'high' ? 'High' : 'Low';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    return fatal('This browser or device cannot show 3D graphics.');
  }
  let sharp = Math.min(window.devicePixelRatio, quality === 'high' ? 1.5 : 1);
  renderer.setPixelRatio(sharp);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 1500);
  const sky = createSky(scene, renderer, quality);
  const ambience = createAmbience(settings.get().sfxVolume);
  const ctx = { scene, quality, staged, colliders: [], lamps: [], seats: [] };

  setBeveled(quality === 'high');
  /** Metal reflects a painted day sky: turn it down after dark. */
  const shine = (night) => { MATERIALS.metal.envMapIntensity = 0.7 - 0.58 * night; materials().metal.envMapIntensity = 0.8 - 0.62 * night; materials().mail.envMapIntensity = 0.6 - 0.48 * night; };
  const parts = [];
  const broken = [];
  const steps = [
    ['Raising the mountains…', './landscape.js'],
    ['Building the village…', './village.js'],
    ['Growing the forest…', './nature.js'],
    ['Hanging the swings…', './seats.js'],
    ['Building the old castle…', './places.js'],
  ];
  for (let i = 0; i < steps.length; i++) {
    const [label, file] = steps[i];
    $('#status').textContent = label;
    $('#bar').style.width = `${10 + i * 17}%`;
    await paint();
    try { parts.push((await import(file)).build(ctx)); }
    catch (e) { console.error(`Could not build ${file}`, e); broken.push(file); }
  }
  $('#status').textContent = 'Lighting the lanterns…';
  $('#bar').style.width = '92%';
  await paint();

  let night = 0;
  // ------------------------------------------------------------ lamps: a few real lights, moved to the nearest lamps
  function createLamps(player) {
    const pool = Array.from({ length: quality === 'high' ? 7 : 3 }, () => {
      const light = new THREE.PointLight(0xffa04d, 0, 16, 1.7);
      scene.add(light);
      return { light, lamp: null, level: 0 };
    });
    const own = new THREE.PointLight(0xffb060, 0, 15, 1.15);
    scene.add(own);
    let nextPick = 0;
    return (dt, t, p) => {
      if (t > nextPick) {
        nextPick = t + 0.35;
        for (const l of ctx.lamps) l.d = (l.x - p.x) ** 2 + (l.y - p.y) ** 2 + (l.z - p.z) ** 2;
        const near = ctx.lamps.filter((l) => l.d < 55 * 55).sort((a, b) => a.d - b.d).slice(0, pool.length);
        for (const s of pool) s.keep = near.includes(s.lamp);
        const waiting = near.filter((l) => !pool.some((s) => s.lamp === l));
        for (const s of pool) if (!s.keep && s.level < 0.05) s.lamp = waiting.shift() || null;
      }
      for (const s of pool) {
        const on = s.lamp && s.keep !== false ? 1 : 0;
        s.level += (on - s.level) * Math.min(1, dt * 5);
        if (!s.lamp) { s.light.intensity = 0; continue; }
        const l = s.lamp;
        s.light.position.set(l.x, l.y, l.z);
        s.light.color.set(l.color || 0xffa04d);
        const flicker = 0.88 + 0.08 * Math.sin(t * 11 + l.x * 7) + 0.06 * Math.sin(t * 23 + l.z * 5);
        s.light.distance = 9 + (l.power || 1) * 5;
        s.light.intensity = s.level * flicker * (l.power || 1) * (4 + 14 * night);
      }
      player.lantern.getWorldPosition(own.position);
      own.intensity = night * 2.4 * (0.94 + 0.06 * Math.sin(t * 9));
    };
  }

  if (staged) {
    const { runCircle } = await import('./circle.js');
    const focus = { position: new THREE.Vector3(), lantern: new THREE.Object3D() };
    window.villageStage = runCircle({ renderer, scene, camera, sky, parts, ambience, quality, sharp, net, focus, updateLamps: createLamps(focus), setNight: (k) => { night = k; shine(k); } });
    return window.parent.WWStage.ready();
  }

  const { createCollision } = await import('./collide.js');
  const { createPlayer } = await import('./player.js');
  const { createOthers } = await import('./others.js');
  const { createSeats } = await import('./seats.js');
  const collision = createCollision(ctx.colliders), seats = createSeats(ctx.seats, collision);
  const player = createPlayer({ scene, camera, dom: canvas, collision, seats, spawn: { x: 1.5 + (Math.random() - 0.5) * 3.5, z: 42 + Math.random() * 6, yaw: 0 }, look: myLook() });
  const others = createOthers({ scene, camera, net, player, seats, quality });
  player.setEnabled(false);

  const updateLamps = createLamps(player);

  // ------------------------------------------------------------ time of day
  const order = Object.keys(TIMES);
  let time = localStorage.getItem('ww_time');
  if (!TIMES[time]) time = 'day';
  function setTime(key) {
    time = key;
    localStorage.setItem('ww_time', key);
    night = TIMES[key].night;
    sky.set(key);
    ambience.setNight(night);
    shine(night);
    parts.forEach((m) => m && m.setNight && m.setNight(night));
    $('[data-time]').textContent = TIMES[key].label;
  }
  const nextTime = () => setTime(order[(order.indexOf(time) + 1) % order.length]);

  // ------------------------------------------------------------ place names
  const lotPlace = (id, name, r) => { const l = LOTS.find((x) => x.id === id); return [name, l.x, l.z, r]; };
  const PLACES = [
    ['Market Square', 0, 0, 12], ['The Falls', FALLS.x + 10, FALLS.z + 20, 26], ['The Lake', LAKE.x, LAKE.z, 36],
    ['Old Bridge', BRIDGE.x, BRIDGE.z, 14], lotPlace('tavern', 'The Tavern', 6), lotPlace('chapel', 'The Chapel', 8), ['The Dark Forest', 115, -5, 32],
    ['Castle Ruins', CASTLE.x, CASTLE.z, CASTLE.r + 4], ['Windmill Meadow', WINDMILL.x, WINDMILL.z, 50], ['The Misty Swamp', SWAMP.x, SWAMP.z, SWAMP.r], ['Eagle Lookout', LOOKOUT.x, LOOKOUT.z, 12],
  ];
  let here = '';
  let placeTimer;
  function updatePlace(p) {
    const found = PLACES.find(([, x, z, r]) => Math.hypot(p.x - x, p.z - z) < r);
    const name = found ? found[0] : '';
    if (name === here) return;
    here = name;
    if (!name) return;
    $('#place').textContent = name;
    $('#place').classList.add('show');
    clearTimeout(placeTimer);
    placeTimer = setTimeout(() => $('#place').classList.remove('show'), 2600);
  }

  // ------------------------------------------------------------ playing and pausing
  let playing = false;
  function play() {
    playing = true;
    panel.hidden = true;
    player.setEnabled(true);
    ambience.start();
    canvas.focus();
    lock();
  }
  function lock() {
    if (!matchMedia('(pointer: fine)').matches || !canvas.requestPointerLock || document.pointerLockElement) return;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* drag to look instead */ }
  }

  // The mouse comes loose while Left Alt is held or the chat is open, without pausing the walk.
  let alt = false, chatting = false, unlocking = false;
  function loosen() {
    player.setFree(alt || chatting);
    if (alt || chatting) {
      if (document.pointerLockElement) { unlocking = true; document.exitPointerLock(); }
    } else if (playing && !unlocking) lock();
  }
  window.villageChat = (open) => {
    chatting = open;
    if (!playing) return;
    if (!open) { window.focus(); canvas.focus(); }
    loosen();
  };
  /** Stuck: back to a free spot beside the middle of the market square, facing it. */
  function rescue() {
    const from = Math.random() * Math.PI * 2;
    for (let i = 0; i < 96; i++) {
      const a = from + i * 0.4, r = 5 + (i % 12) * 0.5, x = Math.sin(a) * r, z = Math.cos(a) * r, y = heightAt(x, z);
      if (collision.blocked(x, z, y) || collision.groundAt(x, z, y) > y + 0.05) continue;
      return player.teleport(x, z, a);
    }
    player.teleport(0, 20, 0); // on the road, just south of the square
  }
  function pause() {
    if (!playing) return;
    playing = false;
    alt = false;
    player.setFree(false);
    player.setEnabled(false);
    ambience.stop();
    panel.hidden = false;
    $('[data-do=play] span').textContent = 'Keep walking';
    if (document.pointerLockElement) document.exitPointerLock();
    $('[data-do=play]').focus();
  }
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) return;
    if (!unlocking) return pause(); // Esc
    unlocking = false;
    if (playing && !alt && !chatting) lock(); // Alt was only tapped
  });
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'AltLeft' || !alt) return;
    e.preventDefault(); // or Windows would move on to the browser's menu
    alt = false;
    loosen();
  });
  window.addEventListener('blur', () => { if (alt) { alt = false; player.setFree(chatting); } });
  canvas.addEventListener('pointerdown', () => { if (chatting && net) net.closeChat(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'AltLeft' && playing) {
      e.preventDefault();
      if (!alt) { alt = true; loosen(); }
      return;
    }
    if (net && net.hotkey && net.hotkey(e)) return e.preventDefault();
    if (e.code === 'Escape' && playing) { if (chatting) net.closeChat(); else pause(); }
    if (e.code === 'KeyT' && !e.repeat && playing) nextTime();
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const what = b.dataset.do;
    if (what === 'play') { if (chatting) net.closeChat(); play(); }
    if (what === 'menu') pause();
    if (what === 'stuck') {
      rescue();
      b.blur();
      if (!playing) { if (chatting) net.closeChat(); play(); } else if (!alt && !chatting) { canvas.focus(); lock(); }
    }
    if (what === 'time') { nextTime(); b.blur(); }
    if (what === 'full') { const d = top.document; Promise.resolve(d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); }
    if (what === 'leave') { if (net) net.closeVillage(); else location.href = '/'; }
    if (what === 'quality' && settings) { settings.set({ graphics: quality === 'high' ? 'low' : 'high' }); location.reload(); }
  });

  // Phones: hide the browser's bars. The whole page goes full screen, so the chat and invites stay visible.
  if (matchMedia('(pointer: coarse)').matches && (net || window.top === window) && top.document.fullscreenEnabled) {
    $('[data-do=full]').hidden = false;
    const show = () => { $('[data-full]').textContent = top.document.fullscreenElement ? 'On' : 'Off'; };
    top.document.addEventListener('fullscreenchange', show);
    window.addEventListener('pagehide', () => top.document.removeEventListener('fullscreenchange', show));
    show();
  }

  // ------------------------------------------------------------ volume
  let quiet; // hear the village for a moment while its slider moves on the pause screen
  document.querySelectorAll('[data-volume]').forEach((input) => {
    const key = input.dataset.volume;
    const show = () => { input.nextElementSibling.textContent = `${Math.round(input.value * 100)}%`; };
    input.value = settings.get()[key];
    show();
    input.addEventListener('input', async () => {
      const v = Number(input.value);
      settings.set({ [key]: v });
      show();
      if (key !== 'sfxVolume') return;
      ambience.setVolume(v);
      if (playing) return;
      clearTimeout(quiet);
      quiet = setTimeout(() => { if (!playing) ambience.stop(); }, 1500);
      await ambience.start();
      ambience.update(t, player.position);
    });
  });

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 78 : 68;
    camera.updateProjectionMatrix();
    if (!playing) draw(0.001);
  }

  // ------------------------------------------------------------ main loop
  let t = 0;
  function draw(dt) {
    t += dt;
    player.update(dt);
    for (const m of parts) if (m && m.update) m.update(dt, t, player.position);
    others.update(dt, t);
    seats.update(dt);
    updateLamps(dt, t, player.position);
    sky.update(t, camera.position);
    ambience.update(t, player.position);
    if (playing) updatePlace(player.position);
    renderer.render(scene, camera);
  }
  setTime(time);
  renderer.shadowMap.autoUpdate = true;
  resize();
  window.addEventListener('resize', resize);
  // Slow device: draw fewer pixels, then drop the shadows, until it runs smoothly.
  let frames = 0, spent = 0;
  function keepSmooth(dt) {
    if (dt > 0.5) return; // a hiccup or a paused tab says nothing about speed
    frames++; spent += dt;
    if (spent < 2.5) return;
    const each = spent / frames;
    frames = spent = 0;
    if (each < 1 / 32) return;
    if (sharp > 0.62) { sharp = Math.max(0.6, sharp * 0.82); renderer.setPixelRatio(sharp); resize(); }
    else if (sky.setShadows) { sky.setShadows(false); sky.setShadows = null; }
  }
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const gap = (now - last) / 1000, dt = Math.min(0.1, gap);
    last = now;
    if (playing) { draw(dt); keepSmooth(gap); }
  });

  panel.classList.remove('loading');
  $('#status').textContent = broken.length ? 'Part of the map could not be loaded. You can still walk around.' : 'Mind the woods after dark.';
  $('.wl-card .progress').hidden = true;
  if (net && net.inRoom()) $('[data-do=leave] span').textContent = 'Back to the room';
  $('#ready').hidden = false;

  // For testing from the browser console.
  window.village = {
    player, others, seats, ctx, renderer, scene, camera, setTime, draw, broken,
    look(x, z, yaw = 0, y, pitch = 0) { player.position.set(x, y ?? heightAt(x, z), z); player.setYaw(yaw, pitch); draw(0.016); },
  };
}

boot().catch((e) => { console.error(e); fatal('The village could not be loaded. Try refreshing the page.'); });
