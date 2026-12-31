'use strict';
/**
 * Accounts and friends over the socket: signing in, requests, invites, messages and who is online.
 * What is remembered is in accounts.js.
 */
const { createAccounts, Problem } = require('./accounts.js');

module.exports = function createFriends({ io, getP, broadcast, cleanName, cleanText }) {
  const accounts = createAccounts();
  const online = new Map(); // account id -> Set of sockets
  // Stopping the game must run the "exit" save.
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));

  const socketsOf = (user) => online.get(user.id) || [];
  const card = (u) => ({ id: u.id, name: u.name, username: u.username });
  const lists = (user) => ({
    friends: accounts.people(user.friends).map((f) => {
      const on = online.get(f.id);
      return { ...card(f), online: !!on, inRoom: !!on && [...on].some((s) => !!s.data.code), unread: user.unread.get(f.id) || 0 };
    }),
    incoming: accounts.people(user.incoming).map(card),
    outgoing: accounts.people(user.outgoing).map(card),
  });
  function send(user, event, data, except) { for (const s of socketsOf(user)) if (s !== except) s.emit(event, data); }
  const refresh = (...who) => who.forEach((u) => { if (online.has(u.id)) send(u, 'friendList', lists(u)); });

  /** Who is asking. Behind the friends link everyone has the address of this PC, so use what the link service adds. */
  function visitorOf(socket) {
    const at = socket.handshake.address || '', h = socket.handshake.headers;
    if (!/^(::1|(::ffff:)?127\.)/.test(at)) return at;
    return String(h['cf-connecting-ip'] || String(h['x-forwarded-for'] || '').split(',').pop()).trim().slice(0, 60);
  }

  function leave(socket) {
    const user = socket.account && socket.account.user;
    socket.account = null;
    const set = user && online.get(user.id);
    if (!set) return;
    set.delete(socket);
    if (!set.size) online.delete(user.id);
  }
  /** Close the pages whose sign-in has ended. */
  function dropEnded(user, why) {
    for (const s of [...socketsOf(user)]) {
      if (accounts.isOpen(s.account)) continue;
      leave(s);
      s.emit('signedOut', { why });
      s.showSeat();
    }
  }

  function connect(socket, { ctx, tooFast }) {
    const who = { socket: socket.id, visitor: visitorOf(socket) };
    let playName = '', working = false;
    socket.account = null; // the open sign-in: { user, hash, used }
    /** The others in the room see whether this player can be added. */
    socket.showSeat = () => { const { room } = ctx(); if (room) broadcast(room); };

    function on(event, run) {
      socket.on(event, async (d, cb) => {
        if (typeof d === 'function') cb = d;
        const answer = typeof cb === 'function' ? cb : () => {};
        try { answer({ ok: true, ...(await run(d && typeof d === 'object' ? d : {})) }); } catch (e) {
          if (!(e instanceof Problem)) console.error(`${event} failed:`, e.message);
          answer({ error: e instanceof Problem ? e.message : 'Something went wrong. Try again.' });
        }
      });
    }
    /** The account events: one at a time for each page. */
    const onAccount = (event, run) => on(event, async (d) => {
      if (working) throw new Problem('One moment, still busy.');
      working = true;
      try { return await run(d); } finally { working = false; }
    });
    function me() {
      if (!socket.account) throw new Problem('Sign in to use friends.');
      return socket.account.user;
    }

    function enter(session) {
      leave(socket);
      const { user } = session;
      if (!socket.connected) return {};
      socket.account = session;
      if (!online.has(user.id)) online.set(user.id, new Set());
      online.get(user.id).add(socket);
      accounts.rename(user, playName);
      socket.showSeat();
      return { account: { username: user.username, name: user.name }, lists: lists(user), news: accounts.takeNews(user).map((u) => u.name) };
    }

    // ---------------------------------------------------------- account
    // `session` is only sent when the page (re)connects or its sign-in changed; otherwise this is just a new name.
    on('hello', ({ name, session }) => {
      if (tooFast('hello', 20)) throw new Problem('Slow down a little.');
      playName = cleanName(name);
      if (session === undefined) {
        if (socket.account) accounts.rename(socket.account.user, playName);
        return {};
      }
      const found = session ? accounts.resume(session) : null;
      if (found) return enter(found);
      leave(socket);
      socket.showSeat();
      return { account: null, ended: !!session };
    });
    onAccount('signUp', async (d) => {
      const r = await accounts.signUp({ username: d.username, password: d.password, name: playName }, who);
      return { session: r.token, recovery: r.recovery, ...enter(r.session) };
    });
    onAccount('signIn', async (d) => {
      const r = await accounts.signIn(d, who);
      return { session: r.token, ...enter(r.session) };
    });
    onAccount('resetPassword', async (d) => {
      const r = await accounts.reset(d, who);
      dropEnded(r.session.user, 'Your password was changed. Sign in again.');
      return { session: r.token, recovery: r.recovery, ...enter(r.session) };
    });
    onAccount('changePassword', async (d) => {
      const user = me();
      await accounts.changePassword(socket.account, d, who);
      dropEnded(user, 'Your password was changed. Sign in again.');
    });
    onAccount('deleteAccount', async (d) => {
      const user = me();
      const others = await accounts.remove(user, d, who);
      leave(socket);
      dropEnded(user, 'This account was deleted.');
      socket.showSeat();
      refresh(...others);
    });
    onAccount('signOut', () => {
      const user = me();
      accounts.endSession(socket.account);
      leave(socket);
      dropEnded(user, 'You signed out.'); // other tabs of this browser
      socket.showSeat();
    });

    // ---------------------------------------------------------- friends
    const calm = (kind = 'friends') => { if (tooFast(kind, 10)) throw new Problem('Slow down a little.'); };

    on('friendList', () => lists(me()));
    on('friendRequest', ({ username, playerId }) => {
      const user = me();
      calm();
      let to;
      if (playerId) {
        const { room } = ctx(), p = room && getP(room, playerId);
        if (!p) throw new Problem('They are not in your room anymore.');
        to = accounts.byId(idOf(p));
        if (!to) throw new Problem(`${p.name} ${p.connected ? 'is playing as a guest. They need an account before you can be friends' : 'is offline. Add them by username'}.`);
      } else to = accounts.byName(username);
      if (!to) throw new Problem("No account here has that username. Check the spelling.");
      const friends = accounts.request(user, to);
      if (friends) toldAccepted(to, user); else send(to, 'friendRequest', { from: card(user) });
      refresh(user, to);
      return { friends, to: card(to) };
    });
    function toldAccepted(to, by) {
      if (online.has(to.id)) send(to, 'friendAccepted', { from: card(by) }); else accounts.tell(to, by);
    }
    on('friendAccept', ({ id }) => {
      const user = me(), from = accounts.byId(id);
      calm();
      accounts.accept(user, from);
      toldAccepted(from, user);
      refresh(user, from);
    });
    on('friendDecline', ({ id }) => {
      const user = me(), from = accounts.byId(id);
      calm();
      accounts.decline(user, from);
      refresh(user, ...(from ? [from] : []));
    });
    on('friendRemove', ({ id }) => { // a friend, or a request that has no answer yet
      const user = me(), other = accounts.byId(id);
      calm();
      if (!other || !(user.friends.has(id) || user.outgoing.has(id))) throw new Problem('They are not in your list anymore.');
      accounts.part(user, other);
      refresh(user, other);
    });
    on('friendInvite', ({ id }) => {
      const user = me(), other = accounts.byId(id), { room } = ctx();
      calm();
      if (!other || !user.friends.has(id)) throw new Problem('You can only invite friends.');
      if (!room || room.phase !== 'lobby') throw new Problem('Open a room first, then invite.');
      if (!online.has(id)) throw new Problem('They are not online right now.');
      send(other, 'friendInvite', { from: card(user), code: room.code });
    });

    // ---------------------------------------------------------- messages
    on('dm', ({ id, text }) => {
      const user = me(), other = accounts.byId(id);
      text = cleanText(text);
      if (!text) throw new Problem('Type a message first.');
      calm('dm');
      const { at } = accounts.message(user, other, text);
      send(other, 'dm', { with: card(user), me: false, text, at });
      send(user, 'dm', { with: card(other), me: true, text, at }, socket);
      refresh(other);
      return { at };
    });
    /** Opening a chat also marks it as read. */
    on('dmHistory', ({ id }) => {
      const user = me(), other = accounts.byId(id);
      if (!other || !user.friends.has(id)) throw new Problem('They are not in your list anymore.');
      accounts.read(user, id);
      refresh(user);
      return { messages: accounts.history(user, other) };
    });
    on('dmRead', ({ id }) => { const user = me(); accounts.read(user, id); refresh(user); });
  }

  /** The account playing on a seat, or null for a guest. */
  function idOf(p) {
    const s = p.socketId && io.sockets.sockets.get(p.socketId);
    return (s && s.account && s.account.user.id) || null;
  }

  return { connect, leave, idOf };
};
