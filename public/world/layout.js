// The map itself: where everything is, and how high the ground is.
// Units are metres. +x = east, +z = south, y = up. The village square is at (0, 0).

export const WATER_Y = -1.6;      // surface of the pool, river and lake
export const VILLAGE_R = 56;      // flat ground inside this radius
export const PLAY_R = 285;        // the player cannot go further out than this
export const WORLD_R = 420;       // terrain is drawn out to here

export const POOL = { x: -40, z: -103, r: 14 };          // plunge pool under the waterfall
export const LAKE = { x: 18, z: 112, r: 26 };
export const FALLS = { x: -40, z: -117, width: 9, topY: 40, bottomY: WATER_Y }; // water leaves the cliff here, falling toward +z
export const BRIDGE = { x: -74, z: 0, length: 26, width: 4.4 };                  // runs along x
export const RIVER = [[-40, -103], [-55, -75], [-72, -40], [-74, 0], [-62, 42], [-30, 80], [18, 112]];
export const RIVER_HALF = 5;      // half width of the water

// The four far places. y is the height of the flat ground there.
export const CASTLE = { x: 190, z: -95, r: 27, y: 26 };      // ruins on a hill; the trail arrives at the north side
export const WINDMILL = { x: -192, z: 62, r: 13, y: 5 };     // among flower and wheat fields
export const MEADOW = { x: -182, z: 66, r: 62 };             // gentle ground for those fields
export const SWAMP = { x: 168, z: 142, r: 46 };              // low wet ground, dotted with ponds
export const LOOKOUT = { x: -21, z: -129, r: 7, y: 43 };     // on top of the cliff, beside the waterfall
export const PONDS = [ // still water in the swamp, same level as the river
  { x: 146, z: 150, r: 9 }, { x: 180, z: 118, r: 8 }, { x: 190, z: 152, r: 11 }, { x: 160, z: 174, r: 8 }, { x: 171, z: 143, r: 5 },
];

export const ROADS = [
  [[0, 12], [0, 55], [6, 78], [12, 84]],                 // south, to the lake dock
  [[12, 0], [56, 0], [85, -8], [120, -4]],               // east, into the deep forest
  [[0, -12], [0, -55], [-12, -80], [-21, -92]],          // north, to the waterfall viewpoint
  [[-12, 0], [-61, 0], [-87, 0], [-118, 14]],            // west, over the bridge
];
// Trails to the far places: [x, z, height]. The ground is shaped to these heights, so they are always walkable.
export const TRAILS = [
  [[120, -4, 1.5], [146, -30, 5], [147, -70, 10], [150, -110, 15], [170, -143, 20], [204, -143, 24], [199, -119, 26]],                       // up castle hill
  [[-118, 14, 1.5], [-148, 24, 3], [-170, 44, 4], [-185, 58, 5]],                                                                          // to the windmill
  [[120, -4, 1.5], [140, 34, 2], [140, 80, 1.5], [152, 116, 0.2], [159, 135, 0.2]],                                                          // down to the swamp
  [[-21, -92, 1], [14, -102, 5], [52, -120, 13], [70, -152, 21], [50, -184, 29], [14, -182, 36], [-10, -160, 41], [-20, -134, 43]],          // up to the lookout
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
/** Nearest point of a path: distance, and the path's own height there (0 when it has none). */
const near = { d: 0, y: 0 };
function nearest(path, x, z) {
  near.d = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az, ay = 0] = path[i - 1], [bx, bz, by = 0] = path[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < near.d) { near.d = d; near.y = ay + (by - ay) * t; }
  }
  return near;
}
const distToPath = (path, x, z) => nearest(path, x, z).d;
const boxed = (paths) => paths.map((path) => {
  const xs = path.map((p) => p[0]), zs = path.map((p) => p[1]);
  return { path, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
});
const roadBoxes = boxed(ROADS), trailBoxes = boxed(TRAILS);
/** At least this far from the path. Skips the exact sum for paths that are nowhere near. */
const boxDist = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
const pathsDist = (boxes, x, z) => {
  let best = Infinity;
  for (const b of boxes) if (boxDist(b, x, z) < best) best = Math.min(best, distToPath(b.path, x, z));
  return best;
};
/** Distance to the middle of the nearest road or trail. */
export const roadDist = (x, z) => Math.min(pathsDist(roadBoxes, x, z), pathsDist(trailBoxes, x, z));
/** Distance to the water's edge: negative in the water, positive on land. */
export const waterDist = (x, z) => {
  let d = Math.min(
    distToPath(RIVER, x, z) - RIVER_HALF,
    Math.hypot(x - POOL.x, z - POOL.z) - POOL.r,
    Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r,
  );
  for (const p of PONDS) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r);
  return d;
};

