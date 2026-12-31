// How people die in the village circle: the gallows after a vote, and one short scene for every other cause.
// Poses are written over the living pose, effects come from small shared pools, sounds are made in code.
import * as THREE from '/vendor/three/three.module.js';
import { Batch, xf, isBeveled } from './kit.js';
import { RICH } from './pbr.js';
import { surface } from './surfaces.js';
import { plate, strap, bolt } from './hard.js';
import { stud, OUT } from './trim.js';
import { smooth, lerp } from '../avatar/rig.js';
import { createBlood } from './blood.js';

let createChange = null; // turning into a werewolf; without the file people simply stay people
import('../avatar/wolf.js').then((m) => { createChange = m.createChange; }).catch(() => {});

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rnd = (a = 1) => (Math.random() * 2 - 1) * a, any = (a, b) => a + Math.random() * (b - a);
/** 0 before a, 1 between b and c, 0 after d. */
const bump = (a, b, c, d, t) => smooth(a, b, t) * (1 - smooth(c, d, t));

// ------------------------------------------------------------ poses
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const SLOT = Object.fromEntries(BONES.map((b, i) => [b, i * 3]));
/** pose({ arm: [x, y, z] }) sets both arms, mirrored; armL or armR sets one. */
function pose(o) {
  const a = new Float32Array(BONES.length * 3);
  for (const [n, r] of Object.entries(o)) {
    if (n in SLOT) { a.set(r, SLOT[n]); continue; }
    a.set(r, SLOT[`${n}L`]); a.set([r[0], -(r[1] || 0), -(r[2] || 0)], SLOT[`${n}R`]);
  }
  return a;
}
const DOWN = { arm: [0, 0, -0.2], fore: [-0.2] };
const POSE = {
  stand: pose(DOWN),
  // on the gallows
  bound: pose({ chest: [0.06], neck: [0.25], head: [0.35], arm: [0.5, 0, -0.28], fore: [-0.55, 0, -0.75] }),
  limp: pose({ spine: [-0.03], chest: [0.05], neck: [0.28, 0, 0.26], head: [0.34, 0.1, 0.24], arm: [0.02, 0, -0.27], fore: [-0.1], leg: [-0.05, 0, 0.02], shin: [0.16], foot: [0.75] }),
  howl: pose({ spine: [-0.18], chest: [-0.3], neck: [-0.4], head: [-0.55], arm: [-0.5, 0, 0.75], fore: [-0.9], hand: [-0.3], leg: [-0.3, 0, 0.12], shin: [0.75], foot: [0.5] }),
  // lying
  back: pose({ neck: [0.08, 0.3], head: [0, 0.45], arm: [0.05, 0, 0.55], fore: [-0.25], legL: [-0.1, 0, 0.12], shinL: [0.2], legR: [-0.45, 0, -0.16], shinR: [0.85], foot: [0.5] }),
  face: pose({ neck: [-0.1, 0.5], head: [-0.1, 0.6], armL: [-2.3, 0, 0.5], foreL: [-0.6], armR: [0.1, 0, -0.35], foreR: [-0.4], legL: [0.05, 0, 0.12], shinL: [0.05], legR: [-0.1, 0, -0.25], shinR: [0.25], foot: [1.1] }),
  curled: pose({ spine: [0.3], chest: [0.3], neck: [0.3], head: [0.3], arm: [-0.9, 0, -0.4], fore: [-1.5], legL: [-1.1], shinL: [1.4], legR: [-0.8], shinR: [1.2], foot: [0.5] }),
  stiff: pose({ neck: [-0.1], arm: [0, 0, -0.28], fore: [-0.05], hand: [0.2], foot: [0.1] }),
  // upright
  startle: pose({ spine: [-0.12, 0.2], chest: [-0.12, 0.3], head: [0, 0.6], arm: [-1.0, 0, 0.5], fore: [-1.3], legR: [0.25], shinR: [0.2], legL: [-0.2], shinL: [0.25] }),
  flung: pose({ spine: [-0.35], chest: [-0.3], neck: [-0.3], head: [-0.3], arm: [-1.5, 0, 1.0], fore: [-0.5], legL: [-0.9, 0, 0.2], shinL: [0.6], legR: [0.2, 0, -0.2], shinR: [0.9], foot: [0.4] }),
  throat: pose({ spine: [0.08], chest: [0.08], neck: [-0.15], head: [-0.25], arm: [-0.72, 0, -0.3], fore: [-2.15, 0, -0.25], hand: [-0.2], leg: [-0.12, 0, 0.08], shin: [0.24], foot: [-0.12] }),
  choke: pose({ spine: [0.4, 0.15], chest: [0.3, 0.1], neck: [0.1], head: [0.1, 0.3], arm: [-0.95, 0, -0.35], fore: [-2.05, 0, -0.25], legL: [-0.55, 0, 0.1], shinL: [0.7], footL: [-0.15], legR: [-0.1, 0, -0.1], shinR: [0.6], footR: [0.1] }),
  brace: pose({ spine: [0.12], chest: [0.1], head: [0.15], arm: [-1.5, 0, -0.25], fore: [-1.25, 0, -0.45], legL: [-0.5, 0, 0.1], shinL: [0.55], footL: [-0.05], legR: [0.25, 0, -0.1], shinR: [0.35], footR: [-0.2] }),
  struck: pose({ spine: [-0.3], chest: [-0.25], neck: [0.2], head: [-0.3], arm: [-1.3, 0, 0.8], fore: [-0.7], legL: [-0.6, 0, 0.1], shinL: [0.5], legR: [0.35, 0, -0.1], shinR: [0.5] }),
  kneel: pose({ spine: [0.15], chest: [0.15], neck: [0.25], head: [0.35], arm: [-0.1, 0, -0.1], fore: [-0.35], leg: [-0.1, 0, 0.08], shin: [1.62], foot: [0.9] }),
  oneKnee: pose({ spine: [0.3], chest: [0.25, 0, -0.1], neck: [0.1], head: [0.2], armL: [-0.75, 0, -0.1], foreL: [-0.4], armR: [-0.35, 0, 0.35], foreR: [-1.75, 0, 0.5], legL: [-1.5, 0, 0.1], shinL: [1.5], legR: [0.05, 0, -0.05], shinR: [1.55], footR: [0.8] }),
  side: pose({ spine: [0.25, 0, -0.12], chest: [0.2, 0, -0.12], neck: [0.1], head: [0.2], armL: [-0.3, 0, 0.1], foreL: [-0.6], armR: [-0.3, 0, 0.4], foreR: [-1.8, 0, 0.55], legL: [-0.4, 0, 0.06], shinL: [0.5], legR: [-0.15], shinR: [0.6] }),
  risen: pose({ spine: [-0.15], chest: [-0.25], neck: [-0.2], head: [-0.35], arm: [0.15, 0, 0.45], fore: [-0.25], hand: [0.3], leg: [0.02, 0, 0.03], shin: [0.2], foot: [0.8] }),
  arched: pose({ spine: [-0.4], chest: [-0.45], neck: [-0.4], head: [-0.5], arm: [0.5, 0, 0.45], fore: [-0.3], leg: [0.1, 0, 0.05], shin: [0.45], foot: [0.6] }),
  drained: pose({ spine: [0.4], chest: [0.3], neck: [0.4], head: [0.5], arm: [-0.5, 0, -0.15], fore: [-0.15], leg: [-0.6, 0, 0.08], shin: [1.1], foot: [-0.4] }),
  heart: pose({ chest: [-0.05], neck: [-0.1], head: [-0.22, 0.1], armR: [-0.55, 0, 0.5], foreR: [-1.9, 0, 0.6], armL: [-0.1, 0, -0.1], foreL: [-0.4] }),
  heartKneel: pose({ spine: [0.1], chest: [0.1], neck: [0.2], head: [0.4, 0.1], armR: [-0.55, 0, 0.5], foreR: [-1.9, 0, 0.6], armL: [0, 0, -0.1], foreL: [-0.2], leg: [-0.1, 0, 0.08], shin: [1.62], foot: [0.9] }),
  recoil: pose({ spine: [-0.25], chest: [-0.2, 0.15], neck: [0.1], head: [-0.05, 0.25], arm: [-1.45, 0, 0.05], fore: [-1.4, 0, -0.3], hand: [-0.7], legL: [-0.45, 0, 0.08], shinL: [0.7], legR: [0.2, 0, -0.1], shinR: [0.6] }),
  cry: pose({ spine: [-0.2], chest: [-0.3], neck: [-0.45], head: [-0.6], arm: [0.45, 0, 0.35], fore: [-0.5], hand: [-0.3], leg: [-0.2, 0, 0.1], shin: [0.4], foot: [-0.2] }),
  jolt: pose({ spine: [-0.3], chest: [-0.3, -0.5], neck: [0.3], head: [0.3], armL: [-0.9, 0, 0.6], foreL: [-0.6], armR: [0.6, 0, -0.7], foreR: [-0.6], legL: [-0.4], shinL: [0.4], legR: [0.3], shinR: [0.4] }),
};

/* One scene: `keys` are [time, pose, sideways, forward, up, pitch, yaw, roll]; `rest` is when the body lies still,
   `thud` when it lands. Feet, knees or back are put on the ground by themselves; `up` is added to that. */
const LIE = -Math.PI / 2;
const SCENES = {
  fall: { rest: 1.5, thud: 1.05, keys: [[0, 'stand'], [0.4, 'side'], [1.1, 'back', 0, -0.2, 0, LIE]] },
  wolf: { rest: 2.1, thud: 1.2, keys: [[0, 'stand'], [0.4, 'startle'], [0.52, 'flung', 0, -0.1, 0.1, -0.3], [0.86, 'flung', 0, -0.9, 0.85, -0.9, 3.4, 0.4], [1.2, 'back', 0, -1.5, 0, LIE, TAU]] },
  poison: { rest: 3.1, thud: 2.85, keys: [[0, 'stand'], [0.45, 'throat'], [0.95, 'choke', 0.28, 0.05, 0, 0.05, 0.3, -0.1], [1.45, 'throat', -0.25, -0.05, 0, -0.05, -0.35, 0.12], [1.9, 'choke', 0.05, 0.1, 0, 0.1, 0.1], [2.35, 'kneel'], [2.9, 'curled', 0.3, 0, 0, 0, 0, LIE]] },
  guard: { rest: 3.0, thud: 2.85, keys: [[0, 'stand'], [0.35, 'brace', 0, 0.1], [0.85, 'brace', 0, 0.12], [1.0, 'struck', 0, -0.35, 0, -0.12], [1.55, 'kneel', 0, -0.3], [2.3, 'kneel', 0, -0.3, 0, 0.12], [2.9, 'face', 0, 0.1, 0, -LIE]] },
  ghost: { rest: 3.0, keys: [[0, 'stand'], [0.8, 'risen', 0, 0, 0.1], [1.9, 'risen', 0, 0, 0.9, -0.12, 0.5], [3.7, 'risen', 0, 0, 3.1, -0.2, 1.6]] },
  ghostBeast: { rest: 2.6, thud: 2.55, keys: [[0, 'stand'], [0.8, 'risen', 0, 0, 0.1], [1.9, 'arched', 0, 0, 1.1, -0.4], [2.2, 'arched', 0, 0, 1.1, -0.6], [2.6, 'back', 0, -0.3, 0, LIE]] },
  bite: { rest: 3.2, thud: 3.0, keys: [[0, 'stand'], [0.35, 'startle'], [0.8, 'arched', 0, 0, 0.12, -0.12], [1.7, 'arched', 0, 0, 0.3, -0.2], [2.2, 'drained'], [2.6, 'kneel'], [3.05, 'curled', 0.3, 0, 0, 0, 0, LIE]] },
  wound: { rest: 3.1, thud: 2.9, keys: [[0, 'stand'], [0.35, 'side'], [0.9, 'side', 0.2, 0.1, 0, 0.08, 0.2], [1.5, 'oneKnee', 0.2, 0.1], [2.4, 'oneKnee', 0.2, 0.1, 0, 0.12, 0, 0.06], [2.95, 'curled', -0.1, 0, 0, 0, 0, -LIE]] },
  love: { rest: 3.3, thud: 3.15, keys: [[0, 'stand'], [0.45, 'heart'], [1.2, 'heart', 0, 0, 0, -0.04], [1.8, 'heartKneel'], [2.6, 'heartKneel', 0, 0, 0, 0.1], [3.2, 'curled', 0.3, 0, 0, 0, 0, LIE]] },
  fear: { rest: 2.6, thud: 2.3, keys: [[0, 'stand'], [0.22, 'recoil', 0, -0.35], [1.4, 'recoil', 0, -0.5, 0, -0.08], [1.6, 'stiff', 0, -0.5], [1.8, 'stiff', 0, -0.5, 0, -0.1], [2.3, 'stiff', 0, -0.5, 0, LIE], [2.4, 'stiff', 0, -0.5, 0.05, LIE + 0.05], [2.5, 'stiff', 0, -0.5, 0, LIE]] },
  bond: { rest: 2.6, thud: 2.35, keys: [[0, 'stand'], [0.5, 'cry'], [1.6, 'cry', 0, 0, 0, -0.06], [1.8, 'stand'], [2.4, 'face', 0, 0.1, 0, -LIE]] },
  bomb: { rest: 2.3, thud: 1.5, keys: [[0, 'stand'], [0.4, 'startle'], [0.55, 'flung', 0, -0.2, 0.5, -0.6], [1.0, 'flung', 0, -1.1, 1.7, -3.2, 0.5], [1.5, 'back', 0, -1.9, 0, LIE - TAU, 0.8]] },
  shot: { rest: 2.3, thud: 1.75, keys: [[0, 'stand'], [0.4, 'stand'], [0.5, 'jolt', 0, -0.4, 0, -0.2, -0.4], [1.2, 'struck', 0.15, -0.75, 0, 0, -3.6], [1.8, 'face', 0, -1.1, 0, -LIE, -TAU * 0.75]] },
};
const CHANGE = 1.4, SINK = 0.7; // on the ground: turning into the beast, sinking away
// On the gallows
const DECK = 1, BEAM = 3.95, ON = 1, FALL = 2.2, LIMP = 4.3, EYES = 5, TURN = 5.3, TURNED = 7.8, STILL = 9.3, GAP = 1.2, CORK = 4.5;

