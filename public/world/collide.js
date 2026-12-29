// Player collision: capsule against circles, rotated boxes, walkable surfaces and the terrain. Pure logic.
import { heightAt, waterDist, WATER_Y, PLAY_R } from './layout.js';

export const RADIUS = 0.35, HEIGHT = 1.75, GRAVITY = 14;
const STEP = 0.45, SURF_STEP = 0.6, CELL = 6, MAX_SUB = 0.1;
const STEEP = Math.tan(48 * Math.PI / 180), BANK = Math.tan(66 * Math.PI / 180); // steepest climb, and out of the water
export const FLOAT = 1.3;                  // how deep a swimmer's feet hang below the surface
const SWIM_Y = WATER_Y - FLOAT;
/** Is someone with their feet here swimming? */
export const swims = (x, y, z) => y < SWIM_Y + 0.35 && heightAt(x, z) < SWIM_Y;
const key = (i, k) => (i + 512) * 1024 + (k + 512);

export function createCollision(colliders) {
  const grid = new Map(), EMPTY = [];
  for (const c of colliders) {
    const o = { c, cos: Math.cos(c.rot || 0), sin: Math.sin(c.rot || 0) };
    const ex = c.type === 'circle' ? c.r : Math.abs(o.cos) * c.hw + Math.abs(o.sin) * c.hd;
    const ez = c.type === 'circle' ? c.r : Math.abs(o.sin) * c.hw + Math.abs(o.cos) * c.hd;
    const m = RADIUS + 0.1;
    for (let i = Math.floor((c.x - ex - m) / CELL); i <= Math.floor((c.x + ex + m) / CELL); i++)
      for (let k = Math.floor((c.z - ez - m) / CELL); k <= Math.floor((c.z + ez + m) / CELL); k++) {
        const id = key(i, k);
        if (!grid.has(id)) grid.set(id, []);
        grid.get(id).push(o);
      }
  }
  const near = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || EMPTY;
  // World point to a box's local frame (inverse of a three.js y rotation).
  let lx = 0, lz = 0;
  const local = (o, x, z) => {
    const dx = x - o.c.x, dz = z - o.c.z;
    lx = o.cos * dx - o.sin * dz;
    lz = o.sin * dx + o.cos * dz;
  };
  const inside = (o, x, z, pad) => {
    const c = o.c;
    if (c.type === 'circle') return Math.hypot(x - c.x, z - c.z) <= c.r + pad;
    local(o, x, z);
    return Math.abs(lx) <= c.hw + pad && Math.abs(lz) <= c.hd + pad;
  };

  /** Highest non-terrain thing that can be stood on here, or -Infinity. */
  function supportAt(x, z, feetY) {
    let best = -Infinity;
    for (const o of near(x, z)) {
      const c = o.c;
      if (c.type === 'surface') {
        if (!inside(o, x, z, 0)) continue;
        const h = c.heightAt(lx, lz);
        if (h <= feetY + SURF_STEP && h > best) best = h;
      } else if (c.y1 <= feetY + STEP && c.y1 > best && inside(o, x, z, 0.1)) best = c.y1;
    }
    return best;
  }
  const groundAt = (x, z, feetY) => Math.max(heightAt(x, z), supportAt(x, z, feetY));

  // Pushes p {x,z} out of one solid; returns how deep it was.
  function pushOut(o, p, feetY) {
    const c = o.c;
    if (c.type === 'surface' || c.y0 >= feetY + HEIGHT || c.y1 <= feetY + STEP) return 0;
    if (c.type === 'circle') {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), pen = c.r + RADIUS - d;
      if (pen <= 0) return 0;
      const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
      p.x += nx * pen; p.z += nz * pen;
      return pen;
    }
    local(o, p.x, p.z);
    let px = 0, pz = 0, pen;
    const ox = Math.abs(lx) - c.hw, oz = Math.abs(lz) - c.hd;
    if (ox <= 0 && oz <= 0) { // centre inside: leave by the nearest face
      if (ox > oz) { pen = RADIUS - ox; px = lx < 0 ? -pen : pen; }
      else { pen = RADIUS - oz; pz = lz < 0 ? -pen : pen; }
    } else {
      const dx = lx - Math.max(-c.hw, Math.min(c.hw, lx)), dz = lz - Math.max(-c.hd, Math.min(c.hd, lz));
      const d = Math.hypot(dx, dz);
      pen = RADIUS - d;
      if (pen <= 0) return 0;
      px = dx / d * pen; pz = dz / d * pen;
    }
    p.x += o.cos * px + o.sin * pz;
    p.z += -o.sin * px + o.cos * pz;
    return pen;
  }
  function resolve(p, feetY) {
    for (let it = 0; it < 3; it++) {
      let any = false;
      for (const o of near(p.x, p.z)) if (pushOut(o, p, feetY) > 1e-4) any = true;
      if (!any) break;
    }
    const r = Math.hypot(p.x, p.z);
    if (r > PLAY_R) { p.x *= PLAY_R / r; p.z *= PLAY_R / r; }
    return p;
  }
  const probe = { x: 0, z: 0 };
  const depth = (x, z, feetY) => {
    let worst = 0;
    for (const o of near(x, z)) { probe.x = x; probe.z = z; worst = Math.max(worst, pushOut(o, probe, feetY)); }
    return worst;
  };

  // Would going from (ax,az) to (bx,bz) climb too steep a slope?
  let gx = 0, gz = 0;
  function terrainStops(ax, az, bx, bz, feetY) {
    const h = heightAt(bx, bz), sup = supportAt(bx, bz, feetY);
    const e = 0.3;
    gx = (heightAt(bx + e, bz) - heightAt(bx - e, bz)) / (2 * e);
    gz = (heightAt(bx, bz + e) - heightAt(bx, bz - e)) / (2 * e);
    const slope = Math.hypot(gx, gz), len = Math.hypot(bx - ax, bz - az);
    if (slope <= STEEP || h <= feetY - 1 || sup >= h - 0.05 || len < 1e-7) return false;
    if (slope <= BANK && waterDist(bx, bz) < 5) return false;
    return ((bx - ax) * gx + (bz - az) * gz) / (len * slope) > 0.05;
  }
  const next = { x: 0, z: 0 };
  function tryStep(pos, dx, dz) {
    next.x = pos.x + dx; next.z = pos.z + dz;
    resolve(next, pos.y);
    // Never squeeze deeper into a solid than we already were.
    const d = depth(next.x, next.z, pos.y);
    if (d > 0.05 && d > depth(pos.x, pos.z, pos.y)) return false;
    if (terrainStops(pos.x, pos.z, next.x, next.z, pos.y)) return false;
    pos.x = next.x; pos.z = next.z;
    return true;
  }
  function horizontal(pos, dx, dz) {
    if (tryStep(pos, dx, dz)) return;
    const g2 = gx * gx + gz * gz; // slide along the contour of the slope or shore
    if (g2 > 1e-8) {
      const k = (dx * gx + dz * gz) / g2;
      if (tryStep(pos, dx - gx * k, dz - gz * k)) return;
    }
    if (!tryStep(pos, dx, 0)) tryStep(pos, 0, dz);
  }

  /**
   * Moves pos (feet position, mutated) by dx,dz. state {vy, grounded, swim} adds gravity, step-up, landing and floating;
   * without it the feet are simply put on the ground.
   */
  function move(pos, dx, dz, dt, state) {
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(dx, dz) / MAX_SUB, dt / 0.02)));
    for (let i = 0; i < n; i++) {
      horizontal(pos, dx / n, dz / n);
      const ground = groundAt(pos.x, pos.z, pos.y);
      const wasIn = state && state.swim;
      if (state) state.swim = ground < SWIM_Y && pos.y < SWIM_Y + 0.35 && state.vy < 2.5;
      if (!state) pos.y = ground;
      else if (state.swim) { // the water pushes up until the head is out
        const h = dt / n;
        state.grounded = false;
        state.vy += ((SWIM_Y - pos.y) * 22 - state.vy * 7) * h;
        pos.y = Math.max(ground, pos.y + state.vy * h);
      } else if (wasIn && state.vy < 2.5 && pos.y - ground <= STEP) { pos.y = ground; state.vy = 0; state.grounded = true; } // feet touch the bank
      else if (state.grounded && state.vy <= 0 && pos.y - ground <= STEP) { pos.y = ground; state.vy = 0; }
      else {
        const h = dt / n;
        pos.y += state.vy * h - GRAVITY * h * h / 2;
        state.vy -= GRAVITY * h;
        state.grounded = false;
        if (pos.y <= ground && state.vy <= 0) { pos.y = ground; state.vy = 0; state.grounded = true; }
        else if (pos.y < ground) pos.y = ground;
      }
    }
    return pos;
  }

  function blocked(x, z, feetY) {
    if (Math.hypot(x, z) > PLAY_R) return true;
    if (heightAt(x, z) < SWIM_Y && supportAt(x, z, feetY) < SWIM_Y) return true;
    return depth(x, z, feetY) > 0.01;
  }

  /** Approximate distance along the unit vector dir before hitting something (for the camera). */
  function rayDistance(from, dir, max) {
    const STRIDE = 0.2;
    for (let t = STRIDE; t < max + STRIDE; t += STRIDE) {
      const d = Math.min(t, max);
      const x = from.x + dir.x * d, y = from.y + dir.y * d, z = from.z + dir.z * d;
      let hit = y < heightAt(x, z) + 0.15 || y < WATER_Y + 0.15;
      if (!hit) for (const o of near(x, z)) {
        const c = o.c;
        if (c.type === 'surface') {
          if (inside(o, x, z, 0)) { const h = c.heightAt(lx, lz); hit = y < h + 0.15 && y > h - 0.6; }
        } else hit = y > c.y0 - 0.15 && y < c.y1 + 0.15 && inside(o, x, z, 0.18);
        if (hit) break;
      }
      if (hit) return Math.max(0, d - STRIDE);
    }
    return max;
  }

  return { move, groundAt, blocked, rayDistance };
}
