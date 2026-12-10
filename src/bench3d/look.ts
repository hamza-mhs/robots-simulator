// Shared "studio" look for every 3D view: physically based materials, an image-based room light, AgX tone
// mapping and a soft key light with shadows. One place, so the bench, the robots and the card renders match.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
/** Studio reflections from a procedural room (no downloaded HDR file). */
export function studioEnv(r: THREE.WebGLRenderer): THREE.Texture {
  let t = envCache.get(r);
  if (!t) {
    const pm = new THREE.PMREMGenerator(r);
    t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    envCache.set(r, t);
  }
  return t;
}

export type Quality = 'low' | 'medium' | 'high';
/** Chosen once per browser: phones and small GPUs get the low tier (no soft shadows, 1x pixels). */
export function quality(): Quality {
  try { const q = localStorage.getItem('cl.quality'); if (q === 'low' || q === 'medium' || q === 'high') return q; } catch { /* storage unavailable */ }
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return coarse || mem <= 2 ? 'low' : 'medium';
}

export function makeRenderer(o: { alpha?: boolean; preserve?: boolean } = {}): THREE.WebGLRenderer {
  const q = quality();
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: !!o.alpha, preserveDrawingBuffer: !!o.preserve, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(q === 'low' ? 1 : q === 'medium' ? 1.5 : 2, window.devicePixelRatio || 1));
  r.toneMapping = THREE.AgXToneMapping;
  r.toneMappingExposure = 1.15;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = q !== 'low';
  r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}

/** Key + fill lights over a studio environment. `span` is the size of the scene in mm (sets the shadow box). */
export function studioLights(scene: THREE.Scene, r: THREE.WebGLRenderer, span = 200): { key: THREE.DirectionalLight } {
  scene.environment = studioEnv(r);
  scene.environmentIntensity = 0.5;
  const hemi = new THREE.HemisphereLight(0xf4f6fb, 0x1a1b1e, 0.35);
  const key = new THREE.DirectionalLight(0xfff8f0, 2.6);
  key.position.set(-span * 0.55, span * 1.25, span * 0.75);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  const s = span * 0.85;
  Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: span * 5 });
  const fill = new THREE.DirectionalLight(0xdbe6ff, 0.55); fill.position.set(span, span * 0.6, -span * 0.4);
  scene.add(hemi, key, key.target, fill);
  return { key };
}

// ── materials (shared; never mutate these, clone first) ──
const M = new Map<string, THREE.Material>();
export function pbr(key: string, o: { color: number | string; rough?: number; metal?: number; clearcoat?: number; opacity?: number; emissive?: number; side?: THREE.Side }): THREE.MeshPhysicalMaterial {
  let m = M.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color: o.color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, clearcoat: o.clearcoat ?? 0, clearcoatRoughness: 0.35,
      transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, emissive: o.emissive ?? 0, side: o.side ?? THREE.FrontSide,
    });
    M.set(key, m);
  }
  return m;
}
export const MAT = {
  board: () => pbr('board', { color: 0xf1eee6, rough: 0.72 }),
  blackPlastic: () => pbr('blackPlastic', { color: 0x1a1b1e, rough: 0.5 }),
  epoxy: () => pbr('epoxy', { color: 0x1c1c1f, rough: 0.42, clearcoat: 0.2 }),
  lead: () => pbr('lead', { color: 0xc9ccd2, rough: 0.28, metal: 1 }),
  tin: () => pbr('tin', { color: 0xd9dade, rough: 0.22, metal: 1 }),
  gold: () => pbr('gold', { color: 0xd8b45a, rough: 0.3, metal: 1 }),
  steel: () => pbr('steel', { color: 0xb8bcc4, rough: 0.32, metal: 1 }),
  alu: () => pbr('alu', { color: 0xc8ccd3, rough: 0.38, metal: 0.95 }),
  desk: () => pbr('desk', { color: 0x161719, rough: 0.95 }),
  burnt: () => pbr('burnt', { color: 0x2b211c, rough: 0.9 }),
};

/** A canvas-backed texture for printed text and markings. */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, anis = 4): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anis;
  return t;
}

export function disposeTree(o: THREE.Object3D) {
  o.traverse(x => {
    const m = x as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mt of mats) if (mt.userData.own) { (mt as THREE.MeshStandardMaterial).map?.dispose(); mt.dispose(); }
  });
}
/** Mark a material as belonging to one object (disposed with it). */
export const own = <T extends THREE.Material>(m: T): T => { m.userData.own = true; return m; };

/** Soft studio backdrop: a radial falloff from a lifted centre to near-black edges. */
export function studioBackdrop(inner = '#202125', outer = '#0d0d0f'): THREE.CanvasTexture {
  return canvasTex(512, 512, g => {
    const gr = g.createRadialGradient(256, 210, 20, 256, 256, 380);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  }, 1);
}
