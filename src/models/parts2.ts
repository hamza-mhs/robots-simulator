// More real parts for the second batch of robots. Units: mm, Y up. Each sets named pins for wiring.
import * as THREE from 'three';
import { mergeGeometries } from './merge';
import { C, box, cable, circleHole, cyl, group, header, label, mat, mesh, pins, plate, roundedRect, row } from './kit';
import { antennaTrace, crystal, electrolytic, ic, padRing, passives, smdLed, solderRow, sot223, tactile, usbPort } from './detail';
import { pcb } from './components';

type V3 = [number, number, number];
const metal = (c = C.silver, r = 0.3) => mat(c, { metal: 0.85, rough: r });
const black = () => mat(0x141517, { rough: 0.5 });
function silkLabel(text: string, w: number, h: number, at: V3, size = 1.2, fg = '#ffffff') { const l = label(text, w, h, { fg, size }); l.position.set(at[0], at[1], at[2]); return l; }

// ───────────── drone ─────────────
/** 2207 brushless outrunner. Origin = base centre, shaft up (+Y). userData.bell spins. */
export function brushless(kv = '1950KV'): THREE.Group {
  const g = group('brushless', cyl(14, 3, metal(0x2a2c30, 0.4), [0, 1.5, 0], 32));
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; g.add(cyl(1.2, 0.4, metal(0x0a0a0a), [Math.cos(a) * 9.5, 0, Math.sin(a) * 9.5], 10)); }
  // stator windings visible through the bell's gap
  const wind: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; const b = new THREE.BoxGeometry(3.2, 7, 3.2); b.rotateY(-a); b.translate(Math.cos(a) * 9.5, 7, Math.sin(a) * 9.5); wind.push(b); }
  g.add(mesh(mergeGeometries(wind), mat(C.copper, { metal: 0.7, rough: 0.35 })));
  const bell = new THREE.Group(); bell.position.y = 4; g.add(bell);
  const ringG = new THREE.CylinderGeometry(14, 14, 10, 40, 1, true);
  bell.add(mesh(ringG, mat(0x1d3fa0, { metal: 0.7, rough: 0.3 })), cyl(14, 1.4, mat(0x1d3fa0, { metal: 0.7, rough: 0.3 }), [0, 5.7, 0], 40));
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; const h = cyl(2.6, 1.6, mat(0x0b0b0c), [Math.cos(a) * 8.5, 5.8, Math.sin(a) * 8.5], 14); bell.add(h); }
  bell.add(cyl(14.1, 0.6, metal(C.silver, 0.25), [0, -3.7, 0], 40));
  const lb = label(kv, 12, 3, { fg: '#e8ecf4', size: 1.8 }); lb.position.set(0, 6.45, 0); bell.add(lb);
  g.add(cyl(2.5, 14, metal(C.silver, 0.2), [0, 16, 0], 16), cyl(4, 5, metal(0xc9a14a, 0.3), [0, 26, 0], 6));
  g.userData.bell = bell;
  g.add(cable([[0, 2, 14], [0, 1, 22], [4, 0, 34]], [0x111111, 0x111111, 0x111111], 0.6));
  return pins(g, { plug: [4, 0, 34] });
}
/** 5" tri-blade prop. Origin = hub, flat in XZ. userData.disc = blur disc. */
export function propeller(color = 0xff5a1f): THREE.Group {
  const g = group('prop', cyl(5, 6, mat(color, { rough: 0.3 }), [0, 0, 0], 20));
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.3, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  for (let k = 0; k < 3; k++) {
    const s = new THREE.Shape(); s.moveTo(4, -3); s.quadraticCurveTo(30, -9, 62, -5); s.quadraticCurveTo(65, 0, 60, 3); s.quadraticCurveTo(30, 6, 4, 3); s.lineTo(4, -3);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
    const bl = new THREE.Mesh(geo, m); bl.rotation.set(0.18, (k / 3) * Math.PI * 2, 0); bl.castShadow = true; g.add(bl);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(64, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; disc.visible = false; g.add(disc); g.userData.disc = disc;
  return g;
}
/** 5" carbon freestyle frame bottom plate (true-X, 220 mm motor-to-motor). Origin = centre, top at y=4. Motor mounts at (±77.8, ±77.8). */
export function quadFrame(): THREE.Group {
  const s = roundedRect(46, 46, 8);
  const carbon = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.35, metalness: 0.2 });
  const g = group('frame', plate(s, 4, carbon, 0.3));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const arm = box(118, 4, 14, carbon, [sx * 39, 2, sz * 39], 2); arm.rotation.y = -Math.atan2(sz, sx); g.add(arm);
    const pad = plate((() => { const p = new THREE.Shape(); p.absarc(0, 0, 15, 0, Math.PI * 2, false); p.holes.push(circleHole(0, 0, 3)); return p; })(), 4, carbon, 0.3); pad.position.set(sx * 77.8, 0, sz * 77.8); g.add(pad);
  }
  for (const [x, z] of [[-15.25, -15.25], [15.25, -15.25], [-15.25, 15.25], [15.25, 15.25]] as const) g.add(cyl(1.6, 0.3, metal(0x0a0a0a), [x, 4.05, z], 12));
  return g;
}
export function quadTop(): THREE.Group {
  const carbon = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.35, metalness: 0.2 });
  const s = roundedRect(44, 120, 8); s.holes.push(circleHole(0, 30, 6));
  return group('top', plate(s, 2.5, carbon, 0.3));
}
/** 30.5 × 30.5 F405 flight controller. Origin = PCB bottom centre. */
export function flightController(): THREE.Group {
  const g = group('fc', pcb(36, 36, 0x161616, [[-15.25, -15.25], [15.25, -15.25], [-15.25, 15.25], [15.25, 15.25]], 3));
  g.add(ic(7, 7, 12, [0, 1.6, 0], 'STM32F405', { quad: true, pitch: 0.5 }), ic(3, 3, 4, [8, 1.6, -8], 'ICM'), sot223([-9, 1.6, 9], 'BEC'), crystal([-9, 1.6, -9]));
  g.add(passives(-14, -14, 14, 14, 1.6, 30, 51), usbPort('c', [17, 1.6, 0], 1), tactile([-13, 1.6, 0], true));
  for (const [x, z] of [[-15.25, -15.25], [15.25, -15.25], [-15.25, 15.25], [15.25, 15.25]] as const) g.add(padRing([x, 1.6, z], 3), cyl(2.6, 2, mat(0x3a3a3a, { rough: 0.9 }), [x, -1, z], 16));
  g.add(silkLabel('F405 FC', 10, 3, [0, 1.63, 13], 1.6));
  return pins(g, { RX2: [12, 1.8, 15], TX2: [10, 1.8, 15], '5V': [8, 1.8, 15], GND: [6, 1.8, 15], SDA: [-6, 1.8, 15], SCL: [-8, 1.8, 15], RX6: [-12, 1.8, -15], TX6: [-10, 1.8, -15], '4V5': [-14, 1.8, 15], ESC: [0, -1, -15] });
}
/** 4-in-1 45 A ESC (30.5 mounting). Origin = PCB bottom centre. Motor pads at the four corners. */
export function esc4in1(): THREE.Group {
  const g = group('esc', pcb(40, 40, 0x111111, [[-15.25, -15.25], [15.25, -15.25], [-15.25, 15.25], [15.25, 15.25]], 3));
  const fets: THREE.BufferGeometry[] = [];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) for (let k = 0; k < 6; k++) { const b = new THREE.BoxGeometry(3.2, 1, 3.2); b.translate(sx * (6 + (k % 3) * 3.8), 2.1, sz * (6 + Math.floor(k / 3) * 4)); fets.push(b); }
  g.add(mesh(mergeGeometries(fets), mat(0x1c1c1e, { rough: 0.35 })), ic(5, 5, 8, [0, 1.6, 0], 'AT32', { quad: true, pitch: 0.5 }), passives(-18, -18, 18, 18, 1.6, 26, 77));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) for (let k = 0; k < 3; k++) g.add(box(2.6, 0.3, 3.4, metal(0xd8b04a, 0.3), [sx * 19, 1.75, sz * (8 + k * 4)]));
  g.add(box(5, 0.6, 6, metal(0xd8b04a), [0, 1.9, 18]), box(5, 0.6, 6, metal(0xd8b04a), [8, 1.9, 18]));
  g.add(silkLabel('45A 4in1 BLHeli_32', 22, 3, [0, 1.63, -17], 1.5));
  return pins(g, { 'BAT+': [-0, 2, 18], 'BAT-': [8, 2, 18], M1: [19, 2, 12], M2: [19, 2, -12], M3: [-19, 2, -12], M4: [-19, 2, 12], FC: [0, 2, -15] });
}
/** ExpressLRS receiver (tiny) with T-antenna. */
export function elrsRx(): THREE.Group {
  const g = group('elrs', pcb(11, 20, 0x161616));
  g.add(ic(4, 4, 6, [0, 1.6, 0], 'ESP8285', { quad: true, pitch: 0.5 }), ic(3, 3, 4, [0, 1.6, 6]), smdLed([3.5, 1.6, -7], 0x3aff88));
  g.add(cable([[0, 2, 10], [0, 4, 30], [-14, 6, 36]], [0x111111], 0.5), cable([[0, 4, 30], [14, 6, 36]], [0x111111], 0.5));
  return pins(g, { '5V': [-3.8, 1.8, -9], GND: [-1.3, 1.8, -9], TX: [1.3, 1.8, -9], RX: [3.8, 1.8, -9] });
}
/** M10 GPS + compass module with ceramic patch antenna. */
export function gpsModule(): THREE.Group {
  const g = group('gps', pcb(25, 25, 0x161616), box(18, 4, 18, mat(0xb9a98a, { rough: 0.5 }), [0, 3.6, 0], 0.5), box(12, 0.2, 12, metal(C.silver, 0.3), [0, 5.7, 0]));
  return pins(g, { '5V': [-6, 0, 12.5], GND: [-3.5, 0, 12.5], TX: [-1, 0, 12.5], RX: [1.5, 0, 12.5], SDA: [4, 0, 12.5], SCL: [6.5, 0, 12.5] });
}
/** 4S 1300 mAh LiPo (racing). Origin = centre. Leads at +X. */
export function lipo4s(text = '4S 14.8V 1300mAh 100C'): THREE.Group {
  const g = group('lipo4s', box(72, 34, 36, mat(0xd62f2f, { rough: 0.35 }), [0, 0, 0], 3));
  const l = label('LiPo\n' + text, 64, 28, { fg: '#ffffff', bg: '#d62f2f', size: 5 }); l.position.set(0, 17.05, 0); g.add(l);
  g.add(cable([[36, 6, -6], [48, 8, -8], [60, 10, -12]], [C.red, C.black], 1.6), box(16, 8, 8.2, mat(0xe8c21a, { rough: 0.5 }), [66, 10, -12], 1));
  g.add(cable([[36, -6, 10], [44, -6, 12]], [C.red, 0x222222, 0x222222, 0x222222, 0x222222], 0.4), box(10, 4, 5, mat(0xffffff, { rough: 0.6 }), [48, -6, 12]));
  return pins(g, { '+': [74, 10, -13.5], '-': [74, 10, -10.5] });
}

