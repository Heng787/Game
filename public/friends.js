/* Friends: requests, presence, invites and direct messages. The lists are kept with your account on the server. */
(() => {
  'use strict';
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const nameOf = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 24) : 'Unknown');
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  let friends = []; // { id, name, username, online, inRoom, unread }
  let incoming = [];
  let outgoing = [];
  const saved = read('ww_recent');
  let recent = (Array.isArray(saved) ? saved : [])
    .filter((p) => isObj(p) && typeof p.id === 'string' && typeof p.name === 'string')
    .map((p) => ({ id: p.id, name: nameOf(p.name) })).slice(0, 20);

  let ctx = null;
  let state = null;
  let view = null; // set while the window is open
  const listeners = [];
  let lastSig = '';

  const friend = (id) => friends.find((f) => f.id === id);
  const unread = () => incoming.length + friends.reduce((n, f) => n + f.unread, 0);
  const signature = () => JSON.stringify([unread(), friends.map((f) => f.id)]);
  /** "Anna (@anna_92)", or only "@anna" when both are the same. */
  const full = (p) => (same(p.name, p.username) ? `@${p.username}` : `${p.name} (@${p.username})`);
  lastSig = signature();

  function changed() {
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

  /** The server sends all lists at once whenever something changed. */
  function setLists(d) {
    if (!isObj(d) || !Array.isArray(d.friends)) return;
    ({ friends, incoming, outgoing } = d);
    for (const key of [...cards.keys()]) { // a request answered on another device, or taken back
      if (key.startsWith('req:') && !incoming.some((p) => 'req:' + p.id === key)) dismiss(key);
    }
    changed();
  }

  /** Signed in, signed out, or connected again. */
  function onAccount(me, data) {
    if (!me) {
      setLists({ friends: [], incoming: [], outgoing: [] });
      [...cards.keys()].forEach(dismiss);
      if (view) { showList(); render(); }
      return;
    }
    if (view && !view.dmWith) showList();
    setLists(data.lists);
    incoming.slice(0, 3).forEach(ask);
    const news = (data.news || []).map(nameOf), count = friends.reduce((n, f) => n + f.unread, 0);
    if (news.length) ctx.toast(news.length === 1 ? `${news[0]} accepted your friend request.` : `${news.length} players accepted your friend request.`);
    else if (count && !view) ctx.toast(count === 1 ? 'You have a new message.' : `You have ${count} new messages.`);
    if (view?.dmWith) loadDm(view.dmWith);
  }

  const accept = (p) => send('friendAccept', { id: p.id }, (res) => res && ctx.toast(`${p.name} is now your friend.`));
  const decline = (id) => send('friendDecline', { id });

  function needAccount() {
    if (WWAccount.me()) return false;
    ctx.toast('You need an account to add friends.');
    WWAccount.open('signup');
    return true;
  }
  function request(payload, done) {
    if (!ctx || needAccount()) return;
    send('friendRequest', payload, (res) => {
      if (!res) return;
      if (done) done();
      ctx.toast(res.friends ? `${res.to.name} is now your friend.` : 'Friend request sent.');
    });
  }
  const addPlayer = (playerId) => request({ playerId });

  /* ---------- incoming events ---------- */
  function ask(p) {
    prompt('req:' + p.id, `${full(p)} wants to be your friend.`, 'Accept', () => accept(p), 'Decline', () => decline(p.id));
  }
  function onInvite(e) {
    if (!isObj(e) || !friend(e.from?.id) || typeof e.code !== 'string') return;
    prompt('inv:' + e.from.id, `${nameOf(e.from.name)} invites you to room ${e.code}.`, 'Join', () => {
      view?.modal.close();
      ctx.joinRoom(e.code);
    }, 'Dismiss', () => {});
  }
  function onDm(e) {
    if (!isObj(e) || !friend(e.with?.id) || typeof e.text !== 'string') return;
    if (view?.dmWith === e.with.id) {
      pushDm(e);
      if (!e.me) ctx.socket.emit('dmRead', { id: e.with.id });
    } else if (!e.me) ctx.toast(`New message from ${nameOf(e.with.name)}`);
  }
  function pushDm({ me, text, at }) {
    view.dms = [...(view.dms || []), { me, text, at }].slice(-50);
    render();
  }
  function loadDm(id) {
    send('dmHistory', { id }, (res) => {
      if (!res || view?.dmWith !== id) return;
      view.dms = res.messages;
      render();
    });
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
        button('Invite', 'ww-invite k-invite', () => send('friendInvite', { id }, (res) => res && ctx.toast('Invite sent.'))),
        button('Chat', 'ww-chatbtn k-chat', () => showDm(id)),
        button('Remove', 'danger k-danger', async () => {
          const name = friend(id)?.name || 'this friend';
          if (!(await WWModal.ask({ title: 'Remove friend?', text: `You and ${name} will no longer be friends. Your chat is deleted for both of you.`, yes: 'Remove', no: 'Keep' }))) return;
          dismiss('inv:' + id);
          send('friendRemove', { id });
        })),
      el('p', { className: 'ww-hint muted small' }));
    return row;
  }

  function updateFriend(row, f) {
    const status = f.online ? (f.inRoom ? 'in a room' : 'online') : 'offline';
    row.querySelector('strong').textContent = full(f);
    row.querySelector('.ww-status').textContent = status;
    row.querySelector('.ww-dot').className = `ww-dot ${f.online ? (f.inRoom ? 'busy' : 'on') : ''}`;
    const why = !inLobby() ? 'To invite, be in a room that is still in the lobby.' : !f.online ? 'You can invite them when they are online.' : '';
    const invite = row.querySelector('.ww-invite');
    invite.disabled = !!why;
    invite.title = why;
    row.querySelector('.ww-hint').textContent = why;
    row.querySelector('.ww-chatbtn').textContent = f.unread ? `Chat (${f.unread} new)` : 'Chat';
  }

  function render() {
    if (!view) return;
    const active = document.activeElement;
    const hadFocus = view.modal.el.contains(active);
    if (view.dmWith && !friend(view.dmWith)) showList();
    if (view.dmWith) renderDm();
    else {
      const me = WWAccount.me();
      if (me) {
        view.reqBox.hidden = !incoming.length;
        view.outBox.hidden = !outgoing.length;
        rows(view.requests, incoming, (p) => p.id, (p) => el('div', { className: 'ww-person' },
          el('strong'),
          el('div', { className: 'ww-actions' },
            button('Accept', 'primary k-ok', () => accept(incoming.find((x) => x.id === p.id) || p)),
            button('Decline', 'ghost k-danger', () => decline(p.id)))),
        (row, p) => { row.querySelector('strong').textContent = full(p); });
        rows(view.outgoing, outgoing, (p) => p.id, (p) => el('div', { className: 'ww-person' },
          el('strong'), button('Cancel', 'ghost k-back', () => send('friendRemove', { id: p.id }))),
        (row, p) => { row.querySelector('strong').textContent = full(p); });
        rows(view.list, friends, (f) => f.id, friendRow, updateFriend, 'No friends yet. Add them by username, or in a room.');
      }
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
    view.dmStatus.textContent = f.online ? 'online' : 'offline';
    const list = view.dms || [];
    const sig = JSON.stringify([f.name, view.dms]);
    if (sig === view.dmSig) return;
    view.dmSig = sig;
    view.messages.replaceChildren(...(list.length ? list.map((m) => el('p', { className: m.me ? 'ww-msg me' : 'ww-msg' },
      el('strong', { textContent: m.me ? 'You: ' : f.name + ': ' }), m.text))
      : [el('p', { className: 'muted', textContent: view.dms ? 'No messages yet.' : 'Loading…' })]));
    view.messages.scrollTop = view.messages.scrollHeight;
  }

  function showDm(id) {
    view.dmWith = id;
    view.dmSig = '';
    view.dms = null;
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
      send('dm', { id, text }, (res) => {
        clearTimeout(timer);
        go.disabled = false;
        if (!res) return;
        if (input.value.trim() === text) input.value = '';
        if (view?.dmWith === id) pushDm({ me: true, text, at: res.at });
      });
    });
    view.dmName = el('h3');
    view.dmStatus = el('span', { className: 'muted small' });
    view.messages = el('div', { className: 'ww-messages' });
    view.messages.setAttribute('role', 'log');
    view.body.replaceChildren(
      el('div', { className: 'ww-dm-head' }, button('Back', 'ghost k-back', () => { showList(); render(); view.modal.el.focus(); }), view.dmName, view.dmStatus),
      view.messages, form,
      el('p', { className: 'muted small', textContent: 'Friends who are offline get your message when they sign in. The last 50 are kept.' }));
    render();
    loadDm(id);
    input.focus();
  }

  function showList() {
    view.dmWith = null;
    const me = WWAccount.me();
    const section = (title, ...kids) => el('section', { className: 'ww-section' }, el('h3', { textContent: title }), ...kids);
    view.recent = el('div');
    const met = section('Recently played with', view.recent);
    if (!me) {
      view.body.replaceChildren(
        section('Keep your friends',
          el('p', { textContent: 'Friends need an account. It keeps your list and messages, also when the link to the game changes. You can still play as a guest.' }),
          el('p', { className: 'muted small', textContent: "The account is kept on this host's PC and works in this host's game. No email needed." }),
          el('div', { className: 'wa-more' },
            button('Create account', 'primary k-addfriend', () => WWAccount.open('signup')),
            button('Sign in', 'k-ok', () => WWAccount.open('signin')))),
        met);
      return;
    }
    const input = el('input', { type: 'text', id: 'wf-name', maxLength: 17, autocomplete: 'off', spellcheck: false, placeholder: 'Username' });
    input.setAttribute('autocapitalize', 'none');
    const form = el('form', { className: 'ww-inline' }, input, el('button', { type: 'submit', className: 'primary k-addfriend', textContent: 'Add' }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.trim()) request({ username: input.value.trim() }, () => { input.value = ''; });
    });
    const requests = el('div'), out = el('div'), list = el('div');
    const reqBox = section('Friend requests', requests), outBox = section('Waiting for an answer', out);
    Object.assign(view, { requests, reqBox, outgoing: out, outBox, list });
    view.body.replaceChildren(
      section('My username', el('div', { className: 'ww-inline' }, el('code', { className: 'ww-code wa-name', textContent: me.username }), button('Account', 'ghost k-settings', () => WWAccount.open()))),
      section('Add a friend', el('label', { htmlFor: 'wf-name', textContent: "Friend's username" }), form),
      reqBox,
      section('Friends', list),
      outBox, met);
  }

  /** Who is online changes without news from the server, so ask now and then. */
  function poll() {
    if (ctx && WWAccount.me() && ctx.socket.connected) ctx.socket.emit('friendList', {}, setLists);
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
    s.on('friendList', setLists);
    s.on('friendRequest', (e) => { if (isObj(e?.from)) ask(e.from); });
    s.on('friendAccepted', (e) => ctx.toast(`${nameOf(e?.from?.name)} accepted your friend request.`));
    s.on('friendInvite', onInvite);
    s.on('dm', onDm);
    WWAccount.onChange(onAccount);
  }

  function onState(next) {
    state = next;
    const others = (next?.players || []).filter((p) => p.id !== next.meId && typeof p.name === 'string');
    const fresh = others.filter((p) => !recent.some((r) => r.id === p.id && r.name === nameOf(p.name)));
    if (!fresh.length) return render();
    const added = fresh.map((p) => ({ id: String(p.id), name: nameOf(p.name) }));
    recent = [...added, ...recent.filter((r) => !added.some((a) => a.name === r.name))].slice(0, 20);
    try { localStorage.setItem('ww_recent', JSON.stringify(recent)); } catch { /* keep in memory */ }
    render();
  }

  window.WWFriends = {
    init, onState, open, addPlayer, unread, answer,
    list: () => friends.map((f) => ({ ...f })),
    isFriend: (id) => !!friend(id),
    onChange: (cb) => { listeners.push(cb); },
  };
})();
