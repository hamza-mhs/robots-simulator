import * as THREE from 'three';
import { Asm, orient, type Built, type RobotDef } from '../assembly';
import { buck, esp32, hcsr04, horn, jumper, lipo2s, mpu6050, pca9685, rocker, screw, servo, standoff, ubec, SERVO } from '../components';
import { carrier, fasten, resistorFlat, capacitor, socketMesh, screwMesh } from '../mount';
import { C, box, cable, mat } from '../kit';
import { HEX, HEX_DECK_POSTS, HEX_PCA, HEX_SLOTS, HEX_STANDOFFS, hexBottomPlate, hexCoxa, hexDeck, hexFemur, hexFoot, hexHead, hexTibia, hexTopPlate } from '../printed';
import { DEFAULT_CFG, DEFAULT_GAIT, legAngles, legTargets, type GaitParams } from '../../physics/hexapodSim';

const CFG = { ...DEFAULT_CFG, frameMass: 0.38 };
const STANCE: GaitParams = { ...DEFAULT_GAIT, height: 0.06, spread: 0.05 };
const d = SERVO.MG90S;
export const LEGS = ['RF', 'RM', 'RR', 'LR', 'LM', 'LF'];
/** Two M2 self-tapping screws through a servo's mounting tabs (children of the servo, so they move with it). */
function tabScrews(A: Asm, sv: THREE.Object3D, name: string, step: number) {
  const cx = d.L / 2 - d.off;
  [-1, 1].forEach((sx, k) => { const s = screw(8, 2); s.rotation.x = Math.PI; s.position.set(cx + sx * (d.tabL / 2 - 2.6), -d.tabY - d.tabT / 2, 0); A.add(sv, 'm2screw', s, step, [0, -18, 0], `screw.${name}.${k}`); });
}
/** The small screw that locks a horn onto its spline. */
function hornScrew(A: Asm, h: THREE.Object3D, name: string, step: number, under = false) { const s = screw(4, 2); if (under) { s.rotation.x = Math.PI; s.position.set(0, -0.4, 0); } else s.position.set(0, 2.6, 0); A.add(h, 'hornScrew', s, step, [0, under ? -14 : 14, 0], `hornScrew.${name}`); }

