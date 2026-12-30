/* Friends: saved on this device. Friend requests, presence, invites and direct messages. */
(() => {
  'use strict';
  const ID = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const nameOf = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 24) : 'Unknown');
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

  function people(v) {
    const seen = new Set();
    return (Array.isArray(v) ? v : [])
      .filter((p) => isObj(p) && ID.test(p.id) && !seen.has(p.id) && seen.add(p.id))
      .map((p) => ({ id: p.id, name: nameOf(p.name) }));
  }

  let friends = people(read('ww_friends'));
  const saved = read('ww_social');
  const social = isObj(saved) ? saved : {};
  let outgoing = people(social.out);
  let incoming = people(social.in);
  let recent = (Array.isArray(social.recent) ? social.recent : [])
    .filter((p) => isObj(p) && typeof p.id === 'string' && typeof p.name === 'string')
    .map((p) => ({ id: p.id, name: nameOf(p.name) })).slice(0, 20);
  const dms = {};
  const unreadBy = {};
  friends.forEach(({ id }) => {
    const list = isObj(social.dms) && Array.isArray(social.dms[id]) ? social.dms[id] : [];
    dms[id] = list.filter((m) => isObj(m) && typeof m.text === 'string')
      .map((m) => ({ me: m.me === true, text: m.text.slice(0, 200), at: Number(m.at) || 0 })).slice(-50);
    const n = isObj(social.unread) ? social.unread[id] : 0;
    if (Number.isInteger(n) && n > 0) unreadBy[id] = n;
  });

  let ctx = null;
  let state = null;
  let myId = '';
  let online = {};
  let view = null; // set while the window is open
  const listeners = [];
  let lastSig = '';

  const friend = (id) => friends.find((f) => f.id === id);
  const unread = () => incoming.length + Object.values(unreadBy).reduce((a, b) => a + b, 0);
  const signature = () => JSON.stringify([unread(), friends]);
  lastSig = signature();

  function commit() {
    try {
      localStorage.setItem('ww_friends', JSON.stringify(friends));
      localStorage.setItem('ww_social', JSON.stringify({ out: outgoing, in: incoming, recent, dms, unread: unreadBy }));
    } catch { /* keep in memory */ }
    render();
    const sig = signature();
    if (sig !== lastSig) {
      lastSig = sig;
      listeners.forEach((cb) => cb());
    }
  }

  function send(event, payload, ok) {
    ctx.socket.emit(event, payload, (res) => {
      if (!res || res.error) ctx.toast(res?.error || 'Something went wrong.');
      if (ok) ok(res && !res.error ? res : null);
    });
  }

  function rename(from) {
    const f = friend(from.id);
    if (f && typeof from.name === 'string' && from.name.trim()) f.name = nameOf(from.name);
  }

  function addFriend(p) {
    if (friend(p.id)) rename(p);
    else friends.push({ id: p.id, name: nameOf(p.name) });
    dms[p.id] = dms[p.id] || [];
    outgoing = outgoing.filter((x) => x.id !== p.id);
    incoming = incoming.filter((x) => x.id !== p.id);
    dismiss('req:' + p.id);
    commit();
  }

  function accept(p) {
    send('friendAccept', { to: p.id }, (res) => {
      if (res) { addFriend(p); ctx.toast(`${p.name} is now your friend.`); }
    });
  }

  function decline(id) {
    incoming = incoming.filter((x) => x.id !== id);
    dismiss('req:' + id);
    commit();
  }

  function sent(to) {
    if (!isObj(to) || !ID.test(to.id) || friend(to.id)) return;
    outgoing = [...outgoing.filter((x) => x.id !== to.id), { id: to.id, name: nameOf(to.name) }];
    commit();
  }

  function addPlayer(playerId) {
    if (!ctx) return;
    send('friendRequest', { playerId }, (res) => {
      if (!res) return;
      sent(res.to);
      ctx.toast('Friend request sent.');
    });
  }

  function addByCode(raw, done) {
    const flat = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const id = `${flat.slice(0, 4)}-${flat.slice(4)}`;
    if (flat.length !== 8) return ctx.toast('A friend code looks like ABCD-EFGH.');
    if (id === myId) return ctx.toast('That is your own code.');
    if (friend(id)) return ctx.toast('Already in your friends list.');
    const waiting = incoming.find((x) => x.id === id);
    if (waiting) { done(); return accept(waiting); }
    const had = outgoing.some((x) => x.id === id);
    if (!had) outgoing.push({ id, name: 'Unknown' });
    send('friendRequest', { to: id }, (res) => {
      if (!res) {
        if (!had) outgoing = outgoing.filter((x) => x.id !== id);
        return commit();
      }
      done();
      if (outgoing.some((x) => x.id === id)) sent(res.to);
      ctx.toast('Friend request sent.');
    });
  }

  /* ---------- incoming events ---------- */
  const valid = (e) => isObj(e) && isObj(e.from) && ID.test(e.from.id);

  function onRequest(e) {
    if (!valid(e)) return;
    const p = { id: e.from.id, name: nameOf(e.from.name) };
    if (p.id === myId) return;
    if (friend(p.id) || outgoing.some((x) => x.id === p.id)) {
      addFriend(p);
      return send('friendAccept', { to: p.id });
    }
    incoming = [...incoming.filter((x) => x.id !== p.id), p].slice(-20);
    commit();
    prompt('req:' + p.id, `${p.name} wants to be your friend.`, 'Accept', () => accept(p), 'Decline', () => decline(p.id));
  }

  function onAccepted(e) {
    if (!valid(e) || !outgoing.some((x) => x.id === e.from.id)) return;
    addFriend(e.from);
    ctx.toast(`${nameOf(e.from.name)} accepted your friend request.`);
  }

  function onInvite(e) {
    if (!valid(e) || !friend(e.from.id) || typeof e.code !== 'string' || !e.code || e.code.length > 12) return;
    rename(e.from);
    commit();
    prompt('inv:' + e.from.id, `${friend(e.from.id).name} invites you to room ${e.code}.`, 'Join', () => {
      view?.modal.close();
      ctx.joinRoom(e.code);
    }, 'Dismiss', () => {});
  }

  function pushDm(id, msg) {
    dms[id] = [...(dms[id] || []), msg].slice(-50);
  }

  function onDm(e) {
    if (!valid(e) || !friend(e.from.id) || typeof e.text !== 'string') return;
    const id = e.from.id;
    rename(e.from);
    pushDm(id, { me: false, text: e.text.slice(0, 200), at: Number(e.at) || Date.now() });
    if (view?.dmWith !== id) {
      unreadBy[id] = (unreadBy[id] || 0) + 1;
      ctx.toast(`New message from ${friend(id).name}`);
    }
    commit();
  }

  /* ---------- prompt cards ---------- */
  const cards = new Map();
  let tray = null;
  function dismiss(key) {
    cards.get(key)?.remove();
    cards.delete(key);
  }
  function prompt(key, text, yes, onYes, no, onNo) {
    dismiss(key);
    if (!tray) document.body.append(tray = el('div', { className: 'ww-prompts' }));
    const card = el('div', { className: 'ww-prompt' }, el('p', { textContent: text }),
      el('div', { className: 'ww-actions' },
        button(yes, 'primary k-ok', () => { dismiss(key); onYes(); }),
        button(no, 'ghost k-back', () => { dismiss(key); onNo(); })));
    card.setAttribute('role', 'status');
    cards.set(key, card);
    tray.append(card);
  }

  /** Answer the top card from the keyboard. Returns false when there is nothing to answer. */
  function answer(yes) {
    const [card] = cards.values();
    if (!card) return false;
    card.querySelector(yes ? '.primary' : '.ghost').click();
    return true;
  }

  /* ---------- window ---------- */
  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  function button(text, className, onClick) {
    const b = el('button', { type: 'button', textContent: text, className });
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  /* Reuse rows by key so re-rendering keeps keyboard focus. */
  function rows(box, items, keyOf, create, update, empty) {
    const old = new Map([...box.children].map((n) => [n.dataset.key, n]));
    items.forEach((item, i) => {
      const key = String(keyOf(item));
      let node = old.get(key);
      old.delete(key);
      if (!node) { node = create(item); node.dataset.key = key; }
      update?.(node, item);
      if (box.children[i] !== node) box.insertBefore(node, box.children[i] || null);
    });
    old.forEach((n) => n.remove());
    if (!items.length && empty) box.append(el('p', { className: 'muted small', textContent: empty }));
  }

  const inLobby = () => state?.phase === 'lobby';

  function friendRow({ id }) {
    const row = el('div', { className: 'ww-person' },
      el('div', { className: 'ww-who' }, el('span', { className: 'ww-dot', ariaHidden: 'true' }),
        el('strong'), el('span', { className: 'ww-status muted small' })),
      el('div', { className: 'ww-actions' },
        button('Invite', 'ww-invite k-invite', () => send('friendInvite', { to: id }, (res) => res && ctx.toast('Invite sent.'))),
        button('Chat', 'ww-chatbtn k-chat', () => showDm(id)),
        button('Remove', 'danger k-danger', async () => {
          const name = friend(id)?.name || 'this friend';
          if (!(await WWModal.ask({ title: 'Remove friend?', text: `${name} will be removed from your friends, and your chat with them is deleted.`, yes: 'Remove', no: 'Keep' }))) return;
          friends = friends.filter((f) => f.id !== id);
          delete dms[id];
          delete unreadBy[id];
          dismiss('inv:' + id);
          commit();
        })),
      el('p', { className: 'ww-hint muted small' }));
    return row;
  }

  function updateFriend(row, f) {
    const p = online[f.id];
    const status = p ? (p.inRoom ? 'in a room' : 'online') : 'offline';
    row.querySelector('strong').textContent = f.name;
    row.querySelector('.ww-status').textContent = status;
    row.querySelector('.ww-dot').className = `ww-dot ${p ? (p.inRoom ? 'busy' : 'on') : ''}`;
    const why = !inLobby() ? 'To invite, be in a room that is still in the lobby.' : !p ? 'You can invite them when they are online.' : '';
    const invite = row.querySelector('.ww-invite');
    invite.disabled = !!why;
    invite.title = why;
    row.querySelector('.ww-hint').textContent = why;
    const n = unreadBy[f.id];
    row.querySelector('.ww-chatbtn').textContent = n ? `Chat (${n} new)` : 'Chat';
  }

  function render() {
    if (!view) return;
    const active = document.activeElement;
    const hadFocus = view.modal.el.contains(active);
    if (view.dmWith && !friend(view.dmWith)) showList();
    if (view.dmWith) renderDm();
    else {
      view.code.textContent = myId || 'Connecting…';
      view.copy.disabled = !myId;
      view.reqBox.hidden = !incoming.length;
      rows(view.requests, incoming, (p) => p.id, (p) => el('div', { className: 'ww-person' },
        el('strong'),
        el('div', { className: 'ww-actions' },
          button('Accept', 'primary k-ok', () => accept(incoming.find((x) => x.id === p.id) || p)),
          button('Decline', 'ghost k-danger', () => decline(p.id)))),
      (row, p) => { row.querySelector('strong').textContent = `${p.name} (${p.id})`; });
      rows(view.list, friends, (f) => f.id, friendRow, updateFriend, 'No friends yet. Share your code or add theirs.');
      rows(view.recent, recent, (p) => p.id + p.name, (p) => el('div', { className: 'ww-person' },
        el('strong', { textContent: p.name }),
        button('Add', 'ghost k-addfriend', () => addPlayer(p.id))),
      (row, p) => {
        const here = !!state?.players?.some((x) => x.id === p.id && x.name === p.name);
        const b = row.querySelector('button');
        b.disabled = !here;
        b.title = here ? '' : 'Only while they are in your room.';
      }, 'Players you meet in rooms appear here. You can add them while you share a room.');
    }
    if (hadFocus) {
      if (active.isConnected && !active.disabled) { if (document.activeElement !== active) active.focus(); }
      else view.modal.el.focus();
    }
  }

  function renderDm() {
    const f = friend(view.dmWith);
    view.dmName.textContent = f.name;
    view.dmStatus.textContent = online[f.id] ? 'online' : 'offline';
    const list = dms[f.id] || [];
    const sig = JSON.stringify([f.name, list]);
    if (sig === view.dmSig) return;
    view.dmSig = sig;
    view.messages.replaceChildren(...(list.length ? list.map((m) => el('p', { className: m.me ? 'ww-msg me' : 'ww-msg' },
      el('strong', { textContent: m.me ? 'You: ' : f.name + ': ' }), m.text))
      : [el('p', { className: 'muted', textContent: 'No messages yet.' })]));
    view.messages.scrollTop = view.messages.scrollHeight;
  }

  function showDm(id) {
    view.dmWith = id;
    view.dmSig = '';
    delete unreadBy[id];
    const input = el('input', { type: 'text', maxLength: 200, autocomplete: 'off', placeholder: 'Message…' });
    input.setAttribute('aria-label', 'Message');
    const go = el('button', { type: 'submit', className: 'primary k-send', textContent: 'Send' });
    const form = el('form', { className: 'ww-inline' }, input, go);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || go.disabled) return;
      go.disabled = true;
      const timer = setTimeout(() => { go.disabled = false; }, 5000);
      send('dm', { to: id, text }, (res) => {
        clearTimeout(timer);
        go.disabled = false;
        if (!res || !friend(id)) return;
        if (input.value.trim() === text) input.value = '';
        pushDm(id, { me: true, text, at: Date.now() });
        commit();
      });
    });
    view.dmName = el('h3');
    view.dmStatus = el('span', { className: 'muted small' });
    view.messages = el('div', { className: 'ww-messages' });
    view.messages.setAttribute('role', 'log');
    view.body.replaceChildren(
      el('div', { className: 'ww-dm-head' }, button('← Back', 'ghost k-back', () => { showList(); render(); view.modal.el.focus(); }), view.dmName, view.dmStatus),
      view.messages, form,
      el('p', { className: 'muted small', textContent: 'Messages only arrive while you are both online.' }));
    commit();
    input.focus();
  }

  function showList() {
    view.dmWith = null;
    const code = el('code', { className: 'ww-code' });
    const copy = button('Copy', 'ghost k-invite', () => {
      const fail = () => ctx.toast('Could not copy. Select the code and copy it by hand.');
      if (!navigator.clipboard) return fail();
      navigator.clipboard.writeText(myId).then(() => ctx.toast('Code copied.'), fail);
    });
    const input = el('input', { type: 'text', id: 'wf-code', maxLength: 12, autocomplete: 'off', placeholder: 'ABCD-EFGH' });
    input.setAttribute('autocapitalize', 'characters');
    const form = el('form', { className: 'ww-inline' }, input, el('button', { type: 'submit', className: 'primary k-addfriend', textContent: 'Add' }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.trim()) addByCode(input.value, () => { input.value = ''; });
    });
    const requests = el('div');
    const list = el('div');
    const recentBox = el('div');
    const section = (title, ...kids) => el('section', { className: 'ww-section' }, el('h3', { textContent: title }), ...kids);
    const reqBox = section('Friend requests', requests);
    Object.assign(view, { code, copy, requests, reqBox, list, recent: recentBox });
    view.body.replaceChildren(
      section('My friend code', el('div', { className: 'ww-inline' }, code, copy)),
      section('Add a friend', el('label', { htmlFor: 'wf-code', textContent: "Friend's code" }), form),
      reqBox,
      section('Friends', list),
      section('Recently played with', recentBox));
  }

  function poll() {
    if (!ctx || !friends.length) return;
    ctx.socket.emit('presence', { ids: friends.map((f) => f.id) }, (res) => {
      if (!res || !isObj(res.online)) return;
      online = res.online;
      render();
    });
  }

  function open() {
    if (view || !ctx) return;
    const body = el('div', { className: 'ww-friends' });
    let timer = null;
    const modal = window.WWModal.open({
      title: 'Friends',
      body,
      className: 'ww-friends-modal',
      onClose() { clearInterval(timer); view = null; },
    });
    view = { modal, body, dmWith: null };
    showList();
    render();
    poll();
    timer = setInterval(poll, 10000);
  }

  function init(context) {
    ctx = context;
    const s = ctx.socket;
    s.on('friendRequest', onRequest);
    s.on('friendAccepted', onAccepted);
    s.on('friendInvite', onInvite);
    s.on('dm', onDm);
  }

  function onState(next) {
    state = next;
    const others = (next?.players || []).filter((p) => p.id !== next.meId && typeof p.name === 'string');
    const fresh = others.filter((p) => !recent.some((r) => r.id === p.id && r.name === nameOf(p.name)));
    if (!fresh.length) return render();
    const added = fresh.map((p) => ({ id: String(p.id), name: nameOf(p.name) }));
    recent = [...added, ...recent.filter((r) => !added.some((a) => a.name === r.name))].slice(0, 20);
    commit();
  }

  window.WWFriends = {
    init, onState, open, addPlayer, unread, answer,
    setMyId(id) { myId = String(id || ''); render(); },
    list: () => friends.map((f) => ({ ...f })),
    isFriend: (id) => !!friend(id),
    onChange: (cb) => { listeners.push(cb); },
  };
})();
