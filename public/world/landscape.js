// Landscape: terrain, waterfall, water and the far mountains.
import * as THREE from '/vendor/three/three.module.js';
import { RICH } from './pbr.js';
import { surface } from './surfaces.js';
import { WATER_Y, WORLD_R, VILLAGE_R, SQUARE_R, FALLS, RIVER, POOL, LAKE, PLAY_R, PONDS, MEADOW, SWAMP, LOOKOUT, heightAt, roadDist, waterDist, rng, noise, fbm, clamp, lerp, smooth } from './layout.js';

const LIP_Y = FALLS.topY - 0.4, LIP_Z = -118.4, THROW = 4.7;
/** Where the falling water is (z) at height y. */
const fallZ = (y) => LIP_Z + THROW * Math.sqrt(clamp((LIP_Y - y) / (LIP_Y - WATER_Y), 0, 1));
const BASE_Z = LIP_Z + THROW;

// ---------------------------------------------------------------- detail texture
/** Tileable data texture: R soft noise, G fine streaked grain, B stone edges (Voronoi), A per-stone value. */
function detailTexture() {
  const S = 256, rand = rng(901), data = new Uint8Array(S * S * 4);
  const lattice = (n) => {
    const v = Float32Array.from({ length: n * n }, rand);
    return (x, y) => {
      const fx = x / S * n, fy = y / S * n, i = Math.floor(fx), j = Math.floor(fy);
      const u = smooth(0, 1, fx - i), w = smooth(0, 1, fy - j);
      const at = (a, b) => v[((b % n + n) % n) * n + ((a % n + n) % n)];
      return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), w);
    };
  };
  const a = lattice(6), b = lattice(14), c = lattice(34), d = lattice(70), e = lattice(128);
  const N = 12, pts = Array.from({ length: N * N }, (_, k) => [(k % N) + 0.15 + rand() * 0.7, Math.floor(k / N) + 0.15 + rand() * 0.7, rand()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4;
    const soft = a(x, y) * 0.45 + b(x, y) * 0.28 + c(x, y) * 0.17 + d(x, y) * 0.1;
    const grain = d(x + c(x, y) * 9, y * 0.5) * 0.45 + e(x, y) * 0.35 + d(x * 0.5 + 31, y + b(x, y) * 20) * 0.2;
    const px = x / S * N + (c(x, y) - 0.5) * 0.3, py = y / S * N + (c(y, x) - 0.5) * 0.3, cx = Math.floor(px), cy = Math.floor(py);
    let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gy = cy + j, p = pts[((gy + N) % N) * N + ((gx + N) % N)];
      const q = Math.hypot(px - p[0] - (gx - ((gx + N) % N)), py - p[1] - (gy - ((gy + N) % N)));
      if (q < f1) { f2 = f1; f1 = q; id = p[2]; } else if (q < f2) f2 = q;
    }
    data[o] = soft * 255; data[o + 1] = grain * 255; data[o + 2] = clamp((f2 - f1) * 2.2, 0, 1) * 255; data[o + 3] = id * 255;
  }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- terrain material (also used by the rocks)
