'use strict';
/**
 * Player accounts, kept in one file on the host's PC: names, hashed passwords,
 * sign-ins, friends and messages. Nothing here knows about sockets (see friends.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const DAY = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 60; // since it was last used
const MAX = { accounts: 2000, sessions: 10, friends: 200, waiting: 50, messages: 50, allMessages: 20000, news: 20 };
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', '11111111', '00000000', 'qwertyui', 'qwerty123', 'qwertyuiop', 'iloveyou', 'werewolf', 'abcd1234', '1q2w3e4r']);

/** An error whose text may be shown to the player. */
class Problem extends Error {}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const isText = (v) => typeof v === 'string';
const isHash = (h) => !!h && isText(h.salt) && isText(h.hash) && h.hash.length === 64;
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function goodUsername(v) {
  if (!isText(v) || !/^[A-Za-z0-9_]{3,16}$/.test(v)) throw new Problem('A username has 3 to 16 letters, numbers or _.');
  return v;
}
function goodPassword(v, username) {
  if (!isText(v) || v.length < 8) throw new Problem('Use at least 8 characters for the password.');
  if (v.length > 100) throw new Problem('Use at most 100 characters for the password.');
  if (COMMON.has(v.toLowerCase()) || v.toLowerCase() === username.toLowerCase()) throw new Problem('That password is too easy to guess.');
  return v;
}
/** 20 letters and digits that are hard to mix up: about 100 bits, so it cannot be guessed. */
function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => abc[crypto.randomInt(32)]).join('')).join('-');
}
const flatCode = (c) => (isText(c) ? c.slice(0, 60).toUpperCase().replace(/[^A-Z0-9]/g, '') : '');

