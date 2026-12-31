/**
 * Checks characters and walking together: everyone sees everyone's look, bad data
 * is cleaned, positions reach only people walking in the same room, and nobody walks during a game.
 *   node test/characters.js
 */
'use strict';
process.env.PORT = '3996';
process.env.TIME_SCALE = '20';
const assert = require('assert');
const { server } = require('../server.js');
const Look = require('../public/avatar/look.js');
const { io } = require('socket.io-client');

const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data || {}, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // Looks are always complete and valid, whatever arrives.
  for (const bad of [null, 5, 'x', [], {}, { top: '__proto__', skin: 'red', height: NaN }, { body: 'constructor', height: 99, build: -5, evil: '<img>' }]) {
    const l = Look.clean(bad);
    assert.deepStrictEqual(Object.keys(l).sort(), Object.keys(Look.DEFAULT).sort());
    for (const k of Object.keys(Look.OPTIONS)) assert.ok(Object.keys(Look.OPTIONS[k]).includes(l[k]), k);
    assert.ok(l.height >= 0.9 && l.height <= 1.1 && l.build >= 0 && l.build <= 1);
  }
  for (let i = 0; i < 300; i++) { const r = Look.random(); assert.deepStrictEqual(Look.clean(r), r); }
  console.log('ok   looks: bad data is cleaned, random ones are valid');

  const P = [];
  for (let i = 0; i < 5; i++) {
    const s = io('http://localhost:3996', { transports: ['websocket'], forceNew: true });
    const p = { s, looks: {}, walks: [] };
    s.on('state', (st) => { p.st = st; });
    s.on('looks', (l) => Object.assign(p.looks, l));
    s.on('walkers', (w) => p.walks.push(w));
    P.push(p);
  }
  const mine = P.map((_, i) => Look.clean({ body: i % 2 ? 'female' : 'male', topColor: `#00000${i}`, top: 'gown' }));
  await emit(P[0].s, 'create', { name: 'P0', token: 'char-token-0', look: mine[0] });
  await wait(50);
  const code = P[0].st.code;
  for (let i = 1; i < 4; i++) await emit(P[i].s, 'join', { code, name: `P${i}`, token: `char-token-${i}`, look: mine[i] });
  await emit(P[4].s, 'create', { name: 'Other', token: 'char-token-4' });
  await wait(80);
  const id = P.map((p) => p.st.meId);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) assert.deepStrictEqual(P[i].looks[id[j]], mine[j], `${i} sees ${j}`);
  assert.ok(!P[4].looks[id[0]], 'other rooms are private');
  assert.ok(P[4].looks[id[4]].top, 'no look sent: one is made up');

  await emit(P[1].s, 'look', { look: { ...mine[1], hat: 'crown', skin: 'javascript:alert(1)', junk: 'x'.repeat(500) } });
  await wait(50);
  assert.strictEqual(P[0].looks[id[1]].hat, 'crown');
  assert.strictEqual(P[0].looks[id[1]].skin, mine[1].skin);
  assert.ok(!('junk' in P[0].looks[id[1]]));
  console.log('ok   everyone in the room sees every character, and changes');

  P[0].s.emit('walk', [1.234567, 2, 3, 0.5, 2.4, 2, 5.4]); // the last number is their seat
  P[1].s.emit('walk', [9999, 0, -9999, 0, 99, 7]);
  P[4].s.emit('walk', [5, 5, 5, 0, 0, 0]);
  await wait(250);
  const seen = Object.fromEntries(P[0].walks.at(-1).map(([k, ...w]) => [k, w]));
  assert.deepStrictEqual(seen, { [id[0]]: [1.23, 2, 3, 0.5, 2.4, 2, 5], [id[1]]: [400, 0, -400, 0, 8, 3, 0] });
  assert.strictEqual(P[2].walks.length, 0, 'only walkers get positions');
  assert.deepStrictEqual(P[4].walks.at(-1).map((w) => w[0]), [id[4]]);
  assert.strictEqual(P[2].st.players.find((p) => p.id === id[0]).walking, true);
  for (const bad of ['x', {}, [1, 2], [NaN, 0, 0, 0, 0, 0], [null, 0, 0, 0, 0, 0]]) P[1].s.emit('walk', bad);
  await wait(200);
  assert.deepStrictEqual(P[0].walks.at(-1).map((w) => w[0]), [id[0]]);
  console.log('ok   walkers see each other, bad positions are dropped');

  assert.ok((await emit(P[0].s, 'start')).ok);
  await wait(50);
  P[0].s.emit('walk', [1, 1, 1, 0, 0, 0]);
  await wait(200);
  P[0].walks.length = 0;
  await wait(200);
  assert.strictEqual(P[0].walks.length, 0, 'no walking during a game');
  assert.ok(P[0].st.players.every((p) => !p.walking));
  console.log('ok   no walking during a game');

  P.forEach((p) => p.s.close());
  server.close();
  process.exit(0);
}
main().catch((e) => { console.error('FAIL', e); process.exit(1); });
