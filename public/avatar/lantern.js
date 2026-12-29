// The lantern a character carries: hangs straight down from the right hand.
import * as THREE from '/vendor/three/three.module.js';

let made = null;
function parts() {
  if (made) return made;
  const iron = new THREE.MeshStandardMaterial({ color: 0x35332f, roughness: 0.5, metalness: 0.6 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffc070 });
  const at = (g, y) => g.translate(0, y, 0);
  made = [
    [at(new THREE.TorusGeometry(0.035, 0.006, 6, 12), -0.035), iron],
    [at(new THREE.CylinderGeometry(0.015, 0.075, 0.055, 6), -0.095), iron],
    [at(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 6), -0.177), glow],
    [at(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 6), -0.245), iron],
  ];
  const bar = new THREE.CylinderGeometry(0.005, 0.005, 0.115, 4);
  for (let i = 0; i < 6; i++) made.push([bar.clone().translate(Math.sin(i * Math.PI / 3) * 0.053, -0.177, Math.cos(i * Math.PI / 3) * 0.053), iron]);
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