// ------------------------------------------------------------ sounds
function createSounds() {
  let ac = null, out = null, noise = null, volume = 0.35, on = false;
  function ready() {
    if (!on || ac) return on;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ac = new AC();
    out = ac.createGain(); out.gain.value = volume; out.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ac.resume().catch(() => {});
    return true;
  }
  /** One short sound through a filter that slides from f0 to f1; its nodes free themselves when it ends. */
  function play(src, at, long, gain, type, f0, f1, q = 1, rise = 0.01) {
    const f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime + at;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + long);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    src.connect(f).connect(g).connect(out);
    src.start(t); src.stop(t + long + 0.05);
  }
  function hiss(at, long, gain, type, f0, f1, q, rise) {
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    play(s, at, long, gain, type, f0, f1, q, rise);
  }
  function tone(at, long, gain, wave, notes, cut = 1200, rise = 0.02, shake = 0) {
    const o = ac.createOscillator(), t = ac.currentTime + at;
    o.type = wave; o.frequency.setValueAtTime(notes[0], t);
    notes.slice(1).forEach((n, i) => o.frequency.exponentialRampToValueAtTime(n, t + long * (i + 1) / (notes.length - 1)));
    if (shake) { const l = ac.createOscillator(), g = ac.createGain(); l.frequency.value = 5.5; g.gain.value = shake; l.connect(g).connect(o.frequency); l.start(t); l.stop(t + long); }
    play(o, at, long, gain, 'lowpass', cut, cut, 1, rise);
  }
  const SOUND = {
    creak() { for (let i = 0; i < 3; i++) tone(i * 0.16 + Math.random() * 0.05, 0.2, 0.22, 'sawtooth', [70 + rnd(8), 105 + rnd(15), 82], 900, 0.05); },
    rumble() { hiss(0, 1.1, 2.2, 'lowpass', 140, 260, 1, 0.3); },
    drop() { hiss(0, 0.12, 0.7, 'lowpass', 1400, 300); tone(0, 0.3, 0.8, 'sine', [120, 45]); hiss(0.26, 0.12, 0.5, 'bandpass', 700, 300, 2); },
    thud() { tone(0, 0.22, 0.6, 'sine', [95, 40]); hiss(0, 0.16, 0.35, 'lowpass', 500, 120); },
    howl() { tone(0, 1.7, 0.5, 'sawtooth', [190, 430, 470, 440, 230], 900, 0.25, 7); tone(0.03, 1.6, 0.16, 'triangle', [285, 640, 700, 650, 340], 1500, 0.3, 9); },
    growl() { tone(0, 0.9, 0.35, 'sawtooth', [62, 85, 55], 420, 0.1, 14); hiss(0, 0.8, 0.12, 'bandpass', 300, 500, 2, 0.2); },
    slash() { for (let i = 0; i < 3; i++) hiss(i * 0.05, 0.2, 0.9, 'bandpass', 3800, 900, 2); },
    gasp() { hiss(0, 0.45, 0.6, 'bandpass', 700, 1700, 3, 0.2); },
    choke() { for (let i = 0; i < 5; i++) tone(i * 0.13, 0.12, 0.3, 'sine', [170 + Math.random() * 120, 330 + Math.random() * 160], 900); },
    clang() { for (const f of [523, 1187, 1911, 2873]) tone(0, 0.9, 0.1, 'triangle', [f, f * 0.995], 6000, 0.004); },
    soul() { for (const f of [392, 466, 587]) tone(rnd(0.05) + 0.06, 2, 0.08, 'sine', [f, f * 1.5], 2000, 0.6, 4); },
    bats() { for (let i = 0; i < 9; i++) { hiss(i * 0.1, 0.07, 0.6, 'bandpass', 900, 500, 1); if (i % 3 === 0) tone(i * 0.1, 0.06, 0.03, 'sine', [4200, 5200], 8000); } },
    beat() { tone(0, 0.16, 0.7, 'sine', [70, 42]); tone(0.2, 0.16, 0.45, 'sine', [62, 40]); },
    chime() { [659, 587, 494, 392].forEach((f, i) => tone(i * 0.24, 0.9, 0.22, 'sine', [f, f], 3000)); },
    crack() { hiss(0, 0.12, 0.35, 'highpass', 2500, 1200); tone(0, 0.5, 0.1, 'triangle', [880, 415], 3000); },
    fright() { tone(0, 1.2, 0.2, 'sawtooth', [620, 890, 700], 1800, 0.06, 40); hiss(0, 1.2, 0.14, 'bandpass', 500, 1800, 4, 0.5); },
    blast() { hiss(0, 1.3, 1, 'lowpass', 2400, 70); tone(0, 0.7, 1, 'sine', [110, 28]); },
    splat() { hiss(0, 0.16, 0.8, 'lowpass', 1500, 180, 3); tone(0, 0.12, 0.35, 'sine', [240, 70]); hiss(0.05, 0.14, 0.3, 'bandpass', 900, 2200, 4); },
    squirt() { hiss(0, 0.32, 0.5, 'bandpass', 1300, 3600, 5, 0.04); tone(0, 0.2, 0.1, 'sine', [420, 900], 2000); },
    squelch() { hiss(0, 0.2, 0.7, 'bandpass', 420, 1300, 7, 0.05); tone(0.02, 0.16, 0.3, 'sine', [130, 260, 90]); },
    pop() { tone(0, 0.09, 0.9, 'sine', [260, 1150], 4000, 0.004); hiss(0.03, 0.12, 0.6, 'lowpass', 3000, 400); },
    boing() { tone(0, 0.6, 0.28, 'triangle', [180, 420, 200, 360, 220, 300], 2200, 0.01, 60); },
    bonk() { tone(0, 0.16, 0.7, 'sine', [430, 210], 1800, 0.003); tone(0, 0.08, 0.2, 'square', [860, 400], 1500, 0.003); },
    clack() { for (const at of [0, 0.05]) tone(at, 0.06, 0.4, 'triangle', [1300 + rnd(300), 700], 4000, 0.003); },
    tick() { tone(0, 0.04, 0.16, 'triangle', [2600 + rnd(500), 1900], 6000, 0.002); },
    slurp() { hiss(0, 0.5, 0.5, 'bandpass', 500, 2600, 8, 0.1); tone(0, 0.5, 0.12, 'sawtooth', [90, 260], 700, 0.1, 40); },
    burp() { tone(0, 0.6, 0.6, 'sawtooth', [95, 72, 110, 60], 520, 0.04, 26); },
    slide() { tone(0, 0.9, 0.2, 'sine', [1250, 260], 3000, 0.04, 14); },
    bang() { hiss(0, 0.3, 0.9, 'lowpass', 5000, 300); tone(0, 0.15, 0.6, 'square', [180, 50]); },
  };
  return {
    play(name) { if (ready()) try { SOUND[name](); } catch { /* a sound is never worth an error */ } },
    allow(yes) {
      on = yes;
      if (ac) (yes ? ac.resume() : ac.suspend()).catch(() => {});
    },
    setVolume(v) { volume = v; if (ac) out.gain.value = v; },
    dispose() { on = false; if (ac) ac.close().catch(() => {}); ac = null; },
  };
}