// ───────────── radio, small boards ─────────────
/** nRF24L01+ 2.4 GHz module with PCB antenna. Pins on a 2×4 header pointing −Y. */
export function nrf24(pa = false): THREE.Group {
  const g = group('nrf24', pcb(pa ? 41 : 29, 15, 0x1f6b3a));
  g.add(ic(4, 4, 5, [2, 1.6, 0], 'nRF24', { quad: true, pitch: 0.5 }), crystal([-3, 1.6, -4.5]), passives(-8, -6, 6, 6, 1.6, 8, 61));
  if (pa) { g.add(cyl(4, 6, black(), [27, 4, 0], 16), cable([[20.5, 1.8, 0], [24, 2, 0]], [0xc9a14a], 0.4)); g.add(cyl(3.2, 7, black(), [30, 4, 0], 16).rotateZ(Math.PI / 2)); g.add(cyl(3.2, 7, black(), [34, 7.5, 0], 16)); const ant = cyl(3, 95, black(), [34, 4 + 3.5 + 47.5 + 3.5, 0], 12); g.add(ant); /* SMA, 90° knuckle, rubber-duck antenna standing up */ }
  else g.add(antennaTrace(8, -6, 6, 12, 1.65));
  const h = header(4, 2, { down: true }); h.position.set(-10, 0, 0); h.rotation.y = Math.PI / 2; g.add(h);
  return pins(g, { GND: [-11.27, -6, -3.81], VCC: [-8.73, -6, -3.81], CE: [-11.27, -6, -1.27], CSN: [-8.73, -6, -1.27], SCK: [-11.27, -6, 1.27], MOSI: [-8.73, -6, 1.27], MISO: [-11.27, -6, 3.81], IRQ: [-8.73, -6, 3.81] });
}
/** Arduino Nano (18 × 45). Origin = PCB bottom centre, long side along X, pins down. */
export function arduinoNano(): THREE.Group {
  const g = group('nano', pcb(43.2, 18, 0x1f5fa8));
  g.add(ic(7, 7, 8, [5, 1.6, 0], 'ATMEGA328P', { quad: true, pitch: 0.8 }), ic(6, 4, 8, [-8, 1.6, 0], 'CH340'), usbPort('micro', [-20, 1.6, 0]), tactile([12, 1.6, 0], true), crystal([-1, 1.6, 4]), sot223([15, 1.6, -4]), passives(-16, -6, 18, 6, 1.6, 16, 13), smdLed([17, 1.6, 5], 0x55ff66));
  for (const z of [-7.62, 7.62]) { const h = header(15, 1, { down: true }); h.position.set(0, 0, z); g.add(h, solderRow(15, [0, 1.6, z])); }
  const top = ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RST', 'RX0', 'TX1'];
  const bot = ['D13', '3V3', 'REF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST2', 'GND2', 'VIN'];
  pins(g, row(top.slice().reverse(), [-17.78, -7, -7.62], [2.54, 0, 0]));
  pins(g, row(bot, [-17.78, -7, 7.62], [2.54, 0, 0]));
  return g;
}
/** AMS1117-3.3 regulator breakout. */
export function ams1117Board(): THREE.Group {
  const g = group('ams', pcb(14, 12, 0x1f5fa8), sot223([0, 1.6, -1]), smdLed([5, 1.6, 4], 0xff3a3a));
  return pins(g, { IN: [-2.54, 1.8, 6], GND: [0, 1.8, 6], OUT: [2.54, 1.8, 6] });
}
/** N20 micro gear motor (12 × 10 × 34) with metal gearbox. Shaft along +X. */
export function n20(): THREE.Group {
  const g = group('n20', box(15, 10, 12, metal(C.silver, 0.4), [-7.5, 0, 0], 2), box(9, 10, 12, metal(0xc9a14a, 0.35), [4.5, 0, 0], 0.5), cyl(1.5, 10, metal(), [14, 0, 0], 10));
  (g.children[2] as THREE.Mesh).rotation.z = Math.PI / 2;
  g.add(box(1, 4, 8, mat(0xd8b04a), [-15.5, 0, 0]));
  return pins(g, { '+': [-16, 2, -3], '-': [-16, 2, 3] });
}
/** DRV8833 dual H-bridge breakout. */
export function drv8833(): THREE.Group {
  const g = group('drv8833', pcb(18, 16, 0x5b2a86), ic(5, 4, 8, [0, 1.6, 0], '8833'), passives(-7, -6, 7, 6, 1.6, 6, 91));
  for (const z of [-6.35, 6.35]) { const h = header(6, 1, { down: true }); h.position.set(0, 0, z); g.add(h); }
  pins(g, row(['IN1', 'IN2', 'IN3', 'IN4', 'VCC', 'GND'], [-6.35, -6, -6.35], [2.54, 0, 0]));
  return pins(g, row(['OUT1', 'OUT2', 'OUT3', 'OUT4', 'EEP', 'ULT'], [-6.35, -6, 6.35], [2.54, 0, 0]));
}
/** L298N dual H-bridge module with heat sink, screw terminals and 5 V regulator. */
export function l298n(): THREE.Group {
  const g = group('l298n', pcb(43, 43, 0xa8231f, [[-19, -19], [19, -19], [-19, 19], [19, 19]], 2));
  const sink = new THREE.Group(); for (let k = 0; k < 7; k++) sink.add(box(2, 22, 15, metal(0x2a2a2e, 0.5), [-9 + k * 3, 12.6, -6]));
  sink.add(box(23, 2, 15, metal(0x2a2a2e, 0.5), [0, 2.6, -6])); g.add(sink, box(16, 18, 4, black(), [0, 10, 2.5]));
  const term = (x: number, z: number, n: number, rot = 0) => { const t = box(n * 5, 10, 7.5, mat(0x2d6fd1, { rough: 0.6 }), [x, 6.6, z]); t.rotation.y = rot; g.add(t); for (let i = 0; i < n; i++) g.add(cyl(1.3, 0.6, metal(), [x + (rot ? 0 : (i - (n - 1) / 2) * 5), 11.8, z + (rot ? (i - (n - 1) / 2) * 5 : 0)], 10)); };
  term(-18, -12, 2, Math.PI / 2); term(18, -12, 2, Math.PI / 2); term(0, 17, 3);
  g.add(sot223([-12, 1.6, 10], '78M05'), electrolytic(3, 7, [12, 1.6, 8], 0x16181b), electrolytic(3, 7, [16, 1.6, 2], 0x16181b));
  const h = header(6, 1); h.position.set(9, 1.6, 20); g.add(h);
  return pins(g, { OUT1: [-18, 11.8, -14.5], OUT2: [-18, 11.8, -9.5], OUT3: [18, 11.8, -9.5], OUT4: [18, 11.8, -14.5], '12V': [-5, 11.8, 17], GND: [0, 11.8, 17], '5V': [5, 11.8, 17], ENA: [2.65, 9, 20], IN1: [5.19, 9, 20], IN2: [7.73, 9, 20], IN3: [10.27, 9, 20], IN4: [12.81, 9, 20], ENB: [15.35, 9, 20] });
}

