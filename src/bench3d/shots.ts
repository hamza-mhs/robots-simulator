// One shared off-screen renderer (one WebGL context however many thumbnails a page shows) that turns 3D
// objects into cached data-URL images: part thumbnails, circuit cards, robot FRONT/SIDE views.
import * as THREE from 'three';
import { disposeTree, makeRenderer, studioLights } from './look';

let R: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; content: THREE.Group } | null = null;
function rig() {
  if (R) return R;
  const r = makeRenderer({ alpha: true, preserve: true });
  r.setPixelRatio(1);
  const scene = new THREE.Scene();
  studioLights(scene, r, 120);
  const content = new THREE.Group(); scene.add(content);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.5, 4000);
  R = { r, scene, cam, content };
  return R;
}
export const cache = new Map<string, string>();
const queue: (() => void)[] = [];
let busy = false;
function pump() {
  if (busy) return;
  const job = queue.shift(); if (!job) return;
  busy = true;
  const run = () => { try { job(); } catch (e) { console.warn('thumbnail render failed', e); } finally { busy = false; pump(); } };
  // a short timeout rather than requestIdleCallback: idle callbacks can starve while a 3D view is animating
  setTimeout(run, 0);
}

/** Render a set of objects to a data URL. `dir` is the camera direction (from target towards camera). */
/**
 * Frame the box's eight corners exactly: centre their projection and set the distance so the larger of the
 * width or height spans `fill` of the frame. The bounding sphere wastes the frame on long, flat robots and
 * crops tall ones (it fits the vertical field of view only).
 */
function fitBox(cam: THREE.PerspectiveCamera, box: THREE.Box3, dir: THREE.Vector3, fill: number) {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  const target = box.getCenter(new THREE.Vector3()), v = new THREE.Vector3();
  let dist = cam.position.distanceTo(target);
  for (let it = 0; it < 4; it++) {
    cam.position.copy(target).addScaledVector(dir, dist); cam.lookAt(target); cam.updateMatrixWorld(true);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of corners) { v.copy(p).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    // re-centre: move the target by the projected offset, measured at the target's depth
    const tanY = Math.tan((cam.fov * Math.PI) / 360), right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    target.addScaledVector(right, ((x0 + x1) / 2) * tanY * cam.aspect * dist).addScaledVector(up, ((y0 + y1) / 2) * tanY * dist);
    const span = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    dist *= span / fill;
  }
  cam.position.copy(target).addScaledVector(dir, dist); cam.lookAt(target);
}

export function renderShot(key: string, make: () => THREE.Object3D[], w: number, h: number, dir = new THREE.Vector3(-0.35, 0.95, 0.75), bg: string | null = null, o: { fov?: number; keep?: boolean; fill?: number; fit?: 'sphere' | 'box' } = {}): Promise<string> {
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  return new Promise(res => {
    queue.push(() => {
      try { shoot(); } catch (e) { res(''); throw e; }
    });
    pump();
    function shoot() {
      const { r, scene, cam, content } = rig();
      for (const o of make()) content.add(o);
      scene.background = bg ? new THREE.Color(bg) : null;
      // frame the subject only: floors and shadow-catchers are marked noFrame
      const box = new THREE.Box3();
      // only what's drawn: three's expandByObject also counts hidden children (armour, overlays, hidden decor)
      content.updateMatrixWorld(true);
      const mb = new THREE.Box3();
      for (const ch of content.children) if (!ch.userData.noFrame) ch.traverseVisible(o => { const g = (o as THREE.Mesh).geometry; if (!g || (o as THREE.Sprite).isSprite) return; if (!g.boundingBox) g.computeBoundingBox(); mb.copy(g.boundingBox!).applyMatrix4(o.matrixWorld); box.union(mb); });
      if (box.isEmpty()) box.setFromObject(content);
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      cam.fov = o.fov ?? 28; cam.aspect = w / h; cam.updateProjectionMatrix();
      const rad = s.length() / 2;
      const d = rad / Math.sin((cam.fov * Math.PI) / 360) * (w < h ? h / w : 1) * (o.fill ?? 0.92);
      cam.position.copy(c).addScaledVector(dir.clone().normalize(), d); cam.lookAt(c);
      if (o.fit === 'box') fitBox(cam, box, dir.clone().normalize(), o.fill ?? 0.86);
      r.setSize(w, h, false);
      r.render(scene, cam);
      const url = r.domElement.toDataURL(bg ? 'image/jpeg' : 'image/png', 0.86);
      for (const c of [...content.children]) { content.remove(c); if (!o.keep) disposeTree(c); }
      cache.set(key, url); res(url);
    }
  });
}

