// Mechanical interference between printed parts in the assembled robot: do two pieces of plastic try to
// occupy the same space? Parts that merely touch (a bracket screwed to a plate) share a surface and
// have ~0 overlapping volume; parts that interpenetrate have real volume in common. We estimate that
// volume by sampling a grid over the region where the two parts' boxes overlap and testing each point
// for being inside both closed meshes (ray-crossing parity).
import * as THREE from 'three';
import { printableMeshes } from './printcheck';

export interface Solid { name: string; tri: Float32Array; box: [number, number, number, number, number, number] }

/** Printable triangles of one placed part instance, in the assembly's frame (mm). */
export function solidOf(root: THREE.Object3D, part: THREE.Object3D, key: string, name: string): Solid {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), out: number[] = [];
  for (const m of printableMeshes(part, key)) {
    m4.multiplyMatrices(inv, m.matrixWorld);
    const g = m.geometry as THREE.BufferGeometry, pos = g.getAttribute('position'), idx = g.getIndex();
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m4); out.push(v.x, v.y, v.z); }
  }
  const tri = new Float32Array(out);
  const box: Solid['box'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], tri[i + k]); box[k + 3] = Math.max(box[k + 3], tri[i + k]); }
  return { name, tri, box };
}

// a ray direction that is unlikely to run exactly along an edge or face of axis-aligned CAD geometry
const D = [1, 0.000731, 0.000397];
function inside(t: Float32Array, p: [number, number, number]): boolean {
  let n = 0;
  for (let i = 0; i < t.length; i += 9) {
    // Möller–Trumbore
    const e1x = t[i + 3] - t[i], e1y = t[i + 4] - t[i + 1], e1z = t[i + 5] - t[i + 2];
    const e2x = t[i + 6] - t[i], e2y = t[i + 7] - t[i + 1], e2z = t[i + 8] - t[i + 2];
    const px = D[1] * e2z - D[2] * e2y, py = D[2] * e2x - D[0] * e2z, pz = D[0] * e2y - D[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, sx = p[0] - t[i], sy = p[1] - t[i + 1], sz = p[2] - t[i + 2];
    const u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const w = (D[0] * qx + D[1] * qy + D[2] * qz) * inv; if (w < 0 || u + w > 1) continue;
    if ((e2x * qx + e2y * qy + e2z * qz) * inv > 0) n++;
  }
  return n % 2 === 1;
}

/** Estimated common volume (mm³) of two closed solids, sampled every `step` mm. */
export function overlapVolume(a: Solid, b: Solid, step = 1): number { return overlap(a, b, step).volume; }
/** Common volume and where it is (centroid and extent of the shared points). */
export function overlap(a: Solid, b: Solid, step = 1): { volume: number; at: [number, number, number] | null; size: [number, number, number] | null } {
  const lo = [0, 1, 2].map(k => Math.max(a.box[k], b.box[k])), hi = [0, 1, 2].map(k => Math.min(a.box[k + 3], b.box[k + 3]));
  if (hi.some((h, k) => h - lo[k] <= step)) return { volume: 0, at: null, size: null }; // boxes only touch: no volume to share
  let n = 0; const sum = [0, 0, 0], mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let x = lo[0] + step / 2; x < hi[0]; x += step)
    for (let y = lo[1] + step / 2; y < hi[1]; y += step)
      for (let z = lo[2] + step / 2; z < hi[2]; z += step) {
        const p: [number, number, number] = [x, y, z];
        if (inside(a.tri, p) && inside(b.tri, p)) { n++; for (let k = 0; k < 3; k++) { sum[k] += p[k]; mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); } }
      }
  if (!n) return { volume: 0, at: null, size: null };
  const r = (x: number) => Math.round(x * 10) / 10;
  return { volume: n * step ** 3, at: [r(sum[0] / n), r(sum[1] / n), r(sum[2] / n)], size: [r(mx[0] - mn[0] + step), r(mx[1] - mn[1] + step), r(mx[2] - mn[2] + step)] };
}

export interface Clash { a: string; b: string; volume: number; at: [number, number, number]; size: [number, number, number] }
/** Every pair of solids sharing more than `minVolume` mm³. */
export function clashes(solids: Solid[], minVolume = 20, step = 1): Clash[] {
  const out: Clash[] = [];
  for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
    const o = overlap(solids[i], solids[j], step);
    if (o.volume > minVolume) out.push({ a: solids[i].name, b: solids[j].name, volume: o.volume, at: o.at!, size: o.size! });
  }
  return out;
}
