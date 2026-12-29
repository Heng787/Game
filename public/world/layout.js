// The map itself: where everything is, and how high the ground is.
// Units are metres. +x = east, +z = south, y = up. The village square is at (0, 0).

export const WATER_Y = -1.6;      // surface of the pool, river and lake
export const VILLAGE_R = 56;      // flat ground inside this radius
export const PLAY_R = 150;        // the player cannot go further out than this
export const WORLD_R = 260;       // terrain is drawn out to here

export const POOL = { x: -40, z: -103, r: 14 };          // plunge pool under the waterfall
export const LAKE = { x: 18, z: 112, r: 26 };
export const FALLS = { x: -40, z: -117, width: 9, topY: 40, bottomY: WATER_Y }; // water leaves the cliff here, falling toward +z
export const BRIDGE = { x: -74, z: 0, length: 26, width: 4.4 };                  // runs along x
export const RIVER = [[-40, -103], [-55, -75], [-72, -40], [-74, 0], [-62, 42], [-30, 80], [18, 112]];
export const RIVER_HALF = 5;      // half width of the water

export const ROADS = [
  [[0, 12], [0, 55], [6, 78], [12, 84]],                 // south, to the lake dock
  [[12, 0], [56, 0], [85, -8], [120, -4]],               // east, into the deep forest
  [[0, -12], [0, -55], [-12, -80], [-21, -92]],          // north, to the waterfall viewpoint
  [[-12, 0], [-61, 0], [-87, 0], [-118, 14]],            // west, over the bridge
];
export const ROAD_HALF = 2.2;
export const SQUARE_R = 13;       // paved market square

// Building plots. The front door faces local +z; rot is the y rotation, already aimed at the square.
const lot = (id, type, deg, r, w, d) => {
  const a = deg * Math.PI / 180;
  const x = Math.sin(a) * r;
  const z = Math.cos(a) * r;
  return { id, type, x, z, rot: Math.atan2(-x, -z), w, d };
};
export const LOTS = [
  lot('tavern', 'tavern', 57, 27, 12, 10),
  lot('smithy', 'smithy', 27, 25, 8, 8),
  lot('h1', 'house', 122, 25, 8, 8),
  lot('hall', 'hall', 153, 27, 11, 9),
  lot('h2', 'house', 207, 25, 8, 9),
  lot('bakery', 'house', 238, 25, 8, 8),
  lot('h3', 'house', 302, 25, 8, 8),
  lot('h4', 'house', 333, 25, 9, 8),
  lot('h5', 'cottage', 18, 44, 7, 7),
  lot('stable', 'stable', 42, 45, 12, 7),
  lot('h6', 'cottage', 70, 44, 7, 7),
  lot('h7', 'cottage', 110, 44, 7, 7),
  lot('chapel', 'chapel', 137, 45, 9, 16),
  lot('h8', 'cottage', 163, 43, 7, 7),
  lot('h9', 'cottage', 197, 43, 7, 7),
  lot('barn', 'barn', 222, 45, 10, 12),
  lot('h10', 'cottage', 250, 43, 7, 7),
  lot('h11', 'cottage', 290, 43, 7, 7),
  lot('h12', 'cottage', 316, 44, 7, 8),
  lot('h13', 'cottage', 342, 44, 7, 7),
];

// ---------------------------------------------------------------- maths
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Seeded random generator, so the map is identical on every visit. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x, z) => {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise, 0..1. */
export function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = smooth(0, 1, x - xi), fz = smooth(0, 1, z - zi);
  return lerp(lerp(hash(xi, zi), hash(xi + 1, zi), fx), lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), fx), fz);
}
export function fbm(x, z, octaves = 4) {
  let v = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) { v += noise(x, z) * amp; total += amp; amp *= 0.5; x = x * 2.03 + 17; z = z * 2.03 + 9; }
  return v / total;
}
function distToPath(path, x, z) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
export const roadDist = (x, z) => Math.min(...ROADS.map((r) => distToPath(r, x, z)));
/** Distance to the water's edge: negative in the water, positive on land. */
export const waterDist = (x, z) => Math.min(
  distToPath(RIVER, x, z) - RIVER_HALF,
  Math.hypot(x - POOL.x, z - POOL.z) - POOL.r,
  Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r,
);

/** Ground height at any point. Everything on the map must sit on this. */
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  let h = smooth(VILLAGE_R, 95, r) * (fbm(x * 0.022 + 5, z * 0.022 + 5) * 11 - 2.2);
  const ridge = 1 - Math.abs(fbm(x * 0.012 + 40, z * 0.012 + 40, 5) * 2 - 1);
  h += Math.pow(smooth(132, 245, r), 1.25) * (55 + ridge * ridge * 95);
  h = Math.max(h, r < VILLAGE_R ? 0 : -0.5);
  h = lerp(h, Math.max(0, Math.min(h, 2.5)), 1 - smooth(ROAD_HALF, 9, roadDist(x, z)));
  // The cliff the waterfall drops from.
  const side = Math.abs(x - FALLS.x);
  const away = smooth(44, 85, side); // further from the falls the cliff recedes, breaks up and gets lower
  const back = away * (6 + noise(x * 0.07, 3) * 16);
  const cliff = smooth(-115.5 - back, -119 - back - away * 16, z) * smooth(108, 52, side + (noise(x * 0.05 + 9, z * 0.05) - 0.5) * 34);
  h = lerp(h, Math.max(h, FALLS.topY + 2 + fbm(x * 0.08, z * 0.08) * 5 + away * (fbm(x * 0.05, z * 0.05 + 30) * 26 - 16)), cliff);
  // The stream feeding it, cut into the cliff top.
  const stream = (1 - smooth(FALLS.width / 2, FALLS.width / 2 + 3.5, Math.abs(x - FALLS.x))) * smooth(-116, -118.5, z);
  h = lerp(h, FALLS.topY - 1 + Math.max(0, -z - 125) * 0.12, stream);
  // River, pool and lake beds. The bank meets the water about 1 m outside the edge.
  const bed = (1 - smooth(-3.5, 4.5, waterDist(x, z))) * (1 - cliff);
  return lerp(h, WATER_Y - 2.4, bed);
}

/** True if nothing man-made or wet is within `margin` metres, so nature can grow here. */
export function isClear(x, z, margin = 1) {
  if (roadDist(x, z) < ROAD_HALF + margin || waterDist(x, z) < 1.5 + margin) return false;
  if (Math.hypot(x, z) < SQUARE_R + margin) return false;
  for (const l of LOTS) if (Math.hypot(x - l.x, z - l.z) < Math.hypot(l.w, l.d) / 2 + margin) return false;
  return true;
}
