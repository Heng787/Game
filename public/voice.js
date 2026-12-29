(function () {
  'use strict';
  const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  let ctx, state = null, mic = null, joined = false, joining = false, muted = false, error = null;
  let rejoin = false, gen = 0, micId = '', ac = null, localMeter = null, timer = null;
  let speaking = [];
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
  function status() { return { joined, muted, canTalk: canTalk(), speaking: speaking.slice(), error }; }
  function changed() {
    const s = status();
    listeners.forEach((cb) => { try { cb(s); } catch (e) { console.error(e); } });
  }
  function signal(to, data) { ctx.socket.emit('voiceSignal', { to, data }); }

  // PRIVACY: the mic goes only to peers listed in sendTo, and never while muted.
  function wanted(id) {
    if (!joined || muted || rejoin || !mic || !voiceState().sendTo.includes(id)) return null;
    return mic.getAudioTracks()[0] || null;
  }
  function route(p) {
    p.want = wanted(p.id);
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
  function routeAll() { peers.forEach(route); }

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

  function meter(stream) {
    if (!ac) return null;
    try {
      const src = ac.createMediaStreamSource(stream);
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
    const now = [];
    peers.forEach((p) => { if (loud(p.meter)) now.push(p.id); });
    const others = voiceState().members.some((id) => id !== state.meId);
    if (!muted && canTalk() && (voiceState().sendTo.length || !others) && loud(localMeter)) now.push(state.meId);
    if (now.join() !== speaking.join()) { speaking = now; changed(); }
  }

  function play(audio) {
    const r = audio.play();
    if (r) r.catch(() => document.addEventListener('click', unlock, { once: true }));
  }
  function unlock() {
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    peers.forEach((p) => { if (p.audio) play(p.audio); });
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
    p.busy = p.remote = false;
  }
  function drop(id) {
    const p = peers.get(id);
    if (!p) return;
    reset(p);
    peers.delete(id);
  }
  function dropAll() { [...peers.keys()].forEach(drop); }

  function getPeer(id) {
    let p = peers.get(id);
    if (!p) {
      p = { id, offerer: state.meId < id, ice: [], chain: Promise.resolve(), tries: 0, seen: false, born: Date.now(), n: null };
      peers.set(id, p);
    }
    return p;
  }
  function retry(p) {
    if (p.retryTimer || peers.get(p.id) !== p) return;
    const delay = Math.min(15000, 1000 * 2 ** p.tries++);
    p.retryTimer = setTimeout(() => {
      p.retryTimer = null;
      if (peers.get(p.id) !== p || !joined) return;
      if (p.offerer) offer(p); else signal(p.id, { hello: true });
    }, delay);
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
      play(a);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') { p.tries = 0; clearTimeout(p.watch); clearTimeout(p.retryTimer); p.retryTimer = null; thin(p); }
      else if (s === 'failed') retry(p);
      else if (s === 'disconnected') {
        clearTimeout(p.watch);
        p.watch = setTimeout(() => retry(p), 5000);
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
    if (data.hello) {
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
    if (!joined || rejoin || !state || !msg || !msg.data || msg.from === state.meId) return;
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
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone permission was denied. Allow it in your browser settings and try again.';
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
    if (!navigator.mediaDevices || !window.RTCPeerConnection) return fail('Voice needs an https link or localhost');
    joining = true;
    error = null;
    const g = ++gen;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !ac) ac = new AC(); // created inside the click so it may start
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    changed();
    let stream;
    try { stream = await getMic(); }
    catch (e) {
      if (g === gen) { joining = false; fail(micError(e)); }
      return;
    }
    if (g !== gen || !state) { stream.getTracks().forEach((t) => t.stop()); return; }
    mic = stream;
    joining = false;
    joined = true;
    muted = false;
    localMeter = meter(mic);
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
    if (mic) mic.getTracks().forEach((t) => t.stop());
    if (localMeter) localMeter.src.disconnect();
    mic = localMeter = null;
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
    peers.forEach((p) => { if (p.audio) p.audio.volume = volume(); });
    if (!joined || (settings().micId || '') === micId) return;
    const g = gen;
    let stream;
    try { stream = await getMic(); }
    catch (e) { if (g === gen) fail(micError(e)); return; }
    if (g !== gen || !joined || (settings().micId || '') !== micId) { stream.getTracks().forEach((t) => t.stop()); return; }
    const old = mic;
    mic = stream;
    if (localMeter) localMeter.src.disconnect();
    localMeter = meter(mic);
    routeAll();
    old.getTracks().forEach((t) => t.stop());
  }

  window.WWVoice = {
    init(c) {
      ctx = c;
      ctx.socket.on('voiceSignal', onSignal);
      ctx.socket.on('disconnect', () => {
        if (!joined) return;
        rejoin = true;
        dropAll();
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
