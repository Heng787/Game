/**
 * Checks chat, voice and friends: above all, that night silence holds and
 * that the living can never read or hear the dead.
 *   node test/social.js
 */
'use strict';
process.env.PORT = '3997';
process.env.TIME_SCALE = '20';
const assert = require('assert');
const { server } = require('../server.js');
const { io } = require('socket.io-client');

const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data || {}, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what) {
  for (let i = 0; i < 400; i++) { if (fn()) return; await wait(25); }
  throw new Error(`timed out waiting for ${what}`);
}
const token = (i) => `social-test-token-${i}`;

async function main() {
  const P = [];
  for (let i = 0; i < 5; i++) {
    const s = io('http://localhost:3997', { transports: ['websocket'], forceNew: true });
    const p = { s, i, chat: [], got: [] };
    s.on('state', (st) => { p.st = st; });
    s.on('chat', (m) => p.chat.push(m.text));
    s.on('chatHistory', (h) => { p.history = h.map((m) => m.text); });
    for (const ev of ['friendRequest', 'friendAccepted', 'friendInvite', 'dm', 'voiceSignal']) s.on(ev, (d) => p.got.push([ev, d]));
    p.fid = (await emit(s, 'hello', { token: token(i), name: `P${i}` })).friendId;
    P.push(p);
  }
  const last = (p) => p.got[p.got.length - 1];
  assert.match(P[0].fid, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  // Friends
  assert.ok((await emit(P[0].s, 'friendRequest', { to: 'ZZZZ-ZZZZ' })).error);
  assert.ok((await emit(P[0].s, 'friendRequest', { to: P[0].fid })).error);
  const fr = await emit(P[0].s, 'friendRequest', { to: P[1].fid });
  assert.deepStrictEqual(fr.to, { id: P[1].fid, name: 'P1' });
  await wait(50);
  assert.deepStrictEqual(last(P[1]), ['friendRequest', { from: { id: P[0].fid, name: 'P0' } }]);
  assert.ok((await emit(P[0].s, 'friendInvite', { to: P[1].fid })).error, 'invite needs a room');
  await emit(P[0].s, 'create', { name: 'P0', token: token(0) });
  await until(() => P[0].st, 'room');
  const code = P[0].st.code;
  await emit(P[0].s, 'friendInvite', { to: P[1].fid });
  await emit(P[0].s, 'dm', { to: P[1].fid, text: 'hi' });
  await wait(50);
  assert.strictEqual(P[1].got[1][1].code, code);
  assert.strictEqual(last(P[1])[1].text, 'hi');
  const pres = await emit(P[1].s, 'presence', { ids: [P[0].fid, P[2].fid, 'nope'] });
  assert.deepStrictEqual(pres.online, { [P[0].fid]: { inRoom: true }, [P[2].fid]: { inRoom: false } });
  console.log('✅ friends: request, invite, message, online status');

  // Lobby chat and voice
  for (const p of P.slice(1)) assert.ok((await emit(p.s, 'join', { code, name: `P${p.i}`, token: token(p.i) })).ok);
  await emit(P[0].s, 'chat', { text: 'hello all' });
  await wait(50);
  assert.ok(P.every((p) => p.chat.includes('hello all')));
  for (const p of P.slice(0, 4)) await emit(p.s, 'voiceJoin');
  await wait(50);
  assert.strictEqual(P[0].st.voice.sendTo.length, 3);
  assert.ok((await emit(P[0].s, 'voiceSignal', { to: P[4].st.meId, data: 1 })).error, 'P4 is not in voice');
  await emit(P[4].s, 'voiceJoin');

  // Night: the living are silent
  await emit(P[0].s, 'settings', { autoRoles: false, roles: { werewolf: 1 } });
  assert.ok((await emit(P[0].s, 'start')).ok);
  for (const p of P) await emit(p.s, 'ready');
  await until(() => P.every((p) => p.st.phase === 'discussion'), 'day 1');
  assert.strictEqual(P[0].st.firstDay, true);
  await emit(P[0].s, 'skipDiscussion', { force: true });
  await until(() => P.every((p) => p.st.phase === 'night'), 'night');
  for (const p of P) {
    assert.strictEqual(p.st.chat.canSend, false);
    assert.deepStrictEqual(p.st.voice.sendTo, []);
    assert.ok((await emit(p.s, 'chat', { text: 'psst' })).error);
  }
  console.log('✅ night: nobody alive can chat or be heard');

  // After a death: the dead only reach the dead
  const roleOf = (p) => p.st.players.find((x) => x.id === p.st.meId).role;
  const wolf = P.find((p) => roleOf(p) === 'werewolf');
  const victim = P.find((p) => p !== wolf);
  await emit(wolf.s, 'nightAction', { task: 'wolf', targets: [victim.st.meId] });
  await until(() => P.every((p) => p.st.phase === 'discussion'), 'discussion');
  await emit(victim.s, 'chat', { text: 'it was the wolf' });
  await emit(wolf.s, 'chat', { text: 'good morning' });
  await wait(50);
  for (const p of P) assert.strictEqual(p.chat.includes('it was the wolf'), p === victim, `P${p.i} dead chat`);
  assert.ok(victim.chat.includes('good morning'), 'the dead can read the living');
  assert.deepStrictEqual(victim.st.voice.sendTo, [], 'no other dead players to talk to');
  assert.strictEqual(wolf.st.voice.sendTo.length, 4);
  const other = P.find((p) => p !== wolf && p !== victim);
  await emit(other.s, 'join', { code, name: 'x', token: token(other.i) });
  await wait(50);
  assert.ok(!other.history.includes('it was the wolf'), 'rejoining must not reveal dead chat');
  assert.ok(other.history.includes('good morning'));
  console.log('✅ day: the living never read or hear the dead, even after a refresh');
}

main().then(() => { server.close(); process.exit(0); }, (e) => { console.error('❌', e); process.exit(1); });
