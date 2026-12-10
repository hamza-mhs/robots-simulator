// Real components, modelled from datasheet dimensions (mm). Simplified but dimensionally faithful:
// mounting holes, tabs, headers, connectors and cable exits are where the real part has them.
import * as THREE from 'three';
import { C, box, cable, cyl, group, header, label, mat, mesh, pins, plate, rectHole, roundedRect, circleHole, row } from './kit';
import { hexStandoff, panScrew, sizeOf } from './hardware';
import { antennaTrace, crystal, dip, electrolytic, ic, padRing, passives, smdLed, solderRow, sot223, tactile, usbPort } from './detail';

// ───────────────────────── servos ─────────────────────────
export interface ServoDims { L: number; W: number; H: number; tabL: number; tabT: number; tabY: number; bumpR: number; off: number; spline: number; color: number; name: string; hornL: number }
export const SERVO: Record<string, ServoDims> = {
  // L/W/H = case; tabY = tab plane below the top face; off = spline axis distance from the case end
  SG90: { L: 22.2, W: 11.8, H: 22.7, tabL: 32.2, tabT: 2.5, tabY: 4.3, bumpR: 5.9, off: 5.9, spline: 3.2, color: C.servoBlue, name: 'SG90', hornL: 16 },
  MG90S: { L: 22.8, W: 12.2, H: 22.7, tabL: 32.5, tabT: 2.5, tabY: 4.6, bumpR: 6.0, off: 6.1, spline: 3.4, color: 0x1b1c1f, name: 'MG90S', hornL: 16 },
  MG996R: { L: 40.7, W: 19.7, H: 37.0, tabL: 54.0, tabT: 2.8, tabY: 9.2, bumpR: 9.5, off: 10.2, spline: 4.0, color: 0x1b1c1f, name: 'MG996R', hornL: 22 },
};

/**
 * Servo with its OUTPUT SHAFT AXIS at the origin, shaft pointing +Y, top face of the case at y = 0,
 * case extending toward +X from the shaft. Cable exits the far (+X) end at the bottom.
 */
/**
 * cable: true = the stock 25 cm lead with a Dupont plug hanging off the end (for bench shots);
 *        'stub' = only the first 12 mm of lead; the wiring layer draws the rest to the board it plugs into;
 *        a list of points (servo frame) = the lead routed along those points, ending in a Dupont plug.
 */
export function servo(model: keyof typeof SERVO = 'MG90S', withCable: boolean | 'stub' | [number, number, number][] = 'stub'): THREE.Group {
  const d = SERVO[model];
  const body = mat(d.color, { rough: 0.45 }), dark = mat(0x0c0d0f, { rough: 0.6 }), seam = mat(0x050505, { rough: 0.8 });
  const cx = d.L / 2 - d.off, topH = d.tabY - d.tabT / 2, botH = d.H * 0.16, midH = d.H - topH - botH;
  const g = group('servo-' + model,
    box(d.L, topH, d.W, body, [cx, -topH / 2, 0], Math.min(1.2, topH / 2)),
    box(d.L, midH, d.W, body, [cx, -topH - midH / 2, 0], 0.8),
    box(d.L - 0.2, botH, d.W - 0.2, body, [cx, -d.H + botH / 2, 0], 1),
    box(d.L + 0.06, 0.22, d.W + 0.06, seam, [cx, -topH, 0]),
    box(d.L + 0.06, 0.22, d.W + 0.06, seam, [cx, -d.H + botH, 0]),
    box(d.tabL, d.tabT, d.W, body, [cx, -d.tabY, 0], 0.6),
    cyl(d.bumpR, 3.5, body, [0, 1.75, 0], 36),
    cyl(d.bumpR * 0.55, 2.5, body, [d.bumpR * 0.95, 1.25, 0], 24),
    cyl(d.bumpR * 0.62, 0.6, dark, [0, 3.8, 0], 28),
  );
  // output spline: toothed shaft with a centre screw hole
  const spl = new THREE.CylinderGeometry(d.spline / 2 + 0.6, d.spline / 2 + 0.6, d.spline, 20);
  const pos = spl.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z); if (r > 0.5) { const k = 1 + 0.07 * Math.sign(Math.sin(a * 10)); pos.setX(i, x * k); pos.setZ(i, z * k); } }
  spl.computeVertexNormals();
  const sp = mesh(spl, mat(model === 'SG90' ? C.white : C.brass, { rough: 0.35, metal: model === 'SG90' ? 0 : 0.6 })); sp.position.set(0, 3.5 + d.spline / 2 + 0.6, 0); g.add(sp);
  g.add(cyl(0.6, 0.1, mat(0x050505), [0, 3.5 + d.spline + 0.62, 0], 12));
  // mounting ears: brass eyelets in the holes
  for (const sx of [-1, 1]) {
    const hx = cx + sx * (d.tabL / 2 - 2.6);
    g.add(cyl(1.15, d.tabT + 0.25, mat(C.brass, { metal: 0.85, rough: 0.3 }), [hx, -d.tabY, 0], 16), cyl(0.7, d.tabT + 0.35, mat(0x050505), [hx, -d.tabY, 0], 12));
  }
  // four long case screws on the bottom cover
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) g.add(cyl(0.7, 0.3, mat(C.steel, { metal: 0.8, rough: 0.35 }), [cx + sx * (d.L / 2 - 1.6), -d.H - 0.1, sz * (d.W / 2 - 1.6)], 10));
  if (model === 'MG90S') {
    // the real thing: black case with a violet "Micro servo / MG90S / Micro servo" sticker wrapped round both long sides
    for (const sz of [1, -1]) { const st = label('Micro servo\nMG90S\nMicro servo', d.L - 1.2, midH * 0.94, { bg: '#5a2b8f', fg: '#f3ecff', size: midH * 0.2 }); st.rotation.set(0, sz > 0 ? 0 : Math.PI, 0); st.position.set(cx, -topH - midH / 2, sz * (d.W / 2 + 0.05)); st.userData.sticker = true; st.userData.noPhys = true; g.add(st); }
  } else {
    const lab = label(model === 'MG996R' ? 'TowerPro\nMG996R' : 'SG90\n9g', d.L * 0.62, d.H * 0.5, { fg: '#e9ecef', size: d.H * 0.13 });
    lab.position.set(cx + d.L * 0.08, -d.H * 0.55, d.W / 2 + 0.05); g.add(lab);
    const lab2 = label(model + '  4.8–6 V', d.L * 0.7, d.H * 0.18, { fg: '#9aa0a8', size: d.H * 0.08 }); lab2.rotation.set(0, Math.PI, 0); lab2.position.set(cx, -d.H * 0.5, -d.W / 2 - 0.05); g.add(lab2);
  }
  if (withCable) {
    const ex = d.L - d.off, y0 = -d.H + 2.4;
    g.add(box(2.4, 3.2, 5.2, body, [ex + 1.0, y0, 0], 0.6)); // strain relief
    if (withCable === 'stub') {
      const c = cable([[ex + 2, y0, 0], [ex + 7, y0, 0], [ex + 12, y0, 0]], [C.brown, C.red, C.orange], 0.5); g.add(c);
      pins(g, { plug: [ex + 12, y0, 0] }); g.userData.stubLead = true;
    } else {
      const route: [number, number, number][] = withCable === true ? [[ex + 7, -d.H + 1.5, 0], [ex + 16, -d.H - 2, 0], [ex + 26, -d.H - 4, 0]] : withCable;
      const pts: [number, number, number][] = [[ex + 2, y0, 0], ...route];
      g.add(cable(pts, [C.brown, C.red, C.orange], 0.5));
      // 3-pin Dupont housing on the end, along the last segment; contacts visible on the far face
      const a = new THREE.Vector3(...pts[pts.length - 2]), b = new THREE.Vector3(...pts[pts.length - 1]), dir = b.clone().sub(a).normalize();
      const plug = group('dupont', box(7.6, 2.6, 8.4, mat(C.black, { rough: 0.6 }), [3.8, 0, 0], 0.3));
      for (const z of [-2.54, 0, 2.54]) plug.add(box(0.2, 1, 1, mat(C.silver, { metal: 0.9, rough: 0.3 }), [7.65, 0, z]));
      plug.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir); plug.position.copy(b);
      g.add(plug);
      pins(g, { plug: b.clone().addScaledVector(dir, 7.6).toArray() as [number, number, number] });
    }
  }
  g.userData.dims = d;
  return g;
}

