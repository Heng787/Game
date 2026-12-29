/* Shows the village circle behind the game screens: one frame of /village.html?stage for the whole game. */
(() => {
  'use strict';
  const PHASES = ['reveal', 'discussion', 'night', 'announce', 'vote', 'hunter', 'over'];
  const KEY = 'ww_stage';
  let S = null, box = null, frame = null, button = null, ready = false, failed = false, resting = false, graphics = '';
  let shown = true;
  try { shown = localStorage.getItem(KEY) !== 'off'; } catch { /* storage blocked */ }

  const inside = () => (ready && frame && frame.contentWindow && frame.contentWindow.villageStage) || null;
  const cfg = () => (window.WWSettings ? window.WWSettings.get() : { graphics: 'high', sfxVolume: 0.7 });

  function rest(on) { // the menu background sleeps while the village covers it
    if (on === resting && !on) return;
    resting = on;
    if (window.WWScene && window.WWScene.setPaused) window.WWScene.setPaused(on);
  }
  function build() {
    box = document.createElement('div');
    box.id = 'stage-box';
    box.setAttribute('aria-hidden', 'true');
    frame = document.createElement('iframe');
    frame.id = 'stage';
    frame.title = 'The village circle';
    frame.tabIndex = -1;
    frame.allow = 'autoplay';
    frame.src = '/village.html?stage';
    box.append(frame);
    // The frame itself takes no input, so it can never take the keyboard: drags are passed on from here.
    let at = null;
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('pointerdown', (e) => { if (at || e.button) return; at = { id: e.pointerId, x: e.clientX, y: e.clientY }; box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', (e) => {
      if (!at || e.pointerId !== at.id) return;
      const s = inside();
      if (s) s.turn(e.clientX - at.x, e.clientY - at.y);
      at.x = e.clientX; at.y = e.clientY;
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(n, (e) => { if (at && e.pointerId === at.id) at = null; });
    document.body.prepend(box);
  }
  function destroy() {
    if (!box) return;
    const s = inside();
    ready = false;
    try { if (s) s.dispose(); } catch (e) { console.error(e); }
    box.remove();
    box = frame = null;
  }

  function sync() {
    const playing = !!S && PHASES.includes(S.phase);
    const can = playing && !failed && cfg().graphics !== 'off';
    const on = can && shown;
    if (can && !button) {
      button = document.createElement('button');
      button.id = 'stage-toggle';
      button.className = 'k-village';
      button.type = 'button';
      button.addEventListener('click', () => {
        shown = !shown;
        try { localStorage.setItem(KEY, shown ? 'on' : 'off'); } catch { /* keep in memory */ }
        sync();
      });
      document.body.append(button);
    }
    if (button) { button.hidden = !can; button.textContent = shown ? 'Hide village' : 'Show village'; }
    document.body.classList.toggle('staged', on);
    if (!can) destroy();
    else if (on && !box) build();
    if (box) box.hidden = !on;
    const covered = !!document.querySelector('#village, .cc-root'); // the walk or the character screen is on top
    const s = inside();
    if (s) {
      if (on) s.update(S);
      s.setPaused(!on || covered);
    }
    if (!covered) rest(on && !!s);
  }

  window.WWStage = {
    update(state) {
      const turned = S && state && S.phase !== state.phase;
      S = state || null;
      sync();
      if (turned && box && !box.hidden) document.getElementById('app').scrollTop = 0; // a new phase starts at its top
    },
    /** Called by the frame when the village stands, or when it cannot be shown. */
    ready() {
      if (!frame) return;
      ready = true;
      inside().setVolume(cfg().sfxVolume);
      sync();
      box.classList.add('ready');
    },
    failed() { failed = true; setTimeout(sync); },
  };

  graphics = cfg().graphics;
  if (window.WWSettings) window.WWSettings.onChange((c) => {
    if (c.graphics !== graphics) { graphics = c.graphics; failed = false; destroy(); sync(); }
    const s = inside();
    if (s) s.setVolume(c.sfxVolume);
  });
  window.addEventListener('wwscene-ready', () => { if (resting) rest(true); });
  // Closing the walk or the character screen wakes the menu background; put it back to sleep.
  new MutationObserver((list) => {
    if (box && list.some((m) => [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1 && n.matches('#village, .cc-root')))) sync();
  }).observe(document.body, { childList: true });
})();
