'use strict';
/**
 * Werewolf Online — game server.
 * The server is the Moderator: it holds all game state in memory, runs the phase
 * timers, and sends every player ONLY what that player is allowed to see.
 * The rules themselves are in game.js.
 */
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const Look = require('./public/avatar/look.js');
const R = require('./public/roles.js');
const Game = require('./game.js');

const PORT = Number(process.env.PORT) || 3000;
const MIN_PLAYERS = Number(process.env.MIN_PLAYERS) || 4;
const MAX_PLAYERS = 20;
// Lets the automated test run quickly. Leave at 1 for real games.
const TIME_SCALE = Number(process.env.TIME_SCALE) || 1;

const app = express();
app.use(require('compression')()); // about 4 times less to download for friends
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three', 'build'), { maxAge: '7d' }));
app.get('/health', (_req, res) => res.send('ok'));
/** The version that is really running: it stays the old one until the game is restarted. */
const VERSION = require('./public/version.js').number;
app.get('/version', (_req, res) => res.set('Cache-Control', 'no-store').json({ number: VERSION }));
/** The public link for friends, while play.js keeps one open. */
const link = require('./link.js');
app.get('/share', (_req, res) => res.set('Cache-Control', 'no-store').json({ url: link.get(PORT) }));
const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 10000,
  pingTimeout: 20000, // a hiccup of 20 seconds does not drop anyone
  maxHttpBufferSize: 1e5,
  // Big messages are squeezed for slow connections. No memory is kept between messages.
  perMessageDeflate: { threshold: 1024, serverNoContextTakeover: true, clientNoContextTakeover: true, zlibDeflateOptions: { level: 3 } },
});

// ---------------------------------------------------------------- constants
const DURATIONS = { reveal: 20, announce: 8, hanging: 14, hunter: 30, quickEnd: 3 };

const rooms = new Map();
const online = new Map(); // friendId -> Set of sockets

