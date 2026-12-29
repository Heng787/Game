// The character creator: a full-screen overlay with a 3D preview and every choice from window.WWLook.
import * as THREE from '/vendor/three/three.module.js';
import { createAvatar } from './avatar.js';

// The stylesheet comes with the module, so pages only have to import this file.
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('./creator.css', import.meta.url).href;
document.head.append(sheet);

const TABS = [
  ['Body', ['body', 'height', 'build', 'skin']],
  ['Face', ['face', 'eyes', 'marks']],
  ['Hair', ['hair', 'hairColor', 'beard']],
  ['Clothes', ['top', 'topColor', 'trimColor', 'legs', 'legsColor', 'feet', 'feetColor']],
  ['Extras', ['cloak', 'cloakColor', 'hat', 'hatColor', 'gloves', 'belt']],
];
const NAMES = {
  body: 'Gender', height: 'Height', build: 'Build', skin: 'Skin', face: 'Face', eyes: 'Eyes', marks: 'Marks',
  hair: 'Hair', hairColor: 'Hair color', beard: 'Beard', top: 'Top', topColor: 'Top color', trimColor: 'Trim color',
  legs: 'Legs', legsColor: 'Legs color', feet: 'Feet', feetColor: 'Feet color', cloak: 'Cloak',
  cloakColor: 'Cloak color', hat: 'Hat', hatColor: 'Hat color', gloves: 'Gloves', belt: 'Belt',
};
const CLOSE_UP = new Set(['face', 'hair', 'hairColor', 'beard', 'eyes', 'marks', 'hat', 'hatColor']);
const KEEP_VIEW = new Set(['skin']);
const UNDO_STEPS = 50;
const FOV = 30;

