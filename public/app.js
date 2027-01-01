(() => {
  'use strict';

  // ------------------------------------------------------------ data
  const R = window.WWRoles; // every role card, shared with the server
  const ROLES = R.ROLES;
  const plural = (id) => (id === 'werewolf' ? 'Werewolves' : `${ROLES[id].name}s`);
  const signed = (v) => (v > 0 ? `+${v}` : String(v));
  const teamTag = { village: 'good', wolves: 'wolf', vampires: 'tone-purple', cult: 'tone-green' };

  // ------------------------------------------------------------ state
  // WebSocket first: Vercel cannot do long-polling. Polling stays as the plan B for networks that block WebSocket.
  const SERVER = window.WW_SERVER || ''; // set when the game runs on another address than this website
  if (SERVER) fetch(`${SERVER}/health`, { mode: 'no-cors' }).catch(() => {}); // a free server sleeps: wake it at once
  const socket = io(SERVER || undefined, { transports: ['websocket', 'polling'], tryAllTransports: true });
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const LS = window.localStorage;

  function randToken() {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const store = {
    token: LS.getItem('ww_token') || randToken(),
    name: LS.getItem('ww_name') || '',
    code: LS.getItem('ww_code') || '',
  };
  LS.setItem('ww_token', store.token);

  let S = null; // latest state from the server
  let offset = 0; // server clock - local clock
  let cardOpen = false;
  const readNotes = new Set(); // notes already seen on the open role card
  const openSec = new Set(['team-village', 'team-wolves', 'team-vampires', 'team-cult']); // <details> that stay open across renders
  const infoOpen = new Set(); // role cards showing their text
  let picks = {}; // "day:task" -> players selected, before they are confirmed
  let lastKey = '';
  let scrollTopNext = false;
  let homeView = 'menu'; // menu | host | quit
  let urlCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase();

  const setCode = (c) => { store.code = c || ''; if (c) LS.setItem('ww_code', c); else LS.removeItem('ww_code'); };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const meP = () => S && S.players.find((p) => p.id === S.meId);
  const isHost = () => S && S.hostId === S.meId;
  const pName = (id) => { const p = S.players.find((x) => x.id === id); return p ? p.name : '?'; };

  // ------------------------------------------------------------ socket
  socket.on('connect', () => {
    WWAccount.hello();
    checkVersion();
    if (!store.code) return;
    socket.emit('join', { code: store.code, name: store.name, token: store.token, look: WWLook.saved() }, (res) => {
      if (res && res.error) leftRoom();
    });
  });
  socket.on('state', (s) => {
    offset = s.serverNow - Date.now();
    const prev = S;
    S = s;
    if (village && s.phase !== 'lobby' && s.phase !== 'over') { closeVillage(); toast('The game is starting!'); }
    setCode(s.code);
    onTransition(prev, s);
    render();
    notifyModules();
  });
  socket.on('kicked', (msg) => { leftRoom(); toast(msg); });

  // ------------------------------------------------------------ characters & the village
  const looks = {}; // player id -> look
  socket.on('looks', (some) => { Object.assign(looks, some); if (lineup) lineup.show(S, looks); });
  let lineup = null; // the characters standing in the lobby
  let lineupLoading = false;
  let village = null; // the village, while it is open over this page

  async function showLineup() {
    const spot = document.getElementById('lineup');
    if (!spot) { if (lineup) { lineup.dispose(); lineup = null; } return; }
    if (lineup) { spot.replaceWith(lineup.el); lineup.show(S, looks); return; }
    if (lineupLoading) return;
    lineupLoading = true;
    try {
      const { createLineup } = await import('./avatar/lineup.js');
      if (S && S.phase === 'lobby') lineup = createLineup();
    } catch (e) { console.error('Could not show the characters', e); return; } finally { lineupLoading = false; }
    if (lineup) showLineup();
  }
  async function openCharacter() {
    try {
      const { openCreator } = await import('./avatar/creator.js');
      busy(true);
      openCreator({
        look: WWLook.saved(),
        onSave: (look) => { const mine = WWLook.save(look); if (S) send('look', { look: mine }); toast('Character saved.'); },
        onClose: () => busy(false),
      });
    } catch (e) { console.error(e); busy(false); toast('The character screen could not be opened.'); }
  }
  /** Rest the background scenes while something else fills the screen. */
  function busy(on) {
    if (window.WWScene && window.WWScene.setPaused) window.WWScene.setPaused(on);
    if (lineup) lineup.setPaused(on);
  }
  function openVillage() {
    if (village) return;
    busy(true);
    village = document.createElement('iframe');
    village.id = 'village';
    village.title = 'The village';
    village.src = '/village.html';
    village.allow = 'fullscreen';
    document.body.append(village);
    village.focus();
  }
  function closeVillage() {
    if (!village) return;
    village.remove();
    village = null;
    if (S) socket.emit('walk', null);
    busy(false);
  }
  window.WWNet = { socket, looks, getState: () => S, inRoom: () => !!S, myLook: () => WWLook.saved(), closeVillage, hotkey, closeChat: () => WWChat.close() };

  // ------------------------------------------------------------ hotkeys (the village passes its keys on to here)
  /** M opens or closes the chat; Y and N answer the invite on screen. True when the key did something. */
  function hotkey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey) return false;
    const key = e.key.toLowerCase();
    if (key === 'y' || key === 'n') return WWFriends.answer(key === 'y');
    if (key !== 'm' || document.querySelector('.ww-overlay, .cc-root')) return false;
    if (S) WWChat.toggle();
    else if (village) toast('Join a room to chat.');
    return !!(S || village);
  }
  const typing = (n) => n.isContentEditable || (n.matches('input, textarea, select') && !['checkbox', 'radio', 'range', 'color'].includes(n.type));
  document.addEventListener('keydown', (e) => { if (!typing(e.target) && !e.altKey && hotkey(e)) e.preventDefault(); });
  WWChat.onToggle = (open) => { if (village) village.contentWindow.villageChat?.(open); };
  // Clicking an invite over the village hands the keyboard back to the walk.
  document.addEventListener('click', (e) => { if (village && e.target.closest('.ww-prompts') && !WWChat.isOpen()) village.contentWindow.focus(); });

  // ------------------------------------------------------------ phones
  // Keep the screen on while in a room, and reconnect at once when the player comes back to the page.
  let awake = null;
  async function keepAwake() {
    if (!S) { if (awake) awake.release().catch(() => {}); awake = null; return; }
    if (!navigator.wakeLock || document.hidden || (awake && !awake.released)) return;
    awake = { released: false, release: async () => {} }; // only ask once at a time
    try { awake = await navigator.wakeLock.request('screen'); if (!S) keepAwake(); } catch (e) { awake = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (!socket.connected && homeView !== 'quit') socket.connect();
    keepAwake();
  });

  function notifyModules() { keepAwake(); [WWFriends, WWChat, WWVoice].forEach((m) => m.onState(S)); }
  function leftRoom() {
    closeVillage();
    WWSettings.stopSpeaking();
    S = null;
    setCode('');
    homeView = 'menu';
    render();
    notifyModules();
  }
  async function leaveRoom() {
    const playing = S && !['lobby', 'over'].includes(S.phase);
    const text = playing ? 'The game goes on without you. You can come back from the main menu.' : 'You go back to the main menu.';
    if (!(await WWModal.ask({ title: 'Leave this room?', text, yes: 'Leave', no: 'Stay', kind: 'leave' })) || !S) return;
    send('leave');
    urlCode = '';
    history.replaceState(null, '', '/');
    leftRoom();
  }
  async function joinRoom(code) {
    if (S && S.code === code) return;
    if (S && S.phase !== 'lobby' && !(await WWModal.ask({ title: 'Join your friend?', text: 'You will leave the game you are in now.', yes: 'Leave and join', no: 'Stay', kind: 'leave' }))) return;
    if (!store.name) {
      urlCode = code;
      homeView = 'menu';
      if (!S) render();
      return toast('Enter your name, then press Join.');
    }
    WWModal.closeAll();
    send('join', { code, name: store.name, token: store.token, look: WWLook.saved() });
  }

  function send(ev, data) {
    socket.emit(ev, data || {}, (res) => {
      if (res && res.claim) return WWLink.askSeat(data); // my seat, but another device: the host decides
      if (res && res.error) toast(res.error);
    });
  }

  // ------------------------------------------------------------ sound & narration
  let audioCtx = null;
  function unlockAudio() {
    if (!audioCtx && window.AudioContext) {
      try { audioCtx = new AudioContext(); } catch (e) { /* ignore */ }
    }
    if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {}); // phones stop it in the background
  }
  function chime(freqs = [523, 659, 784]) {
    const vol = 0.15 * WWSettings.get().sfxVolume;
    if (!audioCtx || vol < 0.001) return;
    const t0 = audioCtx.currentTime;
    freqs.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t0 + i * 0.12);
      g.gain.exponentialRampToValueAtTime(vol, t0 + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.12 + 0.5);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + i * 0.12);
      o.stop(t0 + i * 0.12 + 0.55);
    });
  }
  const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };
  /** A short metal scrape: filtered noise plus a few clashing partials. */
  function scrape() {
    const vol = 0.3 * WWSettings.get().sfxVolume;
    if (!audioCtx || vol < 0.001) return;
    const t0 = audioCtx.currentTime, len = 1.3;
    const out = audioCtx.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(vol, t0 + 0.06);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    out.connect(audioCtx.destination);
    const buf = audioCtx.createBuffer(1, Math.ceil(audioCtx.sampleRate * len), audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 180));
    const noise = audioCtx.createBufferSource();
    noise.buffer = buf;
    const band = audioCtx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 9;
    band.frequency.setValueAtTime(1800, t0);
    band.frequency.linearRampToValueAtTime(4200, t0 + len);
    noise.connect(band).connect(out);
    noise.start(t0);
    for (const f of [1243, 1871, 2903]) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t0);
      o.frequency.linearRampToValueAtTime(f * 1.12, t0 + len);
      g.gain.value = 0.07;
      o.connect(g).connect(out);
      o.start(t0);
      o.stop(t0 + len);
    }
  }

  const speak = (text) => WWSettings.speak(text);

  function onTransition(prev, s) {
    const key = [s.phase, s.day, s.announcement && s.announcement.title, s.hunterId].join('|');
    if (key === lastKey) return;
    lastKey = key;
    scrollTopNext = true;
    if (s.phase === 'lobby' || s.phase === 'reveal') { cardOpen = false; picks = {}; readNotes.clear(); }
    if (s.phase === 'lobby') WWSettings.stopSpeaking();
    if (!prev) return; // don't narrate when (re)joining mid-phase
    const me = s.players.find((p) => p.id === s.meId);
    switch (s.phase) {
      case 'reveal':
        chime(); buzz(200);
        speak('The tale begins. Look at your card, and tell no one.');
        break;
      case 'night':
        chime([392, 330, 262]);
        speak(`Night ${s.day} falls. Close your eyes, and make no sound.`);
        if (me && me.alive && s.night && s.night.tasks.length) buzz([150, 80, 150]);
        break;
      case 'announce':
        chime();
        if (s.announcement.sound === 'metal') scrape();
        speak(s.announcement.say || [s.announcement.title, ...s.announcement.lines].join('\n'));
        break;
      case 'discussion':
        speak(s.firstDay ? 'The village gathers. Look closely at your neighbors.' : 'Now, speak. Someone among you is lying.');
        break;
      case 'vote':
        chime([660, 660]); buzz(200);
        speak('The time for talk is over. Cast your vote.');
        break;
      case 'hunter':
        speak('The Hunter has fallen. But the rifle is still raised.');
        if (s.hunterId === s.meId) buzz([200, 100, 200]);
        break;
      case 'over':
        chime([523, 659, 784, 1046]);
        speak([...(s.winners || []).map((w) => w.title), 'And so the tale ends.'].join('\n'));
        break;
    }
  }

  // ------------------------------------------------------------ rendering
  function render() {
    // Every state redraws the page with innerHTML, so put the scroll positions back.
    const y = window.scrollY;
    const logY = $app.querySelector('.log') && $app.querySelector('.log').scrollTop;
    draw();
    if (scrollTopNext && S) { scrollTopNext = false; window.scrollTo(0, 0); } else {
      window.scrollTo(0, y);
      if (logY) { const l = $app.querySelector('.log'); if (l) l.scrollTop = logY; }
    }
    window.WWStage?.update(S);
  }
  function draw() {
    const day = S && ['announce', 'discussion', 'vote', 'hunter'].includes(S.phase);
    document.body.className = S && S.phase === 'night' ? 'night' : day ? 'day' : '';
    setMood(!S ? 'menu' : S.phase === 'night' ? 'night' : S.phase === 'over' ? 'over' : day ? 'day' : 'lobby');
    if (!S) { showLineup(); return renderHome(); }
    if (S.phase === 'lobby') renderLobby();
    else renderGame();
    showLineup();
    tick();
  }

  let mood = 'menu';
  function setMood(m) { mood = m; if (window.WWScene) window.WWScene.setMood(m); }
  window.addEventListener('wwscene-ready', () => setMood(mood));

  const nameField = () => `
    <label class="field" for="name">Your name</label>
    <input id="name" type="text" maxlength="16" placeholder="Who enters the forest?" value="${esc(store.name)}" autocomplete="off">`;

  const accountRow = () => {
    const me = WWAccount.me();
    return `<div class="account-row"><span>${me ? `Signed in as <b>@${esc(me.username)}</b>` : WWAccount.ready() ? 'Playing as a guest' : 'Connecting…'}</span>
      <button class="tiny k-friends" data-action="account">${me ? 'Account' : 'Sign in'}</button></div>`;
  };

  function renderHome() {
    if (homeView === 'quit') {
      $app.innerHTML = `<div class="menu3d"><div class="menu-card center">
        <h1 class="title">Farewell</h1>
        <p class="muted">The forest lets you go… this time.<br>You can close this tab now.</p>
        <button class="slab" data-action="return"><span>Return to the forest</span></button>
      </div></div>`;
      return;
    }
    const title = '<h1 class="title">Werewolf</h1>';
    if (homeView === 'host') {
      $app.innerHTML = `<div class="menu3d"><div class="menu-card">
        ${title}
        <p class="sub">Open a room and summon your village.</p>
        ${nameField()}
        <button class="slab lead" data-action="create"><span>Create a new room</span></button>
        <button class="slab" data-action="menu"><span>Back</span></button>
        <p class="small muted">You need at least 4 players. The website runs the game: at night the living fall silent while
        the roles act in secret, and by day the village argues and votes someone out.</p>
      </div></div>`;
      return;
    }
    const unread = WWFriends.unread(), last = WWLink.lastRoom();
    $app.innerHTML = `<div class="menu3d"><div class="menu-card">
      ${title}
      <p class="sub">${urlCode ? `You have been summoned to room <b>${esc(urlCode)}</b>.` : 'Trust no one after dark.'}</p>
      ${nameField()}
      ${accountRow()}
      <div class="joinrow">
        <input id="code" class="code" type="text" maxlength="4" placeholder="CODE" aria-label="Room code" value="${esc(urlCode)}" autocomplete="off">
        <button class="${urlCode ? 'primary' : ''}" data-action="join">Join</button>
      </div>
      ${last ? `<button class="big" data-action="returnGame">Return to your game (${esc(last.code)})</button>` : ''}
      <nav class="menu" aria-label="Main menu">
        <button class="slab lead" data-action="host"><span>Hosting</span></button>
        <button class="slab" data-action="character"><span>Character</span></button>
        <button class="slab" data-action="explore"><span>Explore village</span></button>
        <button class="slab" data-action="friends"><span>Friends</span>${unread ? `<b class="count">${unread}</b>` : ''}</button>
        <button class="slab" data-action="settings"><span>Settings</span></button>
        <button class="slab" data-action="download"><span>Download the game</span></button>
        <button class="slab" data-action="quit"><span>Quit</span></button>
      </nav>
      <p class="version">Version ${esc(WWVersion.number)} · ${esc(WWVersion.date)}<span role="status" class="${versionBad ? 'warn' : ''}">${esc(versionNote)}</span></p>
      <p class="version">Icons by the artists of <a href="https://game-icons.net" target="_blank" rel="noopener">game-icons.net</a> (CC BY 3.0)</p>
    </div></div>`;
  }

  /** The page updates by itself, the server only when it is restarted. Say so when the two differ. */
  let versionNote = '', versionBad = false;
  async function checkVersion() {
    let note = '', bad = false;
    try {
      const res = await fetch('/version', { cache: 'no-store' });
      if (!res.ok && res.status !== 404) return;
      const running = res.ok ? (await res.json()).number : '0'; // servers before 1.3.0 do not know this address
      const newer = running.localeCompare(WWVersion.number, 'en', { numeric: true });
      bad = newer !== 0;
      const mine = ['localhost', '127.0.0.1'].includes(location.hostname);
      if (newer > 0) note = `Version ${running} is ready. Refresh this page to get it.`;
      else if (newer < 0) note = mine ? 'Update not finished. Close the black window, then start Werewolf again.' : 'Update not finished. The host needs to restart the game.';
      else note = 'Update complete';
    } catch { return; /* offline: the connection banner says so */ }
    versionNote = note; versionBad = bad;
    const el = document.querySelector('.version span');
    if (el) { el.textContent = note; el.classList.toggle('warn', bad); }
  }

  function quitGame() {
    WWSettings.stopSpeaking();
    WWModal.closeAll();
    homeView = 'quit';
    socket.disconnect();
    render();
    window.close(); // browsers only allow this for some tabs; otherwise the farewell screen stays
  }

  function stepper(action, attrs, value, suffix = '') {
    return `<div class="stepper">
      <button data-action="${action}" ${attrs} data-delta="-1">−</button>
      <span class="val">${value}${suffix}</span>
      <button data-action="${action}" ${attrs} data-delta="1">+</button>
    </div>`;
  }

  /** A collapsible block that remembers whether it was open. */
  const section = (key, summary, body) => `<details data-k="${key}" ${openSec.has(key) ? 'open' : ''}><summary>${summary}</summary>${body}</details>`;

  function roleTile(r, k, edit) {
    const head = `<span class="ricon ${r.team}">${WWIcon(r.id)}</span><span class="rn">${r.name}</span><span class="pts">${signed(r.points)}</span>`;
    let main;
    if (edit && r.max === 1) main = `<button class="rpick" data-action="pick" data-role="${r.id}" aria-pressed="${k > 0}">${head}</button>`;
    else if (edit) {
      const step = (d, off, label) => `<button data-action="role" data-role="${r.id}" data-delta="${d}" aria-label="${label} ${r.name}" ${off ? 'disabled' : ''}>${d < 0 ? '−' : '+'}</button>`;
      main = `<div class="rpick">${head}</div><div class="stepper">${step(-1, !k, 'Fewer')}<span class="val">${k}</span>${step(1, k >= r.max, 'More')}</div>`;
    } else main = `<div class="rpick">${head}${k > 1 ? `<b>× ${k}</b>` : ''}</div>`;
    const open = infoOpen.has(r.id);
    return `<div class="rtile ${edit && k ? 'on' : ''}">${main}
      <button class="rinfo" data-action="info" data-role="${r.id}" aria-label="About ${r.name}" aria-expanded="${open}">ⓘ</button>
      ${open ? `<p class="small">${r.desc}</p>` : ''}</div>`;
  }

  /** Villagers are not picked: they fill the empty places. */
  const villagerTile = (spare) => roleTile(ROLES.villager, spare, false).replace('<b>×', '<b>auto ×');

  /** Every card, to read. */
  const allCards = () => section('all-cards', `${WWIcon('apprentice')} See all ${R.IDS.length} roles`,
    `<div class="rgrid">${R.IDS.map((id) => roleTile(ROLES[id], 0, false)).join('')}</div>`);

  /** The host's role picker. Guests never see what is picked. */
  function rolePicker(counts) {
    const spare = Math.max(0, S.players.length - R.total(counts));
    return Object.entries(R.TEAMS).map(([team, t]) => {
      const list = R.IDS.filter((id) => id !== 'villager' && ROLES[id].team === team);
      const k = list.reduce((a, id) => a + (counts[id] || 0), 0);
      return section(`team-${team}`, `${WWIcon(t.icon)} ${t.name}${k ? ` · ${k}` : ''}`,
        `<div class="rgrid">${team === 'village' ? villagerTile(spare) : ''}${list.map((id) => roleTile(ROLES[id], counts[id] || 0, true)).join('')}</div>`);
    }).join('');
  }

  function renderLobby() {
    const host = isHost();
    const st = S.settings;
    const n = S.players.length;
    // Only the host is told the picks (settings.roles is null for everyone else).
    const counts = host ? R.clean(st.autoRoles ? R.auto(n) : st.roles) : null;
    const problem = counts && R.problem(counts, n);
    const need = Math.max(0, S.minPlayers - n);
    const fmt = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m${sec % 60 ? (sec % 60) + 's' : ''}` : `${sec}s`);

    const players = S.players.map((p) => `
      <li class="${p.id === S.meId ? 'me' : ''}">
        <span class="pname">${p.id === S.hostId ? `${WWIcon('host')} ` : ''}${esc(p.name)}${p.id === S.meId ? ' (you)' : ''}</span>
        ${p.wins > 0 ? `<span class="tag">${WWIcon('trophy')} ${p.wins}</span>` : ''}
        ${p.connected ? WWLink.badge(p.id) : '<span class="tag off">offline</span>'}
        ${p.walking ? '<span class="tag">in the village</span>' : ''}
        ${p.id !== S.meId && p.connected && !WWFriends.isFriend(p.friendId) ? `<button class="tiny" data-action="addFriend" data-id="${p.id}" aria-label="Add ${esc(p.name)} as a friend">+ Friend</button>` : ''}
        ${host && p.id !== S.meId ? `<button class="tiny danger" data-action="kick" data-id="${p.id}">Kick</button>` : ''}
      </li>`).join('');

    const timeRow = (label, key, step) => `
      <div class="setting"><span>${label}</span>
        ${host ? stepper('adj', `data-key="${key}" data-step="${step}"`, fmt(st[key])) : `<b>${fmt(st[key])}</b>`}
      </div>`;

    let roleSetup = `<p class="small"><b>The host picks the roles in secret.</b></p>${allCards()}`;
    if (counts) {
      const picked = R.total(counts);
      const bal = R.balance(R.fill(counts, n));
      roleSetup = `
        <div class="setting"><span>Auto-balance roles</span>
          <button class="toggle ${st.autoRoles ? 'on' : ''}" data-action="auto">${st.autoRoles ? 'On' : 'Off'}</button>
        </div>
        <p class="small"><b>${picked > n ? `${picked} roles for ${n} players.` : `${picked} of ${n} players have a role, the rest are Villagers.`}</b><br>
          Balance ${signed(bal)}: ${Math.abs(bal) <= 3 ? 'balanced' : bal > 0 ? 'helps the village' : 'helps the werewolves'}</p>
        <p class="small muted">Only you can see these picks. Tap a card to add or remove it.${st.autoRoles ? ' Auto-balance then turns off.' : ''} The lit cards are in this game.</p>
        ${rolePicker(counts)}`;
    }

    $app.innerHTML = `
      <div class="panel center">
        <h3>Room code</h3>
        <div class="room-code">${esc(S.code)}</div>
        <div class="row"><button data-action="copy">Copy invite link</button><button data-action="friends">Invite friends</button></div>
        ${!isLocal ? '' : shareUrl ? `<p class="small muted">${WWIcon('check')} The invite link works for friends anywhere.</p>`
          : `<p class="small muted">${WWIcon('warn')} The friends link is not ready. Until it is, the invite link only works on this PC. If you just started the game, wait a few seconds.</p>`}
      </div>

      <div class="panel">
        <h3>Players (${n})</h3>
        <div id="lineup"></div>
        <div class="row lineup-row"><button data-action="character">Change my character</button><button data-action="explore">Walk in the village</button></div>
        <ul class="plist">${players}</ul>
        <p class="small muted">Talk on Discord, or open the chat and press Join voice.</p>
      </div>

      <div class="panel">
        <h3>Game settings ${host ? '' : '<span class="small">(host only)</span>'}</h3>
        ${roleSetup}
        <div class="setting"><span>Reveal role on death</span>
          ${host ? `<button class="toggle ${st.revealOnDeath ? 'on' : ''}" data-action="revealDeath">${st.revealOnDeath ? 'On' : 'Off'}</button>` : `<b>${st.revealOnDeath ? 'On' : 'Off'}</b>`}
        </div>
        ${timeRow(`${WWIcon('hands')} Day 1 talk`, 'day1Sec', 30)}
        ${timeRow(`${WWIcon('talk')} Day talk`, 'discussSec', 30)}
        ${timeRow(`${WWIcon('moon')} Night`, 'nightSec', 15)}
        ${timeRow(`${WWIcon('scales')} Vote`, 'voteSec', 15)}
      </div>

      ${host
        ? `<button class="primary big" data-action="start" ${need || problem ? 'disabled' : ''}>${need ? `Need ${need} more player${need > 1 ? 's' : ''}` : 'Start Game'}</button>
          ${!need && problem ? `<p class="center small warn">${problem}</p>` : ''}`
        : '<p class="center muted">Waiting for the host to start the game…</p>'}
      ${footer()}`;
  }

  const PHASE_TITLES = {
    reveal: () => `${WWIcon('masks')} Role Reveal`,
    night: () => `${WWIcon('moon')} Night ${S.day}`,
    announce: () => `${WWIcon('sunrise')} Day ${S.day}`,
    discussion: () => `${WWIcon('talk')} Day ${S.day} · Discuss`,
    vote: () => `${WWIcon('scales')} Day ${S.day} · Vote`,
    hunter: () => `${WWIcon('hunter')} Hunter`,
    over: () => `${WWIcon('flag')} Game Over`,
  };

  function renderGame() {
    const me = meP();
    const dead = !me.alive && S.phase !== 'over';
    $app.innerHTML = `
      <div class="topbar">
        <span class="badge">Room ${esc(S.code)}</span>
        <span class="phase-title">${PHASE_TITLES[S.phase] ? PHASE_TITLES[S.phase]() : ''}</span>
        <span class="timer" data-timer></span>
      </div>
      ${statusBanner(me, dead)}
      ${roleCard(me)}
      ${phasePanel(me)}
      ${lettersPanel()}
      ${playersPanel()}
      ${logPanel()}
      ${footer()}`;
  }

  function statusBanner(me, dead) {
    if (S.phase === 'over') return '';
    if (dead) {
      return S.ghost
        ? `<div class="dead-banner">${WWIcon('ghost')} You are the Ghost. <b>Stay muted on Discord</b>. You cannot speak or vote, but each day you may send one letter.</div>`
        : `<div class="dead-banner">${WWIcon('skull')} You are dead. <b>Stay muted on Discord</b>. In-game chat and voice only reach the other dead.</div>`;
    }
    if (me.away) return `<div class="dead-banner">${WWIcon('door')} You are away from the village. You cannot talk or vote. You return after the vote.</div>`;
    if (me.silenced) return `<div class="dead-banner">${WWIcon('spellcaster')} You may not speak or chat today. <b>Stay muted on Discord</b>.</div>`;
    return '';
  }

  // While your role card is hidden, keep secret info (your role, marks, notes) hidden too.
  const hideSecret = () => { const me = meP(); return !cardOpen && me.alive && S.phase !== 'over'; };
  const marksOf = (p) => (hideSecret() ? [] : p.marks || []);

  function roleCard(me) {
    const r = ROLES[me.role];
    if (!r) return '';
    const notes = S.notes || [];
    if (cardOpen) notes.forEach((n) => readNotes.add(n));
    else {
      const news = notes.some((n) => !readNotes.has(n));
      return `<div class="rolecard" data-action="card">
        <div class="pic">${WWIcon('card')}</div><div class="rname">Your Role</div>
        ${news ? `<div class="news">${WWIcon('bell')} You have news</div>` : ''}
        <div class="hint">Tap to reveal and keep it secret!</div></div>`;
    }
    const team = R.TEAMS[r.team];
    return `<div class="rolecard ${r.team}" data-action="card">
      <div class="pic">${WWIcon(r.id)}</div>
      <div class="rname">${r.name}</div>
      <div class="small muted">${WWIcon(team.icon)} ${team.name} · ${signed(r.points)} points</div>
      <p class="rdesc">${r.desc}</p>
      ${notes.map((n) => `<p class="rdesc"><b>${esc(n)}</b></p>`).join('')}
      <div class="hint">Tap to hide</div></div>`;
  }

  /** Grid of player buttons. opts: { action, filter, selected (id or ids), info, disabled, attrs, cls } */
  function targetGrid(opts) {
    const list = S.players.filter(opts.filter);
    if (!list.length) return '<p class="muted">No valid targets.</p>';
    const chosen = [].concat(opts.selected || []);
    return `<div class="grid">${list.map((p) => {
      const sel = chosen.includes(p.id);
      const dis = opts.disabled ? opts.disabled(p) : false;
      const info = opts.info ? opts.info(p) : '';
      const extraCls = opts.cls ? opts.cls(p) : '';
      const marks = marksOf(p).map((m) => `<span class="tag tone-${esc(m.tone)}">${WWIcon(m.icon)} ${esc(m.text)}</span>`).join('');
      return `<button class="target ${sel ? 'selected' : ''} ${extraCls}" data-action="${opts.action}" data-id="${p.id}" ${opts.attrs || ''} aria-pressed="${sel}" ${dis ? 'disabled' : ''}>
        <span class="tname">${esc(p.name)}${p.id === S.meId ? ' (you)' : ''}</span>
        ${marks ? `<span class="marks">${marks}</span>` : ''}
        ${info ? `<span class="tinfo">${info}</span>` : ''}</button>`;
    }).join('')}</div>`;
  }

  function lettersPanel() {
    const letters = S.letters || [];
    const canSend = S.ghost && S.ghost.canSend && ['discussion', 'vote'].includes(S.phase);
    if (!letters.length && !canSend) return '';
    const abc = canSend
      ? `<p class="muted">Send the village one letter today.</p>
        <div class="letters">${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `<button data-action="letter" data-id="${l}">${l}</button>`).join('')}</div>`
      : '';
    const sent = letters.map((l) => `<span class="letter"><b>${esc(l.letter)}</b><small>Day ${esc(l.day)}</small></span>`).join('');
    return `<div class="panel center"><h3>${WWIcon('ghost')} Letters from the Ghost</h3>${sent ? `<div class="sent">${sent}</div>` : ''}${abc}</div>`;
  }

  function phasePanel(me) {
    switch (S.phase) {
      case 'reveal': {
        const r = S.ready;
        return `<div class="panel center">
          <h2>Check your secret role</h2>
          <p class="muted">Tap the card above. Don't say it on Discord! Day 1 begins when everyone is ready.</p>
          <button class="primary big" data-action="ready" ${r.me ? 'disabled' : ''}>${r.me ? 'Waiting for others…' : "I'm ready"}</button>
          <div class="progress"><div style="width:${(r.count / r.total) * 100}%"></div></div>
          <p class="small muted">${r.count}/${r.total} ready</p></div>`;
      }
      case 'night': return nightPanel(me);
      case 'announce': {
        const a = S.announcement || { title: '', lines: [] };
        const bd = a.breakdown && a.breakdown.length
          ? `<div style="margin-top:14px">${section('votes', 'See who voted for whom',
              `<ul class="log" style="text-align:left">${a.breakdown.map((b) => `<li>${esc(b.from)} → <b>${esc(b.to)}</b></li>`).join('')}</ul>`)}</div>`
          : '';
        return `<div class="panel announce">
          <div class="atitle">${WWIcon.line(a.title)}</div>
          ${a.lines.map((l) => `<div class="aline">${WWIcon.line(l)}</div>`).join('')}${bd}
          ${isHost() ? '<button class="ghost" style="margin-top:14px" data-action="skipStory">Skip the story</button>' : ''}</div>`;
      }
      case 'discussion': {
        const sk = S.skip;
        const first = S.firstDay;
        return `<div class="panel center">
          <div class="bigicon">${WWIcon(first ? 'hands' : 'talk')}</div>
          <h2>${first ? 'Meet the village' : 'Talk it out!'}</h2>
          <p class="muted">${first ? 'Say hello and get to know each other. There is no vote today. Night begins when the timer ends.' : 'Share suspicions, defend yourself, catch the liars. Voting starts when the timer ends.'}</p>
          ${me.alive && !me.away ? `<button class="${sk.me ? '' : 'primary'} big" data-action="skip">${sk.me ? 'Cancel and keep talking' : first ? 'Ready for night' : 'Ready to vote'}</button>` : ''}
          <p class="small muted">${sk.count}/${sk.needed} players are ${first ? 'ready for night' : 'ready to vote'}</p>
          ${isHost() ? `<button class="tiny ghost" data-action="forceVote">Host: start the ${first ? 'night' : 'vote'} now</button>` : ''}
        </div>`;
      }
      case 'vote': return votePanel(me);
      case 'hunter': {
        if (S.hunterId === me.id) {
          return `<div class="panel">
            <h2>${WWIcon('hunter')} You were killed — take aim!</h2>
            <p class="muted">Choose one player to take down with you.</p>
            ${targetGrid({ action: 'shoot', filter: (p) => p.alive && p.id !== me.id })}
            <button class="ghost big" style="margin-top:10px" data-action="shoot" data-id="">Don't shoot</button></div>`;
        }
        return `<div class="panel center"><div class="bigicon">${WWIcon('hunter')}</div>
          <h2>${esc(pName(S.hunterId))}, the Hunter, is taking aim…</h2>
          <p class="muted">Someone is about to go down with them.</p></div>`;
      }
      case 'over': {
        const winners = S.winners || [];
        const icon = { village: 'village', wolves: 'alphawolf', vampires: 'vampire', cult: 'cultleader', lonewolf: 'lonewolf', tanner: 'tanner', hoodlum: 'hoodlum', nobody: 'grave' };
        const roles = S.players.map((p) => {
          const r = ROLES[p.role];
          return `<li><span class="pname">${esc(p.name)}</span>${r ? `<span class="tag ${teamTag[r.team]}">${WWIcon(r.id)} ${r.name}</span>` : ''}</li>`;
        }).join('');
        return `<div class="panel winner">
          ${winners.map((w, i) => `<div class="${i ? 'also' : ''}">
            <div class="winpic">${WWIcon(icon[w.team] || 'flag')}</div>
            <div class="wtitle">${esc(w.title.replace(/^\{\w+\} /, ''))}</div>
            <p class="muted">${w.playerIds.map((id) => esc(pName(id))).join(', ')}</p></div>`).join('')}
          ${isHost() ? '<button class="primary big" data-action="lobby">Play again</button>' : '<p class="muted">Waiting for the host to start a new round…</p>'}
        </div>
        <div class="panel"><h3>All roles</h3><ul class="plist">${roles}</ul></div>`;
      }
      default: return '';
    }
  }

  const lockedIn = (t) => t.final && !!(t.picked || t.skipped || t.result);
  const pickKey = (id) => `${S.day}:${id}`;
  const selection = (t) => picks[pickKey(t.id)] || t.picked || [];

  function nightPanel(me) {
    if (!me.alive || !S.night) {
      return `<div class="panel center"><div class="bigicon">${WWIcon('ghost')}</div><h2>The night passes…</h2>
        <p class="muted">Watch silently from the afterlife.</p></div>`;
    }
    if (!S.night.tasks.length) {
      return `<div class="panel center"><div class="bigicon">${WWIcon('moon')}</div>
        <h2>Night time: stay silent</h2>
        <p class="muted">Mute or stay quiet on Discord. Wait for morning…</p></div>`;
    }
    return S.night.tasks.map(taskPanel).join('');
  }

  function taskPanel(t) {
    const locked = lockedIn(t);
    const sel = selection(t);
    const votes = (['wolf', 'wolf2', 'wolf3', 'bite'].includes(t.id) && S.night.packVotes) || {};
    const pickers = (id) => Object.entries(votes).filter(([, ids]) => [].concat(ids).includes(id)).map(([w]) => esc(pName(w)));
    const attr = `data-task="${esc(t.id)}"`;
    let body = '';
    if (t.need > 0 && !(locked && !t.picked)) {
      body = targetGrid({
        action: 'night',
        attrs: attr,
        filter: (p) => t.targets.includes(p.id),
        selected: sel,
        disabled: () => locked,
        cls: (p) => (pickers(p.id).length ? 'wolfpick' : ''),
        info: (p) => { const w = pickers(p.id); return w.length ? `${WWIcon('werewolf')} ${w.join(', ')}` : ''; },
      });
    }
    const sent = t.picked && sel.join() === t.picked.join();
    let buttons = '';
    if (!locked) {
      if (t.need === 2) buttons += `<button class="primary big" data-action="confirm" ${attr} ${sel.length === 2 && !sent ? '' : 'disabled'}>${sent ? 'Chosen' : `Confirm (${sel.length}/2)`}</button>`;
      if (t.need === 0) buttons += `<button class="primary big" data-action="use" ${attr} ${t.picked ? 'disabled' : ''}>${t.picked ? 'Used' : 'Use'}</button>`;
      if (t.canSkip) buttons += `<button class="ghost big" data-action="skipTask" ${attr} ${t.skipped ? 'disabled' : ''}>${t.skipped ? 'Skipped' : 'Skip'}</button>`;
    }
    const status = t.skipped ? 'You skipped.'
      : t.picked && t.picked.length ? `You chose ${t.picked.map((id) => esc(pName(id))).join(' and ')}.`
        : t.picked ? 'Done.' : '';
    return `<div class="panel">
      <h2>${esc(t.title)}</h2>
      ${t.hint ? `<p class="muted">${esc(t.hint)}</p>` : ''}
      ${t.result ? `<p class="result">${esc(t.result)}</p>` : ''}
      ${body}
      ${status ? `<p class="small muted">${status}</p>` : ''}
      ${buttons ? `<div class="stack taskbtns">${buttons}</div>` : ''}</div>`;
  }

  function votePanel(me) {
    const v = S.vote || {};
    const targets = v.targets || [];
    const votes = S.votes || {};
    const votersFor = (id) => Object.entries(votes).filter(([, t]) => t === id).map(([w]) => esc(pName(w)));
    const mine = votes[me.id];
    const skipVoters = votersFor('skip');
    const how = !v.canVote ? (me.alive ? 'You cannot vote today.' : 'You are dead and cannot vote.')
      : v.mustSkip ? 'You must skip this vote.'
        : `Tap a player to vote. You can change your vote until voting ends.${v.canSkip ? '' : ' You cannot skip.'}`;
    return `<div class="panel">
      <h2>${WWIcon('scales')} Who should be eliminated?</h2>
      ${v.double ? '<p class="result">Two people are voted out today.</p>' : ''}
      <p class="muted">${how} (${Object.keys(votes).length} voted)</p>
      ${v.note ? `<p class="small"><b>${esc(v.note)}</b></p>` : ''}
      ${targetGrid({
        action: 'vote',
        filter: (p) => p.alive && (targets.includes(p.id) || votersFor(p.id).length),
        selected: mine,
        disabled: (p) => !v.canVote || v.mustSkip || !targets.includes(p.id),
        info: (p) => { const w = votersFor(p.id); return w.length ? `${WWIcon('ballot')} ${w.length}: ${w.join(', ')}` : ''; },
      })}
      <button class="big ${mine === 'skip' ? 'primary' : ''}" style="margin-top:10px" data-action="vote" data-id="skip" ${v.canVote && (v.canSkip || v.mustSkip) ? '' : 'disabled'}>
        Skip vote${skipVoters.length ? ` (${skipVoters.length}: ${skipVoters.join(', ')})` : ''}</button>
    </div>`;
  }

  function playersPanel() {
    const counts = S.roleCounts
      ? R.IDS.filter((id) => S.roleCounts[id] > 0).map((id) => `${S.roleCounts[id]} ${WWIcon(id)} ${S.roleCounts[id] > 1 ? plural(id) : ROLES[id].name}`).join(' · ')
      : '';
    const hide = hideSecret();
    const items = S.players.map((p) => {
      const role = p.role && !(hide && p.alive) ? ROLES[p.role] : null;
      let tags = role ? `<span class="tag ${teamTag[role.team]}">${WWIcon(role.id)} ${role.name}</span>` : '';
      tags += marksOf(p).map((m) => `<span class="tag tone-${esc(m.tone)}">${WWIcon(m.icon)} ${esc(m.text)}</span>`).join('');
      if (p.away) tags += `<span class="tag">${WWIcon('door')} away</span>`;
      if (p.silenced) tags += `<span class="tag">${WWIcon('spellcaster')} silenced</span>`;
      if (p.wins > 0) tags += `<span class="tag">${WWIcon('trophy')} ${p.wins}</span>`;
      tags += p.connected ? WWLink.badge(p.id) : '<span class="tag off">offline</span>';
      return `<li class="${p.id === S.meId ? 'me' : ''} ${p.alive ? '' : 'dead'}">
        <span class="${p.alive ? 'alive' : ''}">${WWIcon(p.alive ? 'dot' : 'skull')}</span>
        <span class="pname">${p.id === S.hostId ? `${WWIcon('host')} ` : ''}${esc(p.name)}${p.id === S.meId ? ' (you)' : ''}</span>${tags}</li>`;
    }).join('');
    return `<div class="panel">
      <h3>Players · ${S.players.filter((p) => p.alive).length} alive</h3>
      ${counts ? `<p class="small muted" style="margin-top:0">In this game: ${counts}</p>` : ''}
      <ul class="plist">${items}</ul></div>`;
  }

  function logPanel() {
    if (!S.log.length) return '';
    return `<div class="panel">${section('log', `${WWIcon('scroll')} Game log`, `<ul class="log">${S.log.slice().reverse().map((l) => `<li>${WWIcon.line(l)}</li>`).join('')}</ul>`)}</div>`;
  }

  function footer() {
    return `<div class="footer">
      <button class="ghost" data-action="settings">Settings</button>
      <button class="ghost" data-action="friends">Friends</button>
      <button class="ghost" data-action="leave">Leave</button></div>`;
  }

  function tick() {
    const el = document.querySelector('[data-timer]');
    if (!el) return;
    if (!S || !S.phaseEndsAt) { el.textContent = ''; return; }
    const sec = Math.ceil(Math.max(0, S.phaseEndsAt - (Date.now() + offset)) / 1000);
    el.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    el.classList.toggle('low', sec <= 10);
  }
  setInterval(tick, 250);

  let toastTimer = null;
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 3000);
  }

  // ------------------------------------------------------------ input
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  function saveName(name) { store.name = name; LS.setItem('ww_name', name); }
  $app.addEventListener('input', (e) => { if (e.target.id === 'name') saveName(e.target.value.trim()); });
  $app.addEventListener('change', (e) => { if (e.target.id === 'name') WWAccount.sayName(); });

  function doJoin() {
    const name = val('name');
    const code = val('code').toUpperCase();
    if (!name) return toast('Enter your name first.');
    if (code.length !== 4) return toast('Enter the 4-letter room code.');
    saveName(name);
    WWAccount.sayName();
    send('join', { code, name, token: store.token, look: WWLook.saved() });
  }

  /** On the host's own PC, friends need the public link instead of localhost. */
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  let shareUrl = null;
  async function findShare() {
    let url = null;
    try { url = (await (await fetch('/share')).json()).url; } catch (e) { /* asked again below */ }
    if (url !== shareUrl) { shareUrl = url; if (S && S.phase === 'lobby') render(); }
    setTimeout(findShare, url ? 20000 : 3000);
  }
  if (isLocal) findShare();

  async function copyInvite() {
    const link = `${shareUrl || location.origin}/?room=${S.code}`;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Werewolf Online', text: `Join my room ${S.code}`, url: link }); return; }
      catch (e) { if (e.name === 'AbortError') return; } // otherwise copy it instead
    }
    try {
      await navigator.clipboard.writeText(link);
      toast('Invite link copied — paste it in Discord!');
    } catch (e) {
      const box = document.createElement('input');
      Object.assign(box, { type: 'text', readOnly: true, value: link });
      box.setAttribute('aria-label', 'Invite link');
      WWModal.open({ title: 'Copy this link', body: box, className: 'ww-ask' });
      box.focus(); box.select();
    }
  }

  document.addEventListener('toggle', (e) => {
    const k = e.target.dataset && e.target.dataset.k;
    if (k) openSec[e.target.open ? 'add' : 'delete'](k);
  }, true);

  $app.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'code' || (e.target.id === 'name' && val('code'))) doJoin();
  });

  $app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (!b || b.disabled) return;
    unlockAudio();
    const id = b.dataset.id;
    const delta = Number(b.dataset.delta || 0);
    switch (b.dataset.action) {
      case 'create': {
        const name = val('name');
        if (!name) return toast('Enter your name first.');
        saveName(name);
        WWAccount.sayName();
        send('create', { name, token: store.token, look: WWLook.saved() });
        break;
      }
      case 'join': doJoin(); break;
      case 'host': homeView = 'host'; render(); break;
      case 'menu': homeView = 'menu'; render(); break;
      case 'friends': WWFriends.open(); break;
      case 'account': WWAccount.open(); break;
      case 'returnGame': { const last = WWLink.lastRoom(); if (last) joinRoom(last.code); break; }
      case 'explore': openVillage(); break;
      case 'character': openCharacter(); break;
      case 'settings': WWSettings.open(); break;
      case 'download': WWGet.open(); break;
      case 'quit': quitGame(); break;
      case 'return': homeView = 'menu'; socket.connect(); render(); break;
      case 'addFriend': WWFriends.addPlayer(id); break;
      case 'copy': copyInvite(); break;
      case 'kick': send('kick', { playerId: id }); break;
      case 'adj': {
        const key = b.dataset.key;
        send('settings', { [key]: S.settings[key] + delta * Number(b.dataset.step) });
        break;
      }
      case 'role':
      case 'pick': {
        const id = b.dataset.role;
        const roles = R.clean(S.settings.autoRoles ? R.auto(S.players.length) : S.settings.roles);
        roles[id] = b.dataset.action === 'pick' ? (roles[id] ? 0 : 1) : (roles[id] || 0) + delta;
        send('settings', { autoRoles: false, roles: R.clean(roles) });
        break;
      }
      case 'info': { const r = b.dataset.role; if (!infoOpen.delete(r)) infoOpen.add(r); render(); break; }
      case 'auto': send('settings', { autoRoles: !S.settings.autoRoles }); break;
      case 'revealDeath': send('settings', { revealOnDeath: !S.settings.revealOnDeath }); break;
      case 'start': send('start'); break;
      case 'card': cardOpen = !cardOpen; render(); break;
      case 'ready': send('ready'); break;
      case 'night': {
        const t = S.night && S.night.tasks.find((x) => x.id === b.dataset.task);
        if (!t) break;
        if (t.need === 1) { send('nightAction', { task: t.id, targets: [id] }); break; }
        const sel = selection(t);
        picks[pickKey(t.id)] = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id].slice(-2);
        render();
        break;
      }
      case 'confirm': {
        const t = S.night && S.night.tasks.find((x) => x.id === b.dataset.task);
        if (t) send('nightAction', { task: t.id, targets: selection(t) });
        break;
      }
      case 'use': send('nightAction', { task: b.dataset.task, targets: [] }); break;
      case 'skipTask': delete picks[pickKey(b.dataset.task)]; send('nightAction', { task: b.dataset.task, skip: true }); break;
      case 'letter': send('ghostLetter', { letter: id }); break;
      case 'skipStory': send('skipStory'); break;
      case 'skip': send('skipDiscussion'); break;
      case 'forceVote': send('skipDiscussion', { force: true }); break;
      case 'vote': send('vote', { targetId: id }); break;
      case 'shoot': send('hunterShoot', { targetId: id || null }); break;
      case 'lobby': send('backToLobby'); break;
      case 'leave':
        leaveRoom(); break;
    }
  });

  // The menu card leans toward the pointer.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  window.addEventListener('pointermove', (e) => {
    const card = !S && !calm.matches && e.pointerType === 'mouse' && document.querySelector('.menu-card');
    if (!card) return;
    card.style.setProperty('--ry', `${(e.clientX / window.innerWidth - 0.5) * 14}deg`);
    card.style.setProperty('--rx', `${(0.5 - e.clientY / window.innerHeight) * 10}deg`);
  });

  const ctx = { socket, getState: () => S, toast, getName: () => store.name, joinRoom };
  WWLink.init(ctx);
  WWLink.onLastRoom(() => {
    if (S || homeView !== 'menu') return;
    const typed = ['name', 'code'].map((id) => document.getElementById(id)).filter(Boolean).map((n) => [n.id, n.value, n === document.activeElement]);
    render(); // what was typed stays
    for (const [id, value, focus] of typed) { const n = document.getElementById(id); n.value = value; if (focus) n.focus(); }
  });
  [WWSettings, WWAccount, WWFriends, WWChat, WWVoice].forEach((m) => m.init(ctx));
  WWAccount.onChange((me) => {
    const box = document.getElementById('name');
    if (me && !store.name && !(box && box.value.trim())) { // a new link: bring the name along
      saveName(me.name);
      if (box) box.value = me.name;
    }
    const row = document.querySelector('.account-row');
    if (row) row.outerHTML = accountRow();
  });
  WWFriends.onChange(() => {
    if (S && S.phase === 'lobby') return render();
    const btn = document.querySelector('.menu [data-action="friends"]');
    if (!btn) return;
    const n = WWFriends.unread();
    btn.innerHTML = `<span>Friends</span>${n ? `<b class="count">${n}</b>` : ''}`;
  });
  render();
})();