// ───────────── sensing ─────────────
/** HLK-LD2410 24 GHz mmWave presence radar (35 × 7 × 1.6 with patch antennas). Antennas face +Y. */
export function ld2410(): THREE.Group {
  const g = group('ld2410', pcb(35, 7.5, 0x1f6b3a));
  for (let k = 0; k < 4; k++) g.add(box(2.6, 0.06, 2.6, metal(0xd8b04a, 0.3), [-12 + k * 4, 1.64, -1]), box(2.6, 0.06, 2.6, metal(0xd8b04a, 0.3), [4 + k * 3.2, 1.64, 1.2]));
  g.add(silkLabel('HLK-LD2410', 12, 2, [-2, 1.63, 2.6], 1.3));
  const back = new THREE.Group(); back.add(ic(5, 5, 8, [6, 0, 0], '', { quad: true, pitch: 0.5 }), passives(-15, -3, 15, 3, 0, 10, 17)); back.rotation.z = Math.PI; g.add(back);
  const h = header(5, 1, { down: true }); h.position.set(-12, 0, 0); h.rotation.y = Math.PI / 2; g.add(h);
  return pins(g, { OUT: [-12, -6, -5.08], RX: [-12, -6, -2.54], TX: [-12, -6, 0], GND: [-12, -6, 2.54], VCC: [-12, -6, 5.08] });
}
/** 2.8" ILI9341 SPI TFT (86 × 50) with SD slot. Screen faces +Y; userData.screen is a 240×320 canvas plane. */
export function tft28(): THREE.Group {
  const g = group('tft28', pcb(86, 50, 0xa8231f, [[-40, -22], [40, -22], [-40, 22], [40, 22]], 2));
  g.add(box(70, 3.4, 50 - 2, mat(0x0d0d0f, { rough: 0.3 }), [3, 3.3, 0], 0.4));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(57.6, 43.2), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  scr.rotation.x = -Math.PI / 2; scr.position.set(3, 5.05, 0); scr.name = 'screen'; g.add(scr); g.userData.screen = scr;
  const h = header(9, 1, { down: true }); h.rotation.y = Math.PI / 2; h.position.set(-40.5, 0, 0); g.add(h);
  const nm = ['VCC', 'GND', 'CS', 'RESET', 'DC', 'MOSI', 'SCK', 'LED', 'MISO'];
  return pins(g, row(nm, [-40.5, -6, -10.16], [0, 0, 2.54]));
}
/** VL53L0X time-of-flight laser distance sensor breakout. Sensor faces +Y. */
export function vl53l0x(): THREE.Group {
  const g = group('vl53', pcb(13, 18, 0x5b2a86), box(4.4, 1, 2.4, black(), [0, 2.1, -3]), box(1.2, 0.2, 0.8, mat(0x223355, { rough: 0.05 }), [-1, 2.65, -3]), box(1.2, 0.2, 0.8, mat(0x223355, { rough: 0.05 }), [1, 2.65, -3]), sot223([0, 1.6, 4], ''));
  const h = header(6, 1, { down: true }); h.position.set(0, 0, 7.6); g.add(h);
  return pins(g, row(['VIN', 'GND', 'SCL', 'SDA', 'GPIO1', 'XSHUT'], [-6.35, -6, 7.6], [2.54, 0, 0]));
}
/** QRE1113 / TCRT5000 single edge sensor (faces −Y). */
export function edgeSensor(): THREE.Group {
  const g = group('edge', pcb(10, 14, C.pcbBlack), box(4, 3, 3.4, black(), [0, -1.5, -2]), cyl(1, 0.4, mat(0x3a1a6a, { emissive: 0x110022 }), [-0.9, -3.2, -2], 10), cyl(1, 0.4, mat(0x222222), [0.9, -3.2, -2], 10));
  return pins(g, { VCC: [-2.54, 1.8, 6], GND: [0, 1.8, 6], OUT: [2.54, 1.8, 6] });
}
export function bme280(): THREE.Group { const g = group('bme280', pcb(13, 10, 0x5b2a86), box(2.5, 0.9, 2.5, metal(C.silver, 0.3), [0, 2.05, -1])); return pins(g, row(['VIN', 'GND', 'SCL', 'SDA'], [-3.81, 1.8, 4.5], [2.54, 0, 0])); }
export function compass(): THREE.Group { const g = group('qmc', pcb(14, 13, 0x1f5fa8), ic(3, 3, 4, [0, 1.6, -1], '5883')); return pins(g, row(['VCC', 'GND', 'SCL', 'SDA', 'DRDY'], [-5.08, 1.8, 5.5], [2.54, 0, 0])); }
/** MAX9814 microphone amplifier with auto gain. */
export function max9814(): THREE.Group {
  const g = group('max9814', pcb(26, 14, 0x5b2a86), cyl(4.9, 4, black(), [-6, 3.6, 0], 24), cyl(4.6, 0.2, mat(0x333333, { rough: 0.95 }), [-6, 5.7, 0], 24), ic(3, 3, 4, [5, 1.6, 0]));
  return pins(g, row(['AR', 'OUT', 'GAIN', 'VDD', 'GND'], [11, 1.8, -5.08], [0, 0, 2.54]));
}
/** 2.2" flex sensor strip (resistance rises as it bends). Lies along X. */
export function flexSensor(len = 56): THREE.Group {
  const g = group('flex', box(len, 0.4, 6.4, mat(0xd9d4c0, { rough: 0.6 }), [len / 2, 0, 0]), box(len - 8, 0.05, 4, mat(0x111111), [len / 2 + 2, 0.22, 0]), box(7, 1.5, 6.4, black(), [-1, 0.4, 0]));
  return pins(g, { '1': [-4, 0.5, -1.3], '2': [-4, 0.5, 1.3] });
}
/** Round FSR force sensor (fingertip). */
export function fsr(): THREE.Group { const g = group('fsr', cyl(6, 0.4, mat(0x111111, { rough: 0.5 }), [0, 0, 0], 28), box(3, 0.3, 16, mat(0xd9d4c0), [0, 0, 13])); return pins(g, { '1': [-0.8, 0.3, 21], '2': [0.8, 0.3, 21] }); }

