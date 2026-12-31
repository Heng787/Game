/* One button look per job. A single registry of kinds: icon + which buttons get it. Styles are in buttons.css.
   Buttons are dressed as they appear: by an explicit `k-<kind>` class / data-kind, or by the rules below. */
(() => {
  'use strict';
  const I = {
    start: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/><path d="M17 3v5M14.500 5.5h5"/>',
    join: '<path d="M13 3h7v18h-7M3 12h12M11 8l4 4-4 4"/>',
    ready: '<circle cx="12" cy="12" r="9"/><path d="M8 12.500l3 3 5-6"/>',
    vote: '<path d="M4 11h16v10H4zM8 11V3h8v8M10 7l1.500 1.500L14 5.500M9 15h6"/>',
    skip: '<path d="M4 5l8 7-8 7zM13 5l8 7-8 7z"/>',
    attack: '<path d="M5 3c4 5 5 11 3 18M11 3c4 5 5 11 3 17M17 4c3 4 4 9 2 14"/>',
    protect: '<path d="M12 3l8 3v5c0 5-3.500 8.500-8 10-4.500-1.500-8-5-8-10V6zM12 7v10M8 11h8"/>',
    magic: '<path d="M2 12s4-6.500 10-6.500S22 12 22 12s-4 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="2.500"/>',
    love: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>',
    chat: '<path d="M4 4h16v12H10l-6 5z"/><path d="M8 10h8"/>',
    send: '<path d="M3 4l18 8-18 8 3-8zM6 12h8"/>',
    voice: '<path d="M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3"/>',
    friends: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0M16 5a3.500 3.500 0 0 1 0 6.500M18 15a6 6 0 0 1 3.500 5"/>',
    addfriend: '<circle cx="10" cy="8" r="3.500"/><path d="M3 20a7 7 0 0 1 13-3.500M18 12v8M14 16h8"/>',
    invite: '<path d="M10 14a4.500 4.500 0 0 0 6.500 0l3-3a4.500 4.500 0 0 0-6.500-6.500L11.500 6M14 10a4.500 4.500 0 0 0-6.500 0l-3 3A4.500 4.500 0 0 0 11 19.500l1.500-1.500"/>',
    link: '<path d="M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3"/>',
    village: '<path d="M12 3l6 8h-3l5 7H4l5-7H6zM12 18v4"/>',
    character: '<path d="M4 4c5 2 11 2 16 0v7c0 6-4 9-8 10-4-1-8-4-8-10z"/><path d="M7.500 11h2.500M14 11h2.500M10 16h4"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="7"/>',
    ok: '<path d="M4 13l5 5L20 6"/>',
    danger: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    leave: '<path d="M11 3H4v18h7M9 12h12M17 8l4 4-4 4"/>',
    back: '<path d="M11 5l-7 7 7 7M4 12h16"/>',
    step: '', close: '', tab: '', letter: '', info: '',
    toggle: '',
    pick: '<path d="M4 13l5 5L20 6"/>',
    random: '<path d="M4 4h16v16H4zM8.500 8.500h.1M15.500 15.500h.1M12 12h.1M15.500 8.500h.1M8.500 15.500h.1"/>',
    undo: '<path d="M8 4L4 8l4 4M4 8h10a6 6 0 0 1 0 12H8"/>',
    sound: '<path d="M4 9h4l5-5v16l-5-5H4zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
    view: '<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="3"/>',
    menu: '<path d="M8 5v14M16 5v14"/>',
    stuck: '<circle cx="12" cy="12" r="9"/><path d="M15.500 8.500l-2 5-5 2 2-5z"/>',
    time: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    quality: '<path d="M12 3l2.500 6.500L21 12l-6.500 2.500L12 21l-2.500-6.500L3 12l6.500-2.500z"/>',
    jump: '<path d="M6 11l6-6 6 6M6 18l6-6 6 6"/>',
    wave: '<path d="M7 12V6a1.500 1.500 0 0 1 3 0V4.500a1.500 1.500 0 0 1 3 0V6a1.500 1.500 0 0 1 3 0v2a1.500 1.500 0 0 1 3 0v6c0 4-3 7-7 7s-5-3-8-8c1-2 3-1 3 1z"/>',
    sit: '<path d="M7 3v11h10v7M7 14v7M7 8h3"/>',
    plain: '<circle cx="12" cy="12" r="3"/>',
  };
  const TASKS = {
    attack: ['wolf', 'wolf2', 'wolf3', 'bite', 'poison', 'huntress'],
    protect: ['bodyguard', 'priest', 'save'],
    love: ['cupid'],
  };
  const taskKind = (id) => Object.keys(TASKS).find((k) => TASKS[k].includes(id)) || 'magic';

  const ACTIONS = {
    return: 'link', returnGame: 'link', create: 'start', start: 'start', lobby: 'start', menu: 'back', join: 'join', host: 'start', character: 'character',
    explore: 'village', friends: 'friends', settings: 'settings', download: 'download', quit: 'leave', leave: 'leave', addFriend: 'addfriend', kick: 'danger',
    auto: 'toggle', revealDeath: 'toggle', adj: 'step', role: 'step', info: 'info', copy: 'invite', ready: 'ready', skipStory: 'skip',
    forceVote: 'vote', letter: 'letter', skipTask: 'skip',
  };
  const DOS = { menu: 'menu', stuck: 'stuck', time: 'time', play: 'village', quality: 'quality', full: 'view', leave: 'back' };
  const CLASSES = {
    'ww-close': 'close', 'ww-chat-fab': 'chat', 'cc-tab': 'tab', 'cc-pill': 'pick', 'cc-swatch': 'pick', 'cc-view': 'view',
    'wl-jump': 'jump', 'wl-view': 'view', 'wl-wave': 'wave', 'wl-sit': 'sit',
  };

  /** Night buttons take the look of their task; targets stay "pick" tiles with a task accent. */
  function kindOf(b) {
    const explicit = b.dataset.kind || [...b.classList].map((c) => c.match(/^(?:k|btn)-(\w+)$/)?.[1]).find((k) => k in I);
    if (explicit) return explicit;
    const { action, do: act, task, id } = b.dataset;
    if (b.classList.contains('target') || action === 'pick') return 'pick';
    if (task && (action === 'confirm' || action === 'use')) return taskKind(task);
    if (action === 'shoot') return 'skip';
    if (action === 'skip') return b.classList.contains('primary') ? 'ready' : 'back';
    if (action === 'vote') return id === 'skip' ? 'skip' : 'vote';
    if (ACTIONS[action]) return ACTIONS[action];
    if (DOS[act]) return DOS[act];
    const c = Object.keys(CLASSES).find((k) => b.classList.contains(k));
    if (c) return CLASSES[c];
    if (b.closest('.ww-chat-quick')) return 'chat';
    return null;
  }

  function dress(b, kind = kindOf(b)) {
    if (!kind || !(kind in I)) return b;
    b.classList.add('btn', `btn-${kind}`);
    if (I[kind] && kind !== 'pick' && !b.classList.contains('cc-swatch')) b.classList.add('has-ico');
    // Where the action's text is already on screen, its targets carry the same accent.
    const { task, action } = b.dataset;
    if (kind === 'pick' && task) b.classList.add(`for-${taskKind(task)}`);
    if (kind === 'pick' && action === 'shoot') b.classList.add('for-attack');
    if (kind === 'pick' && action === 'vote') b.classList.add('for-vote');
    return b;
  }

  const svg = (paths) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const icon = (kind) => svg(I[kind] || I.plain);

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  function html(kind, label, { action, data = {}, cls = '', disabled, attrs = '', big, icon: ico = kind } = {}) {
    const d = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    const own = ico !== kind ? ` style="--ico:var(--ico-${ico})"` : '';
    return `<button type="button" class="btn btn-${kind}${I[ico] ? ' has-ico' : ''}${big ? ' big' : ''} ${esc(cls)}"${action ? ` data-action="${esc(action)}"` : ''}${d}${own} ${attrs}${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
  }

  // The icons reach CSS as masks, so a button whose text is rewritten keeps its icon.
  const style = document.createElement('style');
  style.textContent = Object.entries(I).filter(([, p]) => p).map(([k, p]) => {
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg(p).replace(/currentColor/g, '#000'))}")`;
    return `:root{--ico-${k}:${url}}.btn-${k}{--ico:var(--ico-${k})}`;
  }).join('\n');
  document.head.append(style);

  const scan = (n) => {
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BUTTON') dress(n);
    n.querySelectorAll('button').forEach((b) => dress(b));
  };
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(scan)))
    .observe(document.documentElement, { childList: true, subtree: true });
  scan(document.documentElement);

  window.WWBtn = { html, icon, dress };
})();
