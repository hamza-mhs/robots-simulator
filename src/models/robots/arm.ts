import * as THREE from 'three';
import { mergeGeometries } from '../merge';
import { Asm, orient, type Built, type RobotDef } from '../assembly';
import { arduinoUno, horn, joystick, jumper, screw, sensorShield, servo, standoff, SERVO } from '../components';
import { C, box, cable, circleHole, cyl, group, label, mat, mesh, pins } from '../kit';
import { FILAMENT, PETG, boxG, exXY, exXZ, rotRectHole } from '../printed';

// Layout (mm): x forward, y up, z toward the viewer's right. Base yaw axis at the origin.
const big = SERVO.MG996R, sm = SERVO.MG90S;
const L1 = 105, L2 = 100;
const BASE_TOP = 40;                      // top face of the base housing
const YAW_TIP = BASE_TOP + big.tabT / 2 + big.tabY + 3.5 + big.spline; // base servo output tip (tabs rest on the lid)
const SH_H = 46;                          // shoulder axis height above the turntable top

function basePart() {
  const foot = new THREE.Shape(); foot.absarc(0, 0, 60, 0, Math.PI * 2, false);
  for (let k = 0; k < 4; k++) foot.holes.push(circleHole(50 * Math.cos(k * Math.PI / 2 + Math.PI / 4), 50 * Math.sin(k * Math.PI / 2 + Math.PI / 4), 2.2));
  const lid = new THREE.Shape(); lid.absarc(0, 0, 42, 0, Math.PI * 2, false);
  lid.holes.push(rotRectHole(big.L / 2 - big.off, 0, big.L + 0.8, big.W + 0.8, 0));
  // a 3 mm solid wall (a closed lathe profile), not a zero-thickness surface a slicer would drop
  const y0 = 4, y1 = BASE_TOP - 3;
  const wall = new THREE.LatheGeometry([new THREE.Vector2(45, y0), new THREE.Vector2(48, y0), new THREE.Vector2(42, y1), new THREE.Vector2(39, y1), new THREE.Vector2(45, y0)], 64);
  return mesh(mergeGeometries([exXZ(foot, 4, 0).toNonIndexed(), wall.toNonIndexed(), exXZ(lid, 3, BASE_TOP - 3).toNonIndexed()].map(g => { g.deleteAttribute('uv'); return g; })), PETG(FILAMENT.body));
}
/** Turntable: disc on the base horn + a cradle that holds the shoulder servo by its tabs. Origin = disc bottom on the yaw axis. */
function turntablePart() {
  const disc = new THREE.Shape(); disc.absarc(0, 0, 40, 0, Math.PI * 2, false);
  for (let k = 0; k < 4; k++) disc.holes.push(circleHole(10 * Math.cos(k * Math.PI / 2), 10 * Math.sin(k * Math.PI / 2), 1.3));
  // cradle: two uprights either side of the shoulder servo case (case is ±W/2 in x), joined by a tab plate at z = tabZ
  const halfW = big.W / 2 + 0.4;
  const tabZ = 18.5 - big.tabY; // tab plane (servo case spans z ∈ [−18.5, 18.5])
  const caseBot = 3 + 2, caseTop = 3 + SH_H + big.off + 0.6;
  const tabPlate = new THREE.Shape();
  tabPlate.moveTo(-halfW - 4, caseBot); tabPlate.lineTo(halfW + 4, caseBot); tabPlate.lineTo(halfW + 4, caseTop + 8); tabPlate.lineTo(-halfW - 4, caseTop + 8); tabPlate.closePath();
  tabPlate.holes.push(rotRectHole(0, (caseBot + caseTop) / 2 + 1, big.W + 0.8, caseTop - caseBot - 2, 0));
  const tp = exXY(tabPlate, 3, tabZ + big.tabT / 2, 0.3);
  const back = boxG(-halfW - 4, halfW + 4, 3, caseBot + 12, -22, -19);
  const ribs = [-1, 1].map(s => boxG(s * (halfW + 1) - 1.5, s * (halfW + 1) + 1.5, 3, caseTop, -19, tabZ + big.tabT / 2));
  return mesh(mergeGeometries([exXZ(disc, 3, 0).toNonIndexed(), tp.toNonIndexed(), back.toNonIndexed(), ...ribs.map(r => r.toNonIndexed())].map(g => { g.deleteAttribute('uv'); return g; })), PETG(FILAMENT.leg));
}
/** Upper/fore arm: flat bar (bolted to a horn at x = 0) ending in a pocket that holds the next servo by its tabs. */
function linkPart(len: number, next: typeof big, w = 26) {
  const bar = new THREE.Shape();
  bar.absarc(0, 0, w / 2, Math.PI / 2, Math.PI * 1.5, false); bar.lineTo(len - 8, -w / 2); bar.lineTo(len + 12, -w / 2); bar.lineTo(len + 12, w / 2); bar.lineTo(len - 8, w / 2); bar.lineTo(0, w / 2);
  bar.holes.push(circleHole(0, 0, 3.2), rotRectHole(len * 0.45, 0, len * 0.5, 9, 0));
  for (const a of [0, 1, 2, 3]) bar.holes.push(circleHole(7 * Math.cos(a * Math.PI / 2 + 0.4), 7 * Math.sin(a * Math.PI / 2 + 0.4), 1));
  const geos: THREE.BufferGeometry[] = [exXY(bar, 3, 0)];
  // pocket for the next servo: its case sits on the +z side, shaft on the joint axis at x = len, case extending back along −x
  const depth = next.H, tabZ = 3 + depth - next.tabY - next.tabT / 2; // walls stop under the tabs; the tabs screw down onto them
  const x0 = len - (next.L - next.off) - 1, x1 = len + next.off + 1;
  const hw = next.W / 2 + 0.5;
  geos.push(boxG(x0 - 4, x0, -hw - 3, hw + 3, 3, tabZ), boxG(x1, x1 + 4, -hw - 3, hw + 3, 3, tabZ));
  geos.push(boxG(x0 - 4, x1 + 4, -hw - 3, -hw, 3, tabZ), boxG(x0 - 4, x1 + 4, hw, hw + 3, 3, tabZ));
  return mesh(mergeGeometries(geos.map(g => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n; })), PETG(FILAMENT.leg));
}
/** Gripper plate: sits over both gears, carries the passive gear's pin and bolts to the forearm pocket. Origin = gripper servo shaft tip. */
function gripperPalm() {
  const s = new THREE.Shape();
  s.moveTo(-13, -30); s.lineTo(14, -30); s.lineTo(14, 10); s.lineTo(-13, 10); s.closePath();
  s.holes.push(circleHole(0, 0, 4), circleHole(0, -17.6, 1.6));
  // plate above the fingers (fingers ride on top of the gears), side wall down to the forearm, pin for the passive gear.
  // The wall sits at x −13…−9.6, 0.4 mm clear of the gear tips (r 9.2); it used to run through both gears.
  const g = [exXY(s, 3, 9.5, 0.3), boxG(-13, -9.6, -30, 10, -8, 9.5), new THREE.CylinderGeometry(1.5, 1.5, 15, 12).rotateX(Math.PI / 2).translate(0, -17.6, 3)];
  return mesh(mergeGeometries(g.map(x => { const n = x.index ? x.toNonIndexed() : x; if (n.attributes.uv) n.deleteAttribute('uv'); return n; })), PETG(FILAMENT.body));
}
function finger(m: 1 | -1) {
  const s = new THREE.Shape();
  // rounded pivot end around the hole (the hole used to sit on the outline's edge: unprintable)
  s.moveTo(0, -4); s.lineTo(6, -4); s.lineTo(30, -2); s.lineTo(46, 4); s.lineTo(46, 9); s.lineTo(28, 5); s.lineTo(0, 5); s.absarc(0, 0.5, 4.5, Math.PI / 2, Math.PI * 1.5, false); s.closePath();
  // 1.9 mm hole (1.6 mm after the 0.3 mm edge bevel) turns freely on the palm's 1.5 mm pin
  s.holes.push(circleHole(0, 0, 1.9));
  // 4.4 mm thick (5.0 with bevels) so it fits between the gear (top z 4) and the palm plate (from z 9.2)
  const g = exXY(s, 4.4, -2.2, 0.3);
  if (m < 0) { g.scale(1, -1, 1); const idx = g.index; if (!idx) { const p = g.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } } g.computeVertexNormals(); }
  return mesh(g, PETG(FILAMENT.leg));
}
function gear(teeth: number, r: number) {
  const s = new THREE.Shape();
  for (let k = 0; k < teeth * 2; k++) { const a = (k / (teeth * 2)) * Math.PI * 2, rr = k % 2 ? r : r + 1.6; const x = rr * Math.cos(a), y = rr * Math.sin(a); k ? s.lineTo(x, y) : s.moveTo(x, y); }
  s.closePath(); s.holes.push(circleHole(0, 0, 1.6));
  return mesh(exXY(s, 4, -2, 0), PETG(FILAMENT.leg));
}
function deckBoard() {
  const s = new THREE.Shape();
  s.moveTo(-90, -110); s.lineTo(250, -110); s.lineTo(250, 110); s.lineTo(-90, 110); s.closePath();
  for (const [x, z] of [[-80, -100], [240, -100], [-80, 100], [240, 100]]) s.holes.push(circleHole(x, z, 2.5));
  const g = exXZ(s, 6, -6, 0.6);
  return mesh(g, mat(0xc9a77c, { rough: 0.85 }));
}
function controlBox() {
  return mesh(mergeGeometries([boxG(-40, 40, 0, 2.5, -30, 30), boxG(-40, 40, 0, 32, -30, -27.5), boxG(-40, 40, 0, 32, 27.5, 30), boxG(-40, -37.5, 0, 32, -30, 30), boxG(37.5, 40, 0, 32, -30, 30)].map(g => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n; })), PETG(FILAMENT.body));
}
function controlLid() {
  const s = new THREE.Shape(); s.moveTo(-40, -30); s.lineTo(40, -30); s.lineTo(40, 30); s.lineTo(-40, 30); s.closePath();
  s.holes.push(circleHole(-20, 0, 9), circleHole(20, 0, 9), circleHole(0, -20, 3.2));
  return mesh(exXZ(s, 2.5, 0, 0.4), PETG(FILAMENT.deck));
}
function terminalBlock() {
  return pins(group('terminal', box(20, 10, 8, mat(0x2a7fd8, { rough: 0.5 }), [0, 5, 0], 0.6), cyl(1.8, 1, mat(C.silver, { metal: 0.9 }), [-5, 10.4, 0], 12), cyl(1.8, 1, mat(C.silver, { metal: 0.9 }), [5, 10.4, 0], 12)), { 'P+': [-5, 10.9, 0], 'P-': [5, 10.9, 0] });
}
function capacitor() {
  const g = pins(group('cap', cyl(5, 16, mat(0x1d2b6b, { rough: 0.4 }), [0, 8, 0], 24), cyl(4.6, 0.4, mat(C.silver, { metal: 0.8 }), [0, 16.1, 0], 24)), { '+': [-2, 1, 0], '-': [2, 1, 0] });
  const l = label('1000µF\n10V', 9, 7, { fg: '#cfd8ff', size: 2.4 }); l.rotation.set(0, 0, 0); l.position.set(0, 8, 5.05); g.add(l);
  return g;
}
function psuJack() { return pins(group('jack', box(14, 11, 9, mat(C.black), [0, 5.5, 0], 1), cyl(3.2, 4, mat(C.silver, { metal: 0.9 }), [-8, 5.5, 0], 16).rotateZ(Math.PI / 2)), { '+': [7, 8, -2], '-': [7, 8, 2] }); }

