// Natural sound made from filtered noise: waterfall, river, wind, crickets and crackling fire.
import { FALLS, waterDist, clamp } from './layout.js';

export function createAmbience(volume = 0.7) {
  let ac = null, master, falls, river, wind, crickets, night = 0;
  function start() {
    if (ac) return ac.resume();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = volume;
    master.connect(ac.destination);
    const buf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { b = (b + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = b * 6 + (Math.random() * 2 - 1) * 0.12; }
    const layer = (type, freq, q) => {
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = buf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      src.connect(f).connect(g).connect(master); src.start(0, Math.random() * 3);
      return g;
    };
    falls = layer('lowpass', 1500, 0.3);
    river = layer('bandpass', 900, 0.5);
    wind = layer('bandpass', 260, 0.8);
    const o = ac.createOscillator(), am = ac.createOscillator(), slow = ac.createOscillator();
    const g1 = ac.createGain(), g2 = ac.createGain();
    crickets = ac.createGain();
    o.frequency.value = 4300; am.type = 'square'; am.frequency.value = 23; slow.type = 'square'; slow.frequency.value = 1.3;
    g1.gain.value = 0; g2.gain.value = 0; crickets.gain.value = 0;
    am.connect(g1.gain); slow.connect(g2.gain);
    o.connect(g1).connect(g2).connect(crickets).connect(master);
    o.start(); am.start(); slow.start();
    return ac.resume();
  }
  const to = (node, v) => node.gain.setTargetAtTime(v, ac.currentTime, 0.4);
  return {
    start,
    setVolume(v) { volume = v; if (ac) master.gain.setTargetAtTime(v, ac.currentTime, 0.05); },
    stop() { if (ac) ac.suspend(); },
    setNight(k) { night = k; },
    update(t, p) {
      if (!ac || ac.state !== 'running') return;
      const df = Math.hypot(p.x - FALLS.x, p.z - FALLS.z);
      to(falls, 0.75 / (1 + (df / 22) ** 2));
      to(river, 0.16 * clamp(1 - waterDist(p.x, p.z) / 22, 0, 1));
      to(wind, 0.13 + 0.07 * Math.sin(t * 0.23) + 0.04 * Math.sin(t * 0.61));
      to(crickets, night > 0.5 ? 0.006 * night : 0);
    },
  };
}