function groundMaterial(detail) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: detail };
    if (RICH) s.uniforms.uRelief = { value: surface('ground', detail) };
    s.vertexShader = 'attribute vec3 aSurf;\nvarying vec3 vSurf, vW, vWN;\n' + s.vertexShader.replace('#include <fog_vertex>',
      '#include <fog_vertex>\n vSurf = aSurf; vW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = `uniform sampler2D uDetail;
varying vec3 vSurf, vW, vWN;
float gBump, gRough;${RICH ? '\nuniform sampler2D uRelief;\nvec2 gSlope;' : ''}
vec4 det(vec2 p){ return texture2D(uDetail, p); }
` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 p = vW.xz; mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 macro = det(p / 97.0), mid = det(R * p / 17.3), near = det(p / 3.1), fine = det(R * p / 0.83);
  float wob = (mid.r - 0.5) * 2.0 + (near.r - 0.5) * 1.1 + (fine.g - 0.5) * 0.35;
  vec3 n = normalize(vWN);
  // grass
  vec3 col = mix(vec3(0.052, 0.135, 0.026), vec3(0.128, 0.215, 0.042), smoothstep(0.35, 0.65, macro.r + (mid.r - 0.5) * 0.6));
  float meadow = 1.0 - smoothstep(42.0, 78.0, length(p - vec2(${MEADOW.x.toFixed(1)}, ${MEADOW.z.toFixed(1)})) + wob * 5.0);
  float swamp = 1.0 - smoothstep(36.0, 66.0, length(p - vec2(${SWAMP.x.toFixed(1)}, ${SWAMP.z.toFixed(1)})) + wob * 5.0);
  col = mix(col, vec3(0.25, 0.235, 0.06), smoothstep(0.52, 0.74, det(p / 41.0 + 0.37).r + (near.g - 0.5) * 0.5 + meadow * 0.06) * 0.75);
  col = mix(col, vec3(0.05, 0.068, 0.03), swamp * 0.8);
  // drifts of blossom, so the flower fields show from far away
  float drift = det(p / 29.0 + 0.61).r + (near.r - 0.5) * 0.35, hue = det(R * p / 53.0 + 0.13).r;
  vec3 bloom = mix(mix(vec3(0.55, 0.09, 0.06), vec3(0.62, 0.42, 0.07), smoothstep(0.4, 0.47, hue)), mix(vec3(0.55, 0.2, 0.36), vec3(0.2, 0.22, 0.58), smoothstep(0.57, 0.63, hue)), smoothstep(0.49, 0.54, hue));
  col = mix(col, bloom, smoothstep(0.5, 0.62, drift) * meadow * 0.42);
  col *= 0.45 + 0.75 * fine.g + 0.5 * near.g;
  col = mix(col, vec3(0.13, 0.095, 0.045) * (0.6 + fine.r), smoothstep(0.6, 0.72, mid.g * 0.4 + near.r * 0.6) * 0.55);
  float h = fine.g * 0.035 + near.g * 0.04; float rough = 0.95;
  // dirt path
  float road = vSurf.x + wob * 0.8;
  float dirtW = 1.0 - smoothstep(1.5, 2.9, road);
  vec4 peb = det(p / 1.35 + 0.21);
  vec3 dirt = mix(vec3(0.17, 0.112, 0.06), vec3(0.29, 0.21, 0.122), mid.r) * (0.7 + 0.6 * fine.g);
  float stone = smoothstep(0.15, 0.45, peb.b) * step(0.78, peb.a);
  dirt = mix(dirt, vec3(0.2, 0.18, 0.15) * (0.6 + fine.r), stone);
  dirt *= 1.0 - 0.22 * (1.0 - smoothstep(0.1, 0.5, abs(vSurf.x - 0.9 + wob * 0.15))); // wheel ruts
  col = mix(col, dirt, dirtW); h = mix(h, near.r * 0.03 + stone * 0.025 + fine.g * 0.008, dirtW);
  // cobbles: the square and the village streets
  float r = length(p);
  float paved = max(1.0 - smoothstep(-0.5, 0.5, r - ${SQUARE_R.toFixed(1)} + wob * 1.2),
    (1.0 - smoothstep(1.9, 2.5, road)) * (1.0 - smoothstep(-5.0, 4.0, r - ${(VILLAGE_R - 4).toFixed(1)} + wob * 7.0)));
  vec4 cob = det(p / 2.5);
  float top = smoothstep(0.04, 0.42, cob.b);
  vec3 cobCol = mix(vec3(0.12, 0.112, 0.1), vec3(0.27, 0.245, 0.21), cob.a) * (0.75 + 0.5 * fine.r) * (0.8 + 0.4 * mid.r);
  vec3 gap = mix(vec3(0.045, 0.033, 0.022), vec3(0.04, 0.062, 0.018), smoothstep(0.52, 0.7, mid.r));
  col = mix(col, mix(gap, cobCol, top), paved); h = mix(h, sqrt(top) * 0.045 + fine.r * 0.008, paved);
  rough = mix(rough, 0.82, paved * top);
  // waterline mud and pebbles
  float shore = vSurf.y + wob * 1.1;
  float mud = (1.0 - smoothstep(0.7, 2.6, shore)) * (1.0 - smoothstep(0.5, 1.6, vW.y - (${WATER_Y.toFixed(2)})));
  vec3 mudCol = vec3(0.07, 0.05, 0.032) * (0.7 + 0.7 * fine.r);
  float pb = smoothstep(0.1, 0.4, peb.b) * step(0.45, peb.a + (mid.g - 0.5));
  mudCol = mix(mudCol, mix(vec3(0.09, 0.085, 0.075), vec3(0.24, 0.215, 0.17), fract(peb.a * 7.0)), pb);
  col = mix(col, mudCol, mud); h = mix(h, pb * 0.04 + near.r * 0.02, mud); rough = mix(rough, 0.55, mud);
  // bare rock: triplanar, with strata
  float rock = max(smoothstep(0.17, 0.33, 1.0 - n.y + wob * 0.06 - 0.13 * smoothstep(120.0, 200.0, length(p))), vSurf.z * (1.0 - 0.6 * smoothstep(0.62, 0.9, n.y + wob * 0.1)));
  // the hills that close the map: green on the lower slopes, pale and bluish higher up
  float rim = smoothstep(200.0, 290.0, length(p));
  rock *= 1.0 - rim * 0.65 * (1.0 - smoothstep(30.0, 95.0, vW.y + wob * 22.0));
  vec3 aw = pow(abs(n), vec3(4.0)); aw /= aw.x + aw.y + aw.z;
  vec4 big = det(vW.zy / 11.0) * aw.x + det(p / 11.0) * aw.y + det(vW.xy / 11.0) * aw.z;
  vec4 sm = det(vW.zy / 2.3) * aw.x + det(p / 2.3) * aw.y + det(vW.xy / 2.3) * aw.z;
  float strata = det(vec2(vW.y / 13.0 + big.r * 0.22, (vW.x + vW.z) / 160.0)).r;
  vec3 rk = mix(vec3(0.1, 0.095, 0.09), vec3(0.28, 0.25, 0.212), smoothstep(0.2, 0.8, strata * 0.45 + big.g * 0.55));
  float crack = smoothstep(0.0, 0.16, big.b);
  rk = mix(rk, mix(vec3(0.2), rk, 0.7) * vec3(1.35, 1.5, 1.75), rim);
  rk *= (0.55 + 0.9 * sm.r) * (0.5 + 0.5 * crack);
  rk = mix(rk, vec3(0.055, 0.1, 0.022) * (0.5 + sm.g), smoothstep(0.55, 0.85, n.y) * smoothstep(0.4, 0.62, mid.r + (sm.g - 0.5) * 0.4)); // moss
  col = mix(col, rk, rock); h = mix(h, crack * 0.14 + sm.r * 0.12 + big.r * 0.25, rock); rough = mix(rough, 0.88, rock);
  // snow on the peaks
  float snow = smoothstep(68.0, 82.0, vW.y + wob * 9.0 + (macro.r - 0.5) * 30.0) * smoothstep(0.42, 0.66, n.y + (sm.r - 0.5) * 0.35);
  col = mix(col, vec3(0.66, 0.7, 0.76) * (0.9 + 0.2 * fine.r), snow); h = mix(h, near.r * 0.05, snow); rough = mix(rough, 0.6, snow);
  // spray-wet ground around the falls
  float wet = 1.0 - smoothstep(9.0, 22.0, length(p - vec2(${FALLS.x.toFixed(1)}, ${BASE_Z.toFixed(1)})) + wob * 3.0 + max(vW.y - 12.0, 0.0) * 0.5);
  col *= 1.0 - 0.45 * wet; rough = mix(rough, 0.32, wet * max(rock, mud));
${RICH ? `  // High: stones and soil get real slopes from one more picture, laid exactly over the stones above
  vec2 sCob = texture2D(uRelief, p / 2.5).rg - 0.5, sPeb = texture2D(uRelief, p / 1.35 + 0.21).rg - 0.5, sSoil = (texture2D(uRelief, R * p / 0.83).ba - 0.5) * R;
  float hard = max(rock, snow);
  vec2 sl = mix(sSoil * 1.5, sSoil * 0.9 + sPeb * stone * 1.6, dirtW);
  sl = mix(sl, sCob * 2.4 + sSoil * 0.3, paved);
  sl = mix(sl, sPeb * pb * 2.0 + sSoil * 0.5, mud);
  gSlope = sl * (1.0 - hard); h = mix(near.r * 0.03, h, hard);
  rough = mix(rough, 0.92 - 0.36 * smoothstep(0.25, 0.95, cob.b) * (0.5 + 0.5 * cob.a) - 0.08 * fine.r, paved * (1.0 - hard) * (1.0 - mud));
` : ''}  diffuseColor.rgb = col; gBump = h; gRough = rough;
}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float d = dot(sx, r1);
  float fade = 1.0 - smoothstep(30.0, 90.0, length(vViewPosition));
  vec3 g = sign(d) * (dFdx(gBump) * r1 + dFdy(gBump) * r2) * fade;
  normal = normalize(abs(d) * normal - g);${RICH ? '\n  normal = normalize(normal - (viewMatrix * vec4(gSlope.x, 0.0, gSlope.y, 0.0)).xyz * fade);' : ''}
}`);
  };
  return m;
}