/**
 * The arm above the base servo: turntable + shoulder cradle, upper arm, elbow servo, forearm, gripper.
 * `parent` frame: yaw axis = its Y axis, `tipY` = height of the base servo's output tip. `step0` = first build step.
 */
export function armOnYaw(A: Asm, parent: THREE.Object3D, tipY: number, step0 = 3, sc = 1) {
  void sc; void step0;
  const yaw = new THREE.Group(); yaw.position.y = tipY; parent.add(yaw);
  const h0 = horn(22); A.add(yaw, 'hornRound', h0, 3, [0, 60, 0]);
  const tt = turntablePart(); tt.position.y = 1.8; A.add(yaw, 'turntable', tt, 3, [0, 90, 0]);
  // shoulder servo: shaft along +z, case hanging down (−y), tabs on the cradle
  const shY = 1.8 + 3 + SH_H;
  const ss = servo('MG996R'); orient(ss, [0, -1, 0], [0, 0, 1]); ss.position.set(0, shY, 18.5); A.add(yaw, 'mg996r', ss, 4, [0, 120, 40], 'servoShoulder');
  const shoulder = new THREE.Group(); shoulder.position.set(0, shY, 18.5 + 3.5 + big.spline); yaw.add(shoulder);
  const h1 = horn(22); h1.rotation.x = Math.PI / 2; A.add(shoulder, 'horn', h1, 5, [0, 0, 30]);
  const l1 = linkPart(L1, big); l1.position.z = 1.8; A.add(shoulder, 'upperArm', l1, 5, [0, 0, 55]);
  // elbow servo in the link pocket, case back along −x, shaft +z
  const es = servo('MG996R'); orient(es, [-1, 0, 0], [0, 0, 1]); es.position.set(L1, 0, 1.8 + 3 + big.H); A.add(shoulder, 'mg996r', es, 6, [0, 0, 110], 'servoElbow');
  const elbow = new THREE.Group(); elbow.position.set(L1, 0, 1.8 + 3 + big.H + 3.5 + big.spline); shoulder.add(elbow);
  const h2 = horn(22); h2.rotation.x = Math.PI / 2; A.add(elbow, 'horn', h2, 7, [0, 0, 30]);
  const l2 = linkPart(L2, sm, 22); l2.position.z = 1.8; A.add(elbow, 'forearm', l2, 7, [0, 0, 55]);
  // gripper: palm at the forearm tip; the gripper servo sits in the forearm pocket and drives a gear pair
  const gs = servo('MG90S'); orient(gs, [-1, 0, 0], [0, 0, 1]); gs.position.set(L2, 0, 1.8 + 3 + sm.H); A.add(elbow, 'mg90s', gs, 8, [0, 0, 80], 'servoGrip');
  const gz = 1.8 + 3 + sm.H + 3.5 + sm.spline;
  const grip = new THREE.Group(); grip.position.set(L2, 0, gz); elbow.add(grip);
  const PITCH = 17.6; // two 14T gears, pitch radius 8.8
  const pl = gripperPalm(); A.add(grip, 'palm', pl, 9, [0, 0, 45]);
  const fingers: THREE.Group[] = [];
  for (const [k, y] of [[0, 0], [1, -PITCH]] as const) {
    const fp = new THREE.Group(); fp.position.set(0, y, 0); grip.add(fp);
    const g = gear(14, 7.6); g.position.z = 2; if (k) g.rotation.z = Math.PI / 14; A.add(fp, 'gear', g, k ? 10 : 9, [0, k ? -20 : 0, 25]);
    const f = finger(k ? 1 : -1); f.position.z = 6.6; A.add(fp, 'finger', f, 10, [30, k ? -30 : 20, 0]);
    fingers.push(fp);
  }
  return { yaw, shoulder, elbow, fingers };
}