function build(): Built {
  const A = new Asm();
  const body = new THREE.Group();
  body.name = 'body';
  A.root.add(body);
  const top = HEX.plateT + HEX.plateGap; // underside of the top plate

  // ── frame
  A.add(body, 'plateBottom', hexBottomPlate(), 1, [0, -55, 0], 'plateBottom');
  const standXY = HEX_STANDOFFS;
  standXY.forEach(([x, z], k) => { const s = standoff(HEX.plateGap); s.position.set(x, HEX.plateT, z); A.add(body, 'standoff21', s, 3, [0, 15, 0], 'standoff21.' + k); });
  const tp = hexTopPlate(); tp.position.y = top; A.add(body, 'plateTop', tp, 3, [0, 55, 0], 'plateTop');
  standXY.forEach(([x, z], k) => { const s = screwMesh(6, 'M3'); s.position.set(x, top + HEX.plateT, z); A.add(body, 'm3screw', s, 3, [0, 75, 0], 'plateScrew.' + k); });
  standXY.forEach(([x, z], k) => { const s = screwMesh(6, 'M3'); s.rotation.x = Math.PI; s.position.set(x, 0, z); A.add(body, 'm3screw', s, 1, [0, -75, 0], 'plateScrewB.' + k); });

  // ── legs
  const joints: { coxa: THREE.Group; femur: THREE.Group; tibia: THREE.Group }[] = [];
  HEX.legYaw.forEach((deg, li) => {
    const L = LEGS[li];
    const a = (deg * Math.PI) / 180;
    const root = new THREE.Group();
    root.position.set(HEX.mountR * Math.cos(a), 0, HEX.mountR * Math.sin(a));
    root.rotation.y = -a;
    body.add(root);
    // coxa servo: case stands on the bottom plate by its tabs, shaft end down through the cut-out.
    // Its lead runs inward between the plates and up through this leg's slot in the top plate.
    root.updateMatrix();
    const py = HEX.plateT + d.tabT / 2 - d.tabY;
    const rootInv = root.matrix.clone().invert();
    const toLocal = (bx: number, by: number, bz: number): [number, number, number] => {
      const v = new THREE.Vector3(bx, by, bz).applyMatrix4(rootInv); // body → root
      return [-v.x, py - v.y, v.z]; // root → servo (x and y flipped by orient below)
    };
    const [sx, sz] = HEX_SLOTS[li], ex0 = new THREE.Vector3(-(d.L - d.off + 2), py + d.H - 2.4, 0).applyMatrix4(root.matrix);
    const midIn = new THREE.Vector3(ex0.x * 0.78, ex0.y, ex0.z * 0.78);
    const route: [number, number, number][] = [
      toLocal(midIn.x, ex0.y, midIn.z),
      toLocal(sx + (midIn.x - sx) * 0.35, ex0.y, sz + (midIn.z - sz) * 0.35),
      toLocal(sx, top - 1.5, sz), toLocal(sx, top + HEX.plateT + 1, sz), toLocal(sx, top + HEX.plateT + 2.5, sz),
    ];
    const cs = servo('MG90S', route); cs.position.set(0, py, 0); orient(cs, [-1, 0, 0], [0, -1, 0]);
    A.add(root, 'mg90s', cs, 2, [0, -30, 0], `servo.${L}.coxa`); tabScrews(A, cs, `${L}.coxa`, 2);
    const tipY = py - 3.5 - d.spline;
    const coxa = new THREE.Group(); coxa.position.set(0, tipY, 0); root.add(coxa);
    const h1 = horn(16); h1.position.y = -1.8; A.add(coxa, 'horn', h1, 4, [0, -38, 0], `horn.${L}.coxa`); hornScrew(A, h1, `${L}.coxa`, 4, true);
    A.add(coxa, 'coxa', hexCoxa(), 4, [22, -52, 0], `bracket.${L}`);
    // femur servo, shaft along +z (tangent), body hanging down
    const fs = servo('MG90S'); fs.position.set(HEX.coxa, -12, -(3.5 + d.spline)); orient(fs, [0, -1, 0], [0, 0, 1]);
    A.add(coxa, 'mg90s', fs, 5, [42, -52, -30], `servo.${L}.femur`); tabScrews(A, fs, `${L}.femur`, 5);
    const femur = new THREE.Group(); femur.position.set(HEX.coxa, -12, 0); coxa.add(femur);
    const h2 = horn(16); h2.rotation.x = Math.PI / 2; h2.position.z = 1.8; A.add(femur, 'horn', h2, 6, [40, -52, 18], `horn.${L}.femur`); hornScrew(A, h2, `${L}.femur`, 6);
    A.add(femur, 'femur', hexFemur(), 6, [55, -52, 30], `femurBar.${L}`);
    const h3 = horn(16); h3.rotation.x = Math.PI / 2; h3.position.set(HEX.femur, 0, 6.6); A.add(femur, 'horn', h3, 7, [70, -52, 42], `horn.${L}.tibia`);
    const tibia = new THREE.Group(); tibia.position.set(HEX.femur, 0, 0); femur.add(tibia);
    const ts = servo('MG90S'); ts.position.set(0, 0, 6.6 + 3.5 + d.spline); orient(ts, [1, 0, 0], [0, 0, -1]);
    A.add(tibia, 'mg90s', ts, 7, [75, -52, 62], `servo.${L}.tibia`); tabScrews(A, ts, `${L}.tibia`, 7);
    A.add(tibia, 'tibia', hexTibia(), 8, [100, -52, 62], `tibia.${L}`);
    const ft = hexFoot(); ft.position.set(HEX.tibia, 0, 23); ft.userData.fit = true; /* TPU boot pressed over the blade tip */ A.add(tibia, 'foot', ft, 8, [128, -52, 62], `foot.${L}`);
    joints.push({ coxa, femur, tibia });
  });

  // ── servo boards on the top plate: M2.5 nylon standoffs, screws from under the top plate
  const yTop = top + HEX.plateT;
  const pA = pca9685('0x40 · RIGHT'); pA.position.set(HEX_PCA[0][0], yTop + 5, HEX_PCA[0][1]); pA.rotation.y = Math.PI; A.add(body, 'pca9685', pA, 9, [0, 110, -10], 'pcaA');
  const pB = pca9685('0x41 · LEFT'); pB.position.set(HEX_PCA[1][0], yTop + 5, HEX_PCA[1][1]); A.add(body, 'pca9685', pB, 9, [0, 110, 10], 'pcaB');
  // the servo leads' Dupont plugs on channels 0–2, 4–6, 8–10 (3-pin housings across the GND / V+ / PWM rows, ~14 mm tall)
  for (const pc of [pA, pB]) for (const ch of [0, 1, 2, 4, 5, 6, 8, 9, 10]) { const b = Math.floor(ch / 4), k = ch % 4; const pl = box(2.5, 14, 7.6, mat(0x151515, { rough: 0.6 }), [-21 + b * 13.5 + (k - 1.5) * 2.54, 1.6 + 0.6 + 7, 4.5 + 2.54], 0.2); pl.userData.noPhys = false; pc.add(pl); }
  fasten(A, body, pA, 9, { h: 5, size: 'M2.5', nylon: true, under: HEX.plateT, ex: [0, 110, -10], name: 'pcaA' });
  fasten(A, body, pB, 9, { h: 5, size: 'M2.5', nylon: true, under: HEX.plateT, ex: [0, 110, 10], name: 'pcaB' });
  // UBEC: taped + zip-tied under the bottom plate beside the battery (it runs warm; it gets air there)
  const ub = ubec('UBEC 6V 5A'); ub.position.set(0, -4.5, -33); A.add(body, 'ubec', ub, 10, [0, -100, -20], 'ubec');
  // 5 V buck: on the top plate, rear left, on double-sided foam tape
  const bk = buck(); bk.position.set(-33, yTop + 1, 40); bk.rotation.y = Math.PI / 2; A.add(body, 'buck', bk, 10, [-30, 100, 20], 'buck');
  A.add(body, 'foamTape', box(17, 1, 22, mat(0x3a3a3a, { rough: 0.95 }), [-33, yTop + 0.5, 40]), 10, [-30, 90, 20], 'buck.tape');
  // switch: snaps into its cut-out at the back of the top plate
  const rk = rocker(); rk.position.set(-56, yTop, 0); rk.rotation.y = Math.PI / 2; A.add(body, 'rocker', rk, 10, [-50, 95, 0], 'rocker');

  // ── deck: ESP32 + IMU plugged into sockets on a perfboard (it also carries the echo divider and a bulk capacitor)
  const deckY = yTop + 20;
  HEX_DECK_POSTS.forEach(([x, z], k) => { const s = standoff(20); s.position.set(x, yTop, z); A.add(body, 'standoff20', s, 11, [0, 140, 0], 'standoff20.' + k); });
  const dk = hexDeck(); dk.position.y = deckY; A.add(body, 'deck', dk, 11, [0, 165, 0], 'deck');
  HEX_DECK_POSTS.forEach(([x, z], k) => { const sc = screwMesh(6, 'M3'); sc.position.set(x, deckY + 2.4, z); A.add(body, 'm3screw', sc, 11, [0, 190, 0], 'deck.screw' + k); });
  const e = esp32(); e.position.set(-14, 0, -3); A.add(body, 'esp32', e, 11, [0, 205, 0], 'esp32');
  const cr = carrier(A, body, e, deckY + 2.4, 11, { size: [88.9, 43.18], offset: [-7, -3], stand: 6, ex: [0, 185, 0], name: 'esp32' });
  // the IMU in its own 8-pin socket on the same carrier, flat, near the centre of mass
  const im = mpu6050(); im.position.set(26, e.position.y, -3); A.add(body, 'mpu6050', im, 11, [20, 200, 0], 'mpu');
  const ms = socketMesh(8); ms.position.set(33, 1.6, 3.5); A.add(cr.group, 'socket', ms, 11, [20, 160, 0], 'mpu.socket');
  // echo divider (1 k + 2 k) and a 470 µF bulk cap on the logic rail, soldered on the carrier
  const r1 = resistorFlat(1000); r1.rotation.y = Math.PI / 2; A.add(cr.group, 'resistor', cr.place(r1, 30, -13), 11, [0, 170, 0], 'esp32.r1k');
  const r2 = resistorFlat(2000); r2.rotation.y = Math.PI / 2; A.add(cr.group, 'resistor', cr.place(r2, 36, -13), 11, [0, 170, 0], 'esp32.r2k');
  const c1 = capacitor(470, 10); A.add(cr.group, 'cap', cr.place(c1, -38, 14), 11, [0, 175, 0], 'esp32.cLogic');

  // ── sensor head: HC-SR04 screwed flat against the bracket's upright, transducers forward, pins down
  const hd = hexHead(); hd.position.set(60, yTop, 0); A.add(body, 'head', hd, 12, [70, 90, 0], 'head');
  const so = hcsr04(); orient(so, [0, 0, 1], [1, 0, 0]);
  so.position.set(60, yTop + 22, 0); A.add(body, 'hcsr04', so, 12, [95, 90, 0], 'sonar');
  fasten(A, body, so, 12, { h: 3, size: 'M2', nylon: true, under: 3, ex: [95, 90, 0], name: 'sonar' });

  // ── battery under the body, held by a velcro strap that goes through the two slots in the bottom plate
  const lp = lipo2s('2S 7.4V 1500mAh 25C'); lp.position.set(-2, -9, 0); A.add(body, 'lipo', lp, 13, [0, -120, 0], 'lipo');
  const strap = new THREE.Group(); const sm = mat(C.black, { rough: 0.9 });
  strap.add(box(20, 1.2, 37.4, sm, [0, -18.6, 0]), box(20, 22.4, 1.2, sm, [0, -7.4, -18.1]), box(20, 22.4, 1.2, sm, [0, -7.4, 18.1]), box(20, 1.2, 37.4, sm, [0, HEX.plateT + 0.6, 0]));
  strap.position.set(-2, 0, 0); A.add(body, 'strap', strap, 13, [0, -150, 0], 'strap');

  // ── wiring
  const wires = new THREE.Group();
  wires.add(jumper([-14 + 18, deckY + 2, -12.7], [12 + 29, yTop + 7, -16 - 1], C.yellow, 18), jumper([-14 + 15.5, deckY + 2, -12.7], [12 + 29, yTop + 7, -16 + 1.5], 0x2c6bd1, 18));
  wires.add(jumper([-14 + 18, deckY + 2, 12.7], [12 - 29, yTop + 7, 16], C.yellow, 14), jumper([26, deckY + 5, 6.5], [-14 + 13, deckY + 2, 12.7], 0x2c6bd1, 8));
  wires.add(cable([[-38, yTop + 4.5, -48], [-20, yTop + 12, -40], [12, yTop + 18, -24], [12, yTop + 15, -26]], [C.red, C.black], 0.9));
  wires.add(cable([[-38, yTop + 4.5, -4], [-34, yTop + 10, 10], [12, yTop + 18, 8], [12, yTop + 15, 7.6]], [C.red, C.black], 0.9));
  A.add(body, 'wiring', wires, 14, [0, 60, 0], 'wiring');

  // ── pose + animation
  const pose = (explode: number, phase: number, walking: boolean) => {
    const { angles } = legTargets(CFG, { ...STANCE, walking }, phase);
    angles.forEach((ang, i) => {
      const k = 1 - explode;
      joints[i].coxa.rotation.y = -ang[0] * k;
      joints[i].femur.rotation.z = ang[1] * k;
      joints[i].tibia.rotation.z = ang[2] * k;
    });
  };
  pose(0, 0, false);
  // stand on the ground: lowest foot at y = 0
  A.root.updateMatrixWorld(true);
  let minY = Infinity;
  A.parts.filter(p => p.key === 'foot').forEach(p => { const v = new THREE.Vector3(); p.obj.getWorldPosition(v); minY = Math.min(minY, v.y); });
  body.position.y = -minY + 6;
  const standY = body.position.y;
  let phase = 0, explodeNow = 0;
  // ── body IK with the feet planted. The IK frame's origin is the femur pivot height (mm, body frame).
  const IK_Y = HEX.plateT + d.tabT / 2 - d.tabY - 3.5 - d.spline - 12;
  const feet0 = legTargets(CFG, { ...STANCE, walking: false }, 0).feet;
  // The IK works on each leg's plane, but the real foot sits 23 mm off that plane (along the knee axis), so when the body
  // rolls or pitches the foot would drift ~2 mm. A few forward-kinematics passes on the actual 3D model correct the targets.
  const footObjs = A.parts.filter(p => p.key === 'foot').map(p => p.obj);
  const fk = () => { A.root.updateMatrixWorld(true); return footObjs.map(o => A.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()))); };
  let footRef: THREE.Vector3[] | null = null;
  const solveAll = (t: THREE.Vector3, q: THREE.Quaternion, targets: [number, number, number][]) => {
    let ok = true;
    targets.forEach((g, i) => {
      const w = new THREE.Vector3(g[0] * 1000, g[1] * 1000 + IK_Y, g[2] * 1000).sub(t).applyQuaternion(q);
      const [c, a1, a2, r] = legAngles(CFG, i, [w.x / 1000, (w.y - IK_Y) / 1000, w.z / 1000]);
      if (!r) ok = false;
      joints[i].coxa.rotation.y = -c; joints[i].femur.rotation.z = a1; joints[i].tibia.rotation.z = a2;
    });
    return ok;
  };
  const bodyPose = (t: THREE.Vector3, e: THREE.Euler, air: ([number, number, number] | null)[] = []) => {
    if (!footRef) { body.position.set(0, standY, 0); body.rotation.set(0, 0, 0); solveAll(new THREE.Vector3(), new THREE.Quaternion(), feet0); footRef = fk(); }
    const q = new THREE.Quaternion().setFromEuler(e).invert();
    body.position.set(t.x, standY + t.y, t.z); body.rotation.copy(e);
    // desired foot positions (root frame, mm): planted = where it stood; lifted = that plus the requested offset
    const want = footRef.map((r, i) => air[i] ? r.clone().add(new THREE.Vector3(air[i]![0] - feet0[i][0], air[i]![1] - feet0[i][1], air[i]![2] - feet0[i][2]).multiplyScalar(1000)) : r);
    const targets = feet0.map(f => [...f] as [number, number, number]);
    air.forEach((g, i) => { if (g) targets[i] = [...g]; });
    let ok = solveAll(t, q, targets);
    for (let it = 0; it < 3; it++) {
      const got = fk();
      targets.forEach((g, i) => { const d = want[i].clone().sub(got[i]); g[0] += d.x / 1000; g[1] += d.y / 1000; g[2] += d.z / 1000; });
      ok = solveAll(t, q, targets);
    }
    return ok;
  };
  return {
    asm: A,
    camera: [260, 190, 300],
    target: [0, 40, 0],
    animate: (dt, on) => {
      if (on) phase = (((phase + dt / 1.1) % 1) + 1) % 1; // dt < 0 walks the gait backwards
      pose(explodeNow, phase, on);
    },
    setExplode: (t: number) => { explodeNow = t; pose(t, phase, false); },
    rig: { body, joints, standY, bodyPose, feet0 },
  };
}