/** Grid lines: finest in the middle and across the cliff face, middling over the rest of the walk, coarse out to the rim. */
function gridLines(fine, wide, cliff) {
  const out = [0], end = WORLD_R + 2, reach = PLAY_R + 5;
  for (const dir of [1, -1]) {
    let v = 0, step = fine;
    while (Math.abs(v) < end) {
      const far = Math.abs(v);
      if (far >= reach) step = Math.min(12, step * 1.2);
      else if (far >= 132) step = Math.min(wide, step * 1.11);
      const s = cliff && v <= -112 && v > -122 && dir < 0 ? fine * 0.6 : step;
      v += dir * s;
      out.push(clamp(v, -end, end));
    }
  }
  return out.sort((a, b) => a - b);
}

function buildTerrain(scene, material, high) {
  const fine = high ? 1 : 1.5, wide = high ? 2.4 : 3.4, xs = gridLines(fine, wide, false), zs = gridLines(fine, wide, true);
  const nx = xs.length, nz = zs.length, H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = heightAt(xs[i], zs[j]);
  const C = high ? 8 : 6;
  for (let cz = 0; cz < C; cz++) for (let cx = 0; cx < C; cx++) {
    const i0 = Math.floor(cx * (nx - 1) / C), i1 = Math.floor((cx + 1) * (nx - 1) / C);
    const j0 = Math.floor(cz * (nz - 1) / C), j1 = Math.floor((cz + 1) * (nz - 1) / C);
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    const pos = new Float32Array(w * h * 3), nor = new Float32Array(w * h * 3), surf = new Float32Array(w * h * 3), idx = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = ((j - j0) * w + i - i0) * 3, x = xs[i], z = zs[j];
      const a = Math.max(0, i - 1), b = Math.min(nx - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(nz - 1, j + 1);
      const gx = (H[j * nx + b] - H[j * nx + a]) / (xs[b] - xs[a]), gz = (H[d * nx + i] - H[c * nx + i]) / (zs[d] - zs[c]);
      const l = Math.hypot(gx, 1, gz), near = x * x + z * z < (PLAY_R + 8) ** 2;
      pos.set([x, H[j * nx + i], z], k);
      nor.set([-gx / l, 1 / l, -gz / l], k);
      surf.set([near ? Math.min(20, roadDist(x, z)) : 20, near ? Math.min(20, waterDist(x, z)) : 20, 0], k);
    }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const x = Math.min(Math.abs(xs[i0 + i]), Math.abs(xs[i0 + i + 1])), z = Math.min(Math.abs(zs[j0 + j]), Math.abs(zs[j0 + j + 1]));
      if (x * x + z * z > WORLD_R * WORLD_R) continue; // the corners behind the rim
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.castShadow = zs[j0] < -70; // the cliff and northern hills
    scene.add(mesh);
  }
}