let current = null; // only one creator at a time

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}
function button(className, text, onClick) {
  const b = el('button', className, text);
  b.type = 'button';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
/** Arrow keys for a row of radios or tabs: moves focus and picks. */
function arrows(box, items, pick) {
  box.addEventListener('keydown', (e) => {
    const i = items.indexOf(e.target);
    if (i < 0) return;
    let j;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % items.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = items.length - 1;
    else return;
    e.preventDefault();
    items[j].focus();
    pick(j);
  });
}

/** openCreator({ look, onSave, onClose }) -> { close } */
export function openCreator({ look, onSave, onClose } = {}) {
  if (current) return current;
  const WW = window.WWLook;
  const opener = document.activeElement;
  const first = WW.clean(look);
  let now = { ...first };
  const history = [];
  let gesture = null; // the slider or picker being dragged: one undo step for the whole drag
  let dirty = false; // the preview needs rebuilding
  let closed = false;
  let preview = null;
  const syncers = [];

  // ---------------------------------------------------------- page
  const root = el('div', 'cc-root');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Your character');
  root.tabIndex = -1;
  const main = el('div', 'cc-main');
  const stage = el('div', 'cc-stage');
  const message = el('p', 'cc-message');
  message.setAttribute('role', 'status');
  const views = el('div', 'cc-views');
  const side = el('div', 'cc-side');
  const title = el('h2', 'cc-title', 'Your character');
  const tabList = el('div', 'cc-tabs');
  tabList.setAttribute('role', 'tablist');
  const scroller = el('div', 'cc-scroll');
  const actions = el('div', 'cc-actions');
  stage.append(message, views);
  side.append(title, tabList, scroller, actions);
  main.append(stage, side);
  root.append(main);

  // ---------------------------------------------------------- changes
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function sync() {
    syncers.forEach((f) => f());
    undoButton.disabled = !history.length;
  }
  function apply(patch, group = null) {
    const next = WW.clean({ ...now, ...patch }, now);
    if (same(next, now)) return;
    if (!group || group !== gesture) {
      history.push(now);
      if (history.length > UNDO_STEPS) history.shift();
    }
    gesture = group;
    now = next;
    dirty = true;
    sync();
  }
  function choose(key, value, group) {
    apply({ [key]: value }, group);
    if (CLOSE_UP.has(key)) preview?.view('face');
    else if (!KEEP_VIEW.has(key)) preview?.view('full');
  }

  // ---------------------------------------------------------- controls
  function field(key) {
    const box = el('div', 'cc-field');
    const label = el('div', 'cc-label', NAMES[key] || key);
    box.append(label);
    return { box, label };
  }
  function radios(key, entries, swatch) {
    const { box } = field(key);
    const group = el('div', swatch ? 'cc-swatches' : 'cc-pills');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', NAMES[key] || key);
    const items = entries.map(([value, text], i) => {
      const b = button(swatch ? 'cc-swatch' : 'cc-pill', swatch ? '' : text, () => choose(key, value));
      b.setAttribute('role', 'radio');
      if (swatch) {
        b.style.background = value;
        b.setAttribute('aria-label', `${NAMES[key] || key} ${i + 1}`);
        b.title = value;
      }
      group.append(b);
      return b;
    });
    arrows(group, items, (j) => choose(key, entries[j][0]));
    syncers.push(() => {
      const on = entries.findIndex(([value]) => value === now[key]);
      items.forEach((b, i) => {
        b.setAttribute('aria-checked', String(i === on));
        b.tabIndex = i === Math.max(0, on) ? 0 : -1;
      });
    });
    box.append(group);
    return box;
  }
  function colours(key) {
    const box = radios(key, WW.COLORS[key].map((c) => [c.toLowerCase(), c]), true);
    const any = el('label', 'cc-any');
    const input = el('input', 'cc-colour');
    input.type = 'color';
    input.addEventListener('input', () => choose(key, input.value, key));
    input.addEventListener('change', () => { gesture = null; });
    any.append(el('span', '', 'Any color'), input);
    syncers.push(() => {
      input.setAttribute('aria-label', `Any ${(NAMES[key] || key).toLowerCase()}`);
      if (input.value !== now[key]) input.value = now[key];
    });
    box.append(any);
    return box;
  }
  function slider(key) {
    const { box, label } = field(key);
    const out = el('span', 'cc-value');
    label.append(out);
    const input = el('input', 'cc-range');
    input.type = 'range';
    [input.min, input.max] = WW.RANGES[key];
    input.step = 0.01;
    input.setAttribute('aria-label', NAMES[key] || key);
    input.addEventListener('input', () => choose(key, Number(input.value), key));
    input.addEventListener('change', () => { gesture = null; });
    syncers.push(() => {
      if (Number(input.value) !== now[key]) input.value = now[key];
      out.textContent = `${Math.round(now[key] * 100)}%`;
      input.setAttribute('aria-valuetext', out.textContent);
    });
    box.append(input);
    return box;
  }
  function control(key) {
    if (WW.OPTIONS[key]) return radios(key, Object.entries(WW.OPTIONS[key]), false);
    if (WW.COLORS[key]) return colours(key);
    if (WW.RANGES[key]) return slider(key);
    return null;
  }

  // ---------------------------------------------------------- tabs
  // Keys added to WWLook later still get a place, on the last tab.
  const listed = new Set(TABS.flatMap(([, keys]) => keys));
  const extra = [...Object.keys(WW.OPTIONS), ...Object.keys(WW.COLORS), ...Object.keys(WW.RANGES)].filter((k) => !listed.has(k));
  const panels = [];
  const tabs = TABS.map(([name, keys], i) => {
    const tab = button('cc-tab', name, () => showTab(i));
    tab.id = `cc-tab-${i}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `cc-panel-${i}`);
    const panel = el('div', 'cc-panel');
    panel.id = `cc-panel-${i}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    for (const key of i === TABS.length - 1 ? [...keys, ...extra] : keys) {
      const node = control(key);
      if (node) panel.append(node);
    }
    tabList.append(tab);
    scroller.append(panel);
    panels.push(panel);
    return tab;
  });
  function showTab(i) {
    tabs.forEach((t, j) => {
      t.setAttribute('aria-selected', String(i === j));
      t.tabIndex = i === j ? 0 : -1;
      panels[j].hidden = i !== j;
    });
    scroller.scrollTop = 0;
  }
  arrows(tabList, tabs, showTab);

  // ---------------------------------------------------------- actions
  const randomButton = button('cc-action k-random', 'Randomize', () => apply(WW.random()));
  const undoButton = button('cc-action k-undo', 'Undo', () => {
    if (!history.length) return;
    now = history.pop();
    gesture = null;
    dirty = true;
    sync();
    if (!history.length) randomButton.focus(); // a disabled button would drop the focus
  });
  const cancelButton = button('cc-action k-back', 'Cancel', () => requestClose());
  const saveButton = button('cc-action cc-save primary k-ok', 'Save character', () => {
    try {
      onSave?.({ ...now });
    } catch (err) {
      console.error(err);
      message.textContent = 'Could not save. Please try again.';
      return;
    }
    close();
  });
  actions.append(randomButton, undoButton, cancelButton, saveButton);

  // ---------------------------------------------------------- leaving
  let ask = null;
  function keepEditing() {
    if (!ask) return;
    ask.remove();
    ask = null;
    main.inert = false;
    cancelButton.focus();
  }
  function requestClose() {
    if (same(now, first)) { close(); return; }
    if (ask) return;
    ask = el('div', 'cc-ask');
    const box = el('div', 'cc-ask-box');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', 'Leave without saving?');
    const row = el('div', 'cc-ask-row');
    const stay = button('cc-action k-back', 'Keep editing', keepEditing);
    row.append(stay, button('cc-action danger k-danger', 'Leave without saving', () => close()));
    box.append(el('p', 'cc-ask-text', 'Leave without saving?'), row);
    ask.append(box);
    main.inert = true;
    root.append(ask);
    stay.focus();
  }

  // A pop-up opened after this overlay sits on top and handles its own keys.
  const covered = () => [...document.querySelectorAll('.ww-overlay')].some((o) => root.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING);
  function onKey(e) {
    if (covered() || (e.key !== 'Escape' && e.key !== 'Tab')) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (ask) keepEditing(); else requestClose();
      return;
    }
    const list = [...(ask || root).querySelectorAll('button,input,[tabindex]')]
      .filter((n) => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length);
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const edge = e.shiftKey ? i <= 0 : i < 0 || i === list.length - 1;
    if (edge) {
      e.preventDefault();
      list[e.shiftKey ? list.length - 1 : 0].focus();
    }
  }
  function onFocus(e) {
    if (!root.contains(e.target) && !covered() && !e.target.closest?.('.ww-overlay,.ww-prompts')) root.focus();
  }

  function close() {
    if (closed) return;
    closed = true;
    current = null;
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocus);
    preview?.dispose();
    preview = null;
    root.remove();
    if (opener && opener.isConnected) opener.focus();
    onClose?.();
  }

  // ---------------------------------------------------------- start
  showTab(0);
  sync();
  document.body.append(root);
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocus);
  root.focus();
  try {
    preview = createPreview(stage, views, message, () => {
      const next = dirty ? now : null;
      dirty = false;
      return next;
    }, now);
  } catch (err) {
    console.error(err);
    views.hidden = true;
    message.textContent = 'The 3D preview is not available on this device. You can still choose and save.';
  }

  current = { close };
  return current;
}

