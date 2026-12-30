// Forest, undergrowth, village props, fireflies, butterflies and falling leaves.
// Real trees stand near the player and flat cards further out. Undergrowth is grown cell by cell as the player walks.
import * as THREE from '/vendor/three/three.module.js';
import { heightAt, isClear, roadDist, waterDist, rng, noise, clamp, smooth, LOTS, ROADS, ROAD_HALF, SQUARE_R, VILLAGE_R, PLAY_R, FALLS, LAKE, TRAILS, CASTLE, WINDMILL, MEADOW, SWAMP, LOOKOUT } from './layout.js';
import { MATERIALS, Batch, xf } from './kit.js';
import { RICH } from './pbr.js';
import { surface } from './surfaces.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- atlas (4 x 5 tiles of 256 px)
const T = { spruce: 0, pine: 1, oak: 2, birchLeaf: 3, bark: 4, birchBark: 5, farFir: 6, farOak: 7, grass: 8, fern: 9, daisy: 10, bell: 11, reed: 12, farPine: 13, farDead: 14, poppy: 15, cornflower: 16 };
const ROWS = 5;

function makeAtlas() {
  const S = 256, c = document.createElement('canvas');
  c.width = S * 4; c.height = S * ROWS;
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
  flowers(T.daisy, ['#fbf8ee', '#ffd93a', '#fbf8ee'], '#e8a020');
  flowers(T.bell, ['#f788bf', '#e8559a', '#f9b4d6'], '#ffe89a');
  flowers(T.poppy, ['#ee2f22', '#f8553a', '#ff8a2a'], '#3a1a18');
  flowers(T.cornflower, ['#3d6cf0', '#7a9bff', '#9a6af0'], '#fff0a0');
  tile(T.farPine, () => {
    line(128, 252, 128, 40, 8, '#8a6a52');
    for (let i = 0; i < 22; i++) {
      const y = 18 + (i / 22) * 112, l = (20 + (i / 22) * 62) * (0.6 + r() * 0.5) * (i % 2 ? 1 : -1), x = 128 + l;
      line(128, y + 14, x, y, 4, '#7a5a48');
      for (let k = 0; k < 60; k++) { const a = r() * TAU, d = 10 + r() * 16; line(x, y, x + Math.cos(a) * d * 1.4, y + Math.sin(a) * d * 0.8, 3.5, grey(125 + r() * 110, 8)); }
    }
  });
  tile(T.farDead, () => {
    const limb = (x, y, a, l, w) => {
      const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
      line(x, y, ex, ey, w, '#8a8078');
      if (w > 3) for (let k = 0; k < 3; k++) limb(ex, ey, a + (r() - 0.5) * 1.7, l * (0.55 + r() * 0.25), w * 0.6);
    };
    limb(128, 254, -Math.PI / 2, 95, 15);
  });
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
    this.u.push((tileId % 4 + 0.01 + s * 0.98) / 4, (Math.floor(tileId / 4) + 0.01 + t * 0.98) / ROWS);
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
          G.vert(p, outward(0, y - 1.2, 0, 0.5)(p), T.spruce, j / 2, s, j === 0 ? 0x2c4a2a : 0x4c7f46, j * 0.35);
        }
        for (let j = 0; j < 2; j++) { const q = base + j * 2; G.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
    }
    clump(G, r, T.pine, V(lean.x, h - 0.2, lean.z), 0.45, () => V(0, 1, 0), 0x4c7f46, 0.8);
  } else {
    const n = 15;
    for (let i = 0; i < n; i++) {
      const f = i / n, y = h * (0.55 + f * 0.45), a = i * 2.4 + r(), l = spread * (1 - f * 0.6) * (0.5 + r() * 0.6);
      const end = V(Math.cos(a) * l, y + (r() - 0.3), Math.sin(a) * l);
      G.tube(V(0, y - 0.6, 0), end, 0.08, 0.02, 4, 0x7a5540, T.bark, 0.1, 0.5);
      clump(G, r, T.pine, end, 0.85 + r() * 0.5, outward(0, y - 1.5, 0, 0.5), i % 3 ? 0x578548 : 0x456f3e, 0.7);
    }
    clump(G, r, T.pine, V(lean.x, h, lean.z), 1, outward(0, h - 2, 0), 0x5c8a4c, 0.9);
  }
  return G.build();
}