// ---------------------------------------------------------------- rocks around the falls
function buildRocks(scene, material, colliders, high) {
  let rand = rng(515);
  const pos = [], surf = [];
  const ico = new THREE.IcosahedronGeometry(1, high ? 3 : 2).attributes.position;
  const v = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion();
  const rock = (x, y, z, sx, sy, sz, tilt = 0.25) => {
    const seed = rand() * 90;
    if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < LOOKOUT.r + 3 + sx) y = Math.min(y, LOOKOUT.y - 2 - sy * 1.3); // keep the lookout floor clear
    q.setFromEuler(e.set((rand() - 0.5) * tilt, (rand() - 0.5) * 1.4, (rand() - 0.5) * tilt));
    for (let i = 0; i < ico.count; i++) {
      v.fromBufferAttribute(ico, i);
      // Noise on the direction only, so shared corners stay shared. Squared off into ledges and blocks.
      const k = 0.55 + fbm(v.x * 1.7 + v.y * 0.9 + seed, v.z * 1.7 - v.y * 1.3 + seed, 3) * 0.95;
      v.set(Math.sign(v.x) * Math.abs(v.x) ** 0.75 * sx, Math.sign(v.y) * Math.abs(v.y) ** 0.65 * sy, Math.sign(v.z) * Math.abs(v.z) ** 0.75 * sz).multiplyScalar(k).applyQuaternion(q);
      pos.push(x + v.x, y + v.y, z + v.z);
      surf.push(20, 20, 1);
    }
  };
  const faceZ = (y) => -116 - 2.6 * clamp(y / 40, 0, 1);
  // Buttresses and ledges framing the fall.
  for (const side of [-1, 1]) {
    for (let y = -0.5; y < 43; y += 2.6) {
      rock(FALLS.x + side * (7.6 + rand() * 1.8), y, faceZ(y) + rand() * 0.7, 2.4 + rand() * 1.3, 1.8 + rand() * 1.4, 1.9 + rand());
      rock(FALLS.x + side * (11 + rand() * 4), y + rand() * 2, faceZ(y) - 0.3 + rand(), 2.5 + rand() * 2.5, 1.2 + rand() * 1.8, 1.6 + rand() * 1.4);
    }
    // Outcrops further along the cliff, so it does not read as a smooth wall.
    for (let n = 0; n < (high ? 34 : 17); n++) {
      const x = FALLS.x + side * (15 + rand() * 30), y = rand() * 38, big = rand() < 0.3 ? 1.6 : 1;
      rock(x, y, faceZ(y) - 0.6 + rand() * 0.6, (1.6 + rand() * 3) * big, (0.9 + rand() * 1.6) * big, 1.2 + rand() * 1.1, 0.2);
    }
    rock(FALLS.x + side * 6.4, FALLS.topY + 0.4, -119.2, 1.7, 2.1, 1.8); // the lip
  }
  // Dark rock behind the water.
  for (let y = 0; y < 37; y += 3.1) for (const dx of [-3.4, 0.2, 3.5])
    rock(FALLS.x + dx + rand() - 0.5, y + rand(), faceZ(y) - 0.5 + rand() * 0.5, 2.3, 1.7 + rand(), 1.1 + rand() * 0.6, 0.15);
  // Boulders in and around the pool: a fresh sequence, so both quality levels get the same ones.
  rand = rng(516);
  const solid = (x, z, r) => {
    const y = Math.max(heightAt(x, z), WATER_Y - 0.5);
    rock(x, y + r * 0.2, z, r, r * 0.75, r * 0.9, 0.6);
    if (waterDist(x, z) > -2.5) colliders.push({ type: 'circle', x, z, r: r * 0.85, y0: y - 1, y1: y + r * 0.85 });
  };
  for (const side of [-1, 1]) for (let n = 0; n < 9; n++)
    solid(FALLS.x + side * (5.5 + rand() * 7), BASE_Z - 2.5 + rand() * 6, 0.6 + rand() * rand() * 2.2);
  for (let n = 0; n < 34; n++) {
    const a = rand() * Math.PI * 2, d = POOL.r + rand() * 3 - 0.8, x = POOL.x + Math.sin(a) * d, z = POOL.z + Math.cos(a) * d;
    if (z > -114 && roadDist(x, z) > 4) solid(x, z, 0.35 + rand() * rand() * 1.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 3));
  g.computeVertexNormals(); // non-indexed: hard facets
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

