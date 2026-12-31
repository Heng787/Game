/**
 * Checks getting back after a drop, asking the host for a lost seat, connection
 * speeds, and that slow players are sent less.
 *   node test/connection.js
 */
'use strict';
process.env.PORT = '3994';
process.env.LOBBY_SEAT_MS = '1500';
process.env.CLAIM_MS = '2500';
process.env.HOST_AWAY_MS = '600';
const assert = require('assert');
const { server } = require('../server.js');
const { io } = require('socket.io-client');

const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data === undefined ? {} : data, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what) {
  for (let i = 0; i < 400; i++) { if (fn()) return; await wait(25); }
  throw new Error(`timed out waiting for ${what}`);
}
const token = (who) => `connection-test-token-${who}`;
function device(tok) {
  const s = io('http://localhost:3994', { transports: ['websocket'], forceNew: true, reconnection: false });
  const d = { s, tok, got: [], walks: 0 };
  s.on('state', (st) => { d.st = st; });
  s.on('pings', (m) => { d.pings = m; });
  s.on('quality', (q) => { d.quality = q; });
  s.on('walkers', () => { d.walks++; });
  for (const ev of ['claim', 'claimGone', 'claimEnded', 'claimed', 'kicked', 'chatHistory']) s.on(ev, (x) => d.got.push([ev, x]));
  d.all = (ev) => d.got.filter(([e]) => e === ev).map(([, x]) => x);
  return d;
}
const roleOf = (d) => d.st.players.find((p) => p.id === d.st.meId).role;