/** Single-arm horn, hub on the origin (sits on the spline), arm toward +X, thickness up. */
export function horn(len = 16, color = C.white): THREE.Group {
  const s = new THREE.Shape();
  s.absarc(0, 0, 3.6, Math.PI / 2, Math.PI * 1.5, false);
  s.lineTo(len, -1.8);
  s.absarc(len, 0, 1.8, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(0, 3.6);
  s.holes.push(circleHole(0, 0, 0.9));
  for (let k = 1; k <= 4; k++) s.holes.push(circleHole(3.6 + k * ((len - 4) / 4), 0, 0.55));
  const m = mat(color, { rough: 0.45 });
  const p = plate(s, 1.8, m, 0.15);
  const hub = cyl(3.2, 3.2, m, [0, -1.4, 0], 24);
  const rib = box(len - 4, 0.8, 1.0, m, [len / 2 + 1, 1.9, 0], 0.3);
  return group('horn', p, hub, rib);
}

// ───────────────────────── boards ─────────────────────────
/**
 * Solder-mask texture for a board: faint copper traces under the mask, vias, and tinned rings round the mounting
 * holes, drawn once per board size and colour (seeded, so the same board always looks the same).
 */
const pcbMats = new Map<string, THREE.MeshStandardMaterial>();
function pcbMaterial(w: number, d: number, color: number, holes: [number, number][]) {
  const key = `${w}|${d}|${color}|${holes.join(';')}`;
  let m = pcbMats.get(key);
  if (m) return m;
  if (typeof document === 'undefined') return mat(color, { rough: 0.55 });
  const ppm = Math.min(10, 1024 / Math.max(w, d)), W = Math.max(8, Math.round(w * ppm)), H = Math.max(8, Math.round(d * ppm));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return mat(color, { rough: 0.55 });
  const base = new THREE.Color(color), css = (c: THREE.Color) => '#' + c.getHexString();
  g.fillStyle = css(base); g.fillRect(0, 0, W, H);
  let seed = Math.round(w * 131 + d * 71 + color % 997) >>> 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // traces: copper under green/blue mask reads as a slightly lighter, more saturated line
  g.strokeStyle = css(base.clone().lerp(new THREE.Color(0xffffff), base.getHSL({ h: 0, s: 0, l: 0 }).l < 0.15 ? 0.06 : 0.1)); g.lineCap = 'round'; g.lineJoin = 'round';
  const n = Math.round((w * d) / 45);
  for (let i = 0; i < n; i++) {
    g.lineWidth = (0.25 + rnd() * 0.35) * ppm;
    let x = rnd() * W, y = rnd() * H; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 3; k++) { const L = (2 + rnd() * 9) * ppm, dir = Math.floor(rnd() * 8) * Math.PI / 4; x += Math.cos(dir) * L; y += Math.sin(dir) * L; g.lineTo(x, y); }
    g.stroke();
    if (rnd() < 0.5) { g.fillStyle = css(base.clone().lerp(new THREE.Color(0xd8c48a), 0.55)); g.beginPath(); g.arc(x, y, 0.35 * ppm, 0, Math.PI * 2); g.fill(); }
  }
  // tinned rings round mounting holes
  g.fillStyle = '#c9ccd2';
  for (const [hx, hy] of holes) { const u = (hx / w + 0.5) * W, v = (1 - (hy / d + 0.5)) * H; g.beginPath(); g.arc(u, v, 2.8 * ppm, 0, Math.PI * 2); g.fill(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  tex.repeat.set(1 / w, 1 / d); tex.offset.set(0.5, 0.5); // the board's top face has UVs in mm
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.05 });
  pcbMats.set(key, m);
  return m;
}
export function pcb(w: number, d: number, color: number, holes: [number, number][] = [], r = 1): THREE.Mesh {
  const s = roundedRect(w, d, r);
  holes.forEach(([x, y]) => s.holes.push(circleHole(x, y, 1.6)));
  const m = plate(s, 1.6, pcbMaterial(w, d, color, holes));
  m.userData.holes = holes.map(([x, y]) => [x, -y]);
  return m;
}
export function chip(w: number, d: number, h = 1.2, at: [number, number, number] = [0, 0, 0], text = '') {
  const g = group('chip', box(w, h, d, mat(0x111214, { rough: 0.4 }), [at[0], at[1] + h / 2, at[2]]));
  if (text) { const l = label(text, w * 0.9, d * 0.6, { fg: '#b9bec4', size: Math.min(d * 0.25, 2.2) }); l.position.set(at[0], at[1] + h + 0.02, at[2]); g.add(l); }
  return g;
}
export function silk(text: string, w: number, h: number, at: [number, number, number], size?: number) {
  const l = label(text, w, h, { fg: '#ffffff', size: size ?? h * 0.7 });
  l.position.set(at[0], at[1] + 1.62, at[2]);
  return l;
}