// ---------------------------------------------------------------- shaders
const COMMON = `
uniform float uTime, uNight;
uniform sampler2D uDetail;
float nz(vec2 p){ return texture2D(uDetail, p).r; }
`;
const lines = (glsl) => glsl.replace(/#include <\w+>/g, '\n$&\n'); // directives need a line of their own
function shader(shared, vertex, fragment, extra = {}) {
  return new THREE.ShaderMaterial({
    fog: true, transparent: true, depthWrite: false, ...extra,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared },
    vertexShader: `#include <fog_pars_vertex>\n${COMMON}${lines(vertex)}`,
    fragmentShader: `#include <fog_pars_fragment>\n${COMMON}${lines(fragment)}`,
  });
}
const PROJECT = 'vec4 mvPosition = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>';
const FINISH = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>';

function buildWater(scene, shared) {
  let pos = [], info = [], idx = [];
  const flowAt = (x, z) => {
    if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r) return [0, 0];
    let best = 1e9, out = [0, 0];
    for (let i = 1; i < RIVER.length; i++) {
      const [ax, az] = RIVER[i - 1], [bx, bz] = RIVER[i], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (len * len), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) { best = d; out = [dx / len, dz / len]; }
    }
    return out;
  };
  /** A grid of water over [x0,x1]x[z0,z1]; cells with nothing wet are dropped. */
  const sheet = (x0, x1, z0, z1, cell, level, flow) => {
    const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), ids = new Map(), deep = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
      deep.push(level(x, z) - heightAt(x, z));
    }
    const vert = (i, j) => {
      const k = j * (nx + 1) + i;
      if (!ids.has(k)) {
        const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
        ids.set(k, pos.length / 3);
        pos.push(x, level(x, z), z);
        info.push(deep[k], ...flow(x, z));
      }
      return ids.get(k);
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      if (Math.max(deep[k], deep[k + 1], deep[k + nx + 1], deep[k + nx + 2]) <= 0) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
  };
  sheet(-86, 48, -117.5, 142, 1.25, () => WATER_Y, flowAt);
  // The stream on the cliff top.
  sheet(FALLS.x - 6.5, FALLS.x + 6.5, -330, LIP_Z, 1, (x, z) => Math.max(LIP_Y, heightAt(FALLS.x, z) + 0.5), () => [0, 1.8]);
  const take = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
    g.setIndex(idx);
    pos = []; info = []; idx = [];
    return g;
  };
  const clear = take();
  for (const p of PONDS) sheet(p.x - p.r - 4, p.x + p.r + 4, p.z - p.r - 4, p.z + p.r + 4, 1.25, () => WATER_Y, () => [0, 0]);
  const murky = take();
  const water = (geometry, murk) => {
  const mat = shader({ ...shared, uMurk: { value: murk } }, `
attribute vec3 aInfo;
varying vec3 vW, vInfo;
void main(){ vec3 w = position; vW = w; vInfo = aInfo; ${PROJECT} }`, `
varying vec3 vW, vInfo;
uniform float uMurk;
float wave(vec2 p){ return nz(p / 9.0) + 0.45 * nz(p / 3.1 + vec2(uTime * 0.021, -uTime * 0.017)) + 0.12 * nz(p / 1.1 - uTime * 0.05); }
void main(){
  vec2 flow = vInfo.yz * 1.7, still = vec2(0.22, 0.16);
  float ph0 = fract(uTime * 0.25), ph1 = fract(uTime * 0.25 + 0.5), mixw = abs(ph0 * 2.0 - 1.0);
  vec2 p0 = vW.xz - flow * ph0 * 4.0 - still * uTime, p1 = vW.xz - flow * ph1 * 4.0 - still * uTime + 3.7;
  float e = 0.18;
  float a = wave(p0), b = wave(p1);
  vec2 g0 = vec2(wave(p0 + vec2(e, 0.0)) - a, wave(p0 + vec2(0.0, e)) - a);
  vec2 g1 = vec2(wave(p1 + vec2(e, 0.0)) - b, wave(p1 + vec2(0.0, e)) - b);
  vec2 gr = mix(g0, g1, mixw) / e;
  float dFall = length((vW.xz - vec2(${FALLS.x.toFixed(1)}, ${BASE_Z.toFixed(1)})) * vec2(0.75, 1.0));
  float churn = (1.0 - smoothstep(3.0, 15.0, dFall)) * step(vW.y, 0.0);
  float ring = sin(dFall * 2.4 - uTime * 5.0) * churn;
  float calm = 0.3 / (1.0 + length(cameraPosition - vW) * 0.018); // far ripples average out
  vec3 n = normalize(vec3(-gr.x * (calm + churn) - ring * 0.12, 1.0, -gr.y * (calm + churn) - ring * 0.12));
  vec3 v = normalize(cameraPosition - vW);
  float fres = 0.025 + 0.975 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(vec3(0.58, 0.72, 0.82), vec3(0.12, 0.33, 0.68), clamp(r.y * 1.6, 0.0, 1.0));
  sky = mix(sky, vec3(0.035, 0.075, 0.18), uNight);
  sky += vec3(0.3, 0.13, 0.09) * max(0.0, 1.0 - abs(uNight - 0.65) / 0.35) * (1.0 - clamp(r.y * 1.4, 0.0, 1.0)); // sunset
  float depth = max(vInfo.x, 0.0);
  vec3 body = mix(vec3(0.08, 0.125, 0.085), vec3(0.008, 0.055, 0.068), smoothstep(0.1, 2.0, depth));
  float scum = uMurk * smoothstep(0.5, 0.62, nz(vW.xz / 7.0) * 0.7 + nz(vW.xz / 1.9) * 0.3);
  body = mix(body, mix(vec3(0.035, 0.06, 0.02), vec3(0.1, 0.17, 0.035), scum), uMurk) * mix(1.0, 0.12, uNight);
  sky *= 1.0 - 0.3 * uMurk;
  vec3 col = mix(body, sky, clamp(fres * 1.2 + 0.04, 0.0, 1.0) * (1.0 - 0.7 * scum));
  float spec = pow(max(dot(r, normalize(vec3(0.3, 0.55, 0.45))), 0.0), 180.0);
  col += spec * mix(vec3(0.9, 0.85, 0.7), vec3(0.25, 0.32, 0.5), uNight);
  float lace = mix(nz(p0 / 2.3), nz(p1 / 2.3), mixw);
  float foam = (1.0 - smoothstep(0.02, 0.32, depth + (lace - 0.5) * 0.5)) * smoothstep(0.42, 0.62, lace) * 0.8 * (1.0 - uMurk);
  float boil = nz(vW.xz / 3.3 + vec2(uTime * 0.09, uTime * 0.13)) + nz(vW.xz / 2.1 - vec2(uTime * 0.16, -uTime * 0.11));
  foam = max(foam, smoothstep(1.3 - churn * 0.75, 1.55 - churn * 0.45, boil + ring * 0.12) * step(0.01, churn));
  foam = max(foam, 1.0 - smoothstep(2.0, 7.5, dFall + (boil - 1.0) * 5.0 + max(vW.y, 0.0) * 9.0));
  col = mix(col, vec3(0.72, 0.77, 0.8) * mix(1.0, 0.16, uNight), foam);
  float alpha = max(smoothstep(0.0, 0.3, depth) * mix(0.72, 0.97, smoothstep(0.1, 1.6, depth)) + fres * 0.3, foam);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0) * smoothstep(-0.02, 0.05, vInfo.x));
  ${FINISH}
}`);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.renderOrder = 1;
    scene.add(mesh);
  };
  water(clear, 0);
  water(murky, 1);
}

