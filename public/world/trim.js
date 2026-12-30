// Small joinery and ironwork shared by the village, the far places and the gallows. Used on High only.
import * as THREE from '/vendor/three/three.module.js';
import { turned } from './hard.js';
import { xf } from './kit.js';

const PI = Math.PI, IRON = 0x3c3c44;
const memo = {}, once = (key, make) => (memo[key] ||= make());
/** Forged nail (4 sides), rivet or wooden peg (6 sides): only the head, open below. Sits at y = 0, points along +y. */
export const stud = (r = 0.014, n = 4) => once(`s${r},${n}`, () => new THREE.ConeGeometry(r, r * 0.6, n, 1, true).translate(0, r * 0.3, 0));
/** Rotations [rx, ry, rz] that turn +y toward an axis. */
export const OUT = { y: [0, 0, 0], z: [PI / 2, 0, 0], x: [0, 0, -PI / 2], '-x': [0, 0, PI / 2], '-z': [-PI / 2, 0, 0] };
/** Ring with a square section round the y axis: hoops, tires, felloes. The outside may taper from r0 (below) to r1. */
export function band(r0, r1, h, thick, n = 12) {
  const y = h / 2, p = [[r0 - thick, -y], [r0, -y], [r1, y], [r1 - thick, y]];
  if (thick > 0.03) p.push(p[0]); // the inside shows too
  const g = new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), n).toNonIndexed();
  g.computeVertexNormals();
  return g;
}
/** Barrel, 0.9 high: bulging staves and a sunken lid. put(material, geometry, matrix, color). */
export function cask(put, x, y, z, s, wood, iron) {
  put('wood', once('cask', () => turned([[0.29, 0], [0.348, 0.2], [0.37, 0.45], [0.348, 0.7], [0.29, 0.9], [0.262, 0.9], [0.258, 0.865]], 12, 0.006, { faceted: true })), xf(x, y, z, 0, 0, 0, s), wood);
  for (const [h, a, b] of [[0.07, 0.311, 0.327], [0.27, 0.363, 0.367], [0.63, 0.367, 0.363], [0.83, 0.327, 0.311]]) {
    put('metal', once(`hoop${h}`, () => band(a + 0.006, b + 0.006, 0.05, 0.012)), xf(x, y + h * s, z, 0, 0, 0, s), iron);
    const t = PI / 12, r = ((a + b) / 2 + 0.006) * Math.cos(t);
    put('metal', stud(0.012, 5), xf(x + Math.sin(t) * r * s, y + h * s, z + Math.cos(t) * r * s, PI / 2, t, 0, s), iron);
  }
}
/** Spoked cart wheel with its axle along x: hub, spokes, felloes and an iron tire. M places it. */
export function wheel(put, M, r, wood, light, iron = 'metal') {
  const on = (mat, g, m, col) => put(mat, g, M.clone().multiply(m), col), side = [0, 0, PI / 2];
  on('wood', band(r - 0.015, r - 0.015, 0.085, 0.095, 18), xf(0, 0, 0, ...side), wood);
  on(iron, band(r, r, 0.07, 0.018, 18), xf(0, 0, 0, ...side), IRON);
  on('wood', turned([[0.06, -0.14], [0.085, -0.06], [0.09, 0.06], [0.06, 0.14]], 10, 0.008), xf(0, 0, 0, ...side), wood);
  for (const s of [-1, 1]) on(iron, band(0.078, 0.078, 0.03, 0.02, 10), xf(s * 0.105, 0, 0, ...side), IRON);
  for (let i = 0; i < 10; i++) { const a = i * PI / 5, q = r / 2; on('wood', new THREE.CylinderGeometry(0.02, 0.028, r - 0.14, 5, 1, true), xf(0, Math.cos(a) * q, Math.sin(a) * q, a), light); }
}