// ------------------------------------------------------------ effects
/** Soft round particles in one draw call. glow 1 adds light, 0 covers like smoke. */
function createDust(scene, max) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), look = new Float32Array(max * 2);
  const vel = new Float32Array(max * 3), born = new Float32Array(max * 4); // life left, whole life, first size, growth
  const pull = new Float32Array(max), full = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  const put = (n, a, k) => { const b = new THREE.BufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; };
  const attrs = [put('position', pos, 3), put('tint', col, 4), put('look', look, 2)];
  const m = new THREE.ShaderMaterial({
    uniforms: { px: { value: 500 }, shade: { value: 1 } }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec4 tint; attribute vec2 look; uniform float px; varying vec4 c; varying float glow; void main(){ c = tint; glow = look.y; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(look.x * px * projectionMatrix[1][1] / max(0.2, -p.z), px * 1.6); }',
    fragmentShader: 'uniform float shade; varying vec4 c; varying float glow; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = c.a * pow(max(0.0, 1.0 - d), mix(1.1, 1.8, glow)); gl_FragColor = vec4(c.rgb * a * mix(shade, 1.0, glow), a * (1.0 - glow)); }',
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false; points.visible = false; points.renderOrder = 5;
  scene.add(points);
  let next = 0, alive = 0;
  const c = new THREE.Color();
  return {
    emit(x, y, z, vx, vy, vz, life, size, grow, color, alpha, glow = 0, gravity = 0) {
      const i = next; next = (next + 1) % max;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      c.setHex(color, THREE.LinearSRGBColorSpace); // the shader writes screen colours
      col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b;
      born[i * 4] = born[i * 4 + 1] = life; born[i * 4 + 2] = size; born[i * 4 + 3] = grow;
      full[i] = alpha; look[i * 2 + 1] = glow; pull[i] = gravity;
      alive = 1;
    },
    update(dt, px, shade) {
      points.visible = !!alive;
      if (!alive) return;
      alive = 0;
      m.uniforms.px.value = px; m.uniforms.shade.value = shade;
      const slow = Math.exp(-dt * 1.4);
      for (let i = 0; i < max; i++) {
        const left = born[i * 4];
        if (left <= 0) { col[i * 4 + 3] = 0; look[i * 2] = 0; continue; }
        born[i * 4] = left - dt; alive++;
        const k = 1 - left / born[i * 4 + 1], j = i * 3;
        vel[j + 1] -= pull[i] * dt;
        for (let n = 0; n < 3; n++) { vel[j + n] *= slow; pos[j + n] += vel[j + n] * dt; }
        if (pull[i] > 0 && pos[j + 1] < 0.03) pos[j + 1] = 0.03;
        col[i * 4 + 3] = full[i] * Math.min(1, k * 9) * (1 - k);
        look[i * 2] = born[i * 4 + 2] + born[i * 4 + 3] * k;
      }
      for (const a of attrs) a.needsUpdate = true;
    },
  };
}

const shape = (pts, bend) => {
  const s = new THREE.Shape();
  s.moveTo(pts[0], pts[1]);
  if (bend) s.splineThru(pts.slice(2).reduce((l, _, i, a) => (i % 2 ? l : [...l, new THREE.Vector2(a[i], a[i + 1])]), []));
  else for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]);
  return s;
};
const SHAPES = {
  // a wolf in full leap, about two metres long, towards +x
  beast: () => new THREE.ShapeGeometry(shape([1.12, 0.3, 0.98, 0.42, 0.84, 0.47, 0.76, 0.66, 0.69, 0.49, 0.6, 0.62, 0.55, 0.45, 0.3, 0.36, 0, 0.33, -0.35, 0.3, -0.62, 0.22, -0.9, 0.36, -1.25, 0.38, -1.0, 0.24, -0.78, 0.08, -0.95, -0.2, -1.3, -0.42, -1.22, -0.5, -0.82, -0.32, -0.6, -0.08, -0.3, -0.02, 0.1, -0.06, 0.4, -0.05, 0.75, -0.3, 1.12, -0.26, 1.14, -0.17, 0.82, -0.16, 0.62, 0.08, 0.7, 0.2, 0.9, 0.2, 1.08, 0.2])),
  slash: () => new THREE.ShapeGeometry([-0.2, 0, 0.2].map((o) => shape([-0.42 + o, 0.5, -0.1 + o, 0.12, 0.05 + o, -0.14, 0.24 + o, -0.52, 0.1 + o, -0.12, -0.04 + o, 0.14]))),
  ring: () => new THREE.RingGeometry(0.82, 1, 40).rotateX(LIE),
  shield: () => { const s = shape([0, 0.55, 0.42, 0.42, 0.4, -0.05, 0, -0.6, -0.4, -0.05, -0.42, 0.42]), h = shape([0, 0.47, 0.35, 0.36, 0.33, -0.03, 0, -0.5, -0.33, -0.03, -0.35, 0.36]); s.holes.push(h); return new THREE.ShapeGeometry([s, shape([-0.04, 0.38, 0.04, 0.38, 0.04, -0.36, -0.04, -0.36]), shape([-0.26, 0.16, 0.26, 0.16, 0.26, 0.08, -0.26, 0.08])]); },
  half: (x = -1) => { // one half of a broken heart
    const s = new THREE.Shape();
    s.moveTo(0, 0.14); s.bezierCurveTo(0.06 * x, 0.3, 0.34 * x, 0.3, 0.33 * x, 0.06); s.bezierCurveTo(0.32 * x, -0.12, 0.12 * x, -0.24, 0, -0.36);
    for (const [x, y] of [[0.05, -0.22], [-0.05, -0.12], [0.05, 0], [-0.04, 0.07]]) s.lineTo(x, y);
    return new THREE.ShapeGeometry(s, 8);
  },
  other: () => SHAPES.half(1),
  bat: () => new THREE.ShapeGeometry(shape([0, 0.05, 0.05, 0.1, 0.07, 0.03, 0.2, 0.12, 0.36, 0.05, 0.27, 0, 0.22, -0.06, 0.13, -0.02, 0, -0.09, -0.13, -0.02, -0.22, -0.06, -0.27, 0, -0.36, 0.05, -0.2, 0.12, -0.07, 0.03, -0.05, 0.1])),
  eye: () => new THREE.SphereGeometry(1, 8, 6),
};

