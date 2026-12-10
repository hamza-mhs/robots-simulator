// Parametric 3D-printable parts. Every part is a single mesh in millimetres so it can be exported as an STL.
import * as THREE from 'three';
import { mergeGeometries } from './merge';
import { SERVO } from './components';
import { circleHole, mat, mesh, pins } from './kit';

/** Extrude a shape drawn in the XY plane along +Z by t (no rotation). */
/**
 * three.js's ExtrudeGeometry only re-orders hole windings when it has to reverse the outline, so a
 * clockwise outline with clockwise holes produces hole walls facing inward (found by the printcheck
 * winding test). Give every hole the opposite winding to its outline, as polygons at the extrusion's
 * own curve resolution.
 */
export function orientHoles(s: THREE.Shape, segments = 20): THREE.Shape {
  const cw = THREE.ShapeUtils.isClockWise(s.getPoints(segments));
  s.holes = s.holes.map(h => {
    const pts = h.getPoints(segments);
    if (pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-9) pts.pop();
    if (THREE.ShapeUtils.isClockWise(pts) !== cw) return h;
    const p = new THREE.Path(); pts.reverse().forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); p.closePath();
    return p;
  });
  return s;
}
export function exXY(s: THREE.Shape, t: number, z0 = 0, bevel = 0.4) {
  orientHoles(s);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 20 });
  g.translate(0, 0, z0);
  return g;
}
/** Extrude a shape drawn in the XZ plane (shape-x → x, shape-y → z) upward along +Y. */
export function exXZ(s: THREE.Shape, t: number, y0 = 0, bevel = 0.4) {
  orientHoles(s);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 20 });
  // (x, y, z) → (x, z, y): shape-y becomes world +z and the extrusion goes up. That's a mirror, so fix the winding.
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), z = pos.getZ(i); pos.setY(i, z); pos.setZ(i, y); }
  flip(g);
  g.translate(0, y0, 0);
  return g;
}
function flip(g: THREE.BufferGeometry) {
  const idx = g.index;
  if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
  else {
    for (const name of Object.keys(g.attributes)) {
      const at = g.attributes[name] as THREE.BufferAttribute, n = at.itemSize;
      for (let i = 0; i < at.count; i += 3) for (let k = 0; k < n; k++) { const v = at.array[(i + 1) * n + k]; (at.array as Float32Array)[(i + 1) * n + k] = at.array[(i + 2) * n + k]; (at.array as Float32Array)[(i + 2) * n + k] = v; }
    }
  }
  g.computeVertexNormals();
}
export function boxG(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
export function poly(pts: [number, number][]) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}
export function rotRectHole(cx: number, cy: number, w: number, h: number, a: number) {
  const p = new THREE.Path();
  const c = Math.cos(a), s = Math.sin(a);
  const pts = [[-w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
/**
 * Printed leg link (thigh, shin, upper arm): rounded bosses at both joints, joined by straight sides, a horn
 * screw pattern at the top joint, a pivot hole at the bottom one and a lightening slot between. Joint A at the
 * origin, joint B at (0, -len); t thick, centred on z = 0. One closed shell, so it exports as an STL.
 */
export function legLinkG(len: number, rA: number, rB: number, t: number) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rA, 0, Math.PI, false);
  s.lineTo(-rB, -len);
  s.absarc(0, -len, rB, Math.PI, Math.PI * 2, false);
  s.lineTo(rA, 0);
  s.holes.push(circleHole(0, 0, 1.3), circleHole(0, 0 - rA * 0.62, 0.8), circleHole(0, -len, 1.3));
  const slot = len - rA - rB - 8, sw = Math.min(rA, rB) * 0.75;
  if (slot > 6 && sw > 2.5) s.holes.push(rotRectHole(0, -rA - 4 - slot / 2, sw, slot, 0));
  const b = Math.min(0.5, t / 5);
  return exXY(s, t - 2 * b, -t / 2 + b, b);
}
/**
 * Printed plastic. The visual mesh shows 0.2 mm FDM layer lines (along the part's modelled up axis, which is how
 * plates and brackets print; a slicer may orient other parts differently). They're drawn in the shader only, so
 * the geometry exported as STL stays the clean print mesh, and they fade out before they'd shimmer at a distance.
 */
const petgCache = new Map<number, THREE.MeshStandardMaterial>();
export const LAYER_MM = 0.2;
export const PETG = (c: number): THREE.MeshStandardMaterial => {
  let m = petgCache.get(c);
  if (m) return m;
  m = mat(c, { rough: c === 0xe7e1d4 ? 0.58 : 0.5 }).clone();
  m.userData.fdm = true;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLayer; varying vec3 vUpV;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLayer = position.y / ${LAYER_MM.toFixed(2)}; vUpV = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLayer; varying vec3 vUpV;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fdmW = fwidth(vLayer);
        float fdmFade = clamp(1.45 - fdmW * 3.0, 0.0, 1.0);
        float fdmRidge = sin(vLayer * 6.2831853);
        diffuseColor.rgb *= 1.0 - 0.05 * (0.5 + 0.5 * fdmRidge) * fdmFade;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 fdmT = vUpV - dot(vUpV, normal) * normal;
        normal = normalize(normal - 0.22 * fdmFade * cos(vLayer * 6.2831853) * fdmT);`);
  };
  m.customProgramCacheKey = () => 'fdm-layers';
  petgCache.set(c, m);
  return m;
};
// Two-tone product look (graphite structure, warm off-white shells), as in the reference product sheets.
export const FILAMENT = { body: 0x3a3d43, leg: 0xe7e1d4, tip: 0x1b1c1f, deck: 0x2c3036 };

// ───────────────────────── hexapod ─────────────────────────
export const HEX = { mountR: 60, plateR: 74, legYaw: [45, 90, 135, -135, -90, -45], coxa: 30, femur: 50, tibia: 75, plateGap: 21, plateT: 3 };

/** Body plate outline: an elongated octagon around the six leg mounts. Shape-y = world z. */
function bodyOutline() {
  const pts: [number, number][] = [];
  for (const a of [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
    const r = a === 0 ? 58 : a === 180 ? 66 : a % 90 === 0 ? 70 : 74;
    pts.push([r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)]);
  }
  return poly(pts);
}
export const HEX_STANDOFFS: [number, number][] = [[42, 0], [-42, 0], [20, 34], [20, -34], [-20, 34], [-20, -34]];
const standoffXY = HEX_STANDOFFS;
/** Where each coxa servo's lead comes up through the top plate (x, z), same order as legYaw. Front legs are turned aside so the slot misses the servo boards. */
export const HEX_SLOTS: [number, number][] = [[36 * Math.cos(1.2566), 36 * Math.sin(1.2566)], [0, 34], [-24, 24], [-24, -24], [0, -34], [36 * Math.cos(1.2566), -36 * Math.sin(1.2566)]];
/** Servo boards on the top plate: centre x, z (board A right legs at −z, board B at +z). */
export const HEX_PCA: [number, number][] = [[12, -15], [12, 15]];
/** Electronics deck standoffs (x, z) on the top plate. */
export const HEX_DECK_POSTS: [number, number][] = [[-42, 18], [-42, -18], [47.5, 10], [47.5, -10]];

/** Bottom plate: carries the 6 coxa servos (case cut-outs, servos hang from their tabs). */
export function hexBottomPlate() {
  const s = bodyOutline();
  const d = SERVO.MG90S;
  HEX.legYaw.forEach(deg => {
    const a = (deg * Math.PI) / 180, cr = HEX.mountR - (d.L / 2 - d.off);
    s.holes.push(rotRectHole(cr * Math.cos(a), cr * Math.sin(a), d.L + 0.6, d.W + 0.6, a));
    for (const t of [-1, 1]) { const r = HEX.mountR - (d.L / 2 - d.off) + t * (d.tabL / 2 - 2.6); s.holes.push(circleHole(r * Math.cos(a), r * Math.sin(a), 1.1)); }
  });
  standoffXY.forEach(([x, y]) => s.holes.push(circleHole(x, y, 1.65)));
  s.holes.push(rotRectHole(-2, 0, 14, 8, 0), rotRectHole(-2, 18.1, 22, 2.4, 0), rotRectHole(-2, -18.1, 22, 2.4, 0)); // power wire pass-through + battery strap slots
  return mesh(exXZ(s, HEX.plateT, 0), PETG(FILAMENT.body));
}
/** Top plate: holds the servo tops in place and carries the PCA9685 boards, UBEC and switch. */
export function hexTopPlate(extraHoles: [number, number][] = []) {
  const s = bodyOutline();
  extraHoles.forEach(([x, z]) => s.holes.push(circleHole(x, z, 1.65)));
  standoffXY.forEach(([x, y]) => s.holes.push(circleHole(x, y, 1.65)));
  HEX_SLOTS.forEach(([x, z]) => s.holes.push(rotRectHole(x, z, 6, 6, 0))); // servo lead pass-throughs
  for (const [cx, cz] of HEX_PCA) for (const [dx, dz] of [[-27.9, -9.5], [27.9, -9.5], [-27.9, 9.5], [27.9, 9.5]]) s.holes.push(circleHole(cx + dx, cz + dz, 1.35));
  HEX_DECK_POSTS.forEach(([x, z]) => s.holes.push(circleHole(x, z, 1.65)));
  s.holes.push(rotRectHole(-56, 0, 13.4, 19.4, 0)); // rocker switch cut-out
  s.holes.push(rotRectHole(-2, 0, 14, 8, 0)); // power wires down to the UBEC
  const m = mesh(exXZ(s, HEX.plateT, 0), PETG(FILAMENT.body));
  // routing points for the leg leads (plate frame: y = 0 is the underside of the top plate)
  const p: Record<string, [number, number, number]> = {};
  HEX.legYaw.forEach((deg, i) => {
    const a = ((deg - 14) * Math.PI) / 180, [sx, sz] = HEX_SLOTS[i];
    p['gap' + i] = [56 * Math.cos(a), -HEX.plateGap / 2 - 1, 56 * Math.sin(a)];
    p['under' + i] = [sx, -3, sz];
    p['slot' + i] = [sx * 0.95, HEX.plateT + 3, sz * 0.95];
  });
  return pins(m, p);
}
/** Electronics deck: lifts ESP32 + IMU above the servo drivers. */
export function hexDeck() {
  // narrowed to |z| ≤ 18.6 over x −14…38: the servo plugs on both PCA9685 boards stand ~22 mm tall at |z| 19.5–24.6 and need to clear the deck
  const s = poly([[-49, -24], [-16, -24], [-13.5, -18.6], [38, -18.6], [52, -12], [52, 12], [38, 18.6], [-13.5, 18.6], [-16, 24], [-49, 24]]);
  HEX_DECK_POSTS.forEach(([x, y]) => s.holes.push(circleHole(x, y, 1.65)));
  s.holes.push(rotRectHole(-5, 0, 16, 8, 0));
  return mesh(exXZ(s, 2.4, 0), PETG(FILAMENT.deck));
}
/** Coxa bracket: bolts to the coxa servo horn, cradles the femur servo by its tabs. Origin = coxa shaft tip. */
export function hexCoxa() {
  const d = SERVO.MG90S;
  // horn plate on top (y −4.8…−1.8): round end on the coxa horn, widening to cover the femur servo
  const topS = new THREE.Shape();
  topS.absarc(0, 0, 8, Math.PI / 2, Math.PI * 1.5, false);
  // over the femur servo (x ≥ 18) the plate stops at z = 0.6 (1.0 with its bevel): the femur bar (from z 1.4 with its bevel) swings there about its
  // pivot at x = 30, and its 10.5 mm round end used to pass through this plate (found by the interference check)
  topS.lineTo(18, -8); topS.lineTo(18, -14); topS.lineTo(42, -14); topS.lineTo(42, 0.6); topS.lineTo(18, 0.6); topS.lineTo(18, 8); topS.lineTo(0, 8);
  topS.holes.push(circleHole(0, 0, 1.5), circleHole(8, 0, 0.9), circleHole(14, 0, 0.9));
  const plateG = exXZ(topS, 3, -4.8);
  // tab plate: vertical, in the plane z ∈ [−14, −11.5], with a cut-out for the femur servo case
  const fx = HEX.coxa, fy = -12;
  const tp = poly([[18, -1.8], [42, -1.8], [42, -37], [18, -37]]);
  tp.holes.push(rotRectHole(fx, fy - (d.L / 2 - d.off), d.W + 0.6, d.L + 0.6, 0));
  tp.holes.push(circleHole(fx, fy + 8.35, 1.1), circleHole(fx, fy - 18.95, 1.1)); // servo tab screw holes
  const tabG = exXY(tp, 2.5, -15.25);
  // side wall joining the two plates (strength + cable guide)
  const wall = boxG(18, 42, -4.8, -1.8, -15.25, -12.75);
  const g = mergeGeometries([plateG.toNonIndexed(), tabG.toNonIndexed(), wall.toNonIndexed()]);
  // cable clips: leads from the thigh and knee servos are zip-tied here on their way to the body
  return pins(mesh(g, PETG(FILAMENT.leg)), { clipLow: [43.5, -30, -17], clipHigh: [30, 1.5, -19.5] });
}
/** Femur: a bar joining the femur servo horn (x = 0) to the tibia servo horn (x = 50). Origin = femur shaft tip, bar in z ∈ [1.8, 4.8]. */
export function hexFemur() {
  const L = HEX.femur;
  // ends of radius 10.5 so the horn screw holes 8 mm from each pivot sit INSIDE the part (they used to fall outside it)
  const R = 10.5, a0 = Math.asin(7 / R), xj = R * Math.cos(a0);
  const s = new THREE.Shape();
  s.absarc(0, 0, R, a0, Math.PI * 2 - a0, false);
  s.lineTo(L - xj, -7); s.absarc(L, 0, R, Math.PI + a0, Math.PI * 3 - a0, false); s.lineTo(xj, 7);
  for (const x of [0, L]) { s.holes.push(circleHole(x, 0, 1.4)); s.holes.push(circleHole(x + 8, 0, 0.9)); s.holes.push(circleHole(x - 8, 0, 0.9)); }
  s.holes.push(rotRectHole(L / 2, 0, 18, 6, 0)); // lightening slot
  const g = mergeGeometries([exXY(s, 3, 1.8).toNonIndexed(), boxG(8, L - 8, -7, -5.5, 1.8, 7).toNonIndexed(), boxG(8, L - 8, 5.5, 7, 1.8, 7).toNonIndexed()]);
  return pins(mesh(g, PETG(FILAMENT.leg)), { clip: [L / 2, 0, 8.5] });
}
/** Tibia: a sleeve around the tibia servo plus a tapered blade to the foot. Origin = tibia joint axis; servo case occupies x ∈ [−6.1, 16.7], z ∈ [13.5, 36.2]. */
export function hexTibia() {
  const d = SERVO.MG90S, z0 = 13.5, z1 = z0 + d.H, cx = d.L / 2 - d.off;
  const tabFace = z0 + d.tabY - d.tabT / 2; // the tabs' shaft-side face rests on two pads
  const x0 = cx - d.tabL / 2 - 0.5, x1 = cx + d.tabL / 2 + 0.5; // pads reach past the tab ends
  const parts = [
    boxG(x0, x1, -8.4, -6.4, tabFace - 2.5, z1 + 2), boxG(x0, x1, 6.4, 8.4, tabFace - 2.5, z1 + 2), // side walls (case is 12.2 wide: 0.3 mm clearance)
    boxG(x0, x1, -8.4, 8.4, z1, z1 + 2), // back wall
    boxG(x0, -d.off - 0.3, -6.4, 6.4, tabFace - 2.5, tabFace), boxG(d.L - d.off + 0.3, x1, -6.4, 6.4, tabFace - 2.5, tabFace), // tab pads either side of the case
  ];
  const blade = poly([[x1 - 1, -8], [HEX.tibia - 4, -3.2], [HEX.tibia, 0], [HEX.tibia - 4, 3.2], [x1 - 1, 8]]);
  blade.holes.push(rotRectHole(44, 0, 14, 4, 0));
  const g = mergeGeometries([...parts.map(p => p.toNonIndexed()), exXY(blade, 6, 20).toNonIndexed()]);
  return pins(mesh(g, PETG(FILAMENT.leg)), { clipTail: [26, 0, z1 + 4.3], clipBack: [5, 0, z1 + 4.3], clip: [x0 - 1.5, 0, z1 + 1.8] });
}
/**
 * TPU foot: a rounded tip with a tapered slot that the tibia blade's point pushes into (0.2–0.6 mm of
 * clearance, gripped by the TPU). Origin = the blade tip's centre. It used to be a solid ball overlapping
 * the blade, which as an STL could never have been fitted (found by the interference check).
 */
export function hexFoot() {
  const r = 5, w = 4.3, mx = -Math.sqrt(r * r - w * w); // the slot's mouth meets the rim at (mx, ±w); wide enough after the 0.4 mm bevel
  const s = new THREE.Shape();
  s.moveTo(mx, w);
  s.absarc(0, 0, r, Math.PI - Math.asin(w / r), -Math.PI + Math.asin(w / r), true); // round the front, through +x
  s.lineTo(0.9, 0); // slot: from the lower mouth in to just past the blade point, and back out
  s.lineTo(mx, w);
  return mesh(exXY(s, 12, -6, 0.4), mat(FILAMENT.tip, { rough: 0.95 }));
}
/** Sensor head: holds the HC-SR04 upright at the front. */
export function hexHead() {
  const base = boxG(-6, 6, 0, 3, -24, 24);
  const back = boxG(-6, -3, 3, 34, -24, 24);
  const ribL = boxG(-6, 4, 3, 10, -24, -21), ribR = boxG(-6, 4, 3, 10, 21, 24);
  return mesh(mergeGeometries([base, back, ribL, ribR].map(g => (g.index ? g.toNonIndexed() : g))), PETG(FILAMENT.leg));
}

