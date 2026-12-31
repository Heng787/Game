(function () {
  'use strict';
  const QUICK = ["I'm a villager", "I'm the Seer", 'Trust me', "That's suspicious", 'Who do we vote?',
    "It wasn't me", 'Skip the vote', 'I agree', 'Liar!', 'Good game'];
  const MAX = 200;
  let ctx, state = null, ui = null, isOpen = false, unread = 0, lastCode = null, freshHistory = false, voiceBound = false;
  let msgs = [];

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, fn) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  function build() {
    if (ui) return;
    const fab = button('ww-chat-fab', 'Chat', open);
    const badge = el('span', 'ww-chat-badge');
    fab.append(el('kbd', 'ww-key', 'M'), badge);
    const panel = el('section', 'ww-chat-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat');

    const head = el('div', 'ww-chat-head');
    const x = button('ghost tiny k-close', '✕', close);
    x.setAttribute('aria-label', 'Close chat');
    head.append(el('h2', '', 'Chat'), x);

    const voice = el('div', 'ww-chat-voice');
    const join = button('ghost tiny k-voice', 'Join voice', () => window.WWVoice && window.WWVoice.join());
    const mute = button('ghost tiny k-voice', 'Mute', () => window.WWVoice && window.WWVoice.setMuted(!window.WWVoice.status().muted));
    const leave = button('danger tiny k-leave', 'Leave voice', () => window.WWVoice && window.WWVoice.leave());
    const vstatus = el('div', 'ww-chat-vstatus small muted');
    vstatus.setAttribute('role', 'status');
    const who = el('div', 'ww-chat-who small');
    voice.append(join, mute, leave, vstatus, who);

    const list = el('div', 'ww-chat-list');
    list.setAttribute('aria-live', 'polite');
    list.setAttribute('role', 'log');
    list.tabIndex = 0;

    const note = el('div', 'ww-chat-note small', 'You cannot chat right now.');
    const quick = el('div', 'ww-chat-quick');
    const quickBtns = QUICK.map((q) => button('ghost tiny', q, () => send(q, true)));
    quick.append(...quickBtns);

    const form = el('form', 'ww-chat-form');
    const input = el('input');
    input.maxLength = 200;
    input.autocomplete = 'off';
    input.enterKeyHint = 'send';
    input.setAttribute('aria-label', 'Message');
    const sendBtn = el('button', 'primary k-send', 'Send');
    sendBtn.type = 'submit';
    form.append(input, sendBtn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || input.disabled) return;
      input.value = '';
      send(text, false);
    });

    panel.append(head, voice, list, note, quick, form);
    fab.hidden = panel.hidden = true;
    document.body.append(fab, panel);
    ui = { fab, badge, panel, join, mute, leave, vstatus, who, list, note, quickBtns, input, sendBtn };
    renderList();
  }

  function send(text, quick) {
    if (!state || !state.chat || !state.chat.canSend) return;
    ctx.socket.emit('chat', quick ? { text, quick: true } : { text }, (res) => {
      if (!res || !res.error) return;
      ctx.toast(res.error);
      if (!quick && !ui.input.value) ui.input.value = text;
    });
  }

  function row(m) {
    const mine = state && m.from === state.meId;
    const r = el('div', 'ww-msg' + (mine ? ' mine' : '') + (m.dead ? ' dead' : '') + (m.quick ? ' quick' : ''));
    const meta = el('div', 'ww-msg-meta', mine ? 'You' : m.name);
    if (m.dead) meta.append(el('span', 'ww-msg-tag', 'dead'));
    r.append(meta, el('div', 'ww-msg-text', m.text));
    return r;
  }
  function toBottom() { ui.list.scrollTop = ui.list.scrollHeight; }
  function renderList() {
    if (!ui) return;
    ui.list.replaceChildren(...msgs.map(row));
    toBottom();
  }
  function renderBadge() {
    ui.badge.textContent = unread > 99 ? '99+' : String(unread);
    ui.badge.hidden = !unread;
    ui.fab.setAttribute('aria-label', unread ? 'Open chat, ' + unread + ' unread' : 'Open chat');
  }

  function add(m) {
    build();
    if (msgs.some((o) => o.id === m.id)) return;
    const l = ui.list;
    const near = l.scrollHeight - l.scrollTop - l.clientHeight < 60;
    msgs.push(m);
    l.append(row(m));
    while (msgs.length > MAX) { msgs.shift(); l.firstChild.remove(); }
    const mine = state && m.from === state.meId;
    if (near || mine) toBottom();
    if (!isOpen && !mine) { unread++; renderBadge(); }
  }

  function renderVoice() {
    if (!ui) return;
    const V = window.WWVoice;
    const s = V ? V.status() : { joined: false, muted: false, canTalk: false, speaking: [], error: null };
    ui.join.hidden = !V || s.joined;
    ui.leave.hidden = !s.joined;
    ui.mute.hidden = !s.joined || !!s.listen;
    ui.mute.textContent = s.muted ? 'Unmute' : 'Mute';
    ui.mute.setAttribute('aria-pressed', String(!!s.muted));
    const players = (state && state.players) || [];
    let text = s.error || '';
    if (!text && s.joined) {
      if (s.tap) text = 'Tap here to hear the others';
      else if (s.listen) text = s.listen;
      else if (!s.canTalk) text = 'Night: the living are muted';
      else if (s.muted) text = 'You are muted';
      else text = { alone: 'In voice chat. Nobody else has joined yet.', connecting: 'Connecting…', game: 'In voice chat, through the game', lost: 'Voice is not working' }[s.path] || 'In voice chat';
      const lost = (s.lost || []).map((id) => players.find((q) => q.id === id)).filter(Boolean).map((p) => p.name);
      if (lost.length) text += `${/[.…]$/.test(text) ? '' : '.'} Cannot reach ${lost.join(', ')}.`;
    } else if (!text) text = V ? 'Voice chat is off' : 'Voice chat unavailable';
    if (ui.vstatus.textContent !== text) ui.vstatus.textContent = text;
    const names = (s.speaking || []).map((id) => {
      if (state && id === state.meId) return 'You';
      const p = players.find((q) => q.id === id);
      return p ? p.name : '';
    }).filter(Boolean);
    ui.who.textContent = names.length ? 'Speaking: ' + names.join(', ') : '';
  }

  function render() {
    const c = (state && state.chat) || {};
    const can = !!c.canSend;
    ui.fab.hidden = !state || isOpen;
    ui.panel.hidden = !state || !isOpen;
    document.body.classList.toggle('ww-chat-on', !!state);
    ui.input.disabled = ui.sendBtn.disabled = !can;
    ui.quickBtns.forEach((b) => { b.disabled = !can; });
    const why = state && state.phase === 'night' ? 'The living stay silent at night.' : 'You cannot chat right now.';
    ui.note.textContent = why;
    ui.note.hidden = can;
    ui.input.placeholder = !can ? why : c.channel === 'dead' ? 'Only the dead can hear you' : 'Say something…';
    ui.panel.classList.toggle('dead-channel', c.channel === 'dead');
    renderBadge();
    renderVoice();
  }

  function open() {
    if (!state) return;
    build();
    isOpen = true;
    unread = 0;
    render();
    toBottom();
    // Do not pop the phone keyboard up just for opening the sheet.
    if (window.matchMedia('(min-width: 600px)').matches && !ui.input.disabled) ui.input.focus();
    else ui.panel.querySelector('.ww-chat-head button').focus();
    window.WWChat.onToggle?.(true);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    render();
    if (state) ui.fab.focus();
    window.WWChat.onToggle?.(false);
  }

  function bindVoice() {
    if (voiceBound || !window.WWVoice) return;
    voiceBound = true;
    window.WWVoice.onChange(renderVoice);
  }

  window.WWChat = {
    init(c) {
      ctx = c;
      build();
      ctx.socket.on('chat', add);
      ctx.socket.on('chatHistory', (list) => {
        msgs = (list || []).slice(-MAX);
        freshHistory = true;
        renderList();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !isOpen || e.defaultPrevented) return;
        const a = document.activeElement;
        if (a === document.body || ui.panel.contains(a)) { e.preventDefault(); close(); }
      });
      bindVoice();
      // iPhones draw the keyboard over the page, so lift the chat above it.
      const vv = window.visualViewport;
      const fit = () => {
        const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop), up = kb > 80 && vv.scale < 1.05;
        document.documentElement.style.setProperty('--kb', up ? `${kb}px` : '0px');
        if (up) document.documentElement.style.setProperty('--seen', `${vv.height}px`);
        else document.documentElement.style.removeProperty('--seen');
      };
      if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
    },
    onState(s) {
      build();
      bindVoice();
      const code = s ? s.code : null;
      if (lastCode && code !== lastCode) {
        if (!s || !freshHistory) msgs = [];
        unread = 0;
        if (!s) { if (isOpen) { isOpen = false; window.WWChat.onToggle?.(false); } ui.input.value = ''; }
        renderList();
      }
      // History can arrive before the first state, when "mine" is not yet known.
      const rerow = s && (!state || state.meId !== s.meId);
      lastCode = code;
      freshHistory = false;
      state = s;
      if (rerow) renderList();
      render();
    },
    open,
    close,
    toggle() { if (isOpen) close(); else open(); },
    isOpen: () => isOpen,
    onToggle: null, // called with true or false when the chat opens or closes
  };
})();
