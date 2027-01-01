/* The connection: getting back after a drop, asking for a lost seat, and everyone's speed in ms. */
(() => {
  'use strict';
  const LS = window.localStorage;
  const LAST_KEY = 'ww_last', LAST_FOR = 2 * 3600 * 1000;
  const EVERY = 4000; // between speed checks
  // What a player did while offline must not count later, when the game has moved on.
  const STALE = new Set(['settings', 'kick', 'start', 'ready', 'nightAction', 'skipDiscussion', 'skipStory', 'vote', 'ghostLetter',
    'hunterShoot', 'backToLobby', 'look', 'walk', 'chat', 'voiceJoin', 'voiceLeave', 'voiceSignal', 'lag', 'peek', 'claimSeat', 'cancelClaim', 'answerClaim']);
  let ctx = null, socket = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  const button = (text, className, onclick) => el('button', { type: 'button', textContent: text, className, onclick });

  // ------------------------------------------------------------ lost connection
  let downSince = 0, banner = null, bannerTimer = null, met = false; // met: connected at least once
  function showBanner() {
    if (!banner) {
      banner = el('div', { className: 'net-banner' },
        el('span', { className: 'net-text' }), el('span', { className: 'net-secs' }), button('Try now', 'btn btn-ok', retry));
      banner.querySelector('.net-text').setAttribute('role', 'status');
      banner.querySelector('.net-secs').setAttribute('aria-hidden', 'true');
      document.body.append(banner);
    }
    clearTimeout(bannerTimer);
    banner.classList.remove('back');
    banner.hidden = false;
    banner.querySelector('.net-text').textContent = met ? 'Connection lost. Getting you back…' : 'Waking up the game server. This can take a minute…';
    tick();
  }
  function hideBanner() { clearTimeout(bannerTimer); if (banner) banner.hidden = true; }
  function tick() {
    if (!downSince) return;
    if (!socket.active) { downSince = 0; hideBanner(); return; } // the player pressed Quit
    banner.querySelector('.net-secs').textContent = `${Math.round((Date.now() - downSince) / 1000)} s`;
  }
  /** Skip the wait before the next automatic try. */
  function retry() {
    if (socket.connected || !socket.active) return;
    socket.disconnect(); // only stops the waiting; what app.js listens to stays
    socket.connect();
  }
  /** The network changed or the page woke up: is the line still alive? */
  function probe() {
    if (!socket.connected) return retry();
    const engine = socket.io.engine;
    let ok = false;
    socket.emit('lag', null, () => { ok = true; });
    setTimeout(() => { if (!ok && socket.connected && socket.io.engine === engine) engine.close(); }, 6000);
  }
  /** Throw away what was pressed while offline, and say so once. */
  function dropStale() {
    if (!Array.isArray(socket.sendBuffer)) return;
    let lost = false;
    socket.sendBuffer = socket.sendBuffer.filter((packet) => {
      const ev = packet.data && packet.data[0];
      if (!STALE.has(ev)) return true;
      if (packet.id !== undefined && socket.acks) delete socket.acks[packet.id];
      if (['vote', 'nightAction', 'hunterShoot', 'ghostLetter', 'chat'].includes(ev)) lost = true;
      return false;
    });
    if (lost) ctx.toast('You were offline, so your last action did not count. Please do it again.');
  }
  function onDown(reason) {
    setMs(null);
    pending = 0;
    asks.forEach((_c, id) => dropAsk(id));
    if (box) closeBox('Connection lost. Please ask again.');
    if (reason === 'io client disconnect') return;
    downSince = Date.now();
    showBanner();
    if (reason === 'io server disconnect') socket.connect(); // the only case socket.io leaves to us
  }
  function onUp() {
    setQuality('good');
    if (downSince) {
      banner.classList.add('back');
      banner.querySelector('.net-text').textContent = met ? "You're back!" : 'The game is ready!';
      banner.querySelector('.net-secs').textContent = '';
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(hideBanner, 1800);
    }
    met = true;
    downSince = 0;
    recent.length = 0;
    [150, 900, 1800].forEach((t) => setTimeout(measure, t));
    setTimeout(checkLast, 500); // after app.js had its chance to sit down again
  }

  // ------------------------------------------------------------ the last game
  let checked = null; // { code, at, ok }
  let lastListener = null;
  function readLast() {
    try {
      const l = JSON.parse(LS.getItem(LAST_KEY));
      return l && typeof l.code === 'string' && Date.now() - l.at < LAST_FOR ? l : null;
    } catch (e) { return null; }
  }
  function forget() { LS.removeItem(LAST_KEY); checked = null; }
  function remember(s) {
    const me = s.players.find((p) => p.id === s.meId);
    LS.setItem(LAST_KEY, JSON.stringify({ code: s.code, name: me ? me.name : '', at: Date.now() }));
    checked = null;
  }
  function checkLast() {
    const last = readLast();
    if (!last || !socket.connected || ctx.getState()) return;
    if (checked && checked.code === last.code && Date.now() - checked.at < 20000) return;
    const before = !!(checked && checked.ok);
    checked = { code: last.code, at: Date.now(), ok: before };
    socket.emit('peek', { code: last.code, token: LS.getItem('ww_token') }, (res) => {
      if (!checked || checked.code !== last.code) return;
      checked.ok = !!(res && res.ok && (res.mine || res.phase === 'lobby'));
      if (checked.ok !== before && !ctx.getState() && lastListener) lastListener();
    });
  }
  /** { code, name, at } of a game this device can go back to, or null. Checks it with the server now and then. */
  function lastRoom() {
    if (!socket || ctx.getState()) return null;
    checkLast();
    const last = readLast();
    return last && socket.connected && checked && checked.ok && checked.code === last.code ? last : null;
  }

  // ------------------------------------------------------------ asking for a seat
  let box = null, boxText = null;
  function closeBox(error) {
    const b = box;
    box = null;
    if (b) b.close();
    if (error) ctx.toast(error);
  }
  function askSeat({ code, name, token, look }) {
    if (box) return;
    boxText = el('p', { textContent: `Asking the host to let you in as ${name}…` });
    boxText.setAttribute('role', 'status');
    const body = el('div', { className: 'net-wait' }, el('div', { className: 'net-dots' }, el('i'), el('i'), el('i')), boxText,
      el('div', { className: 'ww-actions' }, button('Cancel', 'btn btn-back', () => box && box.close())));
    box = window.WWModal.open({
      title: 'Getting your seat back', body,
      onClose: () => { if (!box) return; box = null; socket.emit('cancelClaim', {}); },
    });
    const mine = box;
    socket.emit('claimSeat', { code, name, token, look }, (res) => {
      if (box !== mine) return;
      if (res && res.error) return closeBox(res.error);
      boxText.textContent = `Waiting for the host to let you in as ${name}. This can take a minute.`;
    });
  }

  // The host's side: small cards that do not stop the game.
  const asks = new Map(); // claim id -> card
  let tray = null;
  function placeTray() {
    if (!asks.size) return;
    // Share the invite cards' tray when there is one, so nothing overlaps.
    const other = document.querySelector('.ww-prompts:not(.net-prompts)');
    if (!other && !tray) document.body.append(tray = el('div', { className: 'ww-prompts net-prompts' }));
    asks.forEach((card) => { if (card.parentNode !== (other || tray)) (other || tray).append(card); });
  }
  function dropAsk(id) {
    const card = asks.get(id);
    if (card) card.remove();
    asks.delete(id);
  }
  function onClaim({ id, name }) {
    dropAsk(id);
    const answer = (ok) => {
      dropAsk(id);
      socket.emit('answerClaim', { id, ok }, (res) => { if (res && res.error) ctx.toast(res.error); });
    };
    const card = el('div', { className: 'ww-prompt net-ask' }, el('p', { textContent: `${name} wants their seat back.` }),
      el('div', { className: 'ww-actions' }, button('Let in', 'btn btn-ok', () => answer(true)), button('No', 'btn btn-danger', () => answer(false))));
    card.setAttribute('role', 'alert');
    asks.set(id, card);
    placeTray();
  }

  // ------------------------------------------------------------ speed
  const recent = []; // last round trips
  const listeners = [];
  let pings = {}, myMs = null, myId = null, quality = 'good', pending = 0, warned = false, chip = null;

  const level = (ms) => (ms == null ? 'none' : ms < 120 ? 'good' : ms < 280 ? 'fair' : 'poor');
  const WORDS = { none: 'Connection speed unknown', good: 'Good connection', fair: 'Fair connection', poor: 'Slow connection' };
  const label = (ms) => (ms == null ? WORDS.none : `${WORDS[level(ms)]}, ${ms} ms`);
  const inner = (ms) => `<i class="ms-bars" aria-hidden="true"><b></b><b></b><b></b></i><span aria-hidden="true">${ms == null ? '–' : `${ms} ms`}</span>`;
  const msOf = (id) => (Number.isFinite(pings[id]) ? pings[id] : null);
  /** Speed of one player as HTML. It keeps itself up to date. */
  function badge(id) {
    const ms = msOf(id);
    return `<span class="ms ms-${level(ms)}" data-ms="${esc(id)}" role="img" aria-label="${label(ms)}" title="${label(ms)}">${inner(ms)}</span>`;
  }
  function paint(node, ms) {
    if (node.title === label(ms)) return;
    node.className = node.className.replace(/\bms-(none|good|fair|poor)\b/, `ms-${level(ms)}`);
    node.title = label(ms);
    node.setAttribute('aria-label', label(ms));
    node.innerHTML = inner(ms);
  }
  const paintAll = () => document.querySelectorAll('.ms[data-ms]').forEach((n) => paint(n, msOf(n.dataset.ms)));
  function setMs(ms) {
    myMs = ms;
    if (!chip) {
      chip = el('div', { className: 'ms ms-none net-chip', title: '' });
      chip.setAttribute('role', 'img');
      document.body.append(chip);
    }
    chip.hidden = ms == null;
    paint(chip, ms);
    if (myId && ms != null) { pings[myId] = ms; paintAll(); }
  }
  function measure() {
    if (!socket.connected || document.hidden) return;
    const now = performance.now();
    if (pending) { // no answer yet: at least this slow
      setMs(Math.min(9999, Math.max(myMs || 0, Math.round(now - pending))));
      if (now - pending < 15000) return;
    }
    const start = pending = now;
    socket.emit('lag', myMs, () => {
      if (pending !== start) return;
      pending = 0;
      recent.push(performance.now() - start);
      if (recent.length > 5) recent.shift();
      const sorted = [...recent].sort((a, b) => a - b);
      setMs(Math.min(9999, Math.round(sorted[sorted.length >> 1])));
    });
  }
  function setQuality(q) {
    if (q === quality) return;
    quality = q;
    if (q === 'bad' && !warned) { warned = true; ctx.toast('Slow connection: using data-saving mode.'); }
    listeners.forEach((cb) => { try { cb(q); } catch (e) { console.error(e); } });
  }

  window.WWLink = {
    /** ctx: { socket, toast, getState } */
    init(c) {
      ctx = c;
      socket = c.socket;
      socket.io.reconnectionDelay(400);
      socket.io.reconnectionDelayMax(2000);
      socket.io.timeout(10000); // one try never hangs for longer
      socket.io.on('open', dropStale); // before socket.io replays what was pressed offline
      setTimeout(() => { if (!met && !downSince && socket.active) { downSince = Date.now(); showBanner(); } }, 2500);
      socket.on('connect', onUp);
      socket.on('disconnect', onDown);
      socket.on('state', (s) => { myId = s.meId; remember(s); });
      socket.on('kicked', (_msg, removed) => { if (removed) forget(); });
      socket.on('claim', onClaim);
      socket.on('claimGone', ({ id }) => dropAsk(id));
      socket.on('claimEnded', ({ error }) => closeBox(error));
      socket.on('claimed', () => closeBox("You're back in your seat!"));
      socket.on('pings', (map) => { pings = map || {}; if (myId && myMs != null) pings[myId] = myMs; paintAll(); });
      socket.on('quality', setQuality);
      window.addEventListener('online', probe);
      window.addEventListener('offline', () => { if (socket.connected && socket.io.engine) socket.io.engine.close(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { pending = 0; probe(); } });
      setInterval(measure, EVERY);
      setInterval(() => { tick(); placeTray(); }, 1000);
    },
    badge,
    mine: () => myMs,
    quality: () => quality, // good | slow | bad, as the server sees it
    onQuality(cb) { listeners.push(cb); },
    lastRoom,
    onLastRoom(cb) { lastListener = cb; }, // the answer of lastRoom() changed
    askSeat,
  };
})();
