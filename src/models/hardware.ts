// Hardware library: fasteners and bearings built to their standard dimensions, so a screw head on a robot is the
// size of the real one. Units mm, Y up. Screws have the head on top (bearing face at y = 0) and the shank going
// down (−Y); nuts, washers, standoffs and inserts sit on y = 0 and rise.
//   Pan head, cross recess .......... ISO 7045        Socket head cap screw ...... ISO 4762
//   Countersunk, cross recess ....... ISO 7046        Hex nut .................... ISO 4032
//   Nylon-insert lock nut ........... ISO 10511       Plain washer ............... ISO 7089
//   Deep-groove ball bearings ....... ISO 15 (608, 623, 625, 688, MR85: bore × OD × width)
// Hex standoffs and heat-set inserts have no ISO standard; the sizes are the common catalogue ones.
import * as THREE from 'three';
import { mergeGeometries as mergeBufferGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, mesh, group } from './kit';

export type Size = 'M2' | 'M2.5' | 'M3' | 'M4';
export interface Iso { d: number; P: number; pan: [dk: number, k: number]; csk: [dk: number, k: number]; shcs: [dk: number, k: number, s: number]; nut: [s: number, m: number]; nylock: number; washer: [d1: number, d2: number, h: number]; stand: number; insert: [D: number, L: number] }
export const ISO: Record<Size, Iso> = {
  M2: { d: 2, P: 0.4, pan: [4.0, 1.6], csk: [3.8, 1.2], shcs: [3.8, 2, 1.5], nut: [4, 1.6], nylock: 2.8, washer: [2.2, 5, 0.3], stand: 4, insert: [3.2, 3] },
  'M2.5': { d: 2.5, P: 0.45, pan: [5.0, 2.1], csk: [4.7, 1.5], shcs: [4.5, 2.5, 2], nut: [5, 2], nylock: 3.5, washer: [2.7, 6, 0.5], stand: 5, insert: [3.6, 4] },
  M3: { d: 3, P: 0.5, pan: [5.6, 2.4], csk: [5.5, 1.65], shcs: [5.5, 3, 2.5], nut: [5.5, 2.4], nylock: 4, washer: [3.2, 7, 0.5], stand: 5.5, insert: [4.6, 5.7] },
  M4: { d: 4, P: 0.7, pan: [8.0, 3.1], csk: [8.4, 2.7], shcs: [7, 4, 3], nut: [7, 3.2], nylock: 5, washer: [4.3, 9, 0.8], stand: 7, insert: [5.6, 8.1] },
};
/** Nearest metric size for a nominal diameter (old helpers pass d = 2, 2.5, 3). */
export const sizeOf = (d: number): Size => (d <= 2.2 ? 'M2' : d <= 2.7 ? 'M2.5' : d <= 3.5 ? 'M3' : 'M4');

export type Finish = 'black' | 'zinc' | 'steel' | 'brass' | 'nylon';
const FIN: Record<Finish, () => THREE.MeshStandardMaterial> = {
  black: () => mat(0x2b2d31, { metal: 0.75, rough: 0.34 }),
  zinc: () => mat(0xb9bec5, { metal: 0.9, rough: 0.3 }),
  steel: () => mat(0xc4c8cd, { metal: 0.92, rough: 0.24 }),
  brass: () => mat(0xc9a14a, { metal: 0.85, rough: 0.32 }),
  nylon: () => mat(0xeceae4, { rough: 0.55 }),
};
const finishOf = (c: number | Finish): THREE.MeshStandardMaterial => (typeof c === 'number' ? mat(c, { metal: 0.75, rough: 0.32 }) : FIN[c]());
const RECESS = () => mat(0x08090a, { rough: 0.9 });

// Geometries are shared between every copy of the same screw (a hexapod has ~100).
const G = new Map<string, THREE.BufferGeometry>();
const geo = (k: string, make: () => THREE.BufferGeometry) => { let g = G.get(k); if (!g) { g = make(); g.userData.shared = true; G.set(k, g); } return g; };
const lathe = (pts: [number, number][], seg: number) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg);
const hexR = (s: number) => s / Math.sqrt(3); // circumradius of a hexagon from its width across flats

