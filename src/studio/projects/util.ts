import * as THREE from 'three';
import type { Asm } from '../../models/assembly';
import type { CodeLine } from '../types';

export const L = (t: string, n?: string): CodeLine => ({ t, n });
/** Hide parts that the old models used as decorative wiring (the studio draws real wires instead). */
/** Hide parts this variant doesn't use, together with their own screws/spacers ("hcsr04.screw0"…). */
export function hideDecor(asm: Asm, keys: string[]) {
  const hid = asm.parts.filter(p => keys.includes(p.key) || keys.includes(p.inst ?? ''));
  const pre = hid.map(p => p.inst).filter((x): x is string => !!x).map(x => x + '.');
  asm.parts.filter(p => hid.includes(p) || (p.inst && pre.some(q => p.inst!.startsWith(q)))).forEach(p => { p.obj.visible = false; p.obj.userData.decor = true; });
}

const propMat = new THREE.MeshStandardMaterial({ color: 0x55555c, roughness: 0.9 });
export function block(w: number, h: number, d: number, x: number, z: number, m: THREE.Material = propMat) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, h / 2, z); b.castShadow = true; b.receiveShadow = true; return b;
}
/** Axis-aligned obstacles for simple 2D ray casts. */
export interface Rect { x0: number; x1: number; z0: number; z1: number }
export const rectOf = (m: THREE.Mesh): Rect => { const p = (m.geometry as THREE.BoxGeometry).parameters; return { x0: m.position.x - p.width / 2, x1: m.position.x + p.width / 2, z0: m.position.z - p.depth / 2, z1: m.position.z + p.depth / 2 }; };
/** Distance from (x,z) along heading a (radians, 0 = +x, +a turns toward +z) to the nearest rectangle, or max. */
export function rayDist(x: number, z: number, a: number, rects: Rect[], max = 4000): number {
  const dx = Math.cos(a), dz = Math.sin(a);
  let best = max;
  for (const r of rects) {
    let t0 = -Infinity, t1 = Infinity;
    for (const [o, d, lo, hi] of [[x, dx, r.x0, r.x1], [z, dz, r.z0, r.z1]] as const) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = Infinity; break; } continue; }
      const ta = (lo - o) / d, tb = (hi - o) / d;
      t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (t0 <= t1 && t1 > 0) best = Math.min(best, Math.max(0, t0));
  }
  return best;
}
/** Canvas-backed texture for small screens (OLED, round TFT). */
export function screenTexture(mesh: THREE.Mesh, w: number, h: number) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  mesh.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  return { cv, g: cv.getContext('2d')!, tex };
}
