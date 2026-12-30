// The lantern a character carries: hangs straight down from the right hand.
import * as THREE from '/vendor/three/three.module.js';
import { turned, reflection } from '../world/hard.js';
import { RICH } from '../world/pbr.js';
import { materials, boxed } from './rig.js';

let made = null;
/** Joins shapes into one, so the whole iron cage is a single draw. */
function join(list) {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) out.setAttribute(k, new THREE.Float32BufferAttribute(flat.flatMap((g) => [...g.attributes[k].array]), 3));
  return out;
}
function parts() {
  if (made) return made;
  const iron = new THREE.MeshStandardMaterial({ color: 0x4a4742, roughness: 0.42, metalness: 0.75, envMap: reflection(), envMapIntensity: 0.7 });
  if (RICH) { const { map, normalMap, aoMap, roughnessMap, metalnessMap } = materials().metal; Object.assign(iron, { map, normalMap, aoMap, roughnessMap, metalnessMap, roughness: 1.15, metalness: 0.95 }); }
  const glow = new THREE.MeshBasicMaterial({ color: 0xffc070 });
  const six = (profile, e) => turned(profile, 6, e, { faceted: true });
  const cage = [
    new THREE.TorusGeometry(0.033, 0.005, 4, 10).translate(0, -0.035, 0),
    six([[0.078, -0.122], [0.078, -0.114], [0.022, -0.078], [0.013, -0.064]], 0.003), // roof
    six([[0.07, -0.258], [0.062, -0.234]], 0.004), // foot
  ];
  for (let i = 0; i < 6; i++) { // corner posts
    const a = i * Math.PI / 3;
    cage.push(new THREE.BoxGeometry(0.01, 0.118, 0.01).rotateY(a).translate(Math.sin(a) * 0.055, -0.177, Math.cos(a) * 0.055));
  }
  let body = join(cage);
  if (RICH) { body = boxed(body); body.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 6; }); } // small, so a finer pattern
  made = [[body, iron], [new THREE.CylinderGeometry(0.045, 0.045, 0.11, 6).translate(0, -0.177, 0), glow]];
  return made;
}

/** createLantern(avatar) -> { flame, update(t), dispose() }. Call update after avatar.update. */
export function createLantern(avatar) {
  const lamp = new THREE.Group(), flame = new THREE.Object3D();
  for (const [g, m] of parts()) lamp.add(new THREE.Mesh(g, m)); // shared by every lantern, so never disposed
  flame.position.y = -0.177;
  lamp.add(flame);
  avatar.root.add(lamp);
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  return {
    flame,
    get visible() { return lamp.visible; },
    set visible(on) { lamp.visible = on; },
    update(t) {
      avatar.root.updateMatrixWorld(true);
      const hand = avatar.bones.handR;
      v.set(-0.02, -0.075, 0.02); // the grip, in hand space
      lamp.position.copy(avatar.root.worldToLocal(hand.localToWorld(v)));
      lamp.quaternion.setFromAxisAngle(v.set(1, 0, 0), Math.sin(t * 2.1) * 0.05).multiply(q.setFromAxisAngle(v.set(0, 0, 1), Math.sin(t * 1.7) * 0.04));
      lamp.updateMatrixWorld(true);
    },
    dispose() { lamp.removeFromParent(); },
  };
}