/** Threaded shank from y = 0 down to y = −len: crests at d/2, roots 0.6·P deeper (ISO 68 basic profile), chamfered tip. */
function threadGeo(z: Iso, len: number) {
  return geo(`thr|${z.d}|${len}`, () => {
    const rC = z.d / 2, rR = rC - 0.6 * z.P, n = Math.max(1, Math.floor((len - 0.3) / z.P));
    const pts: [number, number][] = [[0, -len], [rR * 0.85, -len], [rR, -len + 0.3]];
    for (let k = n - 1; k >= 0; k--) { pts.push([rC, -(k + 0.5) * z.P - 0.15]); pts.push([rR, -k * z.P - 0.15]); }
    pts.push([rC, 0]);
    return lathe(pts, 12);
  });
}
/** The cross recess as one merged mesh (one draw call per screw instead of two: a hexapod has ~100 screws). */
function cross(z: Iso, dk: number, y: number) {
  const w = z.d * 0.22, l = dk * 0.56;
  const m = mesh(geo(`cross|${z.d}|${dk}`, () => mergeBufferGeometries([new THREE.BoxGeometry(l, 0.3, w), new THREE.BoxGeometry(w, 0.3, l)])!), RECESS(), false);
  m.position.y = y;
  return m;
}

/** Pan head screw with a cross recess (ISO 7045). The kind used for small boards and servo tabs. */
export function panScrew(len: number, s: Size = 'M3', finish: number | Finish = 'black'): THREE.Group {
  const z = ISO[s], [dk, k] = z.pan, m = finishOf(finish);
  const head = mesh(geo(`pan|${s}`, () => lathe([[0, 0], [dk / 2 - 0.1, 0], [dk / 2, 0.1], [dk / 2, k * 0.55], [dk * 0.44, k * 0.86], [dk * 0.3, k * 0.98], [0, k]], 24)), m);
  const shank = mesh(threadGeo(z, len), m); shank.userData.noPhys = true; // it passes through a hole
  const g = group('screw', head, cross(z, dk, k - 0.16), shank);
  g.userData.hw = { kind: 'pan', size: s, len, std: 'ISO 7045' };
  return g;
}
/** Countersunk screw with a cross recess (ISO 7046): the head sits flush, occupying y ∈ [−k, 0]. */
export function cskScrew(len: number, s: Size = 'M3', finish: number | Finish = 'black'): THREE.Group {
  const z = ISO[s], [dk, k] = z.csk, m = finishOf(finish);
  const head = mesh(geo(`csk|${s}`, () => lathe([[z.d / 2, -k], [dk / 2, -0.15], [dk / 2, 0], [0, 0]], 24)), m);
  const shank = mesh(threadGeo(z, len), m); shank.position.y = -k; shank.userData.noPhys = true;
  const g = group('screw', head, cross(z, dk, -0.08), shank);
  g.userData.hw = { kind: 'countersunk', size: s, len, std: 'ISO 7046' };
  return g;
}
/** Socket head cap screw (ISO 4762), with its hex socket. */
export function capScrew(len: number, s: Size = 'M3', finish: number | Finish = 'black'): THREE.Group {
  const z = ISO[s], [dk, k, sw] = z.shcs, m = finishOf(finish);
  const head = mesh(geo(`shcs|${s}`, () => lathe([[0, 0], [dk / 2 - 0.15, 0], [dk / 2, 0.15], [dk / 2, k - 0.3], [dk / 2 - 0.3, k], [0, k]], 24)), m);
  const sock = mesh(geo(`sock|${s}`, () => new THREE.CylinderGeometry(hexR(sw), hexR(sw), 0.4, 6)), RECESS(), false); sock.position.y = k - 0.17;
  const shank = mesh(threadGeo(z, len), m); shank.userData.noPhys = true;
  const g = group('screw', head, sock, shank);
  g.userData.hw = { kind: 'socket cap', size: s, len, std: 'ISO 4762' };
  return g;
}

