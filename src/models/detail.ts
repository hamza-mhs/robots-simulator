// Small realistic details for boards and parts: SMD passives, IC packages, connectors, buttons, solder.
// Everything is merged per material so a board full of tiny parts still costs only a few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from './merge';
import { C, box, cyl, group, label, mat, mesh } from './kit';

type V3 = [number, number, number];
const M = {
  capTan: () => mat(0xb8956a, { rough: 0.5 }), resBlk: () => mat(0x161616, { rough: 0.5 }), term: () => mat(0xd9dde2, { metal: 0.8, rough: 0.3 }),
  ic: () => mat(0x141518, { rough: 0.35 }), leg: () => mat(0xc9ced4, { metal: 0.85, rough: 0.3 }), solder: () => mat(0xd8dde2, { metal: 0.9, rough: 0.25 }),
};

/** Deterministic pseudo-random so the same board always looks the same. */
export function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Sprinkle 0603/0805 resistors and capacitors in a rectangle on a board top (y). Merged into 3 meshes. */
export function passives(x0: number, z0: number, x1: number, z1: number, y: number, n: number, seed = 1): THREE.Group {
  const r = rng(seed), bodies: Record<string, THREE.BufferGeometry[]> = { cap: [], res: [] }, ends: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const big = r() > 0.7, L = big ? 2 : 1.6, W = big ? 1.25 : 0.8, H = big ? 0.6 : 0.45, rot = r() > 0.5;
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), kind = r() > 0.45 ? 'cap' : 'res';
    const b = new THREE.BoxGeometry(L * 0.7, H, W); if (rot) b.rotateY(Math.PI / 2); b.translate(x, y + H / 2, z); bodies[kind].push(b);
    for (const s of [-1, 1]) { const e = new THREE.BoxGeometry(L * 0.15, H + 0.05, W + 0.02); e.translate(s * L * 0.42, 0, 0); if (rot) e.rotateY(Math.PI / 2); e.translate(x, y + H / 2, z); ends.push(e); }
  }
  const g = new THREE.Group(); g.name = 'passives';
  if (bodies.cap.length) g.add(mesh(mergeGeometries(bodies.cap), M.capTan(), false));
  if (bodies.res.length) g.add(mesh(mergeGeometries(bodies.res), M.resBlk(), false));
  if (ends.length) g.add(mesh(mergeGeometries(ends), M.term(), false));
  return g;
}

/** Gull-wing IC (SOIC / TSSOP / QFP). n legs per side along X (or all four sides for QFP). */
export function ic(w: number, d: number, n: number, at: V3, text = '', o: { quad?: boolean; h?: number; pitch?: number } = {}): THREE.Group {
  const h = o.h ?? 1.3, p = o.pitch ?? Math.min(1.27, (w - 1) / n);
  const g = group('ic', box(w, h, d, M.ic(), [at[0], at[1] + h / 2 + 0.15, at[2]], 0.15));
  const legs: THREE.BufferGeometry[] = [];
  const side = (count: number, along: 'x' | 'z', off: number) => { for (let i = 0; i < count; i++) for (const s of [-1, 1]) { const t = (i - (count - 1) / 2) * p; const b = new THREE.BoxGeometry(along === 'x' ? 0.4 : 1.1, 0.3, along === 'x' ? 1.1 : 0.4); b.translate(along === 'x' ? at[0] + t : at[0] + s * off, at[1] + 0.25, along === 'x' ? at[2] + s * off : at[2] + t); legs.push(b); } };
  side(n, 'x', d / 2 + 0.45);
  if (o.quad) side(n, 'z', w / 2 + 0.45);
  g.add(mesh(mergeGeometries(legs), M.leg(), false));
  g.add(box(0.6, 0.05, 0.6, mat(0x2a2b2e), [at[0] - w / 2 + 0.9, at[1] + h + 0.16, at[2] - d / 2 + 0.9]));
  if (text) { const l = label(text, w * 0.85, d * 0.5, { fg: '#a6abb2', size: Math.min(d * 0.22, 1.6) }); l.position.set(at[0], at[1] + h + 0.17, at[2]); g.add(l); }
  return g;
}