/** PCA9685 16-channel PWM servo driver (62.2 × 25.4 mm). Origin = PCB centre, bottom face at y = 0. Servo headers along the +Z edge. */
export function pca9685(addrText = '0x40'): THREE.Group {
  const g = group('pca9685', pcb(62.2, 25.4, C.pcbBlue, [[-27.9, -9.5], [27.9, -9.5], [-27.9, 9.5], [27.9, 9.5]]));
  // 16 × 3 servo pins in 4 blocks, vertical; plastic colour per row (GND/V+/PWM)
  for (let b = 0; b < 4; b++) for (const [row, col] of [[0, C.black], [1, C.red], [2, C.yellow]] as const) {
    const h = header(4, 1, { baseColor: col });
    h.position.set(-21 + b * 13.5, 1.6, 4.5 + row * 2.54);
    g.add(h);
  }
  const term = box(10, 9, 7.5, mat(0x1f8a3a, { rough: 0.6 }), [0, 1.6 + 4.5, -8.4]);
  g.add(term, cyl(1.4, 0.8, mat(C.silver, { metal: 0.8 }), [-2.5, 1.6 + 9.2, -8.4], 12), cyl(1.4, 0.8, mat(C.silver, { metal: 0.8 }), [2.5, 1.6 + 9.2, -8.4], 12));
  for (const sx of [-1, 1]) { const h = header(6, 1, { pinLen: 6 }); h.rotation.y = Math.PI / 2; h.position.set(sx * 29, 1.6, -1); g.add(h); }
  g.add(silk('16-CH 12-BIT PWM  ' + addrText, 34, 2.4, [6, 0, -10.8], 1.6));
  const led = box(1.6, 0.6, 0.8, mat(0x55ff66, { emissive: 0x115511 }), [-16, 1.9, -9]); led.name = 'led'; g.add(led);
  const names = ['GND', 'OE', 'SCL', 'SDA', 'VCC', 'V+'];
  for (const sx of [-1, 1]) pins(g, Object.fromEntries(names.map((n, i) => [n + (sx < 0 ? '' : '_2'), [sx * 29, 6.6, -1 - (i - 2.5) * 2.54]])));
  pins(g, { 'T+': [-2.5, 10.4, -8.4], 'T-': [2.5, 10.4, -8.4] });
  for (let ch = 0; ch < 16; ch++) { const b = Math.floor(ch / 4), k = ch % 4; pins(g, { ['CH' + ch]: [-21 + b * 13.5 + (k - 1.5) * 2.54, 9, 4.5 + 2.54] }); }
  g.add(ic(9.7, 4.4, 14, [0, 1.6, -3]), passives(-26, -10, 26, -6, 1.6, 16, 7), passives(-24, -2, 24, 1.5, 1.6, 10, 9));
  g.add(electrolytic(3.2, 6, [-11, 1.6, -8.5], 0x16181b, '10V'));
  for (const [x, z] of [[-27.9, -9.5], [27.9, -9.5], [-27.9, 9.5], [27.9, 9.5]] as const) g.add(padRing([x, 1.6, z], 2.6));
  return g;
}

/** ESP32 DevKit V1 (51.4 × 28.3 mm, 30-pin). Origin = PCB centre, bottom face at y = 0. USB at −X end. Pins point down. */
export function esp32(): THREE.Group {
  const g = group('esp32', pcb(51.4, 28.3, C.pcbBlack));
  g.add(box(18, 0.8, 25.5, mat(0x2a6b3d, { rough: 0.5 }), [12.5, 2.0, 0]));
  g.add(box(16.6, 3.0, 17.6, mat(C.silver, { metal: 0.85, rough: 0.25 }), [9.8, 3.9, 0]));
  const l = label('ESP-WROOM-32', 14, 6, { fg: '#2a2f36', size: 1.8, font: '700' }); l.position.set(9.8, 5.42, 0); g.add(l);
  for (const z of [-6.5, 6.5]) g.add(box(4, 1.6, 3, mat(C.black), [-17, 2.4, z]), cyl(0.9, 0.8, mat(C.darkGrey), [-17, 3.6, z], 12));
  g.add(chip(5, 5, 1.0, [-8, 1.6, 0], 'CP2102'), box(1, 0.5, 0.8, mat(0xff2222, { emissive: 0x661111 }), [-12, 1.85, 9]));
  for (const z of [-12.7, 12.7]) { const h = header(15, 1, { down: true, pinLen: 8.5 }); h.position.set(0, 0, z); g.add(h); }
  // DOIT DevKit V1 30-pin. Antenna (+X) to USB (−X). Left = −Z, right = +Z.
  pins(g, row(['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND', 'VIN'], [17.78, -7, -12.7], [-2.54, 0, 0]));
  pins(g, row(['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND2', '3V3'], [17.78, -7, 12.7], [-2.54, 0, 0]));
  const pl = label('EN VP VN 34 35 32 33 25 26 27 14 12 13 GND VIN', 40, 2.2, { fg: '#ffffff', size: 1.25 }); pl.position.set(-0.5, 1.62, -10.6); g.add(pl);
  const pr = label('23 22 TX RX 21 19 18 5 17 16 4 2 15 GND 3V3', 40, 2.2, { fg: '#ffffff', size: 1.25 }); pr.position.set(-0.5, 1.62, 10.6); g.add(pr);
  g.add(antennaTrace(19.2, -8, 5, 16, 2.42));
  g.add(sot223([-1, 1.6, -7.2], 'AMS1117'), passives(-14, -10, 2, 10, 1.6, 22, 32), solderRow(15, [0, 1.6, -12.7]), solderRow(15, [0, 1.6, 12.7]));
  g.add(smdLed([-12, 1.6, -9], 0x3a7bff), usbPort('micro', [-23.4, 1.6, 0]));
  for (const [x, z] of [[-24, -12], [-24, 12], [24.2, -12], [24.2, 12]] as const) g.add(padRing([x, 1.6, z], 1.6));
  return g;
}

