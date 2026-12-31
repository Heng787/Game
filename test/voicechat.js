/**
 * Checks voice through the game server: the packets, who may hear whom in each
 * phase, and that garbage and floods do no harm.
 *   node test/voicechat.js
 */
'use strict';
process.env.PORT = '3989';
process.env.TIME_SCALE = '20';
const assert = require('assert');
const V = require('../public/voicepipe.js');
const { server } = require('../server.js');
const { io } = require('socket.io-client');

const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data || {}, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what) {
  for (let i = 0; i < 400; i++) { if (fn()) return; await wait(25); }
  throw new Error(`timed out waiting for ${what}`);
}
const token = (i) => `voicechat-test-token-${i}`;

function packets() {
  for (const rate of [44100, 48000]) {
    const sent = [];
    const rec = V.recorder(rate, (b) => sent.push(b));
    const tone = (sec, level) => { for (let i = 0; i < rate * sec; i++) rec(level * Math.sin(2 * Math.PI * 440 * i / rate)); };
    tone(1, 0);
    assert.strictEqual(sent.length, 0, 'silence is not sent');
    tone(1, 0.3);
    assert.ok(sent.length >= 24 && sent.length <= 27, `${sent.length} packets in a second`);
    const all = sent.length;
    tone(2, 0);
    assert.ok(sent.length - all <= 12, 'a short tail, then nothing');
    assert.ok(sent.every((b) => b.byteLength === V.BYTES && b.byteLength < 1000));
    const pcm = V.decode(sent[12]); // from the middle: each packet stands alone
    // Compare with the best fitting 440 Hz tone.
    let a = 0, b = 0, all2 = 0;
    pcm.forEach((x, i) => { const w = 2 * Math.PI * 440 * i / V.RATE; a += x * Math.sin(w); b += x * Math.cos(w); });
    a *= 2 / pcm.length; b *= 2 / pcm.length;
    pcm.forEach((x, i) => { const w = 2 * Math.PI * 440 * i / V.RATE; all2 += (x - a * Math.sin(w) - b * Math.cos(w)) ** 2; });
    const level = Math.hypot(a, b), noise = Math.sqrt(all2 / pcm.length);
    assert.ok(level > 0.25 && level < 0.35, `level ${level}`);
    assert.ok(noise < 0.02, `noise ${noise}`);
  }
  assert.strictEqual(V.decode(new ArrayBuffer(3)), null);
  assert.strictEqual(V.decode('x'), null);
  console.log('ok   packets: small, clear at 44.1 and 48 kHz, silence is not sent');
}