function hexRing(s: number, h: number, hole: number, bevel: number) {
  // the bevel grows the outline (and shrinks the hole) by its size, so draw them that much smaller / larger
  const b = Math.min(bevel, h / 4), R = hexR(s - 2 * b), sh = new THREE.Shape();
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; (i ? sh.lineTo.bind(sh) : sh.moveTo.bind(sh))(R * Math.cos(a), R * Math.sin(a)); }
  sh.closePath();
  const p = new THREE.Path(); p.absarc(0, 0, hole / 2 + b, 0, Math.PI * 2, true); sh.holes.push(p);
  const g = new THREE.ExtrudeGeometry(sh, { depth: h - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 16 });
  g.rotateX(-Math.PI / 2); g.translate(0, b, 0);
  return g;
}
/** Hex nut (ISO 4032), on y = 0, rising by its height m. */
export function hexNut(s: Size = 'M3', finish: Finish = 'zinc'): THREE.Mesh {
  const z = ISO[s], [sw, m] = z.nut;
  const n = mesh(geo(`nut|${s}`, () => hexRing(sw, m, z.d - 0.6 * z.P, 0.2)), FIN[finish]()); n.name = 'nut';
  n.userData.hw = { kind: 'hex nut', size: s, std: 'ISO 4032' };
  return n;
}
/** Nylon-insert lock nut (ISO 10511): a hex nut with a nylon ring in a crimped collar on top. */
export function nylockNut(s: Size = 'M3', finish: Finish = 'zinc'): THREE.Group {
  const z = ISO[s], [sw, m] = z.nut, h = z.nylock;
  const body = mesh(geo(`nut|${s}`, () => hexRing(sw, m, z.d - 0.6 * z.P, 0.2)), FIN[finish]());
  const collar = mesh(geo(`nyc|${s}`, () => lathe([[z.d / 2, m], [sw * 0.47, m], [sw * 0.47, h - 0.4], [sw * 0.4, h], [z.d / 2 + 0.3, h]], 20)), FIN[finish]());
  const ring = mesh(geo(`nyr|${s}`, () => lathe([[z.d / 2 - 0.2, h - 0.6], [z.d / 2 + 0.5, h - 0.6], [z.d / 2 + 0.5, h - 0.05], [z.d / 2 - 0.2, h - 0.05]], 20)), mat(0x2f6fd6, { rough: 0.5 }));
  const g = group('nylock', body, collar, ring); g.userData.hw = { kind: 'lock nut', size: s, std: 'ISO 10511' };
  return g;
}
/** Plain washer (ISO 7089), on y = 0. */
export function washer(s: Size = 'M3', finish: Finish = 'zinc'): THREE.Mesh {
  const [d1, d2, h] = ISO[s].washer;
  const w = mesh(geo(`wash|${s}`, () => lathe([[d1 / 2, 0], [d2 / 2, 0], [d2 / 2, h], [d1 / 2, h], [d1 / 2, 0]], 28)), FIN[finish]()); w.name = 'washer';
  w.userData.hw = { kind: 'washer', size: s, std: 'ISO 7089' };
  return w;
}
/** Hex standoff, female–female, from y = 0 to y = L, with its tapped bore. Brass by default; nylon for boards near radios. */
export function hexStandoff(L: number, s: Size = 'M3', finish: Finish = 'brass'): THREE.Mesh {
  const z = ISO[s];
  const m = mesh(geo(`so|${s}|${L}`, () => hexRing(z.stand, L, z.d - 0.6 * z.P, 0.15)), FIN[finish]()); m.name = 'standoff';
  m.userData.hw = { kind: 'hex standoff F-F', size: s, len: L };
  return m;
}
/** Knurled brass heat-set insert, top flush at y = 0, going down into the print by L. */
export function heatInsert(s: Size = 'M3'): THREE.Mesh {
  const z = ISO[s], [D, L] = z.insert;
  const m = mesh(geo(`ins|${s}`, () => {
    const g = new THREE.CylinderGeometry(D / 2, D / 2 * 0.92, L, 40, 6, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), zz = p.getZ(i), a = Math.atan2(zz, x), f = 1 - 0.06 * (0.5 + 0.5 * Math.cos(a * 20 + (y > 0 ? 1 : -1) * y * 2)); p.setX(i, x * f); p.setZ(i, zz * f); }
    g.computeVertexNormals(); g.translate(0, -L / 2, 0);
    const top = new THREE.RingGeometry(z.d / 2, D / 2, 32); top.rotateX(-Math.PI / 2);
    return mergeIndexed([g, top]);
  }), FIN.brass()); m.name = 'insert';
  m.userData.hw = { kind: 'heat-set insert', size: s, len: L };
  return m;
}

export type BearingCode = '608' | '623' | '625' | '688' | 'MR85';
/** bore, OD, width, balls, ball Ø */
export const BEARING: Record<BearingCode, [number, number, number, number, number]> = {
  '608': [8, 22, 7, 7, 3.969], '623': [3, 10, 4, 7, 1.588], '625': [5, 16, 5, 7, 2.5], '688': [8, 16, 5, 10, 2], MR85: [5, 8, 2.5, 8, 1],
};
/**
 * Deep-groove ball bearing, axis along Y, centred on y = 0. `seal`: '2RS' rubber, 'ZZ' steel shields, or
 * 'open' to show the balls and cage (used by the exploded views).
 */