// ---------------------------------------------------------------- helpers
function makeCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do {
    code = Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join('');
  } while (rooms.has(code));
  return code;
}
const newId = () => crypto.randomBytes(6).toString('hex');
function clampInt(v, min, max, def) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
function cleanName(name) {
  return String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
}
const cleanText = (t) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
/** Where a walking player says they are, tidied, or null if it makes no sense. */
function cleanWalk(w) {
  if (!Array.isArray(w) || (w.length !== 6 && w.length !== 7) || !w.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const lim = (v, a, b, k = 100) => Math.round(Math.min(b, Math.max(a, v)) * k) / k;
  const [x, y, z, turn, speed, flags, seat = 0] = w; // seat: number of the swing or chair they are on, 0 for none
  return [lim(x, -400, 400), lim(y, -20, 120), lim(z, -400, 400), lim(turn % (Math.PI * 2), -7, 7), lim(speed, 0, 8), flags & 3, lim(seat, 0, 99, 1)];
}

/** Public friend code for a device. One-way, so it never exposes the secret token. */
function friendIdOf(token) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const h = crypto.createHash('sha256').update(`friend:${token}`).digest();
  const c = Array.from(h.subarray(0, 8), (b) => abc[b % 32]).join('');
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
const getP = (room, id) => room.players.find((p) => p.id === id);
const isToken = (t) => typeof t === 'string' && t.length >= 16 && t.length <= 100;
const reply = (cb, error) => { if (typeof cb === 'function') cb(error ? { error } : { ok: true }); };

function addLog(room, text) {
  room.log.push(text);
  if (room.log.length > 100) room.log.shift();
}

// ---------------------------------------------------------------- rooms
function createRoom() {
  const room = {
    code: makeCode(),
    hostId: null,
    players: [],
    phase: 'lobby',
    phaseEndsAt: null,
    phaseToken: 0,
    timer: null,
    settings: {
      autoRoles: true,
      roles: R.auto(6),
      day1Sec: 300,
      discussSec: 300,
      nightSec: 60,
      voteSec: 60,
      revealOnDeath: true,
    },
    day: 0,
    log: [],
    chat: [],
    roleCounts: null,
    g: null, // the running game, see game.js
    votes: {},
    skipVotes: new Set(),
    ready: new Set(),
    hunterId: null,
    nextPhase: null,
    announcement: null,
    winners: null,
    emptySince: null,
  };
  rooms.set(room.code, room);
  return room;
}

function deleteRoom(room) {
  clearTimeout(room.timer);
  rooms.delete(room.code);
  checkClaims(room);
}

const HOST_AWAY_MS = Number(process.env.HOST_AWAY_MS) || 30000; // phones drop out for a moment all the time
const LOBBY_SEAT_MS = Number(process.env.LOBBY_SEAT_MS) || 180000; // how long the lobby keeps an empty seat
function ensureHost(room) {
  const host = getP(room, room.hostId);
  if (host && (host.connected || Date.now() - (host.droppedAt || 0) < HOST_AWAY_MS)) return;
  const next = room.players.find((p) => p.connected);
  if (next) room.hostId = next.id;
  else if (!host) room.hostId = room.players[0] ? room.players[0].id : null;
}

function attachSocket(room, p, socket) {
  if (p.socketId && p.socketId !== socket.id) {
    const old = io.sockets.sockets.get(p.socketId);
    if (old) {
      old.data = {};
      old.emit('kicked', 'You joined from another tab or device.');
    }
  }
  p.socketId = socket.id;
  p.connected = true;
  p.voice = false;
  p.walk = null;
  p.ms = socket.lagMs ?? null;
  setQuality(p, 0, true);
  socket.data.code = room.code;
  socket.data.pid = p.id;
  room.emptySince = null;
  ensureHost(room);
}

/** Sit down (again): used by join and by an approved claim. */
function takeSeat(room, p, socket, look) {
  if (look) p.look = Look.clean(look);
  attachSocket(room, p, socket);
  shareLooks(room, p);
  broadcast(room);
  socket.emit('chatHistory', chatHistory(room, p));
}

// ---------------------------------------------------------------- claims: an offline player's seat, asked for from another device
const CLAIM_MS = Number(process.env.CLAIM_MS) || 60000;
const CLAIM_REST_MS = 20000; // after a "no", before anyone may ask for that seat again
const claims = new Map(); // id -> { id, room, p, hostId, hostSocket, socket, token, look, leave, timer }
const sameName = (room, name) => name && room.players.find((x) => x.name.toLowerCase() === name.toLowerCase());

/** Close a claim. The claimer hears why, unless there is no reason to give. */
function endClaim(c, error) {
  if (!claims.delete(c.id)) return;
  clearTimeout(c.timer);
  io.to(c.hostSocket).emit('claimGone', { id: c.id });
  if (error) c.socket.emit('claimEnded', { error });
}

/** Why this claim can no longer be granted, or null. */
function claimProblem(c) {
  const { room, p } = c;
  if (rooms.get(room.code) !== room) return 'That room is closed.';
  if (!room.players.includes(p)) return 'That seat is gone.';
  if (p.connected) return `${p.name} is already back in the game.`;
  if (room.hostId !== c.hostId) return 'The host changed. Please ask again.';
  const host = getP(room, c.hostId);
  if (!host.connected || host.socketId !== c.hostSocket) return 'The host lost the connection. Please ask again in a moment.';
  return null;
}
function checkClaims(room) {
  for (const c of claims.values()) {
    const why = c.room === room && claimProblem(c);
    if (why) endClaim(c, why);
  }
}

// ---------------------------------------------------------------- connection quality: 0 good, 1 slow, 2 bad
const QUALITY = ['good', 'slow', 'bad'];
function setQuality(p, q, fresh) {
  if (fresh) { p.jam = 0; p.walkKey = null; p.nextWalk = 0; }
  if (p.q === q) return;
  p.q = q;
  if (p.socketId) io.to(p.socketId).emit('quality', QUALITY[q]);
}
/** Worse at once, better only when clearly better, so it does not flicker. */
function rateConnection(p) {
  const level = (ms, jam) => (p.ms >= ms[1] || p.jam >= jam[1] ? 2 : p.ms >= ms[0] || p.jam >= jam[0] ? 1 : 0);
  const worst = level([250, 500], [0.35, 0.7]), best = level([190, 400], [0.12, 0.4]);
  setQuality(p, worst > p.q ? worst : Math.min(p.q, best));
}

// Everyone in a room sees everyone's connection speed.
setInterval(() => {
  for (const room of rooms.values()) {
    const list = room.players.filter((p) => p.connected && p.socketId && p.ms != null);
    if (!list.length) continue;
    const pings = Object.fromEntries(list.map((p) => [p.id, p.ms]));
    for (const p of room.players) if (p.connected && p.socketId) io.to(p.socketId).volatile.emit('pings', pings);
  }
}, 4000).unref();

// ---------------------------------------------------------------- characters
const looksOf = (list) => Object.fromEntries(list.map((p) => [p.id, (p.look ||= Look.fromId(p.id))]));

/** A player arrived or changed: show them to everyone, and show everyone to them. */
function shareLooks(room, p) {
  for (const x of room.players) if (x.socketId) io.to(x.socketId).emit('looks', looksOf(x === p ? room.players : [p]));
}

// Everyone walking in the village hears where the others are: about 12 times a second,
// less often on a slow connection, and once a second while nobody moves.
const WALK_EVERY = [80, 200, 400];
function sendWalkers(p, data, key, now) {
  const every = WALK_EVERY[p.q];
  if (now < p.nextWalk - 40 || (p.walkKey === key && now - p.walkAt < 1000)) return;
  const conn = io.sockets.sockets.get(p.socketId)?.conn;
  if (!conn) return;
  p.nextWalk = Math.max(p.nextWalk + every, now + every / 2);
  const stuck = !conn.transport.writable; // the last message has not even left yet
  p.jam = p.jam * 0.9 + (stuck ? 0.1 : 0);
  rateConnection(p);
  if (stuck) return; // it would be dropped
  p.walkKey = key;
  p.walkAt = now;
  io.to(p.socketId).volatile.compress(p.q > 0).emit('walkers', data);
}
setInterval(() => {
  for (const room of rooms.values()) {
    if (!room.walkers) continue;
    const list = room.players.filter((p) => p.walk && p.socketId);
    room.walkers = list.length > 0;
    if (!list.length) continue;
    const data = list.map((p) => [p.id, ...p.walk]);
    const key = JSON.stringify(data), now = Date.now();
    for (const p of list) sendWalkers(p, data, key, now);
  }
}, 80).unref();

function removePlayer(room, p) {
  room.players = room.players.filter((x) => x !== p);
  if (!room.players.length) return deleteRoom(room);
  ensureHost(room);
}

// ---------------------------------------------------------------- phases
function setPhase(room, phase, seconds, onEnd) {
  clearTimeout(room.timer);
  room.timer = null;
  room.phase = phase;
  const token = ++room.phaseToken;
  room.phaseEndsAt = seconds ? Date.now() + (seconds * 1000) / TIME_SCALE : null;
  if (seconds && onEnd) {
    room.timer = setTimeout(() => {
      if (room.phaseToken !== token || !rooms.has(room.code)) return;
      room.timer = null;
      try { onEnd(); } catch (e) { console.error(e); }
      broadcast(room);
    }, (seconds * 1000) / TIME_SCALE);
  }
}

/** Shorten the current phase to a few seconds (used when everyone has acted). */
function endPhaseSoon(room, onEnd) {
  const remaining = (room.phaseEndsAt || 0) - Date.now();
  if (remaining > (DURATIONS.quickEnd * 1000) / TIME_SCALE) {
    setPhase(room, room.phase, DURATIONS.quickEnd, onEnd);
  }
}

function startGame(room) {
  const n = room.players.length;
  if (n < MIN_PLAYERS) return `Need at least ${MIN_PLAYERS} players to start.`;
  const roles = room.settings.autoRoles ? R.auto(n) : room.settings.roles;
  const err = R.problem(roles, n);
  if (err) return err;

  Game.begin(room, R.fill(roles, n));
  room.players.forEach((p) => { p.walk = null; });
  room.log = [];
  room.chat = [];
  room.hunterId = null;
  room.winners = null;
  room.announcement = null;
  room.ready = new Set();
  addLog(room, `🎲 Game started with ${n} players.`);
  setPhase(room, 'reveal', DURATIONS.reveal, () => startFirstDay(room));
  return null;
}

function startFirstDay(room) {
  room.day = 1;
  startDiscussion(room);
}

function startNight(room) {
  Game.startNight(room);
  room.announcement = null;
  addLog(room, `🌙 Night ${room.day} falls.`);
  setPhase(room, 'night', room.settings.nightSec, () => resolveNight(room));
  endEarly(room);
}

/** Move on when everyone who is here has done their part. Offline players never hold up the game. */
function endEarly(room) {
  if (!room.players.some((p) => p.connected)) return;
  if (room.phase === 'reveal') {
    if (room.players.every((p) => !p.connected || room.ready.has(p.id))) startFirstDay(room);
  } else if (room.phase === 'discussion') {
    if (readyCount(room) && readyCount(room) === debaters(room).length) endDiscussion(room);
  } else if (room.phase === 'night') {
    if (Game.nightDone(room)) endPhaseSoon(room, () => resolveNight(room));
  } else if (room.phase === 'vote') {
    if (Game.voteDone(room)) endPhaseSoon(room, () => resolveVote(room));
  }
}

/** Shows the news, long enough for the narrator to finish the story. */
function announce(room, announcement, seconds = DURATIONS.announce) {
  const words = (announcement.say || '').split(/\s+/).length;
  seconds = Math.min(75, Math.max(seconds, Math.ceil(words / 1.8) + 4));
  announcement.lines.forEach((l) => addLog(room, l));
  room.announcement = announcement;
  setPhase(room, 'announce', seconds, () => continueFlow(room));
}

function resolveNight(room) {
  room.nextPhase = 'discussion';
  announce(room, Game.resolveNight(room));
}

/** After any deaths: let Hunters shoot, then bites and wounds, then check for a winner, then move on. */
function continueFlow(room) {
  const hunterId = room.g.hunters.shift();
  if (hunterId) {
    room.hunterId = hunterId;
    setPhase(room, 'hunter', DURATIONS.hunter, () => hunterShoot(room, null));
    return;
  }
  room.hunterId = null;
  if (room.nextPhase === 'dusk') {
    room.nextPhase = 'night';
    const news = Game.dusk(room);
    if (news) return announce(room, news);
  }
  const toNight = room.nextPhase === 'night';
  const winners = Game.winners(room, toNight && room.day >= Game.MAX_DAYS);
  if (winners) endGame(room, winners);
  else if (toNight) startNight(room);
  else startDiscussion(room);
}

function hunterShoot(room, targetId) {
  const news = Game.shoot(room, getP(room, room.hunterId), targetId ? getP(room, targetId) : null);
  room.hunterId = null;
  announce(room, news, DURATIONS.announce - 2);
}

/** Everyone who can talk the day through and is online. The day ends early once all of them are ready. */
const debaters = (room) => Game.present(room).filter((p) => p.connected);
const readyCount = (room) => debaters(room).filter((p) => room.skipVotes.has(p.id)).length;

function startDiscussion(room) {
  room.skipVotes = new Set();
  room.announcement = null;
  addLog(room, `🗣️ Day ${room.day} discussion begins.`);
  setPhase(room, 'discussion', room.day === 1 ? room.settings.day1Sec : room.settings.discussSec, () => endDiscussion(room));
}

/** Nobody is voted out on the first day. */
function endDiscussion(room) {
  if (room.day === 1) return startNight(room);
  Game.startVote(room);
  setPhase(room, 'vote', room.settings.voteSec, () => resolveVote(room));
  endEarly(room);
}

function resolveVote(room) {
  room.nextPhase = 'dusk';
  const alive = () => room.players.filter((p) => p.alive).length, before = alive(), news = Game.resolveVote(room);
  announce(room, news, alive() < before ? DURATIONS.hanging : DURATIONS.announce);
}

function endGame(room, winners) {
  room.winners = winners;
  room.announcement = null;
  const ids = new Set(winners.flatMap((w) => w.playerIds));
  for (const p of room.players) if (ids.has(p.id)) p.wins = (p.wins || 0) + 1;
  winners.forEach((w) => addLog(room, w.title));
  setPhase(room, 'over', 0);
}

function backToLobby(room) {
  room.players = room.players.filter((p) => p.connected);
  room.players.forEach((p) => { p.role = null; p.alive = true; });
  room.g = null;
  room.winners = null;
  room.announcement = null;
  room.roleCounts = null;
  room.hunterId = null;
  room.day = 0;
  room.log = [];
  ensureHost(room);
  setPhase(room, 'lobby', 0);
}

// ---------------------------------------------------------------- chat & voice rules
const isOpenPhase = (room) => room.phase === 'lobby' || room.phase === 'over';

/** Sent away for the day by the Old Hag. */
const isOut = (room, p) => p.alive && !isOpenPhase(room) && room.g.away.has(p.id);

/** A dead Hunter who still has to shoot must not learn anything from the dead. */
const stillToShoot = (room, p) => !p.alive && !isOpenPhase(room) && (room.hunterId === p.id || room.g.hunters.includes(p.id));

/** 'all', 'dead' (only the dead hear it), or null (must stay silent). */
function chatChannel(room, p) {
  if (isOpenPhase(room)) return 'all';
  if (stillToShoot(room, p)) return null;
  if (!p.alive) return 'dead';
  return room.phase === 'night' || isOut(room, p) || room.g.silenced.has(p.id) ? null : 'all';
}
const canSeeChat = (room, p, m) => !m.dead || room.phase === 'over' || (room.phase !== 'lobby' && !p.alive && !stillToShoot(room, p));
const chatHistory = (room, p) => room.chat.filter((m) => canSeeChat(room, p, m));

/** Who may hear this player's microphone right now. */
function voiceTargets(room, me) {
  const channel = chatChannel(room, me);
  if (!me.voice || !channel) return [];
  return room.players
    .filter((p) => p !== me && p.voice && !isOut(room, p) && (channel === 'all' || (!p.alive && !stillToShoot(room, p))))
    .map((p) => p.id);
}

// ---------------------------------------------------------------- views
function viewFor(room, me) {
  const inGame = room.phase !== 'lobby';
  const over = room.phase === 'over';
  const seeAll = over || (inGame && !me.alive && !stillToShoot(room, me));
  const seesSetup = room.phase === 'lobby' && room.hostId === me.id;
  const g = room.g;
  const players = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    connected: p.connected,
    walking: !!p.walk,
    friendId: (p.friendId ||= friendIdOf(p.token)),
    role: inGame && (p.id === me.id || seeAll || g.revealed.has(p.id) ||
      (!p.alive && room.settings.revealOnDeath)) ? p.role : null,
    // For the death scene. The news already says how they died; a werewolf only shows when roles are revealed on death.
    cause: inGame && !p.alive ? g.cause[p.id] || null : null,
    beast: inGame && !p.alive && room.settings.revealOnDeath && R.WOLVES.includes(p.role),
    marks: inGame ? Game.marksFor(room, me, p) : [],
    away: isOut(room, p),
    silenced: inGame && !over && p.alive && g.silenced.has(p.id),
    wins: p.wins || 0,
  }));
  const v = {
    code: room.code,
    phase: room.phase,
    phaseEndsAt: room.phaseEndsAt,
    serverNow: Date.now(),
    day: room.day,
    hostId: room.hostId,
    meId: me.id,
    // Which roles are in play is secret: only the host sees them, while picking. Everyone sees them once it is over.
    settings: seesSetup ? room.settings : { ...room.settings, roles: null, autoRoles: null },
    roleCounts: over ? room.roleCounts : null,
    minPlayers: MIN_PLAYERS,
    players,
    notes: inGame ? Game.notesFor(room, me) : [],
    seats: inGame ? g.seats : [],
    firstDay: inGame && room.day === 1,
    letters: inGame ? g.letters : [],
    ghost: inGame && !over && me.role === 'ghost' ? { canSend: Game.canSendLetter(room, me) } : null,
    log: room.log.slice(-40),
    announcement: room.announcement,
    winner: room.winners ? room.winners[0].team : null,
    winners: room.winners,
    hunterId: room.hunterId,
    chat: { canSend: !!chatChannel(room, me), channel: chatChannel(room, me) },
    voice: {
      joined: !!me.voice,
      members: room.players.filter((p) => p.voice).map((p) => p.id),
      sendTo: voiceTargets(room, me),
    },
  };
  if (room.phase === 'reveal') {
    v.ready = { count: room.ready.size, total: room.players.length, me: room.ready.has(me.id) };
  }
  if (room.phase === 'night' && me.alive) {
    const packVotes = Game.packVotes(room, me);
    v.night = { tasks: Game.tasksFor(room, me), ...(packVotes && { packVotes }) };
  }
  if (room.phase === 'discussion') {
    v.skip = { count: readyCount(room), needed: debaters(room).length, me: room.skipVotes.has(me.id) };
  }
  if (room.phase === 'vote') {
    v.votes = Game.votesFor(room, me);
    v.vote = Game.voteInfo(room, me);
  }
  return v;
}