/** Through-hole DIP chip (e.g. ATmega328P-PU) with its legs bent down into the board. */
export function dip(pinsPerSide: number, at: V3, text = ''): THREE.Group {
  const L = pinsPerSide * 2.54, W = 7.4, h = 3.6;
  const g = group('dip', box(L, h, W - 1.2, M.ic(), [at[0], at[1] + 0.6 + h / 2, at[2]], 0.3));
  const legs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < pinsPerSide; i++) for (const s of [-1, 1]) {
    const x = at[0] + (i - (pinsPerSide - 1) / 2) * 2.54;
    const a = new THREE.BoxGeometry(0.5, 0.3, 0.8); a.translate(x, at[1] + 2.2, at[2] + s * (W / 2 - 0.2)); legs.push(a);
    const b = new THREE.BoxGeometry(0.5, 2.6, 0.3); b.translate(x, at[1] + 1.1, at[2] + s * (W / 2 + 0.1)); legs.push(b);
  }
  g.add(mesh(mergeGeometries(legs), M.leg(), false));
  g.add(cyl(0.9, 0.1, mat(0x0a0a0a), [at[0] - L / 2 + 1.5, at[1] + 0.6 + h + 0.02, at[2]], 16));
  if (text) { const l = label(text, L * 0.8, 3, { fg: '#c8ccd2', size: 1.7 }); l.position.set(at[0], at[1] + 0.6 + h + 0.03, at[2]); g.add(l); }
  return g;
}

/** SOT-223 regulator (AMS1117 etc.): body, three legs, big tab. */
export function sot223(at: V3, text = 'AMS1117'): THREE.Group {
  const g = group('sot223', box(6.5, 1.6, 3.5, M.ic(), [at[0], at[1] + 0.95, at[2]], 0.1), box(3, 0.25, 1.8, M.leg(), [at[0], at[1] + 0.2, at[2] - 2.6]));
  for (const x of [-2.3, 0, 2.3]) g.add(box(0.7, 0.25, 1.6, M.leg(), [at[0] + x, at[1] + 0.2, at[2] + 2.5]));
  const l = label(text, 5.5, 2, { fg: '#a6abb2', size: 1 }); l.position.set(at[0], at[1] + 1.77, at[2]); g.add(l);
  return g;
}

/** Aluminium electrolytic capacitor with its sleeve, − stripe and vent cross. Standing on y. */
export function electrolytic(r: number, h: number, at: V3, sleeve = 0x1d3fa0, text = ''): THREE.Group {
  const g = group('electrolytic', cyl(r, h, mat(sleeve, { rough: 0.35 }), [at[0], at[1] + h / 2, at[2]], 28));
  const stripe = cyl(r + 0.02, h * 0.98, mat(0xc8d0e0, { rough: 0.4 }), [at[0], at[1] + h / 2, at[2]], 28);
  (stripe.geometry as THREE.CylinderGeometry).dispose(); stripe.geometry = new THREE.CylinderGeometry(r + 0.03, r + 0.03, h * 0.98, 12, 1, true, Math.PI * 0.8, Math.PI * 0.35); g.add(stripe);
  g.add(cyl(r * 0.92, 0.15, mat(C.silver, { metal: 0.85, rough: 0.3 }), [at[0], at[1] + h + 0.05, at[2]], 28));
  g.add(box(r * 1.5, 0.05, 0.25, mat(0x6a6e74, { metal: 0.6 }), [at[0], at[1] + h + 0.14, at[2]]), box(0.25, 0.05, r * 1.5, mat(0x6a6e74, { metal: 0.6 }), [at[0], at[1] + h + 0.14, at[2]]));
  if (text) { const l = label(text, r * 1.4, h * 0.5, { fg: '#e8ecf4', size: Math.min(r * 0.45, 1.8) }); l.rotation.set(0, 0, 0); l.position.set(at[0], at[1] + h * 0.55, at[2] + r + 0.04); g.add(l); }
  return g;
}

/** Metal can crystal (HC-49 SMD-ish). */
export const crystal = (at: V3, rot = 0) => { const c = box(11, 3.2, 4.6, mat(C.silver, { metal: 0.9, rough: 0.25 }), [at[0], at[1] + 1.6, at[2]], 1.6); c.rotation.y = rot; return c; };

/** 6 × 6 or 3 × 4 tactile button with metal frame and black plunger. */
export function tactile(at: V3, small = false): THREE.Group {
  const s = small ? 3.5 : 6;
  return group('tact', box(s, 1.5, s * (small ? 0.7 : 1), mat(C.silver, { metal: 0.85, rough: 0.35 }), [at[0], at[1] + 0.75, at[2]], 0.2), cyl(s * 0.25, 1.2, mat(0x1a1a1a), [at[0], at[1] + 2, at[2]], 16));
}