/** Slow banks of mist lying over the swamp. */
function buildMist(scene, shared, high) {
  const rand = rng(88), count = high ? 26 : 14, spots = [], plane = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
  for (let n = 0; n < count; n++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * SWAMP.r, x = SWAMP.x + Math.cos(a) * d, z = SWAMP.z + Math.sin(a) * d;
    spots.push(x, Math.max(heightAt(x, z), WATER_Y) + 0.9, z, rand());
  }
  g.index = plane.index;
  g.setAttribute('position', plane.attributes.position);
  g.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(spots), 4));
  g.instanceCount = count;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(SWAMP.x, 1, SWAMP.z), SWAMP.r + 12);
  const mesh = new THREE.Mesh(g, shader(shared, `
attribute vec4 aSpot;
varying vec2 vP; varying float vA, vSeed;
void main(){
  float ph = aSpot.w * 6.2832;
  vec3 w = aSpot.xyz + vec3(sin(uTime * 0.05 + ph) * 6.0, sin(uTime * 0.11 + ph * 3.0) * 0.25, cos(uTime * 0.04 + ph * 2.0) * 6.0);
  vP = position.xy; vSeed = aSpot.w;
  vec4 mvPosition = viewMatrix * vec4(w, 1.0);
  vA = 0.3 * smoothstep(4.0, 16.0, -mvPosition.z);
  mvPosition.xy += position.xy * vec2(9.0 + aSpot.w * 5.0, 1.9);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`, `
varying vec2 vP; varying float vA, vSeed;
void main(){
  float a = (1.0 - smoothstep(0.1, 1.0, length(vP) + (nz(vP * vec2(0.35, 0.12) + vSeed * 7.0 + uTime * 0.008) - 0.5) * 0.7)) * (1.0 - smoothstep(0.7, 1.0, length(vP))) * vA;
  gl_FragColor = vec4(mix(vec3(0.72, 0.82, 0.8), vec3(0.09, 0.15, 0.24), uNight), a);
  ${FINISH}
}`));
  mesh.renderOrder = 7;
  scene.add(mesh);
}