/** Ground height at any point. Everything on the map must sit on this. */
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  let h = smooth(VILLAGE_R, 95, r) * (fbm(x * 0.022 + 5, z * 0.022 + 5) * 11 - 2.2);
  // Bigger hills in the outer lands, then the mountains that close the map. The north climbs sooner.
  if (r > 125) h += smooth(125, 200, r) * fbm(x * 0.011 + 60, z * 0.011 + 23, 3) * 20;
  if (r > 225) {
    const ridge = 1 - Math.abs(fbm(x * 0.012 + 40, z * 0.012 + 40, 5) * 2 - 1);
    h += Math.pow(smooth(228, 400, r), 1.25) * (60 + ridge * ridge * 110);
  }
  if (z < -150) h += smooth(-150, -290, z) * smooth(150, 60, Math.abs(x + 10)) * 62;
  h = Math.max(h, r < VILLAGE_R ? 0 : -0.5);
  // Gentle ground for the fields, and low wet ground for the swamp.
  const meadow = 1 - smooth(MEADOW.r * 0.6, MEADOW.r * 1.25, Math.hypot(x - MEADOW.x, z - MEADOW.z));
  h = lerp(h, 2.5 + fbm(x * 0.03 + 8, z * 0.03 + 2, 2) * 4.5, meadow);
  const swamp = 1 - smooth(SWAMP.r * 0.75, SWAMP.r * 1.45, Math.hypot(x - SWAMP.x, z - SWAMP.z));
  h = lerp(h, fbm(x * 0.09 + 3, z * 0.09 + 70, 3) * 2.2 - 1.1, swamp);
  // Castle hill: flat on top.
  const hill = 1 - smooth(CASTLE.r, CASTLE.r + 44, Math.hypot(x - CASTLE.x, z - CASTLE.z) + (noise(x * 0.06, z * 0.06) - 0.5) * 7);
  h = lerp(h, CASTLE.y, hill);
  h = lerp(h, WINDMILL.y, 1 - smooth(WINDMILL.r, WINDMILL.r + 16, Math.hypot(x - WINDMILL.x, z - WINDMILL.z)));
  h = lerp(h, Math.max(0, Math.min(h, 2.5)), 1 - smooth(ROAD_HALF, 9, pathsDist(roadBoxes, x, z)));
  // The cliff the waterfall drops from.
  const side = Math.abs(x - FALLS.x);
  const away = smooth(44, 85, side); // further from the falls the cliff recedes, breaks up and gets lower
  const back = away * (6 + noise(x * 0.07, 3) * 16);
  const cliff = smooth(-115.5 - back, -119 - back - away * 16, z) * smooth(108, 52, side + (noise(x * 0.05 + 9, z * 0.05) - 0.5) * 34);
  h = lerp(h, Math.max(h, FALLS.topY + 2 + fbm(x * 0.08, z * 0.08) * 5 + away * (fbm(x * 0.05, z * 0.05 + 30) * 26 - 16)), cliff);
  h = lerp(h, LOOKOUT.y, 1 - smooth(LOOKOUT.r, LOOKOUT.r + 5, Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z)));
  // Nothing in front of the lookout may stand in the way of its view south.
  const front = (1 - smooth(9, 15, Math.abs(x - LOOKOUT.x))) * smooth(-132, -128, z);
  if (front > 0) h = lerp(h, Math.min(h, LOOKOUT.y - smooth(-125, -119, z) * 1.6), front);
  // Trails: cut and banked to their own height.
  for (const b of trailBoxes) {
    if (boxDist(b, x, z) > 15) continue;
    const n = nearest(b.path, x, z);
    h = lerp(h, n.y, 1 - smooth(ROAD_HALF + 0.6, 15, n.d));
  }
  // The stream feeding the falls, cut into the cliff top.
  const stream = (1 - smooth(FALLS.width / 2, FALLS.width / 2 + 3.5, side)) * smooth(-116, -118.5, z);
  h = lerp(h, FALLS.topY - 1 + Math.max(0, -z - 125) * 0.12, stream);
  // River, pool, lake and pond beds. The bank meets the water about 1 m outside the edge.
  const bed = (1 - smooth(-3.5, 4.5, waterDist(x, z))) * (1 - cliff);
  return lerp(h, WATER_Y - 2.4, bed);
}

/** True if nothing man-made or wet is within `margin` metres, so nature can grow here. */
export function isClear(x, z, margin = 1) {
  if (roadDist(x, z) < ROAD_HALF + margin || waterDist(x, z) < 1.5 + margin) return false;
  if (Math.hypot(x, z) < SQUARE_R + margin) return false;
  for (const p of [CASTLE, WINDMILL, LOOKOUT]) if (Math.hypot(x - p.x, z - p.z) < p.r + margin) return false;
  for (const l of LOTS) if (Math.hypot(x - l.x, z - l.z) < Math.hypot(l.w, l.d) / 2 + margin) return false;
  return true;
}
