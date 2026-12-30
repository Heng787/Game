// Shared building kit: textured materials, and a Batch that merges many pieces into a few draw calls.
import * as THREE from '/vendor/three/three.module.js';
import { rng } from './layout.js';
import { block, drum, reflection } from './hard.js';
import { RICH } from './pbr.js';
import { surface } from './surfaces.js';

/** Beveled edges on every box and cylinder. main.js turns this off on Low, before anything is built. */
let beveled = true;
export const setBeveled = (on) => { beveled = on; };
export const isBeveled = () => beveled;

/** Seamless grey-toned canvas texture. draw(ctx, size, rand) paints it; colours come from vertex colours. */
function canvasTexture(size, seed, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const rand = rng(seed);
  g.fillStyle = '#ddd';
  g.fillRect(0, 0, size, size);
  draw(g, size, rand);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 22;
    for (let k = 0; k < 3; k++) img.data[i + k] += n;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
const PAINT = {
  stone(g, s, r) { // irregular courses of blocks
    g.fillStyle = grey(95); g.fillRect(0, 0, s, s);
    const rows = 8, h = s / rows;
    for (let y = 0; y < rows; y++) {
      let x = -r() * 30;
      const first = x;
      while (x < s + first) {
        const w = Math.min(38 + r() * 44, s + first - x);
        g.fillStyle = grey(165 + r() * 75);
        for (const o of [0, s]) { g.beginPath(); g.roundRect(x + 2 + o, y * h + 2, w - 4, h - 4, 7); g.fill(); }
        x += w;
      }
    }
  },
  wood(g, s, r) { // vertical planks with grain
    for (let i = 0; i < 6; i++) {
      const w = s / 6;
      g.fillStyle = grey(175 + r() * 55); g.fillRect(i * w, 0, w, s);
      for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(60,60,60,${0.08 + r() * 0.2})`; g.fillRect(i * w + r() * w, 0, 1 + r() * 1.5, s); }
      g.fillStyle = grey(55); g.fillRect(i * w, 0, 2.5, s);
    }
  },
  plaster(g, s, r) {
    g.fillStyle = grey(232); g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const x = r() * s, y = r() * s, q = 8 + r() * 34;
      g.fillStyle = r() < 0.5 ? 'rgba(120,115,105,.07)' : 'rgba(255,255,255,.12)';
      for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) { g.beginPath(); g.ellipse(x + ox, y + oy, q, q * 0.6, 0, 0, 7); g.fill(); }
    }
  },
  thatch(g, s, r) {
    g.fillStyle = grey(150); g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const x = r() * s, y = r() * s, l = 14 + r() * 26;
      g.strokeStyle = grey(110 + r() * 140); g.lineWidth = 1 + r();
      for (const o of [0, -s]) { g.beginPath(); g.moveTo(x, y + o); g.lineTo(x + (r() - 0.5) * 5, y + l + o); g.stroke(); }
    }
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(40,35,25,.35)'; g.fillRect(0, i * s / 4, s, 4); }
  },
  tile(g, s, r) { // overlapping roof tiles / shingles
    g.fillStyle = grey(70); g.fillRect(0, 0, s, s);
    const n = 8, q = s / n;
    for (let y = 0; y < n; y++) for (let x = -1; x <= n; x++) {
      g.fillStyle = grey(150 + r() * 90);
      g.beginPath(); g.roundRect((x + (y % 2) * 0.5) * q + 1.5, y * q, q - 3, q - 3, [0, 0, 10, 10]); g.fill();
    }
  },
  cobble(g, s, r) {
    g.fillStyle = grey(80); g.fillRect(0, 0, s, s);
    const n = 9, q = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = grey(140 + r() * 95);
      const cx = (x + 0.5 + (y % 2) * 0.5) * q, cy = (y + 0.5) * q, a = q * (0.4 + r() * 0.08), b = q * (0.38 + r() * 0.08);
      for (const o of [0, -s]) { g.beginPath(); g.ellipse(cx + o, cy, a, b, r(), 0, 7); g.fill(); }
    }
  },
};
/** Default bevel in metres for each material. */
const EDGE = { stone: 0.03, wood: 0.016, plaster: 0.02, thatch: 0, tile: 0.012, cobble: 0.03, metal: 0.006, plain: 0.012 };
/** Metres covered by one repeat of each texture. */
const SCALE = { stone: 3.2, wood: 1.6, plaster: 4, thatch: 2.4, tile: 2.2, cobble: 3, metal: 0.6 };
const PLANK = 1 / 6; // of the wood texture


/**
 * Shared materials, all tinted by vertex colour. Keys: stone, wood, plaster, thatch, tile, cobble,
 * plain (no texture), glow (windows and flames: bright at night), metal.
 */
export const MATERIALS = (() => {
  const m = {};
  let seed = 11;
  for (const key of Object.keys(PAINT)) {
    if (RICH) { m[key] = new THREE.MeshStandardMaterial({ vertexColors: true, ...surface(key) }); continue; }
    const map = canvasTexture(256, seed++, PAINT[key]);
    m[key] = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: key === 'plaster' ? 0.6 : 2, vertexColors: true, roughness: 0.93, metalness: 0 });
  }
  m.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...(RICH && surface('plain')) });
  m.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.7, envMap: reflection(), envMapIntensity: 0.7, ...(RICH && surface('metal')) });
  m.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  return m;
})();

const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color();

/** Compose a matrix from position, rotation (Euler XYZ, radians) and scale. */
export function xf(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

/**
 * High: texture directions for one piece. Grain runs along narrow beams, each beam shows one whole plank, no two pieces
 * start at the same spot, and roof rows always point downhill. lay(face normal, x, y, z) gives [u, v] in metres.
 */
function layout(material, g, m, scale) {
  const e = m.elements, k = SCALE[material] || 1, luck = (n) => { const v = Math.sin(e[12] * 12.99 + e[13] * 37.7 + e[14] * 78.23 + n) * 43758.5; return v - Math.floor(v); };
  if (material === 'tile' || material === 'thatch') {
    const up = new THREE.Vector3(e[1] / scale.x, e[5] / scale.y, e[9] / scale.z).normalize(), s = new THREE.Vector3(), t = new THREE.Vector3(), a = luck(1) * k;
    return (n, axis, x, y, z) => {
      t.copy(up).addScaledVector(n, -n.dot(up));
      if (t.lengthSq() < 0.03) return axis === 1 ? [x, z] : axis ? [x, y] : [z, y];
      s.crossVectors(t.normalize(), n);
      return [x * s.x + y * s.y + z * s.z + a, x * t.x + y * t.y + z * t.z];
    };
  }
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, mid = [0, 1, 2].map((i) => (min.getComponent(i) + max.getComponent(i)) / 2 * scale.getComponent(i)), size = [0, 1, 2].map((i) => (max.getComponent(i) - min.getComponent(i)) * scale.getComponent(i));
  const a = luck(1), b = luck(2);
  return (n, axis, x, y, z) => {
    const p = [x, y, z], i = axis ? 0 : 2, j = axis === 1 ? 2 : 1;
    if (material !== 'wood') return [p[i] + a * k, p[j] + (material === 'stone' ? 0 : b * k)];
    const turn = size[j] < 0.5 && size[i] > size[j] * 1.3, c = turn ? j : i, l = turn ? i : j, row = Math.floor(a * 6);
    return [size[c] < 0.36 ? p[c] - mid[c] + (row + 0.5) * PLANK * k : p[c] + row * PLANK * k, p[l] + b * k];
  };
}

/**
 * Collects geometry and merges it into one mesh per material.
 *   const b = new Batch();
 *   b.base = xf(lot.x, 0, lot.z, 0, lot.rot);          // optional parent transform for the next pieces
 *   b.box('wood', 0.3, 3, 0.3, xf(1, 1.5, 0), 0x5a3a22);
 *   b.add('stone', anyBufferGeometry, xf(...), 0x888888);
 *   scene.add(b.build());
 * UVs are made automatically (box projection in the piece's own space, in metres).
 */
export class Batch {
  constructor() { this.parts = {}; this.base = null; }

  add(material, geometry, matrix, color = 0xffffff) {
    const part = (this.parts[material] ||= { pos: [], nor: [], col: [], uv: [] });
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const m = matrix ? matrix.clone() : new THREE.Matrix4();
    const scale = new THREE.Vector3().setFromMatrixScale(m);
    if (this.base) m.premultiply(this.base);
    const flip = m.determinant() < 0;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const worn = g.attributes.wear, light = material === 'metal' ? 0.55 : 0.22;
    const p = g.attributes.position, n = g.attributes.normal, k = 1 / (SCALE[material] || 1);
    _c.set(color);
    const lay = RICH && material !== 'glow' && layout(material, g, m, scale);
    for (let i = 0; i < p.count; i++) {
      const j = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      _p.fromBufferAttribute(p, j); _n.fromBufferAttribute(n, j);
      const x = _p.x * scale.x, y = _p.y * scale.y, z = _p.z * scale.z;
      const f = i - (i % 3); // one projection per triangle, so faces never smear
      const ax = Math.abs(n.getX(f) + n.getX(f + 1) + n.getX(f + 2)), ay = Math.abs(n.getY(f) + n.getY(f + 1) + n.getY(f + 2)), az = Math.abs(n.getZ(f) + n.getZ(f + 1) + n.getZ(f + 2));
      if (lay) {
        if (i === f) _f.set(n.getX(f) + n.getX(f + 1) + n.getX(f + 2), n.getY(f) + n.getY(f + 1) + n.getY(f + 2), n.getZ(f) + n.getZ(f + 1) + n.getZ(f + 2)).divide(scale).normalize();
        const [u, v] = lay(_f, ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2, x, y, z);
        part.uv.push(u * k, v * k);
      } else if (ay >= ax && ay >= az) part.uv.push(x * k, z * k);
      else if (ax >= az) part.uv.push(z * k, y * k);
      else part.uv.push(x * k, y * k);
      _p.applyMatrix4(m); _n.applyMatrix3(nm).normalize();
      part.pos.push(_p.x, _p.y, _p.z);
      part.nor.push(_n.x, _n.y, _n.z);
      const w = worn ? 1 + worn.getX(j) * light : 1; // worn edges are lighter
      part.col.push(_c.r * w, _c.g * w, _c.b * w);
    }
    return this;
  }
  /** `e` is the bevel; 0 keeps a plain box, for hidden or tiny pieces. */
  box(material, w, h, d, matrix, color, e = EDGE[material] ?? 0.014) {
    return this.add(material, beveled && e && material !== 'glow' ? block(w, h, d, e) : new THREE.BoxGeometry(w, h, d), matrix, color);
  }
  cyl(material, rTop, rBottom, h, matrix, color, sides = 10, e = EDGE[material] ?? 0.014) {
    return this.add(material, beveled && e && material !== 'glow' ? drum(rTop, rBottom, h, sides, e) : new THREE.CylinderGeometry(rTop, rBottom, h, sides), matrix, color);
  }

  build({ castShadow = true, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    for (const [key, a] of Object.entries(this.parts)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
      const mesh = new THREE.Mesh(g, MATERIALS[key]);
      mesh.castShadow = castShadow && key !== 'glow';
      mesh.receiveShadow = receiveShadow && key !== 'glow';
      group.add(mesh);
    }
    this.parts = {};
    return group;
  }
}