/** Arduino Uno R3 (68.6 × 53.4 mm). Origin = PCB centre, bottom at y = 0. USB-B at −X. */
export function arduinoUno(): THREE.Group {
  const holes: [number, number][] = [[-20.3, 24.1], [-21.6, -24.1], [31.8, -18.9], [31.8, 9.0]];
  const g = group('uno', pcb(68.6, 53.4, C.pcbTeal, holes, 2));
  g.add(box(16, 11, 12, mat(C.silver, { metal: 0.9, rough: 0.3 }), [-30.5, 7.1, -14.3]));
  g.add(box(13.5, 11, 9, mat(C.black, { rough: 0.6 }), [-28.2, 7.1, 16.0]));
  g.add(dip(14, [8, 1.6, 0], 'ATMEGA328P-PU'));
  for (const [n, x, z] of [[10, -8.6, -24.1], [8, 17.8, -24.1], [8, 1.9, 24.1], [6, 22.9, 24.1]] as const) { const h = header(n, 1, { female: true }); h.position.set(x, 1.6, z); g.add(h); }
  g.add(silk('UNO', 14, 6, [-12, 0, 6], 5));
  const top = 1.6 + 8.5;
  pins(g, row(['SCL', 'SDA', 'AREF', 'GND_T', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'], [-8.6 - 4.5 * 2.54, top, -24.1], [2.54, 0, 0]));
  pins(g, row(['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'], [17.8 - 3.5 * 2.54, top, -24.1], [2.54, 0, 0]));
  pins(g, row(['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND2', 'VIN'], [1.9 - 3.5 * 2.54, top, 24.1], [2.54, 0, 0]));
  pins(g, row(['A0', 'A1', 'A2', 'A3', 'A4', 'A5'], [22.9 - 2.5 * 2.54, top, 24.1], [2.54, 0, 0]));
  pins(g, { USB: [-38.5, 7.1, -14.3], DC: [-35, 7.1, 16] });
  const l1 = label('SCL SDA AREF GND 13 12 ~11 ~10 ~9 8     7 ~6 ~5 4 ~3 2 TX RX', 60, 2.4, { fg: '#ffffff', size: 1.3 }); l1.position.set(4, 1.62, -20.8); g.add(l1);
  const l2 = label('IOREF RST 3V3 5V GND GND VIN      A0 A1 A2 A3 A4 A5', 50, 2.4, { fg: '#ffffff', size: 1.3 }); l2.position.set(8, 1.62, 20.8); g.add(l2);
  const on = box(1.6, 0.6, 0.8, mat(0x55ff66, { emissive: 0x115511 }), [26, 1.9, -5]); on.name = 'led'; g.add(on);
  g.add(crystal([-6, 1.6, -9], 0), ic(7, 7, 8, [-18, 1.6, -9], '16U2', { quad: true, pitch: 0.8 }), sot223([-20, 1.6, 6]), tactile([-31, 1.6, -26 + 4.5]));
  g.add(electrolytic(3.1, 6, [-18, 1.6, 15], 0x16181b), electrolytic(3.1, 6, [-11, 1.6, 15], 0x16181b));
  g.add(passives(-26, -6, 22, 8, 1.6, 26, 3));
  for (const [x, z] of [[24, 0], [-16, -2]] as const) { const h = header(3, 2, { pinLen: 6 }); h.rotation.y = Math.PI / 2; h.position.set(x + 8, 1.6, z); g.add(h); }
  return g;
}

/** GY-521 MPU-6050 IMU (21.2 × 16.4 mm). Origin = PCB centre. */
export function mpu6050(): THREE.Group {
  const g = group('mpu6050', pcb(21.2, 16.4, C.pcbBlue, [[-8, -5.7], [8, -5.7]]));
  g.add(chip(4, 4, 0.9, [0, 1.6, 1], 'MPU'), chip(2.5, 1.6, 0.8, [5, 1.6, 2]));
  const h = header(8, 1, { down: true }); h.position.set(0, 0, 6.5); g.add(h);
  g.add(silk('GY-521', 9, 2, [-4, 0, -2.5], 1.5));
  pins(g, row(['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT'], [-3.5 * 2.54, -6, 6.5], [2.54, 0, 0]));
  const pl = label('VCC GND SCL SDA XDA XCL AD0 INT', 20, 1.8, { fg: '#ffffff', size: 1.05 }); pl.position.set(0, 1.62, 4.4); g.add(pl);
  g.add(passives(-9, -6, 9, 3, 1.6, 9, 11), sot223([5.5, 1.6, -4], ''), smdLed([-7, 1.6, 3.5], 0x55ff66));
  g.add(solderRow(8, [0, 1.6, 6.5]));
  return g;
}

/** HC-SR04 ultrasonic sensor (45 × 20 mm PCB). Origin = PCB centre, transducers face +Y. Pins at −Z edge pointing −Z. */
export function hcsr04(): THREE.Group {
  const g = group('hcsr04', pcb(45, 20, C.pcbBlue, [[-20.5, -8], [20.5, -8], [-20.5, 8], [20.5, 8]]));
  for (const x of [-13, 13]) {
    g.add(cyl(8, 12, mat(C.silver, { metal: 0.85, rough: 0.35 }), [x, 1.6 + 6, 0], 32));
    g.add(cyl(6.6, 0.3, mat(0x222428, { rough: 0.9 }), [x, 1.6 + 12.1, 0], 32));
  }
  g.add(box(4, 3.5, 11, mat(C.silver, { metal: 0.9 }), [0, 3.3, 3], 1));
  g.add(silk('HC-SR04', 10, 2.5, [0, 0, -5], 1.8));
  const h = header(4, 1, { pinLen: 8 }); h.rotation.x = -Math.PI / 2; h.position.set(0, 0.8, -10); g.add(h);
  pins(g, row(['VCC', 'TRIG', 'ECHO', 'GND'], [-1.5 * 2.54, 0.8, -16], [2.54, 0, 0]));
  const pl = label('Vcc Trig Echo Gnd', 12, 1.8, { fg: '#ffffff', size: 1.1 }); pl.position.set(0, 1.62, -7.6); g.add(pl);
  const meshTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d')!; c.fillStyle = '#2a2c30'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#6a6e74'; c.lineWidth = 1; for (let i = 0; i < 64; i += 4) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 64); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  for (const x of [-13, 13]) { const m = new THREE.Mesh(new THREE.CircleGeometry(6.6, 32), new THREE.MeshStandardMaterial({ map: meshTex, roughness: 0.8, metalness: 0.3 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 1.6 + 12.16, 0); g.add(m); g.add(cyl(8.05, 0.8, mat(C.silver, { metal: 0.9, rough: 0.2 }), [x, 1.6 + 11.6, 0], 32)); }
  g.add(label('T', 2, 2, { fg: '#fff', size: 1.6 }).translateX(-13).translateY(-9.5).translateZ(1.62), label('R', 2, 2, { fg: '#fff', size: 1.6 }).translateX(13).translateY(-9.5).translateZ(1.62));
  const back = new THREE.Group(); back.add(ic(5, 4, 4, [-6, 0, 2]), ic(5, 4, 4, [6, 0, 2]), ic(9, 4, 8, [0, 0, -3])); back.rotation.z = Math.PI; back.position.y = 0; g.add(back);
  return g;
}

/** 2S LiPo pack (≈ 72 × 35 × 18 mm). Origin = pack centre. Leads exit at +X. */
export function lipo2s(text = '2S 7.4V 1500mAh 25C'): THREE.Group {
  const g = group('lipo', box(72, 18, 35, mat(0x1d3b72, { rough: 0.35 }), [0, 0, 0], 3));
  const l = label('LiPo\n' + text, 60, 26, { fg: '#ffffff', bg: '#1d3b72', size: 5 }); l.position.set(0, 9.05, 0); g.add(l);
  g.add(cable([[36, 4, -6], [44, 4, -6], [52, 4.9, -10], [58, 4.9, -12]], [C.red, C.black], 1.1));
  g.add(box(16, 8, 8.2, mat(0xe8c21a, { rough: 0.5 }), [62, 4.9, -12], 1)); // XT60 kept below the pack's top face
  g.add(cable([[36, -2, 8], [46, -2, 10], [52, -2, 14]], [C.red, C.black, C.black].map((c, i) => (i === 1 ? C.white : c)), 0.45));
  g.add(box(8, 5, 4, mat(C.white, { rough: 0.6 }), [55, -2, 15]));
  pins(g, { '+': [70, 4.9, -13.5], '-': [70, 4.9, -10.5] });
  return g;
}

/** 18650 2-cell holder (77 × 41 × 21). Origin = centre bottom. */
export function batt18650x2(): THREE.Group {
  const g = group('18650x2', box(77, 3, 41, mat(C.black), [0, 1.5, 0], 1));
  for (const sx of [-1, 1]) g.add(box(77, 14, 2, mat(C.black), [0, 7, sx * 19.5]));
  for (const z of [-9.5, 9.5]) {
    const c = cyl(9.2, 65, mat(z < 0 ? 0x2f5fc4 : 0x2f5fc4, { rough: 0.35 }), [0, 11.5, z], 32); c.rotation.z = Math.PI / 2; g.add(c);
    const t = cyl(3.5, 1.5, mat(C.silver, { metal: 0.9 }), [33.3, 11.5, z], 16); t.rotation.z = Math.PI / 2; g.add(t);
  }
  g.add(cable([[-38, 4, 15], [-48, 4, 16], [-56, 6, 12]], [C.red, C.black], 0.7));
  pins(g, { '+': [-56, 6, 11.3], '-': [-56, 6, 12.7] });
  return g;
}

/** UBEC / switching regulator in heat-shrink (45 × 9 × 20). Origin = centre. */
export function ubec(text = 'UBEC 6V 5A'): THREE.Group {
  const g = group('ubec', box(45, 9, 20, mat(0x2a7a4a, { opacity: 0.92, rough: 0.3 }), [0, 0, 0], 2.5));
  const l = label(text, 30, 10, { fg: '#ffffff', size: 3.4 }); l.position.set(0, 4.6, 0); g.add(l);
  // short lead stubs (the wiring layer draws the rest): long ones would hit the coxa servos that hang below a hexapod's bottom plate
  g.add(cable([[22.5, 0, -4], [27, 0, -5], [31, 1, -6]], [C.red, C.black], 0.8));
  g.add(cable([[-22.5, 0, 4], [-27, 0, 5], [-31, 1, 7]], [C.red, C.black], 0.8));
  pins(g, { 'IN+': [31, 1, -6.8], 'IN-': [31, 1, -5.2], 'OUT+': [-31, 1, 6.2], 'OUT-': [-31, 1, 7.8] });
  return g;
}
/** MP1584 mini buck converter (22 × 17). */
export function buck(): THREE.Group {
  const g = group('buck', pcb(22, 17, C.pcbGreen));
  g.add(box(7, 4, 7, mat(0x2a2a2a), [3, 3.6, 0], 1), cyl(1.8, 2, mat(0x2c6bd1), [-6, 2.6, -4], 12), chip(3, 3, 1, [-5, 1.6, 3]));
  pins(g, { 'IN+': [-10, 1.8, -7], 'IN-': [-10, 1.8, 7], 'OUT+': [10, 1.8, -7], 'OUT-': [10, 1.8, 7] });
  return g;
}
/** Rocker switch (21 × 15). Origin = mounting face centre, body below. */
export function rocker(): THREE.Group {
  return pins(group('rocker', box(21, 2, 15, mat(C.black), [0, 1, 0], 1), box(17, 6, 11, mat(0xc92a2a, { rough: 0.4 }), [0, 4, 0], 1.5), box(19, 14, 13, mat(C.black), [0, -7, 0]), box(1, 6, 4, mat(C.silver, { metal: 0.8 }), [-5, -17, 0]), box(1, 6, 4, mat(C.silver, { metal: 0.8 }), [5, -17, 0])), { '1': [-5, -19, 0], '2': [5, -19, 0] });
}
/** XT60 pair. */
/** XT60 connector pair (male + female), mated side by side: yellow nylon with the chamfered "−" corner. */
export function xt60(): THREE.Group {
  const nylon = mat(0xe8c21a, { rough: 0.45 });
  const half = (x: number, male: boolean) => {
    const s = new THREE.Shape(); s.moveTo(-8, -4); s.lineTo(8, -4); s.lineTo(8, 2.2); s.lineTo(6.2, 4); s.lineTo(-6.2, 4); s.lineTo(-8, 2.2); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 8.2, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.4, bevelSegments: 1 }); geo.translate(0, 0, -4.1);
    const b = new THREE.Mesh(geo, nylon); b.position.x = x; b.castShadow = true;
    const grp = new THREE.Group(); grp.add(b);
    for (const px of [-3.6, 3.6]) { const c = cyl(male ? 1.75 : 2.2, 1, male ? mat(C.gold, { metal: 0.9, rough: 0.25 }) : mat(0x111111), [x + px, 0, 4.7], 18); c.rotation.x = Math.PI / 2; grp.add(c); }
    return grp;
  };
  return group('xt60', half(0, true), half(17, false));
}

/** TB6612FNG dual motor driver breakout (20.3 × 20.3). */
export function tb6612(): THREE.Group {
  const g = group('tb6612', pcb(20.3, 20.3, C.pcbRed));
  g.add(chip(6.5, 5.2, 1.2, [0, 1.6, 0], 'TB6612'));
  for (const z of [-8.9, 8.9]) { const h = header(8, 1, { down: true }); h.position.set(0, 0, z); g.add(h); }
  pins(g, row(['VM', 'VCC', 'GND', 'AO1', 'AO2', 'BO2', 'BO1', 'GND2'], [-3.5 * 2.54, -6, -8.9], [2.54, 0, 0]));
  pins(g, row(['PWMA', 'AIN2', 'AIN1', 'STBY', 'BIN1', 'BIN2', 'PWMB', 'GND3'], [-3.5 * 2.54, -6, 8.9], [2.54, 0, 0]));
  const a = label('VM VCC GND A1 A2 B2 B1 GND', 19, 1.8, { fg: '#ffffff', size: 1.05 }); a.position.set(0, 1.62, -6.8); g.add(a);
  const b = label('PWMA AI2 AI1 STBY BI1 BI2 PWMB GND', 19, 1.8, { fg: '#ffffff', size: 0.95 }); b.position.set(0, 1.62, 6.8); g.add(b);
  return g;
}

/** Yellow "TT" gear motor (≈ 70 × 22.5 × 18.8). Origin = output shaft axis at the gearbox face, shaft along +Z. Body toward +X. */
export function ttMotor(): THREE.Group {
  const y = mat(C.ttYellow, { rough: 0.55 });
  const g = group('ttmotor', box(37, 22.5, 18.8, y, [11, 0, 0], 1.5));
  const can = cyl(9.2, 25, mat(C.silver, { metal: 0.85, rough: 0.3 }), [42, 0, 0], 28); can.rotation.z = Math.PI / 2; g.add(can);
  const endcap = cyl(9.4, 3, mat(C.white), [55.5, 0, 0], 28); endcap.rotation.z = Math.PI / 2; g.add(endcap);
  const sh = cyl(2.7, 37, mat(C.white, { rough: 0.4 }), [0, 0, 0], 16); sh.rotation.x = Math.PI / 2; sh.userData.noPhys = true; g.add(sh); // the double-D shaft goes into the wheel hub
  g.add(box(3, 5, 18.8, y, [-7.5, 8, 0]));
  g.add(cable([[56, 5, 2], [60, 6.5, 3], [64, 7, 4]], [C.red, C.black], 0.6));
  pins(g, { '+': [64, 7, 3.4], '-': [64, 7, 4.6] });
  return g;
}
/** 65 mm wheel. Origin = hub centre, axis along Z. */
export function wheel(): THREE.Group {
  const tyre = new THREE.TorusGeometry(26, 6.4, 14, 40);
  const g = group('wheel', mesh(tyre, mat(C.rubber, { rough: 0.95 })));
  const hub = cyl(21, 20, mat(C.ttYellow, { rough: 0.5 }), [0, 0, 0], 32); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let k = 0; k < 6; k++) { const s = box(3, 34, 21, mat(0xd9a90e), [0, 0, 0]); s.rotation.z = (k * Math.PI) / 6; s.scale.set(1, 1, 0.98); g.add(s); }
  // tread blocks
  for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; const t = box(4, 2, 22, mat(C.rubber, { rough: 1 }), [Math.cos(a) * 32, Math.sin(a) * 32, 0]); t.rotation.z = a; g.add(t); }
  return g;
}
/** Ball caster (Pololu-style). Origin = mounting face centre, ball below. */
/** Ball caster (Pololu style): two-tab plastic housing with a steel ball, mounting face at the origin, ball below. */
export function caster(h = 18): THREE.Group {
  const ball = mesh(new THREE.SphereGeometry(6.35, 28, 18), mat(C.silver, { metal: 0.95, rough: 0.12 }));
  ball.position.y = -h + 6.35;
  const body = mat(C.black, { rough: 0.55 });
  const g = group('caster', box(26, 3, 12, body, [0, -1.5, 0], 1.5), cyl(8.2, h - 9, body, [0, -3 - (h - 9) / 2, 0], 28));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(6.6, 0.9, 8, 28), body); lip.rotation.x = Math.PI / 2; lip.position.y = -h + 8.4; g.add(lip);
  for (const x of [-9.5, 9.5]) { const s = panScrew(6, 'M2'); s.rotation.x = 0; s.position.set(x, 0, 0); g.add(s); }
  g.add(ball);
  return g;
}