async function main() {
  const P = [];
  let code;
  for (let i = 0; i < 5; i++) {
    const d = device(token(i));
    const r = await emit(d.s, i ? 'join' : 'create', { code, name: `P${i}`, token: d.tok });
    assert.ok(r.ok, r.error);
    await until(() => d.st, 'state');
    code = d.st.code;
    P.push(d);
  }
  const host = P[0];
  const claim = (d, name) => emit(d.s, 'claimSeat', { code, name, token: d.tok });

  // Peek says only whether the game is there and whether this device has a seat
  assert.deepStrictEqual(await emit(P[1].s, 'peek', { code, token: P[1].tok }), { ok: true, phase: 'lobby', mine: true });
  assert.deepStrictEqual(await emit(P[1].s, 'peek', { code, token: token('nobody') }), { ok: true, phase: 'lobby', mine: false });
  assert.deepStrictEqual(await emit(P[1].s, 'peek', { code: '????', token: P[1].tok }), { ok: false });
  assert.deepStrictEqual(await emit(P[1].s, 'peek', null), { ok: false });

  // An empty message must not stop the server
  for (const ev of ['create', 'join', 'settings', 'kick', 'nightAction', 'vote', 'chat', 'hello', 'dm', 'invite']) P[4].s.emit(ev, null);
  assert.ok((await emit(P[1].s, 'peek', { code, token: P[1].tok })).ok);

  // Speeds and slow players
  await emit(P[0].s, 'lag', 40);
  await emit(P[1].s, 'lag', 300);
  await emit(P[2].s, 'lag', 99999);
  await emit(P[3].s, 'lag', 'fast');
  await until(() => P[1].quality === 'slow' && P[2].quality === 'bad', 'quality');
  await emit(P[1].s, 'lag', 220);
  assert.strictEqual(P[1].quality, 'slow', 'no flicker near the limit');
  await emit(P[1].s, 'lag', 300);
  let x = 0;
  const walking = setInterval(() => { x += 0.1; for (const d of P.slice(0, 3)) d.s.emit('walk', [x, 0, 0, 0, 2, 0, 0]); }, 40);
  await wait(300);
  P.forEach((d) => { d.walks = 0; });
  await wait(3000);
  clearInterval(walking);
  const [good, slow, bad] = P.map((d) => d.walks);
  assert.ok(good > 20 && slow < good * 0.65 && slow > 8 && bad < slow * 0.7 && bad >= 4, `walkers per 3 s: ${good} ${slow} ${bad}`);
  assert.strictEqual(P[3].walks, 0);
  await wait(500);
  P[0].walks = 0;
  await wait(2000);
  assert.ok(P[0].walks >= 1 && P[0].walks <= 3, `standing still: ${P[0].walks} messages in 2 s`);
  await until(() => P[4].pings && P[4].pings[P[1].st.meId] === 300, 'pings');
  assert.deepStrictEqual(P[4].pings, { [P[0].st.meId]: 40, [P[1].st.meId]: 300, [P[2].st.meId]: 9999 });
  for (const d of P.slice(0, 3)) d.s.emit('walk', null);
  console.log(`ok   speeds reach everyone; walkers messages in 3 s: good ${good}, slow ${slow}, bad ${bad}`);

  // Drop and return in the middle of a game
  assert.ok((await emit(host.s, 'start')).ok);
  await until(() => P.every((d) => d.st.phase === 'reveal'), 'reveal');
  const was = roleOf(P[1]), seat = P[1].st.meId;
  P[1].s.close();
  await until(() => !host.st.players.find((p) => p.id === seat).connected, 'offline');
  P[1] = device(token(1));
  assert.ok((await emit(P[1].s, 'ready')).ok);
  assert.ok((await emit(P[1].s, 'vote', { targetId: seat })).error, 'replayed actions do nothing before sitting down');
  assert.ok((await emit(P[1].s, 'join', { code, name: 'P1', token: P[1].tok })).ok);
  await until(() => P[1].st, 'state after return');
  assert.strictEqual(P[1].st.meId, seat);
  assert.strictEqual(roleOf(P[1]), was);
  assert.strictEqual(P[1].st.ready.me, false);
  console.log('ok   a dropped player returns to the same seat and role');

  // Asking for a seat from another device
  const lost = P[2], lostSeat = lost.st.meId, lostRole = roleOf(lost);
  const phone = device(token('phone'));
  assert.strictEqual((await emit(phone.s, 'join', { code, name: 'P2', token: phone.tok })).claim, undefined, 'P2 is still here');
  assert.ok((await claim(phone, 'P2')).error);
  lost.s.close();
  await until(() => !host.st.players.find((p) => p.id === lostSeat).connected, 'offline');
  const wrong = await emit(phone.s, 'join', { code, name: 'Stranger', token: phone.tok });
  assert.ok(wrong.error && !wrong.claim);
  const j = await emit(phone.s, 'join', { code, name: 'p2', token: phone.tok });
  assert.ok(j.error && j.claim);

  // Refused
  assert.ok((await claim(phone, 'p2')).ok);
  assert.ok((await claim(phone, 'p2')).error, 'one claim per socket');
  const second = device(token('second'));
  assert.ok((await claim(second, 'P2')).error, 'one claim per seat');
  assert.ok((await claim(second, 'Stranger')).error);
  assert.ok((await emit(second.s, 'claimSeat', { code, name: 'P2', token: 'short' })).error);
  await until(() => host.all('claim').length, 'the host being asked');
  const asked = host.all('claim')[0];
  assert.deepStrictEqual(Object.keys(asked).sort(), ['id', 'name']);
  assert.strictEqual(asked.name, 'P2');
  assert.ok((await emit(P[1].s, 'answerClaim', { id: asked.id, ok: true })).error, 'only the host answers');
  assert.ok((await emit(phone.s, 'answerClaim', { id: asked.id, ok: true })).error);
  assert.strictEqual(phone.st, undefined);
  assert.ok((await emit(host.s, 'answerClaim', { id: asked.id, ok: false })).ok);
  await until(() => phone.all('claimEnded').length, 'the no');
  assert.match(phone.all('claimEnded')[0].error, /said no/);
  assert.strictEqual(phone.st, undefined, 'a refused claimer learns nothing');
  assert.ok((await claim(second, 'P2')).error, 'the seat rests after a no');
  console.log('ok   claim refused, wrong name, wrong device: nobody gets in');

  // Approved (another seat, as P2 rests)
  const gone = P[3], goneSeat = gone.st.meId, goneRole = roleOf(gone);
  gone.s.close();
  await until(() => !host.st.players.find((p) => p.id === goneSeat).connected, 'offline');
  const tablet = device(token('tablet'));
  assert.ok((await claim(tablet, 'P3')).ok);
  await until(() => host.all('claim').length === 2, 'the second question');
  assert.ok((await emit(host.s, 'answerClaim', { id: host.all('claim')[1].id, ok: true })).ok);
  await until(() => tablet.st && tablet.all('claimed').length && tablet.all('chatHistory').length, 'the seat');
  assert.strictEqual(tablet.st.meId, goneSeat);
  assert.strictEqual(roleOf(tablet), goneRole);
  assert.ok((await emit(host.s, 'answerClaim', { id: host.all('claim')[1].id, ok: true })).error, 'an answer counts once');
  const old = device(gone.tok);
  assert.ok((await emit(old.s, 'join', { code, name: 'P3', token: gone.tok })).error, 'the old token is dead');
  assert.strictEqual((await emit(old.s, 'peek', { code, token: gone.tok })).mine, false);
  assert.strictEqual((await emit(tablet.s, 'peek', { code, token: tablet.tok })).mine, true);
  console.log('ok   claim approved: same seat and role, and the old token no longer works');

  // The player comes back while the host is thinking; then nobody answers
  P[4].s.close();
  await wait(100);
  const third = device(token('third'));
  assert.ok((await claim(third, 'P4')).ok);
  P[4] = device(token(4));
  assert.ok((await emit(P[4].s, 'join', { code, name: 'P4', token: P[4].tok })).ok);
  await until(() => third.all('claimEnded').length, 'the claim to end');
  assert.match(third.all('claimEnded')[0].error, /already back/);
  await until(() => host.all('claimGone').length === 3, 'the question to go away');
  P[4].s.close();
  await wait(100);
  assert.ok((await claim(third, 'P4')).ok);
  await until(() => third.all('claimEnded').length === 2, 'the time limit');
  assert.match(third.all('claimEnded')[1].error, /did not answer/);
  for (const d of [P[1], tablet, phone, second, third]) assert.strictEqual(d.all('claim').length, 0, 'only the host sees claims');

  // The host leaves while being asked; then nobody is there to answer
  assert.ok((await claim(second, 'P4')).ok || (await wait(5000), (await claim(second, 'P4')).ok));
  await emit(host.s, 'leave');
  await until(() => second.all('claimEnded').length, 'the claim to end with the host');
  assert.match(second.all('claimEnded')[0].error, /host/);
  P[1].s.close(); tablet.s.close();
  await wait(150);
  assert.match((await claim(phone, 'P4')).error, /Nobody in the room/);
  assert.strictEqual(lostRole !== undefined, true);
  console.log('ok   claims end when the player is back, the host is silent or gone');

  // The lobby keeps a seat for a while, counted from the last drop
  const a = device(token('a')), b = device(token('b'));
  await emit(a.s, 'create', { name: 'Ann', token: a.tok });
  await until(() => a.st, 'a new room');
  const bea = (s) => emit(s, 'join', { code: a.st.code, name: 'Bea', token: b.tok });
  await bea(b.s);
  b.s.close();
  await wait(1000);
  const b2 = device(b.tok);
  assert.ok((await bea(b2.s)).ok);
  b2.s.close();
  await wait(900);
  assert.strictEqual(a.st.players.length, 2, 'an old timer must not take the seat');
  await wait(900);
  assert.strictEqual(a.st.players.length, 1);
  console.log('ok   the lobby seat is kept for the full time after the last drop');
}

main().then(() => { server.close(); process.exit(0); }, (e) => { console.error('FAIL', e); process.exit(1); });