// ───────────── loads & discrete parts ─────────────
/** 12 V push solenoid (frame type, 30 mm stroke 10 mm). Plunger along +X. userData.plunger moves. */
export function solenoid(): THREE.Group {
  const g = group('solenoid', box(30, 15, 13, metal(C.silver, 0.45), [0, 7.5, 0], 0.4), cyl(6, 26, mat(0x2b2b30, { rough: 0.5 }), [0, 7.5, 0], 24));
  (g.children[1] as THREE.Mesh).rotation.z = Math.PI / 2;
  const pl = new THREE.Group(); const rod = cyl(3.2, 22, metal(C.silver, 0.2), [20, 7.5, 0], 16); rod.rotation.z = Math.PI / 2; pl.add(rod, cyl(5, 2, black(), [31, 7.5, 0], 20)); (pl.children[1] as THREE.Mesh).rotation.z = Math.PI / 2;
  g.add(pl); g.userData.plunger = pl;
  g.add(cable([[-15, 10, -3], [-24, 10, -4], [-34, 8, -4]], [C.red, C.black], 0.5));
  return pins(g, { '+': [-34, 8, -5.5], '-': [-34, 8, -2.5] });
}
/** TO-220 N-channel MOSFET (IRLZ44N etc.) standing up, legs down into a board. */
export function mosfet(text = 'IRLZ44N'): THREE.Group {
  const g = group('mosfet', box(10, 9, 4.5, black(), [0, 7.5, 0], 0.3), box(10, 6.5, 1.3, metal(C.silver, 0.3), [0, 14.7, -1.6]), cyl(1.8, 1.4, metal(0x0a0a0a), [0, 15.3, -1.6], 16));
  for (const x of [-2.54, 0, 2.54]) g.add(box(0.8, 5, 0.5, metal(), [x, 0.5, 0]));
  const l = label(text, 9, 4, { fg: '#bbbbbb', size: 1.3 }); l.rotation.set(0, 0, 0); l.position.set(0, 7.5, 2.27); g.add(l);
  return pins(g, { G: [-2.54, 0, 0], D: [0, 0, 0], S: [2.54, 0, 0] });
}
/** TO-92 NPN transistor (2N2222 / BC547). Flat face +Z. */
export function npn(text = '2N2222'): THREE.Group {
  const sh = new THREE.Shape(); sh.absarc(0, 0, 2.4, 0, Math.PI, false); sh.lineTo(-2.4, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 5, bevelEnabled: false }); geo.rotateX(Math.PI / 2); geo.rotateY(Math.PI); geo.translate(0, 8, 0);
  const g = group('npn', mesh(geo, black()));
  for (const x of [-1.27, 0, 1.27]) g.add(box(0.45, 3, 0.4, metal(), [x, 1.5, 0]));
  const l = label(text, 4.4, 2, { fg: '#bbb', size: 0.8 }); l.rotation.set(0, 0, 0); l.position.set(0, 5.5, 0.02); g.add(l);
  return pins(g, { E: [-1.27, 0, 0], B: [0, 0, 0], C: [1.27, 0, 0] });
}
/** 1N4007-style diode lying along X, legs bent down. The silver band marks the cathode (K). */
export function diode(): THREE.Group {
  const g = group('diode', cyl(1.35, 5.2, black(), [0, 2.4, 0], 16), cyl(1.38, 0.8, metal(C.silver, 0.4), [2, 2.4, 0], 16));
  g.children.forEach(c => (c.rotation.z = Math.PI / 2));
  for (const sx of [-1, 1]) { const h = cyl(0.3, 2.6, metal(), [sx * 3.9, 2.4, 0], 8); h.rotation.z = Math.PI / 2; g.add(h, cyl(0.3, 3, metal(), [sx * 5.08, 1, 0], 8)); }
  return pins(g, { A: [-5.08, -0.5, 0], K: [5.08, -0.5, 0] });
}
/** 5 mm through-hole LED. */
export function led5(color: number): THREE.Group {
  const lens = cyl(2.5, 6, new THREE.MeshStandardMaterial({ color, roughness: 0.2, transparent: true, opacity: 0.85, emissive: 0x000000 }), [0, 5, 0], 20);
  const g = group('led5', lens, new THREE.Mesh(new THREE.SphereGeometry(2.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lens.material), cyl(2.9, 1, lens.material as THREE.Material, [0, 2.2, 0], 20), box(0.5, 2, 0.5, metal(), [-1.27, 0.8, 0]), box(0.5, 2, 0.5, metal(), [1.27, 0.8, 0]));
  (g.children[1] as THREE.Mesh).position.y = 8; g.userData.lens = lens;
  return pins(g, { A: [1.27, 0, 0], K: [-1.27, 0, 0] });
}
/** Active 5 V buzzer (12 mm). */
/** 12 mm active buzzer: sealed can, sound hole, the "+" sticker and two legs. */
export function buzzer(): THREE.Group {
  const g = group('buzzer', cyl(6, 9, black(), [0, 4.5, 0], 32), cyl(5.7, 0.3, mat(0x1c1d20, { rough: 0.35 }), [0, 9.1, 0], 32), cyl(1, 0.2, mat(0x020203), [0, 9.25, 0], 16));
  const seal = new THREE.Mesh(new THREE.TorusGeometry(5.95, 0.3, 6, 32), black()); seal.rotation.x = Math.PI / 2; seal.position.y = 9; g.add(seal);
  const l = label('+', 2, 2, { fg: '#fff', size: 1.6 }); l.position.set(-3.5, 9.27, 0); g.add(l);
  for (const x of [-3.25, 3.25]) g.add(cyl(0.3, 3, metal(C.silver, 0.3), [x, -1.5, 0], 8));
  return pins(g, { '+': [-3.25, 0, 0], '-': [3.25, 0, 0] });
}
/** Perfboard (stripless). Origin = bottom centre. */
export function perfboard(w = 70, d = 50): THREE.Group {
  const cv = document.createElement('canvas'); cv.width = Math.round(w * 4); cv.height = Math.round(d * 4); const c = cv.getContext('2d')!;
  c.fillStyle = '#c9a26b'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#b07a3a';
  for (let x = 5; x < cv.width; x += 10.16) for (let y = 5; y < cv.height; y += 10.16) { c.beginPath(); c.arc(x, y, 3.2, 0, 7); c.fill(); c.fillStyle = '#2a2016'; c.beginPath(); c.arc(x, y, 1.2, 0, 7); c.fill(); c.fillStyle = '#b07a3a'; }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const g = group('perf', box(w, 1.6, d, mat(0xc9a26b, { rough: 0.7 }), [0, 0.8, 0]));
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); top.rotation.x = -Math.PI / 2; top.position.y = 1.62; g.add(top);
  return g;
}
/** 5.5 × 2.1 barrel jack on a little board (12 V in). */
/** 5.5 × 2.1 mm PCB DC jack on a small breakout: barrel opening and centre pin facing −z, + and − pads at the back. */
export function barrelJack(): THREE.Group {
  const g = group('jack', pcb(14, 16, C.pcbBlack));
  g.add(box(9, 11, 14, black(), [0, 7.1, -1], 0.6));
  const mouth = cyl(3.2, 1, mat(0x050506, { rough: 0.9 }), [0, 7.1, -8.05], 24); mouth.rotation.x = Math.PI / 2; mouth.userData.noPhys = true; g.add(mouth);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.35, 8, 28), black()); ring.position.set(0, 7.1, -8.1); g.add(ring);
  const pin = cyl(1, 6, metal(C.gold, 0.25), [0, 7.1, -6], 12); pin.rotation.x = Math.PI / 2; pin.userData.noPhys = true; g.add(pin);
  for (const x of [-3, 3]) g.add(cyl(1.1, 0.25, metal(C.silver, 0.3), [x, 1.72, 6], 14));
  g.add(label('+  −', 7, 2, { fg: '#e8e8e8', size: 1.6 }), );
  (g.children[g.children.length - 1] as THREE.Mesh).position.set(0, 1.62, 3.6);
  return pins(g, { '+': [-3, 1.8, 6], '-': [3, 1.8, 6] });
}

