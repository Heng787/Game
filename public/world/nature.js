// Forest, undergrowth, village props, fireflies and falling leaves.
import * as THREE from '/vendor/three/three.module.js';
import { heightAt, isClear, roadDist, waterDist, rng, noise, clamp, smooth, LOTS, ROADS, ROAD_HALF, SQUARE_R, VILLAGE_R, FALLS, LAKE } from './layout.js';
import { MATERIALS, Batch, xf } from './kit.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- atlas (4 x 4 tiles of 256 px)
const T = { spruce: 0, pine: 1, oak: 2, birchLeaf: 3, bark: 4, birchBark: 5, farFir: 6, farOak: 7, grass: 8, fern: 9, daisy: 10, bell: 11, reed: 12 };

function makeAtlas() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d', { willReadFrequently: true }), r = rng(901);
  const grey = (v, gn = 0) => `rgb(${v | 0},${(v + gn) | 0},${(v * 0.92) | 0})`;
  const line = (x0, y0, x1, y1, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const leaf = (x, y, l, a, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, l, l * 0.52, a, 0, TAU); g.fill(); };
  const tile = (i, draw) => {
    g.save(); g.translate((i % 4) * S, Math.floor(i / 4) * S);
    g.beginPath(); g.rect(1, 1, S - 2, S - 2); g.clip(); g.lineCap = 'round'; draw(); g.restore();
  };
  tile(T.spruce, () => { // a bough running left (trunk) to right (tip)
    line(0, 128, 236, 128, 7, '#6a5a48');
    for (let x = 6; x < 244; x += 5) for (const side of [-1, 1]) {
      const l = (1 - x / 290) * 112 * (0.7 + r() * 0.35), ex = x + l * 0.55, ey = 128 + side * l;
      line(x, 128, ex, ey, 3, grey(130 + r() * 60, 8));
      for (let k = 0.1; k < 1; k += 0.09) for (const s of [-1, 1]) {
        const px = x + (ex - x) * k, py = 128 + (ey - 128) * k;
        line(px, py, px + 12 + s * 4, py + side * 6 + s * 9, 2.6, grey(160 + r() * 90, 10));
      }
    }
  });
  tile(T.pine, () => {
    for (let i = 0; i < 46; i++) {
      const a = r() * TAU, q = Math.sqrt(r()) * 82, x = 128 + Math.cos(a) * q, y = 128 + Math.sin(a) * q * 0.8, v = 130 + r() * 110;
      for (let k = 0; k < 26; k++) { const b = r() * TAU, l = 22 + r() * 24; line(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, 2.2, grey(v + r() * 20, 8)); }
    }
  });
  const cluster = (i, n, size) => tile(i, () => {
    for (let k = 0; k < 7; k++) line(128, 128, 30 + r() * 196, 30 + r() * 196, 3, '#77675a');
    for (let k = 0; k < n; k++) {
      const a = r() * TAU, q = Math.sqrt(r()) * 108;
      leaf(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, size * (0.7 + r() * 0.6), r() * TAU, grey(135 + r() * 115, 8));
    }
  });
  cluster(T.oak, 240, 15); cluster(T.birchLeaf, 230, 11);
  tile(T.bark, () => {
    g.fillStyle = '#bdb6ae'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 420; i++) { const x = r() * S, y = r() * S; line(x, y, x + (r() - 0.5) * 8, y + 10 + r() * 40, 1 + r() * 4, r() < 0.55 ? 'rgba(45,38,30,.55)' : 'rgba(255,250,240,.35)'); }
  });
  tile(T.birchBark, () => {
    g.fillStyle = '#e8e6de'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S; line(x, y, x + 8 + r() * 36, y + (r() - 0.5) * 4, 1.5 + r() * r() * 11, `rgba(35,33,30,${0.4 + r() * 0.55})`); }
  });
  tile(T.farFir, () => {
    line(128, 250, 128, 30, 9, '#5a4c40');
    for (let y = 12; y < 226; y += 4) {
      const w = 6 + (y - 12) * 0.46 * (0.75 + 0.35 * ((y % 22) / 22));
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const l = w * (0.55 + r() * 0.5); line(128, y, 128 + s * l, y + l * 0.3 + r() * 10, 4, grey(120 + r() * 110, 8)); }
    }
  });
  tile(T.farOak, () => {
    line(128, 252, 128, 130, 14, '#5a4c40');
    for (const s of [-1, 1]) line(128, 180, 128 + s * 55, 105, 7, '#5a4c40');
    for (let i = 0; i < 950; i++) {
      const a = r() * TAU, q = Math.sqrt(r());
      const y = 100 + Math.sin(a) * q * 88;
      leaf(128 + Math.cos(a) * q * (100 + r() * 14), y, 6 + r() * 6, r() * TAU, grey(200 - y * 0.5 + r() * 90, 8));
    }
  });
  const blades = (n, h, w, spread) => {
    for (let i = 0; i < n; i++) {
      const x = 128 + (r() - 0.5) * spread, l = h * (0.45 + r() * 0.55), lean = (r() - 0.5) * 90;
      g.fillStyle = grey(140 + r() * 110, 12);
      g.beginPath(); g.moveTo(x - w, 256); g.quadraticCurveTo(x + lean * 0.2, 256 - l * 0.7, x + lean, 256 - l); g.quadraticCurveTo(x + lean * 0.3 + w, 256 - l * 0.6, x + w, 256); g.fill();
    }
  };
  tile(T.grass, () => blades(80, 248, 4.5, 170));
  tile(T.fern, () => { // one frond, base at the bottom
    line(128, 256, 128, 14, 5, '#8a8a60');
    for (let y = 236; y > 16; y -= 11) for (const s of [-1, 1]) {
      const l = 18 + Math.sin((y / 256) * Math.PI) * 78 + (y / 256) * 16;
      for (let k = 0.08; k < 1; k += 0.12) leaf(128 + s * l * k, y - l * k * 0.35, 9 * (1.1 - k * 0.6), s * -0.35, grey(150 + r() * 90, 15));
    }
  });
  const flowers = (i, petals, heart) => tile(i, () => {
    for (let k = 0; k < 40; k++) leaf(70 + r() * 116, 215 + r() * 40, 13, -1.6 + (r() - 0.5), '#4d6a30');
    for (let k = 0; k < 11; k++) {
      const x = 45 + r() * 166, y = 60 + r() * 120;
      line(128 + (x - 128) * 0.3, 256, x, y, 3, '#56702f');
      for (let p = 0; p < 6; p++) leaf(x + Math.cos(p * TAU / 6) * 9, y + Math.sin(p * TAU / 6) * 7, 9, p * TAU / 6, petals[k % petals.length]);
      leaf(x, y, 5, 0, heart);
    }
  });
  flowers(T.daisy, ['#e8e4d4', '#d9c35a', '#e8e4d4'], '#b8862a');
  flowers(T.bell, ['#7d68a8', '#a55a78', '#5f6fae'], '#d8c878');
  tile(T.reed, () => {
    blades(34, 230, 3.5, 140);
    for (let k = 0; k < 7; k++) { const x = 60 + r() * 136, y = 20 + r() * 80; line(x, 256, x, y, 3, '#9a9468'); line(x, y + 4, x, y + 34, 11, '#6b4a30'); }
  });
  // Keep a light colour under transparent texels so mipmaps do not darken the edges.
  const data = new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 24) data[i] = data[i + 1] = data[i + 2] = 150;
  const t = new THREE.DataTexture(data, c.width, c.height);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- vegetation geometry