function buildFalls(scene, shared, high) {
  // Layered sheets following the throw of the water, back to front.
  const LAYERS = [[-0.55, 1.0, 0.0, 0.95], [0, 0.86, 7.3, 0.85], [0.55, 0.6, 13.1, 0.6]]; // z offset, width, seed, density
  LAYERS.forEach(([off, wide, seed, dens], layer) => {
    const U = 24, V = 64, pos = [], uv = [], info = [], idx = [];
    for (let j = 0; j <= V; j++) {
      const t = j / V, f = t * t * 0.55 + t * 0.45; // fraction of the height fallen
      const y = lerp(LIP_Y + 0.03, WATER_Y - 0.3, f);
      for (let i = 0; i <= U; i++) {
        const s = i / U - 0.5, width = FALLS.width * wide * (1 + 0.35 * f * f);
        const bulge = Math.cos(s * Math.PI) * 0.6 * f + (noise(i * 0.55 + seed, j * 0.11) - 0.5) * 1.3 * Math.min(1, f * 3);
        pos.push(FALLS.x + s * width + (noise(j * 0.13, seed) - 0.5) * 1.1 * f, y, fallZ(y) + off * Math.min(1, f * 5) + bulge);
        uv.push(i / U, f);
        info.push(seed, dens);
      }
    }
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
      const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, shader(shared, `
attribute vec2 aInfo;
varying vec2 vUv, vInfo;
void main(){ vUv = uv; vInfo = aInfo; vec3 w = position; ${PROJECT} }`, `
varying vec2 vUv, vInfo;
void main(){
  float s = vInfo.x, f = vUv.y;
  float tau = sqrt(f + 0.02) * 3.2 - uTime * 0.95; // accelerating fall
  float x = vUv.x + (nz(vec2(vUv.x * 1.3 + s, tau * 0.23)) - 0.5) * 0.09;
  float a = nz(vec2(x * 4.3 + s, tau * 0.31));
  float b = nz(vec2(x * 11.0 + s * 3.0, tau * 0.62 + s));
  float c = texture2D(uDetail, vec2(x * 5.0 + s, tau * 1.1)).g;
  float streak = a * 0.5 + b * 0.35 + c * 0.15;
  float clump = nz(vec2(x * 2.0 + s * 5.0, tau * 0.75));
  float edge = smoothstep(0.0, 0.26, 0.5 - abs(vUv.x - 0.5) + (clump - 0.5) * 0.3 + (b - 0.5) * 0.12);
  float body = smoothstep(0.34, 0.62, streak + (clump - 0.5) * 0.45 + 0.12 * (1.0 - f));
  float alpha = edge * mix(0.22, 1.0, body) * vInfo.y * (1.0 - 0.2 * f * (1.0 - clump));
  alpha = max(alpha, edge * smoothstep(0.84, 1.0, f) * clump);
  alpha *= smoothstep(0.0, 0.012, f) * 0.8 + 0.2;
  vec3 col = mix(vec3(0.17, 0.27, 0.3), vec3(0.86, 0.9, 0.92), smoothstep(0.38, 0.66, streak + (f - 0.3) * 0.12));
  col *= mix(1.0, 0.2, uNight); col += vec3(0.0, 0.008, 0.02) * uNight;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.97));
  ${FINISH}
}`, { side: THREE.DoubleSide }));
    mesh.renderOrder = 2 + layer;
    scene.add(mesh);
  });

  // Mist and spray: camera-facing quads animated in the vertex shader.
  const billboards = (count, seed, spray) => {
    const rand = rng(seed), plane = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rand), 4));
    g.instanceCount = count;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(FALLS.x, 8, BASE_Z), 30);
    const mesh = new THREE.Mesh(g, shader(shared, `
attribute vec4 aSeed;
varying vec2 vP; varying float vA, vSeed;
void main(){
  float life = fract(uTime * ${spray ? '(0.55 + aSeed.w * 0.5)' : '(0.07 + aSeed.w * 0.07)'} + aSeed.z);
  float side = aSeed.x - 0.5;
  vec3 w = vec3(${FALLS.x.toFixed(1)} + side * ${(FALLS.width * 1.2).toFixed(1)}, ${WATER_Y.toFixed(2)}, ${BASE_Z.toFixed(1)} + (aSeed.y - 0.5) * 2.5);
  ${spray ? `w += vec3(side * 7.0 * life, (3.0 + aSeed.y * 5.0) * 4.0 * life * (1.0 - life), (aSeed.w * 5.0 - 0.8) * life);
  float size = 0.09 + aSeed.y * 0.16; vA = (1.0 - life) * 0.75;`
    : `w += vec3(side * 9.0 * life, 0.6 + life * (3.0 + aSeed.y * aSeed.y * 13.0), life * (2.0 + aSeed.w * 7.0));
  float size = 1.6 + life * 3.8; vA = sin(life * 3.14159) * 0.3 * (1.0 - life * 0.4);`}
  vP = position.xy; vSeed = aSeed.z;
  vec4 mvPosition = viewMatrix * vec4(w, 1.0);
  vA *= smoothstep(1.0, 7.0, -mvPosition.z);
  mvPosition.xy += position.xy * size;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`, `
varying vec2 vP; varying float vA, vSeed;
void main(){
  float d = length(vP) + (nz(vP * 0.3 + vSeed * 7.0 + uTime * 0.02) - 0.5) * 0.9;
  float a = (1.0 - smoothstep(0.15, 1.0, d)) * vA * (1.0 - smoothstep(0.8, 1.0, length(vP)));
  gl_FragColor = vec4(vec3(0.74, 0.79, 0.83) * mix(1.0, 0.17, uNight), a);
  ${FINISH}
}`));
    mesh.renderOrder = 6;
    scene.add(mesh);
  };
  billboards(high ? 70 : 35, 77, false);
  billboards(high ? 420 : 200, 78, true);
}