function build(): Built {
  const A = new Asm();
  const lift = new THREE.Group(); lift.position.y = 6; A.root.add(lift); // the board stands on the table
  // wooden/MDF base board with the arm on the left, controls on the right
  A.add(lift, 'board', deckBoard(), 1, [0, -40, 0]);
  const arm = new THREE.Group(); lift.add(arm);
  A.add(arm, 'base', basePart(), 1, [0, -20, 0]);
  for (let k = 0; k < 4; k++) { const s = screw(10, 4); s.position.set(50 * Math.cos(k * Math.PI / 2 + Math.PI / 4), 4, 50 * Math.sin(k * Math.PI / 2 + Math.PI / 4)); A.add(arm, 'wood', s, 1, [0, 25, 0]); }
  // base yaw servo, hanging shaft-up from its tabs on the lid
  const bs = servo('MG996R'); bs.position.set(0, BASE_TOP + big.tabT / 2 + big.tabY, 0); A.add(arm, 'mg996r', bs, 2, [0, 60, 0], 'servoBase');
  const { yaw, shoulder, elbow, fingers } = armOnYaw(A, arm, YAW_TIP, 3);
  // control box: Uno + 2 joysticks
  const cbx = 150, cbz = 30;
  const cb = controlBox(); cb.position.set(cbx, 0, cbz); A.add(lift, 'ctrlBox', cb, 11, [0, 0, 0]);
  const un = arduinoUno(); un.position.set(cbx, 6, cbz); A.add(lift, 'uno', un, 11, [0, 70, 0]);
  const sh = sensorShield(); sh.position.set(cbx, 6 + 1.6 + 11, cbz); A.add(lift, 'shield', sh, 11, [0, 100, 0]);
  for (const [x, z] of [[-20.3, 24.1], [-21.6, -24.1], [31.8, -18.9], [31.8, 9.0]] as const) { const s = standoff(3.5); s.position.set(cbx + x, 2.5, cbz + z); A.add(lift, 'standoff', s, 11, [0, 40, 0]); }
  const lid = controlLid(); lid.position.set(cbx, 32, cbz); A.add(lift, 'lid', lid, 12, [0, 130, 0]);
  for (const sx of [-1, 1]) { const j = joystick(); j.position.set(cbx + sx * 20 + 2, 32 - 1.6 - 9, cbz); A.add(lift, 'joystick', j, 12, [0, 160, 0], sx < 0 ? 'joyL' : 'joyR'); }
  // power: barrel jack, terminal, cap
  const jk = psuJack(); jk.position.set(cbx + 60, 0, -60); A.add(lift, 'jack', jk, 13, [40, 40, -20]);
  const tb = terminalBlock(); tb.position.set(cbx + 30, 0, -60); A.add(lift, 'terminal', tb, 13, [0, 50, -20]);
  const cp = capacitor(); cp.position.set(cbx + 10, 0, -60); A.add(lift, 'cap', cp, 13, [0, 60, -20]);
  const w = new THREE.Group();
  w.add(cable([[cbx + 30, 9, -60], [80, 6, -60], [30, 6, -40], [28, 20, -20]], [C.red, C.black], 1.0));
  w.add(cable([[cbx + 60, 6, -60], [cbx + 45, 4, -60], [cbx + 34, 9, -60]], [C.red, C.black], 1.0));
  w.add(jumper([cbx + 20, 20, cbz - 22], [cbx + 40, 20, -55], 0xef8a1f, 10), jumper([cbx - 10, 20, cbz - 22], [36, 22, -18], C.yellow, 30));
  A.add(lift, 'wiring', w, 14, [0, 60, 0]);

  const pose = (k: number, t: number) => {
    yaw.rotation.y = (Math.sin(t * 0.6) * 0.6) * k;
    shoulder.rotation.z = THREE.MathUtils.lerp(Math.PI / 2, 1.05 + Math.sin(t * 0.8) * 0.18, k);
    elbow.rotation.z = THREE.MathUtils.lerp(0, -1.55 + Math.sin(t * 0.8 + 1) * 0.25, k);
    const open = 0.2 + 0.2 * Math.sin(t * 1.5);
    fingers[0].rotation.z = open * k; fingers[1].rotation.z = -open * k;
  };
  let t = 0;
  pose(1, 0);
  A.root.userData.setPose = (yawR: number, shR: number, elR: number, open: number) => { yaw.rotation.y = yawR; shoulder.rotation.z = shR; elbow.rotation.z = elR; fingers[0].rotation.z = open; fingers[1].rotation.z = -open; };
  return {
    asm: A, camera: [360, 300, 420], target: [60, 90, 0],
    animate: (dt, on) => { if (on) t += dt; pose(1, t); },
    setExplode: e => pose(1 - e, t),
  };
}