const _col = new THREE.Color();
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.s = []; this.i = []; }
  vert(p, n, tileId, s, t, col, sway) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z);
    this.u.push((tileId % 4 + 0.01 + s * 0.98) / 4, (Math.floor(tileId / 4) + 0.01 + t * 0.98) / 4);
    _col.set(col); this.c.push(_col.r, _col.g, _col.b); this.s.push(sway);
  }
  /** Grid of rows x 2 points; at(s, t) gives the position, t = 0 is the top of the tile. */
  card(tileId, at, nrm, col, sway, rows = 1) {
    const base = this.p.length / 3;
    for (let j = 0; j <= rows; j++) for (let k = 0; k < 2; k++) {
      const p = at(k, j / rows);
      this.vert(p, nrm(p), tileId, k, j / rows, col, sway(k, j / rows));
    }
    for (let j = 0; j < rows; j++) { const a = base + j * 2; this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  /** Tapered limb from a to b. */
  tube(a, b, r0, r1, sides, col, tileId = T.bark, sway0 = 0, sway1 = 0) {
    const base = this.p.length / 3, d = b.clone().sub(a).normalize();
    const e = (Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).cross(d).normalize(), f = d.clone().cross(e);
    for (let k = 0; k <= sides; k++) {
      const q = (k / sides) * TAU, n = e.clone().multiplyScalar(Math.cos(q)).addScaledVector(f, Math.sin(q));
      this.vert(a.clone().addScaledVector(n, r0), n, tileId, k / sides, 1, col, sway0);
      this.vert(b.clone().addScaledVector(n, r1), n, tileId, k / sides, 0, col, sway1);
    }
    for (let k = 0; k < sides; k++) { const q = base + k * 2; this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  /** Upright card of width w and height h, turned by angle a around y. */
  upright(tileId, x, y, z, w, h, a, col, sway, normalAt) {
    const ux = Math.cos(a) * w / 2, uz = Math.sin(a) * w / 2;
    this.card(tileId, (s, t) => V(x + ux * (s * 2 - 1), y + h * (1 - t), z + uz * (s * 2 - 1)), normalAt || (() => V(0, 1, 0)), col, (s, t) => (1 - t) * sway);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setIndex(this.i);
    return g;
  }
}
const outward = (cx, cy, cz, up = 0.35) => (p) => { const n = V(p.x - cx, p.y - cy, p.z - cz).normalize(); n.y += up; return n.normalize(); };

/** A leaf or needle cluster: two or three crossed cards around a point, normals bent away from the crown. */
function clump(G, r, tileId, c, size, nrm, col, sway) {
  const a = r() * Math.PI;
  for (let k = 0; k < 3; k++) {
    const q = a + k * 1.1, u = V(Math.cos(q), (r() - 0.5) * 0.5, Math.sin(q)).multiplyScalar(size);
    const v = k === 2 ? V(-Math.sin(q), 0.25, Math.cos(q)).multiplyScalar(size) : V((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).multiplyScalar(size * 0.85);
    G.card(tileId, (s, t) => c.clone().addScaledVector(u, s * 2 - 1).addScaledVector(v, 1 - t * 2), nrm, col, () => sway);
  }
}

function conifer(seed, h, spread, pine) {
  const G = new Geo(), r = rng(seed), lean = V((r() - 0.5) * 0.3, h, (r() - 0.5) * 0.3);
  G.tube(V(0, -0.5, 0), lean, pine ? 0.24 : 0.3, 0.03, 7, pine ? 0x8a5f48 : 0x5c4a3c, T.bark, 0, 0.5);
  if (!pine) {
    const tiers = 13;
    for (let i = 0; i < tiers; i++) {
      const f = i / tiers, y = h * (0.12 + f * 0.86), len = spread * (1 - f * 0.86) * (0.85 + r() * 0.3), n = f > 0.7 ? 5 : 6, turn = r() * TAU;
      for (let k = 0; k < n; k++) {
        const a = turn + (k / n) * TAU + r() * 0.4, dx = Math.cos(a), dz = Math.sin(a), l = len * (0.8 + r() * 0.4), w = l * 0.42;
        // Bough: rises from the trunk, then droops toward the tip.
        const at = (s, t) => {
          const d = t * l, side = (s - 0.5) * 2 * w;
          return V(dx * d - dz * side, y + l * (0.28 * t - 0.62 * t * t) - Math.abs(s - 0.5) * w * 0.5 + 0.2, dz * d + dx * side);
        };
        const base = G.p.length / 3;
        for (let j = 0; j <= 2; j++) for (let s = 0; s < 2; s++) { // tile u runs along the bough
          const p = at(s, j / 2);
          G.vert(p, outward(0, y - 1.2, 0, 0.5)(p), T.spruce, j / 2, s, j === 0 ? 0x2c3c28 : 0x49603c, j * 0.35);
        }
        for (let j = 0; j < 2; j++) { const q = base + j * 2; G.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
    }
    clump(G, r, T.pine, V(lean.x, h - 0.2, lean.z), 0.45, () => V(0, 1, 0), 0x41573a, 0.8);
  } else {
    const n = 15;
    for (let i = 0; i < n; i++) {
      const f = i / n, y = h * (0.55 + f * 0.45), a = i * 2.4 + r(), l = spread * (1 - f * 0.6) * (0.5 + r() * 0.6);
      const end = V(Math.cos(a) * l, y + (r() - 0.3), Math.sin(a) * l);
      G.tube(V(0, y - 0.6, 0), end, 0.08, 0.02, 4, 0x7a5540, T.bark, 0.1, 0.5);
      clump(G, r, T.pine, end, 0.85 + r() * 0.5, outward(0, y - 1.5, 0, 0.5), i % 3 ? 0x4c6344 : 0x3d5238, 0.7);
    }
    clump(G, r, T.pine, V(lean.x, h, lean.z), 1, outward(0, h - 2, 0), 0x50684a, 0.9);
  }
  return G.build();
}

function broadleaf(seed, h, crown, birch) {
  const G = new Geo(), r = rng(seed);
  const bark = birch ? 0xd8d6cc : 0x6b5a48, tileId = birch ? T.birchBark : T.bark, leafTile = birch ? T.birchLeaf : T.oak;
  const fork = V((r() - 0.5) * 0.5, h * (birch ? 0.55 : 0.34), (r() - 0.5) * 0.5), top = V((r() - 0.5), h * 0.82, (r() - 0.5));
  G.tube(V(0, -0.5, 0), fork, birch ? 0.2 : 0.48, birch ? 0.14 : 0.3, 8, bark, tileId, 0, 0.1);
  G.tube(fork, top, birch ? 0.14 : 0.3, 0.04, 6, bark, tileId, 0.1, 0.6);
  const cy = h * 0.68, nrm = outward(0, cy - 1, 0, 0.3), greens = birch ? [0x7d9148, 0x8c9a4c, 0x6d843f] : [0x56703a, 0x657a3c, 0x46602f];
  const limbs = birch ? 7 : 8;
  for (let i = 0; i < limbs; i++) {
    const a = i * 2.4 + r(), up = i / limbs, from = fork.clone().lerp(top, up * (birch ? 0.9 : 0.55));
    const l = crown * (birch ? 0.55 : 0.95) * (1 - up * 0.35) * (0.75 + r() * 0.35);
    const mid = from.clone().add(V(Math.cos(a) * l * 0.55, l * (0.35 + r() * 0.3), Math.sin(a) * l * 0.55));
    const end = mid.clone().add(V(Math.cos(a + r() - 0.5) * l * 0.5, l * 0.15 + (birch ? -0.3 : r() * 0.4), Math.sin(a + r() - 0.5) * l * 0.5));
    G.tube(from, mid, birch ? 0.06 : 0.17, birch ? 0.04 : 0.09, 4, bark, tileId, 0.15, 0.3);
    G.tube(mid, end, birch ? 0.04 : 0.09, 0.02, 3, bark, tileId, 0.3, 0.6);
    const s = birch ? 0.75 : 1.25;
    clump(G, r, leafTile, end, s * (0.85 + r() * 0.35), nrm, greens[i % 3], 0.8);
    clump(G, r, leafTile, mid.clone().add(V(r() - 0.5, 0.6, r() - 0.5)), s * 0.9, nrm, greens[(i + 1) % 3], 0.6);
  }
  for (let i = 0; i < 3; i++) clump(G, r, leafTile, top.clone().add(V((r() - 0.5) * 2, -i * 0.5 + 0.3, (r() - 0.5) * 2)), birch ? 0.8 : 1.5, nrm, greens[i], 0.9);
  return G.build();
}

function deadTree(seed, h) {
  const G = new Geo(), r = rng(seed);
  const limb = (from, dir, len, rad, depth) => {
    const mid = from.clone().addScaledVector(dir, len * 0.5).add(V((r() - 0.5) * len * 0.35, (r() - 0.5) * len * 0.2, (r() - 0.5) * len * 0.35));
    const end = mid.clone().addScaledVector(dir, len * 0.5).add(V((r() - 0.5) * len * 0.4, (r() - 0.3) * len * 0.3, (r() - 0.5) * len * 0.4));
    G.tube(from, mid, rad, rad * 0.75, depth > 1 ? 7 : 4, 0x6a625a);
    G.tube(mid, end, rad * 0.75, rad * (depth ? 0.45 : 0.08), depth > 1 ? 7 : 4, 0x6a625a);
    if (depth) for (let i = 0; i < 3; i++) {
      const a = r() * TAU;
      limb(i ? mid.clone().lerp(end, r()) : end, V(Math.cos(a), 0.3 + r() * 0.8, Math.sin(a)).normalize(), len * (0.55 + r() * 0.2), rad * 0.42, depth - 1);
    }
  };
  limb(V(0, -0.4, 0), V(0.08, 1, 0.05).normalize(), h * 0.55, 0.42, 2);
  return G.build();
}

function farTree(tileId, w, h) {
  const G = new Geo();
  for (let k = 0; k < 3; k++) G.upright(tileId, 0, -1, 0, w, h + 1, k * Math.PI / 3, 0xffffff, 0.15, outward(0, h * 0.45, 0, 0.7));
  return G.build();
}

// ---------------------------------------------------------------- materials
function vegMaterial(map, time, fade) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'attribute float aSway;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 wo = vec3(0.0);
      #ifdef USE_INSTANCING
        wo = instanceMatrix[3].xyz;
      #endif
      float ph = wo.x * 0.13 + wo.z * 0.17;
      float gust = 0.6 + 0.4 * sin(uTime * 0.37 + ph * 0.3);
      transformed.x += (sin(uTime * 1.3 + ph) * 0.10 + sin(uTime * 3.7 + ph + position.y * 2.0) * 0.025) * aSway * gust;
      transformed.z += cos(uTime * 1.1 + ph * 1.4 + position.x) * 0.07 * aSway * gust;
      ${fade ? 'transformed *= 1.0 - smoothstep(36.0, 45.0, distance(wo.xz, cameraPosition.xz));' : ''}`);
    // Both faces of a card keep the bent normal, for soft shading.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  m.customProgramCacheKey = () => 'veg' + (fade ? 'F' : '');
  return m;
}

/** Soft round sprites: fireflies (leaf = false) or falling leaves (leaf = true), all moved in the shader. */
function drifters(points, time, leaf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => p.slice(0, 3)), 3));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(points.map((p) => p[3]), 1));
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: 1 } }]);
  uniforms.uTime = time;
  const move = leaf
    ? 'float f = fract(uTime * 0.07 + aPhase); p.y -= f * 6.0; p.x += sin(uTime * 1.4 + aPhase * 40.0) * 0.7 + f * 2.0; p.z += cos(uTime * 1.1 + aPhase * 23.0) * 0.6; vA = smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.9, 1.0, f));'
    : 'float a = aPhase * 60.0; p.x += sin(uTime * 0.31 + a) * 1.4; p.z += cos(uTime * 0.27 + a * 1.7) * 1.4; p.y += sin(uTime * 0.6 + a * 0.3) * 0.45; vA = pow(max(0.0, sin(uTime * 1.3 + a * 5.0)), 2.0) * 0.9 + 0.1;';
  const m = new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true, depthWrite: false, blending: leaf ? THREE.NormalBlending : THREE.AdditiveBlending,
    vertexShader: `attribute float aPhase; uniform float uTime; varying float vA; varying float vP;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position; vP = aPhase * 30.0 + uTime * 2.0; ${move}
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(${leaf ? '80.0' : '110.0'} / max(0.1, -mvPosition.z), 1.0, ${leaf ? '14.0' : '16.0'});
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uLight; varying float vA; varying float vP;
      #include <fog_pars_fragment>
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        ${leaf
          ? 'q = mat2(cos(vP), -sin(vP), sin(vP), cos(vP)) * q; if (length(q * vec2(1.0, 2.1)) > 0.45) discard; gl_FragColor = vec4(mix(vec3(0.20, 0.09, 0.02), vec3(0.32, 0.20, 0.04), fract(vP * 0.1)) * uLight, vA);'
          : 'float d = 1.0 - smoothstep(0.0, 0.5, length(q)); gl_FragColor = vec4(vec3(1.6, 2.2, 0.6), d * d * vA * uLight);'}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

// ---------------------------------------------------------------- placement helpers
const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const slopeAt = (x, z) => Math.hypot(heightAt(x + 1.5, z) - heightAt(x - 1.5, z), heightAt(x, z + 1.5) - heightAt(x, z - 1.5)) / 3;
const onCliff = (x, z) => z < -112 && z > -127 && Math.abs(x - FALLS.x) < 66;
const inView = (x, z, pad) => segDist(x, z, -21, -92, FALLS.x, FALLS.z) < 6 + pad || segDist(x, z, 0, 0, FALLS.x, FALLS.z) < 4 + pad || (z < -108 && Math.abs(x - FALLS.x) < 10);

/** Instances grouped by geometry and map cell, turned into InstancedMeshes at the end. */
class Field {
  constructor() { this.sets = new Map(); }
  put(key, geo, mat, x, y, z, ry, sx, sy, col, shadow = true, tilt = 0) {
    let s = this.sets.get(key);
    if (!s) this.sets.set(key, (s = { geo, mat, shadow, m: [], c: [] }));
    s.m.push(xf(x, y, z, tilt, ry, tilt * 0.6, sx, sy, sx)); s.c.push(col);
  }
  build(scene) {
    const out = new Map(), c = new THREE.Color();
    for (const [key, s] of this.sets) {
      const mesh = new THREE.InstancedMesh(s.geo, s.mat, s.m.length);
      s.m.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.setRGB(...s.c[i])); });
      mesh.castShadow = s.shadow; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh); out.set(key, mesh);
    }
    return out;
  }
}
const tint = (r, v = 0.25) => { const l = 1 - v / 2 + r() * v, w = (r() - 0.5) * v * 0.7; return [l + w, l, l - w]; };

export function build(ctx) {
  const { scene, colliders, lamps } = ctx;
  const low = ctx.quality === 'low', K = low ? 0.5 : 1;
  const atlas = makeAtlas(), time = { value: 0 };
  const veg = vegMaterial(atlas, time, false), grassMat = vegMaterial(atlas, time, true);
  const field = new Field();
  const b = new Batch();
  const crops = new Geo();
  const solid = (x, z, r, hgt) => { const y = heightAt(x, z); colliders.push({ type: 'circle', x, z, r, y0: y - 0.3, y1: y + hgt }); };
  const clearings = [{ x: 112, z: -22, r: 9 }, { x: 70, z: 70, r: 11 }];
  const free = (x, z, pad = 0) => clearings.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + pad);

  // ------------------------------------------------ fields and graveyard sites (reserved before planting)
  const roomy = (x, z, hw, hd) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = -1; i <= 1; i += 0.5) for (let j = -1; j <= 1; j += 0.5) {
      const px = x + i * hw, pz = z + j * hd;
      if (!isClear(px, pz, 1) || !free(px, pz)) return Infinity;
      const h = heightAt(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return hi - lo;
  };
  const sites = [];
  for (let a = 0; a < 360; a += 6) for (let rr = 76; rr <= 94; rr += 6) {
    const x = Math.sin(a * Math.PI / 180) * rr, z = Math.cos(a * Math.PI / 180) * rr, d = roomy(x, z, 8, 6);
    if (d < 4) sites.push({ x, z, d });
  }
  sites.sort((p, q) => p.d - q.d);
  const fields = [];
  for (const s of sites) if (fields.length < 2 && fields.every((f) => Math.hypot(f.x - s.x, f.z - s.z) > 50)) { fields.push(s); clearings.push({ x: s.x, z: s.z, r: 11 }); }
  const chapel = LOTS.find((l) => l.id === 'chapel');
  let grave = null;
  for (let d = 12; d <= 17 && !grave; d += 1) for (let a = 0; a < TAU && !grave; a += 0.3) {
    const x = chapel.x + Math.cos(a) * d, z = chapel.z + Math.sin(a) * d;
    if (roomy(x, z, 4, 3.5) < 1.5) grave = { x, z };
  }
  grave ||= { x: 75, z: -14 };
  clearings.push({ x: grave.x, z: grave.z, r: 6 });

  // ------------------------------------------------ forest
  const r = rng(4101);
  const kinds = [ // geometry, trunk radius
    [conifer(11, 13, 3.6, false), 0.3], [conifer(12, 16, 3.9, false), 0.32], [conifer(13, 10, 3, false), 0.27],
    [conifer(21, 13, 3.4, true), 0.25], [conifer(22, 15, 3, true), 0.25],
    [broadleaf(31, 10.5, 4.8, false), 0.48], [broadleaf(32, 12, 4.4, false), 0.48],
    [broadleaf(41, 9.5, 3.4, true), 0.2], [broadleaf(42, 11, 3.2, true), 0.2],
    [deadTree(51, 8), 0.4], [deadTree(52, 10), 0.4],
  ];
  const farKinds = [farTree(T.farFir, 6.5, 13), farTree(T.farOak, 9, 10)];
  const taken = new Map();
  const spaced = (x, z, d) => {
    const cx = Math.floor(x / 6), cz = Math.floor(z / 6);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const p of taken.get(i + j * 1000) || []) if (Math.hypot(p.x - x, p.z - z) < d) return false;
    const k = cx + cz * 1000;
    if (!taken.has(k)) taken.set(k, []);
    taken.get(k).push({ x, z });
    return true;
  };
  const treeSpots = [];
  const plant = (quota, rMin, rMax, far) => {
    for (let n = 0, tries = 0; n < quota && tries < quota * 14; tries++) {
      const a = r() * TAU, d = Math.sqrt(rMin * rMin + r() * (rMax * rMax - rMin * rMin));
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const clumpy = noise(x * 0.05 + 3, z * 0.05 + 8);
      if (!far && r() > (0.15 + 0.85 * smooth(60, 95, d)) * (0.35 + clumpy)) continue;
      const y = heightAt(x, z);
      if (y > 75 || onCliff(x, z) || inView(x, z, 3) || !free(x, z, 2) || !isClear(x, z, 2.2)) continue;
      if (r() < smooth(0.6, 1.25, slopeAt(x, z)) || !spaced(x, z, far ? 4 : 3.6)) continue;
      n++;
      const s = 0.75 + r() * 0.5, sector = Math.floor(((a / TAU) % 1) * (far ? 4 : 3));
      const species = noise(x * 0.025 + 20, z * 0.025 + 31) + (r() - 0.5) * 0.25 + smooth(0, 40, y) * 0.3;
      if (far) {
        const fir = species > 0.4 ? 0 : 1, t = tint(r, 0.3);
        field.put(`far${fir}_${sector}`, farKinds[fir], veg, x, y, z, r() * TAU, s * 1.05, s * (0.85 + r() * 0.35), fir ? [t[0] * 0.09, t[1] * 0.13, t[2] * 0.06] : [t[0] * 0.06, t[1] * 0.1, t[2] * 0.065], false);
        continue;
      }
      const dead = r() < 0.035 || (Math.hypot(x - 70, z - 70) < 20 && r() < 0.5);
      let k = species > 0.62 ? Math.floor(r() * 3) : species > 0.52 ? 3 + Math.floor(r() * 2) : species > 0.36 ? 5 + Math.floor(r() * 2) : 7 + Math.floor(r() * 2);
      if (dead) k = 9 + Math.floor(r() * 2);
      field.put(dead ? `t${k}` : `t${k}_${sector}`, kinds[k][0], veg, x, y - 0.1, z, r() * TAU, s, s * (0.9 + r() * 0.2), tint(r));
      treeSpots.push({ x, y, z, s, leafy: k >= 5 && k < 9 });
      if (d < 155) solid(x, z, kinds[k][1] * s, 4);
    }
  };
  plant(Math.round(600 * K), 58, 112, false);
  plant(Math.round(900 * K), 112, 210, true);

  // ------------------------------------------------ undergrowth
  const cross = (tileId, w, h, n, col, sway) => { const G = new Geo(); for (let k = 0; k < n; k++) G.upright(tileId, 0, -0.03, 0, w, h, (k / n) * Math.PI, col, sway); return G.build(); };
  const grassGeo = [cross(T.grass, 0.7, 0.5, 2, 0x76883f, 0.6), cross(T.grass, 0.6, 0.75, 2, 0x8b8a4a, 0.8)];
  const flowerGeo = [cross(T.daisy, 0.55, 0.45, 2, 0xffffff, 0.4), cross(T.bell, 0.5, 0.5, 2, 0xffffff, 0.4)];
  const reedGeo = cross(T.reed, 0.9, 1.6, 3, 0x9a9a5c, 0.9);
  const fernGeo = (() => {
    const G = new Geo(), q = rng(61);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + q() * 0.5, dx = Math.cos(a), dz = Math.sin(a), l = 0.7 + q() * 0.45;
      G.card(T.fern, (s, t) => { const u = 1 - t, w = (s - 0.5) * l * 0.6; return V(dx * u * l - dz * w, Math.sin(u * 2.3) * l * 0.55, dz * u * l + dx * w); }, () => V(dx * 0.4, 1, dz * 0.4).normalize(), 0x6f8c46, (s, t) => (1 - t) * 0.3, 3);
    }
    return G.build();
  })();
  const bushGeo = [71, 72].map((seed) => {
    const G = new Geo(), q = rng(seed);
    for (let k = 0; k < 7; k++) clump(G, q, T.oak, V((q() - 0.5) * 1.3, 0.35 + q() * 0.6, (q() - 0.5) * 1.3), 0.45 + q() * 0.2, outward(0, 0.1, 0, 0.3), k % 2 ? 0x4d6434 : 0x5d703a, 0.25);
    return G.build();
  });
  const rockGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.65 + noise(x * 2.3 + y * 3.1 + 9, z * 2.7 - y * 1.9 + 4) * 0.7;
      p.setXYZ(i, x * k, y * k * 0.7, z * k);
      const moss = smooth(0.25, 0.85, y + noise(x * 4, z * 4) * 0.4 - 0.2);
      _col.set(0x8a877e).lerp(new THREE.Color(0x56662f), moss); col.push(_col.r, _col.g, _col.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  })();

  // Grass, in 24 m cells that are only drawn near the player.
  const CELL = 24, u = rng(5200);
  const nearLot = (x, z) => LOTS.some((l) => Math.hypot(x - l.x, z - l.z) < Math.hypot(l.w, l.d) / 2 + 3);
  for (let n = 0, tries = 0; n < 44000 * K && tries < 140000 * K; tries++) {
    const a = u() * TAU, d = Math.sqrt(u()) * 140, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const village = d < VILLAGE_R;
    if (village && !((d > 46 || nearLot(x, z)) && u() < 0.5)) continue;
    if (noise(x * 0.11, z * 0.11) < 0.28 && u() < 0.8) continue;
    if (!isClear(x, z, village ? 0.3 : 0) || onCliff(x, z)) continue;
    const y = heightAt(x, z);
    if (y > 60) continue;
    n++;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), tall = !village && noise(x * 0.04 + 50, z * 0.04) > 0.62 ? 1 : 0;
    const s = (village ? 0.5 : 0.75) + u() * 0.6;
    field.put(`g${tall}_${i}_${j}`, grassGeo[tall], grassMat, x, y, z, u() * TAU, s, s * (0.8 + u() * 0.5), tint(u, 0.4), false);
  }
  const scatter = (count, rMin, rMax, margin, fn) => {
    for (let n = 0, tries = 0; n < count && tries < count * 8; tries++) {
      const a = u() * TAU, d = Math.sqrt(rMin * rMin + u() * (rMax * rMax - rMin * rMin)), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!isClear(x, z, margin) || onCliff(x, z) || !free(x, z)) continue;
      const y = heightAt(x, z);
      if (y > 60 || fn(x, y, z, d, x < 0 ? 0 : 1) === false) continue;
      n++;
    }
  };
  scatter(2600 * K, 56, 140, 0.6, (x, y, z, d, half) => {
    if (noise(x * 0.07 + 11, z * 0.07) < 0.5) return false;
    const s = 0.6 + u() * 0.8;
    field.put(`fern${half}`, fernGeo, veg, x, y, z, u() * TAU, s, s, tint(u), false);
  });
  scatter(750 * K, 30, 140, 1.4, (x, y, z, d, half) => {
    if (inView(x, z, 0) || (d < VILLAGE_R && !nearLot(x, z))) return false;
    const s = (d < VILLAGE_R ? 0.45 : 0.7) + u() * 0.7, k = Math.floor(u() * 2);
    field.put(`bush${k}${half}`, bushGeo[k], veg, x, y, z, u() * TAU, s, s * (0.8 + u() * 0.4), tint(u), d < 90);
  });
  scatter(1800 * K, 16, 120, 0.4, (x, y, z, d, half) => {
    const patch = noise(x * 0.09 + 70, z * 0.09 + 2);
    if (patch < 0.6) return false;
    const k = noise(x * 0.03, z * 0.03) > 0.5 ? 1 : 0, s = 0.6 + u() * 0.6;
    field.put(`fl${k}${half}`, flowerGeo[k], veg, x, y, z, u() * TAU, s, s, tint(u, 0.2), false);
  });
  for (let n = 0, tries = 0; n < 1100 * K && tries < 30000; tries++) { // reeds along the shore
    const around = u() < 0.4, a = u() * TAU;
    const x = around ? LAKE.x + Math.cos(a) * (LAKE.r + u() * 2) : -90 + u() * 135, z = around ? LAKE.z + Math.sin(a) * (LAKE.r + u() * 2) : -118 + u() * 260;
    const w = waterDist(x, z);
    if (w < 0 || w > 1.5 || roadDist(x, z) < 5 || onCliff(x, z) || inView(x, z, 0) || noise(x * 0.15, z * 0.15) < 0.42) continue;
    n++;
    const s = 0.6 + u() * 0.7;
    field.put('reed', reedGeo, veg, x, heightAt(x, z), z, u() * TAU, s, s, tint(u), false);
  }
  scatter(520 * K, 40, 165, 1.2, (x, y, z, d) => {
    if (inView(x, z, 0) && d > VILLAGE_R) return false;
    const big = u() < 0.12, s = big ? 1 + u() * 1.4 : 0.15 + u() * u() * 0.8;
    if (big && d < VILLAGE_R + 8) return false;
    field.put(`rock${x < 0 ? 0 : 1}`, rockGeo, MATERIALS.stone, x, y + s * 0.15, z, u() * TAU, s, s * (0.7 + u() * 0.6), tint(u, 0.3), s > 0.4);
    if (s > 0.6 && d < 155) solid(x, z, s * 0.85, s * 0.75);
  });
  scatter(60 * K, 60, 135, 2.5, (x, y, z) => { // fallen logs and stumps
    if (inView(x, z, 2) || slopeAt(x, z) > 0.5) return false;
    if (u() < 0.55) {
      const a = u() * TAU, l = 2 + u() * 3, rad = 0.18 + u() * 0.18, ex = x + Math.cos(a) * l, ez = z + Math.sin(a) * l, ey = heightAt(ex, ez);
      if (!isClear(ex, ez, 1)) return false;
      const len = Math.hypot(l, ey - y), mid = xf((x + ex) / 2, (y + ey) / 2 + rad * 0.7, (z + ez) / 2, 0, -a, Math.atan2(ey - y, l));
      b.cyl('wood', rad * 0.85, rad, len, mid.clone().multiply(xf(0, 0, 0, 0, 0, -Math.PI / 2)), 0x5d4a35, 9);
      b.box('plain', len * 0.7, 0.05, rad * 1.1, mid.clone().multiply(xf(0, rad * 0.9, 0)), 0x4a5a28);
      colliders.push({ type: 'box', x: (x + ex) / 2, z: (z + ez) / 2, hw: l / 2, hd: rad, rot: -a, y0: Math.min(y, ey) - 0.2, y1: (y + ey) / 2 + rad * 1.6 });
    } else {
      const rad = 0.25 + u() * 0.2;
      b.cyl('wood', rad, rad * 1.35, 0.7, xf(x, y + 0.2, z), 0x55422f, 9);
      b.cyl('plain', rad * 0.95, rad * 0.95, 0.02, xf(x, y + 0.56, z), 0x9a7c52, 9);
      solid(x, z, rad, 0.55);
    }
  });
  scatter(90 * K, 58, 125, 1, (x, y, z) => { // mushroom clusters
    const red = u() < 0.3;
    for (let k = 0; k < 4; k++) {
      const px = x + (u() - 0.5) * 0.6, pz = z + (u() - 0.5) * 0.6, py = heightAt(px, pz), s = 0.5 + u();
      b.cyl('plain', 0.018 * s, 0.025 * s, 0.12 * s, xf(px, py + 0.05 * s, pz), 0xd8ccb0, 5);
      b.cyl('plain', 0.012 * s, 0.07 * s, 0.055 * s, xf(px, py + 0.13 * s, pz), red ? 0x8a2f22 : 0x8a6a45, 7);
    }
  });

  // ------------------------------------------------ props
  const q = rng(6300);
  const beam = (mat, x0, y0, z0, x1, y1, z1, w, h, col) => {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, flat = Math.hypot(dx, dz);
    b.box(mat, Math.hypot(flat, dy), h, w, xf((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, Math.atan2(-dz, dx), 0).multiply(xf(0, 0, 0, 0, 0, Math.atan2(dy, flat))), col);
  };
  const post = (x, z, h, w, col) => b.box('wood', w, h + 0.3, w, xf(x, heightAt(x, z) + h / 2 - 0.15, z, (q() - 0.5) * 0.07, q() * 3, (q() - 0.5) * 0.07), col);
  const fence = (x0, z0, x1, z1) => {
    const y0 = heightAt(x0, z0), y1 = heightAt(x1, z1), dx = x1 - x0, dz = z1 - z0;
    post(x0, z0, 1.05, 0.13, 0x5a4834);
    for (const h of [0.45, 0.85]) beam('wood', x0, y0 + h + (q() - 0.5) * 0.06, z0, x1, y1 + h, z1, 0.05, 0.1, 0x6e5a42);
    colliders.push({ type: 'box', x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: Math.hypot(dx, dz) / 2, hd: 0.08, rot: Math.atan2(-dz, dx), y0: Math.min(y0, y1) - 0.2, y1: Math.max(y0, y1) + 0.95 });
  };
  const walk = (path, step, fn) => {
    let s = 0, next = step / 2;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i], l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l;
      for (; next < s + l; next += step) fn(ax + tx * (next - s), az + tz * (next - s), tx, tz, next);
      s += l;
    }
  };
  ROADS.forEach((road, ri) => {
    // Fences along parts of the road outside the village.
    for (const side of [-1, 1]) walk(road, 2.4, (x, z, tx, tz, s) => {
      const ox = -tz * side * 3.7, oz = tx * side * 3.7, x0 = x + ox - tx * 1.2, z0 = z + oz - tz * 1.2, x1 = x0 + tx * 2.4, z1 = z0 + tz * 2.4;
      if (Math.hypot(x, z) < 57 || Math.hypot(x, z) > 112 || noise(s * 0.05 + ri * 9, side * 4) < 0.55) return;
      if (isClear(x0, z0, 0.8) && isClear(x1, z1, 0.8) && !inView(x0, z0, -2) && free(x0, z0)) fence(x0, z0, x1, z1);
    });
    let flip = ri % 2 ? 1 : -1, signed = false;
    walk(road, 18, (x, z, tx, tz) => {
      flip = -flip;
      const px = x - tz * flip * (ROAD_HALF + 0.7), pz = z + tx * flip * (ROAD_HALF + 0.7);
      if (Math.hypot(px, pz) < SQUARE_R + 1 || waterDist(px, pz) < 1 || Math.hypot(px, pz) > 140) return;
      const y = heightAt(px, pz), lx = px + tz * flip * 0.5, lz = pz - tx * flip * 0.5;
      post(px, pz, 2.9, 0.14, 0x3f3226);
      beam('wood', px, y + 2.75, pz, lx, y + 2.75, lz, 0.07, 0.07, 0x3f3226);
      b.box('glow', 0.18, 0.24, 0.18, xf(lx, y + 2.45, lz), 0xffb45a);
      b.cyl('metal', 0.02, 0.19, 0.13, xf(lx, y + 2.63, lz), 0x2a2824, 4);
      b.box('metal', 0.22, 0.03, 0.22, xf(lx, y + 2.31, lz), 0x2a2824);
      lamps.push({ x: lx, y: y + 2.45, z: lz, color: 0xffa14a, power: 1 });
      solid(px, pz, 0.12, 2.8);
    });
    walk(road, 3, (x, z, tx, tz) => { // signpost where the road leaves the village
      if (signed || Math.hypot(x, z) < 54) return;
      const px = x + tz * 3.2, pz = z - tx * 3.2;
      if (waterDist(px, pz) < 1 || roadDist(px, pz) < ROAD_HALF + 0.5) return;
      signed = true;
      const y = heightAt(px, pz), a = Math.atan2(-tz, tx);
      post(px, pz, 2.3, 0.15, 0x4a3a29);
      b.box('wood', 1.1, 0.24, 0.06, xf(px, y + 2.05, pz, 0, a, 0.03), 0x80684a);
      b.box('wood', 0.9, 0.22, 0.06, xf(px, y + 1.72, pz, 0, a + 1.4, -0.04), 0x75604a);
      solid(px, pz, 0.14, 2.2);
    });
  });
  const hay = (x, z, a) => {
    const y = heightAt(x, z);
    b.cyl('thatch', 0.55, 0.55, 1.1, xf(x, y + 0.52, z, 0, a, Math.PI / 2), 0xb89c52, 14);
    solid(x, z, 0.6, 1.05);
  };
  // Crop fields.
  fields.forEach((f, fi) => {
    const hw = 7, hd = 5;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[i + 1], n = Math.round(Math.hypot(bx - ax, bz - az) / 2);
      for (let k = 0; k < n; k++) {
        if (i === 2 && k === (n >> 1)) continue; // gateway
        fence(f.x + ax + (bx - ax) * k / n, f.z + az + (bz - az) * k / n, f.x + ax + (bx - ax) * (k + 1) / n, f.z + az + (bz - az) * (k + 1) / n);
      }
    }
    for (let z = -hd + 1; z <= hd - 1; z += 1.1) {
      for (let x = -hw + 0.8; x < hw - 1; x += 1.6) beam('plain', f.x + x, heightAt(f.x + x, f.z + z) + 0.02, f.z + z, f.x + x + 1.6, heightAt(f.x + x + 1.6, f.z + z) + 0.02, f.z + z, 0.5, 0.14, 0x4a3524);
      for (let x = -hw + 0.9; x < hw - 0.8; x += low ? 0.9 : 0.5) {
        const px = f.x + x + (q() - 0.5) * 0.2, pz = f.z + z + (q() - 0.5) * 0.15;
        crops.upright(T.grass, px, heightAt(px, pz), pz, 0.5, fi ? 0.4 + q() * 0.15 : 0.8 + q() * 0.25, q() * 3, fi ? 0x5f7a38 : 0xbfa255, 0.3);
      }
    }
    const sx = f.x + 2, sz = f.z - 0.5, sy = heightAt(sx, sz); // scarecrow
    post(sx, sz, 1.9, 0.09, 0x4a3a29);
    beam('wood', sx - 0.75, sy + 1.45, sz, sx + 0.75, sy + 1.45, sz, 0.07, 0.07, 0x4a3a29);
    b.box('plain', 0.5, 0.7, 0.28, xf(sx, sy + 1.25, sz), fi ? 0x5c3a30 : 0x40485a);
    for (const s of [-0.45, 0.45]) b.box('plain', 0.45, 0.16, 0.16, xf(sx + s, sy + 1.45, sz, 0, 0, -s * 0.4), 0x4a4238);
    b.add('plain', new THREE.SphereGeometry(0.17, 8, 6), xf(sx, sy + 1.82, sz), 0xb39a6c);
    b.cyl('thatch', 0.05, 0.36, 0.2, xf(sx, sy + 2, sz, 0.12), 0x8a7040, 9);
    solid(sx, sz, 0.15, 2);
    for (let k = 0; k < 3; k++) hay(f.x - hw - 1.6, f.z - 3 + k * 2.2, q() * 3);
  });
  // Yard clutter beside buildings, never in front of the door (local +z).
  const yard = (id, side, what) => {
    const l = LOTS.find((o) => o.id === id), c = Math.cos(l.rot), s = Math.sin(l.rot);
    let lx = side * (l.w / 2 + 0.8), lz = -l.d / 4;
    if (!side) { lx = 0; lz = -(l.d / 2 + 0.8); }
    const at = (ax, az) => [l.x + (lx + ax) * c + (lz + az) * s, l.z - (lx + ax) * s + (lz + az) * c];
    const [cx, cz] = at(0, 0);
    if (roadDist(cx, cz) < ROAD_HALF + 1 || Math.hypot(cx, cz) < SQUARE_R + 1) return;
    const along = side ? [0, 1] : [1, 0];
    const spot = (k) => at(along[0] * k, along[1] * k);
    if (what === 'barrels') for (let k = 0; k < 3; k++) {
      const [x, z] = spot(k * 0.75 - 0.7), y = heightAt(x, z);
      b.cyl('wood', 0.28, 0.28, 0.85, xf(x, y + 0.42, z), 0x6e4e30, 12);
      b.cyl('wood', 0.335, 0.335, 0.4, xf(x, y + 0.42, z), 0x75532f, 12);
      for (const h of [0.2, 0.64]) b.cyl('metal', 0.345, 0.345, 0.05, xf(x, y + h, z), 0x34302b, 12);
      solid(x, z, 0.34, 0.85);
    } else if (what === 'crates') for (const [k, up, w] of [[-0.5, 0, 0.8], [0.4, 0, 0.7], [-0.3, 1, 0.55]]) {
      const [x, z] = spot(k), y = heightAt(x, z) + up * 0.8;
      b.box('wood', w, w, w, xf(x, y + w / 2, z, 0, l.rot + (q() - 0.5) * 0.5), 0x8a6a42);
      if (!up) solid(x, z, w * 0.55, w);
    } else {
      for (let row = 0; row < 4; row++) for (let k = 0; k < 8 - row; k++) {
        const [x, z] = spot(k * 0.23 - 1 + row * 0.11), y = heightAt(x, z);
        b.cyl('wood', 0.11, 0.11, 0.8, xf(x, y + 0.11 + row * 0.2, z, 0, l.rot + (side ? Math.PI / 2 : 0), 0).multiply(xf(0, 0, 0, Math.PI / 2)), q() < 0.5 ? 0x77593a : 0x8f7048, 7);
      }
      const [x0, z0] = spot(0);
      colliders.push({ type: 'box', x: x0, z: z0, hw: side ? 0.45 : 1.05, hd: side ? 1.05 : 0.45, rot: l.rot, y0: heightAt(x0, z0) - 0.2, y1: heightAt(x0, z0) + 0.85 });
      const [x, z] = spot(1.7), y = heightAt(x, z); // chopping block with axe
      b.cyl('wood', 0.28, 0.32, 0.5, xf(x, y + 0.22, z), 0x5f4830, 10);
      b.box('wood', 0.05, 0.6, 0.05, xf(x + 0.15, y + 0.72, z, 0, 0, -0.6), 0x8a6a42);
      b.box('metal', 0.2, 0.12, 0.05, xf(x, y + 0.52, z, 0, 0, -0.6), 0x6a6a68);
      solid(x, z, 0.32, 0.5);
    }
  };
  for (const [id, side, what] of [['tavern', -1, 'barrels'], ['tavern', 1, 'crates'], ['smithy', 1, 'firewood'], ['bakery', -1, 'firewood'], ['h1', 1, 'barrels'], ['h3', 0, 'firewood'], ['h4', -1, 'crates'], ['h6', 1, 'firewood'], ['h9', -1, 'barrels'], ['h11', 1, 'firewood'], ['stable', 0, 'crates'], ['h13', -1, 'firewood']]) yard(id, side, what);
  { // hay cart and bales beside the barn
    const l = LOTS.find((o) => o.id === 'barn'), c = Math.cos(l.rot), s = Math.sin(l.rot), d = l.w / 2 + 2;
    const x = l.x + d * c, z = l.z - d * s, y = heightAt(x, z), base = xf(x, y, z, 0, l.rot);
    b.base = base;
    b.box('wood', 1.5, 0.12, 2.6, xf(0, 0.75, 0), 0x6e5438);
    for (const sx of [-0.75, 0.75]) b.box('wood', 0.08, 0.45, 2.6, xf(sx, 1.02, 0), 0x6e5438);
    for (const sx of [-0.92, 0.92]) {
      b.add('wood', new THREE.TorusGeometry(0.55, 0.07, 6, 18), xf(sx, 0.62, -0.2, 0, Math.PI / 2), 0x3f3022);
      for (let k = 0; k < 4; k++) b.box('wood', 0.05, 1.05, 0.06, xf(sx, 0.62, -0.2, k * Math.PI / 4), 0x55402a);
    }
    for (const sx of [-0.4, 0.4]) b.box('wood', 0.09, 0.09, 1.7, xf(sx, 0.55, 2, 0.22), 0x55402a);
    b.add('thatch', new THREE.SphereGeometry(1, 10, 7), xf(0, 1.05, 0, 0, 0, 0, 0.72, 0.6, 1.2), 0xbfa45a);
    b.base = null;
    colliders.push({ type: 'box', x, z, hw: 1, hd: 1.4, rot: l.rot, y0: y - 0.2, y1: y + 1.4 });
    for (const k of [-2.6, 2.9]) hay(x + k * s, z + k * c, l.rot);
  }
  // Graveyard.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const x = grave.x - 3 + i * 2 + (q() - 0.5) * 0.5, z = grave.z - 2.4 + j * 2.4 + (q() - 0.5) * 0.4, y = heightAt(x, z);
    const lean = xf(x, y, z, (q() - 0.5) * 0.3, (q() - 0.5) * 0.4, (q() - 0.5) * 0.35), col = q() < 0.5 ? 0x8d8c84 : 0x6f7268, h = 0.55 + q() * 0.4;
    if (q() < 0.25) {
      b.box('stone', 0.14, h + 0.3, 0.12, lean.clone().multiply(xf(0, (h + 0.3) / 2 - 0.1, 0)), col);
      b.box('stone', 0.55, 0.14, 0.12, lean.clone().multiply(xf(0, h - 0.08, 0)), col);
    } else {
      b.box('stone', 0.55, h, 0.14, lean.clone().multiply(xf(0, h / 2 - 0.08, 0)), col);
      b.cyl('stone', 0.275, 0.275, 0.14, lean.clone().multiply(xf(0, h - 0.08, 0, Math.PI / 2)), col, 12);
    }
    b.box('plain', 0.8, 0.14, 1.3, xf(x, y, z + 0.8), 0x4b4232);
    solid(x, z, 0.25, h);
  }
  // Hunter's campfire clearing.
  {
    const x = 112, z = -22, y = heightAt(x, z);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; b.add('stone', rockGeo, xf(x + Math.cos(a) * 0.75, y + 0.08, z + Math.sin(a) * 0.75, 0, a, 0, 0.22), 0x77746c); }
    for (let k = 0; k < 4; k++) b.cyl('wood', 0.07, 0.09, 1.1, xf(x, y + 0.2, z, 0, k * 0.8, 1.3), 0x2e2218, 7);
    for (let k = 0; k < 5; k++) b.cyl('glow', 0, 0.11 + q() * 0.07, 0.35 + q() * 0.35, xf(x + (q() - 0.5) * 0.4, y + 0.35, z + (q() - 0.5) * 0.4), k % 2 ? 0xff7a1e : 0xffb640, 5);
    lamps.push({ x, y: y + 0.8, z, color: 0xff8a32, power: 3 });
    solid(x, z, 0.8, 0.3);
    for (const a of [0.5, 2.6, 4.3]) {
      const px = x + Math.cos(a) * 2.4, pz = z + Math.sin(a) * 2.4, rot = -a + Math.PI / 2, py = heightAt(px, pz);
      b.cyl('wood', 0.25, 0.25, 1.8, xf(px, py + 0.2, pz, 0, rot).multiply(xf(0, 0, 0, 0, 0, Math.PI / 2)), 0x5a4330, 10);
      colliders.push({ type: 'box', x: px, z: pz, hw: 0.9, hd: 0.25, rot, y0: py - 0.2, y1: py + 0.45 });
      for (const s of [-0.45, 0.45]) ctx.seats.push({ x: px + Math.cos(rot) * s, z: pz - Math.sin(rot) * s, floor: py, top: 0.44, turn: Math.atan2(x - px, z - pz) });
    }
    const tx = x - 4.5, tz = z - 3.5, ty = heightAt(tx, tz); // hide tent
    for (const s of [-1, 1]) b.box('plain', 0.06, 2, 2.4, xf(tx + s * 0.65, ty + 0.75, tz, 0, 0, s * 0.72), 0x6a5a42);
    beam('wood', tx, ty + 1.52, tz - 1.4, tx, ty + 1.52, tz + 1.4, 0.08, 0.08, 0x4a3a29);
    solid(tx, tz, 1.2, 1.5);
  }
  // Standing stones.
  for (let k = 0; k < 10; k++) {
    const altar = k === 9, a = (k / 9) * TAU + 0.2, x = 70 + (altar ? 0 : Math.cos(a) * 7.5), z = 70 + (altar ? 0 : Math.sin(a) * 7.5), y = heightAt(x, z);
    const h = altar ? 0.7 : 2.1 + q() * 1.5, w = altar ? 2.2 : 0.8 + q() * 0.4, d = altar ? 1.2 : 0.45 + q() * 0.25, fallen = k === 4;
    const g = new THREE.BoxGeometry(w, h, d, 2, 3, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i), m = (altar ? 0.9 : 1 - 0.35 * smooth(0, h / 2, py)) * (0.85 + 0.3 * noise(px * 3 + k * 7 + pz * 5, py * 2.3 + k));
      p.setXYZ(i, px * m, py, pz * m);
    }
    g.computeVertexNormals();
    b.add('stone', g, xf(x, y + (fallen ? d * 0.3 : h / 2 - 0.25), z, fallen ? Math.PI / 2 : (q() - 0.5) * 0.18, Math.PI / 2 - a, (q() - 0.5) * 0.18), k % 2 ? 0x6d7066 : 0x595c55);
    if (!fallen) solid(x, z, w * 0.5, h - 0.25);
    if (altar) b.box('plain', 0.7, 0.02, 0.4, xf(x + 0.2, y + h - 0.22, z), 0x3a1410);
  }

  const meshes = field.build(scene);
  scene.add(b.build());
  const cropMesh = new THREE.Mesh(crops.build(), veg);
  cropMesh.receiveShadow = true;
  scene.add(cropMesh);
  const grassCells = [];
  for (const [key, mesh] of meshes) if (key[0] === 'g') {
    const [, i, j] = key.split('_').map(Number);
    mesh.visible = false;
    grassCells.push({ mesh, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL });
  }

  // ------------------------------------------------ fireflies and leaves
  const w = rng(7400), flies = [], leaves = [];
  while (flies.length < 700 * K) {
    const lake = w() < 0.25, a = w() * TAU, d = lake ? LAKE.r + w() * 9 - 4 : 58 + w() * 90;
    const x = (lake ? LAKE.x : 0) + Math.cos(a) * d, z = (lake ? LAKE.z : 0) + Math.sin(a) * d;
    if (roadDist(x, z) < 3 || onCliff(x, z)) continue;
    const y = Math.max(heightAt(x, z), -1.6);
    if (y < 40) flies.push([x, y + 0.5 + w() * 1.4, z, w()]);
  }
  const leafy = treeSpots.filter((t) => t.leafy && Math.hypot(t.x, t.z) < 120);
  for (let i = 0; i < 420 * K && leafy.length; i++) {
    const t = leafy[Math.floor(w() * leafy.length)];
    leaves.push([t.x + (w() - 0.5) * 5, t.y + t.s * (5.5 + w() * 2), t.z + (w() - 0.5) * 5, w()]);
  }
  const fireflies = drifters(flies, time, false), falling = drifters(leaves, time, true);
  fireflies.visible = false;
  scene.add(fireflies, falling);

  return {
    update(dt, t, playerPos) {
      time.value = t;
      const reach = 46 + CELL * 0.71;
      for (let i = 0; i < grassCells.length; i++) {
        const c = grassCells[i], dx = c.x - playerPos.x, dz = c.z - playerPos.z;
        c.mesh.visible = dx * dx + dz * dz < reach * reach;
      }
    },
    setNight(k) {
      fireflies.visible = k > 0.25;
      fireflies.material.uniforms.uLight.value = smooth(0.25, 0.8, k);
      falling.material.uniforms.uLight.value = 1 - 0.85 * k;
    },
  };
}