// ------------------------------------------------------------------ 3D preview
/** Throws if WebGL is missing. `changed()` returns the new look once, or null. */
function createPreview(stage, views, message, changed, startLook) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const canvas = renderer.domElement;
  canvas.className = 'cc-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Character preview. Arrow keys turn, plus and minus zoom.');
  stage.prepend(canvas);

  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30);

  const torch = new THREE.DirectionalLight(0xffb36b, 2.6);
  torch.position.set(1.8, 2.8, 2.2);
  torch.target.position.set(0, 0.9, 0);
  torch.castShadow = true;
  torch.shadow.mapSize.set(1024, 1024);
  Object.assign(torch.shadow.camera, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.4, near: 0.5, far: 7 });
  torch.shadow.bias = -0.0005;
  torch.shadow.normalBias = 0.015;
  const moon = new THREE.DirectionalLight(0x7fa6ff, 2.2);
  moon.position.set(-2, 2.2, -2.4);
  const fill = new THREE.HemisphereLight(0xc4cce0, 0x4a3024, 1.9);
  scene.add(torch, torch.target, moon, fill);

  const stone = new THREE.MeshStandardMaterial({ color: 0x4d4846, roughness: 0.95, flatShading: true });
  const slabs = [
    new THREE.CylinderGeometry(0.56, 0.6, 0.09, 40),
    new THREE.CylinderGeometry(0.68, 0.74, 0.09, 40),
  ];
  slabs.forEach((g, i) => {
    const m = new THREE.Mesh(g, stone);
    m.position.y = -0.045 - i * 0.09;
    m.receiveShadow = true;
    scene.add(m);
  });

  const turn = new THREE.Group();
  scene.add(turn);
  let avatar = null, height = startLook.height, failed = false;
  function build(look) {
    height = look.height;
    try {
      if (avatar) avatar.setLook(look);
      else { avatar = createAvatar(look); turn.add(avatar.root); }
      if (failed) message.textContent = '';
      failed = false;
    } catch (err) {
      console.error(err);
      failed = true;
      message.textContent = 'This character could not be drawn. Try another choice.';
    }
  }

  // ---- camera
  let mode = 'full', zoom = 1, aimY = 0.9, dist = 4.5, lift = 0.3, snap = true;
  let angle = 0.35, touched = false, walking = false;
  const viewButtons = {};
  function view(next) {
    if (next !== mode) zoom = 1;
    mode = next;
    for (const [name, b] of Object.entries(viewButtons)) b.setAttribute('aria-pressed', String(name === mode));
  }
  viewButtons.full = button('cc-view', 'Whole body', () => { zoom = 1; view('full'); });
  viewButtons.face = button('cc-view', 'Face close-up', () => { zoom = 1; view('face'); });
  const walk = button('cc-view k-village', 'Walk', () => {
    walking = !walking;
    walk.setAttribute('aria-pressed', String(walking));
  });
  walk.setAttribute('aria-pressed', 'false');
  views.append(viewButtons.full, viewButtons.face, walk);
  view('full');

  const zoomBy = (f) => { zoom = Math.min(1.5, Math.max(0.6, zoom * f)); };
  const spin = (d) => { touched = true; angle += d; };

  // ---- input
  const pointers = new Map();
  let pinch = 0;
  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => {
    touched = true;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 2) pinch = spread();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) spin(dx * 0.011);
    else if (pointers.size === 2) {
      const d = spread();
      if (d > 0 && pinch > 0) zoomBy(pinch / d);
      pinch = d;
    }
  });
  const lost = (e) => { pointers.delete(e.pointerId); };
  canvas.addEventListener('pointerup', lost);
  canvas.addEventListener('pointercancel', lost);
  canvas.addEventListener('lostpointercapture', lost);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    touched = true;
    zoomBy(Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * 0.0015));
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') spin(-0.2);
    else if (e.key === 'ArrowRight') spin(0.2);
    else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') zoomBy(0.9);
    else if (e.key === 'ArrowDown' || e.key === '-') zoomBy(1.1);
    else return;
    touched = true;
    e.preventDefault();
  });

  // ---- size and loop
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (avatar) renderer.render(scene, camera); // resizing clears the canvas
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(stage);
  resize();
  build(startLook);

  let last = 0;
  function frame(time) {
    const dt = last ? Math.min(0.05, (time - last) / 1000) : 0.016;
    last = time;
    const next = changed(); // at most one rebuild per frame, however fast a slider moves
    if (next) build(next);

    const calm = still.matches;
    if (!touched && !calm) angle += dt * 0.25;
    turn.rotation.y = angle;

    // Fit what should be seen into both the height and the width of the stage.
    const face = mode === 'face';
    const tall = face ? 0.52 : 2.3 * height, wide = face ? 0.4 : 1.15;
    const half = Math.tan(FOV * Math.PI / 360);
    const goalDist = Math.max(tall / (2 * half), wide / (2 * half * camera.aspect)) * zoom;
    // The whole-body view aims a little low, leaving room for the buttons under the feet.
    const goalY = face ? 1.65 * height : 0.82 * height;
    const goalLift = face ? 0.04 : 0.45;
    const k = snap || calm ? 1 : 1 - Math.exp(-dt * 7);
    snap = false;
    dist += (goalDist - dist) * k;
    aimY += (goalY - aimY) * k;
    lift += (goalLift - lift) * k;
    camera.position.set(0, aimY + lift, dist);
    camera.lookAt(0, aimY, 0);

    torch.intensity = calm ? 2.6 : 2.6 + Math.sin(time * 0.011) * 0.09 + Math.sin(time * 0.0273) * 0.06;

    if (avatar) {
      try {
        // With reduced motion the figure holds still unless walking was asked for.
        avatar.update(calm && !walking ? 0 : dt, { speed: walking ? 1.3 : 0 });
      } catch (err) {
        console.error(err);
        turn.remove(avatar.root);
        avatar.dispose();
        avatar = null;
        failed = true;
        message.textContent = 'This character could not be drawn. Try another choice.';
      }
    }
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  return {
    view,
    dispose() {
      renderer.setAnimationLoop(null);
      watcher.disconnect();
      avatar?.dispose(); // frees its geometry; the materials are shared by every character
      slabs.forEach((g) => g.dispose());
      stone.dispose();
      torch.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
