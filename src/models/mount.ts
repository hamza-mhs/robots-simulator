// How things are actually held together: standoffs and screws through real mounting holes, perfboard carriers
// with female header sockets for boards that have no holes (ESP32 DevKit, Nano, small breakouts), printed
// brackets, servo tab screws, and the small passive parts the circuits need (capacitors, resistors).
// All units mm, Y up. Every helper registers its pieces with the Asm so they show in the BOM, the build
// steps and the physical checker.
import * as THREE from 'three';
import type { Asm } from './assembly';
import { C, box, cyl, group, mat, mesh, pins, plate, roundedRect, circleHole } from './kit';
import { SERVO, servo } from './components';
import { mergeGeometries } from './merge';
import { cskScrew, hexNut, hexStandoff, panScrew } from './hardware';
import { PETG, boxG } from './printed';
import type { PartInfo } from '../studio/types';

type V3 = [number, number, number];
export type Size = 'M2' | 'M2.5' | 'M3';
const KEY: Record<Size, string> = { M2: 'm2', 'M2.5': 'm25', M3: 'm3' };

/** Mounting holes of a board, in its local frame (x, z), read from its PCB. */
export function holesOf(board: THREE.Object3D): [number, number][] {
  let h: [number, number][] | null = null;
  board.traverse(o => { if (!h && o.userData.holes) h = o.userData.holes as [number, number][]; });
  return h ?? [];
}

/** Hex standoff (F-F) along +Y from y = 0 to y = L: brass, or nylon near radios. Built by the hardware library. */
export function standoffMesh(L: number, s: Size = 'M3', nylon = false): THREE.Mesh { return hexStandoff(L, s, nylon ? 'nylon' : 'brass'); }
/** Machine screw, head on top (bearing face at y = 0), shank going down (−Y) by `len`: ISO 7045 pan head, or ISO 7046 countersunk sitting flush. */
export function screwMesh(len: number, s: Size = 'M3', color = 0x2b2d31, countersunk = false): THREE.Group { return countersunk ? cskScrew(len, s, color) : panScrew(len, s, color); }
/** ISO 4032 hex nut. */
export function nutMesh(s: Size = 'M3'): THREE.Mesh { return hexNut(s); }

