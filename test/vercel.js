/**
 * Checks what Vercel needs: server.js must hand over the HTTP server itself
 * (anything else crashes with FUNCTION_INVOCATION_FAILED), the game must work over
 * WebSocket alone, and the ZIP is off because Vercel rewrites the files in it.
 *   node test/vercel.js
 */
'use strict';
const assert = require('assert');
const http = require('http');
process.env.PORT = '3988';
process.env.VERCEL = '1';
const entry = require('../server.js');
const { io } = require('socket.io-client');

async function main() {
  assert.ok(entry instanceof http.Server, 'server.js exports the server');
  assert.strictEqual(entry.server, entry);
  assert.ok(entry.rooms instanceof Map);
  if (!entry.listening) await new Promise((r) => entry.once('listening', r));
  const at = 'http://localhost:3988';
  for (const p of ['/', '/health', '/socket.io/socket.io.js', '/vendor/three/three.module.js']) assert.strictEqual((await fetch(at + p)).status, 200, p);
  for (const p of ['/download', '/download/info']) assert.strictEqual((await fetch(at + p)).status, 503, p);
  const s = io(at, { transports: ['websocket'], forceNew: true, reconnection: false });
  await new Promise((ok, no) => { s.on('connect', ok); s.on('connect_error', no); });
  const hello = await new Promise((r) => s.emit('hello', { name: 'Anna', session: '' }, r));
  assert.ok(hello.ok);
  s.close();
  console.log('ok   Vercel: exports the server, WebSocket only, no ZIP');
}
main().then(() => process.exit(0), (e) => { console.error('FAIL', e); process.exit(1); });