export function createDeaths({ scene, camera, low, people }) {
  const calm = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  const sounds = createSounds(), dust = createDust(scene, low ? 160 : 420), much = low ? 0.45 : 1;
  const blood = createBlood({ scene, camera, low, calm, play: (n) => sounds.play(n) });
  const light = new THREE.PointLight(0xffb070, 0, 14, 1.4); // always there, so no shader is ever rebuilt
  scene.add(light);
  const live = new Set(); // people in a scene
  const free = {}, parts = {}, ghosts = [];
  const mix = new Float32Array(BONES.length * 3), root = new Float32Array(6);
  const v = new THREE.Vector3(), o = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), e = new THREE.Euler();
  const side = new THREE.Vector3(), eyePos = new THREE.Vector3(), eyeTurn = new THREE.Quaternion();
  let gallows = null, stage = null, push = 0, dim = 0, flash = 0, zoom = 0, seat = 0;
  const watch = new THREE.Vector3(), centre = new THREE.Vector3();

  // ---- borrowed effect meshes
  function take(s, kind, color, add) {
    let m = (free[kind] = free[kind] || []).pop();
    if (!m) {
      parts[kind] = parts[kind] || SHAPES[kind]();
      m = new THREE.Mesh(parts[kind], new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      m.userData.kind = kind; m.renderOrder = 4;
      scene.add(m);
    }
    m.material.color.setHex(color); m.material.opacity = 0;
    m.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    m.visible = false; m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    s.fx.push(m);
    return m;
  }
  const show = (m, a) => { m.material.opacity = a; m.visible = a > 0.01; };
  function giveBack(s) { for (const m of s.fx) { m.visible = false; free[m.userData.kind].push(m); } s.fx.length = 0; }

  // ---- a pale see-through look: the person's meshes wear our material for a while
  function haunt(s, a) {
    if (!s.pale) {
      s.pale = ghosts.pop() || new THREE.MeshBasicMaterial({ color: 0xa8d4ee, transparent: true, depthWrite: true, toneMapped: false, fog: false });
      s.worn = [];
      s.p.avatar.root.traverse((x) => { if (x.isMesh) { s.worn.push(x, x.material, x.castShadow); x.material = s.pale; x.castShadow = false; } });
    }
    s.pale.opacity = a;
  }
  function unhaunt(s) {
    if (!s.pale) return;
    for (let i = 0; i < s.worn.length; i += 3) { s.worn[i].material = s.worn[i + 1]; s.worn[i].castShadow = s.worn[i + 2]; }
    ghosts.push(s.pale); s.pale = s.worn = null;
  }

  // ---- small helpers for scenes
  function puff(x, y, z, n, spread, color, size, up = 0.4, life = 1.4, alpha = 0.5) {
    for (let i = Math.ceil(n * much); i > 0; i--) dust.emit(x + rnd(spread), y + Math.random() * 0.2, z + rnd(spread), rnd(0.6), up * (0.4 + Math.random()), rnd(0.6), life * (0.7 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.5), size, color, alpha);
  }
  function sparks(at, n, speed, color, size = 0.09, life = 0.7) {
    for (let i = Math.ceil(n * much); i > 0; i--) dust.emit(at.x, at.y, at.z, rnd(speed), rnd(speed * 0.7) + speed * 0.4, rnd(speed), life * (0.5 + Math.random()), size, 0, color, 1, 1, 5);
  }
  /** Something that keeps streaming out: how many this frame. */
  const flow = (s, dt, rate) => { s.owed += dt * rate * much; const n = Math.floor(s.owed); s.owed -= n; return n; };

  /** Blend the bones from the living pose (or between two keys) into place. */
  function wear(p, k) {
    const bones = p.avatar.bones;
    for (let i = 0; i < BONES.length; i++) {
      const r = bones[BONES[i]].rotation, j = i * 3;
      r.set(lerp(r.x, mix[j], k), lerp(r.y, mix[j + 1], k), lerp(r.z, mix[j + 2], k));
    }
  }
  const between = (a, b, k) => { for (let i = 0; i < mix.length; i++) mix[i] = lerp(a[i], b[i], k); };
  const add = (bone, x, y = 0, z = 0) => { const j = SLOT[bone]; mix[j] += x; mix[j + 1] += y; mix[j + 2] += z; };
  function shiver(t, a) { for (let i = 0; i < BONES.length; i++) { mix[i * 3] += Math.sin(t * 41 + i * 2.3) * a; mix[i * 3 + 2] += Math.sin(t * 47 + i * 1.7) * a * 0.7; } }

  // how far the skin reaches below each joint
  const TOUCH = [['footL', 0.085], ['footR', 0.085], ['shinL', 0.06], ['shinR', 0.06], ['hips', 0.12], ['chest', 0.12], ['head', 0.1], ['handL', 0.04], ['handR', 0.04], ['foreL', 0.045], ['foreR', 0.045]];
  /** Height that puts the lowest part of the body on the ground; the root must stand at y 0 with fresh matrices. */
  function lowest(b, big) {
    let y = 9;
    for (const [n, r] of TOUCH) y = Math.min(y, b[n].matrixWorld.elements[13] - r * big);
    for (const n of ['footL', 'footR']) y = Math.min(y, v.set(0, -0.07, 0.17).applyMatrix4(b[n].matrixWorld).y);
    return y;
  }
  /** The same for a body that is k of the way to a wolf. */
  function ground(s, k) {
    const y = lowest(s.p.avatar.bones, 1);
    return -(k > 0 && s.change ? lerp(y, lowest(s.change.wolf.bones, 1.3), smooth(0.24, 0.84, k)) : y);
  }

  function change(s, k) {
    if (!s.change && s.beast && createChange) {
      unhaunt(s);
      s.change = createChange(s.p.avatar, { low }); // built at the start, so the change itself is smooth
    }
    if (!s.change) return;
    s.change.set(clamp(k));
    s.change.wolf.root.updateMatrixWorld(true);
  }
  /** Two burning eyes on the head, before the wolf brings its own. */
  function eyes(s, a, color = 0xffc23a) {
    if (!s.eyes) s.eyes = [take(s, 'eye', color, true), take(s, 'eye', color, true)];
    const head = s.p.avatar.bones.head;
    s.eyes.forEach((m, i) => { m.position.set(i ? 0.031 : -0.031, 0.09, 0.097).applyMatrix4(head.matrixWorld); m.scale.setScalar(0.016); show(m, a); });
    if (a > 0.3 && Math.random() < 0.3) dust.emit(s.eyes[0].position.x, s.eyes[0].position.y, s.eyes[0].position.z, 0, 0.1, 0, 0.3, 0.16, 0, color, a * 0.5, 1);
  }

  // ---- bodies that come apart
  const LIMBS = { wolf: ['armR', 'legL'], poison: ['head'], bond: ['head'], bomb: ['head', 'armL', 'armR', 'legL', 'legR'], vote: ['head'] };
  const spot = new THREE.Vector3(), way = new THREE.Vector3(), turnQ = new THREE.Quaternion();
  const joint = (p, n, out = spot) => out.setFromMatrixPosition(p.avatar.bones[n].matrixWorld);
  /** A direction seen from one of the bones, in the world. */
  const facing = (p, n, x, y, z) => way.set(x, y, z).applyQuaternion(p.avatar.bones[n].getWorldQuaternion(turnQ));
  /** A point on the body, in metres from a joint. */
  const onBody = (p, n, x, y, z) => spot.set(x, y, z).applyMatrix4(p.avatar.bones[n].matrixWorld);

  function prepare(p, s) {
    s.parts = {}; s.stumps = []; s.size = {}; s.thin = 1; s.neckOut = 0; s.bones = p.avatar.bones;
    s.rest = {}; for (const n of ['head', 'armL', 'armR', 'legL', 'legR']) s.rest[n] = s.bones[n].scale.clone();
    s.headAt = s.bones.head.position.clone();
    for (const n of LIMBS[s.cause] || []) {
      const x = s.parts[n] = blood.sever(p.avatar, n);
      if (x) { x.group.scale.setScalar(1e-4); x.group.position.set(p.x, 1, p.z); scene.add(x.group); } // drawn now, unseen, so the cut does not stutter
    }
  }
  /** Sizes of the parts this frame; k 0..1 is how far it has become a wolf, which grows everything back. */
  function deform(p, s, k) {
    for (const n of Object.keys(s.size)) s.bones[n].scale.copy(s.rest[n]).multiplyScalar(s.size[n]);
    s.bones.head.position.copy(s.headAt); s.bones.head.position.y += s.neckOut * (1 - smooth(0, 0.2, k));
    const w = lerp(s.thin, 1, smooth(0, 0.3, k));
    p.avatar.root.scale.set(w, 1, w);
  }
  function mend(p, s) {
    if (!s.rest) return;
    for (const n of Object.keys(s.rest)) s.bones[n].scale.copy(s.rest[n]);
    s.bones.head.position.copy(s.headAt);
    p.avatar.root.scale.set(1, 1, 1);
    for (const x of s.stumps) x.o.removeFromParent();
    if (s.stalks) s.stalks.forEach((x) => x.removeFromParent());
    for (const x of Object.values(s.parts)) if (x) { x.group.removeFromParent(); x.free(); } // what never flew
  }
  /** Off it comes. */
  function cut(p, s, n, vx, vy, vz, more) {
    if (s.size[n] === 0.001) return;
    const bone = s.bones[n], part = s.parts[n];
    if (part) {
      bone.matrixWorld.decompose(part.group.position, part.group.quaternion, part.group.scale);
      part.group.position.copy(v.copy(part.middle).applyMatrix4(bone.matrixWorld));
      blood.gib(part, null, vx, vy, vz, more);
      s.parts[n] = null;
    }
    s.size[n] = 0.001;
    const o = blood.stump(n, 1); scene.add(o); s.stumps.push({ o, n });
    blood.burst(joint(p, n), 26, 2.6);
    sounds.play('squelch');
  }
  function holdStumps(p, s, k) {
    for (const x of s.stumps) {
      x.o.visible = k < 0.24 && p.avatar.root.visible;
      joint(p, x.n, x.o.position); s.bones[x.n].getWorldQuaternion(x.o.quaternion); x.o.scale.setScalar(p.avatar.look.height);
    }
  }
  /** Blood out of a cut, in heartbeats. */
  function spurt(p, n, dt, t, speed, rate = 110) {
    const k = Math.max(0.12, Math.sin(t * 13)), to = { head: [0, 1, 0], armR: [-0.8, 0.3, 0.3], armL: [0.8, 0.3, 0.3], legL: [0.1, -1, 0.3], legR: [-0.1, -1, 0.3] }[n];
    joint(p, n); facing(p, n === 'head' ? 'neck' : n[0] === 'l' ? 'hips' : 'chest', ...to).multiplyScalar(speed * k);
    blood.jet(spot, way, dt, rate * k, 0.35);
  }

  // ------------------------------------------------------------ the gallows
  function buildGallows() {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 64;
    g.fillStyle = '#6d5846'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${i % 3 ? '30,18,10' : '190,150,110'},${0.1 + Math.random() * 0.22})`; g.fillRect(0, Math.random() * 64, 64, 0.6 + Math.random() * 1.8); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const wood = new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), hemp = new THREE.MeshStandardMaterial({ color: 0xb59a68, roughness: 1 });
    if (RICH) { // the village's wood, one plank per beam, grain along it
      const s = surface('wood'), lay = (t) => { t = t.clone(); t.matrixAutoUpdate = false; t.matrix.set(0, 1 / 6, 0, 1, 0, 0, 0, 0, 1); return t; }, orm = lay(s.aoMap);
      wood.setValues({ color: 0x977a61, map: lay(s.map), normalMap: lay(s.normalMap), aoMap: orm, roughnessMap: orm, roughness: 1 });
    }
    const box = new THREE.BoxGeometry(1, 1, 1), group = new THREE.Group(), frame = new THREE.InstancedMesh(box, wood, 48);
    const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
    frame.castShadow = frame.receiveShadow = true; frame.frustumCulled = false;
    group.add(frame);
    const cord = new THREE.CylinderGeometry(0.02, 0.02, 1, 6).translate(0, 0.5, 0), loop = new THREE.TorusGeometry(0.1, 0.02, 6, 16).rotateX(LIE), knot = new THREE.CylinderGeometry(0.032, 0.036, 0.2, 7);
    const leaf = new THREE.BoxGeometry(0.8, 0.06, 0.8).translate(0, 0, 0.4);
    const slots = [0, 1, 2].map(() => ({ x: 0, trap: mesh(leaf, wood), rope: mesh(cord, hemp), loop: mesh(loop, hemp), knot: mesh(knot, hemp) }));
    scene.add(group);
    return { group, frame, slots };
  }
  /** High: iron straps, bolts and stair cheeks for n people, on a platform w wide. */
  function ironwork(b, n, w) {
    const iron = 0x3c3c44, head = bolt(0.024), H = w / 2;
    const put = (g, x, y, z, out) => b.add('metal', g, xf(x, y, z, ...OUT[out]), iron);
    for (const s of [-1, 1]) {
      b.box('metal', 0.224, 0.26, 0.264, xf(s * H, BEAM, 0), iron); // shoe where post and beam meet
      b.box('metal', 0.224, 0.06, 0.224, xf(s * H, DECK + 0.05, 0), iron);
      const [bx, by] = [s * (H - 0.4), BEAM - 0.42], c = Math.cos(0.8) * 0.45, t = Math.sin(0.8) * 0.45;
      for (const f of ['z', '-z']) {
        const q = f === 'z' ? 1 : -1;
        put(head, s * H, BEAM + 0.07, q * 0.132, f); put(head, s * H, BEAM - 0.07, q * 0.132, f);
        put(head, bx - s * t, by + c, q * 0.06, f); put(head, bx + s * t, by - c, q * 0.06, f); // both ends of the brace
      }
      for (const z of [-0.72, 0.72]) b.box('stone', 0.28, 0.12, 0.28, xf(s * (H - 0.1), 0.04, z), 0x716d66);
      const z = s * 0.4; // cheeks that carry the steps
      b.add('wood', plate([[0.02, DECK - 0.3], [0.02, DECK - 0.14], [1.06, 0.13], [1.06, 0], [0.9, 0]], 0.07, 0.01), xf(H, 0, z), 0x6a6058);
      for (let k = 0; k < 4; k++) put(stud(0.018), H + 0.14 + k * 0.26, DECK - 0.22 - k * 0.24, s * 0.436, s > 0 ? 'z' : '-z');
    }
    for (let k = 0; k <= n * 4; k++) { const x = (k / (n * 4) - 0.5) * (w - 0.3); for (const z of [-0.68, 0.68]) b.add('metal', stud(0.016), xf(x, DECK, z), iron); put(stud(0.016), x, DECK - 0.12, 0.82, 'z'); }
    for (let k = 0; k < n; k++) { // ring plate for each rope
      const x = (k - (n - 1) / 2) * GAP;
      b.box('metal', 0.14, 0.236, 0.256, xf(x, BEAM, 0), iron);
      put(head, x, BEAM, 0.128, 'z');
      b.add('metal', new THREE.TorusGeometry(0.045, 0.012, 6, 12), xf(x, BEAM - 0.15, 0), 0x55555e);
    }
  }
  /** High: the trapdoor in planks, with ledges below and strap hinges on top. Same size and hinge line as the plain one. */
  function dressTrap(trap) {
    if (trap.userData.dressed) return;
    trap.userData.dressed = true;
    const b = new Batch(), iron = 0x3c3c44;
    for (let i = 0; i < 4; i++) b.box('wood', 0.19, 0.06, 0.79, xf(-0.3 + i * 0.2, 0, 0.4), i % 2 ? 0x8a7460 : 0x7c6854, 0.008);
    for (const z of [0.16, 0.64]) b.box('wood', 0.74, 0.04, 0.1, xf(0, -0.048, z), 0x5e4e40, 0.008);
    for (const x of [-0.2, 0.2]) {
      b.add('metal', strap(0.62, 0.07, 0.01), xf(x, 0.034, 0.01, -Math.PI / 2, 0, -Math.PI / 2), iron);
      b.cyl('metal', 0.018, 0.018, 0.11, xf(x, 0.03, 0, 0, 0, Math.PI / 2), iron, 6, 0);
      for (const z of [0.1, 0.25, 0.4]) b.add('metal', stud(0.013), xf(x, 0.039, z), iron);
    }
    const [wood, metal] = b.build().children;
    trap.geometry = wood.geometry; trap.material = wood.material;
    trap.add(metal);
  }
  function layGallows(n) {
    const { frame, slots } = gallows, w = n * GAP + 0.9, tint = new THREE.Color(), b = isBeveled() ? new Batch() : null;
    let i = 0;
    const plank = (sx, sy, sz, x, y, z, rz = 0, rx = 0) => {
      if (b) return b.box('wood', sx, sy, sz, xf(x, y, z, rx, 0, rz), tint.setHex(0x8a7460).multiplyScalar(0.62 + Math.random() * 0.38).getHex(), 0.012);
      m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, 0, rz)), o.set(sx, sy, sz));
      frame.setMatrixAt(i, m4); frame.setColorAt(i++, tint.setScalar(0.62 + Math.random() * 0.38));
    };
    for (const s of [-1, 1]) {
      plank(0.2, BEAM + 0.3, 0.2, s * w / 2, (BEAM + 0.3) / 2, 0);
      plank(0.12, 1.15, 0.12, s * (w / 2 - 0.4), BEAM - 0.42, 0, s * 0.8);
      for (const z of [-0.72, 0.72]) plank(0.16, DECK, 0.16, s * (w / 2 - 0.1), DECK / 2 - 0.05, z);
      plank(0.08, 0.1, 1.7, s * (w / 2 - 0.1), 0.45, 0, 0, s * 0.45);
    }
    plank(w + 0.7, 0.22, 0.24, 0, BEAM, 0);
    for (const z of [-0.68, -0.5, 0.5, 0.68]) plank(w, 0.08, 0.17, 0, DECK - 0.04, z);
    plank(w, 0.14, 0.06, 0, DECK - 0.12, 0.79);
    for (let k = 0; k <= n; k++) { // boards between the trapdoors
      const end = k === 0 || k === n, bw = end ? (w - n * GAP) / 2 + (GAP - 0.8) / 2 : GAP - 0.8;
      plank(bw, 0.08, 0.84, k === 0 ? -w / 2 + bw / 2 : k === n ? w / 2 - bw / 2 : (k - n / 2) * GAP, DECK - 0.04, 0);
    }
    for (let k = 0; k < 4; k++) plank(0.26, 0.07, 0.8, w / 2 + 0.14 + k * 0.26, DECK - 0.2 - k * 0.24, 0);
    if (b) { // one merged gallows instead of the instances
      if (gallows.hard) { gallows.group.remove(gallows.hard); gallows.hard.children.forEach((m) => m.geometry.dispose()); }
      ironwork(b, n, w);
      gallows.group.add(gallows.hard = b.build());
      slots.forEach((s) => dressTrap(s.trap));
    }
    frame.visible = !b;
    frame.count = i;
    if (!b) frame.instanceMatrix.needsUpdate = frame.instanceColor.needsUpdate = true;
    slots.forEach((s, k) => { s.trap.visible = s.rope.visible = s.loop.visible = s.knot.visible = k < n; s.x = (k - (n - 1) / 2) * GAP; });
    return w;
  }
  function raise(list, mine) {
    if (!gallows) gallows = buildGallows();
    const width = layGallows(list.length), g = gallows.group;
    g.position.set(-Math.sin(mine) * 2.35, -6, -Math.cos(mine) * 2.35);
    g.rotation.y = mine;
    g.visible = true;
    stage = { t: 0, was: 0, mine, width, list, owed: 0, rate: 1, end: 6.6, still: false };
  }
  /** Timing shared by everyone on the gallows. */
  function runStage(dt, R) {
    const g = stage, at = (x) => g.was < x && g.t >= x;
    g.was = g.t; g.t += dt * g.rate;
    const t = g.t;
    if (!g.list.some((p) => live.has(p))) g.end = Math.min(g.end, t); // all stood up again
    else if (t < EYES) g.end = createChange && g.list.some((p) => p.scene && p.scene.beast) ? 10.4 : 6.6;
    const away = clamp((t - g.end) / 1), up = smooth(0, 0.95, t), group = gallows.group;
    group.position.y = (up - 1) * (BEAM + 0.8) - away * away * (BEAM + 0.8);
    if (at(0.02)) sounds.play('rumble');
    if (at(FALL)) sounds.play('drop');
    if (at(1.3) || at(3) || at(3.9) || at(5) || at(6.1) || at(7.4) || at(8.7) || at(9.8)) sounds.play('creak');
    if (at(g.end)) sounds.play('rumble');
    for (let i = flow(g, dt, t < 1.2 || away > 0 ? 110 : 14); i > 0; i--) { // fog round the foot of it
      v.set(rnd(g.width / 2 + 0.6), 0.1 + Math.random() * 0.25, rnd(1.1)); group.localToWorld(v); v.y = 0.15 + Math.random() * 0.3;
      dust.emit(v.x, v.y, v.z, rnd(0.4), 0.12 + (t < 1.2 || away > 0 ? Math.random() * 1.2 : 0), rnd(0.4), 1.6 + Math.random(), 1.1, 1.2, 0x8d93a6, 0.42);
    }
    const trap = clamp((t - FALL) / 0.22), swing = trap < 1 ? trap * trap * 1.5 : 1.5 + Math.sin((t - FALL) * 9) * 0.25 * Math.exp(-(t - FALL) * 2.2);
    for (const s of gallows.slots) { s.trap.position.set(s.x, DECK - 0.04, -0.4); s.trap.rotation.x = swing; }
    // the camera comes nearer, above the viewer's own head, and goes back
    push = calm.matches ? 0 : bump(0.2, 1.9, g.end, g.end + 1.5, t);
    dim = Math.max(dim, bump(0, 1.2, g.end + 0.2, g.end + 1.4, t) * 0.5);
    const tan = Math.tan(camera.fov * Math.PI / 360), far = Math.max(3.1, 2.15 / tan, (g.width / 2 + 0.45) / (tan * camera.aspect));
    const r = Math.min(R - 0.2, far - 2.35);
    eyePos.set(Math.sin(g.mine) * r + Math.cos(g.mine) * far * 0.24, 2.85, Math.cos(g.mine) * r - Math.sin(g.mine) * far * 0.24);
    v.set(-Math.sin(g.mine) * 2.35, 2.32, -Math.cos(g.mine) * 2.35);
    eyeTurn.setFromRotationMatrix(m4.lookAt(eyePos, v, UP));
    light.color.setHex(0xffb887);
    light.position.set(-Math.sin(g.mine) * 0.2 + Math.cos(g.mine) * 1.2, 3.1, -Math.cos(g.mine) * 0.2 - Math.sin(g.mine) * 1.2);
    light.intensity = bump(0.6, 1.6, g.end, g.end + 1, t) * 20 * (0.93 + 0.07 * Math.sin(t * 13));
    if (t > g.end + 1.5) { group.visible = false; stage = null; push = 0; }
  }

  function hang(p, s, dt) {
    const g = stage, t = g.t, slot = gallows.slots[s.slot], group = gallows.group, avatar = p.avatar, at = (x) => g.was < x && t >= x;
    if (t >= g.end + 1) return true;
    if (!s.parts) prepare(p, s);
    const body = avatar.root, H = avatar.look.height;
    if (t < ON) { // the fog takes them from their place
      if (at(0.55)) { puff(p.x, 0.3, p.z, 22, 0.35, 0x85868c, 0.9, 1.6, 1.1, 0.7); sounds.play('gasp'); }
      between(POSE.stand, POSE.bound, smooth(0.2, 0.7, t));
      wear(p, smooth(0, 0.3, t));
      if (t > s.slot * 0.2) change(s, 0);
      body.position.set(p.x, -smooth(0.6, 0.95, t) * 2.2, p.z);
      body.rotation.set(0, p.turn, 0);
      body.updateMatrixWorld(true);
      slot.loop.visible = slot.knot.visible = slot.rope.visible = false;
      s.top.set(p.x, 0, p.z); s.top.y = 1.9 * H * (1 - smooth(0.6, 0.95, t));
      return false;
    }
    slot.loop.visible = slot.knot.visible = slot.rope.visible = true;
    const beast = s.beast && !!createChange, k = beast ? smooth(TURN, TURNED, t) : 0;
    if (!beast && t > EYES) s.beast = false; // too late now
    const gone = t - FALL, limp = smooth(3.4, LIMP, t), jerk = beast ? bump(TURN, TURN + 0.3, TURNED - 0.2, TURNED + 0.2, t) : 0, cry = beast ? bump(TURNED, TURNED + 0.35, 8.8, STILL, t) : 0;
    between(POSE.bound, POSE.limp, limp);
    if (gone > 0.2) { // kicking, weaker and weaker
      const kick = (1 - limp) * smooth(0.2, 0.5, gone), a = Math.sin(t * 13), b = Math.sin(t * 11 + 1.5);
      add('legL', -0.35 * kick + a * 0.5 * kick); add('shinL', 0.6 * kick - b * 0.5 * kick); add('legR', -0.35 * kick - a * 0.5 * kick); add('shinR', 0.6 * kick + b * 0.5 * kick);
      add('spine', b * 0.08 * kick, a * 0.12 * kick); add('head', -0.5 * kick, 0, a * 0.1 * kick);
    }
    if (beast) {
      if (at(EYES)) sounds.play('gasp');
      if (at(TURN) || at(TURN + 1.2)) sounds.play('growl');
      if (at(TURNED + 0.1)) sounds.play('howl');
      const wake = bump(EYES, EYES + 0.08, TURNED, STILL, t);
      add('neck', -0.25 * wake, 0, -0.2 * wake); add('head', -0.4 * wake, 0, -0.2 * wake);
      if (jerk > 0) {
        const a = Math.sin(t * 17), b = Math.sin(t * 9.3), c = Math.sin(t * 23);
        add('spine', -0.2 * jerk + b * 0.22 * jerk, a * 0.25 * jerk); add('chest', -0.15 * jerk, b * 0.3 * jerk);
        add('armL', -0.4 * jerk + a * 0.3 * jerk, 0, 0.6 * jerk + c * 0.2 * jerk); add('armR', -0.4 * jerk - b * 0.3 * jerk, 0, -0.6 * jerk + a * 0.2 * jerk);
        add('foreL', -0.8 * jerk); add('foreR', -0.8 * jerk);
        add('legL', -0.4 * jerk + b * 0.4 * jerk); add('shinL', 0.6 * jerk); add('legR', -0.4 * jerk - b * 0.4 * jerk); add('shinR', 0.6 * jerk);
        for (let i = flow(s, dt, 26); i > 0; i--) dust.emit(s.mid.x + rnd(0.35), s.mid.y + rnd(0.7), s.mid.z + rnd(0.3), rnd(0.4), 0.3, rnd(0.4), 1, 0.5, 0.6, 0x15131c, 0.55);
      }
      if (cry > 0) { for (let i = 0; i < mix.length; i++) mix[i] = lerp(mix[i], POSE.howl[i], cry); add('chest', 0, Math.sin(t * 12) * 0.2 * cry); add('legL', Math.sin(t * 15) * 0.35 * cry); add('legR', -Math.sin(t * 14) * 0.35 * cry); }
    }
    wear(p, 1);
    // hang the neck from the end of the rope
    const still = Math.exp(-Math.max(0, gone) * 0.28), wild = jerk * 0.09 + cry * 0.12, move = gone > 0.25 ? 1 : 0;
    const swingX = move * ((0.03 + 0.1 * still) * Math.sin(gone * 2.5 + s.slot) + Math.sin(t * 7.3) * wild), swingZ = move * ((0.02 + 0.05 * still) * Math.sin(gone * 2.1 + 1) + Math.sin(t * 6.1) * wild * 0.7);
    const twist = move * (Math.sin(gone * 0.8 + s.slot * 2) * 0.22 * smooth(0.3, 2, gone) + Math.sin(t * 5) * (jerk + cry) * 0.35);
    body.position.set(0, 0, 0);
    body.rotation.set(-swingZ, g.mine + twist, swingX, 'YXZ');
    body.updateMatrixWorld(true);
    change(s, k);
    const spring = gone - 0.22; // the neck gives like rubber
    s.neckOut = spring > 0 ? 0.2 * (1 - Math.exp(-spring * 9) * Math.cos(spring * 17)) + 0.05 * smooth(1.2, 2.3, spring) : 0;
    if (s.size.head === 0.001) s.neckOut = 0.03;
    deform(p, s, k);
    body.updateMatrixWorld(true);
    const big = 1 + 0.3 * k;
    o.setFromMatrixPosition(avatar.bones.neck.matrixWorld);
    if (k > 0) o.lerp(v.setFromMatrixPosition(s.change.wolf.bones.neck.matrixWorld), smooth(0.24, 0.84, k));
    if (!s.neck) s.neck = 1.485 * H;
    const drop = gone < 0 ? 0 : gone < 0.27 ? 0.45 * (gone / 0.27) ** 2 : 0.45 + 0.07 * Math.sin((gone - 0.27) * 16) * Math.exp(-(gone - 0.27) * 5);
    const y = DECK + s.neck - drop + k * s.lift, long = BEAM - 0.1 - y;
    v.set(slot.x + Math.sin(swingX) * long, y, Math.sin(swingZ) * long); // the noose, seen from the gallows
    slot.loop.position.copy(v); slot.loop.position.y += 0.045 * H;
    slot.loop.scale.setScalar(H * lerp(0.92, 1.5, k)); slot.loop.rotation.set(0.12, 0, 0.3 * limp * (1 - k));
    slot.knot.position.copy(slot.loop.position); slot.knot.position.x -= 0.1 * H * big; slot.knot.position.y += 0.1 * H;
    slot.knot.rotation.z = -0.35;
    slot.rope.position.copy(slot.knot.position); slot.rope.position.y += 0.08;
    q.setFromUnitVectors(UP, side.set(slot.x, BEAM - 0.1, 0).sub(slot.rope.position).normalize());
    slot.rope.quaternion.copy(q); slot.rope.scale.y = Math.hypot(slot.x - slot.rope.position.x, BEAM - 0.1 - slot.rope.position.y, slot.rope.position.z);
    group.localToWorld(v); // group matrix is refreshed in update()
    body.position.copy(v).sub(o);
    body.updateMatrixWorld(true);
    s.mid.setFromMatrixPosition(avatar.bones.spine.matrixWorld);
    if (beast) eyes(s, bump(EYES, EYES + 0.06, TURN + 1, TURN + 1.8, t));
    group.localToWorld(s.top.set(slot.x, 0.72, 0.85)); // the name hangs on the front of the platform
    if (at(ON)) puff(v.x, DECK + 0.3, v.z, 14, 0.3, 0x85868c, 0.8, 1.2, 0.9, 0.6);
    const under = (n, wide) => { group.localToWorld(o.set(slot.x + rnd(n), 0, 0.1 + rnd(n))); blood.splat(o.x, o.z, wide, { grow: 0.5 }); group.localToWorld(o.set(slot.x + rnd(0.15), 0, 0.55)); blood.splat(o.x, o.z, wide * 0.55, { grow: 0.4, y: DECK - 0.02, life: Math.max(2.2, g.end - t) }); };
    if (at(FALL + 0.24)) { sounds.play('boing'); sounds.play('squirt'); blood.burst(joint(p, 'neck'), 60, 3.2); blood.lens(4); under(0.2, 1.1); }
    if (gone > 0.24 && k < 0.2 && s.size.head !== 0.001) { // a leak all round the rope
      const a = t * 9;
      joint(p, 'neck'); way.set(Math.cos(a) * 1.7, 1.3, Math.sin(a) * 1.7);
      blood.jet(spot, way, dt, 80 * (0.3 + Math.exp(-gone * 0.7)), 0.4);
    }
    if (!beast && at(CORK)) { // and then the cork leaves the bottle
      sounds.play('pop'); blood.lens(6); under(0.4, 1.6);
      facing(p, 'chest', 0, 0, 1);
      cut(p, s, 'head', way.x * 1.5 + rnd(0.5), 4.6, way.z * 1.5 + rnd(0.5), { spin: 14 });
      blood.burst(joint(p, 'head'), 90, 4);
    }
    if (s.size.head === 0.001) spurt(p, 'head', dt, t, 5.2 * (1 - 0.75 * smooth(CORK, g.end, t)), 170 * (1 - 0.8 * smooth(CORK + 0.6, g.end, t)));
    if (beast && at(TURN + 0.9)) { sounds.play('squelch'); blood.burst(s.mid, 90, 4); blood.lens(5); under(0.4, 1.4); }
    if (at(LIMP)) under(0.3, 0.8);
    holdStumps(p, s, k);
    return false;
  }

  // ------------------------------------------------------------ the other causes: effects by time
  const ahead = (p, d) => v.set(p.x + Math.sin(p.turn) * d, 0, p.z + Math.cos(p.turn) * d);
  const blink = (at, size, color) => { if (calm.matches) return; o.copy(camera.position).sub(at).setLength(size * 0.55).add(at); dust.emit(o.x, o.y, o.z, 0, 0, 0, 0.32, size, size * 0.4, color, 1, 1); light.color.setHex(color); light.position.copy(at); light.position.y += 0.6; flash = 1; };
  const FX = {
    fall() {},
    wolf(p, s, t, dt, at) {
      if (!s.fx.length) { s.a = take(s, 'beast', 0x06060c); s.b = take(s, 'slash', 0xdfe9ff, true); sounds.play('growl'); }
      const k = (t - 0.15) / 0.75;
      side.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
      ahead(p, 0.35); s.a.position.set(v.x, 0.95 + Math.sin(clamp(k) * Math.PI) * 0.75, v.z).addScaledVector(side, lerp(-3, 3, k));
      s.a.quaternion.copy(camera.quaternion); s.a.rotateZ(0.45 - clamp(k) * 0.9);
      show(s.a, bump(0, 0.2, 0.75, 1, k) * 0.92);
      if (k > 0 && k < 1) for (let i = flow(s, dt, 60); i > 0; i--) dust.emit(s.a.position.x + rnd(0.6), s.a.position.y + rnd(0.3), s.a.position.z + rnd(0.2), rnd(0.3), 0.2, rnd(0.3), 0.8, 0.5, 0.6, 0x0a0a12, 0.6);
      if (at(0.5)) { sounds.play('slash'); ahead(p, 0.4); s.b.position.set(v.x, 1.25, v.z); }
      s.b.quaternion.copy(camera.quaternion); s.b.scale.setScalar(1.5 + (t - 0.5) * 0.8);
      show(s.b, bump(0.48, 0.54, 0.62, 1.05, t));
    },
    poison(p, s, t, dt, at) {
      if (at(0.3) || at(1.3)) sounds.play('choke');
      if (at(0.9)) sounds.play('gasp');
      if (t > 0.2 && t < 2.9) for (let i = flow(s, dt, 34); i > 0; i--) dust.emit(s.head.x + rnd(0.2), s.head.y - 0.15 + rnd(0.15), s.head.z + rnd(0.2), rnd(0.25), 0.35 + Math.random() * 0.3, rnd(0.25), 1.5, 0.28, 0.55, Math.random() < 0.5 ? 0x5fd23a : 0x2f8f3a, 0.5, 0.25);
    },
    guard(p, s, t, dt, at) {
      if (!s.fx.length) { s.a = take(s, 'shield', 0x9fd0ff, true); s.b = take(s, 'slash', 0xffe2b8, true); }
      ahead(p, 0.62); s.a.position.set(v.x, 1.25, v.z); s.a.rotation.y = p.turn; s.a.scale.setScalar(lerp(0.6, 1.25, smooth(0.2, 0.45, t)) + smooth(0.92, 1.2, t) * 0.5);
      show(s.a, bump(0.2, 0.4, 0.92, 1.15, t) * (0.7 + 0.3 * Math.sin(t * 20)));
      s.b.position.set(v.x, 1.3, v.z); s.b.quaternion.copy(camera.quaternion); s.b.rotateY(Math.PI); s.b.scale.setScalar(1.3 + (t - 0.9)); show(s.b, bump(0.88, 0.93, 1.0, 1.35, t));
      if (at(0.92)) { sounds.play('clang'); s.a.position.y = 1.35; sparks(s.a.position, 34, 3.2, 0xbfe0ff); blink(s.a.position, 1.4, 0xcfe4ff); }
    },
    ghost(p, s, t, dt, at) {
      if (at(0.5)) sounds.play('soul');
      if (!s.beast && t > 1.0) haunt(s, 0.78 * (1 - smooth(2.2, 3.6, t)));
      if (at(1.0)) puff(p.x, 0.8, p.z, 12, 0.3, 0xbfe6ff, 0.6, 0.8, 1, 0.5);
      if (t > 0.3 && t < 3.4) for (let i = flow(s, dt, 26); i > 0; i--) dust.emit(s.mid.x + rnd(0.35), s.mid.y + rnd(0.7), s.mid.z + rnd(0.35), 0, 0.5 + Math.random() * 0.5, 0, 1.3, 0.14, 0.1, 0x9fdcff, 0.8, 1);
      if (s.beast && at(2.2)) for (let i = 0; i < 12; i++) dust.emit(s.mid.x + rnd(0.1), s.mid.y + i * 0.06, s.mid.z + rnd(0.1), 0, 1.7, 0, 2, 0.5, 0.2, 0x9fdcff, 0.6, 1);
    },
    bite(p, s, t, dt, at) {
      if (!s.fx.length) { s.bats = []; for (let i = 0; i < (low ? 4 : 7); i++) s.bats.push(take(s, 'bat', 0x0b080d)); sounds.play('bats'); }
      if (at(1.2)) sounds.play('bats');
      if (at(0.6)) sounds.play('gasp');
      s.bats.forEach((m, i) => {
        const a = t * (3.6 + i * 0.3) + i * 1.9, out = 0.55 + 2.6 * (1 - smooth(0, 0.7, t)) + 3 * smooth(1.9, 2.7, t);
        m.position.set(p.x + Math.cos(a) * out, 1.35 + Math.sin(a * 1.3 + i) * 0.4 + smooth(1.9, 2.7, t) * 1.6, p.z + Math.sin(a) * out);
        m.quaternion.copy(camera.quaternion); m.rotateZ(Math.sin(a) * 0.4); const fat = 1 + 0.4 * smooth(0.8, 2, t), full = i % 2 ? 0 : 2.25 + i * 0.09; // every other one drinks too much
        m.scale.set((0.35 + 0.65 * Math.abs(Math.sin(t * 17 + i))) * fat, fat, 1); m.material.color.setRGB(0.045 + 0.16 * smooth(0.8, 2, t), 0.03, 0.05);
        if (full && at(full)) { sounds.play('pop'); blood.burst(m.position, 34, 2.4); }
        show(m, full && t >= full ? 0 : bump(0, 0.2, 2.1, 2.7, t));
      });
      if (t > 0.5 && t < 2.3) for (let i = flow(s, dt, 26); i > 0; i--) { const a = Math.random() * TAU; dust.emit(p.x + Math.cos(a) * 0.45, 0.5 + Math.random() * 1.2, p.z + Math.sin(a) * 0.45, -Math.sin(a) * 0.9, 0.15, Math.cos(a) * 0.9, 1.1, 0.4, 0.4, 0x8a1530, 0.42, 0.15); }
    },
    wound(p, s, t, dt, at) {
      if (at(0.1) || at(0.9) || at(1.9)) sounds.play('beat');
      if (at(0.3) || at(2.5)) sounds.play('gasp');
      if (!s.fx.length) s.a = take(s, 'ring', 0xffb27a, true);
      const k = t < 0.9 ? t - 0.1 : t < 1.9 ? t - 0.9 : t - 1.9; // one slow ring for every heartbeat
      s.a.position.set(s.mid.x, s.mid.y + 0.05, s.mid.z); s.a.quaternion.copy(camera.quaternion); s.a.rotateX(-LIE); s.a.scale.setScalar(0.25 + k * 0.75);
      show(s.a, t < 2.8 ? bump(0, 0.08, 0.1, 0.8, k) * 0.45 : 0);
      if (t > 0.3 && t < 2.8) for (let i = flow(s, dt, 5); i > 0; i--) dust.emit(s.head.x, s.head.y - 0.08, s.head.z, Math.sin(p.turn) * 0.5, 0.1, Math.cos(p.turn) * 0.5, 1, 0.12, 0.4, 0xc8ccd6, 0.35);
    },
    love(p, s, t, dt, at) {
      if (!s.fx.length) { s.a = take(s, 'half', 0xe0486c); s.b = take(s, 'other', 0xe0486c); }
      if (at(0.5)) sounds.play('chime');
      if (at(1.5)) { sounds.play('crack'); sparks(s.a.position, 14, 1.2, 0xff8fb0); }
      const open = smooth(1.45, 1.6, t) * 0.09 + smooth(1.5, 3.1, t) * 0.4, beat = 1 + 0.08 * Math.sin(t * 9) * (t < 1.45);
      side.set(1, 0, 0).applyQuaternion(camera.quaternion);
      [s.a, s.b].forEach((m, i) => {
        const x = i ? 1 : -1;
        m.position.set(p.x, 2.35 + Math.sin(t * 2) * 0.05 - smooth(1.6, 3.2, t) * 0.5, p.z).addScaledVector(side, x * open);
        m.quaternion.copy(camera.quaternion); m.rotateZ(-x * open * 1.3); m.scale.setScalar(1.15 * beat * smooth(0.3, 0.7, t));
        show(m, bump(0.3, 0.6, 2.3, 3.1, t));
      });
      if (t > 0.4 && t < 2.6) for (let i = flow(s, dt, 9); i > 0; i--) dust.emit(p.x + rnd(0.5), 1.4 + rnd(0.6), p.z + rnd(0.5), 0, 0.3, 0, 1.3, 0.12, 0, 0xff7fa6, 0.8, 1);
    },
    fear(p, s, t, dt, at) {
      if (at(0.1)) sounds.play('fright');
      if (!s.fx.length) s.pair = [take(s, 'eye', 0xf4f0b8, true), take(s, 'eye', 0xf4f0b8, true)];
      // something dark with pale eyes stands before them
      ahead(p, 1.25); const x = v.x, z = v.z, a = bump(0.05, 0.25, 1.5, 1.9, t), y = 1.5 + smooth(0, 1.4, t) * 0.7;
      s.pair.forEach((m, i) => { const d = i ? 0.13 : -0.13; m.position.set(x - Math.sin(p.turn) * 0.1 + Math.cos(p.turn) * d, y, z - Math.cos(p.turn) * 0.1 - Math.sin(p.turn) * d); m.scale.set(0.05, 0.028, 0.05); show(m, a); });
      if (t < 1.6) for (let i = flow(s, dt, 55); i > 0; i--) dust.emit(x + rnd(0.3), 0.2 + Math.random() * (y - 0.1), z + rnd(0.3), rnd(0.2), 0.45, rnd(0.2), 0.9, 0.6, 0.5, 0x08070d, 0.6);
    },
    bond(p, s, t, dt, at) {
      if (at(0.4)) sounds.play('howl');
      if (!s.fx.length) s.a = take(s, 'ring', 0x8fb4ff, true);
      s.a.position.set(p.x, 0.06, p.z); s.a.scale.setScalar(0.4 + smooth(0.4, 1.8, t) * 1.1); show(s.a, bump(0.4, 0.7, 1.3, 1.9, t) * 0.7);
      if (t > 0.4 && t < 1.9) for (let i = flow(s, dt, 34); i > 0; i--) { const a = Math.random() * TAU; dust.emit(p.x + Math.cos(a) * 0.6, 0.1, p.z + Math.sin(a) * 0.6, 0, 1.6 + Math.random(), 0, 1.3, 0.15, 0, 0xa9c4ff, 0.9, 1); }
    },
    bomb(p, s, t, dt, at) {
      if (!s.fx.length) s.a = take(s, 'ring', 0xffa040, true);
      if (t < 0.45 && flow(s, dt, 60)) { ahead(p, 0.35); v.y = 0.15; dust.emit(v.x, v.y, v.z, rnd(0.8), 1, rnd(0.8), 0.3, 0.12, 0, 0xffd070, 1, 1, 3); }
      if (at(0.45)) {
        sounds.play('blast');
        v.set(p.x, 0.6, p.z);
        blink(v, 5, 0xffc070); sparks(v, 50, 5.5, 0xffa040, 0.13, 1);
        for (let i = Math.ceil(46 * much); i > 0; i--) dust.emit(p.x + rnd(0.3), 0.3 + Math.random() * 0.7, p.z + rnd(0.3), rnd(2.6), 0.8 + Math.random() * 2.4, rnd(2.6), 1.3 + Math.random(), 0.8, 1.6, i % 3 ? 0x3a3532 : 0x6e4a30, 0.6);
        for (const x of people.values()) if (x !== p && !x.dead && (x.x - p.x) ** 2 + (x.z - p.z) ** 2 < 16) x.flinch = 1;
      }
      s.a.position.set(p.x, 0.08, p.z); s.a.scale.setScalar(0.3 + smooth(0.4, 1.1, t) * 3); show(s.a, bump(0.44, 0.48, 0.6, 1.1, t) * 0.8);
    },
    shot(p, s, t, dt, at) {
      if (!at(0.42)) return;
      sounds.play('bang');
      ahead(p, 1.5); v.y = 1.4;
      blink(v, 1.5, 0xffd890); if (calm.matches) sparks(v, 6, 0.8, 0xffd890);
      for (let i = Math.ceil(12 * much); i > 0; i--) { const d = -1 - Math.random() * 2; dust.emit(v.x, v.y, v.z, Math.sin(p.turn) * d + rnd(0.4), rnd(0.4), Math.cos(p.turn) * d + rnd(0.4), 1.2, 0.25, 0.7, 0xb4b4bc, 0.5); }
      sparks(s.mid, 10, 1.6, 0xffe0a0, 0.07, 0.4);
    },
  };

  // ------------------------------------------------------------ blood, and what goes wrong with each of them
  const head2 = new THREE.Vector3();
  const spill = (p, s, wide, grow = 1.4) => blood.splat(s.mid.x, s.mid.z, wide, { grow });
  const GORE = {
    /** Lands on the face; the teeth do not come along. */
    fall(p, s, t, dt, at) {
      if (t > 0.35 && t < 1.05) { onBody(p, 'head', 0, 0.07, 0.12); facing(p, 'head', 0, -0.6, 1.6); blood.jet(spot, way, dt, 70, 0.2); }
      if (at(0.35)) sounds.play('squirt');
      if (at(1.05)) { blood.burst(s.head, 40, 2.4); for (let i = 0; i < 7; i++) blood.gib('tooth', s.head, rnd(1.6), any(1.6, 3.4), rnd(1.6)); }
    },
    /** Two bites. The leftovers come back with a burp. */
    wolf(p, s, t, dt, at) {
      facing(p, 'chest', 1, 0, 0); const x = way.x, z = way.z;
      if (at(0.53)) { cut(p, s, 'armR', -x * 2.6 + rnd(0.4), 4.4, -z * 2.6 + rnd(0.4), { spin: 16 }); blood.burst(s.mid, 70, 3.6); blood.lens(3); }
      if (at(0.68)) cut(p, s, 'legL', x * 2 + rnd(0.4), 3.6, z * 2 + rnd(0.4), { spin: 12 });
      if (t > 0.53 && t < 3.2) spurt(p, 'armR', dt, t, 3.4 * (1 - 0.6 * smooth(1, 3.2, t)), 120 * (1 - 0.7 * smooth(1, 3.2, t)));
      if (t > 0.68 && t < 2.6) spurt(p, 'legL', dt, t + 1, 2.6, 80 * (1 - smooth(1.2, 2.6, t)));
      if (at(1.45)) { sounds.play('burp'); side.set(1, 0, 0).applyQuaternion(camera.quaternion); spot.set(p.x + side.x * 2.6, 1.1, p.z + side.z * 2.6); for (let i = 0; i < 3; i++) blood.gib('bone', spot, -side.x * any(1.6, 3), any(1.5, 3), -side.z * any(1.6, 3)); blood.burst(spot, 14, 1.6); }
    },
    /** The head fills up like a balloon. */
    poison(p, s, t, dt, at) {
      if (s.size.head !== 0.001) s.size.head = 1 + 1.15 * smooth(0.4, 2.3, t) + 0.07 * Math.sin(t * 24) * smooth(0.6, 1.8, t);
      const sick = bump(0.92, 1, 1.32, 1.45, t) + bump(1.82, 1.9, 2.2, 2.3, t);
      if (sick > 0) { onBody(p, 'head', 0, 0.03, 0.1); facing(p, 'head', 0, 0.35, 2.7); blood.jet(spot, way, dt, 130 * sick, 0.35); blood.jet(spot, way, dt, 60 * sick, 0.4, 0x5c9a14); }
      if (at(0.95) || at(1.85)) sounds.play('squelch');
      if (at(1.45)) sounds.play('squirt');
      if (t > 1.45 && t < 1.85) for (const x of [-1, 1]) { onBody(p, 'head', x * 0.08, 0.09, 0); facing(p, 'head', x * 3, 0.8, 0); blood.jet(spot, way, dt, 80, 0.15); }
      if (at(2.36)) {
        sounds.play('pop'); joint(p, 'head', head2); head2.y += 0.12;
        if (s.parts.head) { s.parts.head.group.removeFromParent(); s.parts.head.free(); s.parts.head = null; } // nothing left of it to fly
        cut(p, s, 'head'); blood.burst(head2, 130, 4.4); blood.burst(head2, 20, 3, 0x5c9a14); blood.lens(5);
        for (let i = 0; i < 2; i++) blood.gib('eye', head2, rnd(1.8), any(3.4, 4.8), rnd(1.8), { life: 8 });
        for (let i = 0; i < 5; i++) blood.gib('tooth', head2, rnd(2.4), any(2, 4), rnd(2.4));
      }
      if (t > 2.36 && t < 4) spurt(p, 'head', dt, t, 3.6 * (1 - smooth(2.5, 4, t)), 110 * (1 - smooth(2.6, 4, t)));
    },
    /** A brave wall with holes in it. One more leak every moment. */
    guard(p, s, t, dt, at) {
      if (at(0.92)) { blood.burst(s.mid, 50, 3); blood.lens(2); }
      const HOLES = [[1, -0.07, 0.08, -0.2], [1.2, 0.08, 0.02, 0.4], [1.42, 0, 0.13, 0], [1.66, -0.1, -0.05, -0.7], [1.9, 0.1, 0.12, 0.8], [2.1, 0.02, -0.08, 0.1]];
      for (const [from, x, y, a] of HOLES) {
        if (at(from)) { sounds.play('squirt'); onBody(p, 'chest', x, y, 0.12); blood.burst(spot, 8, 1.2); }
        if (t > from && t < 3.3) { onBody(p, 'chest', x, y, 0.12); facing(p, 'chest', a, 0.5, 2.5).multiplyScalar(1 - 0.7 * smooth(2.2, 3.3, t)); blood.jet(spot, way, dt, 42, 0.07); }
      }
    },
    /** The soul leaves in a hurry, and forgets its bones. */
    ghost(p, s, t, dt, at) {
      if (at(1.05)) {
        sounds.play('squelch'); blood.burst(s.mid, 60, 2.4); spill(p, s, 1.3, 1.8);
        const thin = low ? 4 : 8;
        blood.gib('skull', s.head, rnd(0.5), 1.4, rnd(0.5), { life: 7 }); blood.gib('heart', s.mid, rnd(0.8), 1.6, rnd(0.8), { life: 7, hop: 1 });
        for (let i = 0; i < thin; i++) { spot.set(s.mid.x + rnd(0.2), s.mid.y + rnd(0.4), s.mid.z + rnd(0.2)); blood.gib('bone', spot, rnd(0.9), any(0.4, 1.6), rnd(0.9), { life: 7 }); }
      }
      if (t > 1.05 && t < 3.4) for (const n of ['footL', 'footR', 'handL', 'handR']) { joint(p, n); way.set(0, -0.3, 0); blood.jet(spot, way, dt, 13, 0.1); }
    },
    /** An empty juice box. */
    bite(p, s, t, dt, at) {
      s.thin = 1 - 0.62 * smooth(0.8, 2.1, t) + 0.05 * Math.sin(t * 22) * bump(0.8, 1, 1.9, 2.1, t);
      if (at(0.75) || at(1.2) || at(1.65)) sounds.play('slurp');
      if (at(2.85)) sounds.play('burp');
      if (t > 0.7 && t < 2.2) for (const x of [-1, 1]) { onBody(p, 'neck', x * 0.05, 0.03, 0.03); facing(p, 'chest', x * 1.9, 1.5, 1.1); blood.jet(spot, way, dt, 65, 0.25); }
      if (at(3.05)) blood.burst(s.mid, 24, 1.6);
    },
    /** Every heartbeat a longer squirt, until something slips out. */
    wound(p, s, t, dt, at) {
      const beat = (from, k) => { if (at(from)) sounds.play('squirt'); if (t > from && t < from + 0.38) { onBody(p, 'spine', 0.05, 0.06, 0.11); facing(p, 'chest', 0.2, 0.55, 1).multiplyScalar(k * (1 - (t - from) * 1.6)); blood.jet(spot, way, dt, 190, 0.22); } };
      beat(0.15, 1.7); beat(0.95, 2.9); beat(1.95, 4.4); beat(2.45, 5.4);
      if (at(2.0)) { sounds.play('squelch'); for (let i = 0; i < (low ? 1 : 3); i++) { onBody(p, 'spine', rnd(0.05), 0.03, 0.14); facing(p, 'chest', rnd(0.6), 0.5, 1.4); blood.gib('guts', spot, way.x, way.y + 1, way.z, { spin: 5 }); } blood.lens(2); }
      if (at(2.5)) sounds.play('slide');
      if (t > 0.3 && t < 2.8) { joint(p, 'handR'); way.set(0, -0.2, 0); blood.jet(spot, way, dt, 16, 0.15); }
    },
    /** The heart really leaves. It hops about for a while, then it breaks. */
    love(p, s, t, dt, at) {
      if (at(1.5)) {
        sounds.play('pop'); onBody(p, 'chest', 0.05, 0.08, 0.14); blood.burst(spot, 60, 2.8); blood.lens(2);
        facing(p, 'chest', 0, 0, 1.2); s.heart = blood.gib('heart', spot, way.x, 3, way.z, { life: 3, hop: 3, spin: 4 });
      }
      if (t > 1.5 && t < 3.6) { onBody(p, 'chest', 0.05, 0.08, 0.13); facing(p, 'chest', 0, 0.7, 2.6).multiplyScalar(Math.max(0.15, Math.sin(t * 12)) * (1 - 0.7 * smooth(2, 3.6, t))); blood.jet(spot, way, dt, 105, 0.2); }
      if (s.heart) {
        s.heart.o.scale.setScalar(1.5 + 0.25 * Math.sin(t * 16)); s.heart.size = 1.5;
        if (at(3.35)) { sounds.play('pop'); blood.burst(s.heart.o.position, 60, 3); blood.splat(s.heart.o.position.x, s.heart.o.position.z, 0.9); s.heart.life = 0; s.heart = null; }
      }
    },
    /** Eyes out on stalks, and then not even that. */
    fear(p, s, t, dt, at) {
      if (at(0.15)) {
        sounds.play('boing');
        s.stalks = [-1, 1].map(() => { const e = blood.make('eye'); scene.add(e); return e; });
      }
      const out = 0.34 * smooth(0.15, 0.32, t) * (1 + 0.35 * Math.sin((t - 0.15) * 26) * Math.exp(-(t - 0.15) * 2.4));
      if (s.stalks) s.stalks.forEach((e, i) => {
        const x = i ? 0.034 : -0.034;
        onBody(p, 'head', x * (1 + out * 2.5), 0.09, 0.09 + out); e.position.copy(spot); s.bones.head.getWorldQuaternion(e.quaternion); e.scale.setScalar(1.7);
        e.children[3].scale.y = Math.max(0.02, out / 1.7); e.children[3].position.z = -out / 3.4; // the stalk
        if (Math.random() < dt * 20) blood.drop(spot.x, spot.y, spot.z, rnd(0.5), 0.4, rnd(0.5), 0.02);
      });
      if (at(1.62)) {
        sounds.play('pop'); blood.lens(2);
        s.stalks.forEach((e, i) => { facing(p, 'head', i ? 0.7 : -0.7, 1.9, 1.7); blood.burst(e.position, 16, 1.8); blood.gib('eye', e.position, way.x, way.y, way.z, { life: 8 }); e.removeFromParent(); });
        s.stalks = null;
      }
      if (t > 1.62 && t < 3.2) for (const x of [-0.034, 0.034]) { onBody(p, 'head', x, 0.09, 0.09); facing(p, 'head', x * 8, 0.4, 3).multiplyScalar(1 - 0.6 * smooth(2, 3.2, t)); blood.jet(spot, way, dt, 75, 0.12); }
      if (at(2.3)) blood.burst(s.head, 40, 2.2);
    },
    /** The head winds up like a top, and takes off. */
    bond(p, s, t, dt, at) {
      if (at(0.95)) sounds.play('slide');
      if (t > 0.95 && t < 1.85) { // sprinkler
        const a = s.spin || 0;
        joint(p, 'head'); way.set(Math.sin(a) * 3, 1.6, Math.cos(a) * 3); blood.jet(spot, way, dt, 110, 0.15); way.x *= -1; way.z *= -1; blood.jet(spot, way, dt, 110, 0.15);
      }
      if (at(1.85)) { sounds.play('pop'); blood.lens(4); cut(p, s, 'head', rnd(0.9), 5.6, rnd(0.9), { spin: 22 }); blood.burst(joint(p, 'head'), 90, 3.6); }
      if (t > 1.85 && t < 3.6) spurt(p, 'head', dt, t, 5 * (1 - 0.8 * smooth(1.9, 3.6, t)), 150 * (1 - 0.7 * smooth(2, 3.6, t)));
    },
    /** Some assembly required. */
    bomb(p, s, t, dt, at) {
      if (at(0.46)) {
        const far = (n, up) => { const a = Math.random() * TAU, k = any(1.4, 3); cut(p, s, n, Math.sin(a) * k, up, Math.cos(a) * k, { spin: 18, life: 8 }); };
        far('armL', 5.4); far('armR', 6); far('legL', 4.6); far('legR', 5.2); far('head', 7.6);
        spot.set(p.x, 1, p.z); blood.burst(spot, 190, 6); blood.lens(9); blood.splat(p.x, p.z, 2.4, { grow: 0.25 });
        for (let i = 0; i < (low ? 1 : 3); i++) blood.gib('guts', spot, rnd(2.4), any(3, 5), rnd(2.4), { spin: 7 });
        for (let i = 0; i < 2; i++) blood.gib('eye', spot, rnd(2.4), any(3, 6), rnd(2.4));
      }
      if (t > 0.5 && t < 2.6) for (const n of ['armL', 'armR', 'head']) spurt(p, n, dt, t + n.length, 3, 55 * (1 - 0.6 * smooth(1.4, 2.6, t)));
    },
    /** In at the front, out at the back, and round and round. */
    shot(p, s, t, dt, at) {
      if (at(0.43)) { facing(p, 'chest', 0, 0.8, -3); joint(p, 'chest'); for (let i = 0; i < 40 * much; i++) blood.drop(spot.x, spot.y, spot.z, way.x + rnd(1.4), way.y + rnd(1.2), way.z + rnd(1.4), any(0.015, 0.05)); blood.lens(3); sounds.play('squirt'); blood.gib('heart', spot, way.x * 0.6, 2.6, way.z * 0.6, { hop: 1 }); }
      if (t > 0.45 && t < 3) for (const z of [-1, 1]) { onBody(p, 'chest', 0, 0.05, z * 0.11); facing(p, 'chest', 0, 0.7, z * 3.4).multiplyScalar(1 - 0.75 * smooth(1.8, 3, t)); blood.jet(spot, way, dt, 105, 0.12); }
      if (at(0.6)) sounds.play('slide');
    },
  };

  function act(p, s, dt) {
    const film = SCENES[s.cause === 'ghost' && s.beast ? 'ghostBeast' : s.cause], keys = film.keys, was = s.t, t = s.t += dt * s.rate, at = (x) => was < x && t >= x;
    if (!s.parts) prepare(p, s);
    let i = 1;
    while (i < keys.length - 1 && keys[i][0] < t) i++;
    const a = keys[i - 1], b = keys[i], x = clamp((t - a[0]) / (b[0] - a[0])), k = x * x * (3 - 2 * x);
    between(POSE[a[1]], POSE[b[1]], k);
    for (let n = 0; n < 6; n++) root[n] = lerp(a[n + 2] || 0, b[n + 2] || 0, n === 2 || s.cause === 'wolf' || s.cause === 'bomb' ? x : k);
    if (s.cause === 'fear') shiver(t, bump(0.2, 0.3, 1.3, 1.6, t) * 0.07);
    else if (s.cause === 'poison' || s.cause === 'bite') shiver(t, bump(0.4, 0.7, 1.9, 2.4, t) * 0.025);
    const beast = s.beast && !!createChange, turn = film.rest - (film === SCENES.ghostBeast ? 0.9 : 0.2);
    const wild = beast ? bump(turn, turn + 0.2, turn + CHANGE - 0.4, turn + CHANGE, t) : 0, big = beast ? smooth(turn, turn + CHANGE, t) : 0;
    if (wild > 0) { shiver(t * 0.4, wild * 0.22); add('chest', -0.3 * wild); add('head', -0.3 * wild); }
    if (beast) { if (at(turn)) sounds.play('growl'); if (at(turn + CHANGE * 0.6)) sounds.play('howl'); }
    if (s.cause === 'bond') { const k = clamp((t - 0.95) / 0.9); s.spin = k * k * TAU * 4; add('head', 0, s.spin); }
    wear(p, smooth(0, 0.3, t));
    const body = p.avatar.root, c = Math.cos(p.turn), n = Math.sin(p.turn), leave = film.rest + (beast ? CHANGE + 0.3 : 0.3), sink = s.cause === 'ghost' && !beast ? 0 : clamp((t - leave) / SINK);
    body.position.set(p.x + c * root[0] + n * root[1], 0, p.z - n * root[0] + c * root[1]);
    body.rotation.set(root[3], p.turn + root[4], root[5], 'YXZ');
    body.updateMatrixWorld(true);
    change(s, big);
    deform(p, s, big);
    body.updateMatrixWorld(true);
    body.position.y = lerp(0, ground(s, big), smooth(0, 0.3, t)) + root[2] - sink * sink * 0.75;
    body.updateMatrixWorld(true);
    s.mid.setFromMatrixPosition(p.avatar.bones.spine.matrixWorld); s.head.setFromMatrixPosition(p.avatar.bones.head.matrixWorld);
    FX[s.cause](p, s, t, dt * s.rate, at);
    if (big < 0.24) GORE[s.cause](p, s, t, dt, at);
    holdStumps(p, s, big);
    if (at(film.thud || 99)) { sounds.play('splat'); spill(p, s, 1.7, 1.8); blood.burst(spot.copy(s.mid).setY(0.12), 36, 2.2); }
    if (beast && at(turn + 0.35)) { sounds.play('squelch'); blood.burst(s.mid, 80, 3.6); }
    if (film.thud && at(film.thud)) { sounds.play('thud'); puff(s.mid.x, 0.05, s.mid.z, 12, 0.5, 0x8a8074, 0.5, 0.3, 0.9, 0.4); }
    if (wild > 0) for (let j = flow(s, dt, 30); j > 0; j--) dust.emit(s.mid.x + rnd(0.6), 0.2 + Math.random() * 0.4, s.mid.z + rnd(0.6), rnd(0.3), 0.5, rnd(0.3), 1, 0.5, 0.6, 0x15131c, 0.5);
    if (at(leave)) puff(s.mid.x, 0.05, s.mid.z, 16, 0.6, 0x85868c, 0.7, 0.4, 1.2, 0.5);
    dim = Math.max(dim, bump(0, 0.4, leave, leave + SINK, t) * 0.22);
    s.top.copy(s.head); s.top.y += 0.42 + big * 0.3;
    return t > leave + SINK;
  }

  function stop(p) {
    const s = p.scene;
    if (!s) return;
    if (s.change) s.change.dispose();
    unhaunt(s); giveBack(s); mend(p, s);
    if (stage && s.slot >= 0) { const l = gallows.slots[s.slot]; l.rope.visible = l.loop.visible = l.knot.visible = false; }
    p.scene = null;
    live.delete(p);
  }

  /** Every death but the gallows: the camera hurries over from the viewer's own place, and strolls back. */
  function lookOn(dt, R) {
    let n = 0, wide = 0;
    centre.set(0, 0, 0);
    for (const p of live) if (p.scene.slot < 0) { centre.x += p.x; centre.z += p.z; n++; }
    if (n) {
      centre.divideScalar(n);
      for (const p of live) if (p.scene.slot < 0) wide = Math.max(wide, Math.hypot(p.x - centre.x, p.z - centre.z));
      const far = 3.3 + wide * 1.5, x = Math.sin(seat) * (R + 3.2) - centre.x, z = Math.cos(seat) * (R + 3.2) - centre.z, a = Math.atan2(x, z) + 0.4, ease = zoom < 0.02 ? 1 : 1 - Math.exp(-dt * 4);
      watch.lerp(centre, ease);
      eyePos.lerp(v.set(centre.x + Math.sin(a) * far, 1.75 + wide * 0.4, centre.z + Math.cos(a) * far), ease);
      eyeTurn.setFromRotationMatrix(m4.lookAt(eyePos, v.set(watch.x, 0.85, watch.z), UP));
    }
    zoom = clamp(zoom + (n ? dt / 0.7 : -dt / 1.3));
    push = calm.matches ? 0 : smooth(0, 1, zoom);
  }

  /** Straight to the gravestone. */
  function settle(p, fallen) {
    if (!p.scene) return;
    stop(p);
    p.gone = true; p.fallen = fallen;
  }

  return {
    sounds, stop, settle,
    get count() { return live.size; },
    get push() { return push; }, eyePos, eyeTurn,
    get dim() { return dim; },
    /** Everyone who died in one update, in seat order: [{ p, cause, beast }]. */
    start(list, mine) {
      const hanged = list.filter((x) => x.cause === 'vote').slice(0, 3);
      if (hanged.length && stage) stage.list.forEach((p) => settle(p, 0.6)); // the last ones make room
      if (hanged.length) raise(hanged.map((x) => x.p), mine);
      seat = mine;
      let wait = hanged.length ? FALL + 0.5 : calm.matches ? 0 : 0.55; // time for the camera to get there
      for (const x of list) {
        const slot = hanged.indexOf(x);
        x.p.scene = { p: x.p, cause: x.cause === 'hunted' ? 'shot' : slot < 0 && !(Object.hasOwn(FX, x.cause)) ? 'fall' : x.cause, beast: x.beast, slot, t: slot < 0 ? -wait : 0, rate: 1, owed: 0, lift: 0.75, fx: [], top: new THREE.Vector3(x.p.x, 1.9, x.p.z), mid: new THREE.Vector3(), head: new THREE.Vector3(), change: null, pale: null };
        if (slot < 0) wait += 0.45;
        live.add(x.p);
      }
    },
    /** Nobody was looking for a while: no late replay. */
    skip() { for (const p of [...live]) settle(p, 1); },
    /** The game has moved on: play what is left faster. */
    hurry() { if (stage) stage.rate = 1.7; for (const p of live) p.scene.rate = 1.5; },
    /** Once a frame, before the people. */
    update(dt, R) {
      dim = 0;
      flash = Math.max(0, flash - dt * 4);
      light.intensity = flash * flash * 40;
      if (stage) { zoom = 0; runStage(dt, R); if (stage) gallows.group.updateMatrixWorld(true); } else lookOn(dt, R);
    },
    /** One dying person, after avatar.update. True when the scene is over. */
    act(p, dt) {
      const s = p.scene;
      if (s.slot >= 0) return !stage || hang(p, s, dt);
      if (s.t < 0) { // still waiting, standing as before
        s.t = Math.min(0, s.t + dt * s.rate);
        p.avatar.root.position.set(p.x, 0, p.z); p.avatar.root.rotation.set(0, p.turn, 0, 'YXZ');
        s.top.set(p.x, 2 * p.avatar.look.height, p.z);
        return false;
      }
      return act(p, s, dt);
    },
    /** A living neighbour shrinks from the blast; k 1..0. */
    flinch(p, k) {
      const b = p.avatar.bones, a = Math.min(1, (1 - k) * 8) * smooth(0, 0.6, k);
      b.spine.rotation.x -= 0.15 * a; b.chest.rotation.x -= 0.12 * a; b.head.rotation.x += 0.35 * a; b.head.rotation.y += 0.4 * a;
      for (const n of ['L', 'R']) { b[`arm${n}`].rotation.x -= 1.3 * a; b[`fore${n}`].rotation.x -= 1.3 * a; }
    },
    after(dt, night, height) { dust.update(dt, height / 2, 1 - 0.5 * night); blood.update(dt); },
    dispose() { for (const p of [...live]) stop(p); ghosts.forEach((m) => m.dispose()); blood.dispose(); sounds.dispose(); stage = null; },
  };
}
