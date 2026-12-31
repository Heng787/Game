/**
 * Checks accounts: signing up and in, recovery, limits, what is kept for
 * friends who are away, and that the file survives restarts and damage.
 *   node test/accounts.js
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PORT = '3993';
process.env.WW_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-accounts-'));
const { server } = require('../server.js');
const { createAccounts } = require('../accounts.js');
const { io } = require('socket.io-client');

const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data || {}, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FILE = path.join(process.env.WW_DATA, 'accounts.json');

/** A page, coming through the link from address `ip`. */
async function page(ip, name = '', session = '') {
  const s = io('http://localhost:3993', { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: ip ? { 'cf-connecting-ip': ip } : {} });
  const p = { s, got: [] };
  s.onAny((ev, d) => { if (ev !== 'friendList') p.got.push([ev, d]); });
  p.hello = await emit(s, 'hello', { name, session });
  p.ask = (ev, d) => emit(s, ev, d);
  p.has = (ev) => p.got.some(([e]) => e === ev);
  return p;
}

async function main() {
  // Sign up
  assert.ok(!fs.existsSync(FILE), 'guests never touch the file');
  const a = await page('10.0.0.1', 'Anna');
  assert.strictEqual(a.hello.account, null);
  for (const [username, password] of [['ab', 'long enough'], ['bad name', 'long enough'], ['x'.repeat(17), 'long enough'], ['anna', 'short'], ['anna', 'x'.repeat(101)], ['anna', 'password'], [{}, []], [null, null]]) {
    assert.ok((await a.ask('signUp', { username, password })).error, `${username}`);
  }
  const a2 = await page('10.0.0.1', 'Anna');
  const up = await a2.ask('signUp', { username: 'Anna_1', password: 'first secret' });
  assert.ok(up.ok, up.error);
  assert.match(up.recovery, /^([A-Z2-9]{4}-){4}[A-Z2-9]{4}$/);
  assert.deepStrictEqual(up.account, { username: 'Anna_1', name: 'Anna' });
  assert.match((await a.ask('signUp', { username: 'ANNA_1', password: 'other secret' })).error, /taken/);
  const [x, y] = await Promise.all(['10.0.0.8', '10.0.0.9'].map(async (ip) => (await page(ip)).ask('signUp', { username: 'twice', password: 'other secret' })));
  assert.strictEqual([x, y].filter((r) => r.ok).length, 1, 'one name, one account');
  const text = fs.readFileSync(FILE, 'utf8');
  for (const secret of ['first secret', up.recovery, up.recovery.replace(/-/g, ''), up.session]) assert.ok(!text.includes(secret), 'no secrets in the file');
  const proto = await page('10.0.0.2', 'Proto');
  assert.ok((await proto.ask('signUp', { username: '__proto__', password: 'other secret' })).ok);
  assert.ok((await proto.ask('friendRequest', { username: 'constructor' })).error);
  console.log('ok   sign up: rules, one owner per name, no secrets on the disk');

  // Sessions
  const b = await page('10.0.0.3', '', up.session);
  assert.strictEqual(b.hello.account.username, 'Anna_1');
  assert.strictEqual((await page('10.0.0.3', '', 'made-up')).hello.ended, true);
  assert.ok((await b.ask('changePassword', { password: 'wrong one', next: 'second secret' })).error);
  const c = await page('10.0.0.4');
  assert.ok((await c.ask('signIn', { username: 'anna_1', password: 'first secret' })).ok);
  assert.ok((await c.ask('changePassword', { password: 'first secret', next: 'second secret' })).ok);
  await wait(50);
  assert.ok(b.has('signedOut') && !c.has('signedOut'), 'other devices are signed out');
  assert.ok((await b.ask('friendList')).error);
  assert.ok((await b.ask('signIn', { username: 'anna_1', password: 'first secret' })).error);
  const d = await page('10.0.0.5');
  assert.ok((await d.ask('resetPassword', { username: 'anna_1', code: 'AAAA-AAAA-AAAA-AAAA-AAAA', password: 'third secret' })).error);
  const back = await d.ask('resetPassword', { username: 'anna_1', code: up.recovery.toLowerCase().replace(/-/g, ' '), password: 'third secret' });
  assert.ok(back.ok && back.recovery !== up.recovery, back.error);
  await wait(50);
  assert.ok(c.has('signedOut'));
  assert.ok((await c.ask('resetPassword', { username: 'anna_1', code: up.recovery, password: 'fourth secret' })).error, 'a code works once');
  assert.ok((await d.ask('signOut')).ok);
  assert.strictEqual((await page('10.0.0.5', '', back.session)).hello.account, null);
  console.log('ok   sign in: sessions, new password, recovery code, sign out');

  // An attacker tries one name from many pages. The owner still gets in.
  let slowed = 0;
  for (let i = 0; i < 12; i++) {
    const evil = await page('66.6.6.6');
    const r = await evil.ask('signIn', { username: 'anna_1', password: `guess number ${i}` });
    if (/Too many/.test(r.error)) slowed++;
    evil.s.close();
  }
  assert.strictEqual(slowed, 4);
  const owner = await page('10.0.0.6', 'Annie');
  const inn = await owner.ask('signIn', { username: 'Anna_1', password: 'third secret' });
  assert.ok(inn.ok, inn.error);
  const flood = await Promise.all(Array.from({ length: 30 }, async (_, i) => (await page('66.6.6.7')).ask('signIn', { username: `nobody${i}`, password: 'some guess' })));
  assert.ok(flood.some((r) => /Many players/.test(r.error)), 'only so many at once');
  console.log('ok   limits: guessing is slowed, the owner is not locked out');

  // Friends who are away
  const bob = await page('10.0.0.7', 'Bob');
  const bobUp = await bob.ask('signUp', { username: 'bob', password: 'bob secret 1' });
  bob.s.close();
  await wait(50);
  const asked = await owner.ask('friendRequest', { username: '@BOB' });
  assert.ok(asked.ok, asked.error);
  assert.match((await owner.ask('friendRequest', { username: 'bob' })).error, /already/);
  owner.s.close();
  await wait(50);
  const bob2 = await page('10.0.0.7', 'Bob', bobUp.session);
  const [req] = bob2.hello.lists.incoming;
  assert.strictEqual(req.name, 'Annie', 'the request waited');
  assert.ok((await bob2.ask('friendAccept', { id: req.id })).ok);
  for (let i = 0; i < 9; i++) assert.ok((await bob2.ask('dm', { id: req.id, text: `message ${i}` })).ok);
  const own2 = await page('10.0.0.6', 'Annie', inn.session);
  assert.deepStrictEqual(own2.hello.news, ['Bob']);
  assert.strictEqual(own2.hello.lists.friends[0].unread, 9);
  const bobId = own2.hello.lists.friends[0].id;
  const h = await own2.ask('dmHistory', { id: bobId });
  assert.deepStrictEqual([h.messages.length, h.messages[8].text, h.messages[8].me], [9, 'message 8', false]);
  assert.strictEqual((await own2.ask('friendList')).friends[0].unread, 0);
  assert.ok((await own2.ask('dmHistory', { id: '__proto__' })).error);
  console.log('ok   friends: requests, answers and messages wait for the next sign-in');

  // A restart: a second copy reads the same file
  await wait(1300);
  const copy = createAccounts();
  const s = copy.resume(inn.session);
  assert.strictEqual(s.user.username, 'Anna_1');
  assert.strictEqual(copy.history(s.user, copy.byId(bobId)).length, 9);
  for (let i = 0; i < 60; i++) copy.message(s.user, copy.byId(bobId), `m${i}`);
  assert.strictEqual(copy.history(s.user, copy.byId(bobId)).length, 50);

  // Remove and delete
  assert.ok((await own2.ask('friendRemove', { id: bobId })).ok);
  assert.strictEqual((await bob2.ask('friendList')).friends.length, 0, 'gone on both sides');
  assert.ok((await own2.ask('friendRequest', { username: 'bob' })).ok);
  assert.ok((await bob2.ask('friendDecline', { id: req.id })).ok);
  assert.match((await own2.ask('friendRequest', { username: 'bob' })).error, /not long ago/);
  assert.ok((await bob2.ask('deleteAccount', { password: 'not this one' })).error);
  assert.ok((await bob2.ask('deleteAccount', { password: 'bob secret 1' })).ok);
  assert.ok((await own2.ask('friendRequest', { username: 'bob' })).error);
  assert.ok(!fs.readFileSync(FILE, 'utf8').includes('"bob"'));
  console.log('ok   remove, decline, delete');

  process.on('exit', () => fs.rmSync(process.env.WW_DATA, { recursive: true, force: true }));

  // A damaged file is kept, not overwritten
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-damaged-'));
  fs.writeFileSync(path.join(dir, 'accounts.json'), '{"v":1,"users":[{');
  const log = console.error;
  console.error = () => {};
  const hurt = createAccounts(dir);
  await hurt.signUp({ username: 'fresh', password: 'new secret 1' }, { socket: 't', visitor: '' });
  console.error = log;
  const kept = fs.readdirSync(dir).find((f) => f.startsWith('accounts.damaged-'));
  assert.strictEqual(fs.readFileSync(path.join(dir, kept), 'utf8'), '{"v":1,"users":[{');
  assert.ok(createAccounts(dir).byName('fresh') === null, 'read only when needed');
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8')).users.length === 1);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('ok   file: restart, limits, damage set aside');
}

main().then(() => { server.close(); process.exit(0); }, (e) => { console.error('FAIL', e); process.exit(1); });
