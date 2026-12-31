/**
 * Automated end-to-end test: bots play full games with random setups in several rooms
 * at once, and every state they receive is checked for secrets they must not know.
 *   node test/simulate.js
 */
'use strict';
process.env.PORT = '3999';
process.env.TIME_SCALE = '60';
const { server, rooms } = require('../server.js');
const R = require('../public/roles.js');
const { CAUSES } = require('../stories.js');
const { io } = require('socket.io-client');
const choices = require('./act.js');

const ROOMS = 6, GAMES = 4;
const NAMES = ['Alice', 'Bob', 'Cara', 'Dan', 'Eve', 'Finn', 'Gus', 'Hana', 'Ivy', 'Jon', 'Kim', 'Leo', 'Mia', 'Ned'];
const fail = (msg) => { console.error('FAIL:', msg); process.exit(1); };
const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data || {}, res));
const wins = {}, played = new Set();
const seen = new Set();
let games = 0, beasts = 0;

function randomSetup(n) {
  for (;;) {
    const roles = {};
    for (let i = 0; i < n - 1; i++) {
      const id = R.IDS[Math.floor(Math.random() * R.IDS.length)];
      if ((roles[id] || 0) < R.ROLES[id].max) roles[id] = (roles[id] || 0) + 1;
    }
    if (!R.problem(roles, n)) return R.clean(roles);
  }
}

// Which roles may hold a mark. The other marks belong to choices or results of any role held before.
const HOLDERS = { 'Your pack': R.WOLVES, 'Fellow Mason': ['mason'], 'Fellow Vampire': ['vampire'], Werewolf: ['minion', 'seer'], 'Will die after the vote': ['vampire'] };
const NAMED = /^(\{prince\}|\{blast\} .+ fired|\{hunter\} .+, the Hunter)/; // the Prince and the Hunter show themselves
const ROLE_NAMES = new RegExp(`\\b(${R.IDS.map((id) => R.ROLES[id].name.replace(/\./g, '\\.')).join('|')})\\b`);

function checkLeaks(name, s) {
  // Which roles are in the game stays secret until the end. Only the host knows, while picking.
  if (s.roleCounts && s.phase !== 'over') fail('the roles in play are known too early');
  if ((s.settings.roles || s.settings.autoRoles !== null) && !(s.phase === 'lobby' && s.hostId === s.meId)) fail(`${name} sees the picked roles`);
  if (s.phase === 'lobby') return;
  const room = rooms.get(s.code), me = s.players.find((p) => p.id === s.meId), who = `${name} (${me.role})`;
  if (!room || room.phase !== s.phase) return;
  if (s.phase !== 'over' && s.winners) fail('winners are known before the end');
  if (s.hunterId === me.id && !s.settings.revealOnDeath && s.players.some((p) => p !== me && p.role && !room.g.revealed.has(p.id))) fail(`${who} sees roles before the last shot`);
  for (const p of s.players) { // death scenes: a cause only for the dead, a werewolf only when roles are revealed
    if (!!p.cause === p.alive || (p.cause && !CAUSES[p.cause])) fail(`${p.name} is ${p.alive ? 'alive' : 'dead'} with cause ${p.cause}`);
    if (p.beast && (p.alive || !s.settings.revealOnDeath || !R.WOLVES.includes(p.role))) fail(`${who} sees ${p.name} as a werewolf`);
    if (!p.alive && s.settings.revealOnDeath && R.WOLVES.includes(p.role) && !p.beast) fail(`${p.name} should turn into a werewolf`);
    if (p.beast) beasts++;
    if (p.cause) seen.add(p.cause);
  }
  if (s.phase === 'over' || !me.alive) return; // they may see every role
  const prince = (p) => p.role === 'prince' && room.g.revealed.has(p.id);
  for (const p of s.players) {
    if (p !== me && p.role && !prince(p) && (p.alive || !s.settings.revealOnDeath)) fail(`${who} sees that ${p.name} is ${p.role}`);
    for (const m of p.marks) if (HOLDERS[m.text] && ![me.role, ...(m.text === 'Werewolf' ? room.g.me[me.id].was : [])].some((r) => HOLDERS[m.text].includes(r))) fail(`${who} has the mark "${m.text}" on ${p.name}`);
  }
  if (s.night && s.night.packVotes && !R.WOLVES.includes(me.role) && me.role !== 'vampire') fail(`${who} sees the pack's votes`);
  if (s.ghost && me.role !== 'ghost') fail(`${who} may write letters`);
  if (s.announcement && !s.settings.revealOnDeath) {
    for (const l of s.announcement.lines) if (!NAMED.test(l) && ROLE_NAMES.test(l)) fail(`telling line: ${l}`);
    for (const l of s.announcement.say.split('\n')) if (!/the Prince/.test(l) && ROLE_NAMES.test(l)) fail(`telling story: ${l}`);
  }
  for (const k of ['g', 'token', 'nextPhase']) if (k in s || s.players.some((p) => k in p)) fail(`state holds ${k}`);
}