const FIRMWARE = `// CircuitLab 4-DOF desktop arm: 3× MG996R + MG90S gripper, two joysticks, teach & replay
#include <Servo.h>

// joint:        base  shoulder  elbow  gripper
const int PIN[4]   = {3,    5,        6,     9};
const int MINA[4]  = {10,   15,       10,    40};   // soft limits (°): stop the links hitting the base or each other
const int MAXA[4]  = {170,  165,      170,   110};  // gripper: 40 = open, 110 = closed
float pos[4]       = {90,   90,       90,    60};
const float RATE   = 90;   // °/s at full stick deflection

// joysticks: left X = base, left Y = shoulder, right Y = elbow, right X = gripper
const int JOY[4] = {A0, A1, A3, A2};
const int BTN_REC = 7, BTN_PLAY = 8;  // joystick push buttons (SW → GND)
int centre[4];

Servo sv[4];
const int MAXPTS = 40;
int8_t path[MAXPTS][4]; int npts = 0;   // stored as (angle - 90) to fit int8

void writeAll() { for (int i = 0; i < 4; i++) sv[i].write((int)pos[i]); }

void moveTo(const float target[4], float seconds) {   // smooth, synchronised move (all joints arrive together)
  float start[4]; for (int i = 0; i < 4; i++) start[i] = pos[i];
  unsigned long t0 = millis(), T = seconds * 1000;
  while (millis() - t0 < T) {
    float k = (millis() - t0) / (float)T;
    k = k * k * (3 - 2 * k);                             // smoothstep: zero velocity at both ends
    for (int i = 0; i < 4; i++) pos[i] = start[i] + (target[i] - start[i]) * k;
    writeAll(); delay(15);
  }
  for (int i = 0; i < 4; i++) pos[i] = target[i];
  writeAll();
}

void setup() {
  Serial.begin(115200);
  pinMode(BTN_REC, INPUT_PULLUP); pinMode(BTN_PLAY, INPUT_PULLUP);
  for (int i = 0; i < 4; i++) { centre[i] = analogRead(JOY[i]); sv[i].attach(PIN[i], 500, 2500); }
  writeAll();
  Serial.println("Joysticks move the arm. REC = store pose, PLAY = replay, hold PLAY 2 s = clear");
}

void loop() {
  static unsigned long last = millis();
  float dt = (millis() - last) / 1000.0; last = millis();
  for (int i = 0; i < 4; i++) {
    int d = analogRead(JOY[i]) - centre[i];
    if (abs(d) < 40) d = 0;                              // dead-band: no creep from a noisy centre
    pos[i] = constrain(pos[i] + (d / 512.0) * RATE * dt, MINA[i], MAXA[i]);
  }
  writeAll();

  if (digitalRead(BTN_REC) == LOW && npts < MAXPTS) {
    for (int i = 0; i < 4; i++) path[npts][i] = (int8_t)(pos[i] - 90);
    npts++; Serial.print("Stored pose "); Serial.println(npts);
    while (digitalRead(BTN_REC) == LOW) delay(10);
  }
  if (digitalRead(BTN_PLAY) == LOW) {
    unsigned long t0 = millis();
    while (digitalRead(BTN_PLAY) == LOW) delay(10);
    if (millis() - t0 > 2000) { npts = 0; Serial.println("Cleared"); return; }
    Serial.println("Replaying");
    for (int p = 0; p < npts; p++) { float tgt[4]; for (int i = 0; i < 4; i++) tgt[i] = path[p][i] + 90; moveTo(tgt, 1.2); delay(250); }
  }
  delay(15);
}
`;