// ───────────── computers & cameras ─────────────
/** Raspberry Pi Zero 2 W (65 × 30). Origin = PCB bottom centre. 40-pin header along the +Z edge. */
export function piZero(): THREE.Group {
  const g = group('pizero', pcb(65, 30, 0x1f6b3a, [[-29, -11.5], [29, -11.5], [-29, 11.5], [29, 11.5]], 3));
  g.add(box(14.5, 1.8, 12.5, metal(C.silver, 0.3), [-2, 2.5, -2], 0.5), silkLabel('RP3A0', 8, 3, [-2, 3.42, -2], 1.4, '#555'));
  g.add(box(12, 1.5, 11, metal(0xb9bec4, 0.35), [-25, 2.35, -4]), usbPort('micro', [16, 1.6, -13], 1), usbPort('micro', [28, 1.6, -13], 1), box(11, 3.4, 7.5, metal(), [-20, 3.3, -13]), box(17, 1.2, 4, mat(0xe8e2d0), [32, 2.2, 0]));
  (g.children[g.children.length - 1] as THREE.Mesh).position.set(32, 2.2, 0);
  const h = header(20, 2, { pinLen: 6 }); h.position.set(0, 1.6, 11.5); g.add(h);
  g.add(silkLabel('Raspberry Pi Zero 2 W', 26, 3, [8, 1.63, -6], 1.6), passives(-30, -10, 28, 6, 1.6, 22, 23));
  const top = 1.6 + 6;
  return pins(g, { '5V': [-24.13, top, 12.77], '5V_2': [-21.59, top, 12.77], GND: [-19.05, top, 12.77], '3V3': [-24.13, top, 10.23], SDA: [-21.59, top, 10.23], SCL: [-19.05, top, 10.23], TX: [-16.51, top, 12.77], RX: [-13.97, top, 12.77], GPIO18: [-11.43, top, 12.77], GPIO17: [-11.43, top, 10.23], GPIO27: [-8.89, top, 10.23], GND2: [-8.89, top, 12.77], GPIO19: [6.35, top, 10.23], GPIO21: [24.13, top, 12.77], GPIO20: [21.59, top, 12.77], GND3: [11.43, top, 12.77], CSI: [32, 2.4, 0], USB: [16, 3, -16] });
}
/** Raspberry Pi camera module (25 × 24) with lens and ribbon end. Lens faces +Y. */
export function piCamera(): THREE.Group {
  const g = group('picam', pcb(25, 24, 0x1f6b3a, [[-10.5, -9.5], [10.5, -9.5], [-10.5, 2.5], [10.5, 2.5]], 1));
  g.add(box(8.5, 4, 8.5, black(), [0, 3.6, -2], 0.4), cyl(3, 2, mat(0x0d0d0d, { rough: 0.2 }), [0, 6.6, -2], 24), cyl(1.8, 0.2, mat(0x223a7a, { rough: 0.05, metal: 0.5 }), [0, 7.7, -2], 20), box(16, 0.2, 6, mat(0xd99a2b), [0, 1.7, 10]));
  return pins(g, { CSI: [0, 1.8, 12] });
}
/** USB mini microphone dongle. */
/** Mini USB microphone: a metal USB-A plug and a rounded grille head. */
export function usbMic(): THREE.Group {
  const g = group('usbmic', box(12, 4.5, 12, metal(), [0, 2.25, 0], 0.4), box(10.5, 1.6, 9, mat(0x1d4fb8, { rough: 0.5 }), [0, 2.4, -1.5], 0.2));
  for (const x of [-2.5, 2.5]) g.add(box(2, 0.2, 2, mat(0x08090a), [x, 4.55, -3], 0.1));
  const head = box(11, 7, 9, black(), [0, 3.5, 10.5], 3); g.add(head);
  const grille = new THREE.Mesh(new THREE.CircleGeometry(3, 24), mat(0x2a2b2e, { metal: 0.6, rough: 0.5 })); grille.position.set(0, 3.5, 15.05); g.add(grille);
  return pins(g, { USB: [0, 2.5, -6] });
}
/** 3 W 40 mm speaker. */
export function speaker40(): THREE.Group { const g = group('spk40', cyl(20, 4, metal(0x2b2b30, 0.5), [0, 2, 0], 40), cyl(17, 0.6, mat(0x111111, { rough: 0.95 }), [0, 4.3, 0], 40), cyl(6, 1.2, metal(C.silver, 0.3), [0, 4.6, 0], 24)); return pins(g, { '+': [-18, 2, 6], '-': [-18, 2, -6] }); }
export { electrolytic as capacitorCan };