function buildMountains(scene, shared) {
  [[610, 150, 150, 0.4, 3], [790, 230, 190, 0.62, 19]].forEach(([radius, base, amp, haze, seed]) => {
    const N = 480, ROWS = 6, pos = [], info = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2, cx = Math.sin(a), cz = Math.cos(a);
      const ridge = 1 - Math.abs(fbm(cx * 6 + seed, cz * 6 + seed, 5) * 2 - 1);
      const top = base + Math.pow(ridge, 3) * amp + (fbm(cx * 26 + seed, cz * 26 + seed, 3) - 0.5) * 30;
      for (let j = 0; j <= ROWS; j++) {
        const f = j / ROWS, r = radius + f * 45 + (noise(i * 0.21 + seed, j * 1.7) - 0.5) * 16;
        pos.push(cx * r, lerp(-20, top, Math.pow(f, 0.85)) + (j > 0 && j < ROWS ? (noise(i * 0.13, j * 2.1 + seed) - 0.5) * 18 : 0), cz * r);
        info.push(f, a * radius);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < ROWS; j++) {
      const a = i * (ROWS + 1) + j, b = a + ROWS + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, shader(shared, `
attribute vec2 aInfo;
varying vec2 vInfo; varying vec3 vW;
void main(){ vInfo = aInfo; vec3 w = position; vW = w; ${PROJECT} }`, `
varying vec2 vInfo; varying vec3 vW;
void main(){
  float n = nz(vec2(vInfo.y / 190.0, vW.y / 130.0));
  float gully = nz(vec2((vInfo.y + vW.y * 0.7 + n * 60.0) / 75.0, vW.y / 420.0));
  float fine = nz(vec2(vInfo.y, vW.y * 2.0) / 37.0);
  float light = smoothstep(0.3, 0.7, gully);
  vec3 rock = mix(vec3(0.045, 0.07, 0.1), vec3(0.15, 0.175, 0.2), light);
  float snow = smoothstep(-8.0, 8.0, vW.y - ${(base * 0.82).toFixed(1)} + (gully - 0.5) * 90.0 + (fine - 0.5) * 45.0);
  vec3 col = mix(rock, mix(vec3(0.36, 0.47, 0.66), vec3(0.82, 0.84, 0.88), light), snow);
  col *= mix(1.0, 0.09, uNight);
  float h = mix(${haze.toFixed(2)}, 1.0, (1.0 - smoothstep(0.0, 110.0, vW.y)) * 0.75);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, h);
  #endif
}`, { transparent: false, depthWrite: true, side: THREE.DoubleSide }));
    scene.add(mesh);
  });
}

export function build(ctx) {
  const { scene, colliders } = ctx, high = ctx.quality !== 'low';
  const detail = detailTexture();
  const shared = { uTime: { value: 0 }, uNight: { value: 0 }, uDetail: { value: detail } };
  const ground = groundMaterial(detail);
  buildTerrain(scene, ground, high);
  buildRocks(scene, ground, colliders, high);
  buildWater(scene, shared);
  buildFalls(scene, shared, high);
  buildMountains(scene, shared);
  if (!ctx.staged) buildMist(scene, shared, high);
  return {
    update(dt, t) { shared.uTime.value = t; },
    setNight(k) { shared.uNight.value = k; },
  };
}