function broadcast(room) {
  if (!rooms.has(room.code)) return;
  checkClaims(room); // the host may have changed, or the player may be back
  for (const p of room.players) {
    if (p.connected && p.socketId) io.to(p.socketId).emit('state', viewFor(room, p));
  }
}

// ---------------------------------------------------------------- sockets
io.on('connection', (socket) => {
  // An empty message must never reach a handler as null: reading from it would stop the whole server.
  socket.use((packet, next) => {
    if (packet[1] === null && packet[0] !== 'walk' && packet[0] !== 'lag') packet[1] = {};
    next();
  });
  const ctx = () => {
    const room = rooms.get(socket.data.code);
    const p = room && getP(room, socket.data.pid);
    return p ? { room, p } : {};
  };
  const isHost = (room, p) => room.hostId === p.id;
  let self = null; // { id, name } once this device has said hello

  const buckets = {};
  /** Simple flood guard: at most `max` events of this kind per 5 seconds. */
  function tooFast(kind, max) {
    const now = Date.now();
    const b = buckets[kind];
    if (!b || now - b.start > 5000) { buckets[kind] = { start: now, n: 1 }; return false; }
    return ++b.n > max;
  }

  function leaveCurrent() {
    const { room, p } = ctx();
    socket.data = {};
    if (!room) return;
    if (room.phase === 'lobby') removePlayer(room, p);
    else { p.connected = false; p.droppedAt = 0; p.voice = false; p.walk = null; p.socketId = null; ensureHost(room); endEarly(room); }
    if (!room.players.some((x) => x.connected)) room.emptySince = Date.now();
    broadcast(room);
  }

  socket.on('create', ({ name, token, look } = {}, cb) => {
    name = cleanName(name);
    if (!name) return reply(cb, 'Enter your name first.');
    dropClaim();
    leaveCurrent();
    const room = createRoom();
    const p = { id: newId(), token: String(token || newId()), name, socketId: null, connected: false, role: null, alive: true };
    room.players.push(p);
    room.hostId = p.id;
    if (look) p.look = Look.clean(look);
    attachSocket(room, p, socket);
    shareLooks(room, p);
    broadcast(room);
    reply(cb);
  });

  socket.on('join', ({ code, name, token, look } = {}, cb) => {
    code = String(code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return reply(cb, 'Room not found. Check the code.');
    token = String(token || '');
    let p = token && room.players.find((x) => x.token === token);
    if (!p) {
      name = cleanName(name);
      if (!name) return reply(cb, 'Enter your name first.');
      const namesake = sameName(room, name);
      if (namesake && !namesake.connected) {
        if (typeof cb === 'function') cb({ error: `${namesake.name} is offline in this room. If that is you, ask the host to let you in.`, claim: true });
        return;
      }
      if (namesake && room.phase !== 'lobby') return reply(cb, `${namesake.name} still looks connected. If that is you, try again in half a minute.`);
      if (room.phase !== 'lobby') return reply(cb, 'A game is in progress. Join when it ends.');
      if (room.players.length >= MAX_PLAYERS) return reply(cb, 'This room is full.');
      if (room.players.some((x) => x.name.toLowerCase() === name.toLowerCase())) return reply(cb, 'That name is taken in this room.');
      p = { id: newId(), token: token || newId(), name, socketId: null, connected: false, role: null, alive: true };
      room.players.push(p);
    }
    if (socket.data.code && socket.data.code !== room.code) leaveCurrent();
    dropClaim();
    takeSeat(room, p, socket, look);
    reply(cb);
  });

  // ---------------------------------------------------------- coming back
  /** Is my last game still there? Says nothing else about the room. */
  socket.on('peek', (d, cb) => {
    if (typeof cb !== 'function') return;
    const { code, token } = d || {};
    const room = !tooFast('peek', 5) && typeof code === 'string' && rooms.get(code.toUpperCase());
    if (!room) return cb({ ok: false });
    cb({ ok: true, phase: room.phase, mine: isToken(token) && room.players.some((x) => x.token === token) });
  });

  /** Forget what this socket is asking for. */
  function dropClaim() {
    for (const c of claims.values()) if (c.socket === socket) endClaim(c);
  }
  socket.on('claimSeat', (d, cb) => {
    const { code, name, token, look } = d || {};
    if (tooFast('claim', 3)) return reply(cb, 'Slow down a little.');
    if (typeof code !== 'string' || code.length > 8 || typeof name !== 'string' || name.length > 64 || !isToken(token)) return reply(cb, 'That did not work. Reload the page and try again.');
    const room = rooms.get(code.toUpperCase().trim());
    if (!room) return reply(cb, 'Room not found. Check the code.');
    if (ctx().room === room) return reply(cb, 'You are already in this room.');
    const p = sameName(room, cleanName(name));
    if (!p || p.connected || room.players.some((x) => x.token === token)) return reply(cb, 'There is no empty seat with that name.');
    const open = [...claims.values()];
    if (open.some((c) => c.socket === socket)) return reply(cb, 'You are already asking for a seat.');
    if (open.some((c) => c.p === p)) return reply(cb, 'Someone is already asking for that seat.');
    if (Date.now() < (p.claimRest || 0)) return reply(cb, 'The host just said no. Wait a little before you ask again.');
    const host = getP(room, room.hostId);
    if (!host || !host.connected) return reply(cb, 'Nobody in the room can let you in right now.');
    const c = { id: newId(), room, p, hostId: host.id, hostSocket: host.socketId, socket, token, look, leave: leaveCurrent };
    c.timer = setTimeout(() => endClaim(c, 'The host did not answer. You can ask again.'), CLAIM_MS);
    claims.set(c.id, c);
    io.to(host.socketId).emit('claim', { id: c.id, name: p.name });
    reply(cb);
  });
  socket.on('cancelClaim', (_d, cb) => { dropClaim(); reply(cb); });
  socket.on('answerClaim', (d, cb) => {
    const { id, ok } = d || {};
    const c = claims.get(id);
    if (!c || c.hostSocket !== socket.id) return reply(cb, 'That request is over.');
    const { room, p } = ctx();
    let why = claimProblem(c);
    if (!why && (room !== c.room || p.id !== c.hostId)) why = 'The host changed. Please ask again.';
    if (!why && c.room.players.some((x) => x.token === c.token)) why = 'You already have a seat in this room.';
    if (why) { endClaim(c, why); return reply(cb, 'That request is over.'); }
    if (ok !== true) {
      c.p.claimRest = Date.now() + CLAIM_REST_MS;
      endClaim(c, 'The host said no.');
      return reply(cb);
    }
    endClaim(c);
    c.leave(); // whatever other room the claimer was in
    c.p.token = c.token; // the old device can no longer use this seat
    c.p.friendId = null;
    c.socket.emit('claimed', { code: c.room.code });
    takeSeat(c.room, c.p, c.socket, c.look);
    reply(cb);
  });

  /** Round trip check. The answer times it; the number is what the device measured so far. */
  socket.on('lag', (ms, cb) => {
    if (tooFast('lag', 12)) return;
    if (typeof cb === 'function') cb();
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return;
    socket.lagMs = clampInt(ms, 0, 9999, 0);
    const { p } = ctx();
    if (p) { p.ms = socket.lagMs; rateConnection(p); }
  });

  socket.on('leave', (_d, cb) => { leaveCurrent(); reply(cb); });

  socket.on('settings', (s = {}, cb) => {
    const { room, p } = ctx();
    if (!room || !isHost(room, p) || room.phase !== 'lobby') return reply(cb, 'Only the host can change settings.');
    const cur = room.settings;
    if (typeof s.autoRoles === 'boolean') cur.autoRoles = s.autoRoles;
    if (typeof s.revealOnDeath === 'boolean') cur.revealOnDeath = s.revealOnDeath;
    if (s.roles && typeof s.roles === 'object') cur.roles = R.clean(s.roles);
    if (s.day1Sec !== undefined) cur.day1Sec = clampInt(s.day1Sec, 30, 900, cur.day1Sec);
    if (s.nightSec !== undefined) cur.nightSec = clampInt(s.nightSec, 15, 180, cur.nightSec);
    if (s.discussSec !== undefined) cur.discussSec = clampInt(s.discussSec, 30, 900, cur.discussSec);
    if (s.voteSec !== undefined) cur.voteSec = clampInt(s.voteSec, 15, 300, cur.voteSec);
    broadcast(room);
    reply(cb);
  });

  socket.on('kick', ({ playerId } = {}, cb) => {
    const { room, p } = ctx();
    if (!room || !isHost(room, p) || room.phase !== 'lobby') return reply(cb, 'Only the host can kick in the lobby.');
    const target = getP(room, playerId);
    if (!target || target === p) return reply(cb, 'Invalid player.');
    const s = target.socketId && io.sockets.sockets.get(target.socketId);
    if (s) { s.data = {}; s.emit('kicked', 'The host removed you from the room.', true); }
    removePlayer(room, target);
    broadcast(room);
    reply(cb);
  });

  socket.on('start', (_d, cb) => {
    const { room, p } = ctx();
    if (!room || !isHost(room, p) || room.phase !== 'lobby') return reply(cb, 'Only the host can start.');
    const err = startGame(room);
    if (!err) broadcast(room);
    reply(cb, err);
  });

  socket.on('ready', (_d, cb) => {
    const { room, p } = ctx();
    if (!room || room.phase !== 'reveal') return reply(cb);
    room.ready.add(p.id);
    endEarly(room);
    broadcast(room);
    reply(cb);
  });

  socket.on('nightAction', (d, cb) => {
    const { room, p } = ctx();
    if (!room) return reply(cb, 'Not in a room.');
    const err = room.phase === 'night' ? Game.act(room, p, d || {}) : 'You have no action right now.';
    if (!err) { endEarly(room); broadcast(room); }
    reply(cb, err);
  });

  socket.on('skipDiscussion', (_d, cb) => {
    const { room, p } = ctx();
    if (!room || room.phase !== 'discussion') return reply(cb);
    if (isHost(room, p) && _d && _d.force) endDiscussion(room);
    else if (p.alive && !isOut(room, p)) {
      if (room.skipVotes.has(p.id)) room.skipVotes.delete(p.id);
      else room.skipVotes.add(p.id);
      endEarly(room);
    }
    broadcast(room);
    reply(cb);
  });

  /** The host may cut a long death story short. */
  socket.on('skipStory', (_d, cb) => {
    const { room, p } = ctx();
    if (!room || !isHost(room, p)) return reply(cb, 'Only the host can do that.');
    if (room.phase === 'announce') { continueFlow(room); broadcast(room); }
    reply(cb);
  });

  socket.on('vote', ({ targetId } = {}, cb) => {
    const { room, p } = ctx();
    if (!room) return reply(cb, 'Not in a room.');
    const err = room.phase === 'vote' ? Game.castVote(room, p, targetId) : 'You cannot vote right now.';
    if (!err) { endEarly(room); broadcast(room); }
    reply(cb, err);
  });

  socket.on('ghostLetter', (d, cb) => {
    const { room, p } = ctx();
    if (!room) return reply(cb, 'Not in a room.');
    const err = Game.sendLetter(room, p, d && d.letter);
    if (!err) broadcast(room);
    reply(cb, err);
  });

  socket.on('hunterShoot', ({ targetId } = {}, cb) => {
    const { room, p } = ctx();
    if (!room || room.phase !== 'hunter' || room.hunterId !== p.id) return reply(cb, 'You cannot shoot now.');
    const t = targetId && getP(room, targetId);
    if (targetId && (!t || !t.alive)) return reply(cb, 'Pick a living player.');
    hunterShoot(room, targetId || null);
    broadcast(room);
    reply(cb);
  });

  socket.on('backToLobby', (_d, cb) => {
    const { room, p } = ctx();
    if (!room || !isHost(room, p)) return reply(cb, 'Only the host can do that.');
    backToLobby(room);
    broadcast(room);
    reply(cb);
  });

  // ---------------------------------------------------------- characters & walking together
  socket.on('look', ({ look } = {}, cb) => {
    const { room, p } = ctx();
    if (!room) return reply(cb, 'Not in a room.');
    if (tooFast('look', 10)) return reply(cb, 'Slow down a little.');
    p.look = Look.clean(look, p.look);
    shareLooks(room, p);
    reply(cb);
  });
  // [x, y, z, facing, speed, flags, seat], or null when they stop walking.
  socket.on('walk', (w) => {
    const { room, p } = ctx();
    if (!room || tooFast('walk', 110)) return;
    const next = isOpenPhase(room) ? cleanWalk(w) : null;
    const changed = !next !== !p.walk;
    if (changed) { p.walkKey = null; p.jam = 0; }
    p.walk = next;
    if (next) room.walkers = true;
    if (changed) broadcast(room);
  });

  // ---------------------------------------------------------- chat & voice
  socket.on('chat', ({ text, quick } = {}, cb) => {
    const { room, p } = ctx();
    if (!room) return reply(cb, 'Not in a room.');
    const channel = chatChannel(room, p);
    if (!channel) return reply(cb, room.phase === 'night' ? 'The living stay silent at night.' : isOut(room, p) ? 'You are away until the vote is over.' : 'You are silenced today.');
    text = cleanText(text);
    if (!text) return reply(cb, 'Type a message first.');
    if (tooFast('chat', 6)) return reply(cb, 'Slow down a little.');
    const m = { id: newId(), from: p.id, name: p.name, text, quick: !!quick, dead: channel === 'dead', at: Date.now() };
    room.chat.push(m);
    if (room.chat.length > 100) room.chat.shift();
    for (const x of room.players) {
      if (x.socketId && canSeeChat(room, x, m)) io.to(x.socketId).emit('chat', m);
    }
    reply(cb);
  });

  function setVoice(on, cb) {
    const { room, p } = ctx();
    if (!room) return reply(cb, 'Not in a room.');
    p.voice = on;
    broadcast(room);
    reply(cb);
  }
  socket.on('voiceJoin', (_d, cb) => setVoice(true, cb));
  socket.on('voiceLeave', (_d, cb) => setVoice(false, cb));
  socket.on('voiceSignal', ({ to, data } = {}, cb) => {
    const { room, p } = ctx();
    const t = room && getP(room, to);
    if (!t || !p.voice || !t.voice || !t.socketId || tooFast('signal', 600)) return reply(cb, 'Voice is not available.');
    io.to(t.socketId).emit('voiceSignal', { from: p.id, data });
    reply(cb);
  });

  // ---------------------------------------------------------- friends
  function goOffline() {
    const set = self && online.get(self.id);
    if (!set) return;
    set.delete(socket);
    if (!set.size) online.delete(self.id);
  }
  socket.on('hello', ({ token, name } = {}, cb) => {
    if (typeof cb !== 'function') return;
    token = String(token || '');
    if (token.length < 16) return cb({ error: 'Bad device token.' });
    goOffline();
    self = { id: friendIdOf(token), name: cleanName(name) || 'Someone' };
    if (!online.has(self.id)) online.set(self.id, new Set());
    online.get(self.id).add(socket);
    cb({ ok: true, friendId: self.id });
  });

  /** Relay an event to every open tab of a friend. Returns an error text or null. */
  function sendToFriend(to, event, data) {
    if (!self) return 'Not connected yet. Try again.';
    if (to === self.id) return "That's your own code.";
    if (tooFast('friends', 10)) return 'Slow down a little.';
    const set = online.get(String(to || ''));
    if (!set) return 'They are not online right now.';
    for (const s of set) s.emit(event, { from: self, ...data });
    return null;
  }
  socket.on('friendRequest', ({ to, playerId } = {}, cb) => {
    const { room } = ctx();
    const target = playerId && room && getP(room, playerId);
    if (target) to = friendIdOf(target.token);
    const err = sendToFriend(to, 'friendRequest');
    if (typeof cb !== 'function') return;
    if (err) return cb({ error: err });
    const [first] = online.get(to);
    cb({ ok: true, to: { id: to, name: target ? target.name : first.friendName() } });
  });
  socket.friendName = () => (self ? self.name : 'Someone');
  socket.on('friendAccept', ({ to } = {}, cb) => reply(cb, sendToFriend(to, 'friendAccepted')));
  socket.on('friendInvite', ({ to } = {}, cb) => {
    const { room } = ctx();
    if (!room || room.phase !== 'lobby') return reply(cb, 'Open a room first, then invite.');
    reply(cb, sendToFriend(to, 'friendInvite', { code: room.code }));
  });
  socket.on('dm', ({ to, text } = {}, cb) => {
    text = cleanText(text);
    if (!text) return reply(cb, 'Type a message first.');
    reply(cb, sendToFriend(to, 'dm', { text, at: Date.now() }));
  });
  socket.on('presence', ({ ids } = {}, cb) => {
    if (typeof cb !== 'function') return;
    const res = {};
    for (const id of Array.isArray(ids) ? ids.slice(0, 200) : []) {
      const set = online.get(String(id));
      if (set) res[id] = { inRoom: [...set].some((s) => !!s.data.code) };
    }
    cb({ ok: true, online: res });
  });

  socket.on('disconnect', () => {
    goOffline();
    dropClaim();
    const { room, p } = ctx();
    if (!room) return;
    p.connected = false;
    p.voice = false;
    p.walk = null;
    p.socketId = null;
    p.ms = null;
    const at = p.droppedAt = Date.now();
    if (room.hostId === p.id) {
      setTimeout(() => {
        if (!rooms.has(room.code) || p.connected || room.hostId !== p.id) return;
        ensureHost(room);
        if (room.hostId !== p.id) broadcast(room);
      }, HOST_AWAY_MS + 50);
    }
    if (!room.players.some((x) => x.connected)) room.emptySince = Date.now();
    endEarly(room);
    if (room.phase === 'lobby') {
      // Give them time to come back (phone screen lock, refresh, bad network...) before removing.
      setTimeout(() => {
        if (rooms.has(room.code) && room.phase === 'lobby' && !p.connected && p.droppedAt === at && room.players.includes(p)) {
          removePlayer(room, p);
          broadcast(room);
        }
      }, LOBBY_SEAT_MS);
    }
    broadcast(room);
  });
});

// Delete rooms that have had nobody connected for 15 minutes.
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.emptySince && now - room.emptySince > 15 * 60 * 1000) deleteRoom(room);
  }
}, 60000).unref();

server.listen(PORT, () => {
  console.log(`🐺 Werewolf server running at http://localhost:${PORT}`);
});

module.exports = { server, rooms };