/** M3 brass hex standoff from y = 0 up to y = L (a group, so setting its position keeps the base at the origin). */
export function standoff(L: number): THREE.Group { return group('standoff', hexStandoff(L, 'M3')); }
/** Pan head screw (ISO 7045): head at y = 0 going up, shank pointing down (−Y). */
export function screw(len: number, d = 3): THREE.Group { return panScrew(len, sizeOf(d)); }
/** Dual-axis joystick module (34 × 26). */
export function joystick(): THREE.Group {
  const g = group('joystick', pcb(34, 26, C.pcbBlack));
  g.add(box(16, 9, 16, mat(C.black), [-2, 6, 0], 1.5), cyl(1.8, 14, mat(C.darkGrey), [-2, 16, 0], 12), cyl(7, 7, mat(C.black, { rough: 0.8 }), [-2, 26, 0], 24));
  const h = header(5, 1, { pinLen: 7 }); h.rotation.y = Math.PI / 2; h.position.set(15, 1.6, 0); g.add(h);
  pins(g, Object.fromEntries(['GND', '5V', 'VRx', 'VRy', 'SW'].map((n, i) => [n, [15, 8, (i - 2) * 2.54]])));
  return g;
}
/** 5 V 2 A wall adapter barrel plug lead (decorative). */
export function barrelLead(): THREE.Group { return group('barrel', cyl(4, 14, mat(C.black), [0, 0, 0], 16), cable([[0, 7, 0], [0, 20, 6], [0, 30, 20]], [C.black], 2)); }