export const armDef: RobotDef = {
  id: 'arm', name: '4-DOF desktop robot arm', tagline: 'MG996R-driven arm with a geared gripper, twin-joystick control and teach-and-replay.',
  difficulty: 'Intermediate', time: '1–2 weekends', cost: '≈ Rs 9–12k (rough estimate, not sourced)',
  specs: [['Joints', 'base yaw, shoulder, elbow, gripper'], ['Servos', '3 × MG996R (≈ 10 kg·cm @ 6 V) + 1 × MG90S'], ['Reach', '≈ 205 mm (105 + 100)'], ['Payload', '≈ 100 g at full reach'], ['Controller', 'Arduino Uno + 2 analog joysticks'], ['Power', '6 V 5 A adapter → screw terminal, 1000 µF bulk cap'], ['Mass', '≈ 520 g arm + control box']],
  overview: [
    'A turntable on a printed base turns the whole arm. The shoulder and elbow are big MG996R servos held by their mounting tabs, each link is a flat printed bar bolted to a servo horn, and the gripper uses a small MG90S driving two meshing gears so both fingers close symmetrically.',
    { why: 'Torque at the shoulder = mass × reach. With ~200 g of forearm + gripper + payload acting ~120 mm out, the shoulder sees ≈ 2.4 kg·cm static, and several times that when accelerating. An MG90S (2 kg·cm) would stall. The MG996R (≈ 10 kg·cm) has margin. Try it in the Stage 6 torque calculator.', title: 'Why MG996R at the shoulder' },
    { why: 'Three MG996R can stall at ~2.5 A each. The Uno 5 V pin is good for ~0.5 A. A separate 6 V 5 A adapter feeds the servos directly, with grounds joined to the Uno. The 1000 µF capacitor covers current spikes when several servos start together.', title: 'Why a separate supply' },
  ],
  bom: [
    { key: 'mg996r', name: 'MG996R metal-gear servo', qty: 3, spec: '4.8–7.2 V · 9.4–11 kg·cm · stall ≈ 2.5 A', why: 'Base, shoulder, elbow: they carry the load.', mass: 55, cat: 'actuator' },
    { key: 'mg90s', name: 'MG90S micro servo', qty: 1, spec: '2 kg·cm', why: 'Gripper: light, at the end of the arm.', mass: 13.4, cat: 'actuator' },
    { key: 'hornRound', name: 'Aluminium round horn 25T (MG996R)', qty: 1, spec: '', why: 'Stiff connection to the turntable.', mass: 4, cat: 'mechanical' },
    { key: 'horn', name: 'Plastic single-arm horn', qty: 2, spec: '', why: 'Shoulder and elbow links.', mass: 1.5, cat: 'mechanical' },
    { key: 'uno', name: 'Arduino Uno R3', qty: 1, spec: '', why: 'Reads joysticks, drives 4 servos.', mass: 25, cat: 'controller' },
    { key: 'joystick', name: 'Analog joystick module (KY-023)', qty: 2, spec: '2 × 10 k pots + push switch', why: 'Rate control of all 4 joints.', mass: 8, cat: 'sensor' },
    { key: 'jack', name: 'DC barrel jack 5.5/2.1 mm + 6 V 5 A adapter', qty: 1, spec: '', why: 'Servo power.', mass: 5, cat: 'power' },
    { key: 'terminal', name: '2-way screw terminal', qty: 1, spec: '', why: 'Distribution point for servo power.', mass: 3, cat: 'power' },
    { key: 'cap', name: '1000 µF 10 V electrolytic', qty: 1, spec: 'mind the polarity', why: 'Absorbs servo start-up spikes.', mass: 3, cat: 'power' },
    { key: 'base', name: 'Base housing', qty: 1, spec: 'PETG', why: 'Holds the base servo; bolts to the board.', mass: 70, cat: 'printed', print: { material: 'PETG', infill: '25%', supports: 'none', orient: 'foot down', time: '4 h' } },
    { key: 'turntable', name: 'Turntable + shoulder cradle', qty: 1, spec: 'PETG', why: 'Rotates with the base servo; holds the shoulder servo by its tabs.', mass: 32, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'tree (cradle window)', orient: 'disc down', time: '2 h 30 m' } },
    { key: 'upperArm', name: 'Upper arm (105 mm) with elbow pocket', qty: 1, spec: 'PETG', why: 'Shoulder → elbow.', mass: 24, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'none', orient: 'bar flat', time: '1 h 40 m' } },
    { key: 'forearm', name: 'Forearm (100 mm) with gripper-servo pocket', qty: 1, spec: 'PETG', why: 'Elbow → gripper.', mass: 15, cat: 'printed', print: { material: 'PETG', infill: '35%', supports: 'none', orient: 'bar flat', time: '1 h 10 m' } },
    { key: 'palm', name: 'Gripper palm', qty: 1, spec: 'PETG', why: 'Holds the finger pivots.', mass: 9, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'none', orient: 'back down', time: '40 m' } },
    { key: 'finger', name: 'Gripper finger', qty: 2, spec: 'PETG (TPU pads optional)', why: 'Mirrored pair.', mass: 3, cat: 'printed', print: { material: 'PETG', infill: '60%', supports: 'none', orient: 'flat', time: '15 m each' } },
    { key: 'gear', name: 'Gripper gear 14T', qty: 2, spec: 'PETG', why: 'One on the servo, one on the passive finger: both fingers move together.', mass: 1, cat: 'printed', print: { material: 'PETG', infill: '100%', supports: 'none', orient: 'flat', time: '10 m each' } },
    { key: 'ctrlBox', name: 'Control box', qty: 1, spec: 'PETG', why: 'Houses the Uno.', mass: 40, cat: 'printed', print: { material: 'PETG', infill: '20%', supports: 'none', orient: 'open side up', time: '2 h 30 m' } },
    { key: 'lid', name: 'Control box lid', qty: 1, spec: 'PETG', why: 'Joystick holes.', mass: 14, cat: 'printed', print: { material: 'PETG', infill: '20%', supports: 'none', orient: 'flat', time: '50 m' } },
    { key: 'board', name: 'Base board 340 × 220 mm', qty: 1, spec: '6 mm MDF/plywood', why: 'The arm reaction torque needs a heavy, wide base.', mass: 300, cat: 'mechanical' },
    { key: 'wood', name: 'M4 × 16 wood screw', qty: 4, spec: '', why: 'Base to board.', mass: 2, cat: 'hardware' },
    { key: 'standoff', name: 'M3 standoff 3.5 mm', qty: 4, spec: '', why: 'Uno in the box.', mass: 0.5, cat: 'hardware' },
    { key: 'wiring', name: 'Servo extensions, 20 AWG power wire, Dupont jumpers', qty: 1, spec: '', why: '', mass: 20, cat: 'wiring' },
  ],
  steps: [
    { title: 'Print and centre the servos', add: [], body: ['Print all parts. Then connect each servo to the Uno and write(90) to it. Every horn goes on at 90° so the firmware\'s 90 means "middle" on every joint.'] },
    { title: 'Base on the board', add: ['board', 'base', 'wood'], body: ['Screw the base to the board, near one edge so the arm can reach over the board.'] },
    { title: 'Base servo', add: ['mg996r'], fasteners: '4 × M4 into the lid', body: ['The base servo drops shaft-up through the lid and hangs from its tabs.'] },
    { title: 'Turntable', add: ['hornRound', 'turntable'], body: ['Bolt the aluminium round horn to the turntable underside, then press it onto the base servo at 90° with the cradle facing forward. Secure with the centre screw.', { why: 'The turntable carries the whole arm\'s bending moment on one small spline. An aluminium horn and its centre screw keep it from rocking. Plastic horns strip here.', title: 'Why aluminium here' }] },
    { title: 'Shoulder servo into the cradle', add: ['mg996r'], body: ['The shoulder servo slides into the cradle window with its shaft facing out to the side, tabs screwed to the cradle plate.'] },
    { title: 'Upper arm', add: ['horn', 'upperArm'], body: ['Horn on the shoulder at 90° (arm pointing straight up), then screw the upper arm to it.'] },
    { title: 'Elbow servo', add: ['mg996r'], body: ['Elbow servo into the pocket at the top of the upper arm, shaft out to the side.'] },
    { title: 'Forearm', add: ['horn', 'forearm'], body: ['Horn at 90° (forearm horizontal), forearm screwed on.'] },
    { title: 'Gripper servo', add: ['mg90s'], body: ['MG90S in the forearm-tip pocket.'] },
    { title: 'Palm and drive gear', add: ['palm', 'gear'], body: ['Drive gear on the gripper servo spline, palm screwed to the forearm tip.'] },
    { title: 'Fingers', add: ['finger', 'gear'], body: ['One finger is fixed to the drive gear, the other carries the passive gear. Mesh them with the fingers half-open at servo 60°.'] },
    { title: 'Control box', add: ['ctrlBox', 'uno', 'standoff'], body: ['Uno on short standoffs inside the box.'] },
    { title: 'Joysticks and lid', add: ['lid', 'joystick'], body: ['Joysticks mount under the lid, sticks through the holes. Left stick = base and shoulder, right stick = elbow and gripper.'] },
    { title: 'Power distribution', add: ['jack', 'terminal', 'cap'], body: ['Jack → screw terminal → all servo red/brown wires. The capacitor goes across the terminal: **stripe (−) to ground**.', { warn: 'A reversed electrolytic can vent or burst. Check the stripe twice.' }] },
    { title: 'Wiring', add: ['wiring'], body: ['Servo signals to D3/D5/D6/D9, joysticks to A0–A3, buttons to D7/D8. **Join the adapter ground to the Uno GND.** Without a shared ground the servo signals have no reference and the servos twitch at random.'] },
    { title: 'Power up, set limits, teach', add: [], body: [{ list: ['Power the Uno over USB first, then plug in the 6 V adapter.', 'Move each joint slowly to its extremes and note where it hits something. Put those angles in MINA / MAXA.', 'Press REC at a few poses, then PLAY.'], ordered: true }] },
  ],
  wiring: [
    { from: '6 V adapter +', to: 'Terminal + → all servo V+ (red)', signal: '6 V servo', color: 'red', note: '20 AWG: up to 5 A' },
    { from: '6 V adapter −', to: 'Terminal − → all servo GND (brown) and Uno GND', signal: 'ground', color: 'black', note: 'common ground is mandatory' },
    { from: '1000 µF cap', to: 'Across the terminal, stripe to −', signal: 'bulk', color: 'blue' },
    { from: 'Uno D3 / D5 / D6 / D9', to: 'Base / shoulder / elbow / gripper signal', signal: 'servo PWM', color: 'orange' },
    { from: 'Left joystick VRx / VRy', to: 'A0 / A1', signal: 'base / shoulder rate', color: 'yellow' },
    { from: 'Right joystick VRx / VRy', to: 'A2 / A3', signal: 'gripper / elbow rate', color: 'green' },
    { from: 'Joystick SW (L / R)', to: 'D7 / D8 (INPUT_PULLUP)', signal: 'REC / PLAY', color: 'white' },
    { from: 'Uno 5V / GND', to: 'Joystick +5V / GND', signal: 'logic', color: 'orange' },
  ],
  power: [
    { table: [['Load', 'Typical', 'Peak'], ['3 × MG996R', '0.5–1.5 A', '7.5 A (all stalled)'], ['MG90S', '0.15 A', '0.7 A'], ['Uno (USB)', '50 mA', ''], ['Servo supply', '≈ 1.5 A', '5 A adapter limit']] },
    'Moving smoothly (moveTo uses a smoothstep curve) keeps the current peaks far below stall. Snapping straight to a target is what browns out supplies.',
  ],
  firmware: {
    file: 'arm.ino', code: FIRMWARE, libs: ['Servo (built in)'],
    explain: [{ list: ['**Rate control**: the stick sets the joint *speed*, not its position, so you can let go and the arm holds still. Easier than position control for precise moves.', '**Dead-band** of ±40 counts stops drift from a joystick that doesn\'t centre perfectly.', '**MINA / MAXA**: software limits keep links from hitting each other and keep servos from stalling at their end-stops.', '**moveTo()**: interpolates all joints together with a smoothstep curve, so they start and stop gently. This is the same idea as the Stage 6 trajectory lesson.'] }],
  },
  testing: [{ list: ['Twitching at rest: missing common ground, or a weak supply.', 'Shoulder sags when reaching out: over torque. Shorten the reach or move to 7.2 V servos.', 'Gripper servo hot while holding: it\'s stalled against the object. Lower the "closed" angle until it just grips.'] }],
  subsystems: [{ id: 'p-ik-arm', title: '2-link IK arm (simulator)' }, { id: 'p-teach-arm', title: 'Teach & replay on the bench' }, { id: 'p-knob-servo', title: 'Knob-controlled servo' }],
  build,
};