const FIRMWARE = `// CircuitLab Hexapod: ESP32 + 2× PCA9685 + 18× MG90S
// Libraries: Adafruit PWM Servo Driver Library (Library Manager), Wire (built in)
// Board: "ESP32 Dev Module"
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>

Adafruit_PWMServoDriver pwmR(0x40);   // right legs: RF, RM, RR
Adafruit_PWMServoDriver pwmL(0x41);   // left legs:  LR, LM, LF  (A0 jumper bridged)

// ── geometry (mm): must match the printed parts ──
const float MOUNT_R = 60, COXA = 30, FEMUR = 50, TIBIA = 75;
const float LEG_YAW[6] = {45, 90, 135, -135, -90, -45};   // RF RM RR LR LM LF  (x forward, z right)

// ── wiring: which board/channel drives each joint (coxa, femur, tibia) ──
const uint8_t BOARD[6]  = {0, 0, 0, 1, 1, 1};
const uint8_t CH[6][3]  = {{0,1,2}, {4,5,6}, {8,9,10}, {0,1,2}, {4,5,6}, {8,9,10}};

// ── calibration: fill these in during the calibration step ──
int16_t OFFSET[6][3]    = {{0,0,0},{0,0,0},{0,0,0},{0,0,0},{0,0,0},{0,0,0}};  // µs trim
const int8_t DIR[6][3]  = {{1,1,1},{1,1,1},{1,1,1},{1,-1,-1},{1,-1,-1},{1,-1,-1}};  // left side is mirrored

// ── gait ──
float bodyHeight = 60, footSpread = 50, stride = 35, lift = 25, cycleMs = 1100, turnDeg = 0;
bool walking = false;
float phase = 0;

// ── sensors ──
const int TRIG = 18, ECHO = 19;   // ECHO through a 1k/2k divider (5 V → 3.3 V)
const uint8_t MPU = 0x68;

void writeServo(int leg, int joint, float deg) {
  float us = 1500 + OFFSET[leg][joint] + DIR[leg][joint] * deg * (1000.0 / 90.0);  // ≈11.1 µs per degree
  us = constrain(us, 600, 2400);
  Adafruit_PWMServoDriver &b = BOARD[leg] ? pwmL : pwmR;
  b.writeMicroseconds(CH[leg][joint], (uint16_t)us);
}

// Inverse kinematics for one leg. Foot target in the LEG frame:
// x = outward from the coxa axis, y = sideways (tangent), z = up. Returns false if out of reach.
bool legIK(int leg, float x, float y, float z) {
  float coxa = atan2(y, x);
  float r = sqrt(x * x + y * y) - COXA;
  float c2 = (r * r + z * z - FEMUR * FEMUR - TIBIA * TIBIA) / (2 * FEMUR * TIBIA);
  if (c2 < -1 || c2 > 1) return false;
  float t2 = -acos(c2);                                              // knee (always bent up)
  float t1 = atan2(z, r) - atan2(TIBIA * sin(t2), FEMUR + TIBIA * cos(t2));
  writeServo(leg, 0, degrees(coxa));
  writeServo(leg, 1, degrees(t1));
  writeServo(leg, 2, degrees(t2) + 90);   // tibia horn fitted with the knee at 90° = 1500 µs
  return true;
}

// Tripod gait: legs 0,2,4 and 1,3,5 alternate. Feet planned in the BODY frame, then IK.
void gaitStep() {
  for (int leg = 0; leg < 6; leg++) {
    float ph = fmod(phase + (leg % 2 ? 0.5 : 0.0), 1.0);
    float s = 0, up = 0;
    if (walking) {
      if (ph < 0.5) s = 0.5 - ph / 0.5;                                   // stance: push back
      else { float u = (ph - 0.5) / 0.5; s = -0.5 + u; up = sin(PI * u) * lift; }  // swing
    }
    float a = radians(LEG_YAW[leg]);
    float reach = MOUNT_R + COXA + footSpread;
    float bx = reach * cos(a) + s * (stride - sin(a) * reach * radians(turnDeg));
    float bz = reach * sin(a) + s * (cos(a) * reach * radians(turnDeg));
    float dx = bx - MOUNT_R * cos(a), dz = bz - MOUNT_R * sin(a);       // relative to the coxa axis
    float lx =  dx * cos(a) + dz * sin(a);                               // rotate into the leg frame
    float ly = -dx * sin(a) + dz * cos(a);
    legIK(leg, lx, ly, -bodyHeight + up);
  }
}

float readCm() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 25000);
  return us == 0 ? 999 : us * 0.0343 / 2;
}

float tiltDeg() {   // angle between "up" and gravity, from the MPU-6050 accelerometer
  Wire.beginTransmission(MPU); Wire.write(0x3B); Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)6);
  int16_t ax = Wire.read() << 8 | Wire.read();
  int16_t ay = Wire.read() << 8 | Wire.read();
  int16_t az = Wire.read() << 8 | Wire.read();
  float n = sqrt((float)ax * ax + (float)ay * ay + (float)az * az);
  return n > 0 ? degrees(acos(az / n)) : 0;
}

void handleSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == 'w') { walking = true;  turnDeg = 0; }
    if (c == 'a') { walking = true;  turnDeg = 8; }
    if (c == 'd') { walking = true;  turnDeg = -8; }
    if (c == 's') walking = false;
    if (c == '+') bodyHeight = min(bodyHeight + 5, 85.0f);
    if (c == '-') bodyHeight = max(bodyHeight - 5, 35.0f);
  }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);                    // SDA, SCL
  for (auto *b : {&pwmR, &pwmL}) { b->begin(); b->setOscillatorFrequency(27000000); b->setPWMFreq(50); }
  Wire.beginTransmission(MPU); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();   // wake IMU
  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);
  // stand up slowly from a crouch: limits the current spike from 18 servos moving at once
  for (float h = 25; h <= bodyHeight; h += 1) { float keep = bodyHeight; bodyHeight = h; gaitStep(); bodyHeight = keep; delay(25); }
  Serial.println("Ready: w = walk, a/d = turn, s = stop, +/- = height");
}

void loop() {
  handleSerial();
  static unsigned long last = 0, lastPing = 0;
  unsigned long now = millis();
  if (now - last < 20) return;          // 50 Hz control loop, matches the servo frame rate
  if (walking) phase = fmod(phase + (now - last) / cycleMs, 1.0);
  last = now;
  if (now - lastPing > 120) {
    lastPing = now;
    if (walking && readCm() < 15) { walking = false; Serial.println("Obstacle: stop"); }
    if (tiltDeg() > 35) { walking = false; Serial.println("Tipped: stop"); }
  }
  gaitStep();
}
`;

