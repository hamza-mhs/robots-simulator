// 3D models of every breadboard part, at real package sizes, with legs that go into the holes the part
// occupies in the shared Part data. Each builder returns a group plus an optional per-frame updater
// (LED glow, switch lever, servo horn) so the scene is only rebuilt when the circuit itself changes.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BAND_HEX, CHIPS, LED_COLORS, SERVO_SPECS, colorBands, type Part } from '../engine/parts';
import { COLS, PITCH, ROWS, ROWY, hx, type Hole } from '../engine/board';
import type { SolveResult } from '../engine/solver';
import { BB, CX, CY, K, UNO, hole3, unoPin3, UNO_PINS } from './geom';
import { MAT, canvasTex, own, pbr } from './look';

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export interface Live { res: SolveResult | null; t: number; pressed: Set<string>; part?: Part }
export interface Built { group: THREE.Group; update?: (l: Live) => void; lights?: THREE.PointLight[] }

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const x = new THREE.Mesh(g, m); x.castShadow = cast; x.receiveShadow = true; return x; };
const rbox = (w: number, h: number, d: number, r: number, m: THREE.Material) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01)), m);

/** A round wire through a polyline (legs, leads). */
export function wireThrough(pts: V3[], r: number, m: THREE.Material, smooth = false): THREE.Mesh {
  const curve = smooth ? new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5) : polyCurve(pts);
  const n = Math.max(8, Math.round(curve.getLength() / 0.8));
  return mesh(new THREE.TubeGeometry(curve, n, r, 8, false), m);
}
function polyCurve(pts: V3[]): THREE.Curve<V3> {
  // rounded corners: a smooth curve through the corners with short fillets
  const out: V3[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const f = Math.min(0.6, a.distanceTo(b) / 3, b.distanceTo(c) / 3);
    out.push(b.clone().addScaledVector(a.clone().sub(b).normalize(), f), b, b.clone().addScaledVector(c.clone().sub(b).normalize(), f));
  }
  out.push(pts[pts.length - 1]);
  return new THREE.CatmullRomCurve3(out, false, 'catmullrom', 0.05);
}

/** Straight-down leg from a point on a body into a hole, with a kink if the hole isn't directly below. */
function legInto(from: V3, hole: V3, r = 0.25, m = MAT.lead()) {
  const above = v(hole.x, Math.min(from.y - 0.6, 2.2), hole.z);
  const pts = from.distanceTo(above) < 0.2 ? [from, v(hole.x, -2, hole.z)] : [from, v(from.x, Math.max(above.y + 0.4, from.y - 1.2), from.z), above, v(hole.x, -2, hole.z)];
  return wireThrough(pts, r, m);
}

