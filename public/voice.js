/* Voice chat. Players connect straight to each other (WebRTC). Where a network blocks that, the sound for that one player
 * goes through the game server instead (voicepipe.js). The sender picks one way per player, so nobody is heard twice. */
(function () {
  'use strict';
  const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  let ctx, state = null, mic = null, joined = false, joining = false, muted = false, error = null;
  let rejoin = false, gen = 0, micId = '', ac = null, localMeter = null, timer = null;
  let speaking = [], shown = '';
  let listen = null; // why we can only listen
  let cap = null, capOn = false; // records the mic for the way through the game
  let pipe = null, loading = null; // can we use that way? null: not known yet
  const PATIENCE = 5000; // wait this long for a direct connection
  const peers = new Map();
  const listeners = [];

  const settings = () => (window.WWSettings && window.WWSettings.get()) || {};
  const volume = () => { const v = settings().voiceVolume; return typeof v === 'number' ? Math.min(1, Math.max(0, v)) : 1; };
  const voiceState = () => (state && state.voice) || { members: [], sendTo: [] };
  const rand = () => Math.random().toString(36).slice(2, 10);

  function canTalk() {
    if (!state) return false;
    const me = (state.players || []).find((p) => p.id === state.meId);
    return !(state.phase === 'night' && me && me.alive);
  }
  /** How we reach one player: 'connected' (directly), 'game', 'connecting' or 'lost'. */
  function pathOf(p) {
    if (!p.game) return p.up ? 'connected' : 'connecting';
    if (pipe === false || p.pipe === false || p.missed > 2) return 'lost';
    return p.pipe ? 'game' : 'connecting';
  }
  /** path: how it goes overall, 'alone' when nobody else is in voice. listen: why we have no mic. tap: the browser wants a tap first. */
  function status() {
    const all = [...peers.values()].map((p) => [p.id, pathOf(p)]);
    const path = !all.length ? 'alone' : ['game', 'connected', 'connecting'].find((w) => all.some((a) => a[1] === w)) || 'lost';
    return {
      joined, muted, canTalk: canTalk(), speaking: speaking.slice(), error, listen, path: rejoin ? 'connecting' : path,
      lost: all.filter((a) => a[1] === 'lost').map((a) => a[0]),
      tap: joined && (!!ac && ac.state !== 'running' || [...peers.values()].some((p) => p.stuck)),
    };
  }
  function changed() {
    const s = status();
    shown = JSON.stringify(s);
    listeners.forEach((cb) => { try { cb(s); } catch (e) { console.error(e); } });
  }
  function signal(to, data) { ctx.socket.emit('voiceSignal', { to, data }); }

  // PRIVACY: the mic goes only to peers listed in sendTo, and never while muted.
  const mayHear = (id) => joined && !muted && !rejoin && !!mic && voiceState().sendTo.includes(id);
  function wanted(p) { return (!p.game && mayHear(p.id) && mic.getAudioTracks()[0]) || null; }
  function route(p) {
    p.want = wanted(p);
    if (p.busy || !p.sender || p.current === p.want) return;
    const sender = p.sender, track = p.want;
    p.busy = true;
    sender.replaceTrack(track).then(() => {
      if (p.sender !== sender) return;
      p.current = track;
      p.busy = false;
      route(p); // settle on the latest wanted value
    }).catch(() => {
      if (p.sender !== sender) return;
      p.busy = false;
      reset(p); // cannot be sure what is being sent, so drop the connection
      retry(p);
    });
  }
  function routeAll() {
    peers.forEach(route);
    const on = !!cap && [...peers.values()].some((p) => p.game && mayHear(p.id));
    if (on !== capOn && cap) cap.port.postMessage(on);
    capOn = on;
  }

  // ------------------------------------------------------------ through the game
  function loadPipe() {
    return loading ||= new Promise((ok, no) => {
      if (window.WWPipe) return ok();
      const s = document.createElement('script');
      s.src = 'voicepipe.js';
      s.onload = ok;
      s.onerror = no;
      document.head.append(s);
    }).then(() => ac && ac.audioWorklet && ac.audioWorklet.addModule('voicepipe.js')).catch((e) => { loading = null; throw e; });
  }
  /** Gets the way through the game ready for the current mic. */
  async function startPipe() {
    const g = gen, stream = mic;
    let ok = false;
    try {
      if (!ac) throw new Error('no sound in this browser');
      await loadPipe();
      if (g !== gen || stream !== mic) return;
      stopCap();
      if (mic) {
        cap = new AudioWorkletNode(ac, 'ww-mic');
        cap.port.onmessage = (e) => sendFrame(e.data);
        localMeter.src.connect(cap);
        cap.connect(ac.destination); // it is silent, but it only runs when connected
      }
      ok = true;
    } catch (e) { console.warn('voice through the game is not possible', e); }
    if (g !== gen || stream !== mic) return;
    pipe = ok;
    peers.forEach((p) => { if (p.game) tellPipe(p, true); });
    routeAll();
    changed();
  }
  function stopCap() {
    if (!cap) return;
    cap.port.onmessage = null;
    cap.port.postMessage(false);
    if (localMeter) try { localMeter.src.disconnect(cap); } catch (e) { /* already gone */ }
    cap.disconnect();
    cap = null;
    capOn = false;
  }
  function sendFrame(buf) {
    const to = [...peers.values()].filter((p) => p.game && mayHear(p.id)).map((p) => p.id);
    if (!to.length || !ctx.socket.connected) return;
    const t = ctx.socket.io.engine && ctx.socket.io.engine.transport;
    if (t && t.ws && t.ws.bufferedAmount > 4000) return; // our upload is behind: skip, do not fall further back
    ctx.socket.volatile.emit('voiceData', to, buf);
  }
  function tellPipe(p, ask) { if (pipe !== null) signal(p.id, { pipe, ask }); }
  /** Changes between direct and through the game when it is time. */
  function choose(p) {
    const now = Date.now(), game = !(p.up && p.theirs !== false) && now >= p.gameAt;
    if (game !== p.game) {
      p.game = game;
      p.askedAt = p.missed = 0;
      routeAll();
    }
    if (game && pipe !== null && now - p.askedAt > PATIENCE) { p.askedAt = now; p.missed++; tellPipe(p, true); }
  }

  const LEAD = 0.12, LATEST = 0.4; // seconds of sound kept waiting: at the start, and at most
  function onFrame(from, buf) {
    const p = joined && !rejoin && peers.get(from), pcm = p && ac && window.WWPipe && window.WWPipe.decode(buf);
    if (!pcm || ac.state !== 'running') return;
    let o = p.out;
    if (!o) {
      const src = ac.createBiquadFilter(), gain = ac.createGain();
      src.frequency.value = Math.min(7500, ac.sampleRate * 0.45);
      gain.gain.value = volume();
      src.connect(gain).connect(ac.destination);
      o = p.out = { src, gain, meter: meter(src), next: 0, waiting: new Set(), change: window.WWPipe.resampler(window.WWPipe.RATE, ac.sampleRate) };
    }
    const rate = ac.sampleRate, now = ac.currentTime * rate, s = [];
    if (o.next > now + LATEST * rate) { o.waiting.forEach((n) => n.stop()); o.waiting.clear(); o.next = 0; } // too far behind: drop the old sound
    const fresh = o.next < now;
    if (fresh) o.next = Math.ceil(now + LEAD * rate);
    pcm.forEach((x) => o.change(x, (y) => s.push(y)));
    if (fresh) for (let i = 0; i < 100; i++) s[i] *= i / 100; // no click
    const b = ac.createBuffer(1, s.length, rate), n = ac.createBufferSource();
    b.getChannelData(0).set(s);
    n.buffer = b;
    n.connect(o.src);
    n.onended = () => { n.disconnect(); o.waiting.delete(n); };
    n.start(o.next / rate);
    o.waiting.add(n);
    o.next += s.length;
  }
  function closeOut(p) {
    const o = p.out;
    if (!o) return;
    o.waiting.forEach((n) => n.stop());
    o.src.disconnect();
    o.gain.disconnect();
    p.out = null;
  }

  // ------------------------------------------------------------ sound

  /** Send thinner sound on a slow connection. */
  const BITRATE = { good: 32000, slow: 20000, bad: 12000 };
  function thin(p) {
    if (!p.sender || !p.sender.setParameters) return;
    try {
      const params = p.sender.getParameters();
      const max = BITRATE[(window.WWLink && window.WWLink.quality()) || 'good'];
      if (!params.encodings || !params.encodings.length || params.encodings.every((e) => e.maxBitrate === max)) return;
      params.encodings.forEach((e) => { e.maxBitrate = max; });
      p.sender.setParameters(params).catch(() => {});
    } catch (e) { /* this browser cannot: keep its own rate */ }
  }

  /** Measures a stream or an audio node. */
  function meter(from) {
    if (!ac) return null;
    try {
      const src = from instanceof MediaStream ? ac.createMediaStreamSource(from) : from;
      const an = ac.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      return { src, an, buf: new Uint8Array(an.fftSize) };
    } catch (e) { return null; }
  }
  function loud(m) {
    if (!m) return false;
    m.an.getByteTimeDomainData(m.buf);
    let sum = 0;
    for (const v of m.buf) sum += ((v - 128) / 128) ** 2;
    return Math.sqrt(sum / m.buf.length) > 0.02;
  }
  function poll() {
    if (ac && ac.state !== 'running' && navigator.userActivation && navigator.userActivation.isActive) unlock();
    const now = [];
    peers.forEach((p) => { choose(p); if (loud(p.meter) || loud(p.out && p.out.meter)) now.push(p.id); });
    const others = voiceState().members.some((id) => id !== state.meId);
    if (!muted && canTalk() && (voiceState().sendTo.length || !others) && loud(localMeter)) now.push(state.meId);
    speaking = now;
    if (JSON.stringify(status()) !== shown) changed();
  }

  function play(p) {
    const audio = p.audio, r = audio.play();
    if (r) r.then(() => { p.stuck = false; }, (e) => { if (p.audio === audio && e.name === 'NotAllowedError') p.stuck = true; });
  }
  /** Browsers start sound only after a tap, and iPhones stop it again after a call. */
  function unlock() {
    if (!joined && !joining) return;
    if (ac && ac.state !== 'running') ac.resume().catch(() => {});
    peers.forEach((p) => { if (p.audio && p.audio.paused) play(p); });
  }

  function reset(p) {
    clearTimeout(p.watch);
    clearTimeout(p.retryTimer);
    p.retryTimer = null;
    if (p.pc) {
      p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null;
      p.pc.close();
    }
    if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
    if (p.meter) p.meter.src.disconnect();
    p.pc = p.sender = p.audio = p.meter = p.current = p.want = null;
    p.busy = p.remote = p.stuck = false;
    if (p.up && !p.game) p.gameAt = Date.now() + PATIENCE;
    p.up = false;
    p.theirs = null; // their side of the connection: true, false, or not told
  }
  function drop(id) {
    const p = peers.get(id);
    if (!p) return;
    reset(p);
    closeOut(p);
    peers.delete(id);
  }
  function dropAll() { [...peers.keys()].forEach(drop); }

  function getPeer(id) {
    let p = peers.get(id);
    if (!p) {
      p = { id, offerer: state.meId < id, ice: [], chain: Promise.resolve(), tries: 0, seen: false, born: Date.now(), n: null,
        up: false, theirs: null, game: false, gameAt: Date.now() + PATIENCE, pipe: null, askedAt: 0, missed: 0 };
      peers.set(id, p);
    }
    return p;
  }
  function retry(p) {
    if (p.retryTimer || peers.get(p.id) !== p) return;
    const delay = Math.min(30000, 1000 * 2 ** p.tries++);
    p.retryTimer = setTimeout(() => {
      p.retryTimer = null;
      if (peers.get(p.id) !== p || !joined) return;
      if (p.offerer) offer(p); else signal(p.id, { hello: true });
    }, delay);
  }
  /** The direct connection is gone: go through the game, and try again in the background. */
  function lost(p) {
    if (p.up) signal(p.id, { n: p.n, up: false });
    p.up = false;
    p.gameAt = Math.min(p.gameAt, Date.now());
    choose(p);
    retry(p);
  }
  function connect(p, n) {
    reset(p);
    p.n = n;
    const pc = p.pc = new RTCPeerConnection(ICE);
    pc.onicecandidate = (e) => { if (e.candidate) signal(p.id, { n, candidate: e.candidate }); };
    pc.ontrack = (e) => {
      const stream = new MediaStream([e.track]);
      if (p.audio) p.audio.remove();
      if (p.meter) p.meter.src.disconnect();
      const a = p.audio = document.createElement('audio');
      a.autoplay = true;
      a.hidden = true;
      a.volume = volume();
      a.srcObject = stream;
      document.body.append(a);
      p.meter = meter(stream);
      play(p);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') { p.tries = 0; clearTimeout(p.watch); clearTimeout(p.retryTimer); p.retryTimer = null; thin(p); p.up = true; signal(p.id, { n, up: true }); choose(p); }
      else if (s === 'failed') lost(p);
      else if (s === 'disconnected') {
        clearTimeout(p.watch);
        p.watch = setTimeout(() => lost(p), 2000);
      }
    };
    return pc;
  }
  async function offer(p) {
    const n = rand();
    try {
      const pc = connect(p, n);
      p.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      route(p);
      await pc.setLocalDescription(await pc.createOffer());
      if (p.pc !== pc) return;
      signal(p.id, { n, sdp: pc.localDescription });
      p.watch = setTimeout(() => retry(p), 15000);
    } catch (e) {
      console.warn('voice offer failed', e);
      retry(p);
    }
  }
  async function flush(p) {
    const pc = p.pc;
    const mine = p.ice.filter((c) => c.n === p.n);
    p.ice = p.ice.filter((c) => c.n !== p.n);
    for (const c of mine) await pc.addIceCandidate(c.candidate).catch(() => {});
  }
  async function handle(p, data) {
    if (peers.get(p.id) !== p) return;
    if ('pipe' in data) {
      p.pipe = !!data.pipe;
      p.missed = 0;
      if (data.ask) tellPipe(p, false);
    } else if ('up' in data) {
      if (data.n !== p.n) return;
      p.theirs = !!data.up;
      if (!data.up) p.gameAt = Date.now();
      choose(p);
    } else if (data.hello) {
      if (p.offerer) await offer(p);
    } else if (data.candidate) {
      p.ice.push(data);
      if (p.ice.length > 100) p.ice.shift();
      if (p.remote) await flush(p);
    } else if (data.sdp && data.sdp.type === 'offer' && !p.offerer) {
      const pc = connect(p, data.n);
      await pc.setRemoteDescription(data.sdp);
      if (p.pc !== pc) return;
      const t = pc.getTransceivers()[0];
      t.direction = 'sendrecv';
      p.sender = t.sender;
      p.remote = true;
      route(p);
      await pc.setLocalDescription(await pc.createAnswer());
      if (p.pc !== pc) return;
      signal(p.id, { n: data.n, sdp: pc.localDescription });
      await flush(p);
    } else if (data.sdp && data.sdp.type === 'answer' && p.offerer && p.pc && data.n === p.n && !p.remote) {
      const pc = p.pc;
      await pc.setRemoteDescription(data.sdp);
      if (p.pc !== pc) return;
      p.remote = true;
      await flush(p);
    }
  }
  function onSignal(msg) {
    if (!joined || rejoin || !state || !msg || !msg.data || typeof msg.data !== 'object' || msg.from === state.meId) return;
    const p = getPeer(msg.from);
    p.chain = p.chain.then(() => handle(p, msg.data)).catch((e) => { console.warn('voice signal failed', e); retry(p); });
  }

  function sync() {
    if (!joined || rejoin || !state) return;
    const members = voiceState().members.filter((id) => id !== state.meId);
    peers.forEach((p) => {
      // A peer created by early signalling gets some time to show up in the state.
      if (!members.includes(p.id) && (p.seen || Date.now() - p.born > 10000)) drop(p.id);
    });
    routeAll();
    members.forEach((id) => {
      const p = getPeer(id);
      p.seen = true;
      if (p.offerer && !p.pc && !p.retryTimer) offer(p);
    });
  }

  function getMic() {
    const audio = { echoCancellation: true, noiseSuppression: true };
    micId = settings().micId || '';
    if (micId) audio.deviceId = { ideal: micId };
    return navigator.mediaDevices.getUserMedia({ audio });
  }
  function micError(e) {
    const n = e && e.name;
    if (!navigator.mediaDevices) return 'The microphone needs an https link or localhost.';
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone permission was denied. Allow it in your browser settings, then join again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No microphone found.';
    if (n === 'NotReadableError') return 'Your microphone is busy in another app.';
    return 'Could not start the microphone.';
  }
  function fail(text) {
    error = text;
    ctx.toast(text);
    changed();
  }
  function announce() {
    const g = gen;
    ctx.socket.emit('voiceJoin', {}, (res) => {
      if (g !== gen) return;
      if (res && res.error) { leave(); fail(res.error); return; }
      // Ask offerers to start fresh, in case they still hold an old connection to us.
      voiceState().members.forEach((id) => { if (id < state.meId) signal(id, { hello: true }); });
    });
  }

  async function join() {
    if (joined || joining || !state) return;
    joining = true;
    error = null;
    const g = ++gen;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !ac) ac = new AC(); // created inside the click so it may start
    if (ac && ac.state !== 'running') ac.resume().catch(() => {});
    changed();
    let stream = null, why = null;
    try { stream = await getMic(); }
    catch (e) {
      if (g !== gen) return;
      why = `${micError(e)} You can still listen.`;
      ctx.toast(why);
    }
    if (g !== gen || !state) { if (stream) stream.getTracks().forEach((t) => t.stop()); return; }
    mic = stream;
    joining = false;
    joined = true;
    muted = false;
    listen = why;
    // Without a mic, an iPhone on silent would also silence the others.
    if (navigator.audioSession) navigator.audioSession.type = mic ? 'auto' : 'playback';
    localMeter = mic && meter(mic);
    startPipe();
    timer = setInterval(poll, 150);
    announce();
    sync();
    changed();
  }

  function leave() {
    const was = joined;
    gen++;
    joined = joining = rejoin = muted = false;
    clearInterval(timer);
    dropAll();
    stopCap();
    if (mic) mic.getTracks().forEach((t) => t.stop());
    if (navigator.audioSession) navigator.audioSession.type = 'auto';
    if (localMeter) localMeter.src.disconnect();
    mic = localMeter = pipe = listen = null;
    speaking = [];
    error = null;
    if (was && ctx.socket.connected) ctx.socket.emit('voiceLeave', {});
    changed();
  }

  function setMuted(v) {
    muted = !!v;
    routeAll();
    changed();
  }

  async function onSettings() {
    peers.forEach((p) => { if (p.audio) p.audio.volume = volume(); if (p.out) p.out.gain.gain.value = volume(); });
    if (!joined || (settings().micId || '') === micId) return;
    const g = gen;
    let stream;
    try { stream = await getMic(); }
    catch (e) { if (g === gen) fail(micError(e)); return; }
    if (g !== gen || !joined || (settings().micId || '') !== micId) { stream.getTracks().forEach((t) => t.stop()); return; }
    const old = mic;
    stopCap();
    mic = stream;
    if (localMeter) localMeter.src.disconnect();
    localMeter = meter(mic);
    listen = null;
    if (navigator.audioSession) navigator.audioSession.type = 'auto';
    routeAll();
    startPipe();
    if (old) old.getTracks().forEach((t) => t.stop());
  }

  window.WWVoice = {
    init(c) {
      ctx = c;
      ctx.socket.on('voiceSignal', onSignal);
      ctx.socket.on('voiceData', onFrame);
      ['click', 'touchend', 'keydown'].forEach((ev) => document.addEventListener(ev, unlock, true));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });
      ctx.socket.on('disconnect', () => {
        if (!joined) return;
        rejoin = true;
        dropAll();
        routeAll();
        speaking = [];
        changed();
      });
      if (window.WWSettings) window.WWSettings.onChange(onSettings);
      if (window.WWLink) window.WWLink.onQuality(() => peers.forEach(thin));
    },
    onState(s) {
      if (!s || (state && state.code !== s.code)) {
        if (joined || joining) leave();
        error = null;
      }
      state = s;
      if (s && joined) {
        if (rejoin && ctx.socket.connected) { rejoin = false; announce(); }
        sync();
      }
      changed();
    },
    join,
    leave,
    setMuted,
    status,
    onChange(cb) { listeners.push(cb); },
  };
})();