export const hexapodDef: RobotDef = {
  id: 'hexapod', name: '18-servo hexapod', tagline: 'An ESP32 walking robot with 3-DOF legs, IK and a tripod gait, an IMU for tip detection and ultrasonic "eyes".',
  difficulty: 'Advanced', time: '2–3 weekends', cost: '≈ Rs 18–22k (rough estimate, not sourced; servos are most of it)',
  specs: [['Legs × joints', '6 × 3 = 18 DOF'], ['Servos', '18 × MG90S (2.0 kg·cm @ 4.8 V)'], ['Controller', 'ESP32 (240 MHz, Wi-Fi/BLE)'], ['Servo drivers', '2 × PCA9685 (I²C 0x40, 0x41)'], ['Power', '2S LiPo 1500 mAh → 6 V 5 A UBEC (servos) + 5 V buck (logic)'], ['Sensors', 'MPU-6050 IMU, HC-SR04 ultrasonic'], ['Leg lengths', 'coxa 30 · femur 50 · tibia 75 mm'], ['Total mass', '≈ 620 g'], ['Footprint (standing)', '≈ 330 × 300 mm'], ['Runtime', '≈ 25–35 min walking']],
  overview: [
    'Six identical legs on a two-plate body. Each leg is a **coxa** (hip yaw), **femur** (thigh lift) and **tibia** (knee) joint, each one an MG90S servo. The ESP32 runs inverse kinematics 50 times a second and sends 18 pulse widths over I²C to two PCA9685 boards, which generate the actual servo signals.',
    { why: 'An Uno has only 6 hardware PWM pins and 2 KB RAM. The ESP32 has floating-point hardware for the IK maths, Wi-Fi/Bluetooth for remote control, and runs at 240 MHz. The PCA9685 offloads all 18 pulse trains, so timing never jitters while the CPU does maths.', title: 'Why ESP32 + PCA9685' },
    { why: 'MG90S has metal gears that survive the shock loads of walking, at 13.4 g. The physics lab and torque calculator show they carry this frame at ~40–60% of stall at 60 mm body height, which is acceptable. MG996R would be overkill (55 g each, +750 g in total) and would need a bigger battery and power system.', title: 'Why MG90S' },
    { why: 'Servos are noisy, spiky loads: 18 of them can pull 5+ A in bursts. Running the ESP32 from that same rail would reset it on every stumble. The UBEC feeds only the servo V+ rail. A separate small buck converter feeds the ESP32, sensors and the PCA9685 logic. Every ground is joined.', title: 'Why two regulators' },
  ],
  bom: [
    { key: 'mg90s', name: 'MG90S metal-gear micro servo', qty: 18, spec: '4.8–6 V · 2.0–2.2 kg·cm · 0.1 s/60° · stall ≈ 0.7 A', why: 'Metal gears survive walking impacts; light enough for 18 of them.', mass: 13.4, cat: 'actuator' },
    { key: 'horn', name: 'Single-arm servo horn (in servo bag)', qty: 18, spec: '25T spline, 16 mm arm', why: 'Connects each servo output to the next link.', mass: 0.6, cat: 'mechanical' },
    { key: 'pca9685', name: 'PCA9685 16-ch 12-bit PWM driver', qty: 2, spec: 'I²C, 0x40 / 0x41, 2.3–5.5 V logic, V+ servo terminal', why: '18 jitter-free servo channels from 2 pins.', mass: 9, cat: 'controller' },
    { key: 'esp32', name: 'ESP32 DevKit V1 (30-pin)', qty: 1, spec: 'dual-core 240 MHz, FPU, Wi-Fi, BLE, 3.3 V I/O', why: 'Fast float maths for IK; wireless control.', mass: 10, cat: 'controller' },
    { key: 'mpu6050', name: 'GY-521 MPU-6050 IMU', qty: 1, spec: '3-axis accel + gyro, I²C 0x68', why: 'Detects tipping; later: body levelling.', mass: 2, cat: 'sensor' },
    { key: 'hcsr04', name: 'HC-SR04 ultrasonic sensor', qty: 1, spec: '2–400 cm, 5 V, 15° cone', why: 'Stops before walking into things.', mass: 9, cat: 'sensor' },
    { key: 'lipo', name: '2S LiPo 1500 mAh 25C', qty: 1, spec: '7.4 V nominal, 37 A max, XT60', why: 'High current for 18 servos at low mass.', mass: 85, cat: 'power' },
    { key: 'ubec', name: 'UBEC 6 V 5 A (switching)', qty: 1, spec: '2–6S in, 5/6 V out, 5 A continuous / 7.5 A peak', why: 'Servo rail only. Switching, so it stays cool.', mass: 15, cat: 'power' },
    { key: 'buck', name: 'MP1584 mini buck (set to 5.0 V)', qty: 1, spec: '4.5–28 V in, 3 A', why: 'Clean logic rail for ESP32 + sensors.', mass: 3, cat: 'power' },
    { key: 'rocker', name: 'Rocker switch 6 A', qty: 1, spec: 'KCD1, 21 × 15 mm', why: 'Main power cut-off.', mass: 3, cat: 'power' },
    { key: 'plateBottom', name: 'Body bottom plate', qty: 1, spec: 'PETG · 3 mm · servo cut-outs', why: 'Carries the 6 coxa servos.', mass: 34, cat: 'printed', print: { material: 'PETG', infill: '30% gyroid', supports: 'none', orient: 'flat', time: '1 h 50 m' } },
    { key: 'plateTop', name: 'Body top plate', qty: 1, spec: 'PETG · 3 mm', why: 'Closes the servo box; mounts the drivers.', mass: 32, cat: 'printed', print: { material: 'PETG', infill: '30% gyroid', supports: 'none', orient: 'flat', time: '1 h 40 m' } },
    { key: 'deck', name: 'Electronics deck', qty: 1, spec: 'PETG · 2.4 mm', why: 'Keeps the ESP32 and IMU away from servo wiring noise.', mass: 12, cat: 'printed', print: { material: 'PETG', infill: '20%', supports: 'none', orient: 'flat', time: '35 m' } },
    { key: 'coxa', name: 'Coxa bracket', qty: 6, spec: 'PETG · horn plate + femur servo cradle', why: 'Turns hip yaw into a mount for the femur servo.', mass: 6, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'none (print tab plate down)', orient: 'tab plate on bed', time: '25 m each' } },
    { key: 'femur', name: 'Femur bar', qty: 6, spec: 'PETG · 50 mm horn-to-horn, ribbed', why: 'Joins femur horn to tibia horn; ribs add stiffness.', mass: 5, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'none', orient: 'flat (ribs up)', time: '20 m each' } },
    { key: 'tibia', name: 'Tibia with servo sleeve', qty: 6, spec: 'PETG · 75 mm to the foot', why: 'Holds the tibia servo and carries the foot.', mass: 7, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'tree, under the sleeve', orient: 'blade flat', time: '35 m each' } },
    { key: 'foot', name: 'Foot tip', qty: 6, spec: 'TPU 95A', why: 'Grip on smooth floors; absorbs impacts.', mass: 1, cat: 'printed', print: { material: 'TPU 95A', infill: '100%', supports: 'none', orient: 'any', time: '8 m each' } },
    { key: 'head', name: 'Sensor head bracket', qty: 1, spec: 'PETG', why: 'Holds the HC-SR04 upright at the front.', mass: 5, cat: 'printed', print: { material: 'PETG', infill: '30%', supports: 'none', orient: 'base on bed', time: '20 m' } },
    { key: 'standoff21', name: 'M3 × 21 mm brass standoff', qty: 6, spec: 'F-F', why: 'Sets the gap between body plates to fit the servo case.', mass: 1.5, cat: 'hardware' },
    { key: 'standoff20', name: 'M3 × 20 mm brass standoff', qty: 4, spec: 'F-F', why: 'Raises the electronics deck.', mass: 1.4, cat: 'hardware' },
    { key: 'nylon5', name: 'M2.5 × 5 mm nylon spacer', qty: 8, spec: 'insulating', why: 'Lifts PCA9685 boards off the plate.', mass: 0.2, cat: 'hardware' },
    { key: 'm3screw', name: 'M3 × 6 button-head screw', qty: 20, spec: 'A2 stainless', why: 'Plates, deck.', mass: 0.8, cat: 'hardware' },
    { key: 'strap', name: 'Battery velcro strap 20 mm', qty: 1, spec: 'with rubber pad', why: 'Battery swappable without tools.', mass: 4, cat: 'hardware' },
    { key: 'wiring', name: 'Wiring: Dupont jumpers, 22 AWG silicone, XT60 pigtail, 6 × 15 cm servo extensions, 1 k + 2 k resistors', qty: 1, spec: '', why: 'I²C bus, power distribution, ECHO level divider.', mass: 30, cat: 'wiring' },
  ],
  steps: [
    { title: 'Print the parts and prepare the servos', add: [], tools: ['3D printer', 'side cutters'], body: [
      'Print every part in the BOM marked "printed" (settings are in the BOM table). PETG over PLA: PLA creeps under constant load and softens around 55 °C, and a walking robot is under constant load.',
      { warn: 'Before ANY horn goes on: power each servo from the PCA9685 at **1500 µs** (the firmware\'s neutral). Every joint is assembled at its neutral angle. Skip this and each leg ends up with a different zero, and calibration becomes guesswork.' },
    ] },
    { title: 'Bottom plate', add: ['plateBottom'], body: ['The bottom plate is the chassis: everything else hangs off it. The cut-outs are 0.3 mm oversize per side for FDM shrinkage.'] },
    { title: 'Mount the six coxa servos in the bottom plate', add: ['mg90s'], tools: ['M2 screws (servo bag)', 'small Phillips'], body: ['Drop each servo shaft-down through its cut-out so the tabs rest on the plate, and screw the tabs down. Point the cables toward the centre slot.'], fasteners: '12 × M2 self-tappers' },
    { title: 'Standoffs and top plate', add: ['standoff21', 'plateTop', 'm3screw'], fasteners: '6 × M3×21 standoffs, 12 × M3×6', body: ['Six 21 mm standoffs give exactly the servo case height. The top plate traps the servo tops so they can\'t rock under load.'] },
    { title: 'Coxa horns and brackets', add: ['horn', 'coxa'], body: ['With each coxa servo at 1500 µs, press a horn on pointing straight outward (along the leg direction) and screw the coxa bracket to it.', { why: 'A micro-servo spline has about 20 teeth (count yours), so a horn can only sit in steps of roughly 18°. Get it as close as possible to straight out. The remaining error is trimmed in software (OFFSET table).', title: 'Why it won\'t be perfect' }] },
    { title: 'Femur servos into the brackets', add: ['mg90s'], body: ['Femur servos sit sideways in the bracket\'s tab plate, shaft pointing outward along the tangent. Two M2 screws through the tabs.'] },
    { title: 'Femur bars', add: ['horn', 'femur'], body: ['At 1500 µs, fit the femur horn horizontal, then screw the femur bar to it. The ribs face away from the body.'] },
    { title: 'Tibia servos', add: ['horn', 'mg90s'], body: ['The tibia servo hangs from the far end of the femur bar by its horn: horn screwed to the bar, servo case free to rotate with the tibia.'] },
    { title: 'Tibias and feet', add: ['tibia', 'foot'], body: ['Slide each tibia sleeve over its servo and screw through the tab ledge. Glue or press-fit the TPU feet. At 1500 µs the tibia should be at 90° to the femur.'] },
    { title: 'Servo drivers', add: ['pca9685', 'nylon5'], body: ['Two PCA9685 boards on nylon spacers. **Bridge the A0 solder jumper on the LEFT board** so it answers at 0x41. Two boards at the same address fight on the bus and neither works.', 'Right legs (RF, RM, RR) → board 0x40 channels 0-1-2, 4-5-6, 8-9-10. Left legs → board 0x41, same channels. The gaps (3, 7, 11) keep each leg\'s three plugs in their own block.'] },
    { title: 'Power: UBEC, buck, switch', add: ['ubec', 'buck', 'rocker'], body: ['Battery → XT60 → switch → both regulators in parallel. Before connecting anything else, **set the buck to 5.0 V** with a multimeter. They often ship at 12 V+, which would destroy the ESP32.', { why: 'Measuring a regulator\'s output before connecting the load is the cheapest insurance in electronics. It\'s the same "measure first" habit as Stage 1.', title: 'Measure first' }] },
    { title: 'Electronics deck: ESP32 and IMU', add: ['standoff20', 'deck', 'esp32', 'mpu6050'], body: ['The deck lifts the brain away from the servo power wiring (less noise). The IMU sits near the centre of mass, flat, with its X axis forward.'] },
    { title: 'Sensor head', add: ['head', 'hcsr04'], body: ['HC-SR04 faces forward. Its ECHO output is 5 V: it **must** go through the 1 k / 2 k divider to GPIO19. The ESP32 is a 3.3 V part.'] },
    { title: 'Battery', add: ['lipo', 'strap'], body: ['Under the body, centred, strapped. A low centre of mass makes the tripod gait more stable.', { warn: 'Use a LiPo alarm/buzzer on the balance lead. Never discharge below 3.3 V/cell, never charge unattended.' }] },
    { title: 'Wiring', add: ['wiring'], body: ['I²C: ESP32 GPIO21 (SDA) and GPIO22 (SCL) daisy-chain to both PCA9685s and the MPU-6050. Servo power: UBEC out → PCA9685 V+ terminal on each board. See the Wiring tab for every connection.'] },
    { title: 'First power-up and calibration', add: [], body: [
      { list: ['Battery in, switch ON, servos NOT yet plugged in: check 6.0 V on the PCA V+ terminals and 5.0 V on the ESP32 VIN.', 'Upload the firmware. Serial monitor at 115200: "Ready".', 'Plug in one leg at a time. If a joint moves the wrong way, flip its DIR entry. If it\'s a few degrees off at neutral, adjust OFFSET (≈11 µs per degree).', 'Send **w** to walk, **a / d** to turn, **s** to stop.'], ordered: true },
    ] },
  ],
  wiring: [
    { from: 'LiPo + (XT60)', to: 'Rocker switch → UBEC IN+ and buck IN+', signal: '7.4 V raw', color: 'red', note: 'size wire for current and length' },
    { from: 'LiPo −', to: 'UBEC IN−, buck IN−, all GNDs', signal: 'ground', color: 'black', note: 'one common ground' },
    { from: 'UBEC OUT 6 V', to: 'PCA9685 #1 and #2 V+ terminals', signal: 'servo power', color: 'red', note: 'up to 5 A: keep it short and thick' },
    { from: 'Buck OUT 5.0 V', to: 'ESP32 VIN, HC-SR04 VCC', signal: 'logic power', color: 'orange' },
    { from: 'ESP32 3V3', to: 'PCA9685 VCC (both), MPU-6050 VCC', signal: '3.3 V logic', color: 'orange', note: 'I²C pull-ups then sit at 3.3 V, safe for the ESP32' },
    { from: 'ESP32 GPIO21', to: 'PCA9685 #1 SDA → #2 SDA → MPU SDA', signal: 'I²C SDA', color: 'blue' },
    { from: 'ESP32 GPIO22', to: 'PCA9685 #1 SCL → #2 SCL → MPU SCL', signal: 'I²C SCL', color: 'yellow' },
    { from: 'ESP32 GPIO18', to: 'HC-SR04 TRIG', signal: 'trigger', color: 'green' },
    { from: 'HC-SR04 ECHO', to: '1 kΩ → GPIO19, with 2 kΩ from GPIO19 to GND', signal: 'echo (5 V → 3.3 V)', color: 'white', note: 'divider protects the 3.3 V pin' },
    { from: 'RF / RM / RR servos', to: 'PCA #1 (0x40) ch 0-2 / 4-6 / 8-10', signal: 'PWM 50 Hz', color: 'orange', note: 'brown = GND row, red = V+ row' },
    { from: 'LR / LM / LF servos', to: 'PCA #2 (0x41) ch 0-2 / 4-6 / 8-10', signal: 'PWM 50 Hz', color: 'orange' },
  ],
  power: [
    { table: [['Load', 'Typical', 'Peak'], ['18 × MG90S walking', '1.5–3 A', '6–8 A (stumble / several stalls)'], ['ESP32 (Wi-Fi on)', '120 mA', '350 mA'], ['PCA9685 ×2, IMU, sonar', '40 mA', '60 mA'], ['Total from LiPo', '≈ 2.5 A', '≈ 9 A']] },
    'A 1500 mAh 25C pack can supply 37 A, so peaks are no problem. Runtime ≈ 1.5 Ah × 0.8 / 2.5 A ≈ **29 min**. The 5 A UBEC is the bottleneck for peaks: it browns out briefly in a heavy stumble, which is why the firmware stands up slowly.',
  ],
  firmware: {
    file: 'hexapod.ino', code: FIRMWARE, libs: ['Adafruit PWM Servo Driver Library ≥ 2.4 (for writeMicroseconds)', 'ESP32 Arduino core (Boards Manager)'],
    explain: [
      { list: [
        '**writeServo()** converts an angle to a pulse width: 1500 µs = 0°, ≈ 11.1 µs per degree, plus the per-servo trim and direction.',
        '**legIK()** is the same law-of-cosines solver as the Stage 7 lesson, plus a coxa yaw (atan2).',
        '**gaitStep()** plans every foot in the body frame (stance pushes back, swing lifts on a sine), converts to each leg\'s frame, and calls IK.',
        '**loop()** runs at exactly 50 Hz with millis(), with no delay(). It also checks the sonar and the tilt every 120 ms.',
      ] },
      { warn: 'This firmware is written to compile against the libraries listed and matches the simulator\'s geometry, but it hasn\'t been run on a physical robot by me. Expect to tune OFFSET/DIR and possibly bodyHeight on your build.' },
    ],
  },
  testing: [
    { list: [
      '**Stand test**: body level at 60 mm? If one corner sags, that leg\'s femur OFFSET is off.',
      '**Load check**: feel the femur servos after 2 minutes standing. Hot = over-loaded, so lower bodyHeight or footSpread.',
      '**Walk on a mat first** (more grip, softer falls).',
      'Compare with the **Physics lab**: same geometry and gait parameters. If the sim sags at your mass, the real one will too.',
    ] },
  ],
  subsystems: [{ id: 'p-hex-leg', title: 'One leg on the bench (IK + gait)' }, { id: 'p-hex-physics', title: 'Hexapod in physics' }, { id: 's4-servo-power', title: 'Servo power budgets' }],
  physics: true,
  build,
};
