/**
 * Checks that abandoned rooms get deleted, and that occupied ones don't.
 *   node test/cleanup.js
 */
'use strict';
process.env.PORT = '3998';
process.env.MIN_PLAYERS = '4';
process.env.HOST_AWAY_MS = '600';

// Capture the server's cleanup job so we can run it on demand with a shifted clock.
const realSetInterval = global.setInterval;
let cleanup = null;
global.setInterval = (fn, ms, ...rest) => {
  if (ms === 60000 && !cleanup) cleanup = fn;
  return realSetInterval(fn, ms, ...rest);
};
const { server } = require('../server.js');
global.setInterval = realSetInterval;
const { io } = require('socket.io-client');

const realNow = Date.now;
function cleanupAfter20Min() {
  Date.now = () => realNow() + 20 * 60 * 1000;
  try { cleanup(); } finally { Date.now = realNow; }
}
const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data || {}, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start a 4-player game, make players go away, and report whether the room survives cleanup. */
async function roomSurvives(goAway) {
  const socks = [];
  let code;
  for (let i = 0; i < 4; i++) {
    const s = io('http://localhost:3998', { transports: ['websocket'], forceNew: true });
    s.on('state', (st) => { code = st.code; });
    const r = await emit(s, i ? 'join' : 'create', { code, name: `P${i}`, token: `t${i}` });
    if (r.error) throw new Error(r.error);
    await wait(50);
    socks.push(s);
  }
  const r = await emit(socks[0], 'start');
  if (r.error) throw new Error(r.error);
  await goAway(socks);
  await wait(150);
  cleanupAfter20Min();
  const probe = io('http://localhost:3998', { transports: ['websocket'], forceNew: true });
  const res = await emit(probe, 'join', { code, name: 'Probe', token: 'probe' });
  probe.close();
  socks.forEach((s) => s.close());
  return !/not found/i.test(res.error || '');
}

/** A host whose phone drops out briefly stays the host; one who is gone for long, or leaves, does not. */
async function hostCases() {
  const open = async (name, code) => {
    const p = { name, s: io('http://localhost:3998', { transports: ['websocket'], forceNew: true }) };
    p.s.on('state', (st) => { p.st = st; });
    await emit(p.s, code ? 'join' : 'create', { code, name, token: `host-${name}` });
    await wait(50);
    return p;
  };
  const a = await open('Ann'), code = a.st.code, first = a.st.hostId, b = await open('Bea', code);
  a.s.close(); await wait(200);
  const kept = b.st.hostId === first;
  const a2 = await open('Ann', code); await wait(700);
  const still = b.st.hostId === first;
  a2.s.close(); await wait(900);
  const passed = b.st.hostId === b.st.meId;
  await emit(b.s, 'leave'); b.s.close();
  const c = await open('Cat'), d = await open('Dee', c.st.code);
  await emit(c.s, 'leave'); await wait(100);
  const atOnce = d.st.hostId === d.st.meId;
  c.s.close(); d.s.close();
  return [['a host who drops out for a moment stays host', kept && still], ['a host gone for long is replaced', passed], ['a host who leaves is replaced at once', atOnce]];
}

(async () => {
  const cases = [
    ['everyone presses Leave', false, async (s) => { for (const x of s) await emit(x, 'leave'); }],
    ['everyone disconnects', false, async (s) => s.forEach((x) => x.close())],
    ['some disconnect, last one leaves', false, async (s) => {
      s.slice(1).forEach((x) => x.close()); await wait(100); await emit(s[0], 'leave');
    }],
    ['one player stays', true, async (s) => { for (const x of s.slice(1)) await emit(x, 'leave'); }],
  ];
  let failed = 0;
  for (const [name, expected, goAway] of cases) {
    const ok = (await roomSurvives(goAway)) === expected;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: room should be ${expected ? 'kept' : 'deleted'}`);
  }
  for (const [name, ok] of await hostCases()) {
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  }
  server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