function broadleaf(seed, h, crown, birch, leaves) {
  const G = new Geo(), r = rng(seed);
  const bark = birch ? 0xd8d6cc : 0x6b5a48, tileId = birch ? T.birchBark : T.bark, leafTile = birch ? T.birchLeaf : T.oak;
  const fork = V((r() - 0.5) * 0.5, h * (birch ? 0.55 : 0.34), (r() - 0.5) * 0.5), top = V((r() - 0.5), h * 0.82, (r() - 0.5));
  G.tube(V(0, -0.5, 0), fork, birch ? 0.2 : 0.48, birch ? 0.14 : 0.3, 8, bark, tileId, 0, 0.1);
  G.tube(fork, top, birch ? 0.14 : 0.3, 0.04, 6, bark, tileId, 0.1, 0.6);
  const cy = h * 0.68, nrm = outward(0, cy - 1, 0, 0.3), greens = leaves || (birch ? [0x94b84a, 0xa9c653, 0x7fa543] : [0x5c8f38, 0x74a23c, 0x4a7c32]);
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

/** Flat stand-in for a tree, 1 x 1 m, stretched to size by each instance. */
function farTree(tileId) {
  const G = new Geo();
  for (let k = 0; k < 3; k++) G.upright(tileId, 0, -0.05, 0, 1, 1.05, k * Math.PI / 3, 0xffffff, 0.03, outward(0, 0.45, 0, 1.3));
  return G.build();
}

// ---------------------------------------------------------------- materials
/** fade [mode, from, to] in meters: 'shrink' sinks plants into the ground, 'near' and 'far' dissolve real trees into cards. */
function vegMaterial(map, time, fade) {
  const [mode, from, to] = fade || [], dissolve = mode === 'near' || mode === 'far';
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'attribute float aSway;\nuniform float uTime;\nvarying float vShow;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 wo = vec3(0.0);
      #ifdef USE_INSTANCING
        wo = instanceMatrix[3].xyz;
      #endif
      float ph = wo.x * 0.13 + wo.z * 0.17;
      float gust = 0.6 + 0.4 * sin(uTime * 0.37 + ph * 0.3);
      transformed.x += (sin(uTime * 1.3 + ph) * 0.10 + sin(uTime * 3.7 + ph + position.y * 2.0) * 0.025) * aSway * gust;
      transformed.z += cos(uTime * 1.1 + ph * 1.4 + position.x) * 0.07 * aSway * gust;
      ${fade ? `float seen = smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, distance(wo.xz, cameraPosition.xz)); vShow = seen;` : ''}
      ${mode === 'shrink' ? 'transformed *= 1.0 - seen;' : mode === 'far' ? 'transformed *= step(0.001, seen);' : mode === 'near' ? 'transformed *= step(seen, 0.999);' : ''}`);
    if (dissolve) sh.fragmentShader = 'varying float vShow;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      if (vShow ${mode === 'near' ? '>' : '<='} fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
    // Both faces of a card keep the bent normal, for soft shading.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    if (!RICH) return;
    // High: ridges on trunks and limbs. Only the bark square of the atlas reads the extra picture.
    sh.uniforms.uBark = { value: surface('bark') };
    sh.fragmentShader = 'uniform sampler2D uBark;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec2 bUv = vMapUv * vec2(4.0, ${ROWS}.0), bAt = floor(bUv), bx = dFdx(bUv), by = dFdy(bUv);
      vec3 qx = dFdx(-vViewPosition), qy = dFdy(-vViewPosition);
      if (bAt.x == ${T.bark % 4}.0 && bAt.y == ${Math.floor(T.bark / 4)}.0) {
        vec2 rep = vec2(2.0, 3.0) / 0.98; bUv -= bAt + 0.01; // the square has a 1% rim
        vec3 bk = textureGrad(uBark, bUv * rep, bx * rep, by * rep).rgb;
        vec3 px = cross(qy, normal), py = cross(normal, qx), bt = px * bx.x + py * by.x, bb = px * bx.y + py * by.y;
        float bs = max(dot(bt, bt), dot(bb, bb));
        if (bs > 0.0) normal = normalize(normal - ((bk.r - 0.5) * bt + (bk.g - 0.5) * bb) * inversesqrt(bs) * 2.6);
        diffuseColor.rgb *= 0.5 + 0.72 * bk.b; roughnessFactor = 0.98 - 0.14 * bk.b;
      }`);
  };
  m.customProgramCacheKey = () => 'veg' + (fade || '');
  return m;
}

const MOTES = { // how each kind moves, its size, and how it is drawn
  fly: {
    size: '110.0', max: '16.0',
    move: 'float a = aPhase * 60.0; p.x += sin(uTime * 0.31 + a) * 1.4; p.z += cos(uTime * 0.27 + a * 1.7) * 1.4; p.y += sin(uTime * 0.6 + a * 0.3) * 0.45; vA = pow(max(0.0, sin(uTime * 1.3 + a * 5.0)), 2.0) * 0.9 + 0.1;',
    draw: 'float d = 1.0 - smoothstep(0.0, 0.5, length(q)); gl_FragColor = vec4(vCol, d * d * vA * uLight);',
  },
  leaf: {
    size: '80.0', max: '14.0',
    move: 'float f = fract(uTime * 0.07 + aPhase); p.y -= f * 6.0; p.x += sin(uTime * 1.4 + aPhase * 40.0) * 0.7 + f * 2.0; p.z += cos(uTime * 1.1 + aPhase * 23.0) * 0.6; vA = smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.9, 1.0, f));',
    draw: 'q = mat2(cos(vP), -sin(vP), sin(vP), cos(vP)) * q; if (length(q * vec2(1.0, 2.1)) > 0.45) discard; gl_FragColor = vec4(vCol * uLight, vA);',
  },
  butterfly: {
    size: '150.0', max: '24.0',
    move: 'float a = aPhase * 60.0; p.x += sin(uTime * 0.5 + a) * 2.2 + sin(uTime * 1.7 + a * 2.0) * 0.4; p.z += cos(uTime * 0.43 + a * 1.7) * 2.2; p.y += sin(uTime * 2.3 + a) * 0.25 + sin(uTime * 0.7 + a * 3.0) * 0.4; vA = 1.0;',
    draw: `q.x /= 0.3 + 0.7 * abs(sin(vP * 6.0));
          float up = length(vec2(abs(q.x) - 0.24, q.y + 0.1)) - 0.21, low = length(vec2(abs(q.x) - 0.16, q.y - 0.18)) - 0.13, wing = min(up, low);
          if (wing > 0.0 && (abs(q.x) > 0.035 || abs(q.y) > 0.25)) discard;
          gl_FragColor = vec4(abs(q.x) < 0.035 ? vec3(0.03) : vCol * (wing > -0.045 ? 0.25 : 1.0), 1.0);`,
  },
};
/** Small sprites, all moved in the shader. Seven numbers each: x, y, z, phase, r, g, b. */
class Motes {
  constructor(scene, kind, cap, time) {
    this.cap = cap; this.data = new Float32Array(cap * 7);
    const g = new THREE.BufferGeometry(), k = MOTES[kind];
    this.buffer = new THREE.InterleavedBuffer(this.data, 7);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buffer, 3, 0));
    g.setAttribute('aPhase', new THREE.InterleavedBufferAttribute(this.buffer, 1, 3));
    g.setAttribute('aCol', new THREE.InterleavedBufferAttribute(this.buffer, 3, 4));
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: 1 } }]);
    uniforms.uTime = time;
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: false, blending: kind === 'fly' ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float aPhase; attribute vec3 aCol; uniform float uTime; varying float vA; varying float vP; varying vec3 vCol;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position; vCol = aCol; vP = aPhase * 30.0 + uTime * 2.0; ${k.move}
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(${k.size} / max(0.1, -mvPosition.z), 1.0, ${k.max});
        #include <fog_vertex>
      }`,
      fragmentShader: `uniform float uLight; varying float vA; varying float vP; varying vec3 vCol;
      #include <fog_pars_fragment>
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        ${k.draw}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.n = 0;
  }
  begin() { this.n = 0; }
  add(d) {
    const k = Math.min(d.length / 7, this.cap - this.n);
    this.data.set(k * 7 < d.length ? d.subarray(0, k * 7) : d, this.n * 7); this.n += k;
  }
  finish() {
    this.mesh.geometry.setDrawRange(0, this.n);
    this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.n * 7); this.buffer.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- placement helpers