async function main() {
  packets();
  const P = [];
  let code;
  for (let i = 0; i < 6; i++) {
    const s = io('http://localhost:3989', { transports: ['websocket'], forceNew: true });
    const p = { s, i, heard: [] };
    s.on('state', (st) => { p.st = st; });
    s.on('voiceData', (from, data) => p.heard.push([from, data]));
    P.push(p);
    assert.ok((await emit(s, i ? 'join' : 'create', { code, name: `P${i}`, token: token(i) })).ok);
    await until(() => p.st, 'state');
    code = p.st.code;
    p.id = p.st.meId;
  }
  const ids = P.map((p) => p.id), sound = Buffer.alloc(V.BYTES, 7);
  /** Who hears it when p sends to these players (everyone when left out)? */
  async function hears(p, to = ids, data = sound) {
    P.forEach((x) => { x.heard = []; });
    p.s.emit('voiceData', to, data);
    await wait(60);
    return P.filter((x) => x.heard.length).map((x) => x.i);
  }

  // Lobby
  assert.deepStrictEqual(await hears(P[0]), [], 'not in voice');
  for (const p of P.slice(0, 5)) await emit(p.s, 'voiceJoin');
  assert.deepStrictEqual(await hears(P[0]), [1, 2, 3, 4], 'everyone in voice, not P5');
  assert.strictEqual(P[1].heard[0][0], P[0].id);
  assert.ok(sound.equals(P[1].heard[0][1]));
  assert.deepStrictEqual(await hears(P[0], [P[2].id]), [2], 'only who was asked for');
  assert.deepStrictEqual(await hears(P[5]), [], 'P5 did not join voice');
  await emit(P[5].s, 'voiceJoin');
  console.log('ok   lobby: only players in voice, only the ones asked for');

  // Garbage
  const s = P[0].s;
  for (const args of [[], [null], [null, null], ['x', sound], [{ length: 1 }, sound], [ids, 'x'.repeat(V.BYTES)], [ids, null], [ids, { length: V.BYTES }],
    [ids, Buffer.alloc(0)], [ids, Buffer.alloc(V.BYTES + 1)], [ids, Buffer.alloc(50000)], [Array(500).fill(P[1].id), sound], [sound, sound], [ids, [sound]]]) {
    P.forEach((x) => { x.heard = []; });
    s.emit('voiceData', ...args);
    await wait(15);
    assert.ok(P.every((x) => !x.heard.length), 'garbage is dropped');
  }
  assert.deepStrictEqual(await hears(P[0], [null, {}, 5, 'nope', P[1].id]), [1]);
  // Two people talking at once: nothing gets lost
  P.forEach((x) => { x.heard = []; });
  for (let i = 0; i < 25; i++) { P[1].s.emit('voiceData', ids, sound); P[2].s.emit('voiceData', ids, sound); await wait(10); }
  await wait(100);
  assert.strictEqual(P[3].heard.length, 50);
  // Flood
  P.forEach((x) => { x.heard = []; });
  for (let i = 0; i < 2000; i++) P[4].s.emit('voiceData', ids, sound);
  await wait(500);
  assert.ok(P[3].heard.length <= 200, `${P[3].heard.length} of 2000 passed`);
  assert.deepStrictEqual(await hears(P[3]), [0, 1, 2, 4, 5], 'others are still heard');
  await wait(5000);
  assert.deepStrictEqual(await hears(P[4]), [0, 1, 2, 3, 5], 'and so is P4, once the flood is over');
  console.log('ok   garbage and floods are dropped');

  // Night: nobody alive is heard
  await emit(P[0].s, 'settings', { autoRoles: false, roles: { werewolf: 1 } });
  assert.ok((await emit(P[0].s, 'start')).ok);
  for (const p of P) await emit(p.s, 'ready');
  await until(() => P.every((p) => p.st.phase === 'discussion'), 'day 1');
  assert.deepStrictEqual(await hears(P[0]), [1, 2, 3, 4, 5]);
  const roleOf = (p) => p.st.players.find((x) => x.id === p.id).role;
  const wolf = P.find((p) => roleOf(p) === 'werewolf');
  const [first, second, ...rest] = P.filter((p) => p !== wolf);
  const alive = [wolf, ...rest];
  const nums = (list) => list.map((p) => p.i).sort();
  async function night(victim, talkers) {
    await emit(P[0].s, 'skipDiscussion', { force: true });
    await until(() => P.every((p) => p.st.phase !== 'discussion'), 'the end of the day');
    if (P[0].st.phase === 'vote') await until(() => P.every((p) => p.st.phase === 'night'), 'night');
    assert.strictEqual(P[0].st.phase, 'night');
    for (const p of talkers) assert.deepStrictEqual(await hears(p), [], `P${p.i} is heard at night`);
    assert.strictEqual(P[0].st.phase, 'night');
    await emit(wolf.s, 'nightAction', { task: 'wolf', targets: [victim.id] });
    await until(() => P.every((p) => p.st.phase === 'discussion'), 'the next day');
  }
  await night(first, P);
  console.log('ok   night: nobody alive is heard');

  // Day: the dead only reach the dead
  assert.deepStrictEqual(await hears(first), [], 'one dead player talks to nobody');
  assert.deepStrictEqual(await hears(wolf), nums([first, second, ...rest]), 'the dead hear the living');
  await night(second, [second, ...alive]);
  assert.deepStrictEqual(await hears(first), [second.i]);
  assert.deepStrictEqual(await hears(second), [first.i]);
  assert.deepStrictEqual(await hears(first, nums(alive).map((i) => P[i].id)), [], 'asking for the living does not help');
  await emit(first.s, 'voiceLeave');
  assert.deepStrictEqual(await hears(second), []);
  assert.deepStrictEqual(await hears(first), []);
  console.log('ok   day: the dead are heard only by the dead');
}

main().then(() => { server.close(); process.exit(0); }, (e) => { console.error('FAIL', e); process.exit(1); });