function createAccounts(dir = process.env.WW_DATA || path.join(os.homedir(), '.werewolf-online')) {
  const file = path.join(dir, 'accounts.json');
  const users = new Map(); // id -> user
  const names = new Map(); // lower case username -> user, or null while it is being made
  const sessions = new Map(); // hash of the token -> { user, hash, used }
  const threads = new Map(); // "id|id" -> [{ from, text, at }]
  let messages = 0;

  // -------------------------------------------------------------- the file
  let loaded = false, blocked = false;
  let version = 0, saved = 0; // what is in memory, what is on the disk
  let timer = null, chain = Promise.resolve();

  const pack = () => JSON.stringify({
    v: 1,
    users: [...users.values()].map((u) => ({
      ...u, sessions: u.sessions.map(({ hash, used }) => ({ hash, used })),
      friends: [...u.friends], incoming: [...u.incoming], outgoing: [...u.outgoing], unread: [...u.unread],
    })),
    threads: [...threads],
  });

  function unpack(text) {
    const d = JSON.parse(text);
    if (!d || d.v !== 1 || !Array.isArray(d.users) || !Array.isArray(d.threads)) throw new Error('unknown contents');
    for (const u of d.users) {
      if (!isText(u.id) || !isText(u.username) || !isHash(u.pass) || !isHash(u.recovery) || names.has(u.username.toLowerCase())) throw new Error('a broken account');
      const user = {
        id: u.id, username: u.username, name: String(u.name || u.username), made: Number(u.made) || 0, pass: u.pass, recovery: u.recovery,
        sessions: [], friends: new Set(u.friends), incoming: new Set(u.incoming), outgoing: new Set(u.outgoing), unread: new Map(u.unread), news: [...u.news],
      };
      users.set(user.id, user);
      names.set(user.username.toLowerCase(), user);
      for (const { hash, used } of u.sessions) {
        const s = { user, hash, used };
        if (!fresh(s)) continue;
        user.sessions.push(s);
        sessions.set(hash, s);
      }
    }
    for (const [key, list] of d.threads) { threads.set(key, list.map(({ from, text: t, at }) => ({ from, text: String(t), at }))); messages += list.length; }
  }

  /** Read the file when an account is first needed, so a game without accounts never touches it. */
  function load() {
    if (loaded) return;
    loaded = true;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code !== 'ENOENT') { blocked = true; console.error(`Accounts are off: could not read ${file} (${e.code})`); }
      return;
    }
    try { unpack(text); } catch (e) {
      [users, names, sessions, threads].forEach((m) => m.clear());
      messages = 0;
      const aside = path.join(dir, `accounts.damaged-${Date.now()}.json`);
      try {
        fs.renameSync(file, aside);
        console.error(`The accounts file was damaged. It was kept as ${aside}, and a new one is started.`);
      } catch { blocked = true; console.error(`Accounts are off: ${file} is damaged and could not be set aside.`); }
    }
  }
  function ready() {
    load();
    if (blocked) throw new Problem("Accounts do not work right now: the host's PC could not open them. You can play as a guest.");
  }

  function touch() {
    version++;
    timer ||= setTimeout(() => { timer = null; save().catch(() => {}); }, 1000).unref();
  }
  /** Write a new file next to the old one, then swap them: a power cut never leaves half a file. */
  function save() {
    chain = chain.catch(() => {}).then(async () => {
      if (version === saved || blocked) return;
      const now = version, tmp = `${file}.tmp`;
      try {
        await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
        const f = await fs.promises.open(tmp, 'w', 0o600);
        try { await f.writeFile(pack()); await f.sync(); } finally { await f.close(); }
        for (let i = 1; ; i++) { // a virus scanner may hold the file for a moment
          try { fs.renameSync(tmp, file); break; } catch (e) { if (i === 5) throw e; }
          await wait(60 * i);
        }
        saved = now;
      } catch (e) {
        console.error(`Could not save the accounts (${e.code || e.message}). Trying again soon.`);
        timer ||= setTimeout(() => { timer = null; save().catch(() => {}); }, 10000).unref();
        throw e;
      }
    });
    return chain;
  }
  function saveNow() {
    if (version === saved || blocked) return;
    const tmp = `${file}.exit.tmp`;
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(tmp, pack(), { mode: 0o600 });
      for (let i = 1; ; i++) { try { fs.renameSync(tmp, file); break; } catch (e) { if (i === 200) throw e; } }
      saved = version;
    } catch (e) { console.error(`Could not save the accounts (${e.code || e.message}).`); }
  }
  process.on('exit', saveNow);

  // -------------------------------------------------------------- limits
  const buckets = new Map();
  /** Allow `burst` tries, then one more every `every` ms. Returns the seconds to wait, or 0 when allowed. */
  function take(key, burst, every) {
    const now = Date.now(), b = buckets.get(key) || { n: burst, at: now };
    b.n = Math.min(burst, b.n + (now - b.at) / every);
    Object.assign(b, { at: now, burst, every });
    buckets.set(key, b);
    if (b.n < 1) return Math.ceil(((1 - b.n) * every) / 1000);
    b.n--;
    return 0;
  }
  const giveBack = (key) => { const b = buckets.get(key); if (b) b.n = Math.min(b.burst, b.n + 1); };
  setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets) if (b.n + (now - b.at) / b.every >= b.burst) buckets.delete(k);
  }, 30000).unref();

  const slow = (sec) => new Problem(`Too many tries. Wait ${sec} second${sec === 1 ? '' : 's'}, then try again.`);
  function limitSocket(who) {
    const sec = take(`socket ${who.socket}`, 10, 6000);
    if (sec) throw slow(sec);
  }
  /**
   * Password tries for one name. Each visitor has a small share, so one attacker cannot use up
   * everybody's tries; the total stops many attackers. Signed-in devices and recovery codes are never held up.
   */
  function limitName(username, who) {
    const name = username.toLowerCase();
    const keys = [[`total ${name}`, 40, 5000]];
    if (who.visitor) keys.unshift([`visitor ${name} ${who.visitor}`, 8, 15000]);
    const taken = [];
    for (const [key, burst, every] of keys) {
      const sec = take(key, burst, every);
      if (sec) { taken.forEach(giveBack); throw slow(sec); }
      taken.push(key);
    }
    return () => taken.forEach(giveBack);
  }

  /** Hashing is heavy on purpose: only two at a time, and a short line. */
  const line = [];
  const inLine = new Map(); // visitor -> how many
  let running = 0;
  async function hash(secret, salt, who) {
    const v = who.visitor || '', mine = inLine.get(v) || 0;
    if (line.length >= 24 || mine >= 14) throw new Problem('Many players are signing in. Try again in a few seconds.');
    inLine.set(v, mine + 1);
    if (running >= 2) await new Promise((go) => line.push(go)); else running++;
    try { return await scrypt(secret.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); } finally {
      const left = inLine.get(v) - 1;
      if (left) inLine.set(v, left); else inLine.delete(v);
      const next = line.shift();
      if (next) next(); else running--;
    }
  }
  async function seal(secret, who) {
    const salt = crypto.randomBytes(16);
    return { salt: salt.toString('hex'), hash: (await hash(secret, salt, who)).toString('hex') };
  }
  const NOBODY = { salt: crypto.randomBytes(16).toString('hex'), hash: crypto.randomBytes(32).toString('hex') };
  async function matches(secret, box, who) {
    return crypto.timingSafeEqual(await hash(secret, Buffer.from(box.salt, 'hex'), who), Buffer.from(box.hash, 'hex'));
  }

  // -------------------------------------------------------------- sign-ins
  const fresh = (s) => Date.now() - s.used < SESSION_DAYS * DAY;
  function openSession(user) {
    const token = crypto.randomBytes(32).toString('base64url');
    const s = { user, hash: sha(token), used: Date.now() };
    user.sessions.push(s);
    sessions.set(s.hash, s);
    while (user.sessions.length > MAX.sessions) endSession(user.sessions.reduce((a, b) => (b.used < a.used ? b : a)));
    touch();
    return { token, session: s };
  }
  function endSession(s) {
    sessions.delete(s.hash);
    s.user.sessions = s.user.sessions.filter((x) => x !== s);
    touch();
  }
  const endOthers = (user, keep) => user.sessions.filter((s) => s !== keep).forEach(endSession);
  const isOpen = (s) => sessions.get(s.hash) === s && fresh(s);

  function resume(token) {
    if (!isText(token) || token.length > 100) return null;
    ready();
    const s = sessions.get(sha(token));
    if (!s) return null;
    if (!fresh(s)) { endSession(s); return null; }
    if (Date.now() - s.used > 60 * 60 * 1000) { s.used = Date.now(); touch(); }
    return s;
  }

  async function signUp({ username, password, name }, who) {
    ready();
    limitSocket(who);
    goodUsername(username);
    goodPassword(password, username);
    const key = username.toLowerCase();
    if (names.has(key)) throw new Problem('That username is taken. Pick another one.');
    if (users.size >= MAX.accounts) throw new Problem('This host has no room for more accounts.');
    const sec = (who.visitor && take(`new ${who.visitor}`, 20, 60000)) || take('new', 60, 10000);
    if (sec) throw slow(sec);
    names.set(key, null);
    try {
      const recovery = newCode();
      const pass = await seal(password, who);
      const user = {
        id: crypto.randomBytes(8).toString('hex'), username, name: name || username, made: Date.now(), pass, recovery: await seal(flatCode(recovery), who),
        sessions: [], friends: new Set(), incoming: new Set(), outgoing: new Set(), unread: new Map(), news: [],
      };
      users.set(user.id, user);
      names.set(key, user);
      const open = openSession(user);
      try { await save(); } catch {
        endSession(open.session);
        users.delete(user.id);
        names.delete(key);
        throw new Problem("The host's PC could not save the account. Try again later.");
      }
      return { ...open, recovery };
    } finally { if (names.get(key) === null) names.delete(key); }
  }

  async function signIn({ username, password }, who) {
    ready();
    limitSocket(who);
    const wrong = () => new Problem('Wrong username or password.');
    if (!isText(username) || !isText(password) || username.length > 16 || password.length > 100) throw wrong();
    const undo = limitName(goodUsername(username), who);
    const user = names.get(username.toLowerCase());
    const box = user ? user.pass : NOBODY;
    let ok;
    try { ok = await matches(password, box, who); } catch (e) { undo(); throw e; }
    if (!ok || !user || user.pass !== box || !users.has(user.id)) throw wrong();
    undo();
    return openSession(user);
  }

  /** Is this really the owner? Asked again before anything that cannot be undone. */
  async function confirm(user, password, who) {
    limitSocket(who);
    if (!isText(password) || !password || password.length > 100) throw new Problem('Enter your current password.');
    const undo = limitName(user.username, who);
    const box = user.pass;
    let ok;
    try { ok = await matches(password, box, who); } catch (e) { undo(); throw e; }
    if (!ok || user.pass !== box || !users.has(user.id)) throw new Problem('That is not your current password.');
    undo();
  }
  async function changePassword(session, { password, next }, who) {
    const { user } = session;
    goodPassword(next, user.username);
    await confirm(user, password, who);
    const box = user.pass, made = await seal(next, who);
    if (user.pass !== box || !users.has(user.id)) throw new Problem('Your password was changed somewhere else. Try again.');
    user.pass = made;
    endOthers(user, session);
    await save().catch(() => {});
  }
  async function reset({ username, code, password }, who) {
    ready();
    limitSocket(who);
    goodUsername(username);
    goodPassword(password, username);
    const user = names.get(username.toLowerCase()), flat = flatCode(code);
    const box = user ? user.recovery : NOBODY;
    const ok = await matches(flat, box, who);
    if (!ok || !user) throw new Problem('That username and recovery code do not belong together.');
    const recovery = newCode();
    const pass = await seal(password, who), sealed = await seal(flatCode(recovery), who);
    if (user.recovery !== box || !users.has(user.id)) throw new Problem('That recovery code was already used.');
    Object.assign(user, { pass, recovery: sealed });
    endOthers(user, null);
    const open = openSession(user);
    await save().catch(() => {});
    return { ...open, recovery };
  }
  /** Returns the people who lost a friend or a request. */
  async function remove(user, { password }, who) {
    await confirm(user, password, who);
    const others = [...new Set([...user.friends, ...user.incoming, ...user.outgoing])].map((id) => users.get(id)).filter(Boolean);
    others.forEach((o) => part(user, o));
    endOthers(user, null);
    users.delete(user.id);
    names.delete(user.username.toLowerCase());
    touch();
    await save().catch(() => {});
    return others;
  }

  // -------------------------------------------------------------- friends
  const rests = new Map(); // "asker>asked" -> when they may ask again, after a no
  const people = (ids) => [...ids].map((id) => users.get(id)).filter(Boolean);

  function befriend(a, b) {
    if (a.friends.size >= MAX.friends) throw new Problem('Your friends list is full.');
    if (b.friends.size >= MAX.friends) throw new Problem('Their friends list is full.');
    for (const [x, y] of [[a, b], [b, a]]) { x.friends.add(y.id); x.incoming.delete(y.id); x.outgoing.delete(y.id); }
    touch();
  }
  /** Returns true when they had asked too, so both are friends at once. */
  function request(from, to) {
    if (from === to) throw new Problem('That is you.');
    if (from.friends.has(to.id)) throw new Problem('You are already friends.');
    if (from.incoming.has(to.id)) { befriend(from, to); return true; }
    if (from.outgoing.has(to.id)) throw new Problem('You already asked. Wait for their answer.');
    if (rests.get(`${from.id}>${to.id}`) > Date.now()) throw new Problem('You asked them not long ago. Try again later.');
    if (from.outgoing.size >= MAX.waiting) throw new Problem('Too many requests are waiting for an answer.');
    if (to.incoming.size >= MAX.waiting) throw new Problem('They have too many requests right now.');
    from.outgoing.add(to.id);
    to.incoming.add(from.id);
    touch();
    return false;
  }
  function accept(user, from) {
    if (!from || !user.incoming.has(from.id)) throw new Problem('That request is gone.');
    befriend(user, from);
  }
  function decline(user, from) {
    if (!from || !user.incoming.has(from.id)) return;
    if (rests.size > 5000) rests.clear();
    rests.set(`${from.id}>${user.id}`, Date.now() + 60 * 60 * 1000);
    part(user, from);
  }
  /** Undo everything between two people: friendship, requests and messages. */
  function part(a, b) {
    for (const [x, y] of [[a, b], [b, a]]) {
      [x.friends, x.incoming, x.outgoing, x.unread].forEach((m) => m.delete(y.id));
      x.news = x.news.filter((id) => id !== y.id);
    }
    dropThread(pairKey(a.id, b.id));
    touch();
  }
  /** Remember to tell someone who is away that their request was accepted. */
  function tell(user, about) { user.news = [...user.news, about.id].slice(-MAX.news); touch(); }
  function takeNews(user) {
    const list = people(user.news);
    if (user.news.length) { user.news = []; touch(); }
    return list;
  }

  function dropThread(key) { messages -= (threads.get(key) || []).length; threads.delete(key); }
  function message(from, to, text) {
    if (!to || !from.friends.has(to.id)) throw new Problem('You can only write to friends.');
    const key = pairKey(from.id, to.id), list = threads.get(key) || [], m = { from: from.id, text, at: Date.now() };
    list.push(m);
    messages++;
    if (list.length > MAX.messages) { list.shift(); messages--; }
    threads.delete(key); // the last one written to goes to the end
    threads.set(key, list);
    if (messages > MAX.allMessages) dropThread(threads.keys().next().value);
    to.unread.set(from.id, Math.min(MAX.messages, (to.unread.get(from.id) || 0) + 1));
    touch();
    return m;
  }
  const history = (user, other) => (threads.get(pairKey(user.id, other.id)) || []).map((m) => ({ me: m.from === user.id, text: m.text, at: m.at }));
  function read(user, id) { if (user.unread.delete(id)) touch(); }
  function rename(user, name) { if (name && user.name !== name) { user.name = name; touch(); } }

  return {
    signUp, signIn, resume, isOpen, endSession, changePassword, reset, remove,
    request, accept, decline, part, tell, takeNews, message, history, read, rename, people,
    byId: (id) => users.get(id),
    byName: (name) => (isText(name) && names.get(name.trim().replace(/^@/, '').toLowerCase())) || null,
    save, saveNow, file,
  };
}

module.exports = { createAccounts, Problem };