const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const slopeAt = (x, z) => Math.hypot(heightAt(x + 1.5, z) - heightAt(x - 1.5, z), heightAt(x, z + 1.5) - heightAt(x, z - 1.5)) / 3;
/** The cliff face, and the bed of the stream above it. */
const onCliff = (x, z) => z < -112 && Math.abs(x - FALLS.x) < (z > -127 ? 66 : 7.6);
const inView = (x, z, pad) => segDist(x, z, -21, -92, FALLS.x, FALLS.z) < 6 + pad || segDist(x, z, 0, 0, FALLS.x, FALLS.z) < 4 + pad || (z < -108 && Math.abs(x - FALLS.x) < 10);

/** One draw call for every copy of a plant near the player. Refilled as the player moves. */
class Pool {
  constructor(scene, geo, mat, cap, shadow = false) {
    const mesh = this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = shadow;
    // Copies added before shadowEnd() are the ones close enough to cast a shadow.
    mesh.onBeforeShadow = () => { mesh.count = this.shadows; };
    mesh.onAfterShadow = () => { mesh.count = this.n; };
    this.cap = cap; this.n = this.shadows = 0;
    scene.add(mesh);
  }
  begin() { this.n = 0; }
  shadowEnd() { this.shadows = this.n; }
  /** Copy k plants out of packed matrices (16 numbers each) and colors (3 each), starting at plant i. */
  add(m, c, i, k) {
    k = Math.min(k, this.cap - this.n);
    if (k <= 0) return;
    this.mesh.instanceMatrix.array.set(m.subarray(i * 16, (i + k) * 16), this.n * 16);
    this.mesh.instanceColor.array.set(c.subarray(i * 3, (i + k) * 3), this.n * 3);
    this.n += k;
  }
  finish() {
    const { mesh, n } = this;
    mesh.count = n; mesh.visible = n > 0;
    for (const [a, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
  }
}
/** Packed matrices and colors, collected one plant at a time. */
class Patch {
  constructor() { this.m = []; this.c = []; }
  put(x, y, z, ry, sx, sy, col) {
    const c = Math.cos(ry) * sx, s = Math.sin(ry) * sx;
    this.m.push(c, 0, -s, 0, 0, sy, 0, 0, s, 0, c, 0, x, y, z, 1); this.c.push(col[0], col[1], col[2]);
  }
  pack() { this.m = new Float32Array(this.m); this.c = new Float32Array(this.c); this.n = this.c.length / 3; return this; }
}
/** Undergrowth in square cells. A cell is grown the first time the player comes near it, always the same way. */
class Carpet {
  constructor(reach, pools, motes, grow) {
    this.reach = reach; this.pools = pools; this.motes = motes; this.grow = grow;
    this.cells = new Map(); this.queue = []; this.dirty = false;
  }
  /** Find the cells around (x, z); grow the missing ones now, or a few per frame. */
  scan(x, z, now) {
    const S = Carpet.SIZE, R = this.reach + S * 0.71, ahead = now ? R : R + 14, i0 = Math.floor(x / S), j0 = Math.floor(z / S), k = Math.ceil(ahead / S) + 1;
    this.queue.length = 0;
    for (const [id, c] of this.cells) if (Math.hypot(c.x - x, c.z - z) > R * 2.5) this.cells.delete(id);
    for (let i = i0 - k; i <= i0 + k; i++) for (let j = j0 - k; j <= j0 + k; j++) {
      const cx = (i + 0.5) * S, cz = (j + 0.5) * S, d = Math.hypot(cx - x, cz - z);
      if (d > ahead || Math.hypot(cx, cz) > PLAY_R + 45 || this.cells.has(i + ',' + j)) continue;
      this.queue.push({ i, j, x: cx, z: cz, d });
    }
    this.queue.sort((a, b) => b.d - a.d);
    if (now) while (this.queue.length) this.step();
  }
  step() {
    const c = this.queue.pop();
    if (!c) return;
    const sets = {}, motes = {};
    this.grow(c, rng(Math.imul(c.i, 73856093) ^ Math.imul(c.j, 19349663) ^ 5200),
      (key, ...a) => (sets[key] ||= new Patch()).put(...a), (key, ...a) => (motes[key] ||= []).push(...a));
    for (const key in sets) sets[key].pack();
    for (const key in motes) motes[key] = new Float32Array(motes[key]);
    this.cells.set(c.i + ',' + c.j, { x: c.x, z: c.z, sets, motes });
    if (!this.queue.length) this.dirty = true;
  }
  fill(x, z) {
    this.dirty = false;
    const all = [...Object.values(this.pools), ...Object.values(this.motes)], R = this.reach + Carpet.SIZE * 0.71;
    for (const p of all) p.begin();
    for (const c of this.cells.values()) {
      if (Math.hypot(c.x - x, c.z - z) > R) continue;
      for (const key in c.sets) this.pools[key].add(c.sets[key].m, c.sets[key].c, 0, c.sets[key].n);
      for (const key in c.motes) this.motes[key].add(c.motes[key]);
    }
    for (const p of all) p.finish();
  }
}
Carpet.SIZE = 16;
const tint = (r, v = 0.25) => { const l = 1 - v / 2 + r() * v, w = (r() - 0.5) * v * 0.7; return [l + w, l, l - w]; };

export function build(ctx) {
  const { scene, colliders, lamps } = ctx;
  const low = ctx.quality === 'low', K = low ? 0.5 : 1;
  const atlas = makeAtlas(), time = { value: 0 };
  const veg = vegMaterial(atlas, time);
  const REACH = low ? 48 : 76, SHADOW = low ? 40 : 58, GRASS = low ? 34 : 46, FLORA = low ? 46 : 70; // how far each kind is drawn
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

  // ------------------------------------------------ regions, each 0..1
  const near = (p, x, z) => Math.hypot(x - p.x, z - p.z);
  const BLOSSOM = { x: -118, z: 152 }, AUTUMN = { x: 215, z: 22 };
  const meadowAt = (x, z) => 1 - smooth(MEADOW.r * 0.72, MEADOW.r * 1.3, near(MEADOW, x, z));
  const swampAt = (x, z) => 1 - smooth(SWAMP.r, SWAMP.r * 1.7, near(SWAMP, x, z));
  const gladeAt = (x, z) => smooth(0.6, 0.68, noise(x * 0.021 + 77, z * 0.021 + 13)) * smooth(88, 112, Math.hypot(x, z)) * (1 - swampAt(x, z));
  /** Room kept for the windmill, the swamp hut, the lookout and the benches. */
  const reserved = (x, z) => near(WINDMILL, x, z) < 34 || near(SWAMP, x, z) < 30 || near(LOOKOUT, x, z) < 13 || near(CASTLE, x, z) < CASTLE.r + 3
    || Math.hypot(x - 36, z - 86) < 7 || Math.hypot(x + 30, z + 85) < 5;

  // ------------------------------------------------ forest
  const r = rng(4101);
  const pink = [0xf59cc0, 0xffc4da, 0xfbe4ec], pale = [0xfff0f4, 0xfbd3e2, 0xffffff], gold = [0xe8a024, 0xf2bf38, 0xd9791e], red = [0xd2481e, 0xe87224, 0xb8321c];
  // Geometry, trunk radius, then the far card: tile, width, height, color. Leaf colors for the leaves that fall.
  const kinds = [
    [conifer(11, 13, 3.6, false), 0.3, T.farFir, 7, 13.4, 0x4c7f46], [conifer(12, 16, 3.9, false), 0.32, T.farFir, 7.6, 16.4, 0x487a44], [conifer(13, 10, 3, false), 0.27, T.farFir, 6, 10.4, 0x528548],
    [conifer(21, 13, 3.4, true), 0.25, T.farPine, 8, 14, 0x578548], [conifer(22, 15, 3, true), 0.25, T.farPine, 7.5, 16, 0x578548],
    [broadleaf(31, 10.5, 4.8, false), 0.48, T.farOak, 11, 11.5, 0x669638, [0.3, 0.26, 0.05]], [broadleaf(32, 12, 4.4, false), 0.48, T.farOak, 10.5, 13, 0x629238, [0.26, 0.28, 0.05]],
    [broadleaf(41, 9.5, 3.4, true), 0.2, T.farOak, 6, 10.5, 0x9abb4c, [0.5, 0.44, 0.07]], [broadleaf(42, 11, 3.2, true), 0.2, T.farOak, 6, 12, 0x9abb4c, [0.5, 0.44, 0.07]],
    [deadTree(51, 8), 0.4, T.farDead, 7, 8, 0x8a8078], [deadTree(52, 10), 0.4, T.farDead, 8, 10, 0x8a8078],
    [broadleaf(61, 8.5, 4.6, false, pink), 0.4, T.farOak, 10, 9.4, 0xf8b0cc, [0.95, 0.48, 0.66]], [broadleaf(62, 9.5, 4.4, false, pale), 0.4, T.farOak, 10, 10.4, 0xfce0ea, [0.95, 0.75, 0.82]],
    [broadleaf(63, 11, 4.7, false, gold), 0.45, T.farOak, 10.8, 12, 0xe89c28, [0.8, 0.36, 0.03]], [broadleaf(64, 11.5, 4.4, false, red), 0.45, T.farOak, 10.4, 12.4, 0xd4501e, [0.65, 0.12, 0.02]],
  ];
  const trees = [], treePatch = new Patch(), cards = new Map();
  const PITCH = 5.7, EDGE = 372, treeFar = ctx.staged ? 150 : EDGE;
  for (let gz = -EDGE; gz <= EDGE; gz += PITCH) for (let gx = -EDGE; gx <= EDGE; gx += PITCH) {
    const v = [r(), r(), r(), r(), r(), r(), r(), r(), r()], shade = tint(r, 0.28); // always the same count, so skipping a tree never moves another
    const x = gx + (v[0] - 0.5) * 3.4, z = gz + (v[1] - 0.5) * 3.4, d = Math.hypot(x, z);
    if (d < 58 || d > treeFar) continue;
    const meadow = meadowAt(x, z), swamp = swampAt(x, z), north = smooth(-70, -140, z), glade = gladeAt(x, z);
    const thick = d < 112 ? (0.15 + 0.85 * smooth(60, 95, d)) : 1;
    if (v[2] > thick * (0.35 + noise(x * 0.05 + 3, z * 0.05 + 8)) * (0.72 + north * 0.2) * (1 - 0.9 * meadow) * (1 - 0.6 * swamp) * (1 - 0.92 * glade)) continue;
    if (reserved(x, z) || onCliff(x, z) || inView(x, z, 3) || !free(x, z, 2) || !isClear(x, z, 2.2)) continue;
    const y = heightAt(x, z);
    if (y > 100 || v[3] < smooth(0.6, 1.25, slopeAt(x, z))) continue;
    const blossom = 1 - smooth(48, 78, near(BLOSSOM, x, z)), autumn = 1 - smooth(50, 84, near(AUTUMN, x, z));
    const species = noise(x * 0.025 + 20, z * 0.025 + 31) + (v[4] - 0.5) * 0.25 + smooth(0, 40, y) * 0.2 + north * 0.3;
    let k = species > 0.62 ? Math.floor(v[5] * 3) : species > 0.52 ? 3 + Math.floor(v[5] * 2) : species > 0.36 ? 5 + Math.floor(v[5] * 2) : 7 + Math.floor(v[5] * 2);
    if (v[6] < Math.max(blossom * 0.9, d < 125 ? 0.05 : 0)) k = 11 + Math.floor(v[5] * 2);
    else if (v[6] < autumn * 0.92) k = 13 + Math.floor(v[5] * 2);
    if (v[7] < 0.02 + swamp * 0.4 || (Math.hypot(x - 70, z - 70) < 20 && v[7] < 0.5)) k = 9 + Math.floor(v[5] * 2);
    const s = (0.75 + v[7] * 0.5) * (1 + north * 0.15), sy = s * (0.9 + v[8] * 0.2), turn = v[3] * 40, [, trunk, tileId, w, h, hue, leaf] = kinds[k];
    _col.set(hue);
    if (k > 10) for (let i = 0; i < 3; i++) shade[i] *= k > 12 ? 1.2 : 1.45; // blossom and autumn leaves glow a little
    if (!low || d < PLAY_R || v[8] < 0.6) {
      if (!cards.has(tileId)) cards.set(tileId, new Patch());
      cards.get(tileId).put(x, y - 0.1, z, turn, s * w, sy * h, [_col.r * shade[0], _col.g * shade[1], _col.b * shade[2]]);
    }
    if (d > PLAY_R + 60) continue;
    trees.push({ x, y, z, s, k, i: treePatch.c.length / 3, leaf, phase: v[8] });
    treePatch.put(x, y - 0.1, z, turn, s, sy, shade);
    if (d < PLAY_R + 4) solid(x, z, trunk * s, 4);
  }
  treePatch.pack();
  const fadeTo = [REACH - 12, REACH], treeMat = vegMaterial(atlas, time, ['near', ...fadeTo]), cardMat = vegMaterial(atlas, time, ['far', ...fadeTo]);
  const treePools = kinds.map(([geo]) => new Pool(scene, geo, treeMat, 420, true));
  for (const [tileId, patch] of cards) {
    patch.pack();
    const pool = new Pool(scene, farTree(tileId), cardMat, patch.n);
    pool.add(patch.m, patch.c, 0, patch.n); pool.finish();
  }

  // ------------------------------------------------ undergrowth
  const cross = (tileId, w, h, n, col, sway) => { const G = new Geo(); for (let k = 0; k < n; k++) G.upright(tileId, 0, -0.03, 0, w, h, (k / n) * Math.PI, col, sway); return G.build(); };
  const reedGeo = cross(T.reed, 0.9, 1.6, 3, 0xa9b060, 0.9);
  const fernGeo = (() => {
    const G = new Geo(), q = rng(61);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + q() * 0.5, dx = Math.cos(a), dz = Math.sin(a), l = 0.7 + q() * 0.45;
      G.card(T.fern, (s, t) => { const u = 1 - t, w = (s - 0.5) * l * 0.6; return V(dx * u * l - dz * w, Math.sin(u * 2.3) * l * 0.55, dz * u * l + dx * w); }, () => V(dx * 0.4, 1, dz * 0.4).normalize(), 0x74a848, (s, t) => (1 - t) * 0.3, 3);
    }
    return G.build();
  })();
  const bushGeo = [71, 72].map((seed, i) => {
    const G = new Geo(), q = rng(seed);
    for (let k = 0; k < 7; k++) clump(G, q, T.oak, V((q() - 0.5) * 1.3, 0.35 + q() * 0.6, (q() - 0.5) * 1.3), 0.45 + q() * 0.2, outward(0, 0.1, 0, 0.3), k % 2 ? 0x558a36 : i && k > 3 ? 0xf08cb4 : 0x6a9c3e, 0.25);
    return G.build();
  });
  const rockGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.65 + noise(x * 2.3 + y * 3.1 + 9, z * 2.7 - y * 1.9 + 4) * 0.7;
      p.setXYZ(i, x * k, y * k * 0.7, z * k);
      const moss = smooth(0.25, 0.85, y + noise(x * 4, z * 4) * 0.4 - 0.2);
      _col.set(0x9a968c).lerp(new THREE.Color(0x628236), moss); col.push(_col.r, _col.g, _col.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  })();
  const rockMat = RICH ? new THREE.MeshStandardMaterial({ ...surface('rock'), vertexColors: true, flatShading: true }) : new THREE.MeshStandardMaterial({ map: MATERIALS.plaster.map, bumpMap: MATERIALS.plaster.map, bumpScale: 3, vertexColors: true, flatShading: true, roughness: 0.95 });
  const nearLot = (x, z) => LOTS.some((l) => Math.hypot(x - l.x, z - l.z) < Math.hypot(l.w, l.d) / 2 + 3);
  const u = rng(5200), wild = ctx.staged ? 120 : PLAY_R + 10;
  const scatter = (count, rMin, rMax, margin, fn) => {
    for (let n = 0, tries = 0; n < count && tries < count * 8; tries++) {
      const a = u() * TAU, d = Math.sqrt(rMin * rMin + u() * (rMax * rMax - rMin * rMin)), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!isClear(x, z, margin) || onCliff(x, z) || !free(x, z) || reserved(x, z)) continue;
      const y = heightAt(x, z);
      if (y > 60 || fn(x, y, z, d) === false) continue;
      n++;
    }
  };
  const boulders = [], boulderPatch = new Patch();
  scatter(430, 56, PLAY_R + 10, 2.4, (x, y, z, d) => {
    const s = 0.62 + u() * u() * 1.9, turn = u() * TAU, flat = 0.7 + u() * 0.6, shade = tint(u, 0.3);
    if (inView(x, z, 0) || (s > 1 && d < VILLAGE_R + 8)) return false;
    boulders.push({ x, z, i: boulders.length });
    boulderPatch.put(x, y + s * 0.15, z, turn, s, s * flat, shade);
    if (d < PLAY_R + 4) solid(x, z, s * 0.85, s * 0.75);
  });
  boulderPatch.pack();
  const boulderPool = new Pool(scene, rockGeo, rockMat, 260, true);
  scatter(120, 60, 270, 2.5, (x, y, z, d) => { // fallen logs and stumps
    if (inView(x, z, 2) || slopeAt(x, z) > 0.5) return false;
    const log = u() < 0.55, a = u() * TAU, l = 2 + u() * 3, thick = u();
    if (log) {
      const rad = 0.18 + thick * 0.18, ex = x + Math.cos(a) * l, ez = z + Math.sin(a) * l, ey = heightAt(ex, ez);
      if (!isClear(ex, ez, 1)) return false;
      if (d > wild) return true;
      const len = Math.hypot(l, ey - y), mid = xf((x + ex) / 2, (y + ey) / 2 + rad * 0.7, (z + ez) / 2, 0, -a, Math.atan2(ey - y, l));
      b.cyl('wood', rad * 0.85, rad, len, mid.clone().multiply(xf(0, 0, 0, 0, 0, -Math.PI / 2)), 0x5d4a35, 9);
      b.box('plain', len * 0.7, 0.05, rad * 1.1, mid.clone().multiply(xf(0, rad * 0.9, 0)), 0x4f7030);
      colliders.push({ type: 'box', x: (x + ex) / 2, z: (z + ez) / 2, hw: l / 2, hd: rad, rot: -a, y0: Math.min(y, ey) - 0.2, y1: (y + ey) / 2 + rad * 1.6 });
    } else if (d <= wild) {
      const rad = 0.25 + thick * 0.2;
      b.cyl('wood', rad, rad * 1.35, 0.7, xf(x, y + 0.2, z), 0x55422f, 9);
      b.cyl('plain', rad * 0.95, rad * 0.95, 0.02, xf(x, y + 0.56, z), 0x9a7c52, 9);
      solid(x, z, rad, 0.55);
    }
    return true;
  });
  scatter(90 * K, 58, 125, 1, (x, y, z) => { // mushroom clusters
    const red = u() < 0.45;
    for (let k = 0; k < 4; k++) {
      const px = x + (u() - 0.5) * 0.6, pz = z + (u() - 0.5) * 0.6, py = heightAt(px, pz), s = 0.5 + u();
      b.cyl('plain', 0.018 * s, 0.025 * s, 0.12 * s, xf(px, py + 0.05 * s, pz), 0xe8dcc0, 5);
      b.cyl('plain', 0.012 * s, 0.07 * s, 0.055 * s, xf(px, py + 0.13 * s, pz), red ? 0xc22f22 : 0xa87a4a, 7);
    }
  });

  // Small plants, grown around the player: a dense short-range carpet and a sparse wider one.
  const S = Carpet.SIZE, AREA = S * S;
  const sprinkle = (cell, w, count, fn) => { for (let n = 0; n < count; n++) fn((cell.i + w()) * S, (cell.j + w()) * S); };
  const grassMat = vegMaterial(atlas, time, ['shrink', GRASS - 9, GRASS]), floraMat = vegMaterial(atlas, time, ['shrink', FLORA - 12, FLORA]);
  const lawn = new Carpet(GRASS, {
    grass: new Pool(scene, cross(T.grass, 0.85, 0.5, 2, 0x7fae3e, 0.6), grassMat, low ? 6000 : 16000),
    tall: new Pool(scene, cross(T.grass, 0.7, 0.78, 2, 0xa8b04a, 0.8), grassMat, low ? 4500 : 13000),
    fern: new Pool(scene, fernGeo, grassMat, low ? 450 : 1100),
    pebble: new Pool(scene, rockGeo, rockMat, 260),
  }, {}, (cell, w, put) => {
    const wet = swampAt(cell.x, cell.z), damp = (c) => [c[0] * (1 - 0.5 * wet), c[1] * (1 - 0.25 * wet), c[2] * (1 - 0.35 * wet)];
    sprinkle(cell, w, AREA * (low ? 0.6 : 1.4), (x, z) => {
      const d = Math.hypot(x, z), village = d < VILLAGE_R;
      if (village && !((d > 46 || nearLot(x, z)) && w() < 0.5)) return;
      if ((noise(x * 0.11, z * 0.11) < 0.28 && w() < 0.8) || !isClear(x, z, village ? 0.3 : 0) || onCliff(x, z)) return;
      const y = heightAt(x, z);
      if (y > 70) return;
      const meadow = meadowAt(x, z), tall = !village && noise(x * 0.04 + 50, z * 0.04) > 0.62 - meadow * 0.12, s = (village ? 0.5 : 0.75) + w() * 0.6;
      put(tall ? 'tall' : 'grass', x, y, z, w() * TAU, s, s * (0.8 + w() * 0.5), damp(tint(w, 0.4)));
    });
    if (Math.hypot(cell.x, cell.z) < 50) return;
    sprinkle(cell, w, AREA * 0.2 * K, (x, z) => {
      if (noise(x * 0.07 + 11, z * 0.07) < 0.5 || w() < meadowAt(x, z) + gladeAt(x, z) || !isClear(x, z, 0.6) || onCliff(x, z) || !free(x, z)) return;
      const y = heightAt(x, z), s = 0.6 + w() * 0.8;
      if (y < 60) put('fern', x, y, z, w() * TAU, s, s, tint(w));
    });
    sprinkle(cell, w, AREA * 0.016 * K, (x, z) => {
      if (!isClear(x, z, 0.5) || inView(x, z, 0) || !free(x, z)) return;
      const s = 0.14 + w() * w() * 0.4;
      put('pebble', x, heightAt(x, z) + s * 0.15, z, w() * TAU, s, s * (0.7 + w() * 0.6), tint(w, 0.3));
    });
  });
  const FLOWERS = ['daisy', 'poppy', 'cornflower', 'bell'], WINGS = [[0.95, 0.4, 0.05], [0.9, 0.8, 0.2], [0.25, 0.45, 0.95], [0.95, 0.95, 0.95], [0.9, 0.3, 0.6]];
  const flies = new Motes(scene, 'fly', 1600 * K, time), butterflies = new Motes(scene, 'butterfly', 400 * K, time), falling = new Motes(scene, 'leaf', 700 * K, time);
  const floraPools = {
    bush0: new Pool(scene, bushGeo[0], floraMat, 420, !low), bush1: new Pool(scene, bushGeo[1], floraMat, 420, !low), reed: new Pool(scene, reedGeo, floraMat, low ? 700 : 1800),
  };
  for (const f of FLOWERS) floraPools[f] = new Pool(scene, cross(T[f], 0.78, 0.62, 2, 0xffffff, 0.4), floraMat, low ? 1500 : 4500);
  const flora = new Carpet(FLORA, floraPools, { flies, butterflies }, (cell, w, put, mote) => {
    const far = Math.hypot(cell.x, cell.z), wet = waterDist(cell.x, cell.z), swampy = swampAt(cell.x, cell.z);
    if (far < 8) return;
    sprinkle(cell, w, AREA * 0.7 * K, (x, z) => {
      const d = Math.hypot(x, z), field = Math.max(meadowAt(x, z), gladeAt(x, z) * 0.85), patch = noise(x * 0.09 + 70, z * 0.09 + 2);
      if (w() > Math.max(field * (0.35 + patch), patch > 0.6 ? 0.22 : 0) * (1 - swampy) || d < 16) return;
      if (!isClear(x, z, 0.4) || onCliff(x, z) || !free(x, z)) return;
      const y = heightAt(x, z);
      if (y > 60) return;
      const drift = clamp((noise(x * 0.04 + 9, z * 0.04 + 31) - 0.2) / 0.6, 0, 0.999), s = 0.65 + w() * 0.6;
      put(FLOWERS[Math.floor((w() < 0.7 ? drift : w()) * 4)], x, y, z, w() * TAU, s, s, tint(w, 0.2));
      if (w() < 0.035) mote('butterflies', x, y + 0.9 + w() * 0.8, z, w(), ...WINGS[Math.floor(w() * WINGS.length)]);
    });
    sprinkle(cell, w, AREA * 0.02 * K, (x, z) => {
      const d = Math.hypot(x, z);
      if (d < 30 || inView(x, z, 0) || (d < VILLAGE_R && !nearLot(x, z)) || w() < meadowAt(x, z) * 0.85 || !isClear(x, z, 1.4) || onCliff(x, z) || !free(x, z)) return;
      const y = heightAt(x, z), s = (d < VILLAGE_R ? 0.45 : 0.7) + w() * 0.7;
      if (y < 60) put(w() < 0.7 ? 'bush0' : 'bush1', x, y, z, w() * TAU, s, s * (0.8 + w() * 0.4), tint(w));
    });
    if (wet < 14) sprinkle(cell, w, AREA * 1.4 * K, (x, z) => { // reeds along the shore
      const e = waterDist(x, z);
      if (e < -0.4 || e > 1.5 || roadDist(x, z) < 4 || onCliff(x, z) || inView(x, z, 0) || noise(x * 0.15, z * 0.15) < 0.4) return;
      const s = 0.6 + w() * 0.7;
      put('reed', x, heightAt(x, z), z, w() * TAU, s, s, tint(w));
    });
    if (far > 52) sprinkle(cell, w, (3 + swampy * 5 + (wet < 10 ? 3 : 0) + meadowAt(cell.x, cell.z) * 2) * K, (x, z) => {
      if (roadDist(x, z) < 3 || onCliff(x, z)) return;
      const y = Math.max(heightAt(x, z), -1.6);
      if (y < 60) mote('flies', x, y + 0.5 + w() * 1.4, z, w(), 1.6, 2.2, 0.6);
    });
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
      for (let x = -hw + 0.9, k = 0; x < hw - 0.8; x += 0.5, k++) {
        if (low && k % 2) { q(); q(); q(); q(); continue; } // same random numbers on both quality levels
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

  // Lanterns along the trails, further apart than on the roads.
  if (!ctx.staged) TRAILS.forEach((trail) => {
    let flip = 1;
    walk(trail, 34, (x, z, tx, tz) => {
      flip = -flip;
      const px = x - tz * flip * (ROAD_HALF + 0.7), pz = z + tx * flip * (ROAD_HALF + 0.7);
      if (waterDist(px, pz) < 1 || roadDist(px, pz) < ROAD_HALF || [CASTLE, WINDMILL, LOOKOUT].some((p) => near(p, px, pz) < p.r)) return;
      const y = heightAt(px, pz), lx = px + tz * flip * 0.5, lz = pz - tx * flip * 0.5;
      post(px, pz, 2.7, 0.13, 0x4a3a29);
      beam('wood', px, y + 2.55, pz, lx, y + 2.55, lz, 0.07, 0.07, 0x4a3a29);
      b.box('glow', 0.18, 0.24, 0.18, xf(lx, y + 2.25, lz), 0xffc26a);
      b.cyl('metal', 0.02, 0.19, 0.13, xf(lx, y + 2.43, lz), 0x2a2824, 4);
      lamps.push({ x: lx, y: y + 2.25, z: lz, color: 0xffae58, power: 1 });
      solid(px, pz, 0.12, 2.6);
    });
  });

  scene.add(b.build());
  const cropMesh = new THREE.Mesh(crops.build(), veg);
  cropMesh.receiveShadow = true;
  scene.add(cropMesh);

  // ------------------------------------------------ keeping it all around the player
  const leafBuf = new Float32Array(7);
  const fillTrees = (x, z) => {
    for (const p of treePools) p.begin();
    boulderPool.begin(); falling.begin();
    const R = REACH + 9, stones = R + 45;
    for (const pass of [0, 1]) { // the ones that cast a shadow first
      for (const t of trees) {
        const dx = t.x - x, dz = t.z - z, d = dx * dx + dz * dz;
        if (d > R * R || (d < SHADOW * SHADOW ? 0 : 1) !== pass) continue;
        treePools[t.k].add(treePatch.m, treePatch.c, t.i, 1);
        if (t.leaf && !pass) for (let k = 0; k < 4 * K; k++) {
          const p = (t.phase * 7.3 + k * 0.618) % 1, q = (t.phase * 31.7 + k * 0.37) % 1;
          leafBuf.set([t.x + (p - 0.5) * 6, t.y + t.s * (5.5 + q * 2), t.z + (q - 0.5) * 6, p, ...t.leaf]);
          falling.add(leafBuf);
        }
      }
      for (const t of boulders) {
        const dx = t.x - x, dz = t.z - z, d = dx * dx + dz * dz;
        if (d < stones * stones && (d < SHADOW * SHADOW ? 0 : 1) === pass) boulderPool.add(boulderPatch.m, boulderPatch.c, t.i, 1);
      }
      if (!pass) { for (const p of treePools) p.shadowEnd(); boulderPool.shadowEnd(); }
    }
    for (const p of treePools) p.finish();
    boulderPool.finish(); falling.finish();
  };
  const carpets = [lawn, flora];
  for (const f of ['bush0', 'bush1']) { const p = floraPools[f], done = p.finish.bind(p); p.finish = () => { p.shadowEnd(); done(); }; }
  flies.mesh.visible = false;
  let atX = Infinity, atZ = Infinity;

  return {
    update(dt, t, playerPos) {
      time.value = t;
      const { x, z } = playerPos, moved = Math.hypot(x - atX, z - atZ);
      if (moved > 5 || atX === Infinity) {
        const jump = !(moved < 25); // the first frame, or carried somewhere else: grow everything at once
        atX = x; atZ = z;
        fillTrees(x, z);
        for (const c of carpets) { c.scan(x, z, jump); c.fill(x, z); }
      }
      for (const c of carpets) {
        c.step();
        if (c.dirty) c.fill(x, z);
      }
    },
    setNight(k) {
      flies.mesh.visible = k > 0.25;
      butterflies.mesh.visible = k < 0.7;
      flies.mesh.material.uniforms.uLight.value = smooth(0.25, 0.8, k);
      falling.mesh.material.uniforms.uLight.value = 1 - 0.85 * k;
    },
  };
}
