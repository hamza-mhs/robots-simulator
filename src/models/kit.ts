// Low-level modelling kit. All units are millimetres. Y is up.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from './merge';

const cache = new Map<string, THREE.Material>();
export function mat(color: number, o: { metal?: number; rough?: number; opacity?: number; emissive?: number } = {}): THREE.MeshStandardMaterial {
  const k = `${color}|${o.metal ?? 0}|${o.rough ?? 0.6}|${o.opacity ?? 1}|${o.emissive ?? 0}`;
  let m = cache.get(k) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, metalness: o.metal ?? 0, roughness: o.rough ?? 0.6, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, emissive: o.emissive ?? 0 });
    cache.set(k, m);
  }
  return m;
}

export const C = {
  black: 0x1b1c1f, darkGrey: 0x2c2f34, grey: 0x7c838c, silver: 0xc9ced4, steel: 0x8e959c, brass: 0xc9a14a, gold: 0xd8b04a,
  white: 0xeef1f4, red: 0xd33a2c, brown: 0x6b3e26, orange: 0xef8a1f, yellow: 0xf2c230, ttYellow: 0xf3c11b,
  pcbBlue: 0x1f5fa8, pcbPurple: 0x5b2a86, pcbGreen: 0x1f6b3a, pcbBlack: 0x15171a, pcbTeal: 0x0f6f8c, pcbRed: 0xa8231f,
  servoBlue: 0x2d5fb3, petgOrange: 0xff7a1a, petgGrey: 0x3a3f46, petgWhite: 0xe8e8e2, acrylic: 0xa8d8e8, rubber: 0x202124, copper: 0xb8733a,
};

export function mesh(geo: THREE.BufferGeometry, m: THREE.Material, cast = true): THREE.Mesh {
  const x = new THREE.Mesh(geo, m);
  x.castShadow = cast; x.receiveShadow = true;
  return x;
}
/** Box centred at (x,y,z) with optional corner radius. */
export function box(w: number, h: number, d: number, m: THREE.Material, at: [number, number, number] = [0, 0, 0], r = 0): THREE.Mesh {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  const x = mesh(g, m);
  x.position.set(...at);
  return x;
}
/** Cylinder along Y, centred at `at`. */
export function cyl(r: number, h: number, m: THREE.Material, at: [number, number, number] = [0, 0, 0], seg = 24, r2?: number): THREE.Mesh {
  const x = mesh(new THREE.CylinderGeometry(r2 ?? r, r, h, seg), m);
  x.position.set(...at);
  return x;
}
export function group(name: string, ...kids: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  kids.forEach(k => g.add(k));
  return g;
}

/** Text decal (silkscreen, stickers) as a plane facing +Y. */
export function label(text: string, w: number, h: number, o: { fg?: string; bg?: string; size?: number; font?: string } = {}): THREE.Mesh {
  const cv = document.createElement('canvas');
  const s = 8;
  cv.width = Math.max(16, Math.round(w * s)); cv.height = Math.max(16, Math.round(h * s));
  const g = cv.getContext('2d')!;
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, cv.width, cv.height); }
  g.fillStyle = o.fg ?? '#ffffff';
  g.font = `${o.font ?? '600'} ${Math.round((o.size ?? h * 0.6) * s)}px Inter, Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lines = text.split('\n');
  lines.forEach((ln, i) => g.fillText(ln, cv.width / 2, cv.height / 2 + (i - (lines.length - 1) / 2) * (o.size ?? h * 0.6) * s * 1.15));
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: !o.bg, roughness: 0.7 });
  const x = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  x.rotation.x = -Math.PI / 2;
  x.name = 'label';
  return x;
}

/** Pin header: `n` pins × `rows`, 2.54 mm pitch, along X. Pins point up (+Y) from y=0. One merged mesh + plastic base. */
export function header(n: number, rows = 1, o: { pinLen?: number; down?: boolean; baseColor?: number; female?: boolean } = {}): THREE.Group {
  const p = 2.54, L = o.pinLen ?? 8.5;
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) {
    const g = new THREE.BoxGeometry(0.64, L, 0.64);
    g.translate((i - (n - 1) / 2) * p, (o.down ? -1 : 1) * (L / 2 - 1), (r - (rows - 1) / 2) * p);
    geos.push(g);
  }
  const pins = mesh(mergeGeometries(geos), mat(C.gold, { metal: 0.9, rough: 0.3 }));
  const base = box(n * p, o.female ? 8.5 : 2.5, rows * p, mat(o.baseColor ?? C.black, { rough: 0.7 }), [0, o.female ? 4.25 : (o.down ? -1.25 : 1.25), 0]);
  return group('header', pins, base);
}

/** Flexible cable as a tube through points, coloured strands side by side. */
export function cable(points: [number, number, number][], colors: number[], r = 0.55): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const n = colors.length;
  colors.forEach((c, i) => {
    const off = (i - (n - 1) / 2) * r * 2;
    const pts = curve.getPoints(Math.max(8, points.length * 6)).map((v, k, arr) => {
      const t = arr[Math.min(arr.length - 1, k + 1)].clone().sub(arr[Math.max(0, k - 1)]).normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(t).normalize();
      if (side.lengthSq() < 0.1) side.set(1, 0, 0);
      return v.clone().addScaledVector(side, off);
    });
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(12, pts.length), r, 6, false);
    g.add(mesh(tube, mat(c, { rough: 0.5 })));
  });
  g.name = 'cable';
  return g;
}

/** Extrude a 2D shape (in the XZ plane) upward by `t` mm. Used for PCBs and printed plates. */
export function plate(shape: THREE.Shape, t: number, m: THREE.Material, bevel = 0): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 18 });
  g.rotateX(-Math.PI / 2); // shape XY → world XZ, extrude along +Y; note shape +Y maps to world −Z
  return mesh(g, m);
}
export function roundedRect(w: number, d: number, r: number, cx = 0, cy = 0): THREE.Shape {
  const s = new THREE.Shape();
  const x = cx - w / 2, y = cy - d / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function circleHole(x: number, y: number, r: number): THREE.Path {
  const p = new THREE.Path();
  p.absarc(x, y, r, 0, Math.PI * 2, true);
  return p;
}
export function rectHole(cx: number, cy: number, w: number, d: number): THREE.Path {
  const p = new THREE.Path();
  p.moveTo(cx - w / 2, cy - d / 2); p.lineTo(cx - w / 2, cy + d / 2); p.lineTo(cx + w / 2, cy + d / 2); p.lineTo(cx + w / 2, cy - d / 2); p.lineTo(cx - w / 2, cy - d / 2);
  return p;
}

/** Register named electrical connection points (local coordinates) on a part, used to route 3D wires to exact pins. */
export function pins<T extends THREE.Object3D>(g: T, map: Record<string, [number, number, number]>): T {
  const cur = (g.userData.pins ?? {}) as Record<string, THREE.Vector3>;
  for (const [k, v] of Object.entries(map)) cur[k] = new THREE.Vector3(...v);
  g.userData.pins = cur;
  return g;
}
/** Pins along a header row: names[i] at start + i * step. */
export function row(names: string[], start: [number, number, number], step: [number, number, number]): Record<string, [number, number, number]> {
  const o: Record<string, [number, number, number]> = {};
  names.forEach((n, i) => { o[n] = [start[0] + step[0] * i, start[1] + step[1] * i, start[2] + step[2] * i]; });
  return o;
}
