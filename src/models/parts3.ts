// Extra parts for the advanced projects. Same conventions as parts2: real-ish dimensions in mm,
// pins named after the silkscreen.
import * as THREE from 'three';
import { box, cyl, group, label, mat, pins, row } from './kit';
import { ic, passives } from './detail';
import { pcb as pcbBoard } from './components';
const C_GOLD = 0xd8b04a;

const pcb = (w: number, d: number, color = 0x1f5fa8) => box(w, 1.6, d, mat(color, { rough: 0.55 }), [0, 0.8, 0], 0.4);
const hdr = (n: number, at: [number, number, number]) => { const g = new THREE.Group(); for (let i = 0; i < n; i++) g.add(box(2.4, 2.5, 2.4, mat(0x111111), [at[0] + i * 2.54, at[1] + 1.25, at[2]])); return g; };

/** 5 mm LDR: the ceramic disc with its orange cadmium-sulphide serpentine track, on two legs. */
export function ldr(): THREE.Group {
  const g = group('ldr', cyl(2.6, 2, mat(0xe2d6b8, { rough: 0.5 }), [0, 6, 0], 24), cyl(0.25, 6, mat(0xc9ced4, { metal: 0.8 }), [-1, 2.5, 0], 6), cyl(0.25, 6, mat(0xc9ced4, { metal: 0.8 }), [1, 2.5, 0], 6));
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (cv) { cv.width = cv.height = 64; const c = cv.getContext('2d'); if (c) { c.fillStyle = '#e2d6b8'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#b4452a'; c.lineWidth = 3.2; c.beginPath(); for (let k = 0; k < 6; k++) { const y = 10 + k * 8.8; c.moveTo(k % 2 ? 50 : 14, y); c.lineTo(k % 2 ? 14 : 50, y); c.lineTo(k % 2 ? 14 : 50, y + 8.8); } c.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(2.45, 28), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 })); face.rotation.x = -Math.PI / 2; face.position.y = 7.02; g.add(face); }
  else g.add(cyl(2.6, 0.3, mat(0xb4452a, { rough: 0.5 }), [0, 7.1, 0], 20));
  return pins(g, { '1': [-1, 0, 0], '2': [1, 0, 0] });
}
export function soilProbe(): THREE.Group {
  const g = group('soil', box(22, 1.6, 98, mat(0x1d1d1f, { rough: 0.5 }), [0, 0, 0], 2), box(18, 2.2, 24, mat(0x2a2a2e), [0, 1, -36], 1), ic(5, 5, 8, [0, 1.6, -38], '555'), passives(-8, -46, 8, -30, 1.6, 6, 2));
  for (const x of [-6, 6]) g.add(box(4, 1.7, 60, mat(0xc49a3c, { metal: 0.6, rough: 0.35 }), [x, 0.1, 14], 1));
  return pins(g, row(['GND', 'VCC', 'AOUT'], [-2.54, 2, -48], [2.54, 0, 0]));
}
/** 3–6 V submersible mini pump: body with the inlet grille at the bottom, side outlet and the two-wire lead. */
export function pump(): THREE.Group {
  const body = mat(0x111214, { rough: 0.45 });
  const g = group('pump', cyl(13, 30, body, [0, 21, 0], 32), cyl(12, 6, mat(0x1a1b1e, { rough: 0.6 }), [0, 3, 0], 32), cyl(3.4, 12, mat(0x1c1c1e), [11, 30, 0], 16), cyl(3, 10, mat(0x1c1c1e), [0, 40, 0], 16));
  (g.children[2] as THREE.Mesh).rotation.z = Math.PI / 2;
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; g.add(box(1, 4, 2.2, mat(0x050506), [Math.cos(a) * 12.1, 3, Math.sin(a) * 12.1], 0.2).rotateY(-a)); }
  const seam = new THREE.Mesh(new THREE.TorusGeometry(13.05, 0.35, 6, 40), mat(0x2a2b2e, { rough: 0.4 })); seam.rotation.x = Math.PI / 2; seam.position.y = 24; g.add(seam);
  return pins(g, { '+': [-6, 36, 6], '-': [-6, 36, -6] });
}
/** Axial fan (default 40 × 40 × 10): square frame with corner holes, a round shroud, seven swept blades and the hub sticker. */
export function fan(size = 40): THREE.Group {
  const frameM = mat(0x18191b, { rough: 0.5 });
  const s = new THREE.Shape(); const h = size / 2, r = 2;
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  const hole = new THREE.Path(); hole.absarc(0, 0, size * 0.46, 0, Math.PI * 2, true); s.holes.push(hole);
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = new THREE.Path(); p.absarc(x * (h - 4), y * (h - 4), 1.7, 0, Math.PI * 2, true); s.holes.push(p); }
  const fg = new THREE.ExtrudeGeometry(s, { depth: 10, bevelEnabled: false, curveSegments: 24 }); fg.rotateX(-Math.PI / 2);
  const g = group('fan', new THREE.Mesh(fg, frameM));
  const hub = cyl(size * 0.17, 8.4, mat(0x232427, { rough: 0.5 }), [0, 5, 0], 32); g.add(hub);
  const sticker = new THREE.Mesh(new THREE.CircleGeometry(size * 0.14, 32), mat(0xd9dadc, { rough: 0.7 })); sticker.rotation.x = -Math.PI / 2; sticker.position.y = 9.25; g.add(sticker);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2, bs = new THREE.Shape(); bs.moveTo(size * 0.16, -2); bs.quadraticCurveTo(size * 0.3, -4.5, size * 0.44, -1.5); bs.lineTo(size * 0.44, 3.5); bs.quadraticCurveTo(size * 0.3, 2.5, size * 0.16, 3);
    const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.8, bevelEnabled: false }); const b = new THREE.Mesh(bg, mat(0x26272a, { rough: 0.5 }));
    b.rotation.set(-Math.PI / 2 + 0.45, 0, 0); const holder = new THREE.Group(); holder.add(b); holder.rotation.y = a; holder.position.y = 5; g.add(holder);
  }
  return pins(g, { '+': [size / 2, 3, size / 2 - 3], '-': [size / 2, 3, size / 2 - 6] });
}
export function ina219(): THREE.Group {
  const g = group('ina219', pcb(25, 22, 0x5b2a86), ic(3, 3, 6, [0, 1.6, 2], 'INA219'), box(6, 1, 3, mat(0x222222), [-6, 2, 2]), box(10, 8, 7, mat(0x1f6fbf), [0, 4, -7], 0.6));
  for (const x of [-2.5, 2.5]) { g.add(cyl(1.3, 0.5, mat(0xc9ced4, { metal: 0.9, rough: 0.3 }), [x, 8.2, -7], 16)); g.add(box(2, 0.3, 0.35, mat(0x111111), [x, 8.5, -7], 0.05)); }
  return pins(g, { ...row(['VCC', 'GND', 'SCL', 'SDA'], [-3.81, 1.8, 9.5], [2.54, 0, 0]), 'IN+': [-3, 8, -7], 'IN-': [3, 8, -7] });
}
export function tcs34725(): THREE.Group {
  const g = group('tcs', pcb(20, 20, 0x1a1a1c), box(2.5, 1, 2.5, mat(0x111111), [0, 2, 0]), box(3, 1.2, 3, mat(0xfaf6d8, { emissive: 0xfff4c0 }), [6, 2, 0], 0.6), cyl(4.5, 0.2, mat(0x777777, { metal: 0.6 }), [0, 1.7, 0], 20));
  return pins(g, row(['LED', 'INT', 'SDA', 'SCL', '3V3', 'GND', 'VIN'], [-7.62, 1.8, 8.5], [2.54, 0, 0]));
}
/** 3 mm IR break-beam half (emitter or receiver): black housing, lens facing +z, three-wire lead at the back. */
export function breakBeam(): THREE.Group {
  const g = group('beam', box(10, 14, 6, mat(0x111214, { rough: 0.45 }), [0, 7, 0], 1.5));
  const lens = cyl(1.6, 1.4, mat(0x2b2240, { rough: 0.15, metal: 0.1 }), [0, 9, 3.6], 18); lens.rotation.x = Math.PI / 2; g.add(lens);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.45, 8, 24), mat(0x1c1d20, { rough: 0.4 })); bezel.position.set(0, 9, 3.05); g.add(bezel);
  for (const [k, x] of [[0, -3], [1, 0], [2, 3]] as const) g.add(cyl(0.55, 3, mat([0xd33a2c, 0x1b1c1f, 0xf2c230][k], { rough: 0.5 }), [x, 1.5, -3], 8));
  return pins(g, { VCC: [-3, 0, -3], GND: [0, 0, -3], OUT: [3, 0, -3] });
}
export function limitSwitch(): THREE.Group {
  const g = group('limit', box(20, 10, 6.5, mat(0x111214), [0, 5, 0], 0.8), box(1.5, 1.5, 6, mat(0xd6d7da, { metal: 0.6 }), [4, 10.7, 0]), box(16, 0.6, 4, mat(0xc9ced4, { metal: 0.7 }), [-1, 12, 0], 0.2));
  (g.children[2] as THREE.Mesh).rotation.z = 0.18;
  return pins(g, { C: [-6, 0, 0], NO: [0, 0, 0], NC: [6, 0, 0] });
}
/** 20 mm lifting electromagnet: steel cup with the red coil ring showing round the pole face, threaded stud on top. */
export function electromagnet(): THREE.Group {
  const steel = mat(0x9ea3aa, { metal: 0.85, rough: 0.28 });
  const g = group('magnet', cyl(10, 14, steel, [0, -7, 0], 40), cyl(3, 7, mat(0xb9bec5, { metal: 0.9, rough: 0.3 }), [0, 3.5, 0], 16));
  for (let k = 0; k < 9; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.22, 4, 18), steel); t.rotation.x = Math.PI / 2; t.position.y = 0.6 + k * 0.7; g.add(t); }
  const coil = new THREE.Mesh(new THREE.RingGeometry(4.2, 8.4, 40), mat(0x8a2a1e, { rough: 0.5 })); coil.rotation.x = Math.PI / 2; coil.position.y = -14.02; g.add(coil);
  const pole = cyl(4, 0.4, mat(0xc4c8cd, { metal: 0.95, rough: 0.2 }), [0, -14.1, 0], 28); g.add(pole);
  for (const x of [-4, 4]) g.add(cyl(0.5, 4, mat(x < 0 ? 0xd33a2c : 0x1b1c1f), [x, 2, -5], 8));
  return pins(g, { '+': [-4, 6, 0], '-': [4, 6, 0] });
}
export function mecanumWheel(left: boolean): THREE.Group {
  const g = new THREE.Group(); g.name = 'mecanum';
  const hub = cyl(14, 26, mat(0x2b2d33, { metal: 0.4 }), [0, 0, 0], 24); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (const z of [-11, 11]) { const p = cyl(20, 2, mat(0xb9bec6, { metal: 0.7 }), [0, 0, z], 24); p.rotation.x = Math.PI / 2; g.add(p); }
  // 60 mm wheel: ten barrel rollers (ellipsoids) whose axes lie in the tangent plane at 45° to the hub axis
  const rg = new THREE.SphereGeometry(1, 16, 10); rg.scale(4.5, 13, 4.5);
  const rm = mat(0x151517, { rough: 0.9 });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const r = new THREE.Mesh(rg, rm); r.castShadow = true;
    r.position.set(Math.cos(a) * 22.2, Math.sin(a) * 22.2, 0);
    const d = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0).multiplyScalar(Math.SQRT1_2).add(new THREE.Vector3(0, 0, (left ? 1 : -1) * Math.SQRT1_2));
    r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(r);
  }
  return g;
}
export function solarPanel(w = 110, d = 70): THREE.Group {
  const g = group('solar', box(w, 3, d, mat(0x1a2c5a, { rough: 0.2, metal: 0.4 }), [0, 1.5, 0], 1), box(w + 2, 2, d + 2, mat(0xc8cbd0, { metal: 0.7 }), [0, 0.5, 0], 0.5));
  for (let i = 1; i < 6; i++) g.add(box(0.6, 3.1, d - 2, mat(0xd0d6e0, { metal: 0.6 }), [-w / 2 + (w / 6) * i, 1.6, 0]));
  for (let j = 1; j < 4; j++) g.add(box(w - 2, 3.1, 0.4, mat(0x9aa4b4, { metal: 0.6 }), [0, 1.6, -d / 2 + (d / 4) * j]));
  return pins(g, { '+': [w / 2, 0, -6], '-': [w / 2, 0, 6] });
}
export function cncShield(): THREE.Group {
  const g = group('cnc', pcb(68.6, 53.3, 0x1f5fa8));
  for (let i = 0; i < 3; i++) { const s = box(15.2, 10, 20.3, mat(0x1a5c2a), [-20 + i * 20, 6.5, 6], 0.4); g.add(s, box(9, 4, 9, mat(0xb9bec4, { metal: 0.7 }), [-20 + i * 20, 13.5, 6], 0.5)); }
  g.add(box(10, 10, 8, mat(0x1d7a3a), [28, 5.6, -20], 0.6), hdr(4, [-26, 1.6, -22]), hdr(4, [-14, 1.6, -22]), hdr(6, [4, 1.6, -22]));
  const l = label('CNC SHIELD V3', 26, 5, { fg: '#ffffff', size: 2.4 }); l.position.set(0, 1.62, 20); g.add(l);
  return pins(g, { '12V+': [28, 10, -23], '12V-': [31, 10, -23], XMOT: [-26, 4, -22], YMOT: [-14, 4, -22], XLIM: [4, 4, -22], YLIM: [6.5, 4, -22], SERVO: [9, 4, -22], '5V': [11.5, 4, -22], GND: [14, 4, -22] });
}
/** 5 V single relay module: SRD-05VDC can, screw terminal (NO/COM/NC), driver transistor, LED and the 3-pin header. */
export function relay(): THREE.Group {
  const g = group('relay', pcbBoard(26, 34, 0x1f5fa8));
  g.add(box(15, 15, 19, mat(0x2167c4, { rough: 0.4 }), [0, 9.1, -4], 0.6));
  const l = label('SRD-05VDC-SL-C', 13, 3.2, { fg: '#ffffff', size: 1.3 }); l.position.set(0, 16.65, -6); g.add(l);
  const tb = box(15, 8, 8, mat(0x1d6fb8, { rough: 0.45 }), [0, 5.6, 12], 0.5); g.add(tb);
  for (const x of [-5, 0, 5]) { g.add(cyl(1.4, 0.6, mat(0xc9ced4, { metal: 0.9, rough: 0.3 }), [x, 9.9, 12], 16)); g.add(box(2.2, 0.3, 0.4, mat(0x111111), [x, 10.25, 12], 0.05)); }
  g.add(box(3, 1.1, 2.6, mat(0x111214, { rough: 0.4 }), [-7, 2.15, -16 + 9], 0.2), box(1.6, 0.8, 0.8, mat(0xd33a2c, { emissive: 0x330000 }), [7, 2, -16 + 8], 0.2));
  for (const x of [-2.54, 0, 2.54]) g.add(box(0.64, 7, 0.64, mat(C_GOLD, { metal: 0.9, rough: 0.3 }), [x, 4.6, -16]), box(2.5, 2.5, 2.5, mat(0x141416), [x, 2.85, -16]));
  return pins(g, { VCC: [-2.54, 1.8, -16], GND: [0, 1.8, -16], IN: [2.54, 1.8, -16], COM: [0, 9, 16], NO: [-4, 9, 16] });
}