/** Micro-USB / USB-C receptacle: metal shell with a dark opening facing −X. */
export function usbPort(kind: 'micro' | 'c' | 'b', at: V3, face: 1 | -1 = -1): THREE.Group {
  const [w, h, d] = kind === 'b' ? [16, 11, 12] : kind === 'c' ? [7.5, 3.2, 9] : [5.6, 2.6, 7.6];
  const g = group('usb', box(d, h, w, mat(C.silver, { metal: 0.92, rough: 0.28 }), [at[0], at[1] + h / 2, at[2]], kind === 'c' ? 1.2 : 0.3));
  g.add(box(0.3, h * 0.6, w * 0.75, mat(0x0a0a0a), [at[0] + face * (d / 2 + 0.02), at[1] + h / 2, at[2]], 0.1));
  if (kind === 'b') g.add(box(0.4, h * 0.35, w * 0.4, mat(0xf1f1f1), [at[0] + face * (d / 2 - 0.1), at[1] + h / 2, at[2]]));
  return g;
}

/** Tiny SMD LED with a diffuse lens. Returns the lens mesh in userData.lens for glowing. */
export function smdLed(at: V3, color: number): THREE.Group {
  const lens = box(1.4, 0.5, 0.8, mat(color, { emissive: 0, rough: 0.25, opacity: 0.9 }), [at[0], at[1] + 0.45, at[2]]);
  const g = group('led', box(1.6, 0.2, 0.9, mat(0xe8e8e8), [at[0], at[1] + 0.1, at[2]]), lens); g.userData.lens = lens; return g;
}

/** Copper meander antenna trace on a PCB edge (ESP32 modules). */
export function antennaTrace(x0: number, z0: number, w: number, d: number, y: number): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [], n = 7, step = w / n;
  for (let i = 0; i <= n; i++) { const b = new THREE.BoxGeometry(0.45, 0.04, d); b.translate(x0 + i * step, y, z0 + d / 2); geos.push(b); }
  for (let i = 0; i < n; i++) { const b = new THREE.BoxGeometry(step + 0.45, 0.04, 0.45); b.translate(x0 + i * step + step / 2, y, z0 + (i % 2 ? 0 : d)); geos.push(b); }
  return mesh(mergeGeometries(geos), mat(0xc79a3a, { metal: 0.7, rough: 0.35 }), false);
}

/** Solder fillets on the underside/top of a through-hole header row. */
export function solderRow(n: number, at: V3, along: 'x' | 'z' = 'x'): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) { const g = new THREE.ConeGeometry(0.75, 0.55, 10); const t = (i - (n - 1) / 2) * 2.54; g.translate(along === 'x' ? at[0] + t : at[0], at[1] + 0.27, along === 'x' ? at[2] : at[2] + t); geos.push(g); }
  return mesh(mergeGeometries(geos), M.solder(), false);
}

/** Mounting-hole copper ring. */
export function padRing(at: V3, r = 2.3): THREE.Mesh {
  const m = mesh(new THREE.RingGeometry(r * 0.62, r, 24), mat(0xc79a3a, { metal: 0.7, rough: 0.35 }), false);
  m.rotation.x = -Math.PI / 2; m.position.set(at[0], at[1] + 0.02, at[2]); return m;
}

/** Through-hole resistor with real colour bands for its value (e.g. 220, 1000, 10000). Lies along X, legs bent down. */
export function resistor(ohms: number, at: V3, legGap = 10.16): THREE.Group {
  const BAND = [0x111111, 0x7a4a2c, 0xd33a2c, 0xef8a1f, 0xf2c230, 0x2f9e44, 0x2b6cd1, 0x7d3fb0, 0x8c8c94, 0xf4f4f4];
  const s = String(Math.round(ohms)), a = +s[0], b = +(s[1] ?? 0), mult = Math.max(0, s.length - 2);
  const g = group('resistor', cyl(1.2, 6.2, mat(0xd8c49a, { rough: 0.6 }), [0, 0, 0], 16));
  (g.children[0] as THREE.Mesh).rotation.z = Math.PI / 2;
  [a, b, mult].forEach((v, i) => { const band = cyl(1.25, 0.55, mat(BAND[v]), [-2.1 + i * 1.1, 0, 0], 16); band.rotation.z = Math.PI / 2; g.add(band); });
  const gold = cyl(1.25, 0.55, mat(C.gold, { metal: 0.7 }), [2.2, 0, 0], 16); gold.rotation.z = Math.PI / 2; g.add(gold);
  const wire = mat(C.silver, { metal: 0.9, rough: 0.3 });
  for (const sx of [-1, 1]) { const h = cyl(0.25, legGap / 2 - 3, wire, [sx * (3.1 + (legGap / 2 - 3) / 2), 0, 0], 8); h.rotation.z = Math.PI / 2; g.add(h, cyl(0.25, 4, wire, [sx * legGap / 2, -2, 0], 8)); }
  g.position.set(at[0], at[1] + 2.4, at[2]);
  g.userData.pins = { '1': new THREE.Vector3(-legGap / 2, -4, 0), '2': new THREE.Vector3(legGap / 2, -4, 0) };
  return g;
}