async function playRoom(r) {
  const n = 6 + Math.floor(Math.random() * 9), bots = [];
  let over;
  for (const name of NAMES.slice(0, n)) {
    const socket = io('http://localhost:3999', { transports: ['websocket'], forceNew: true });
    const bot = { name, socket, done: new Set() };
    socket.on('state', (s) => {
      bot.state = s;
      checkLeaks(name, s);
      if (s.phase === 'over' && bot === bots[0]) over(s);
      if (s.phase === 'lobby' || s.phase === 'over') return bot.done.clear();
      if (s.phase === 'announce' && r % 2) { // in half of the rooms the host skips the stories; guests cannot
        if (bot === bots[1]) emit(socket, 'skipStory').then((a) => { if (!a.error) fail('a guest skipped the story'); });
        if (bot === bots[0]) setTimeout(() => emit(socket, 'skipStory'), 60);
      }
      for (const [key, event, data] of choices(s)) {
        if (bot.done.has(key)) continue;
        bot.done.add(key);
        // The pack may change its mind, or the phase may end, while a message is on its way.
        emit(socket, event, data).then((a) => {
          if (a.error && !['wolf2', 'wolf3'].includes(data.task) && bot.state.phase === s.phase) fail(`${name} ${event} ${JSON.stringify(data)}: ${a.error}`);
        });
      }
    });
    bots.push(bot);
    const a = await emit(socket, bots.length > 1 ? 'join' : 'create', { code: bots[0].state?.code, name, token: `sim-${r}-${name}` });
    if (a.error) fail(a.error);
    while (!bot.state) await new Promise((res) => setTimeout(res, 5));
  }
  const host = bots[0].socket;
  if (!r) {
    const dupe = io('http://localhost:3999', { transports: ['websocket'], forceNew: true });
    if (!(await emit(dupe, 'join', { code: bots[0].state.code, name: 'alice', token: 'other' })).error) fail('duplicate name was accepted');
    dupe.close();
  }
  for (let i = 0; i < GAMES; i++) {
    const ended = new Promise((res) => { over = res; });
    await emit(host, 'settings', { autoRoles: i === 0, roles: randomSetup(n), revealOnDeath: i % 2 === 0 });
    const a = await emit(host, 'start');
    if (a.error) fail(a.error);
    const s = await ended;
    games++;
    wins[s.winner] = (wins[s.winner] || 0) + 1;
    Object.keys(s.roleCounts).forEach((id) => played.add(id));
    if (!s.winners.length || s.winner !== s.winners[0].team) fail('bad winners');
    console.log(`ok   ${s.code}: ${n} players, ${s.day} days, won by ${s.winners.map((w) => w.team).join(' + ')}`);
    await emit(host, 'backToLobby');
  }
  bots.forEach((b) => b.socket.close());
}

setTimeout(() => fail('timed out'), 55000).unref();
Promise.all(Array.from({ length: ROOMS }, (_, r) => playRoom(r))).then(() => {
  console.log(`${games} games finished, ${played.size} of ${R.IDS.length} roles played. Wins:`, wins);
  if (!beasts) fail('no werewolf ever turned');
  console.log(`Deaths seen: ${[...seen].sort().join(', ')}`);
  server.close();
  process.exit(0);
}, (e) => fail(e.stack));