export const HW: Record<string, PartInfo> = {
  m3standoff: { name: 'M3 brass standoff', cat: 'hardware', what: 'A threaded hexagonal spacer.', why: 'Holds a board a few mm above the plate so its pins and solder joints don\'t touch anything.', without: 'Boards slide around and short against the frame.' },
  m25standoff: { name: 'M2.5 brass standoff', cat: 'hardware', what: 'A small threaded hexagonal spacer.', why: 'Raspberry Pi and small boards use M2.5 holes.', without: 'Boards slide around and short against the frame.' },
  m2standoff: { name: 'M2 standoff', cat: 'hardware', what: 'A tiny threaded spacer.', why: 'For small sensor boards with 2 mm holes.', without: 'The sensor tilts and reads wrong.' },
  nylonSpacer: { name: 'Nylon standoff', cat: 'hardware', what: 'An insulating plastic spacer.', why: 'Lifts a board without making an electrical connection.', without: 'The back of the board can short on metal.' },
  m3screw: { name: 'M3 screw', cat: 'hardware', what: 'A 3 mm machine screw.', why: 'Fixes boards, standoffs and brackets.', without: 'Parts come loose with vibration.' },
  m25screw: { name: 'M2.5 screw', cat: 'hardware', what: 'A 2.5 mm machine screw.', why: 'Fixes boards with M2.5 holes.', without: 'Parts come loose.' },
  m2screw: { name: 'M2 screw', cat: 'hardware', what: 'A 2 mm self-tapping screw (in the servo bag).', why: 'Fixes servo tabs and small sensors.', without: 'Servos rock in their mounts and the joints wobble.' },
  m3nut: { name: 'M3 nut', cat: 'hardware', what: 'A hex nut.', why: 'Holds a screw from the other side.', without: 'The screw falls out.' },
  perfboard: { name: 'Perfboard carrier', cat: 'hardware', what: 'A board with a grid of holes for soldering sockets and small parts.', why: 'The microcontroller plugs into sockets on it, so it can be swapped, and the small parts (resistors, capacitors) and the wire joints live on it instead of hanging in the air.', without: 'Wires soldered straight to the module, hard to replace, easy to break.', spot: 'Screwed to the frame on four standoffs.' },
  socket: { name: 'Female header socket', cat: 'hardware', what: 'A strip of sockets at 2.54 mm pitch.', why: 'The module\'s pins plug in here instead of being soldered.', without: 'The module has to be soldered down.' },
  bracket: { name: 'Printed bracket', cat: 'printed', what: 'A small printed L-bracket.', why: 'Holds a sensor at the right angle with two screws.', without: 'The sensor flops around.', printed: { material: 'PETG', infill: '40%', time: '15 m' } },
  cap: { name: 'Electrolytic capacitor', cat: 'power', what: 'A small energy store.', why: 'Supplies short current bursts so the voltage doesn\'t dip when motors or radios switch on.', without: 'Brown-outs and resets when the load jumps.' },
  ceramic: { name: '100 nF ceramic capacitor', cat: 'power', what: 'A tiny fast capacitor.', why: 'Filters high-frequency noise right at a chip\'s power pins.', without: 'Noisy readings and random glitches.' },
  resistor: { name: 'Resistor', cat: 'power', what: 'Limits current or sets a voltage.', why: 'See the wire it sits on: a divider, a pull-down or a current limit.', without: 'The circuit around it misbehaves.' },
  terminal: { name: 'Screw terminal', cat: 'hardware', what: 'Clamps a wire with a screw.', why: 'Thick power wires can\'t go into header pins.', without: 'Loose power joints that heat up.' },
  servoTower: { name: 'Servo tower', cat: 'printed', what: 'A hollow printed tower; the servo drops in from the top and hangs by its tabs.', why: 'Holds the servo shaft-up, high enough for the sensor above it to see over the desk. Two M3 screws hold it to the base; the servo lead leaves through a slot at the bottom.', without: 'The servo would lie loose.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
  foamTape: { name: 'Double-sided foam tape', cat: 'hardware', what: '1 mm foam pad, sticky both sides.', why: 'Holds modules that have no mounting holes (regulators, small breakouts) and damps vibration.', without: 'The module slides around on its wires.' },
  rubberFoot: { name: 'Rubber foot', cat: 'hardware', what: 'Stick-on rubber bumper.', why: 'Lifts the screw heads off the table and stops sliding.', without: 'It rocks on its screw heads.' },
  zipTie: { name: 'Zip tie', cat: 'hardware', what: 'A plastic cable tie.', why: 'Keeps cables along the frame so they can\'t snag.', without: 'Cables catch in moving joints.' },
};

/**
 * Fasten a board that has mounting holes to the surface below it with standoffs + screws.
 * The board must already be positioned in `parent` with its PCB bottom (local y = 0) where it should sit.
 * `h` = standoff length (the board's y should be surfaceY + h). `under` = surface thickness: adds a screw from below.
 */
export function fasten(A: Asm, parent: THREE.Object3D, board: THREE.Object3D, step: number, o: { h: number; size?: Size; under?: number; ex?: V3; nylon?: boolean; name?: string; holes?: [number, number][]; top?: number }) {
  const s = o.size ?? 'M3', holes = o.holes ?? holesOf(board), name = o.name ?? board.userData.inst ?? 'board';
  board.updateMatrix();
  const M = board.matrix, ex = new THREE.Vector3(...(o.ex ?? [0, 30, 0]));
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(board.quaternion);
  const q = board.quaternion.clone();
  holes.forEach(([hx, hz], k) => {
    const p = new THREE.Vector3(hx, 0, hz).applyMatrix4(M);
    const st = standoffMesh(o.h, s, o.nylon); const sg = new THREE.Group(); sg.add(st); sg.quaternion.copy(q); sg.position.copy(p).addScaledVector(up, -o.h);
    A.add(parent, o.nylon ? 'nylonSpacer' : KEY[s] + 'standoff', sg, step, ex.clone().multiplyScalar(0.55).toArray() as V3, `${name}.standoff${k}`);
    const sc = screwMesh(Math.min(6, (o.top ?? 1.6) + 4), s); sc.quaternion.copy(q); sc.position.copy(p).addScaledVector(up, o.top ?? 1.6);
    A.add(parent, KEY[s] + 'screw', sc, step, ex.clone().multiplyScalar(1.35).toArray() as V3, `${name}.screw${k}`);
    if (o.under != null) {
      const sb = screwMesh(6, s, 0x2b2d31, true); sb.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
      sb.position.copy(p).addScaledVector(up, -o.h - o.under); // countersunk from below, flush with the underside
      A.add(parent, KEY[s] + 'screw', sb, step, ex.clone().multiplyScalar(-0.6).toArray() as V3, `${name}.screwB${k}`);
    }
  });
}

/** A perfboard texture: tan FR-2 with a 2.54 mm grid of copper pads. */
let perfTex: THREE.Texture | null = null;
function perfMaterial() {
  if (!perfTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!;
    g.fillStyle = '#c9a56a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#b5773e'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(8 + i * 16, 8 + j * 16, 5, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#3a2a18'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(8 + i * 16, 8 + j * 16, 1.8, 0, Math.PI * 2); g.fill(); }
    perfTex = new THREE.CanvasTexture(cv); perfTex.wrapS = perfTex.wrapT = THREE.RepeatWrapping; perfTex.colorSpace = THREE.SRGBColorSpace; perfTex.anisotropy = 4;
  }
  return perfTex;
}
/** Perfboard w × d (snapped to the 2.54 grid), 1.6 thick, M3 holes 3.5 mm in from each corner. Origin = bottom centre. */
export function perfboardMesh(w: number, d: number): THREE.Mesh {
  const s = roundedRect(w, d, 1.2);
  const holes: [number, number][] = [[-w / 2 + 3.5, -d / 2 + 3.5], [w / 2 - 3.5, -d / 2 + 3.5], [-w / 2 + 3.5, d / 2 - 3.5], [w / 2 - 3.5, d / 2 - 3.5]];
  holes.forEach(([x, y]) => s.holes.push(circleHole(x, y, 1.6)));
  const tex = perfMaterial().clone(); tex.needsUpdate = true; tex.repeat.set(w / (2.54 * 4), d / (2.54 * 4));
  const m = plate(s, 1.6, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
  // ExtrudeGeometry UVs are in shape units: scale them down to the texture tile
  const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (2.54 * 4), uv.getY(i) / (2.54 * 4));
  (m.material as THREE.MeshStandardMaterial).map!.repeat.set(1, 1);
  m.userData.holes = holes.map(([x, y]) => [x, -y]);
  return m;
}
/** Female header socket strip, n pins along X, 8.5 tall. Origin = bottom centre. */
export function socketMesh(n: number): THREE.Group {
  const g = group('socket', box(n * 2.54, 8.5, 2.54, mat(0x141416, { rough: 0.7 }), [0, 4.25, 0], 0.2));
  for (let i = 0; i < n; i++) g.add(box(1, 0.1, 1, mat(0x050505), [(i - (n - 1) / 2) * 2.54, 8.52, 0]));
  g.userData.fit = true; // the module's pins go down into it
  return g;
}

/** Header rows of the boards we plug into sockets (board local frame: rows along X at z). */
export const SOCKET_ROWS: Record<string, { n: number; x: number; z: number }[]> = {
  esp32: [{ n: 15, x: 0, z: -12.7 }, { n: 15, x: 0, z: 12.7 }],
  nano: [{ n: 15, x: 0, z: -7.62 }, { n: 15, x: 0, z: 7.62 }],
  tb6612: [{ n: 8, x: 0, z: -8.9 }, { n: 8, x: 0, z: 8.9 }],
  mpu6050: [{ n: 8, x: 0, z: 6.5 }],
};

/**
 * Seat a header-pin board (ESP32, Nano…) in female sockets on a perfboard that stands on 4 standoffs.
 * Moves the board up so its pins sit in the sockets. Returns the perfboard group (local frame = parent frame,
 * board yaw) and the y of its top face so passives can be added to it.
 *   surfaceY: the top of whatever the carrier is screwed to.
 *   size: [w, d] of the perfboard (default: board footprint + 8 mm).
 *   offset: where the board sits on the perfboard, in the perfboard frame.
 */
export function carrier(A: Asm, parent: THREE.Object3D, board: THREE.Object3D, surfaceY: number, step: number, o: { size?: [number, number]; offset?: [number, number]; stand?: number; ex?: V3; name?: string; under?: number; rows?: { n: number; x: number; z: number }[] } = {}) {
  const name = o.name ?? board.userData.inst ?? 'board';
  const rows = o.rows ?? SOCKET_ROWS[board.name] ?? [];
  const bb = new THREE.Box3();
  board.updateMatrixWorld(true);
  // footprint of the board in its own frame
  const inv = new THREE.Matrix4().copy(board.matrixWorld).invert();
  board.traverse(m => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.geometry.computeBoundingBox(); const b = mm.geometry.boundingBox!.clone().applyMatrix4(mm.matrixWorld).applyMatrix4(inv); bb.union(b); } });
  const fw = Math.ceil((bb.max.x - bb.min.x + 8) / 2.54) * 2.54, fd = Math.ceil((bb.max.z - bb.min.z + 8) / 2.54) * 2.54;
  const [w, d] = o.size ?? [fw, fd];
  const stand = o.stand ?? 6, off = o.offset ?? [0, 0];
  const yaw = board.rotation.y;
  const perfY = surfaceY + stand;
  // the perfboard frame: same yaw as the board, centred at the board's x/z minus offset
  const pg = new THREE.Group(); pg.name = 'carrier'; pg.rotation.y = yaw;
  const c = new THREE.Vector3(-off[0], 0, -off[1]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  pg.position.set(board.position.x + c.x, perfY, board.position.z + c.z);
  parent.add(pg);
  const ex = new THREE.Vector3(...(o.ex ?? [0, 40, 0]));
  const pb = perfboardMesh(w, d); const pbg = group('perf', pb); pbg.userData.holes = pb.userData.holes;
  A.add(pg, 'perfboard', pbg, step, ex.clone().multiplyScalar(0.7).toArray() as V3, `${name}.perf`);
  // sockets
  rows.forEach((r, k) => { const s = socketMesh(r.n); s.position.set(off[0] + r.x, 1.6, off[1] + r.z); A.add(pg, 'socket', s, step, ex.clone().multiplyScalar(0.85).toArray() as V3, `${name}.socket${k}`); });
  // the board sits on top of the sockets: its header pins go 7.5 mm down into them
  board.position.y = perfY + 1.6 + 8.5;
  rehome(A, board);
  // standoffs under the perfboard, screws on top
  fasten(A, parent, pg, step, { h: stand, ex: ex.clone().multiplyScalar(0.5).toArray() as V3, name: `${name}.perf`, holes: pb.userData.holes, under: o.under });
  return { group: pg, top: 1.6, w, d, place: (obj: THREE.Object3D, x: number, z: number) => { obj.position.set(x, 1.6, z); pg.add(obj); return obj; } };
}

/** Electrolytic capacitor standing on a board: + and − legs. Origin = board surface. */
export function capacitor(uF: number, volts: number, color = 0x1d3fa0): THREE.Group {
  const r = uF >= 1000 ? 5 : uF >= 220 ? 4 : uF >= 47 ? 3.15 : 2.5, h = uF >= 1000 ? 16 : uF >= 220 ? 11.5 : 7;
  const body = cyl(r, h, mat(color, { rough: 0.35 }), [0, 1 + h / 2, 0], 24);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.03, r + 0.03, h * 0.96, 10, 1, true, Math.PI * 0.85, Math.PI * 0.3), mat(0xd8dde6, { rough: 0.4 })); stripe.position.set(0, 1 + h / 2, 0); stripe.userData.noPhys = true;
  const top = cyl(r * 0.9, 0.2, mat(C.silver, { metal: 0.85, rough: 0.3 }), [0, 1 + h + 0.1, 0], 24);
  const legs = [cyl(0.3, 1.2, mat(C.silver, { metal: 0.9 }), [-r * 0.4, 0.6, 0], 6), cyl(0.3, 1.2, mat(C.silver, { metal: 0.9 }), [r * 0.4, 0.6, 0], 6)];
  const g = group('cap', body, stripe, top, ...legs);
  g.userData.label = `${uF} µF ${volts} V`;
  return pins(g, { '+': [-r * 0.4, 0, 0], '-': [r * 0.4, 0, 0] });
}
/** Through-hole resistor lying flat on a board, 10.16 mm leg pitch. Origin = board surface, legs at x = ±5.08. */
export function resistorFlat(ohms: number): THREE.Group {
  const BAND = [0x111111, 0x7a4a2c, 0xd33a2c, 0xef8a1f, 0xf2c230, 0x2f9e44, 0x2b6cd1, 0x7d3fb0, 0x8c8c94, 0xf4f4f4];
  const s = String(Math.round(ohms)), a = +s[0], b = +(s[1] ?? 0), mult = Math.max(0, s.length - 2);
  const body = cyl(1.2, 6.2, mat(0xd8c49a, { rough: 0.6 }), [0, 1.4, 0], 14); body.rotation.z = Math.PI / 2;
  const g = group('resistor', body);
  [a, b, mult].forEach((v, i) => { const band = cyl(1.25, 0.5, mat(BAND[v]), [-2 + i * 1.1, 1.4, 0], 14); band.rotation.z = Math.PI / 2; band.userData.noPhys = true; g.add(band); });
  const gold = cyl(1.25, 0.5, mat(C.gold, { metal: 0.7 }), [2.2, 1.4, 0], 14); gold.rotation.z = Math.PI / 2; gold.userData.noPhys = true; g.add(gold);
  const wire = mat(C.silver, { metal: 0.9, rough: 0.3 });
  for (const sx of [-1, 1]) { const h = cyl(0.25, 2, wire, [sx * 4.1, 1.4, 0], 6); h.rotation.z = Math.PI / 2; g.add(h, cyl(0.25, 1.4, wire, [sx * 5.08, 0.7, 0], 6)); }
  g.userData.label = ohms >= 1000 ? `${ohms / 1000} kΩ` : `${ohms} Ω`;
  return pins(g, { '1': [-5.08, 0, 0], '2': [5.08, 0, 0] });
}
/** 2-pole screw terminal (5 mm pitch). Origin = board surface; wire entries face −Z. */
export function terminalBlock(n = 2): THREE.Group {
  const g = group('terminal', box(n * 5, 10, 8, mat(0x1f8a3a, { rough: 0.55 }), [0, 5, 0], 0.4));
  const p: Record<string, V3> = {};
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 5; g.add(cyl(1.5, 0.6, mat(C.silver, { metal: 0.8 }), [x, 10.2, 1], 12)); g.add(box(3, 3, 0.2, mat(0x0a0a0a), [x, 6, -4.05])); p['T' + (i + 1)] = [x, 6, -4]; }
  return pins(g, p);
}

