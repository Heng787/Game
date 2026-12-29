// One complete character: body, clothes, skeleton and movement.
import * as THREE from '/vendor/three/three.module.js';
import { measure, Suit } from './rig.js';
import { buildBody } from './body.js';
import { buildClothes, coverage } from './clothes.js';
import { createAnimator } from './anim.js';

/** createAvatar(look, { low }) -> { root, bones, update(dt, motion), setLook(look), dispose() }. Feet at y = 0, facing +z. */
export function createAvatar(look, { low = false } = {}) {
  const root = new THREE.Group();
  let rig = null, anim = null, now = null;
  const drop = () => {
    if (!rig) return;
    root.remove(rig.root);
    rig.meshes.forEach((m) => m.geometry.dispose()); // materials are shared by every character
    rig.skeleton.dispose();
  };
  const api = {
    root,
    get bones() { return rig.bones; },
    get look() { return now; },
    setLook(next) {
      const clean = window.WWLook.clean(next);
      const key = JSON.stringify(clean);
      if (now && JSON.stringify(now) === key) return;
      const M = measure(clean), suit = new Suit(), covers = coverage(clean);
      buildBody(suit, M, clean, covers, { low });
      buildClothes(suit, M, clean, { low });
      const built = suit.build(M); // only swap once the new one is complete
      const state = anim && anim.state;
      drop();
      rig = built;
      now = clean;
      anim = createAnimator(rig.bones, M, state);
      rig.root.scale.setScalar(clean.height);
      rig.bones.head.scale.setScalar(1.08); // slightly larger heads read better at a distance
      root.add(rig.root);
      anim.update(0.001, {});
    },
    update(dt, motion = {}) { anim.update(dt, { ...motion, speed: (motion.speed || 0) / now.height }); },
    dispose() { drop(); root.removeFromParent(); },
  };
  api.setLook(look);
  return api;
}