/** Dupont jumper (for wiring visuals). */
export function jumper(a: [number, number, number], b: [number, number, number], color: number, sag = 12): THREE.Group {
  const mid: [number, number, number] = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + sag, (a[2] + b[2]) / 2];
  return cable([a, [a[0], a[1] + sag * 0.5, a[2]], mid, [b[0], b[1] + sag * 0.5, b[2]], b], [color], 0.6);
}

// ───────────────────────── extra modules (for the studio robots) ─────────────────────────
/** 0.96" SSD1306 I²C OLED (27 × 27). Origin = PCB centre. Screen faces +Y. Returns the screen mesh in userData.screen. */
export function oled(): THREE.Group {
  const g = group('oled', pcb(27, 27.3, C.pcbBlue, [[-11.5, -11.5], [11.5, -11.5], [-11.5, 11.5], [11.5, 11.5]]));
  g.add(box(26, 1.4, 19, mat(0x0a0a0a, { rough: 0.2 }), [0, 2.3, 1.5]));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(22, 11), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  scr.rotation.x = -Math.PI / 2; scr.position.set(0, 3.05, 1); scr.name = 'screen'; g.add(scr); g.userData.screen = scr;
  const h = header(4, 1, { pinLen: 6 }); h.position.set(0, 1.6, -11.5); g.add(h);
  pins(g, row(['GND', 'VCC', 'SCL', 'SDA'], [-1.5 * 2.54, 7, -11.5], [2.54, 0, 0]));
  const l = label('GND VCC SCL SDA', 11, 1.8, { fg: '#ffffff', size: 1.15 }); l.position.set(0, 1.62, -9.4); g.add(l);
  return g;
}
/** 1.28" round GC9A01 TFT (Ø 36 PCB). Origin = PCB centre, screen faces +Y. */
export function roundTft(): THREE.Group {
  const disc = new THREE.Shape(); disc.absarc(0, 0, 19, 0, Math.PI * 2, false);
  const g = group('roundtft', plate(disc, 1.6, mat(C.pcbBlack)));
  g.add(cyl(17.5, 1.6, mat(0x111111, { rough: 0.2 }), [0, 2.4, 0], 48));
  const scr = new THREE.Mesh(new THREE.CircleGeometry(16.2, 48), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  scr.rotation.x = -Math.PI / 2; scr.position.set(0, 3.25, 0); scr.name = 'screen'; g.add(scr); g.userData.screen = scr;
  const h = header(8, 1, { down: true }); h.position.set(0, 0, 17); g.add(h);
  pins(g, row(['VCC', 'GND', 'SCL', 'SDA', 'DC', 'CS', 'RST', 'BL'], [-3.5 * 2.54, -6, 17], [2.54, 0, 0]));
  return g;
}
/** ESP32-CAM (40 × 27) with OV2640 lens on +Y. */
export function esp32cam(): THREE.Group {
  const g = group('esp32cam', pcb(40, 27, C.pcbBlack));
  // ESP32-S module with shield and antenna
  g.add(box(18, 0.8, 25, mat(0x101114), [-8, 2.0, 0]), box(15.4, 2.6, 17.4, mat(C.silver, { metal: 0.88, rough: 0.28 }), [-6.2, 3.7, 1.8], 0.3));
  const ml = label('ESP32-S\nAI-THINKER', 13, 7, { fg: '#2a2f36', size: 1.6, font: '700' }); ml.position.set(-6.2, 5.02, 1.8); g.add(ml);
  g.add(antennaTrace(-17, -11.6, 6.2, 5, 2.42));
  // microSD slot
  g.add(box(15.2, 1.8, 14.6, mat(0xb9bec4, { metal: 0.85, rough: 0.35 }), [10.5, 2.5, 3.5], 0.2), box(0.4, 1.0, 11.4, mat(0x0a0a0a), [18.15, 2.4, 3.5]));
  const sdl = label('microSD', 10, 3, { fg: '#555', size: 1.6 }); sdl.position.set(10.5, 3.42, 3.5); g.add(sdl);
  // camera: connector, folded amber flex, sensor block, lens barrel
  g.add(box(4, 1.6, 9, mat(0x1d1d1f), [2.5, 2.4, -6.5]), box(10, 0.15, 7.5, mat(0xd99a2b, { rough: 0.4 }), [6, 6.2, -6.5]), box(0.15, 4.2, 7.5, mat(0xd99a2b, { rough: 0.4 }), [1, 4.3, -6.5]));
  g.add(box(8.5, 1.6, 8.5, mat(0x111214), [10, 7.1, -6.5], 0.5), cyl(3.4, 4.6, mat(0x0d0d0d, { rough: 0.25 }), [10, 10.2, -6.5], 32), cyl(3.6, 0.6, mat(0x1e1e1e), [10, 12.4, -6.5], 32), cyl(2.1, 0.2, mat(0x223a7a, { rough: 0.05, metal: 0.5 }), [10, 12.6, -6.5], 24));
  const flash = box(3, 1, 3, mat(0xfff4d6, { rough: 0.2 }), [16.5, 2.1, -10.5], 0.3); g.add(box(3.4, 0.4, 3.4, mat(0xeeeeee), [16.5, 1.8, -10.5]), flash); g.userData.flash = flash;
  g.add(tactile([17, 1.6, 9.8], true), passives(-18, 8, 0, 12, 1.6, 8, 21));
  for (const z of [-11.4, 11.4]) { const h = header(8, 1, { down: true }); h.position.set(0, 0, z); g.add(h); g.add(solderRow(8, [0, 1.6, z])); }
  // AI-Thinker ESP32-CAM header names
  pins(g, row(['5V', 'GND', 'IO12', 'IO13', 'IO15', 'IO14', 'IO2', 'IO4'], [-8.89, -6, 11.4], [2.54, 0, 0]));
  pins(g, row(['3V3', 'IO16', 'IO0', 'GND2', 'VCC', 'U0R', 'U0T', 'GND3'], [-8.89, -6, -11.4], [2.54, 0, 0]));
  return g;
}
/** 5-channel TCRT5000 reflectance array (~ 75 × 14). Sensors face −Y. Origin = centre. */
export function irArray(): THREE.Group {
  const g = group('irarray', pcb(75, 14, C.pcbBlack, [[-34, 0], [34, 0]]));
  for (let i = 0; i < 5; i++) { g.add(box(6, 3.5, 10, mat(0x1a1a1a), [(i - 2) * 15, -1.8, 0])); g.add(cyl(1.2, 0.5, mat(0x5a3a8a, { emissive: 0x220033 }), [(i - 2) * 15 - 1.4, -3.6, 0], 12), cyl(1.2, 0.5, mat(0x222222), [(i - 2) * 15 + 1.4, -3.6, 0], 12)); }
  const h = header(7, 1, { pinLen: 6 }); h.position.set(0, 1.6, 5.5); g.add(h);
  pins(g, row(['GND', 'VCC', 'S1', 'S2', 'S3', 'S4', 'S5'], [-3 * 2.54, 7, 5.5], [2.54, 0, 0]));
  return g;
}
/** INMP441 I²S microphone breakout (14 × 14). */
export function inmp441(): THREE.Group {
  const disc = new THREE.Shape(); disc.absarc(0, 0, 7.2, 0, Math.PI * 2, false);
  const g = group('inmp441', plate(disc, 1.6, mat(C.pcbBlue)));
  g.add(box(4, 1, 3, mat(C.silver, { metal: 0.8 }), [0, 2.1, -1]));
  const h = header(6, 1, { down: true }); h.position.set(0, 0, 5); g.add(h);
  pins(g, row(['SCK', 'WS', 'L/R', 'SD', 'VDD', 'GND'], [-2.5 * 2.54, -6, 5], [2.54, 0, 0]));
  return g;
}
/** MAX98357A I²S amplifier (18 × 18) with a 28 mm speaker attached by leads. */
export function max98357(): THREE.Group {
  const g = group('max98357', pcb(18, 18, C.pcbPurple));
  g.add(chip(3, 3, 0.9, [0, 1.6, 0], ''), box(7, 6, 6, mat(0x2a6bd1), [0, 4.6, -6], 0.5));
  const h = header(7, 1, { down: true }); h.position.set(0, 0, 7.6); g.add(h);
  pins(g, row(['LRC', 'BCLK', 'DIN', 'GAIN', 'SD', 'GND', 'VIN'], [-3 * 2.54, -6, 7.6], [2.54, 0, 0]));
  return g;
}
export function speaker(d = 28): THREE.Group {
  return group('speaker', cyl(d / 2, 4, mat(0x1b1b1b), [0, 2, 0], 40), cyl(d / 2 - 3, 0.6, mat(0x333333, { rough: 0.9 }), [0, 4.2, 0], 40), cyl(4, 1.2, mat(C.silver, { metal: 0.8 }), [0, 4.6, 0], 24));
}
/** 6 × 6 tactile push-button on a small breakout. */
export function button(color = 0xd33a2c): THREE.Group {
  return pins(group('button', pcb(14, 14, C.pcbBlack), box(6, 3.5, 6, mat(C.silver, { metal: 0.6 }), [0, 3.4, 0]), cyl(1.9, 2, mat(color), [0, 6, 0], 16)), { S: [-5, 1.8, 5], GND: [5, 1.8, 5] });
}
/** NEMA 17 stepper (42 × 42 × 40). Shaft along +Z from the front face at z = 0. Origin = shaft axis. */
export function nema17(len = 40): THREE.Group {
  const g = group('nema17', box(42.3, 42.3, len, mat(0x1b1c1f, { metal: 0.4, rough: 0.5 }), [0, 0, -len / 2], 3));
  g.add(box(42.6, 42.6, 4, mat(C.silver, { metal: 0.85, rough: 0.35 }), [0, 0, -2], 3), box(42.6, 42.6, 4, mat(C.silver, { metal: 0.85, rough: 0.35 }), [0, 0, -len + 2], 3));
  const sh = cyl(2.5, 24, mat(C.silver, { metal: 0.9, rough: 0.2 }), [0, 0, 12], 16); sh.rotation.x = Math.PI / 2; g.add(sh);
  const boss = cyl(11, 2, mat(C.silver, { metal: 0.85 }), [0, 0, 1], 32); boss.rotation.x = Math.PI / 2; g.add(boss);
  g.add(box(16, 8, 10, mat(C.white, { rough: 0.6 }), [0, -21, -len + 8]));
  g.add(cable([[0, -25, -len + 8], [0, -34, -len + 6], [0, -42, -len + 3]], [C.black, 0x2c6bd1, 0x3fa34d, C.red], 0.5));
  pins(g, { plug: [0, -42, -len + 3] });
  return g;
}
/** A4988 stepper driver carrier (20 × 15) with heat sink. Pins point down. */
export function a4988(): THREE.Group {
  const g = group('a4988', pcb(20.3, 15.2, C.pcbGreen));
  g.add(chip(5, 5, 1, [0, 1.6, 0], ''));
  for (let k = 0; k < 5; k++) g.add(box(9, 6, 0.8, mat(C.silver, { metal: 0.7 }), [0, 5.5, -3.2 + k * 1.6]));
  g.add(cyl(1.4, 1.6, mat(C.silver, { metal: 0.8 }), [7, 2.4, -4], 12));
  for (const z of [-6.35, 6.35]) { const h = header(8, 1, { down: true }); h.position.set(0, 0, z); g.add(h); }
  pins(g, row(['EN', 'MS1', 'MS2', 'MS3', 'RST', 'SLP', 'STEP', 'DIR'], [-3.5 * 2.54, -6, -6.35], [2.54, 0, 0]));
  pins(g, row(['VMOT', 'GNDM', '2B', '2A', '1A', '1B', 'VDD', 'GND'], [-3.5 * 2.54, -6, 6.35], [2.54, 0, 0]));
  return g;
}
/** 3S LiPo (≈ 105 × 34 × 25). Leads at +X. */
export function lipo3s(text = '3S 11.1V 2200mAh'): THREE.Group {
  const g = group('lipo3s', box(105, 25, 34, mat(0x3a1d72, { rough: 0.35 }), [0, 0, 0], 3));
  const l = label('LiPo  ' + text, 90, 24, { fg: '#ffffff', bg: '#3a1d72', size: 6 }); l.position.set(0, 12.55, 0); g.add(l);
  g.add(cable([[52, 4, -6], [62, 4, -8], [72, 6, -10]], [C.red, C.black], 1.3), box(16, 8, 8.2, mat(0xe8c21a, { rough: 0.5 }), [80, 6, -10], 1));
  pins(g, { '+': [88, 6, -11.5], '-': [88, 6, -8.5] });
  return g;
}
/** WS2812 ring (12 LEDs, Ø 37). Origin = centre, LEDs face +Y. userData.leds = LED meshes. */
export function ledRing(n = 12, r = 15): THREE.Group {
  const ringS = new THREE.Shape(); ringS.absarc(0, 0, r + 3.5, 0, Math.PI * 2, false); ringS.holes.push(circleHole(0, 0, r - 3.5));
  const g = group('ledring', plate(ringS, 1.6, mat(C.pcbBlack)));
  const leds: THREE.Mesh[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const body = box(5, 1.5, 5, mat(0xf2f2ee, { rough: 0.5 }), [x, 2.35, z], 0.2); body.rotation.y = -a; g.add(body);
    const lens = cyl(1.9, 0.3, new THREE.MeshStandardMaterial({ color: 0xf6f6f2, emissive: 0x000000, roughness: 0.15, transparent: true, opacity: 0.95 }), [x, 3.15, z], 20); g.add(lens); leds.push(lens);
    const cap = box(1, 0.5, 0.5, mat(0xb8956a), [Math.cos(a + Math.PI / n) * r, 1.85, Math.sin(a + Math.PI / n) * r]); cap.rotation.y = -a; g.add(cap);
  }
  g.userData.leds = leds;
  const sl = label('WS2812B ×' + n, 10, 2, { fg: '#fff', size: 1.1 }); sl.position.set(0, 1.62, r + 1.6); g.add(sl);
  pins(g, { DIN: [0, -1, r + 2], '5V': [-2.54, -1, r + 2], GND: [2.54, -1, r + 2] });
  return g;
}

/** Arduino Sensor Shield v5 (stacks on an Uno). 3-pin G/V/S headers for D2–D13 and A0–A5, plus an external servo-power terminal. Origin = PCB centre, bottom at y = 0. */
export function sensorShield(): THREE.Group {
  const g = group('sensorshield', pcb(68.6, 53.4, 0x1d4fa0, [], 2));
  for (let k = 0; k < 12; k++) for (const [r, col] of [[0, C.black], [1, C.red], [2, C.yellow]] as const) { const h = header(1, 1, { baseColor: col, pinLen: 6 }); h.position.set(-14 + k * 3.6, 1.6, -16 + r * 2.54); g.add(h); }
  for (let k = 0; k < 6; k++) for (const [r, col] of [[0, C.black], [1, C.red], [2, C.yellow]] as const) { const h = header(1, 1, { baseColor: col, pinLen: 6 }); h.position.set(8 + k * 3.6, 1.6, 14 + r * 2.54); g.add(h); }
  g.add(box(10, 9, 7.5, mat(0x1f8a3a, { rough: 0.6 }), [-26, 1.6 + 4.5, 12]), cyl(1.4, 0.8, mat(C.silver, { metal: 0.8 }), [-28.5, 10.8, 12], 12), cyl(1.4, 0.8, mat(C.silver, { metal: 0.8 }), [-23.5, 10.8, 12], 12));
  g.add(silk('SENSOR SHIELD V5', 30, 3, [-12, 0, 2], 2.2));
  const ds = Array.from({ length: 12 }, (_, k) => k + 2);
  pins(g, Object.fromEntries(ds.map((d, k) => ['S' + d, [-14 + k * 3.6, 8.5, -16 + 5.08]])));
  pins(g, Object.fromEntries([0, 1, 2, 3, 4, 5].map(k => ['A' + k, [8 + k * 3.6, 8.5, 14 + 5.08]])));
  pins(g, { 'EXT+': [-28.5, 11.2, 12], 'EXT-': [-23.5, 11.2, 12], '5V': [-6, 8.5, 21], GND: [-3.5, 8.5, 21] });
  g.add(header(2, 1, { pinLen: 6 }).translateX(-4.75).translateY(1.6).translateZ(21));
  const l = label('2 3 4 5 6 7 8 9 10 11 12 13', 44, 2.4, { fg: '#ffffff', size: 1.6 }); l.position.set(5.8, 1.62, -19.5); g.add(l);
  const l2 = label('A0 A1 A2 A3 A4 A5', 22, 2.4, { fg: '#ffffff', size: 1.6 }); l2.position.set(17, 1.62, 21.5); g.add(l2);
  return g;
}

export { rectHole };
