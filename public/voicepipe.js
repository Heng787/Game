/* Voice through the game server: makes and reads the sound packets.
 * Loaded three times: in the page (reading), in the audio thread (recording) and in test/voicechat.js.
 * One packet is 40 ms: 16 kHz mono, IMA ADPCM, and it can be read without the packet before it. */
(() => {
  'use strict';
  const RATE = 16000, FRAME = 640, BYTES = 4 + FRAME / 2;
  const TURN = [-1, -1, -1, -1, 2, 4, 6, 8];
  const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143,
    157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878,
    2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289,
    16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];

  /** Moves the state { val, idx } on by one 4-bit code. */
  function next(st, code) {
    const step = STEPS[st.idx];
    let d = step >> 3;
    if (code & 4) d += step;
    if (code & 2) d += step >> 1;
    if (code & 1) d += step >> 2;
    st.val = Math.max(-32768, Math.min(32767, st.val + (code & 8 ? -d : d)));
    st.idx = Math.max(0, Math.min(88, st.idx + TURN[code & 7]));
    return st.val;
  }
  function encode(pcm, st) {
    const buf = new ArrayBuffer(BYTES), v = new DataView(buf);
    v.setInt16(0, st.val);
    v.setUint8(2, st.idx);
    for (let i = 0; i < FRAME; i++) {
      const step = STEPS[st.idx];
      let d = Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767) - st.val, code = 0;
      if (d < 0) { code = 8; d = -d; }
      if (d >= step) { code |= 4; d -= step; }
      if (d >= step >> 1) { code |= 2; d -= step >> 1; }
      if (d >= step >> 2) code |= 1;
      next(st, code);
      const at = 4 + (i >> 1);
      v.setUint8(at, i & 1 ? v.getUint8(at) | code << 4 : code);
    }
    return buf;
  }
  /** The samples of a packet, or null when it is not one. */
  function decode(buf) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength !== BYTES) return null;
    const v = new DataView(buf), st = { val: v.getInt16(0), idx: Math.min(88, v.getUint8(2)) };
    const pcm = new Float32Array(FRAME);
    for (let i = 0; i < FRAME; i++) pcm[i] = next(st, v.getUint8(4 + (i >> 1)) >> (i & 1 ? 4 : 0) & 15) / 32768;
    return pcm;
  }
  /** Changes the sample rate of a stream, sample by sample. */
  function resampler(from, to) {
    const step = from / to;
    let last = 0, pos = 0;
    return (x, out) => {
      for (; pos < 1; pos += step) out(last + (x - last) * pos);
      pos -= 1;
      last = x;
    };
  }
  function lowpass(rate, freq, q) {
    const w = 2 * Math.PI * Math.min(freq, rate * 0.45) / rate, cos = Math.cos(w), a = Math.sin(w) / (2 * q), a0 = 1 + a;
    const b1 = (1 - cos) / a0, b0 = b1 / 2, a1 = -2 * cos / a0, a2 = (1 - a) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (x) => {
      const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
  }

  const LOUD = 0.005, TAIL = 10; // packets still sent after the last sound
  /** Takes samples at any rate and calls send(packet) for each packet with sound in it. */
  function recorder(rate, send) {
    const f1 = lowpass(rate, 7000, 0.541), f2 = lowpass(rate, 7000, 1.307), change = resampler(rate, RATE), st = { val: 0, idx: 0 };
    let frame = new Float32Array(FRAME), before = null, n = 0, sum = 0, tail = 0;
    const out = (y) => {
      frame[n++] = y;
      sum += y * y;
      if (n < FRAME) return;
      if (Math.sqrt(sum / FRAME) > LOUD) {
        if (!tail && before) send(encode(before, st)); // the soft start of a word
        tail = TAIL + 1;
      }
      if (tail) { tail--; send(encode(frame, st)); before = null; frame = new Float32Array(FRAME); }
      else { const spare = before || new Float32Array(FRAME); before = frame; frame = spare; }
      n = sum = 0;
    };
    return (x) => change(f2(f1(x)), out);
  }

  const api = { RATE, FRAME, BYTES, encode, decode, resampler, recorder };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (typeof registerProcessor !== 'function') window.WWPipe = api;
  else {
    registerProcessor('ww-mic', class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.rec = null;
        // A new recorder each time, so nothing said while it was off can get out.
        this.port.onmessage = (e) => { this.rec = e.data ? recorder(sampleRate, (b) => this.port.postMessage(b, [b])) : null; };
      }
      process([input]) {
        const ch = input && input[0];
        if (this.rec && ch) for (let i = 0; i < ch.length; i++) this.rec(input[1] ? (ch[i] + input[1][i]) / 2 : ch[i]);
        return true;
      }
    });
  }
})();