/**
 * Printed L-bracket: a foot plate (w × footD × t) on y = 0..t and an upright (w × h × t) at the back (z ∈ [−footD/2, −footD/2 + t]).
 * Holes: two in the foot (screws down into the frame) and the board's holes in the upright.
 */
export function lBracket(w: number, h: number, footD: number, t = 3, color = 0x30343b): THREE.Mesh {
  const foot = new THREE.BoxGeometry(w, t, footD); foot.translate(0, t / 2, 0);
  const up = new THREE.BoxGeometry(w, h, t); up.translate(0, h / 2, -footD / 2 + t / 2);
  const k = Math.min(h, footD) * 0.45;
  // triangular gusset in the corner (extruded along x), entirely above the foot and in front of the upright
  const tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(k, 0); tri.lineTo(0, k); tri.closePath();
  const gus = new THREE.ExtrudeGeometry(tri, { depth: t, bevelEnabled: false }); gus.rotateY(-Math.PI / 2); gus.translate(t / 2, t, -footD / 2 + t);
  const m = mesh(mergeGeometries([foot.toNonIndexed(), up.toNonIndexed(), gus.toNonIndexed()]), PETG(color));
  return m;
}

/** M2 self-tapping screws through a servo's mounting tabs. Screws are children of the servo (they move with it). `fromTop` = screws go in from the shaft side. */
export function servoTabScrews(A: Asm, sv: THREE.Object3D, model: keyof typeof SERVO, step: number, name: string, fromTop = true, ex: V3 = [0, 18, 0]) {
  const d = SERVO[model], cx = d.L / 2 - d.off;
  const zs = model === 'MG996R' ? [-4.8, 4.8] : [0];
  let k = 0;
  for (const sx of [-1, 1]) for (const z of zs) {
    const s = screwMesh(8, 'M2', 0x9aa0a6);
    if (fromTop) s.position.set(cx + sx * (d.tabL / 2 - 2.6), -d.tabY + d.tabT / 2, z);
    else { s.rotation.x = Math.PI; s.position.set(cx + sx * (d.tabL / 2 - 2.6), -d.tabY - d.tabT / 2, z); }
    A.add(sv, 'm2screw', s, step, fromTop ? ex : [-ex[0], -ex[1], -ex[2]], `${name}.tab${k++}`);
  }
}
/** Servo tab hole positions in the servo's local frame. */
export function servoTabHoles(model: keyof typeof SERVO): V3[] {
  const d = SERVO[model], cx = d.L / 2 - d.off; const zs = model === 'MG996R' ? [-4.8, 4.8] : [0];
  return [-1, 1].flatMap(sx => zs.map(z => [cx + sx * (d.tabL / 2 - 2.6), -d.tabY, z] as V3));
}