export function bearing(code: BearingCode = '608', seal: '2RS' | 'ZZ' | 'open' = '2RS'): THREE.Group {
  const [d, D, B, nb, db] = BEARING[code], c = Math.min(0.3, B * 0.06);
  const pitch = (d + D) / 4, rIn = d / 2 + (pitch - d / 2) * 0.55, rOut = D / 2 - (D / 2 - pitch) * 0.55;
  const steel = FIN.steel();
  const outer = mesh(geo(`bo|${code}`, () => lathe([[rOut, -B / 2], [D / 2 - c, -B / 2], [D / 2, -B / 2 + c], [D / 2, B / 2 - c], [D / 2 - c, B / 2], [rOut, B / 2], [rOut, -B / 2]], 40)), steel);
  const inner = mesh(geo(`bi|${code}`, () => lathe([[d / 2, -B / 2 + c], [d / 2 + c, -B / 2], [rIn, -B / 2], [rIn, B / 2], [d / 2 + c, B / 2], [d / 2, B / 2 - c], [d / 2, -B / 2 + c]], 32)), steel);
  const g = group('bearing', outer, inner);
  if (seal === 'open') {
    for (let i = 0; i < nb; i++) { const a = (i / nb) * Math.PI * 2; const b = mesh(geo(`ball|${db}`, () => new THREE.SphereGeometry(db / 2, 14, 10)), steel); b.position.set(Math.cos(a) * pitch, 0, Math.sin(a) * pitch); g.add(b); }
    const cage = mesh(geo(`cage|${code}`, () => new THREE.TorusGeometry(pitch, db * 0.14, 6, 48).rotateX(Math.PI / 2)), FIN.brass()); cage.position.y = db * 0.38; g.add(cage);
  } else {
    const sm = seal === '2RS' ? mat(0x1c1d20, { rough: 0.85 }) : FIN.steel();
    for (const sy of [-1, 1]) { const s = mesh(geo(`seal|${code}`, () => new THREE.RingGeometry(rIn, rOut, 40).rotateX(-Math.PI / 2)), sm, false); s.position.y = sy * (B / 2 - 0.25); if (sy < 0) s.rotation.x = Math.PI; g.add(s); }
  }
  g.userData.hw = { kind: 'ball bearing', code, seal, size: `${d}×${D}×${B}` };
  return g;
}

function mergeIndexed(gs: THREE.BufferGeometry[]) {
  const ns = gs.map(g => (g.index ? g.toNonIndexed() : g));
  const total = ns.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3); let o = 0;
  for (const g of ns) { pos.set(g.attributes.position.array as Float32Array, o * 3); if (!g.attributes.normal) g.computeVertexNormals(); nor.set(g.attributes.normal.array as Float32Array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** Everything in the library, for the hardware page and the tests. */
export const HARDWARE_SAMPLES: { key: string; name: string; use: string; make: () => THREE.Object3D }[] = [
  { key: 'pan-m3', name: 'M3 × 8 pan head (ISO 7045)', use: 'Boards onto standoffs. The cross head takes a PH1 screwdriver.', make: () => panScrew(8, 'M3') },
  { key: 'csk-m3', name: 'M3 × 10 countersunk (ISO 7046)', use: 'Sits flush in a countersunk hole: under feet and anywhere a head would catch.', make: () => cskScrew(10, 'M3') },
  { key: 'shcs-m3', name: 'M3 × 12 socket cap (ISO 4762)', use: 'Frames and brackets. A 2.5 mm hex key gets more torque than a screwdriver.', make: () => capScrew(12, 'M3') },
  { key: 'nut-m3', name: 'M3 hex nut (ISO 4032)', use: '5.5 mm across flats: printed nut traps are drawn at 5.6–5.7 mm so it presses in.', make: () => hexNut('M3') },
  { key: 'nylock-m3', name: 'M3 lock nut (ISO 10511)', use: 'Joints that move or vibrate: the nylon ring stops it backing off.', make: () => nylockNut('M3') },
  { key: 'washer-m3', name: 'M3 washer (ISO 7089)', use: 'Spreads the load so a screw head doesn\'t sink into printed plastic.', make: () => washer('M3') },
  { key: 'standoff-m3', name: 'M3 × 10 hex standoff', use: 'Lifts a board so its solder joints can\'t touch the frame.', make: () => hexStandoff(10, 'M3') },
  { key: 'insert-m3', name: 'M3 heat-set insert', use: 'Pressed into a print with a soldering iron: metal threads that survive many screw-ins.', make: () => heatInsert('M3') },
  { key: 'b608', name: '608-2RS bearing (8 × 22 × 7)', use: 'The skateboard bearing. Pivots and turntables; the rover\'s rockers swing on these.', make: () => bearing('608', '2RS') },
  { key: 'b623', name: '623-ZZ bearing (3 × 10 × 4)', use: 'Small idlers and arm joints on an M3 screw.', make: () => bearing('623', 'ZZ') },
  { key: 'b608open', name: '608 bearing, without seals', use: 'What\'s inside: two rings, seven balls and a cage that keeps them apart.', make: () => bearing('608', 'open') },
];
