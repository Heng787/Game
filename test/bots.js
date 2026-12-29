/**
 * Fill a room with bot players so you can try the game alone.
 *   node test/bots.js ROOMCODE [count] [url]
 * Bots auto-ready, take random night actions, and vote randomly.
 */
'use strict';
const { io } = require('socket.io-client');
const choices = require('./act.js');

const code = (process.argv[2] || '').toUpperCase();
const count = Number(process.argv[3]) || 4;
const url = process.argv[4] || 'http://localhost:3000';
if (!code) {
  console.log('Usage: node test/bots.js ROOMCODE [count] [url]');
  process.exit(1);
}

const later = (fn) => setTimeout(fn, 800 + Math.random() * 2500);
const NAMES = ['Bot Ana', 'Bot Ben', 'Bot Cleo', 'Bot Duke', 'Bot Ema', 'Bot Fox', 'Bot Gil', 'Bot Hex', 'Bot Ivo', 'Bot Jun'];

for (let i = 0; i < count; i++) {
  const name = NAMES[i % NAMES.length];
  const socket = io(url, { transports: ['websocket'], forceNew: true });
  const done = new Set();
  let latest = null;
  socket.on('connect', () => {
    socket.emit('join', { code, name, token: `bot-${code}-${i}` }, (r) => {
      if (r && r.error) { console.log(`${name}: ${r.error}`); socket.close(); } else console.log(`${name} joined ${code}`);
    });
  });
  socket.on('kicked', () => socket.close());
  socket.on('state', (s) => {
    latest = s;
    if (s.phase === 'lobby') done.clear();
    for (const [key] of choices(s)) {
      if (done.has(key)) continue;
      done.add(key);
      // Choose again when it is time to act: the pack may have moved on by then.
      later(() => {
        const now = choices(latest).find((c) => c[0] === key);
        if (now) socket.emit(now[1], now[2], () => {});
      });
    }
  });
}