/**
 * Printed tower that holds a servo shaft-up: hollow box, the servo drops in from the top and hangs by its tabs,
 * two M2 screws through the tabs, the lead leaves through a slot at the bottom of the +x wall, two M3 screws up
 * from under the base plate. `at` = centre of the tower foot (on top of the base). Returns the shaft-tip height.
 */
export function servoTower(A: Asm, parent: THREE.Object3D, model: keyof typeof SERVO, at: V3, step: number, name: string, o: { baseT?: number; color?: number; extra?: number; yaw?: number } = {}) {
  const d = SERVO[model], cx = d.L / 2 - d.off, t = 2.5, ex = o.extra ?? 0;
  const inner = { x0: -d.off - 0.6, x1: d.L - d.off + 0.6, z: d.W / 2 + 0.6 };
  const Ht = d.H - d.tabY - d.tabT / 2 + 3 + ex; // tower height: case hangs inside with 3 mm to spare
  const x0 = inner.x0 - t, x1 = inner.x1 + t, z = inner.z + t;
  const pc = new THREE.Group(); pc.position.set(...at); pc.rotation.y = o.yaw ?? 0; parent.add(pc);
  const geos = [
    boxG(x0, x1, 0, 2.5, -z, z), // floor
    boxG(x0, inner.x0, 0, Ht, -z, z), boxG(x0, x1, 0, Ht, -z, -inner.z), boxG(x0, x1, 0, Ht, inner.z, z),
    // +x wall with a slot for the lead at the bottom
    boxG(inner.x1, x1, 9, Ht, -z, z), boxG(inner.x1, x1, 0, 9, -z, -3), boxG(inner.x1, x1, 0, 9, 3, z),
    // top ring: the tabs rest on it; the case passes through the opening
    boxG(x0 - 6, x1 + 6, Ht - 2.5, Ht, -z, -inner.z), boxG(x0 - 6, x1 + 6, Ht - 2.5, Ht, inner.z, z),
    boxG(x0 - 6, inner.x0, Ht - 2.5, Ht, -z, z), boxG(inner.x1, x1 + 6, Ht - 2.5, Ht, -z, z),
  ];
  const mesh_ = new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), PETG(o.color ?? 0xff7a1a)); mesh_.castShadow = true; mesh_.receiveShadow = true;
  A.add(pc, 'servoTower', mesh_, step, [0, 30, 0], name + '.tower');
  const sv = servo(model); sv.position.set(0, Ht + d.tabT / 2 + d.tabY, 0); A.add(pc, model.toLowerCase(), sv, step, [0, 70, 0], name);
  servoTabScrews(A, sv, model, step, name);
  if (o.baseT != null) for (const [k, x] of [[0, x0 + 5], [1, x1 - 5]] as const) { const s = screwMesh(8, 'M3', 0x2b2d31, true); s.rotation.x = Math.PI; s.position.set(x, -o.baseT, 0); A.add(pc, 'm3screw', s, step, [0, -30, 0], `${name}.towerScrew${k}`); }
  void cx;
  return { group: pc, servo: sv, tipY: at[1] + Ht + d.tabT / 2 + d.tabY + 3.5 + d.spline, shaft: new THREE.Vector3(...at) };
}
/** HC-SR04 standing on a printed upright (sensor bracket): the board screws to the upright's front face on 2.5 mm nylon spacers. */
export function sonarUpright(A: Asm, parent: THREE.Object3D, so: THREE.Object3D, uprightFrontX: number, centerY: number, step: number, name: string, ex: V3 = [50, 30, 0]) {
  so.position.set(uprightFrontX + 2.5, centerY, 0); rehome(A, so);
  fasten(A, parent, so, step, { h: 2.5, size: 'M2', nylon: true, under: 3, ex, name });
}

/** After moving an object that's already registered with the Asm, make its new position its assembled position. */
export function rehome(A: Asm, obj: THREE.Object3D) { const reg = A.parts.find(bp => bp.obj === obj); if (reg) reg.home.copy(obj.position); }