// ── breadboard ──
export function breadboard(): THREE.Group {
  const g = new THREE.Group(); g.name = 'breadboard';
  const w = BB.x1 - BB.x0, d = BB.z1 - BB.z0;
  const body = rbox(w, BB.h, d, 1.4, MAT.board()); body.position.set((BB.x0 + BB.x1) / 2, -BB.h / 2, (BB.z0 + BB.z1) / 2); g.add(body);
  const S = 4; // texture px per layout unit
  const U0 = hx(1) - 26, V0 = ROWY.tp - 26, UW = w / K, VH = d / K;
  const tex = canvasTex(Math.round(UW * S), Math.round(VH * S), c => {
    const X = (x: number) => (x - U0) * S, Y = (y: number) => (y - V0) * S;
    c.fillStyle = '#f1eee6'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    // centre channel
    const gy = (ROWY.e + ROWY.f) / 2;
    const gr = c.createLinearGradient(0, Y(gy - 12), 0, Y(gy + 12));
    gr.addColorStop(0, '#d9d5cb'); gr.addColorStop(0.5, '#bfbab0'); gr.addColorStop(1, '#d9d5cb');
    c.fillStyle = gr; c.fillRect(X(U0 + 6), Y(gy - 11), (UW - 12) * S, 22 * S);
    // rail stripes
    const stripe = (y: number, col: string) => { c.fillStyle = col; c.fillRect(X(hx(1) - 8), Y(y) - 1.3 * S, (hx(COLS) - hx(1) + 16) * S, 2.6 * S); };
    stripe(ROWY.tp - 12, '#d6403a'); stripe(ROWY.tn + 12, '#3d6fd0'); stripe(ROWY.bn - 12, '#3d6fd0'); stripe(ROWY.bp + 12, '#d6403a');
    // holes
    for (const r of ROWS) for (let i = 1; i <= COLS; i++) {
      const x = X(hx(i)), y = Y(ROWY[r]), s = 7.4 * S;
      c.fillStyle = '#c8c3b8'; c.fillRect(x - s / 2 - 1.2 * S, y - s / 2 - 1.2 * S, s + 2.4 * S, s + 2.4 * S);
      c.fillStyle = '#26272a'; c.fillRect(x - s / 2, y - s / 2, s, s);
      c.fillStyle = '#4a4b50'; c.fillRect(x - s / 2, y - s / 2, s, s * 0.28);
    }
    // labels
    c.fillStyle = '#8b877e'; c.font = `600 ${11 * S}px Inter, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 1; i <= COLS; i++) if (i === 1 || i % 5 === 0) { c.fillText(String(i), X(hx(i)), Y(ROWY.a - 16)); c.fillText(String(i), X(hx(i)), Y(ROWY.j + 16)); }
    for (const r of 'abcdefghij') { c.fillText(r, X(hx(1) - 16), Y(ROWY[r as 'a'])); c.fillText(r, X(hx(COLS) + 16), Y(ROWY[r as 'a'])); }
    c.font = `700 ${14 * S}px Inter, Arial, sans-serif`;
    c.fillStyle = '#d6403a'; c.fillText('+', X(hx(1) - 16), Y(ROWY.tp)); c.fillText('+', X(hx(1) - 16), Y(ROWY.bp));
    c.fillStyle = '#3d6fd0'; c.fillText('−', X(hx(1) - 16), Y(ROWY.tn)); c.fillText('−', X(hx(1) - 16), Y(ROWY.bn));
  }, 8);
  const top = mesh(new THREE.PlaneGeometry(w - 2.4, d - 2.4), own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 })), false);
  tex.repeat.set((w - 2.4) / w, (d - 2.4) / d); tex.offset.set(1.2 / w, 1.2 / d);
  top.rotation.x = -Math.PI / 2; top.position.set(body.position.x, 0.01, body.position.z);
  g.add(top);
  return g;
}

/** Desk mat the bench sits on: dark, slightly textured, receives the shadows. */
export function deskMat(size = 900): THREE.Mesh {
  // a shadow-catcher: the studio background shows through, only the soft shadows are drawn
  const m = mesh(new THREE.PlaneGeometry(size, size), own(new THREE.ShadowMaterial({ opacity: 0.5, color: 0x000000 })), false);
  m.rotation.x = -Math.PI / 2; m.position.y = -BB.h - 0.02; m.receiveShadow = true; m.userData.noFrame = true;
  return m;
}

// ── helpers for two-pin parts ──
interface Span { a: V3; b: V3; mid: V3; dir: V3; len: number; side: V3 }
function span(a: Hole, b: Hole): Span {
  const A = hole3(a), B = hole3(b);
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const dir = B.clone().sub(A); dir.y = 0;
  const len = dir.length() || 0.01; dir.normalize();
  if (len < 0.02) dir.set(1, 0, 0);
  return { a: A, b: B, mid, dir, len, side: v(-dir.z, 0, dir.x) };
}
/** Orient a group so its local +X runs along `dir` (horizontal). */
function alongX(o: THREE.Object3D, dir: V3) { o.rotation.y = -Math.atan2(dir.z, dir.x); }

/** Axial part (resistor, diode, fuse) lying between two holes, with bent legs. */
function axial(p: Part, bodyLen: number, bodyR: number, body: (len: number) => THREE.Object3D): Built {
  const g = new THREE.Group();
  const s = span(p.pins[0], p.pins[1]);
  const L = Math.min(bodyLen, Math.max(2.5, s.len - 2.2));
  const y = bodyR + 1.2;
  const holder = new THREE.Group(); holder.position.set(s.mid.x, y, s.mid.z); alongX(holder, s.dir);
  holder.add(body(L)); g.add(holder);
  const e1 = s.mid.clone().addScaledVector(s.dir, -L / 2 + 0.2); e1.y = y;
  const e2 = s.mid.clone().addScaledVector(s.dir, L / 2 - 0.2); e2.y = y;
  g.add(wireThrough([e1, v(s.a.x, y, s.a.z), v(s.a.x, -2, s.a.z)], 0.3, MAT.lead()));
  g.add(wireThrough([e2, v(s.b.x, y, s.b.z), v(s.b.x, -2, s.b.z)], 0.3, MAT.lead()));
  return { group: g };
}

function resistorBody(ohms: number, L: number, damaged: boolean): THREE.Object3D {
  // the dog-bone carbon-film shape: fat end caps, slimmer middle
  const r = 1.15, pts: THREE.Vector2[] = [];
  const h = L / 2;
  const prof: [number, number][] = [[0, -h], [r * 0.7, -h], [r, -h + 0.35], [r, -h + 1.2], [r * 0.86, -h + 1.6], [r * 0.86, h - 1.6], [r, h - 1.2], [r, h - 0.35], [r * 0.7, h], [0, h]];
  for (const [x, y] of prof) pts.push(new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 28);
  const m = damaged ? MAT.burnt() : pbr('resBody', { color: 0xd8c39a, rough: 0.55 });
  const body = mesh(geo, m); body.rotation.z = Math.PI / 2;
  const g = new THREE.Group(); g.add(body);
  if (!damaged) {
    const bands = colorBands(ohms);
    const at = [-h + 1.0, -h + 2.1, -h + 3.1, h - 1.0].map(x => Math.max(-h + 0.6, Math.min(h - 0.6, x * (L / 6.3))));
    bands.forEach((b, i) => {
      const band = mesh(new THREE.CylinderGeometry(i === 3 || i === 0 ? r + 0.02 : r * 0.88, i === 3 || i === 0 ? r + 0.02 : r * 0.88, 0.48, 28, 1, true), pbr('band-' + b, { color: BAND_HEX[b] ?? '#000', rough: b === 'gold' ? 0.3 : 0.5, metal: b === 'gold' ? 0.8 : 0 }), false);
      band.rotation.z = Math.PI / 2; band.position.x = at[i]; g.add(band);
    });
  }
  return g;
}

function diodeBody(L: number, glass: boolean, damaged: boolean): THREE.Object3D {
  const g = new THREE.Group();
  const r = glass ? 0.9 : 1.35;
  const body = mesh(new THREE.CapsuleGeometry(r, Math.max(0.1, L - 2 * r), 6, 20), damaged ? MAT.burnt() : glass ? pbr('glassOrange', { color: 0xe08a3a, rough: 0.12, opacity: 0.85, clearcoat: 1 }) : MAT.epoxy());
  body.rotation.z = Math.PI / 2; g.add(body);
  const band = mesh(new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.6, 24, 1, true), glass ? MAT.epoxy() : pbr('diodeBand', { color: 0xc9ccd1, rough: 0.35, metal: 0.4 }), false);
  band.rotation.z = Math.PI / 2; band.position.x = L / 2 - r - 0.2; g.add(band); // cathode end = pin 2 (K)
  return g;
}

/** Radial part standing between its holes: body bottom at `y0`, legs splay to the holes. */
function radial(p: Part, body: THREE.Object3D, y0: number, legGap = 2.54): Built {
  const g = new THREE.Group();
  const s = span(p.pins[0], p.pins[1]);
  const holder = new THREE.Group(); holder.position.set(s.mid.x, y0, s.mid.z); alongX(holder, s.dir); holder.add(body); g.add(holder);
  const la = s.mid.clone().addScaledVector(s.dir, -legGap / 2); la.y = y0;
  const lb = s.mid.clone().addScaledVector(s.dir, legGap / 2); lb.y = y0;
  g.add(legInto(la, s.a)); g.add(legInto(lb, s.b));
  return { group: g };
}

let glowCache: THREE.Texture | null = null;
const glowTex = () => glowCache ??= canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }, 1);
function ledPart(p: Part, damaged: boolean): Built {
  const col = LED_COLORS[String(p.props.color)] ?? LED_COLORS.red;
  const base = new THREE.Color(col.fill);
  const lens = own(new THREE.MeshPhysicalMaterial({ color: base.clone().multiplyScalar(0.85), roughness: 0.16, transparent: true, opacity: 0.94, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(col.glow), emissiveIntensity: 0 }));
  const body = new THREE.Group();
  const prof = [[0, 0], [2.9, 0], [2.9, 1.0], [2.5, 1.0], [2.5, 5.6]] as [number, number][];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; prof.push([2.5 * Math.cos(a), 5.6 + 2.5 * Math.sin(a)]); }
  const dome = mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(Math.max(0.001, x), y)), 32), damaged ? MAT.burnt() : lens);
  body.add(dome);
  // the flat on the rim marks the cathode (pin 2): cut look via a thin dark sliver
  const flat = mesh(new THREE.BoxGeometry(0.35, 1.0, 3.6), damaged ? MAT.burnt() : lens, false); flat.position.set(2.75, 0.5, 0); body.add(flat);
  // anvil + post inside
  const inner = pbr('ledInner', { color: 0x9aa0a8, rough: 0.35, metal: 0.8 });
  const anvil = mesh(new THREE.BoxGeometry(1.4, 2.6, 0.4), inner, false); anvil.position.set(0.7, 1.6, 0); body.add(anvil);
  const post = mesh(new THREE.BoxGeometry(0.6, 3.2, 0.4), inner, false); post.position.set(-0.8, 1.9, 0); body.add(post);
  const b = radial(p, body, 3.2);
  const light = new THREE.PointLight(col.glow, 0, 60, 2); light.position.set(0, 8, 0); light.castShadow = false;
  const halo = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(col.glow), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 })));
  halo.position.set(0, 6, 0); halo.scale.setScalar(16); halo.renderOrder = 3;
  (b.group.children[0] as THREE.Group).add(light, halo);
  b.lights = [light];
  b.update = l => {
    const r = l.res?.parts[p.id];
    const on = !damaged && !!l.res?.powered && (r?.i ?? 0) > 1e-4;
    const br = on ? Math.min(1, Math.max(0.08, r?.bright ?? Math.min(1, (r?.i ?? 0) / 0.015))) : 0;
    lens.emissiveIntensity = br * 3.2;
    light.intensity = br * 260;
    (halo.material as THREE.SpriteMaterial).opacity = Math.min(0.9, br * 1.1);
  };
  return b;
}

function capPart(p: Part, damaged: boolean): Built {
  const uF = +p.props.uF;
  if (uF < 1) {
    const disc = mesh(new THREE.SphereGeometry(2.3, 24, 16), damaged ? MAT.burnt() : pbr('ceramic', { color: 0xd9902b, rough: 0.6 }));
    disc.scale.set(1, 1, 0.55); disc.position.y = 2.4;
    const g = new THREE.Group(); g.add(disc);
    return radial(p, g, 0.8);
  }
  const d = uF <= 10 ? 5 : uF <= 100 ? 6.3 : uF <= 470 ? 8 : 10;
  const h = Math.round(d * 1.75 * 10) / 10;
  const sleeveTex = canvasTex(256, 128, c => {
    c.fillStyle = '#16307a'; c.fillRect(0, 0, 256, 128);
    // stripe on the − side (local −Z faces pin 2 after alongX; the stripe is centred at u = 0.75)
    c.fillStyle = '#b8c0cc'; c.fillRect(160, 0, 64, 128);
    c.fillStyle = '#16307a'; c.font = 'bold 30px Arial'; c.textAlign = 'center';
    for (let y = 22; y < 128; y += 30) c.fillText('−', 192, y + 10);
    c.fillStyle = '#d7dce4'; c.font = '600 20px Arial'; c.fillText(`${uF}µF`, 70, 52); c.fillText(`${p.props.vmax}V`, 70, 84);
  });
  const g = new THREE.Group();
  const can = mesh(new THREE.CylinderGeometry(d / 2, d / 2, h - 0.4, 32), damaged ? MAT.burnt() : own(new THREE.MeshPhysicalMaterial({ map: sleeveTex, roughness: 0.35, clearcoat: 0.6 })));
  can.position.y = h / 2; can.rotation.y = Math.PI / 2; g.add(can);
  const topD = mesh(new THREE.CylinderGeometry(d / 2 - 0.25, d / 2 - 0.25, 0.4, 32), MAT.alu()); topD.position.y = h - 0.15; g.add(topD);
  return radial(p, g, 0.6, d < 6 ? 2 : 2.5);
}

function to92(p: Part, label: string, damaged: boolean): Built {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); shape.absarc(0, 0, 2.3, Math.PI * 0.08, Math.PI * 0.92, true); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 4.6, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2, curveSegments: 24 });
  geo.rotateX(-Math.PI / 2); // extrude upward; flat face at +z after the next flip
  geo.rotateY(Math.PI);
  const A = hole3(p.pins[0]), B = hole3(p.pins[1]), C = hole3(p.pins[2]);
  const dir = C.clone().sub(A).setY(0).normalize();
  const body = mesh(geo, damaged ? MAT.burnt() : MAT.epoxy());
  const holder = new THREE.Group(); holder.position.set(B.x, 4.2, B.z); alongX(holder, dir); holder.add(body);
  const face = canvasTex(256, 128, c => { c.fillStyle = '#1c1c1f'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#9da1a8'; c.font = '600 38px Arial'; c.textAlign = 'center'; c.fillText(label, 128, 56); c.font = '500 26px Arial'; c.fillText('A331', 128, 98); });
  const facePlane = mesh(new THREE.PlaneGeometry(4.2, 4.0), own(new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 })), false);
  facePlane.position.set(0, 2.3, 2.3 * Math.sin(Math.PI * 0.08) + 0.17); holder.add(facePlane);
  g.add(holder);
  for (const [k, P] of [A, B, C].entries()) {
    const top = B.clone().addScaledVector(dir, (k - 1) * 1.27); top.y = 4.25;
    g.add(legInto(top, P, 0.22));
  }
  return { group: g };
}

const MARK: Record<string, string> = { NE555: 'NE555P', LM358: 'LM358N', LM393: 'LM393N' };
function dip(p: Part, damaged: boolean): Built {
  const g = new THREE.Group();
  const half = p.pins.length / 2;
  const A = hole3(p.pins[0]), Z = hole3(p.pins[half - 1]), O = hole3(p.pins[half]);
  const cx = (A.x + Z.x) / 2, cz = (A.z + O.z) / 2;
  const L = Z.x - A.x + 3.9, W = 6.35, H = 3.3, y0 = 0.6;
  const chip = String(p.props.chip);
  const info = CHIPS[chip];
  const tex = canvasTex(1024, 352, c => {
    c.fillStyle = '#18181b'; c.fillRect(0, 0, 1024, 352);
    c.fillStyle = '#0d0d0f'; c.beginPath(); c.arc(0, 176, 46, -Math.PI / 2, Math.PI / 2); c.fill(); // notch at pin-1 end
    c.beginPath(); c.arc(70, 290, 16, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#a8acb3'; c.textAlign = 'center';
    c.font = `600 ${half > 4 ? 96 : 120}px Arial`; c.fillText(MARK[chip] ?? chip + 'N', 540, 170);
    c.font = '500 54px Arial'; c.fillText(info ? info.name.toUpperCase() : '', 540, 250);
  });
  const body = rbox(L, H, W, 0.35, damaged ? MAT.burnt() : MAT.epoxy());
  body.position.set(cx, y0 + H / 2, cz); g.add(body);
  const topM = mesh(new THREE.PlaneGeometry(L - 0.5, W - 0.5), own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, transparent: false })), false);
  topM.rotation.x = -Math.PI / 2; topM.position.set(cx, y0 + H + 0.005, cz); g.add(topM);
  for (const h of p.pins) {
    const P = hole3(h);
    const out = Math.sign(P.z - cz);
    const leg = new THREE.Group();
    const sh = mesh(new THREE.BoxGeometry(1.4, 0.25, 1.0), MAT.tin(), false); sh.position.set(P.x, y0 + 1.1, cz + out * (W / 2 + 0.45)); leg.add(sh);
    const dn = mesh(new THREE.BoxGeometry(0.5, y0 + 1.1 + 2, 0.25), MAT.tin(), false); dn.position.set(P.x, (y0 + 1.1 - 2) / 2, P.z); leg.add(dn);
    g.add(leg);
  }
  return { group: g };
}

function slideSwitch(p: Part, damaged: boolean): Built {
  const s = span(p.pins[0], p.pins[1]);
  const g = new THREE.Group();
  const holder = new THREE.Group(); holder.position.set(s.mid.x, 2.2, s.mid.z); alongX(holder, s.dir);
  const frame = rbox(8.6, 3.6, 4.0, 0.3, damaged ? MAT.burnt() : MAT.steel()); frame.position.y = 1.8; holder.add(frame);
  const base = rbox(8.2, 1.0, 3.6, 0.2, MAT.blackPlastic()); base.position.y = 0.3; holder.add(base);
  const slot = mesh(new THREE.BoxGeometry(5.0, 0.2, 1.6), pbr('slot', { color: 0x0a0a0b, rough: 0.9 }), false); slot.position.y = 3.62; holder.add(slot);
  const lever = rbox(1.6, 2.6, 1.5, 0.25, pbr('switchLever', { color: 0xe9e7e2, rough: 0.5 })); lever.position.y = 4.6; holder.add(lever);
  g.add(holder);
  const la = s.mid.clone().addScaledVector(s.dir, -2.54); la.y = 2.2;
  const lb = s.mid.clone().addScaledVector(s.dir, 2.54); lb.y = 2.2;
  g.add(legInto(la, s.a, 0.3, MAT.tin())); g.add(legInto(lb, s.b, 0.3, MAT.tin()));
  let x = +p.props.closed ? 1.6 : -1.6;
  return { group: g, update: l => { const t = +(l.part ?? p).props.closed ? 1.6 : -1.6; x += (t - x) * 0.35; lever.position.x = x; } };
}

function tactile(p: Part, damaged: boolean): Built {
  const s = span(p.pins[0], p.pins[1]);
  const g = new THREE.Group();
  const holder = new THREE.Group(); holder.position.set(s.mid.x, 0.6, s.mid.z); alongX(holder, s.dir);
  const base = rbox(6, 3.4, 6, 0.4, damaged ? MAT.burnt() : MAT.blackPlastic()); base.position.y = 1.7; holder.add(base);
  const plate = mesh(new THREE.BoxGeometry(6.1, 0.25, 6.1), MAT.steel(), false); plate.position.y = 3.5; holder.add(plate);
  const cap = mesh(new THREE.CylinderGeometry(1.75, 1.75, 1.6, 28), pbr('btnCap', { color: 0x222326, rough: 0.6 })); cap.position.y = 4.4; holder.add(cap);
  g.add(holder);
  const la = s.mid.clone().addScaledVector(s.dir, -2.5); la.y = 0.8;
  const lb = s.mid.clone().addScaledVector(s.dir, 2.5); lb.y = 0.8;
  g.add(legInto(la, s.a, 0.3, MAT.tin())); g.add(legInto(lb, s.b, 0.3, MAT.tin()));
  return { group: g, update: l => { cap.position.y = l.pressed.has(p.id) ? 4.0 : 4.4; } };
}

function trimpot(p: Part): Built {
  const A = hole3(p.pins[0]), B = hole3(p.pins[1]), C = hole3(p.pins[2]);
  const dir = C.clone().sub(A).setY(0).normalize();
  const g = new THREE.Group();
  const holder = new THREE.Group(); holder.position.set(B.x, 1.2, B.z); alongX(holder, dir);
  const body = rbox(9.5, 4.8, 9.5, 0.6, pbr('potBlue', { color: 0x2f62c8, rough: 0.45 })); body.position.y = 2.4; holder.add(body);
  const rotor = new THREE.Group(); rotor.position.y = 4.85;
  const disc = mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.7, 32), pbr('potRotor', { color: 0xf1f1ee, rough: 0.5 })); rotor.add(disc);
  const slotA = mesh(new THREE.BoxGeometry(5.0, 0.3, 0.9), pbr('slot', { color: 0x0a0a0b, rough: 0.9 }), false); slotA.position.y = 0.36; rotor.add(slotA);
  holder.add(rotor); g.add(holder);
  for (const [k, P] of [A, B, C].entries()) { const top = B.clone().addScaledVector(dir, (k - 1) * 2.54); top.y = 1.3; g.add(legInto(top, P, 0.3, MAT.tin())); }
  return { group: g, update: l => { rotor.rotation.y = (0.5 - +(l.part ?? p).props.pos) * Math.PI * 1.5; } };
}

function ldr(p: Part): Built {
  const g = new THREE.Group();
  const face = canvasTex(256, 256, c => {
    c.fillStyle = '#e8e2d2'; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#b4472c'; c.lineWidth = 16; c.beginPath();
    for (let i = 0; i < 7; i++) { const y = 48 + i * 27; c.moveTo(i % 2 ? 196 : 60, y); c.lineTo(i % 2 ? 60 : 196, y); if (i < 6) c.lineTo(i % 2 ? 60 : 196, y + 27); }
    c.stroke();
  });
  const disc = mesh(new THREE.CylinderGeometry(2.5, 2.5, 1.9, 32), [pbr('ldrSide', { color: 0xd5cdb8, rough: 0.5 }), own(new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.2, clearcoat: 1 })), pbr('ldrSide', { color: 0xd5cdb8, rough: 0.5 })] as unknown as THREE.Material);
  disc.position.y = 1; g.add(disc);
  return radial(p, g, 3.5);
}

function buzzer(p: Part): Built {
  const g = new THREE.Group();
  const can = mesh(new THREE.CylinderGeometry(6, 6, 9.5, 40), pbr('buzzer', { color: 0x141416, rough: 0.55 })); can.position.y = 4.75; g.add(can);
  const hole = mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.2, 20), pbr('slot', { color: 0x0a0a0b, rough: 0.9 }), false); hole.position.y = 9.55; g.add(hole);
  return radial(p, g, 0.6, 2.54);
}

/** TO-220 power package (IRLZ44N): body, metal tab with its mounting hole, three legs G-D-S. */
function to220(p: Part, label: string, damaged: boolean): Built {
  const A = hole3(p.pins[0]), B = hole3(p.pins[1]), C = hole3(p.pins[2]);
  const dir = C.clone().sub(A).setY(0).normalize();
  const g = new THREE.Group();
  const holder = new THREE.Group(); holder.position.set(B.x, 4.2, B.z); alongX(holder, dir);
  const body = rbox(10.1, 9.2, 4.5, 0.25, damaged ? MAT.burnt() : MAT.epoxy()); body.position.set(0, 4.6, 0); holder.add(body);
  const tabShape = new THREE.Shape(); tabShape.moveTo(-5.05, 0); tabShape.lineTo(5.05, 0); tabShape.lineTo(5.05, 6.4); tabShape.lineTo(-5.05, 6.4); tabShape.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 3.4, 1.8, 0, Math.PI * 2, true); tabShape.holes.push(hole);
  const tab = mesh(new THREE.ExtrudeGeometry(tabShape, { depth: 1.3, bevelEnabled: false, curveSegments: 24 }), MAT.tin());
  tab.position.set(0, 9.2, -2.25); holder.add(tab);
  const face = canvasTex(256, 192, c => { c.fillStyle = '#1c1c1f'; c.fillRect(0, 0, 256, 192); c.fillStyle = '#a3a7ae'; c.font = '600 40px Arial'; c.textAlign = 'center'; c.fillText(label, 128, 84); c.font = '500 30px Arial'; c.fillText(label === 'L7805CV' ? 'IN  G  OUT' : 'G  D  S', 128, 150); });
  const fp = mesh(new THREE.PlaneGeometry(9.4, 8.4), own(new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 })), false); fp.position.set(0, 4.6, 2.26); holder.add(fp);
  g.add(holder);
  for (const [k, P] of [A, B, C].entries()) {
    const top = B.clone().addScaledVector(dir, (k - 1) * 2.54); top.y = 4.25;
    g.add(legInto(top, P, 0.32, MAT.tin()));
  }
  return { group: g };
}

/** HC-SR04 ultrasonic module standing on its 4-pin header, transducers facing the viewer. */
function sonarModule(p: Part): Built {
  const pins = p.pins.map(hole3);
  const A = pins[0], Z = pins[pins.length - 1];
  const dir = Z.clone().sub(A).setY(0).normalize();
  const c = A.clone().add(Z).multiplyScalar(0.5);
  const g = new THREE.Group();
  const holder = new THREE.Group(); holder.position.set(c.x, 3.2, c.z); alongX(holder, dir);
  const pcb = rbox(45, 20, 1.6, 0.8, pbr('pcbBlue', { color: 0x1d4fa8, rough: 0.5 })); pcb.position.set(0, 10 + 2.6, 0); holder.add(pcb);
  for (const sx of [-13, 13]) {
    const can = mesh(new THREE.CylinderGeometry(8, 8, 12, 40), MAT.alu()); can.rotation.x = Math.PI / 2; can.position.set(sx, 12.6, 6.8); holder.add(can);
    const mesh_ = mesh(new THREE.CircleGeometry(7.2, 40), own(new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, x => { x.fillStyle = '#26272b'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#6b6e75'; x.lineWidth = 2; for (let i = 0; i < 128; i += 7) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); } }), roughness: 0.8 })), false);
    mesh_.position.set(sx, 12.6, 12.82); holder.add(mesh_);
  }
  const xtal = rbox(10.5, 3.8, 4.4, 1.6, MAT.alu()); xtal.position.set(0, 20.3, 2.6); holder.add(xtal);
  const hdr = rbox(10.2, 2.5, 2.54, 0.2, MAT.blackPlastic()); hdr.position.set(0, 1.4, 0); holder.add(hdr);
  g.add(holder);
  for (const P of pins) { const pin = mesh(new THREE.BoxGeometry(0.64, 9.5, 0.64), MAT.gold(), false); pin.position.set(P.x, 2.6, P.z); g.add(pin); }
  return { group: g };
}

function generic(p: Part, label: string, w = 8, h = 4, d = 5): Built {
  const g = new THREE.Group();
  const pins = p.pins.map(hole3);
  const c = pins.reduce((a, b) => a.add(b), v(0, 0, 0)).multiplyScalar(1 / Math.max(1, pins.length));
  const body = rbox(w, h, d, 0.6, MAT.blackPlastic()); body.position.set(c.x, 3 + h / 2, c.z); g.add(body);
  const t = canvasTex(256, 96, x => { x.fillStyle = '#1a1b1e'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#e4e4e7'; x.font = '600 34px Arial'; x.textAlign = 'center'; x.fillText(label, 128, 60); });
  const top = mesh(new THREE.PlaneGeometry(w - 0.6, d - 0.6), own(new THREE.MeshStandardMaterial({ map: t })), false); top.rotation.x = -Math.PI / 2; top.position.set(c.x, 3 + h + 0.01, c.z); g.add(top);
  for (const P of pins) g.add(legInto(v(P.x, 3, P.z), P, 0.3));
  return { group: g };
}

// ── off-board parts (batteries, motors, servos) sit beside the breadboard with leads to their holes ──
function lead(from: V3, to: V3, color: number, r = 0.55): THREE.Mesh {
  const h = Math.min(14, Math.max(4, from.distanceTo(to) * 0.3));
  const c = new THREE.CubicBezierCurve3(from, from.clone().add(v(0, h * 0.4, 0)), to.clone().add(v(0, h, 0)), v(to.x, -1.5, to.z));
  const tube = mesh(new THREE.TubeGeometry(c, 48, r, 10, false), pbr('wire-' + color.toString(16), { color, rough: 0.45 }));
  tube.userData.lead = true;
  return tube;
}

function battery(p: Part, slot: number): Built {
  const g = new THREE.Group();
  const V = +p.props.volts;
  const A = hole3(p.pins[0]), B = hole3(p.pins[1]);
  const x = BB.x0 - 34, z = BB.z0 + 14 + slot * 40, y = -BB.h;
  let tp: V3, tn: V3;
  if (V >= 8.5) {
    // PP3 9 V lying flat
    const body = rbox(26.5, 17.5, 48.5, 2, pbr('pp3', { color: 0x1d1f24, rough: 0.4, clearcoat: 0.5 })); body.position.set(x, y + 8.75, z + 10); g.add(body);
    const lbl = canvasTex(512, 256, c => { c.fillStyle = '#1d1f24'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#d9a23a'; c.fillRect(0, 170, 512, 86); c.fillStyle = '#f4f4f5'; c.font = '700 120px Arial'; c.textAlign = 'center'; c.fillText('9V', 256, 140); });
    const top = mesh(new THREE.PlaneGeometry(24, 46), own(new THREE.MeshStandardMaterial({ map: lbl, roughness: 0.45 })), false); top.rotation.x = -Math.PI / 2; top.position.set(x, y + 17.51, z + 10); g.add(top);
    const snap = rbox(24, 8, 6, 1, MAT.blackPlastic()); snap.position.set(x, y + 8.75, z - 17.5); g.add(snap);
    tp = v(x + 6, y + 8.75, z - 20.5); tn = v(x - 6, y + 8.75, z - 20.5);
  } else if (Math.abs(V - 5) < 0.6) {
    // USB 5 V breakout module
    const pcb = rbox(22, 1.6, 18, 0.5, pbr('pcbBlack', { color: 0x15161a, rough: 0.5 })); pcb.position.set(x, y + 0.8, z); g.add(pcb);
    const usb = rbox(9, 3.2, 7.4, 1.2, MAT.steel()); usb.position.set(x - 5, y + 3.2, z - 5.5); g.add(usb);
    const lbl = canvasTex(256, 128, c => { c.fillStyle = '#15161a'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#f4f4f5'; c.font = '700 54px Arial'; c.fillText('5V USB', 18, 80); });
    const top = mesh(new THREE.PlaneGeometry(12, 6), own(new THREE.MeshStandardMaterial({ map: lbl })), false); top.rotation.x = -Math.PI / 2; top.position.set(x + 4, y + 1.62, z + 4); g.add(top);
    const cable = wireThrough([v(x - 5, y + 3.2, z - 9), v(x - 5, y + 2.2, z - 18), v(x - 14, y + 1.6, z - 28)], 1.6, pbr('usbCable', { color: 0x202124, rough: 0.6 }), true); g.add(cable);
    tp = v(x + 9, y + 1.8, z - 6); tn = v(x + 9, y + 1.8, z - 3);
  } else {
    // AA holder: 2 or 4 cells
    const n = V > 4 ? 4 : 2;
    const tray = rbox(n * 14.8 + 3, 9, 54, 1.2, MAT.blackPlastic()); tray.position.set(x, y + 4.5, z + 10); g.add(tray);
    for (let i = 0; i < n; i++) {
      const cell = mesh(new THREE.CylinderGeometry(7.1, 7.1, 49, 32), pbr('aa', { color: i % 2 ? 0x1f2024 : 0xd8742a, rough: 0.35, metal: 0.4 }));
      cell.rotation.x = Math.PI / 2; cell.position.set(x - (n - 1) * 7.4 + i * 14.8, y + 9, z + 10); g.add(cell);
    }
    tp = v(x + 4, y + 5, z - 17); tn = v(x - 4, y + 5, z - 17);
  }
  g.add(lead(tp, A, 0xd23b32)); g.add(lead(tn, B, 0x232427));
  return { group: g };
}

function motor(p: Part, slot: number): Built {
  const g = new THREE.Group();
  const x = BB.x1 + 26, z = BB.z0 + 12 + slot * 34, y = -BB.h + 10;
  const can = mesh(new THREE.CylinderGeometry(10, 10, 25, 40), MAT.steel()); can.rotation.z = Math.PI / 2; can.position.set(x, y, z); g.add(can);
  const cap = mesh(new THREE.CylinderGeometry(9.6, 9.6, 3, 40), MAT.blackPlastic()); cap.rotation.z = Math.PI / 2; cap.position.set(x - 14, y, z); g.add(cap);
  const shaft = mesh(new THREE.CylinderGeometry(1, 1, 8, 16), MAT.steel()); shaft.rotation.z = Math.PI / 2; shaft.position.set(x + 16.5, y, z); g.add(shaft);
  const flag = mesh(new THREE.BoxGeometry(1.2, 9, 2), pbr('flag', { color: 0xf2c230, rough: 0.5 })); flag.position.set(x + 20, y, z); g.add(flag);
  g.add(lead(v(x - 15.5, y + 3, z - 3), hole3(p.pins[0]), 0xd23b32, 0.45));
  g.add(lead(v(x - 15.5, y - 3, z + 3), hole3(p.pins[1]), 0x232427, 0.45));
  let ang = 0;
  return { group: g, update: l => { const rpm = l.res?.parts[p.id]?.rpm ?? 0; ang += rpm / 60 * 2 * Math.PI / 60 * 0.25; flag.position.set(x + 20, y + Math.sin(ang) * 3, z + Math.cos(ang) * 3); flag.rotation.x = -ang; } };
}

function servo(p: Part, slot: number): Built {
  const g = new THREE.Group();
  const spec = SERVO_SPECS[String(p.props.model)] ?? SERVO_SPECS.SG90;
  const big = String(p.props.model) === 'MG996R';
  const s = big ? 1.8 : 1;
  const x = BB.x1 + 28, z = BB.z1 - 14 - slot * 36, y = -BB.h;
  const bodyM = pbr('servo-' + spec.color, { color: spec.color, rough: 0.45 });
  const body = rbox(22.5 * s, 22.7 * s, 11.8 * s, 1, bodyM); body.position.set(x, y + 11.35 * s, z); g.add(body);
  const ears = rbox(32.2 * s, 2.5 * s, 11.8 * s, 0.6, bodyM); ears.position.set(x, y + 16 * s, z); g.add(ears);
  const boss = mesh(new THREE.CylinderGeometry(5.9 * s, 5.9 * s, 4 * s, 32), bodyM); boss.position.set(x + 5.4 * s, y + 24.7 * s, z); g.add(boss);
  const hornG = new THREE.Group(); hornG.position.set(x + 5.4 * s, y + 27.4 * s, z);
  const hub = mesh(new THREE.CylinderGeometry(3.5 * s, 3.5 * s, 2 * s, 24), pbr('horn', { color: 0xf2f2ef, rough: 0.55 })); hornG.add(hub);
  const arm = rbox(18 * s, 1.6 * s, 4.4 * s, 0.6, pbr('horn', { color: 0xf2f2ef, rough: 0.55 })); arm.position.x = 7 * s; hornG.add(arm);
  g.add(hornG);
  const out = v(x - 11.25 * s, y + 4 * s, z);
  g.add(lead(out, hole3(p.pins[0]), 0x6b3f22, 0.42));
  g.add(lead(out.clone().add(v(0, 0, 1)), hole3(p.pins[1]), 0xd23b32, 0.42));
  g.add(lead(out.clone().add(v(0, 0, 2)), hole3(p.pins[2]), 0xef8a1f, 0.42));
  return { group: g, update: l => { const a = l.res?.parts[p.id]?.angle; if (a !== undefined) hornG.rotation.y = -((a - 90) * Math.PI) / 180; } };
}

function headerModule(p: Part, label: string, color: number, w: number, d: number): Built {
  const g = new THREE.Group();
  const pins = p.pins.map(hole3);
  const A = pins[0], Z = pins[pins.length - 1];
  const dir = Z.clone().sub(A).setY(0).normalize();
  const c = A.clone().add(Z).multiplyScalar(0.5);
  const holder = new THREE.Group(); holder.position.set(c.x, 9, c.z); alongX(holder, dir);
  const pcb = rbox(w, 1.6, d, 0.6, pbr('pcb-' + color, { color, rough: 0.5 })); pcb.position.z = -d / 2 + 2; holder.add(pcb);
  const chip = rbox(6, 1.2, 5, 0.3, MAT.epoxy()); chip.position.set(0, 1.4, -d / 2 + 1); holder.add(chip);
  const t = canvasTex(256, 64, x => { x.fillStyle = '#' + color.toString(16).padStart(6, '0'); x.fillRect(0, 0, 256, 64); x.fillStyle = '#ffffff'; x.font = '600 34px Arial'; x.textAlign = 'center'; x.fillText(label, 128, 44); });
  const top = mesh(new THREE.PlaneGeometry(w - 2, 3.4), own(new THREE.MeshStandardMaterial({ map: t })), false); top.rotation.x = -Math.PI / 2; top.position.set(0, 0.82, -d + 4.5); holder.add(top);
  const strip = rbox(Math.abs(Z.distanceTo(A)) + 2.54, 2.5, 2.54, 0.2, MAT.blackPlastic()); strip.position.set(0, -2.2, 0); holder.add(strip);
  g.add(holder);
  for (const P of pins) g.add(mesh(new THREE.BoxGeometry(0.64, 12, 0.64), MAT.gold(), false).translateX(P.x).translateY(4).translateZ(P.z));
  return { group: g };
}

// ── Arduino Uno ──
let unoTexCache: THREE.Texture | null = null;
function uno(): Built {
  const g = new THREE.Group(); g.name = 'uno';
  const { w, d, cx, cz, pcbY } = UNO;
  const x0 = cx - w / 2, z0 = cz - d / 2;
  const tex = unoTexCache ??= canvasTex(1372, 1068, c => {
    const S = 20; // px per mm
    c.fillStyle = '#00838a'; c.fillRect(0, 0, w * S, d * S);
    c.strokeStyle = '#2aa6ad'; c.lineWidth = 3;
    for (let i = 0; i < 26; i++) { c.beginPath(); c.moveTo(150 + i * 40, 420); c.lineTo(150 + i * 40 + 120, 640); c.stroke(); }
    c.fillStyle = '#ffffff'; c.textAlign = 'center';
    c.font = '800 120px Arial'; c.fillText('UNO', 860, 520);
    c.font = '700 54px Arial'; c.fillText('ARDUINO', 860, 600);
    c.font = '600 30px Arial';
    for (const n of UNO_PINS) {
      const P = unoPin3(n); const u = (P.x - x0) * S, top = (P.z - z0) < d / 2;
      const lb = n.startsWith('GND') ? 'GND' : n.startsWith('D') ? (['D3', 'D5', 'D6', 'D9', 'D10', 'D11'].includes(n) ? '~' : '') + n.slice(1) : n;
      c.save(); c.translate(u, top ? 150 : d * S - 150); c.rotate(-Math.PI / 2); c.textAlign = top ? 'right' : 'left'; c.fillText(lb, 0, 10); c.restore();
    }
    c.font = '600 34px Arial'; c.textAlign = 'left'; c.fillText('DIGITAL (PWM~)', 560, 230); c.fillText('POWER', 560, 860); c.fillText('ANALOG IN', 990, 860);
  });
  const pcb = rbox(w, 1.6, d, 2.2, pbr('unoSide', { color: 0x006d73, rough: 0.5 })); pcb.position.set(cx, pcbY + 0.8, cz); g.add(pcb);
  const top = mesh(new THREE.PlaneGeometry(w - 1, d - 1), own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })), false); top.rotation.x = -Math.PI / 2; top.position.set(cx, pcbY + 1.61, cz); g.add(top);
  const Y = pcbY + 1.6;
  // USB-B and barrel jack overhanging the left edge
  const usb = rbox(16, 11, 12, 0.6, MAT.steel()); usb.position.set(x0 + 4, Y + 5.5, z0 + 38.1 - 12); g.add(usb);
  const jack = rbox(14, 11, 9, 0.8, MAT.blackPlastic()); jack.position.set(x0 + 2.5, Y + 5.5, z0 + d - 7.6 - 5); g.add(jack);
  // ATmega328P DIP-28 + socket
  const ic = rbox(35.5, 3.3, 7.4, 0.3, MAT.epoxy()); ic.position.set(x0 + 47, Y + 2.8, z0 + d - 17); g.add(ic);
  const sock = rbox(37, 1.5, 10, 0.3, MAT.blackPlastic()); sock.position.set(x0 + 47, Y + 0.75, z0 + d - 17); g.add(sock);
  const xtal = rbox(10.5, 3.6, 4.4, 1.6, MAT.alu()); xtal.position.set(x0 + 25, Y + 1.8, z0 + d - 24); g.add(xtal);
  const rst = rbox(6, 3.4, 6, 0.4, MAT.blackPlastic()); rst.position.set(x0 + 7, Y + 1.7, z0 + 10); g.add(rst);
  const rstCap = mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 20), pbr('rstRed', { color: 0xb3261e, rough: 0.6 })); rstCap.position.set(x0 + 7, Y + 3.9, z0 + 10); g.add(rstCap);
  // female headers
  const hdr = (names: string[], zRow: number) => {
    const xs = names.map(n => unoPin3(n).x);
    const a = Math.min(...xs) - 1.27, b = Math.max(...xs) + 1.27;
    const bar = rbox(b - a, 8.5, 2.54, 0.15, MAT.blackPlastic()); bar.position.set((a + b) / 2, Y + 4.25, zRow); g.add(bar);
    for (const n of names) { const P = unoPin3(n); const holeM = mesh(new THREE.BoxGeometry(1.0, 0.05, 1.0), pbr('socketHole', { color: 0x050505, rough: 1 }), false); holeM.position.set(P.x, Y + 8.52, P.z); g.add(holeM); }
  };
  const zt = unoPin3('D0').z, zb = unoPin3('A0').z;
  hdr(['GND1', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'], zt); hdr(['D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'], zt);
  hdr(['3V3', '5V', 'GND2', 'GND3'], zb); hdr(['A0', 'A1', 'A2', 'A3', 'A4', 'A5'], zb);
  // on-board LED "L" on D13
  const ledM = own(new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a00, emissiveIntensity: 0 }));
  const led = rbox(1.6, 0.8, 0.8, 0.2, ledM); led.position.set(x0 + 28, Y + 0.4, z0 + 12); g.add(led);
  const pwr = rbox(1.6, 0.8, 0.8, 0.2, own(new THREE.MeshStandardMaterial({ color: 0x7dff9a, emissive: 0x2bdc55, emissiveIntensity: 1.5 }))); pwr.position.set(x0 + 60, Y + 0.4, z0 + 30); g.add(pwr);
  const feet = (px: number, pz: number) => { const f = mesh(new THREE.CylinderGeometry(2, 2, 2.4, 16), pbr('rubber', { color: 0x111111, rough: 0.95 })); f.position.set(px, pcbY - 1.2, pz); g.add(f); };
  feet(x0 + 14, z0 + 3); feet(x0 + 15.3, z0 + d - 3); feet(x0 + 66, z0 + 7.6); feet(x0 + 66, z0 + d - 3);
  return { group: g, update: l => { const on = (l.res?.mcu?.pinV?.[13] ?? 0) > 2.5; ledM.emissiveIntensity = on ? 2.5 : 0; } };
}

/** Flexible jumper wire: a soft arc between two holes, with bare pin tips that go into the holes. */
function jumper(p: Part): Built {
  const A = hole3(p.pins[0]), B = hole3(p.pins[1]);
  const color = new THREE.Color(String(p.props.color ?? '#e2483d')).getHex();
  const len = A.distanceTo(B);
  const g = new THREE.Group();
  const h = Math.min(13, Math.max(2.6, len * 0.2)) + Math.max(A.y, B.y) * 0.6;
  const up = 2.4;
  const curve = new THREE.CubicBezierCurve3(v(A.x, A.y + up, A.z), v(A.x, A.y + up + h, A.z), v(B.x, B.y + up + h, B.z), v(B.x, B.y + up, B.z));
  g.add(mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(len)), 0.62, 10, false), pbr('wire-' + color.toString(16), { color, rough: 0.42, clearcoat: 0.25 })));
  g.userData.flowPath = curve; // current-flow dots ride along this
  for (const P of [A, B]) {
    const sleeve = mesh(new THREE.CylinderGeometry(0.7, 0.62, up + 0.2, 12), pbr('wire-' + color.toString(16), { color, rough: 0.42 })); sleeve.position.set(P.x, P.y + up / 2 + 0.6, P.z); g.add(sleeve);
    const tip = mesh(new THREE.CylinderGeometry(0.3, 0.3, 3, 8), MAT.tin(), false); tip.position.set(P.x, P.y - 0.4, P.z); g.add(tip);
  }
  return { group: g };
}

/** Build the 3D object for one part. `slot` numbers off-board parts of the same kind so they don't overlap. */
export function buildPart(p: Part, damaged: boolean, slot = 0): Built {
  let b: Built;
  switch (p.kind) {
    case 'wire': b = jumper(p); break;
    case 'resistor': b = axial(p, 6.3, 1.2, L => resistorBody(+p.props.ohms, L, damaged)); break;
    case 'diode': b = axial(p, 5.2, 1.35, L => diodeBody(L, false, damaged)); break;
    case 'zener': b = axial(p, 3.6, 0.9, L => diodeBody(L, true, damaged)); break;
    case 'fuse': b = axial(p, 10, 1.4, L => { const gg = new THREE.Group(); const glass = mesh(new THREE.CylinderGeometry(1.4, 1.4, L - 3, 24), pbr('fuseGlass', { color: 0xeaf4ff, rough: 0.05, opacity: 0.35 })); glass.rotation.z = Math.PI / 2; gg.add(glass); for (const s of [-1, 1]) { const capM = mesh(new THREE.CylinderGeometry(1.55, 1.55, 1.6, 24), MAT.tin()); capM.rotation.z = Math.PI / 2; capM.position.x = s * (L / 2 - 0.8); gg.add(capM); } const el = mesh(new THREE.CylinderGeometry(0.12, 0.12, L - 3, 6), damaged ? MAT.burnt() : MAT.tin(), false); el.rotation.z = Math.PI / 2; gg.add(el); return gg; }); break;
    case 'led': b = ledPart(p, damaged); break;
    case 'cap': b = capPart(p, damaged); break;
    case 'npn': b = to92(p, '2N2222', damaged); break;
    case 'pnp': b = to92(p, '2N2907', damaged); break;
    case 'nmos': b = to220(p, 'IRLZ44N', damaged); break;
    case 'vreg': b = to220(p, 'L7805CV', damaged); break;
    case 'ic': b = dip(p, damaged); break;
    case 'switch': b = slideSwitch(p, damaged); break;
    case 'button': b = tactile(p, damaged); break;
    case 'pot': b = trimpot(p); break;
    case 'ldr': b = ldr(p); break;
    case 'ntc': { const gg = new THREE.Group(); const bead = mesh(new THREE.SphereGeometry(1.6, 20, 14), MAT.epoxy()); bead.scale.set(1, 1.2, 0.7); bead.position.y = 1.6; gg.add(bead); b = radial(p, gg, 2.5); break; }
    case 'buzzer': b = buzzer(p); break;
    case 'battery': b = battery(p, slot); break;
    case 'motor': b = motor(p, slot); break;
    case 'servo': b = servo(p, slot); break;
    case 'hbridge': b = headerModule(p, 'TB6612', 0x6b2fa3, 20.3, 20.3); break;
    case 'sonar': b = sonarModule(p); break;
    case 'uno': b = uno(); break;
    default: b = generic(p, String(p.kind).toUpperCase());
  }
  b.group.userData.partId = p.id;
  b.group.traverse(o => { o.userData.partId = p.id; });
  return b;
}

export { partLabel } from './labels';

/** The world-space bounds of everything on the bench (used to frame the camera). */
export function benchBounds(hasUno: boolean, hasLeft: boolean, hasRight: boolean): THREE.Box3 {
  const b = new THREE.Box3(v(BB.x0 - (hasLeft ? 50 : 4), -BB.h, BB.z0 - 4), v(BB.x1 + (hasRight ? 50 : 4), 12, (hasUno ? UNO.cz + UNO.d / 2 : BB.z1) + 4));
  return b;
}
void CX; void CY; void K; void PITCH;
