/* Settings: saved preferences, themes and the Settings window. */
(() => {
  'use strict';
  const KEY = 'ww_settings';
  // c: --bg --bg2 --card --card2 --line --text --muted --accent --wolf --good --gold
  const VARS = ['bg', 'bg2', 'card', 'card2', 'line', 'text', 'muted', 'accent', 'wolf', 'good', 'gold'];
  const theme = (name, c, fog, moon) => ({ name, c: c.split(' '), fog, moon });
  const THEMES = {
    blood: theme('Blood Moon', '#08060a #100a0e #171014 #21161c #3d262e #f0e6e4 #b3a0a2 #9b1426 #ff6b6b #6fcf97 #e0b458', '#1a0a0e', '#d8462f'),
    midnight: theme('Midnight', '#05070d #0a0e18 #101624 #172033 #2a3854 #e6ecf7 #9dabc4 #2b55b8 #ff7480 #62d0b0 #d9c27a', '#0b1426', '#b9ccf5'),
    swamp: theme('Toxic Swamp', '#050804 #0a1008 #11190d #192413 #32451f #e8f1de #a3b496 #3f6b12 #ff7a62 #8fe36b #d6c94f', '#122008', '#b6e05a'),
    violet: theme('Haunted Violet', '#08050d #0f0a17 #171022 #211730 #3a2a55 #eee8f7 #afa1c4 #6d32b0 #ff6f91 #72d6b4 #e3bb66', '#170c2a', '#c7a6ff'),
    ember: theme('Ash & Ember', '#0a0a0a #121111 #1a1918 #242220 #423c37 #f1ece6 #b1a89e #a8460c #ff705c #84cc8c #f0a63c', '#1c1512', '#ff8a3d'),
  };
  const PHONE = window.matchMedia('(pointer: coarse)').matches; // phones and tablets start with the lighter graphics
  const DEFAULTS = {
    narratorOn: true, narratorVolume: 1, narratorRate: 0.9, narratorVoice: '', sfxVolume: 0.7,
    voiceVolume: 1, micId: '', chatSize: 16, theme: 'blood', accent: '', graphics: PHONE ? 'low' : 'high',
  };

  const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const str = (v) => (typeof v === 'string' ? v.slice(0, 300) : '');
  function clean(o) {
    const d = DEFAULTS;
    return {
      narratorOn: typeof o.narratorOn === 'boolean' ? o.narratorOn : d.narratorOn,
      narratorVolume: num(o.narratorVolume, 0, 1, d.narratorVolume),
      narratorRate: num(o.narratorRate, 0.6, 1.4, d.narratorRate),
      narratorVoice: str(o.narratorVoice),
      sfxVolume: num(o.sfxVolume, 0, 1, d.sfxVolume),
      voiceVolume: num(o.voiceVolume, 0, 1, d.voiceVolume),
      micId: str(o.micId),
      chatSize: Math.round(num(o.chatSize, 12, 24, d.chatSize)),
      theme: Object.prototype.hasOwnProperty.call(THEMES, o.theme) ? o.theme : d.theme,
      accent: /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent.toLowerCase() : '',
      graphics: ['high', 'low', 'off'].includes(o.graphics) ? o.graphics : d.graphics,
    };
  }

  function load() {
    let raw = null;
    let legacy = null;
    try { raw = localStorage.getItem(KEY); legacy = localStorage.getItem('ww_narrator'); } catch { /* storage blocked */ }
    if (raw === null) return clean({ narratorOn: legacy !== 'off' });
    try {
      const o = JSON.parse(raw);
      return clean(o && typeof o === 'object' ? o : {});
    } catch { return clean({}); }
  }

  let settings = load();
  const listeners = [];

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const toHex = (a) => '#' + a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (hex, to, t) => toHex(rgb(hex).map((v) => v + (to - v) * t));
  const lum = (hex) => rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);

  /* Darken a chosen accent until white button text stays readable on it and on the lighter shade. */
  function safeAccent(hex) {
    let c = hex;
    while (1.05 / (lum(c) + 0.05) < 5.8) c = mix(c, 0, 0.06);
    return c;
  }

  function applyScene() {
    const scene = window.WWScene;
    if (!scene) return;
    const t = THEMES[settings.theme];
    if (scene.setColors) scene.setColors({ accent: settings.accent || t.c[7], fog: t.fog, moon: t.moon });
    if (scene.setQuality) scene.setQuality(settings.graphics);
  }

  function apply() {
    const root = document.documentElement.style;
    const t = THEMES[settings.theme];
    VARS.forEach((v, i) => root.setProperty('--' + v, t.c[i]));
    const accent = settings.accent ? safeAccent(settings.accent) : t.c[7];
    root.setProperty('--accent', accent);
    root.setProperty('--accent2', mix(accent, 255, 0.08));
    root.setProperty('--chat-size', settings.chatSize + 'px');
    applyScene();
  }

  const get = () => ({ ...settings });
  function set(patch) {
    const next = clean({ ...settings, ...patch });
    if (Object.keys(next).every((k) => next[k] === settings[k])) return;
    settings = next;
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* keep in memory */ }
    apply();
    listeners.forEach((cb) => cb(get()));
  }

  function el(tag, props, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }

  // ------------------------------------------------------------ narrator
  // A slow, deep storyteller. The game and the Test button both speak through here.
  const synth = window.speechSynthesis;
  // Voices do not say whether they are male or female, so go by their names (best first).
  const NATURAL_MEN = /\b(Guy|Christopher|Eric|Ryan|Andrew|Brian|Davis|Tony|Jason|Roger|Steffan|Thomas|William|Liam)\b/i;
  const CLASSIC_MEN = ['David', 'Mark', 'George', 'James', 'Daniel', 'Alex', 'Fred', 'Arthur', 'Aaron', 'Rishi'];
  const ANDROID_MEN = /-x-(gbb|gbd|rjs|iom|iol|tpd)\b/i;
  const WOMEN = /female|\b(Aria|Jenny|Michelle|Ana|Emma|Ava|Sonia|Libby|Maisie|Natasha|Clara|Neerja|Zira|Hazel|Susan|Heera|Catherine|Linda|Samantha|Victoria|Karen|Moira|Tessa|Fiona|Veena|Serena|Kate|Martha)\b|^Google US English$/i;
  const isNatural = (v) => /natural|neural|online|^Google UK English Male/i.test(v.name);
  const isMan = (v) => !WOMEN.test(v.name) && (/\bmale\b/i.test(v.name) || NATURAL_MEN.test(v.name) || ANDROID_MEN.test(v.name)
    || CLASSIC_MEN.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(v.name)));
  function score(v) {
    if (!/^en([-_]|$)/i.test(v.lang)) return 0;
    const tie = /^en[-_](GB|US)/i.test(v.lang) ? 1 : 0;
    if (!isMan(v)) return (WOMEN.test(v.name) ? 100 : 200) + tie;
    if (isNatural(v)) return 500 + (NATURAL_MEN.test(v.name) ? 10 : 0) + tie;
    const i = CLASSIC_MEN.findIndex((n) => new RegExp(`\\b${n}\\b`, 'i').test(v.name));
    return 300 + (i < 0 ? 0 : (CLASSIC_MEN.length - i) * 5) + tie;
  }
  /** The player's own choice, or else the best storyteller on this device (null: the device default). */
  function pickVoice(uri) {
    const list = synth.getVoices();
    const chosen = uri && list.find((v) => v.voiceURI === uri);
    if (chosen) return chosen;
    return list.reduce((best, v) => (score(v) > (best ? score(best) : 0) ? v : best), null);
  }

  // Recorded narrators, see lines.js. The saved choice: '' (George), 'rec:<voice>', 'device' or a voice of this device.
  const { VOICES = [], clips = () => null } = window.WWLines || {};
  const recorded = () => {
    const id = settings.narratorVoice === '' ? 'bm_george' : settings.narratorVoice.replace(/^rec:/, '');
    return VOICES.some((v) => v.id === id) ? id : null;
  };
  const player = window.Audio ? new Audio() : null;
  // Phones only let a sound player start by itself after it once played during a tap.
  const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
  const unlock = () => {
    ['pointerup', 'keydown'].forEach((e) => window.removeEventListener(e, unlock, true));
    if (player && player.paused) { player.src = SILENCE; player.play().catch(() => {}); }
  };
  ['pointerup', 'keydown'].forEach((e) => window.addEventListener(e, unlock, true));
  const saved = new Map(); // address -> promise of a local copy, or null when it did not load
  function fetchClip(voice, id) {
    const url = `voices/${voice}/${id}.mp3`;
    if (!saved.has(url)) {
      const load = fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(r.status))).then((b) => URL.createObjectURL(b))
        .catch(() => { saved.delete(url); return null; });
      saved.set(url, load);
      if (saved.size > 60) { // forget the oldest
        const [old, was] = saved.entries().next().value;
        saved.delete(old);
        was.then((u) => u && URL.revokeObjectURL(u));
      }
    }
    return saved.get(url);
  }
  /** Plays one recording. Resolves to false when it could not be played, so the device can say the line instead. */
  async function play(voice, id, me) {
    const late = new Promise((r) => setTimeout(r, 5000, null)); // a very slow network
    const src = player && await Promise.race([fetchClip(voice, id), late]);
    if (me !== telling) return true;
    if (!src) return false;
    return new Promise((done) => {
      player.onended = () => done(true);
      player.onerror = () => done(false);
      player.onpause = () => { if (me !== telling) done(true); };
      player.src = src;
      player.volume = settings.narratorVolume;
      player.playbackRate = settings.narratorRate / 0.9; // the recordings are already slow, like the normal setting
      player.play().catch(() => done(false));
    });
  }

  let telling = 0; // which narration is current; an older one stops at its next step
  let testing = false;
  let pause = null;
  let speaking = null; // held so the browser does not drop it before it ends
  function stopSpeaking() {
    telling += 1;
    clearTimeout(pause);
    if (synth) synth.cancel();
    if (player) player.pause();
  }
  /** Tells the text in the chosen voice. Recorded voices skip player names; the screen shows them. */
  async function speak(text, isTest = false) {
    if (!isTest && !settings.narratorOn) return;
    stopSpeaking();
    testing = isTest;
    const me = telling, voice = recorded();
    if (!voice) return sayAloud(text, isTest);
    const lines = String(text).split('\n').filter((l) => l.trim()), found = lines.map(clips);
    found.flat().forEach((id) => id && fetchClip(voice, id)); // load them all now, so there are no gaps
    for (let i = 0; i < lines.length; i++) {
      for (const id of found[i] || [null]) {
        const ok = id && await play(voice, id, me);
        if (me !== telling || (!isTest && !settings.narratorOn)) return;
        if (!ok) return sayAloud(lines.slice(i).join('\n'), isTest); // the device tells the rest
        await new Promise((r) => { pause = setTimeout(r, id === found[i].at(-1) ? 650 : 250); });
        if (me !== telling) return;
      }
    }
  }
  /** The device's own voice. One utterance per sentence, with a breath between: it sounds told, and Chrome cannot cut it off. */
  function sayAloud(text, isTest) {
    if (!synth || (!isTest && !settings.narratorOn)) return;
    stopSpeaking();
    testing = isTest;
    const me = telling;
    const parts = [];
    String(text).replace(/^\{[a-z]+\} /gm, '').replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, '').split('\n').forEach((line) => {
      const found = (line.replace(/\s+/g, ' ').match(/.*?(?:[.!?…]+["'”’)]*(?=\s|$)|$)/g) || []).map((s) => s.trim()).filter(Boolean);
      found.forEach((s, i) => parts.push({ s, rest: i === found.length - 1 ? 850 : 450 }));
    });
    const tell = (i) => {
      if (me !== telling || i >= parts.length || (!isTest && !settings.narratorOn)) return;
      const u = new SpeechSynthesisUtterance(parts[i].s);
      const v = pickVoice(settings.narratorVoice);
      if (v) { u.voice = v; u.lang = v.lang; }
      // A low pitch makes a classic voice deep, but distorts a natural one.
      u.pitch = v && isNatural(v) && !WOMEN.test(v.name) ? 0.85 : 0.65;
      u.rate = settings.narratorRate * 0.95;
      u.volume = settings.narratorVolume;
      u.onend = u.onerror = () => { if (me === telling) pause = setTimeout(tell, parts[i].rest, i + 1); };
      speaking = u;
      synth.speak(u);
    };
    if (synth.getVoices().length || !synth.addEventListener) return tell(0);
    // The voice list can arrive late: wait for it, but not for long.
    const go = () => {
      synth.removeEventListener('voiceschanged', go);
      clearTimeout(pause);
      tell(0);
    };
    synth.addEventListener('voiceschanged', go);
    pause = setTimeout(go, 700);
  }
  if (synth) synth.getVoices(); // starts loading the list

  let modal = null;
  function open() {
    if (modal) return;
    const syncs = [];
    const offs = [];
    const section = (title, ...kids) => el('section', { className: 'ww-section' }, el('h3', { textContent: title }), ...kids);
    const field = (text, control, ...extra) => {
      control.id = control.id || 'ws-' + text.toLowerCase().replace(/\W+/g, '-');
      return el('div', { className: 'ww-field' }, el('label', { htmlFor: control.id, textContent: text }), control, ...extra);
    };
    const slider = (text, key, min, max, step, show) => {
      const input = el('input', { type: 'range', min, max, step });
      const out = el('output', { className: 'muted small' });
      input.addEventListener('input', () => set({ [key]: Number(input.value) }));
      syncs.push(() => { input.value = settings[key]; out.textContent = show(settings[key]); });
      return field(text, input, out);
    };
    const percent = (v) => Math.round(v * 100) + '%';

    const narratorOn = el('input', { type: 'checkbox', id: 'ws-narrator' });
    narratorOn.addEventListener('change', () => set({ narratorOn: narratorOn.checked }));
    syncs.push(() => { narratorOn.checked = settings.narratorOn; });

    /* Dropdown whose saved value may not be in the device list (yet). */
    const dropdown = (text, key, fallback, items) => {
      const select = el('select');
      const fill = (list) => {
        select.replaceChildren(el('option', { value: '', textContent: fallback }),
          ...list.map(([value, label]) => el('option', { value, textContent: label })));
        if (settings[key] && !list.some(([v]) => v === settings[key])) {
          select.append(el('option', { value: settings[key], textContent: 'Saved choice (unavailable)' }));
        }
        select.value = settings[key];
      };
      select.addEventListener('change', () => set({ [key]: select.value }));
      syncs.push(() => { select.value = settings[key]; });
      fill(items);
      return { row: field(text, select), fill };
    };

    const voice = dropdown('Narrator voice', 'narratorVoice', 'George (British, male)', []);
    const test = el('button', { type: 'button', className: 'ghost k-sound', textContent: 'Test narrator' });
    test.addEventListener('click', () => speak('The candle died at midnight. By morning, old Tom lay cold beside the well.', true));
    offs.push(() => { if (testing) stopSpeaking(); });
    const recordings = ['m', 'f'].flatMap((sex) => VOICES.filter((v) => v.sex === sex && v.id !== 'bm_george').map((v) => [`rec:${v.id}`, `${v.name} (${v.accent}, ${sex === 'm' ? 'male' : 'female'})`]));
    voice.fill(recordings);
    if (synth) {
      const fillVoices = () => voice.fill([...recordings, ['device', 'This device, says names (automatic)'], ...synth.getVoices().map((v) => [v.voiceURI, `This device: ${v.name} (${v.lang})`])]);
      fillVoices();
      synth.addEventListener?.('voiceschanged', fillVoices);
      offs.push(() => { synth.removeEventListener?.('voiceschanged', fillVoices); });
    }

    const mic = dropdown('Microphone', 'micId', 'Default microphone', []);
    const media = navigator.mediaDevices;
    if (media?.enumerateDevices) {
      const fillMics = () => media.enumerateDevices().then((list) => mic.fill(list
        .filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')
        .map((d, i) => [d.deviceId, d.label || `Microphone ${i + 1}`]))).catch(() => {});
      fillMics();
      media.addEventListener?.('devicechange', fillMics);
      offs.push(() => media.removeEventListener?.('devicechange', fillMics));
    } else mic.row.hidden = true;

    const sample = el('p', { className: 'ww-sample' }, el('strong', { textContent: 'Mira: ' }), 'I heard scratching near the old well last night…');

    const swatches = el('fieldset', { className: 'ww-swatches' }, el('legend', { textContent: 'Theme' }));
    Object.entries(THEMES).forEach(([id, t]) => {
      const radio = el('input', { type: 'radio', name: 'ws-theme', value: id });
      radio.addEventListener('change', () => set({ theme: id }));
      syncs.push(() => { radio.checked = settings.theme === id; });
      const chips = el('span', { className: 'ww-chips', ariaHidden: 'true' },
        ...[t.c[0], t.c[3], t.c[7], t.moon].map((c) => {
          const chip = el('i');
          chip.style.background = c;
          return chip;
        }));
      swatches.append(el('label', { className: 'ww-swatch' }, radio, chips, el('span', { textContent: t.name })));
    });

    const accent = el('input', { type: 'color' });
    accent.addEventListener('input', () => set({ accent: accent.value }));
    const useTheme = el('button', { type: 'button', className: 'ghost k-undo', textContent: 'Use theme color' });
    useTheme.addEventListener('click', () => set({ accent: '' }));
    syncs.push(() => {
      accent.value = settings.accent || THEMES[settings.theme].c[7];
      useTheme.disabled = !settings.accent;
    });

    const gfx = el('fieldset', { className: 'ww-segment' }, el('legend', { textContent: '3D scene' }));
    [['high', 'High'], ['low', 'Low'], ['off', 'Off']].forEach(([value, text]) => {
      const radio = el('input', { type: 'radio', name: 'ws-gfx', value });
      radio.addEventListener('change', () => set({ graphics: value }));
      syncs.push(() => { radio.checked = settings.graphics === value; });
      gfx.append(el('label', {}, radio, el('span', { textContent: text })));
    });

    const reset = el('button', { type: 'button', className: 'danger k-danger', textContent: 'Reset to defaults' });
    reset.addEventListener('click', () => set({ ...DEFAULTS }));

    const body = el('div', { className: 'ww-settings' },
      section('Voice',
        el('label', { className: 'ww-check' }, narratorOn, el('span', { textContent: 'Narrator on' })),
        slider('Narrator volume', 'narratorVolume', 0, 1, 0.05, percent),
        slider('Narrator speed', 'narratorRate', 0.6, 1.4, 0.05, (v) => v.toFixed(2) + '×'),
        voice.row, test,
        slider("Players' voice-chat volume", 'voiceVolume', 0, 1, 0.05, percent),
        mic.row,
        slider('Sound effects volume', 'sfxVolume', 0, 1, 0.05, percent)),
      section('Text chat size', slider('Chat text size', 'chatSize', 12, 24, 1, (v) => v + ' px'), sample),
      section('Colors', swatches, field('Custom accent color', accent), useTheme),
      section('Graphics', gfx),
      reset);

    const sync = () => syncs.forEach((f) => f());
    sync();
    listeners.push(sync);
    modal = window.WWModal.open({
      title: 'Settings',
      body,
      className: 'ww-settings-modal',
      onClose() {
        listeners.splice(listeners.indexOf(sync), 1);
        offs.forEach((f) => f());
        modal = null;
      },
    });
  }

  apply();
  window.addEventListener('wwscene-ready', applyScene);
  window.WWSettings = { get, set, onChange: (cb) => { listeners.push(cb); }, open, speak, stopSpeaking, init() {} };
})();
