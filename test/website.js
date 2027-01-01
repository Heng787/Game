/**
 * Checks the website on one address with the game on another (Vercel and Render).
 *   node test/website.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const { io } = require('socket.io-client');
const GAME = 'http://localhost:3986', SITE = 'http://localhost:3987';
const start = (env) => spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, VERCEL: '', GAME_SERVER: '', ...env }, stdio: 'ignore' });
const kids = [start({ PORT: '3986' }), start({ PORT: '3987', VERCEL: '1', GAME_SERVER: `${GAME}/` })];
process.on('exit', () => kids.forEach((k) => k.kill()));
const text = async (url, o) => (await fetch(url, o)).text();

async function main() {
  for (const at of [GAME, SITE]) {
    for (let i = 0; ; i++) {
      try { await text(`${at}/health`); break; } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 100)); }
    }
  }
  assert.strictEqual(await text(`${GAME}/config.js`), 'window.WW_SERVER = "";');
  assert.strictEqual(await text(`${SITE}/config.js`), `window.WW_SERVER = "${GAME}";`);
  for (const p of ['/version', '/download/info', '/download']) {
    const r = await fetch(SITE + p, { redirect: 'manual' });
    assert.strictEqual(r.status, 307, p);
    assert.strictEqual(r.headers.get('location'), GAME + p);
  }
  for (const p of ['/health', '/version', '/download/info']) assert.strictEqual((await fetch(GAME + p)).headers.get('access-control-allow-origin'), '*', p);
  const polling = await fetch(`${GAME}/socket.io/?EIO=4&transport=polling`, { headers: { origin: SITE } });
  assert.strictEqual(polling.headers.get('access-control-allow-origin'), '*');
  const s = io(GAME, { transports: ['websocket'], reconnection: false, extraHeaders: { origin: SITE } });
  await new Promise((ok, no) => { s.on('connect', ok); s.on('connect_error', no); });
  s.close();
  console.log('ok   website and game on two addresses');
}
main().then(() => process.exit(0), (e) => { console.error('FAIL', e); process.exit(1); });