/**
 * The same arm parts, configured as a desk lamp: MG996R shoulder on the turntable, MG90S elbow in the upper arm's
 * pocket, SG90 "head" servo in the forearm's pocket. Returns the head group (at the SG90 shaft tip) for the shade.
 */
export function lampChain(A: Asm, parent: THREE.Object3D, tipY: number, L1x = 120, L2x = 110) {
  const sg = SERVO.SG90;
  const yaw = new THREE.Group(); yaw.position.y = tipY; parent.add(yaw);
  A.add(yaw, 'hornRound', horn(22), 3, [0, 60, 0], 'turntable.horn');
  const tt = turntablePart(); tt.position.y = 1.8; A.add(yaw, 'turntable', tt, 3, [0, 90, 0], 'turntable');
  const shY = 1.8 + 3 + SH_H;
  const ss = servo('MG996R'); orient(ss, [0, -1, 0], [0, 0, 1]); ss.position.set(0, shY, 18.5); A.add(yaw, 'mg996r', ss, 4, [0, 120, 40], 'servoShoulder');
  const shoulder = new THREE.Group(); shoulder.position.set(0, shY, 18.5 + 3.5 + big.spline); yaw.add(shoulder);
  const h1 = horn(22); h1.rotation.x = Math.PI / 2; A.add(shoulder, 'horn', h1, 5, [0, 0, 30], 'servoShoulder.horn');
  const l1 = linkPart(L1x, sm, 22); l1.position.z = 1.8; A.add(shoulder, 'arm', l1, 5, [0, 0, 55], 'upperArm');
  const es = servo('MG90S'); orient(es, [-1, 0, 0], [0, 0, 1]); es.position.set(L1x, 0, 1.8 + 3 + sm.H); A.add(shoulder, 'mg90s', es, 6, [0, 0, 80], 'servoElbow');
  const elbow = new THREE.Group(); elbow.position.set(L1x, 0, 1.8 + 3 + sm.H + 3.5 + sm.spline); shoulder.add(elbow);
  const h2 = horn(16); h2.rotation.x = Math.PI / 2; A.add(elbow, 'horn', h2, 7, [0, 0, 30], 'servoElbow.horn');
  const l2 = linkPart(L2x, sg, 18); l2.position.z = 1.8; A.add(elbow, 'arm', l2, 7, [0, 0, 55], 'foreArm');
  const hs = servo('SG90'); orient(hs, [-1, 0, 0], [0, 0, 1]); hs.position.set(L2x, 0, 1.8 + 3 + sg.H); A.add(elbow, 'sg90', hs, 8, [0, 0, 60], 'servoHead');
  const head = new THREE.Group(); head.position.set(L2x, 0, 1.8 + 3 + sg.H + 3.5 + sg.spline); elbow.add(head);
  A.add(head, 'horn', (() => { const h = horn(14); h.rotation.x = Math.PI / 2; return h; })(), 8, [0, 0, 30], 'servoHead.horn');
  return { yaw, shoulder, elbow, head };
}
