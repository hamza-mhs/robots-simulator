import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { SERVO, arduinoUno, buck, esp32, horn, lipo2s, mpu6050, nema17, oled, pca9685, rocker, servo, tb6612, ubec } from '../../models/components';
import { capacitor, carrier, fasten, lBracket, perfboardMesh, resistorFlat, screwMesh, servoTabScrews, servoTower, socketMesh, standoffMesh } from '../../models/mount';
import { mergeGeometries } from '../../models/merge';
import { box, circleHole, cyl, group, mat, pins } from '../../models/kit';
import { barrelJack, diode, mosfet, n20, piCamera, piZero, vl53l0x } from '../../models/parts2';
import { cncShield, electromagnet, limitSwitch, mecanumWheel } from '../../models/parts3';
import { PETG, boxG, exXZ, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { actions } from './actions';
import { BUCK, ESP32, LIPO2, PCA, SWITCH, W, batt2s, i2c, logic5, power, r3v3 } from './advShared';
import { L } from './util';

const LIPO_SW = (lip = 'lipo', sw = 'rocker'): WireDef[] => [W('b-sw', `${lip}.+`, `${sw}.1`, 'red', 'Battery +', 'The switch cuts everything.', { volts: 7.4, amps: 2, awg: 18 })];

// ═════════════════════════════════════════════════════════════════════════════
// 1. Snake robot
// ═════════════════════════════════════════════════════════════════════════════
const NSEG = 10;
export const snake: ProjectDef = {
  id: 'snake', name: 'Robot snake (10 joints)', tagline: 'Ten servo modules in a chain, alternating side-to-side and up-down joints. A travelling wave makes it slither, rise up and look around like a real snake.',
  category: 'Walking robots', level: 'Advanced', time: '3 weekends', brain: 'ESP32 + PCA9685', sensors: ['Laser distance (head)', 'IMU (head)'],
  honest: 'Real snakes push against the ground with scales; robot snakes use passive wheels that roll forwards but not sideways. On carpet the wheels sink and it slows right down. The simulator moves the whole snake along the curve it makes; a real one slips a little.',
  howItWorks: [
    'Every module is one servo. Odd modules bend left/right (yaw), even ones bend up/down (pitch).',
    'To slither, each yaw joint follows a sine wave, a little later than the one in front: a wave runs from head to tail.',
    'Small wheels under each module roll forward easily but not sideways, so the wave pushes the body forward. That\'s the "anisotropic friction" real snake scales give.',
    'The pitch joints lift the head to "rise up" and look over obstacles; the laser in the head measures what\'s in front.',
  ],
  sequence: [['ESP32', 'Laser', 'distance ahead?'], ['ESP32', 'IMU', 'head tilt'], ['ESP32', 'ESP32', 'joint i = A·sin(ωt − i·φ)'], ['ESP32', 'Servo board', '10 angles, 50× a second'], ['Servo board', 'Servos', 'pulses']],
  build: () => {
    const A = new Asm();
    const root = new THREE.Group(); A.root.add(root);
    const SEGL = 62, SH = PETG(0x2f7d4a), SH2 = PETG(0x1f5233);
    const joints: THREE.Group[] = [];
    let parent: THREE.Object3D = root;
    // head first, at +x; each module hangs off the previous one toward -x
    const head = new THREE.Group(); head.position.set(0, 26, 0); root.add(head);
    A.add(head, 'head', group('head', box(56, 30, 40, SH, [10, 0, 0], 12), box(20, 6, 30, SH2, [36, -10, 0], 3)), 1, [40, 0, 0], 'headShell');
    const tof = vl53l0x(); orient(tof, [0, 0, -1], [1, 0, 0]); tof.position.set(38, 4, 0); A.add(head, 'vl53l0x', tof, 1, [30, 0, 0], 'tof');
    const imu = mpu6050(); imu.position.set(4, 15, 0); A.add(head, 'mpu6050', imu, 1, [0, 20, 0], 'imu');
    parent = head;
    for (let i = 0; i < NSEG; i++) {
      const yaw = i % 2 === 0;
      const j = new THREE.Group(); j.position.set(i === 0 ? -20 : -SEGL, 0, 0); parent.add(j); joints.push(j);
      const s = servo('MG90S'); if (yaw) orient(s, [-1, 0, 0], [0, 1, 0]); else orient(s, [-1, 0, 0], [0, 0, 1]); s.position.set(0, yaw ? 6 : 0, yaw ? 0 : -6);
      A.add(j, 'mg90s', s, 2 + Math.floor(i / 2), [0, 30, 0], 'joint' + i);
      A.add(j, 'module', group('mod', box(52, 30, 34, i % 2 ? SH2 : SH, [-28, 0, 0], 5), box(10, 26, 30, SH2, [-2, 0, 0], 3)), 2 + Math.floor(i / 2), [0, 40, 0], 'module' + i);
      if (yaw) for (const z of [-17, 17]) { const w = cyl(9, 5, mat(0x111111, { rough: 0.9 }), [-28, -16, z], 18); w.rotation.x = Math.PI / 2; A.add(j, 'wheel', w, 2 + Math.floor(i / 2), [0, -20, z], `wheel${i}${z > 0 ? 'R' : 'L'}`); }
      parent = j;
    }
    const tail = new THREE.Group(); tail.position.set(-SEGL, 0, 0); parent.add(tail);
    A.add(tail, 'tail', group('tail', box(60, 26, 32, SH, [-24, 0, 0], 10)), 8, [-40, 0, 0], 'tailShell');
    // electronics ride in the tail modules
    const es = esp32(); es.position.set(-28, 16, 0); A.add(joints[9], 'esp32', es, 8, [0, 30, 0], 'esp32');
    const pc = pca9685('0x40'); pc.position.set(-28, 16, 0); A.add(joints[7], 'pca9685', pc, 8, [0, 30, 0], 'pca');
    const lp = lipo2s('2S 7.4V 1500mAh'); lp.scale.setScalar(0.62); lp.position.set(-24, 1, 0); A.add(tail, 'lipo', lp, 9, [0, 30, 0], 'lipo');
    const ub = ubec('UBEC 6V 5A'); ub.position.set(-28, 16, 0); A.add(joints[5], 'ubec', ub, 9, [0, 30, 0], 'ubec');
    const bk = buck(); bk.position.set(-28, 16, 0); A.add(joints[3], 'buck', bk, 9, [0, 30, 0], 'buck');
    const rk = rocker(); rk.position.set(-30, 14, 0); A.add(tail, 'rocker', rk, 9, [0, 30, 0], 'rocker');
    const acts = actions([{ id: 'rise', label: 'Rise up', dur: 4 }, { id: 'turnL', label: 'Turn left', dur: 4 }, { id: 'turnR', label: 'Turn right', dur: 4 }, { id: 'coil', label: 'Coil', dur: 4.5 }]);
    let ph = 0, x = 0, h = 0;
    const run: RunHooks = {
      controls: [{ id: 'go', label: 'Slither', kind: 'toggle', value: 1 }, { id: 'amp', label: 'Wave size', kind: 'slider', min: 0.2, max: 0.8, step: 0.05, value: 0.5 }, ...acts.controls],
      rest: () => { joints.forEach(j => j.rotation.set(0, 0, 0)); root.position.set(0, 0, 0); root.rotation.y = 0; x = h = 0; acts.reset(); },
      frame: ({ dt, params }) => {
        const a = acts.tick(dt, params);
        const on = params.go > 0 || !!a?.id.startsWith('turn');
        if (on) ph += dt * 4;
        const bias = a?.id === 'turnL' ? 0.18 * a.env : a?.id === 'turnR' ? -0.18 * a.env : 0;
        joints.forEach((j, i) => {
          j.rotation.set(0, 0, 0);
          if (i % 2 === 0) j.rotation.y = (on ? params.amp * Math.sin(ph - i * 0.55) : 0) + bias + (a?.id === 'coil' ? 0.55 * a.env : 0);
          else j.rotation.z = a?.id === 'rise' && i < 4 ? (i === 1 ? 0.7 : i === 3 ? -0.45 : 0) * a.env : 0;
        });
        if (on) { x += dt * 38 * params.amp; h += bias * dt * 0.9; }
        if (x > 900) x = 0;
        root.position.set(Math.cos(h) * x, 0, -Math.sin(h) * x); root.rotation.y = h;
        const st = a ? ({ rise: 'Rising up: front pitch joints lift the head; the laser looks over the obstacle', turnL: 'Turning left: a steady bend is added on top of the wave', turnR: 'Turning right', coil: 'Coiling: every yaw joint bends the same way' } as Record<string, string>)[a.id] : on ? `Slithering · wave travels head → tail · ${Math.round(params.amp * 57)}° per joint` : 'Lying still';
        return { status: st, load: on || a ? 0.8 : 0.3 };
      },
    };
    return { asm: A, camera: [300, 380, 520], target: [-300, 20, 0], run };
  },
  parts: {
    mg90s: { name: 'MG90S servo', cat: 'motor', qty: NSEG, what: 'Small metal-gear servo.', why: 'One per joint. Metal gears survive the constant back-and-forth.', without: 'That joint goes stiff and the wave breaks.', amps: 0.01, runAmps: 0.15, peakAmps: 0.4, rail: 'servo', vin: [4.8, 6] },
    module: { name: 'Body module', cat: 'printed', qty: NSEG, what: 'Printed U-shell that wraps a servo.', why: 'Every module bolts to the next one\'s servo horn.', without: 'No body.', printed: { material: 'PETG', infill: '25%', time: '1 h 10 m each' } },
    head: { name: 'Head', cat: 'printed', what: 'Printed head with a window for the laser sensor.', why: 'Holds the sensors at the front.', without: 'Blind.', printed: { material: 'PETG', infill: '20%', time: '1 h 30 m' } },
    tail: { name: 'Tail', cat: 'printed', what: 'Printed tail cone.', why: 'Holds the battery and switch.', without: 'Nowhere for the battery.', printed: { material: 'PETG', infill: '20%', time: '1 h' } },
    wheel: { name: 'Passive wheel', cat: 'hardware', qty: 10, what: 'Small free-spinning wheel.', why: 'Rolls forward, not sideways: that turns the wave into forward motion.', without: 'It wiggles on the spot.' },
    vl53l0x: { logic: 3.3, name: 'VL53L0X laser distance', cat: 'sensor', what: 'Measures distance with an invisible laser, up to 2 m.', why: 'Sees obstacles ahead of the head.', without: 'Bumps into walls.', amps: 0.02, rail: '3v3' },
    mpu6050: { logic: 3.3, name: 'MPU-6050 tilt sensor', cat: 'sensor', what: 'Feels tilt and turning.', why: 'Knows how high the head is lifted and whether it rolled over.', without: 'Can\'t rise up safely.', amps: 0.004, rail: '3v3' },
    esp32: ESP32, pca9685: PCA, buck: BUCK, rocker: SWITCH,
    lipo: { ...LIPO2, name: '2S LiPo 1500 mAh' },
    ubec: { name: 'UBEC 6 V 5 A', cat: 'power', what: 'Switching regulator for the servos.', why: '10 servos need a strong 6 V supply.', without: 'Brown-outs.' },
  },
  nameOf: inst => { const m = inst.match(/^joint(\d+)$/); if (m) return `Joint ${+m[1] + 1} servo (${+m[1] % 2 ? 'up/down' : 'left/right'})`; const mo = inst.match(/^module(\d+)$/); return mo ? `Module ${+mo[1] + 1}` : null; },
  rails: [batt2s(1500), { id: 'servo', name: 'Servo 6 V (UBEC 5 A)', volts: 6, capA: 5, from: 'batt', kind: 'ubec', peakA: 7, vinMax: 26 }, logic5(), r3v3],
  wires: [
    ...LIPO_SW(),
    W('sw-u', 'rocker.2', 'ubec.IN+', 'red', '7.4 V to the servo regulator', 'Servos get their own regulator.', { volts: 7.4, amps: 1.5, awg: 18 }),
    W('sw-b', 'rocker.2', 'buck.IN+', 'red', '7.4 V to the logic regulator', 'Clean 5 V for the brain.', { volts: 7.4, amps: 0.1 }),
    W('g-u', 'lipo.-', 'ubec.IN-', 'black', 'Ground', 'Return path.', { volts: 0, awg: 18 }), W('g-b', 'lipo.-', 'buck.IN-', 'black', 'Ground', 'Return path.', { volts: 0 }),
    ...power('u-p', ['ubec.OUT+', 'pca.T+'], ['ubec.OUT-', 'pca.T-'], '6 V for the servos', 6, 1.5, 18),
    ...power('b-e', ['buck.OUT+', 'esp32.VIN'], ['buck.OUT-', 'esp32.GND'], '5 V for the ESP32', 5, 0.15),
    ...i2c('pc', 'pca', 'servo board'), ...i2c('tf', 'tof', 'laser', { vcc: 'VIN' }), ...i2c('im', 'imu', 'IMU'),
    ...Array.from({ length: NSEG }, (_, i): WireDef => W('s' + i, `joint${i}.plug`, `pca.CH${i}`, 'orange', `Joint ${i + 1} (${i % 2 ? 'pitch' : 'yaw'})`, `Channel ${i}: joints are numbered head to tail.`, { volts: 6 })),
  ],
  steps: [
    { chapter: 'Head', title: 'Head and sensors', say: 'Laser sensor behind the head\'s window, IMU on top.', why: 'The head leads, so the sensors go there.', add: ['headShell', 'tof', 'imu'] },
    ...Array.from({ length: 5 }, (_, k) => ({ chapter: 'Body', title: `Modules ${2 * k + 1}–${2 * k + 2}`, say: `A ${k === 0 ? 'left/right' : 'left/right'} module with wheels, then an up/down module, each bolted to the previous servo horn.`, why: 'Alternating axes lets the snake bend both ways.', careful: 'Centre each servo before fitting its horn, or the snake won\'t lie straight.', add: [`joint${2 * k}`, `module${2 * k}`, `wheel${2 * k}L`, `wheel${2 * k}R`, `joint${2 * k + 1}`, `module${2 * k + 1}`] })),
    { chapter: 'Electronics', title: 'Brain and servo board', say: 'ESP32 in module 10, servo board in module 8.', why: 'Weight spread along the body keeps it flat.', add: ['esp32', 'pca'], wires: ['pcv', 'pcg', 'pcd', 'pcc', 'tfv', 'tfg', 'tfd', 'tfc', 'imv', 'img', 'imd', 'imc'], code: [[1, 6]] },
    { chapter: 'Electronics', title: 'Power', say: 'Battery and switch in the tail, UBEC and buck in modules 6 and 4.', why: 'Separate servo and logic supplies.', add: ['tailShell', 'lipo', 'rocker', 'ubec', 'buck'], wires: ['b-sw', 'sw-u', 'sw-b', 'g-u', 'g-b', 'u-p+', 'u-p-', 'b-e+', 'b-e-'] },
    { chapter: 'Electronics', title: 'Servo cables', say: 'Each joint\'s cable runs back through the modules to the servo board.', why: 'Channel = joint number.', careful: 'Leave slack at every joint so bending never pulls a plug.', wires: Array.from({ length: NSEG }, (_, i) => 's' + i) },
    { chapter: 'Software', title: 'The travelling wave', say: 'Upload the code: each yaw joint follows a sine wave, delayed a little more per joint.', why: 'That delay is what makes the wave travel.', power: true, code: [[8, 18]] },
  ],
  code: { file: 'snake.ino', lines: [
    L('#include <Wire.h>'), L('#include <Adafruit_PWMServoDriver.h>'), L('#include <VL53L0X.h>', 'Pololu library for the laser sensor.'),
    L('Adafruit_PWMServoDriver pwm(0x40);'), L('VL53L0X tof;'), L('const int N = 10;', 'Joints, head to tail.'),
    L(''),
    L('float A = 30, phase = 0.55;', 'Wave size in degrees, and delay between joints in radians.'),
    L('void setJoint(int i, float deg) { pwm.writeMicroseconds(i, 1500 + deg * 10); }'),
    L('void slither(float t, float bias) {', 'One frame of the wave.'),
    L('  for (int i = 0; i < N; i += 2) setJoint(i, A * sin(4 * t - i * phase) + bias);', 'Yaw joints: the wave. Bias = steering.'),
    L('  for (int i = 1; i < N; i += 2) setJoint(i, 0);', 'Pitch joints: flat.'),
    L('}'),
    L('void loop() {'),
    L('  float t = millis() / 1000.0;'),
    L('  int d = tof.readRangeContinuousMillimeters();', 'How far is the wall?'),
    L('  slither(t, d < 250 ? 12 : 0);', 'Closer than 25 cm: curve left.'),
    L('  delay(20);', '50 updates a second.'),
    L('}'),
    L('void setup() { Wire.begin(21, 22); pwm.begin(); pwm.setOscillatorFrequency(27000000); pwm.setPWMFreq(50); tof.init(); tof.startContinuous(); }'),
  ] },
  breaks: [
    { title: 'It wiggles but goes nowhere', see: 'Lots of motion, no progress.', why: 'Wheels slide sideways (no grip difference).', fix: 'Rubber-tyred wheels and a smooth floor; reduce the wave size.' },
    { title: 'Servos reset mid-slither', see: 'The snake goes limp for a moment.', why: 'Ten servos moving at once sag the supply.', fix: '5 A UBEC, short thick power wires, a 1000 µF capacitor on the servo board.' },
    { title: 'It curls into a circle', see: 'It always turns one way.', why: 'One servo isn\'t centred.', fix: 'Re-centre each servo with straight joints = 1500 µs.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 2. Mecanum omni robot with a ToF ring and live map
// ═════════════════════════════════════════════════════════════════════════════
export const mecanum: ProjectDef = {
  id: 'mecanum', name: 'Mecanum robot that maps the room', tagline: 'Four mecanum wheels let it drive sideways and spin on the spot. Four laser sensors scan around it while it builds a map on its screen.',
  category: 'Wheeled robots', level: 'Advanced', time: '2–3 weekends', brain: 'ESP32', sensors: ['4 × laser distance (VL53L0X)', 'IMU (heading)', '0.96" OLED map'],
  honest: 'Real mecanum wheels slip a bit, so the robot\'s idea of where it is drifts. The map here is perfect; a real one gets blurry after a few metres unless you add wheel encoders or a proper LiDAR.',
  howItWorks: [
    'Each wheel has rollers at 45°. Spinning the wheels in different combinations pushes the robot forward, sideways, diagonally or round on the spot.',
    'Forward: all four the same way. Sideways: front-left and back-right forward, the other two backwards. Spin: left side forward, right side back.',
    'Four VL53L0X lasers point front, back, left and right. They share one I²C bus, so at start-up each is woken in turn and given its own address.',
    'The IMU gives the heading. Each laser reading becomes a dot on the map: robot position + heading + distance.',
  ],
  sequence: [['ESP32', 'Lasers ×4', 'I²C: 4 distances'], ['ESP32', 'IMU', 'heading'], ['ESP32', 'ESP32', 'dots on the map; pick a direction'], ['ESP32', 'Drivers ×2', 'PWM for 4 wheels'], ['ESP32', 'OLED', 'draw the map']],
  build: () => {
    const A = new Asm();
    const bot = new THREE.Group(); A.root.add(bot);
    const CH = PETG(0x2b2d33), ACC = PETG(0xf0a020);
    // ── geometry: wheel axis at y = 31 (60 mm wheels with 5 mm rollers), motors hang under the bottom plate in clamps
    const WY = 30, P0 = WY + 5, P1 = P0 + 5, DY0 = P1 + 30, DY1 = DY0 + 4, PX = 85, PZ = 58, WX = 62, ZG = 58;
    const plateS = new THREE.Shape(); plateS.moveTo(-PX, -PZ); plateS.lineTo(PX, -PZ); plateS.lineTo(PX, PZ); plateS.lineTo(-PX, PZ); plateS.closePath();
    A.add(bot, 'chassis', new THREE.Mesh(exXZ(plateS, P1 - P0, P0, 0), CH), 1, [0, -30, 0], 'chassis');
    const deckS = new THREE.Shape(); deckS.moveTo(-PX, -PZ); deckS.lineTo(PX, -PZ); deckS.lineTo(PX, PZ); deckS.lineTo(-PX, PZ); deckS.closePath();
    deckS.holes.push(rotRectHole(25, 45, 19.6, 13.6, 0)); // rocker switch cut-out
    A.add(bot, 'deck', new THREE.Mesh(exXZ(deckS, DY1 - DY0, DY0, 0), CH), 5, [0, 50, 0], 'deck');
    // four M3 × 30 standoffs between the plates
    [[-75, -48], [75, -48], [-75, 48], [75, 48]].forEach(([x, z], k) => {
      const so = new THREE.Group(); so.add(standoffMesh(DY0 - P1)); so.position.set(x, P1, z); A.add(bot, 'm3standoff', so, 5, [0, 30, 0], 'deck.standoff' + k);
      const st = screwMesh(6, 'M3'); st.position.set(x, DY1, z); A.add(bot, 'm3screw', st, 5, [0, 60, 0], 'deck.screw' + k);
      const sb = screwMesh(6, 'M3', 0x2b2d31, true); sb.rotation.x = Math.PI; sb.position.set(x, P0, z); A.add(bot, 'm3screw', sb, 5, [0, -30, 0], 'deck.screwB' + k);
    });
    const wheels: THREE.Group[] = [];
    for (const [sx, sz, id] of [[1, 1, 'FR'], [1, -1, 'FL'], [-1, 1, 'RR'], [-1, -1, 'RL']] as const) {
      const m = n20(); m.rotation.y = sz > 0 ? -Math.PI / 2 : Math.PI / 2; m.position.set(sx * WX, WY, sz * (ZG - 9)); (m.children[2] as THREE.Mesh).userData.noPhys = true;
      A.add(bot, 'n20', m, 2, [0, -20, sz * 30], 'motor' + id);
      // printed U-clamp under the motor, two M2 screws up into the plate
      const zc = sz * (ZG - 4.5);
      const cl = new THREE.Mesh(mergeGeometries([boxG(-9, 9, WY - 7, WY - 5, zc - 4, zc + 4), boxG(-9, -6, WY - 7, P0, zc - 4, zc + 4), boxG(6, 9, WY - 7, P0, zc - 4, zc + 4)].map(g => (g.index ? g.toNonIndexed() : g))), ACC); cl.position.x = sx * WX;
      A.add(bot, 'motorClamp', cl, 2, [0, -25, sz * 20], 'motor' + id + '.clamp');
      [-7.5, 7.5].forEach((dx, k) => { const s = screwMesh(14, 'M2', 0x9aa0a6); s.rotation.x = Math.PI; s.position.set(sx * WX + dx, WY - 7, zc); A.add(bot, 'm2screw', s, 2, [0, -35, 0], `motor${id}.screw${k}`); });
      const w = mecanumWheel((sx * sz) > 0); w.position.set(sx * WX, WY, sz * (ZG + 0.5 + 13)); A.add(bot, 'mecanumWheel', w, 3, [0, 0, sz * 40], 'wheel' + id); wheels.push(w);
    }
    // ── battery on the bottom plate under a strap, buck beside it on foam tape
    const lp = lipo2s('2S 7.4V 2200mAh'); lp.position.set(-10, P1 + 9, 0); A.add(bot, 'lipo', lp, 4, [0, 30, 0], 'lipo');
    A.add(bot, 'zipTie', box(16, 1, 37, mat(0x111111), [-10, P1 + 18.5, 0]), 4, [0, 40, 0], 'lipo.strap');
    const bk = buck(); bk.position.set(-65, P1 + 1, 25); A.add(bot, 'buck', bk, 4, [-30, 20, 0], 'buck');
    A.add(bot, 'foamTape', box(20, 1, 15, mat(0x3a3a3a, { rough: 0.95 }), [-65, P1 + 0.5, 25]), 4, [-30, 20, 0], 'buck.tape');
    // TPU bumpers on the plate ends, two M3 screws each into the plate edge
    for (const sx of [1, -1]) {
      A.add(bot, 'bumper', box(8, 16, 90, ACC, [sx * (PX + 4), P0 + 3, 0], 3), 7, [sx * 40, 0, 0], sx > 0 ? 'bumpers' : 'bumpers.rear');
      [-30, 30].forEach((z, k) => { const s = screwMesh(16, 'M3'); s.rotation.z = -sx * Math.PI / 2; s.position.set(sx * (PX + 8), P0 + 2.5, z); A.add(bot, 'm3screw', s, 7, [sx * 50, 0, 0], `bumpers.screw${sx > 0 ? 'F' : 'R'}${k}`); });
    }
    // ── top deck: ESP32 + both drivers in sockets on perfboards, IMU and OLED on nylon spacers, rocker in its cut-out
    const es = esp32(); es.position.set(-5, 0, 0); A.add(bot, 'esp32', es, 6, [0, 50, 0], 'esp32');
    const ec = carrier(A, bot, es, DY1, 6, { size: [60.96, 45.72], offset: [0, -4], stand: 5, under: 4, ex: [0, 40, 0], name: 'esp32' });
    A.add(ec.group, 'cap', ec.place(capacitor(470, 16), -24, 16), 6, [0, 25, 0], 'esp32.cap');
    for (const [inst, x, z] of [['drvF', 45, -32], ['drvR', -55, 32]] as const) { const d = tb6612(); d.position.set(x, 0, z); A.add(bot, 'tb6612', d, 6, [0, 30, 0], inst); carrier(A, bot, d, DY1, 6, { stand: 5, under: 4, ex: [0, 30, 0], name: inst }); }
    const im = mpu6050(); im.position.set(50, DY1 + 10, 32); A.add(bot, 'mpu6050', im, 6, [0, 50, 0], 'imu');
    fasten(A, bot, im, 6, { h: 10, nylon: true, under: 4, ex: [0, 30, 0], name: 'imu' });
    const ol = oled(); ol.position.set(-55, DY1 + 5, -34); A.add(bot, 'oled', ol, 6, [0, 50, 0], 'screen');
    fasten(A, bot, ol, 6, { h: 5, size: 'M2', nylon: true, under: 4, ex: [0, 30, 0], name: 'screen' });
    const rk = rocker(); rk.position.set(25, DY1, 45); A.add(bot, 'rocker', rk, 4, [0, 40, 0], 'rocker');
    // ── four lasers, each on a printed L-bracket at a deck edge, on 10 mm spacers so the header clears the bracket
    const TOFH: [number, number][] = [[-4.5, -7.5], [4.5, -7.5]];
    const tofs: [string, number, number, number][] = [['tofF', 70, 0, 0], ['tofB', -70, 0, Math.PI], ['tofL', 0, -50, Math.PI], ['tofR', 0, 50, 0]];
    for (const [inst, bx, bz, ry0] of tofs) {
      const n = new THREE.Vector3(Math.sign(bx), 0, Math.sign(bz));
      const yaw = bx !== 0 ? (bx > 0 ? Math.PI / 2 : -Math.PI / 2) : ry0;
      const br = lBracket(20, 26, 16, 3, 0x2b2d33); br.rotation.y = yaw; br.position.set(bx, DY1, bz); A.add(bot, 'tofBracket', br, 7, [n.x * 30, 20, n.z * 30], inst + '.bracket');
      const fs = screwMesh(8, 'M3'); fs.position.set(bx + n.x * 3, DY1 + 3, bz + n.z * 3); A.add(bot, 'm3screw', fs, 7, [0, 30, 0], inst + '.bracketScrew');
      const face = new THREE.Vector3(bx, 0, bz).addScaledVector(n, -8 + 3);
      const t = vl53l0x(); orient(t, [n.z, 0, -n.x], [n.x, 0, n.z]); t.position.set(face.x + n.x * 10, DY1 + 13, face.z + n.z * 10); A.add(bot, 'vl53l0x', t, 7, [n.x * 40, 20, n.z * 40], inst);
      fasten(A, bot, t, 7, { h: 10, size: 'M2', nylon: true, under: 3, holes: TOFH, ex: [n.x * 30, 0, n.z * 30], name: inst });
    }
    // room walls (props) for the map
    const props = new THREE.Group();
    const wall = (w: number, d: number, x: number, z: number) => { const m = box(w, 50, d, mat(0x3a3d45, { rough: 0.9 }), [x, 25, z]); m.receiveShadow = true; props.add(m); return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }; };
    const rects = [wall(1400, 20, 0, -500), wall(1400, 20, 0, 500), wall(20, 1000, -700, 0), wall(20, 1000, 700, 0), wall(160, 160, 250, 150), wall(200, 120, -300, -200)];
    const screenTex = (() => { const scr = ol.userData.screen as THREE.Mesh | undefined; if (!scr) return null; const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const tex = new THREE.CanvasTexture(cv); scr.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); return { g: cv.getContext('2d')!, tex }; })();
    const ray = (x: number, z: number, a: number) => { let best = 1200; const dx = Math.cos(a), dz = -Math.sin(a); for (const r of rects) { let t0 = -1e9, t1 = 1e9; for (const [o, d, lo, hi] of [[x, dx, r.x0, r.x1], [z, dz, r.z0, r.z1]] as const) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 1e9; break; } continue; } const ta = (lo - o) / d, tb = (hi - o) / d; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb)); } if (t0 <= t1 && t1 > 0) best = Math.min(best, Math.max(0, t0)); } return best; };
    const acts = actions([{ id: 'strafe', label: 'Slide sideways', dur: 3 }, { id: 'diag', label: 'Diagonal', dur: 3 }, { id: 'spin', label: 'Spin on the spot', dur: 3 }, { id: 'clear', label: 'Clear the map', dur: 0.2 }]);
    let x = -100, z = 0, h = 0, mode = 0, modeT = 0;
    const dots: [number, number][] = [];
    const run: RunHooks = {
      controls: [{ id: 'auto', label: 'Explore on its own', kind: 'toggle', value: 1 }, ...acts.controls],
      rest: () => { bot.position.set(0, 0, 0); bot.rotation.y = 0; x = -100; z = 0; h = 0; dots.length = 0; acts.reset(); },
      frame: ({ dt, params }) => {
        const a = acts.tick(dt, params);
        if (a?.id === 'clear') dots.length = 0;
        let vx = 0, vz = 0, w = 0;
        const front = ray(x, z, h);
        if (a?.id === 'strafe') vz = 120;
        else if (a?.id === 'diag') { vx = 85; vz = 85; }
        else if (a?.id === 'spin') w = 1.6;
        else if (params.auto > 0) {
          modeT -= dt;
          if (front < 220 && mode === 0) { mode = Math.random() < 0.5 ? 1 : 2; modeT = 0.8 + Math.random() * 0.8; }
          if (mode !== 0 && modeT <= 0) mode = 0;
          if (mode === 0) vx = 140; else if (mode === 1) w = 1.8; else vz = (ray(x, z, h + Math.PI / 2) > 300 ? -1 : 1) * 120;
        }
        // body-frame velocity → world (vz is to the robot's right)
        const c = Math.cos(h), s = Math.sin(h);
        const nx = x + (vx * c + vz * s) * dt, nz = z + (-vx * s + vz * c) * dt;
        if (ray(x, z, Math.atan2(-(nz - z), nx - x)) > Math.hypot(nx - x, nz - z) + 110) { x = nx; z = nz; }
        h += w * dt;
        bot.position.set(x, 0, z); bot.rotation.y = h;
        // each wheel: v ± vz ± w·(lx+ly); FL, FR, RL, RR. Show wheel spin.
        const speeds = [vx - vz - w * 120, vx + vz + w * 120, vx + vz - w * 120, vx - vz + w * 120];
        wheels.forEach((wh, i) => { wh.rotation.z -= dt * speeds[[1, 0, 3, 2][i]] / 30; });
        // map
        for (const off of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const d = ray(x, z, h + off); if (d < 1100 && Math.random() < 0.5) dots.push([x + Math.cos(h + off) * d, z - Math.sin(h + off) * d]); }
        if (dots.length > 1400) dots.splice(0, 200);
        if (screenTex) { const { g, tex } = screenTex; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#8fdcff'; for (const [px, pz] of dots) g.fillRect(64 + px / 12, 32 + pz / 17, 1, 1); g.fillStyle = '#fff'; g.fillRect(63 + x / 12, 31 + z / 17, 3, 3); tex.needsUpdate = true; }
        const st = a ? ({ strafe: 'Sliding sideways: front-left and rear-right wheels forward, the other two back', diag: 'Diagonal: only two wheels turn', spin: 'Spinning on the spot: left wheels forward, right wheels back', clear: 'Map cleared' } as Record<string, string>)[a.id] : params.auto > 0 ? `Exploring · wall ahead ${Math.round(front / 10)} cm · ${dots.length} map dots` : 'Parked';
        return { status: st, load: a || params.auto > 0 ? 0.8 : 0.2 };
      },
    };
    return { asm: A, camera: [420, 380, 420], target: [0, 50, 0], run, props };
  },
  parts: {
    n20: { name: 'N20 gear motor (300 rpm)', cat: 'motor', qty: 4, what: 'Tiny metal gear motor.', why: 'One per wheel; each needs its own speed and direction.', without: 'That wheel drags and the robot curves.', amps: 0, runAmps: 0.12, peakAmps: 0.5, rail: 'batt', vin: [3, 12], pwmMax: 0.8 },
    mecanumWheel: { name: 'Mecanum wheel 60 mm', cat: 'hardware', qty: 4, what: 'A wheel with free rollers set at 45°.', why: 'Lets the robot move in any direction without turning first.', without: 'An ordinary car that can\'t slide.', spot: 'Rollers must form an X when seen from above: mirror pairs on each side.' },
    tb6612: { logic: 3.3, name: 'TB6612FNG motor driver', cat: 'brain', qty: 2, what: 'Drives two small motors forwards and backwards.', why: 'Four wheels = two drivers.', without: 'Wheels can\'t be controlled.', amps: 0.002, rail: '3v3' },
    vl53l0x: { logic: 3.3, name: 'VL53L0X laser distance', cat: 'sensor', qty: 4, what: 'Measures distance with an invisible laser, up to 2 m.', why: 'Four directions at once = a quick scan of the room.', without: 'No map, and it bumps into things.', amps: 0.02, rail: '3v3' },
    mpu6050: { logic: 3.3, name: 'MPU-6050 IMU', cat: 'sensor', what: 'Gyro + accelerometer.', why: 'Heading, so map dots land in the right place even while it spins.', without: 'The map smears in circles.', amps: 0.004, rail: '3v3' },
    oled: { logic: 3.3, name: '0.96" OLED', cat: 'screen', what: '128 × 64 pixel screen.', why: 'Shows the map as it grows.', without: 'You can\'t see what it learned.', amps: 0.02, rail: '3v3' },
    chassis: { name: 'Bottom plate', cat: 'printed', what: '5 mm printed plate.', why: 'Motors clamp underneath, the battery sits on top.', without: 'No robot.', printed: { material: 'PETG', infill: '30%', time: '2 h 30 m' } },
    deck: { name: 'Top deck', cat: 'printed', what: '4 mm deck on four 30 mm standoffs, with a cut-out for the switch.', why: 'Brains and sensors up here, away from motor noise.', without: '...', printed: { material: 'PETG', infill: '25%', time: '2 h' } },
    motorClamp: { name: 'Motor clamps', cat: 'printed', qty: 4, what: 'U-clamps round each gearbox, two M2 screws up into the plate.', why: 'Hold the motors exactly in line with the wheels.', without: 'Wheels toe in and the robot drifts.', printed: { material: 'PETG', infill: '40%', time: '15 m each' } },
    tofBracket: { name: 'Laser brackets', cat: 'printed', qty: 4, what: 'Small L-brackets at the deck edges.', why: 'Hold each laser upright, facing out, above the wheels.', without: 'The lasers see the floor or the wheels.', printed: { material: 'PETG', infill: '30%', time: '10 m each' } },
    bumper: { name: 'Bumpers', cat: 'printed', qty: 2, what: 'Front and back guards, screwed into the plate ends.', why: 'Take the knocks instead of the chassis.', without: 'Scratched sensors.', printed: { material: 'TPU', infill: '30%', time: '1 h' } },
    esp32: ESP32, buck: BUCK, rocker: SWITCH, lipo: LIPO2,
  },
  nameOf: inst => ({ motorFL: 'Front-left motor', motorFR: 'Front-right motor', motorRL: 'Rear-left motor', motorRR: 'Rear-right motor', wheelFL: 'Front-left wheel', wheelFR: 'Front-right wheel', wheelRL: 'Rear-left wheel', wheelRR: 'Rear-right wheel', drvF: 'Front motor driver', drvR: 'Rear motor driver', tofF: 'Front laser', tofB: 'Back laser', tofL: 'Left laser', tofR: 'Right laser' } as Record<string, string>)[inst] ?? null,
  rails: [batt2s(), logic5(), r3v3],
  wires: [
    ...LIPO_SW(),
    W('sw-b', 'rocker.2', 'buck.IN+', 'red', '7.4 V to the buck', 'Brain power.', { volts: 7.4, amps: 0.15 }), W('g-b', 'lipo.-', 'buck.IN-', 'black', 'Ground', 'Return path.', { volts: 0 }),
    ...(['drvF', 'drvR'] as const).flatMap((d): WireDef[] => [
      W(d + 'vm', 'rocker.2', `${d}.VM`, 'red', `7.4 V motor power (${d === 'drvF' ? 'front' : 'rear'})`, 'Motors run straight from the battery.', { volts: 7.4, amps: 0.3, awg: 22 }),
      W(d + 'g', 'lipo.-', `${d}.GND`, 'black', 'Ground', 'Return path.', { volts: 0, awg: 22 }),
      W(d + 'vc', 'esp32.3V3', `${d}.VCC`, 'orange', '3.3 V logic', 'Logic level = the ESP32\'s.', { volts: 3.3 }),
      W(d + 'sb', 'esp32.3V3', `${d}.STBY`, 'orange', 'Standby high = enabled', 'Tied high: always on.', { volts: 3.3 }),
    ]),
    W('fa1', 'esp32.D25', 'drvF.AIN1', 'green', 'Front-left direction A', 'Two pins choose the direction.', { volts: 3.3 }), W('fa2', 'esp32.D26', 'drvF.AIN2', 'green', 'Front-left direction B', 'Two pins choose the direction.', { volts: 3.3 }),
    W('fpa', 'esp32.D27', 'drvF.PWMA', 'yellow', 'Front-left speed (PWM)', 'Speed from the duty cycle.', { volts: 3.3 }),
    W('fb1', 'esp32.D14', 'drvF.BIN1', 'green', 'Front-right direction A', '', { volts: 3.3 }), W('fb2', 'esp32.D12', 'drvF.BIN2', 'green', 'Front-right direction B', '', { volts: 3.3 }), W('fpb', 'esp32.D13', 'drvF.PWMB', 'yellow', 'Front-right speed', '', { volts: 3.3 }),
    W('ra1', 'esp32.D33', 'drvR.AIN1', 'green', 'Rear-left direction A', '', { volts: 3.3 }), W('ra2', 'esp32.D32', 'drvR.AIN2', 'green', 'Rear-left direction B', '', { volts: 3.3 }), W('rpa', 'esp32.D4', 'drvR.PWMA', 'yellow', 'Rear-left speed', '', { volts: 3.3 }),
    W('rb1', 'esp32.RX2', 'drvR.BIN1', 'green', 'Rear-right direction A', 'GPIO16 (labelled RX2) is a normal pin here.', { volts: 3.3 }), W('rb2', 'esp32.TX2', 'drvR.BIN2', 'green', 'Rear-right direction B', 'GPIO17.', { volts: 3.3 }), W('rpb', 'esp32.D15', 'drvR.PWMB', 'yellow', 'Rear-right speed', '', { volts: 3.3 }),
    W('mFL+', 'drvF.AO1', 'motorFL.+', 'red', 'Front-left motor', 'Driver output to motor.', { amps: 0.12, volts: 7.4 }), W('mFL-', 'drvF.AO2', 'motorFL.-', 'black', 'Front-left motor (other side)', 'The driver swaps these to reverse.', { volts: 7.4 }),
    W('mFR+', 'drvF.BO1', 'motorFR.+', 'red', 'Front-right motor', '', { amps: 0.12, volts: 7.4 }), W('mFR-', 'drvF.BO2', 'motorFR.-', 'black', 'Front-right motor (other side)', '', { volts: 7.4 }),
    W('mRL+', 'drvR.AO1', 'motorRL.+', 'red', 'Rear-left motor', '', { amps: 0.12, volts: 7.4 }), W('mRL-', 'drvR.AO2', 'motorRL.-', 'black', 'Rear-left motor (other side)', '', { volts: 7.4 }),
    W('mRR+', 'drvR.BO1', 'motorRR.+', 'red', 'Rear-right motor', '', { amps: 0.12, volts: 7.4 }), W('mRR-', 'drvR.BO2', 'motorRR.-', 'black', 'Rear-right motor (other side)', '', { volts: 7.4 }),
    ...power('b-e', ['buck.OUT+', 'esp32.VIN'], ['buck.OUT-', 'esp32.GND'], '5 V for the ESP32', 5, 0.15),
    ...i2c('im', 'imu', 'IMU'), ...i2c('ol', 'screen', 'screen'),
    ...(['tofF', 'tofB', 'tofL', 'tofR'] as const).flatMap((t, k): WireDef[] => [...i2c(t, t, `${t.slice(3)} laser`, { vcc: 'VIN' }), W(t + 'x', `esp32.${['D5', 'D18', 'D19', 'D23'][k]}`, `${t}.XSHUT`, 'white', `${t.slice(3)} laser shut-down pin`, 'At start-up the lasers are woken one by one and each is given a new address.', { volts: 3.3 })]),
  ],
  steps: [
    { chapter: 'Chassis', title: 'Bottom plate and motors', say: 'Four N20 motors in printed clamps under the bottom plate.', why: 'Each wheel gets its own motor.', add: ['chassis', 'motorFL', 'motorFR', 'motorRL', 'motorRR'] },
    { chapter: 'Chassis', title: 'Mecanum wheels', say: 'Fit the wheels so the rollers make an X when seen from above.', why: 'Wrong pairing and it can\'t slide sideways.', careful: 'Two "left" and two "right" wheels: check the roller direction.', add: ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'] },
    { chapter: 'Power', title: 'Battery and buck', say: 'Battery in the middle under a strap; buck on foam tape beside it. Motors will run from the battery, the brain from the buck.', why: 'Low weight in the centre keeps all four wheels on the floor.', add: ['lipo', 'buck'] },
    { chapter: 'Brain', title: 'Top deck: ESP32, drivers, IMU, screen, switch', say: 'Deck on its standoffs; ESP32 and both drivers in sockets on perfboards (470 µF across the motor supply), IMU and OLED on nylon spacers, rocker in its cut-out.', why: 'Away from motor noise, and every board can be unplugged.', add: ['deck', 'esp32', 'drvF', 'drvR', 'imu', 'screen', 'rocker'], wires: ['b-sw', 'sw-b', 'g-b', 'drvFvm', 'drvFg', 'drvRvm', 'drvRg', 'b-e+', 'b-e-', 'mFL+', 'mFL-', 'mFR+', 'mFR-', 'mRL+', 'mRL-', 'mRR+', 'mRR-', 'drvFvc', 'drvFsb', 'drvRvc', 'drvRsb', 'fa1', 'fa2', 'fpa', 'fb1', 'fb2', 'fpb', 'ra1', 'ra2', 'rpa', 'rb1', 'rb2', 'rpb', 'imv', 'img', 'imd', 'imc', 'olv', 'olg', 'old', 'olc'], code: [[5, 12]] },
    { chapter: 'Sensors', title: 'Four lasers', say: 'Front, back, left and right, each with its XSHUT pin wired.', why: 'All four start at address 0x29. XSHUT lets the code wake them one at a time and move each to a new address.', add: ['tofF', 'tofB', 'tofL', 'tofR', 'bumpers', 'bumpers.rear'], wires: ['tofFv', 'tofFg', 'tofFd', 'tofFc', 'tofFx', 'tofBv', 'tofBg', 'tofBd', 'tofBc', 'tofBx', 'tofLv', 'tofLg', 'tofLd', 'tofLc', 'tofLx', 'tofRv', 'tofRg', 'tofRd', 'tofRc', 'tofRx'], code: [[14, 19]] },
    { chapter: 'Software', title: 'Mecanum maths and the map', say: 'Each wheel speed = forward ± sideways ± turn.', why: 'Three numbers in, four wheel speeds out.', power: true, code: [[20, 30]] },
  ],
  code: { file: 'mecanum.ino', lines: [
    L('#include <Wire.h>'), L('#include <VL53L0X.h>'), L('#include <Adafruit_SSD1306.h>'), L(''),
    L('const int DIR1[4] = {25, 14, 33, 16}, DIR2[4] = {26, 12, 32, 17}, PWM[4] = {27, 13, 4, 15};', 'FL, FR, RL, RR.'),
    L('void wheel(int i, float s) {', 's from -1 to 1.'),
    L('  digitalWrite(DIR1[i], s > 0); digitalWrite(DIR2[i], s < 0);'),
    L('  analogWrite(PWM[i], min(1.0f, fabsf(s)) * 204);', '204/255 ≈ 80%: keeps the 6 V motors from overheating at 8.4 V.'),
    L('}'),
    L('void drive(float vx, float vy, float w) {', 'Forward, sideways (right +), turn.'),
    L('  wheel(0, vx - vy - w); wheel(1, vx + vy + w); wheel(2, vx + vy - w); wheel(3, vx - vy + w);', 'The whole trick, in one line.'),
    L('}'),
    L(''),
    L('VL53L0X tof[4]; const int XSHUT[4] = {5, 18, 19, 23};'),
    L('void setupLasers() {', 'All start at 0x29: wake them one by one.'),
    L('  for (int i = 0; i < 4; i++) { pinMode(XSHUT[i], OUTPUT); digitalWrite(XSHUT[i], LOW); }'),
    L('  for (int i = 0; i < 4; i++) {'),
    L('    digitalWrite(XSHUT[i], HIGH); delay(10); tof[i].init(); tof[i].setAddress(0x30 + i); tof[i].startContinuous();', 'This one becomes 0x30, 0x31…'),
    L('  }'), L('}'),
    L('float x, y, heading;', 'Where it thinks it is.'),
    L('void addDots() {', 'Each reading → a dot in the room.'),
    L('  for (int i = 0; i < 4; i++) {'),
    L('    float a = heading + i * PI / 2, d = tof[i].readRangeContinuousMillimeters();'),
    L('    if (d < 1200) plot(x + cos(a) * d, y + sin(a) * d);'),
    L('  }'), L('}'),
    L('void loop() {'),
    L('  heading = readGyroHeading(); addDots();'),
    L('  if (tof[0].readRangeContinuousMillimeters() < 220) drive(0, 0.8, 0); else drive(0.8, 0, 0);', 'Wall ahead? Slide sideways instead of turning.'),
    L('}'),
  ] },
  breaks: [
    { title: 'It curves instead of sliding', see: 'Sideways drive turns into an arc.', why: 'One motor is weaker or a wheel is the wrong hand.', fix: 'Check the X pattern; trim each wheel\'s speed in code.' },
    { title: 'Only one laser answers', see: 'Three distances read 0.', why: 'All four still at address 0x29.', fix: 'Wire every XSHUT pin and run setupLasers() first.' },
    { title: 'Map smears', see: 'Walls become thick bands.', why: 'Wheel slip: position estimate drifts.', fix: 'Add wheel encoders or re-align to walls the lasers can see.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 3. Self-levelling Stewart platform
// ═════════════════════════════════════════════════════════════════════════════
export const stewart: ProjectDef = {
  id: 'stewart', name: 'Self-levelling Stewart platform', tagline: 'Six servos push a plate in all six directions: up, down, tilt, twist, slide. An IMU on the plate keeps a glass of water level while you tip the base.',
  category: 'Robot arms', level: 'Advanced', time: '2 weekends', brain: 'ESP32 + PCA9685', sensors: ['IMU on the top plate', 'IMU on the base'],
  honest: 'Hobby servos only have about ±60° of travel and some backlash, so the plate can only tilt about ±15°. Flight simulators use the same idea with hydraulic legs.',
  howItWorks: [
    'Six legs join a fixed base to a moving top plate. Each leg is a servo arm plus a rod with a ball joint at each end.',
    'Any pose of the top plate (x, y, z, roll, pitch, yaw) needs a unique length for each leg. "Inverse kinematics" works the six servo angles out.',
    'An IMU on the base measures how you tipped it; the ESP32 asks the plate to tilt the opposite way, so the top stays level.',
    'A second IMU on the top plate checks the result and corrects small errors (a PID loop).',
  ],
  sequence: [['ESP32', 'Base IMU', 'tilt of the base'], ['ESP32', 'ESP32', 'target pose = level'], ['ESP32', 'ESP32', 'IK: 6 leg angles'], ['ESP32', 'Servo board', '6 angles'], ['ESP32', 'Top IMU', 'still level? fix the error']],
  build: () => {
    const A = new Asm();
    const tiltG = new THREE.Group(); A.root.add(tiltG);
    const BASE = PETG(0x2b2d33), TOP = PETG(0xf2f2f2), MNT = PETG(0xff7a1a);
    const BT = 6; // base plate thickness; it stands on four rubber feet
    const FOOT = 4;
    A.add(tiltG, 'basePlate', cyl(112, BT, BASE, [0, FOOT + BT / 2, 0], 6), 1, [0, -30, 0], 'base');
    for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; A.add(tiltG, 'rubberFoot', cyl(7, FOOT, mat(0x111111, { rough: 0.95 }), [Math.cos(a) * 80, FOOT / 2, Math.sin(a) * 80], 20), 1, [0, -40, 0], 'base.foot' + k); }
    const bTop = FOOT + BT;
    const H = 132;
    const top = new THREE.Group(); top.position.y = H; tiltG.add(top);
    A.add(top, 'topPlate', pins(group('top', cyl(80, 6, TOP, [0, 0, 0], 6), cyl(26, 50, mat(0xcfe8f5, { opacity: 0.4, rough: 0.05 }), [0, 28, 0], 32), cyl(24, 30, mat(0x3a8fd8, { opacity: 0.6 }), [0, 18, 0], 32)), { ribbon: [24, -22, 0], ribbonLow: [14, -70, 6] }), 6, [0, 60, 0], 'topPlate');
    // top IMU: hangs under the plate on two 10 mm nylon spacers, pins pointing up (wired with a ribbon lead)
    const ti = mpu6050(); ti.rotation.x = Math.PI; ti.position.set(36, -3 - 10, 0); A.add(top, 'mpu6050', ti, 6, [0, 30, 0], 'imuTop');
    fasten(A, top, ti, 6, { h: 10, size: 'M3', nylon: true, under: 6, ex: [0, 30, 0], name: 'imuTop' });
    const d = SERVO.MG90S, cx = d.L / 2 - d.off, SY = bTop + 26; // shaft height
    const arms: THREE.Group[] = [], rods: THREE.Group[] = [], baseAnchor: THREE.Vector3[] = [], topAnchor: THREE.Vector3[] = [];
    const rodMat = mat(0xc9ced4, { metal: 0.8, rough: 0.3 }), ballMat = mat(0x2b2d31, { metal: 0.5, rough: 0.4 });
    for (let i = 0; i < 6; i++) {
      const pair = Math.floor(i / 2), side = i % 2 ? 1 : -1;
      const ang = pair * (Math.PI * 2 / 3) + side * 0.42, R = 78;
      const bx = Math.cos(ang) * R, bz = Math.sin(ang) * R;
      // the servo lies on its side, shaft pointing outward; its tabs screw to the face of a printed cradle
      const st = new THREE.Group(); orient(st, [Math.sin(ang) * side, 0, -Math.cos(ang) * side], [Math.cos(ang), 0, Math.sin(ang)]); st.position.set(bx, SY, bz); tiltG.add(st);
      const sv = servo('MG90S'); A.add(st, 'mg90s', sv, 3, [0, 0, 0], 'servo' + i);
      servoTabScrews(A, sv, 'MG90S', 3, 'servo' + i, true, [0, 14, 0]);
      // cradle, built in the servo's frame: local z is vertical (sign depends on the side), y is outward
      const down = (dy: number) => -side * dy; // world height offset → local z
      const zb = down(-(SY - bTop)), zt = down(12);
      const z0 = Math.min(zb, zt), z1 = Math.max(zb, zt), zc0 = -(d.W + 0.6) / 2, zc1 = (d.W + 0.6) / 2;
      const py0 = -d.tabY - d.tabT / 2 - 3, py1 = -d.tabY - d.tabT / 2; // plate behind the tabs (screws come from the shaft side)
      const xa = cx - 19, xb = cx + 19, xc0 = cx - (d.L + 0.6) / 2, xc1 = cx + (d.L + 0.6) / 2;
      const cut = [boxG(xa, xc0, py0, py1, z0, z1), boxG(xc1, xb, py0, py1, z0, z1), boxG(xc0, xc1, py0, py1, z0, Math.min(zc0, zc1) + 0), boxG(xc0, xc1, py0, py1, Math.max(zc0, zc1), z1)];
      // riser under the case, from the plate back to the case end
      const below = side > 0 ? [d.W / 2 + 0.3, z1] : [z0, -d.W / 2 - 0.3];
      cut.push(boxG(cx - d.L / 2, cx + d.L / 2, -d.H, py0, below[0], below[1]));
      const mnt = new THREE.Mesh(mergeGeometries(cut.map(g => (g.index ? g.toNonIndexed() : g))), MNT); mnt.castShadow = true;
      A.add(st, 'servoMount', mnt, 2, [0, -20, 0], 'mount' + i);
      // two M3 screws up through the base into the cradle
      st.updateMatrix();
      for (const [k, lx] of [[0, cx - 12], [1, cx + 12]] as const) { const p = new THREE.Vector3(lx, py0 - 6, down(-(SY - bTop))).applyMatrix4(st.matrix); const s = screwMesh(10, 'M3'); s.rotation.x = Math.PI; s.position.set(p.x, FOOT, p.z); A.add(tiltG, 'm3screw', s, 2, [0, -40, 0], `mount${i}.screw${k}`); }
      // arm on the spline: the arm turns about the shaft (radial axis)
      const arm = new THREE.Group(); arm.position.set(bx + Math.cos(ang) * (3.5 + d.spline + 0.4), SY, bz + Math.sin(ang) * (3.5 + d.spline + 0.4)); arm.rotation.y = -ang; tiltG.add(arm); arms.push(arm);
      A.add(arm, 'horn', group('arm', cyl(4, 3.4, mat(0xdedede), [1.7, 0, 0], 16).rotateZ(Math.PI / 2), box(3.4, 4, 30, mat(0xdedede), [1.7, 0, side * 13], 1)), 4, [10, 0, 0], 'horn' + i);
      baseAnchor.push(new THREE.Vector3(6.9, 0, side * 26));
      const ta = pair * (Math.PI * 2 / 3) + side * 0.8;
      topAnchor.push(new THREE.Vector3(Math.cos(ta) * 66, -3 - 1.5 - 3.5, Math.sin(ta) * 66));
      // rod: M3 threaded rod with a ball link at each end (the ball pins are what touch the arm and the plate)
      const rod = group('rod', cyl(1.6, 1, rodMat, [0, 0, 0], 8)); const bA = new THREE.Mesh(new THREE.SphereGeometry(3.5, 14, 10), ballMat), bB = bA.clone();
      const rg = new THREE.Group(); rg.add(rod, bA, bB); A.add(tiltG, 'rod', rg, 5, [0, 30, 0], 'rod' + i); rods.push(rg);
      // ball stud on the plate underside
      A.add(top, 'ballStud', cyl(2, 1.5, mat(0x9aa0a6, { metal: 0.8 }), [Math.cos(ta) * 66, -3 - 0.75, Math.sin(ta) * 66], 10), 6, [0, 40, 0], 'stud' + i);
    }
    // electronics: ESP32 + base IMU in sockets on a carrier board, servo board on nylon spacers, buck and jack on foam tape
    const es = esp32(); es.position.set(-8, 0, 26); A.add(tiltG, 'esp32', es, 2, [0, 30, 0], 'esp32');
    const crr = carrier(A, tiltG, es, bTop, 2, { size: [91.44, 38.1], offset: [-14, 0], stand: 6, ex: [0, 40, 0], name: 'esp32', under: BT });
    const bi = mpu6050(); bi.position.set(30, es.position.y, 23); A.add(tiltG, 'mpu6050', bi, 2, [0, 20, 0], 'imuBase');
    const bs = socketMesh(8); bs.position.set(24, 1.6, 3.5); A.add(crr.group, 'socket', bs, 2, [0, 20, 0], 'imuBase.socket');
    const c1 = capacitor(1000, 10); A.add(crr.group, 'cap', crr.place(c1, 40, -14), 2, [0, 25, 0], 'esp32.capServo');
    const pc = pca9685('0x40'); pc.position.set(0, bTop + 6, -32); A.add(tiltG, 'pca9685', pc, 2, [0, 30, 0], 'pca');
    fasten(A, tiltG, pc, 2, { h: 6, size: 'M2.5', nylon: true, under: BT, ex: [0, 30, 0], name: 'pca' });
    const jk = barrelJack(); jk.rotation.y = -Math.PI / 2; jk.position.set(-78, bTop + 1, 0); A.add(tiltG, 'usb', jk, 2, [-30, 0, 0], 'usb');
    A.add(tiltG, 'foamTape', box(14, 1, 12, mat(0x3a3a3a, { rough: 0.95 }), [-78, bTop + 0.5, 0]).rotateY(Math.PI / 2), 2, [-30, 0, 0], 'usb.tape');
    const bk2 = buck(); bk2.position.set(44, bTop + 1, -52); A.add(tiltG, 'buck', bk2, 2, [30, 20, 0], 'buck');
    A.add(tiltG, 'foamTape', box(22, 1, 17, mat(0x3a3a3a, { rough: 0.95 }), [44, bTop + 0.5, -52]), 2, [30, 20, 0], 'buck.tape');
    // solve: for each leg, find the arm angle so the rod length is right (bisection), then point the rod
    const ROD = 112;
    const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const solve = () => {
      tiltG.updateMatrixWorld(true); top.updateMatrixWorld(true);
      for (let i = 0; i < 6; i++) {
        const tp = top.localToWorld(topAnchor[i].clone()); const tl = tiltG.worldToLocal(tp.clone());
        let lo = -1.2, hi = 1.2;
        for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; arms[i].rotation.x = mid; arms[i].updateMatrixWorld(true); const e = tiltG.worldToLocal(arms[i].localToWorld(tmpA.copy(baseAnchor[i]))); const dd = e.distanceTo(tl); if ((dd > ROD) === (i % 2 === 0)) lo = mid; else hi = mid; }
        arms[i].updateMatrixWorld(true);
        const e = tiltG.worldToLocal(arms[i].localToWorld(tmpA.copy(baseAnchor[i])));
        const r = rods[i], dir = tmpB.copy(tl).sub(e), len = dir.length(); dir.normalize();
        const [rod, bA, bB] = r.children as THREE.Mesh[];
        bA.position.copy(e); bB.position.copy(tl);
        rod.position.copy(e).add(tl).multiplyScalar(0.5); rod.scale.set(1, len - 6, 1); rod.quaternion.setFromUnitVectors(up, dir);
      }
    };
    solve();
    const acts = actions([{ id: 'wave', label: 'Ocean wave', dur: 5 }, { id: 'twist', label: 'Twist', dur: 3 }, { id: 'bob', label: 'Up and down', dur: 3 }]);
    let t2 = 0;
    const run: RunHooks = {
      controls: [{ id: 'tip', label: 'Tip the base (by hand)', kind: 'toggle', value: 1 }, { id: 'level', label: 'Self-level', kind: 'toggle', value: 1 }, ...acts.controls],
      rest: () => { tiltG.rotation.set(0, 0, 0); top.rotation.set(0, 0, 0); top.position.set(0, H, 0); solve(); acts.reset(); },
      frame: ({ dt, params }) => {
        t2 += dt; const a = acts.tick(dt, params);
        const bx = params.tip > 0 ? 0.16 * Math.sin(t2 * 0.9) : 0, bz = params.tip > 0 ? 0.12 * Math.sin(t2 * 0.63 + 1) : 0;
        tiltG.rotation.set(bx, 0, bz);
        let rx = params.level > 0 ? -bx : 0, rz = params.level > 0 ? -bz : 0, ry = 0, y = H;
        if (a?.id === 'wave') { rx += 0.18 * Math.sin(a.t * 2.4) * a.env; rz += 0.14 * Math.sin(a.t * 1.7) * a.env; y += 8 * Math.sin(a.t * 3) * a.env; }
        if (a?.id === 'twist') ry = 0.35 * Math.sin(a.t * 3) * a.env;
        if (a?.id === 'bob') y += 16 * Math.sin(a.t * 4) * a.env;
        top.rotation.set(rx, ry, rz); top.position.y = y;
        solve();
        const tiltDeg = Math.round(Math.hypot(bx, bz) * 57.3);
        return { status: a ? ({ wave: 'Ocean wave: a smooth roll, pitch and heave mix, like a ship', twist: 'Twist: yaw only, all six legs work together', bob: 'Up and down: all legs stretch at once' } as Record<string, string>)[a.id] : params.level > 0 ? `Base tipped ${tiltDeg}° · plate held level (water stays flat)` : `Base tipped ${tiltDeg}° · levelling off: the plate tips too`, load: 0.6 };
      },
    };
    return { asm: A, camera: [320, 260, 320], target: [0, 70, 0], run };
  },
  parts: {
    mg90s: { name: 'MG90S servo', cat: 'motor', qty: 6, what: 'Small metal-gear servo.', why: 'Each leg\'s length is set by one servo arm.', without: 'That corner sags.', amps: 0.01, runAmps: 0.2, peakAmps: 0.5, rail: 'servo', vin: [4.8, 6] },
    horn: { name: 'Servo arm 26 mm', cat: 'hardware', qty: 6, what: 'Long servo horn.', why: 'Its length sets how far each leg can move.', without: 'No legs.' },
    servoMount: { name: 'Servo cradle', cat: 'printed', qty: 6, what: 'Printed block: the servo lies on it and its tabs screw to the upright face.', why: 'Holds each servo at exactly the same height and angle; two M3 screws from under the base.', without: 'The servos would lie loose on the base.', printed: { material: 'PETG', infill: '40%', time: '40 m each' } },
    ballStud: { name: 'M3 ball stud', cat: 'hardware', qty: 6, what: 'A threaded stud with a ball on it.', why: 'The rod\'s ball link snaps onto it under the top plate.', without: 'Nothing for the rods to hold.' },
    rubberFoot: { name: 'Rubber foot', cat: 'hardware', qty: 4, what: 'Stick-on rubber bumper.', why: 'Gives the screw heads under the base room and stops it sliding.', without: 'It rocks on the screw heads.' },
    rod: { name: 'Push rod with ball joints', cat: 'hardware', qty: 6, what: 'M3 threaded rod, 112 mm, with a ball joint at each end.', why: 'Ball joints let the rods swing in any direction.', without: 'The plate jams.' },
    basePlate: { name: 'Base plate', cat: 'printed', what: 'Printed hexagon.', why: 'Holds six servos in three pairs.', without: 'Nothing to build on.', printed: { material: 'PETG', infill: '30%', time: '3 h' } },
    topPlate: { name: 'Top plate + cup', cat: 'printed', what: 'Printed hexagon with a cup.', why: 'What gets moved.', without: 'Nothing to level.', printed: { material: 'PLA', infill: '20%', time: '2 h' } },
    mpu6050: { logic: 3.3, name: 'MPU-6050 IMU', cat: 'sensor', qty: 2, what: 'Measures tilt.', why: 'One on the base (what you did), one on the plate (did it work?).', without: 'It can\'t know it\'s tipped.', amps: 0.004, rail: '3v3' },
    esp32: ESP32, pca9685: PCA,
    usb: { name: '6 V 3 A power supply', cat: 'power', what: 'Plug-in adapter.', why: 'Six servos plus the ESP32, all on the desk.', without: 'No power.' },
    buck: BUCK,
  },
  nameOf: inst => { const m = inst.match(/^(servo|horn|rod)(\d)$/); if (m) return `Leg ${+m[2] + 1} ${({ servo: 'servo', horn: 'arm', rod: 'rod' } as Record<string, string>)[m[1]]}`; return ({ imuTop: 'Top IMU (address 0x69)', imuBase: 'Base IMU (0x68)' } as Record<string, string>)[inst] ?? null; },
  rails: [{ id: 'servo', name: '6 V 3 A adapter', volts: 6, capA: 3, from: '', kind: 'supply', peakA: 4 }, { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'servo', kind: 'buck', vinMax: 28 }, r3v3],
  wires: [
    ...power('ps', ['usb.+', 'pca.T+'], ['usb.-', 'pca.T-'], '6 V for the six servos', 6, 1.2, 20),
    ...power('pb', ['usb.+', 'buck.IN+'], ['usb.-', 'buck.IN-'], '6 V into the buck', 6, 0.15),
    ...power('be', ['buck.OUT+', 'esp32.VIN'], ['buck.OUT-', 'esp32.GND'], '5 V for the ESP32', 5, 0.15),
    ...i2c('pc', 'pca', 'servo board'), ...i2c('ib', 'imuBase', 'base IMU'), ...i2c('it', 'imuTop', 'top IMU').map(w => ({ ...w, via: ['topPlate.ribbonLow', 'topPlate.ribbon'] })),
    W('ad0', 'esp32.3V3', 'imuTop.AD0', 'orange', 'AD0 high: address 0x69', 'Two identical IMUs on one bus need different addresses.', { volts: 3.3, via: ['topPlate.ribbonLow', 'topPlate.ribbon'] }),
    ...Array.from({ length: 6 }, (_, i): WireDef => W('s' + i, `servo${i}.plug`, `pca.CH${i}`, 'orange', `Leg ${i + 1}`, `Channel ${i}.`, { volts: 6 })),
  ],
  steps: [
    { chapter: 'Base', title: 'Base plate and brains', say: 'ESP32, servo board and the base IMU on the base plate.', why: 'The base IMU measures how you tip it.', add: ['base', 'esp32', 'pca', 'imuBase', 'buck', 'usb', 'esp32.capServo'], wires: ['ps+', 'ps-', 'pb+', 'pb-', 'be+', 'be-', 'pcv', 'pcg', 'pcd', 'pcc', 'ibv', 'ibg', 'ibd', 'ibc'] },
    { chapter: 'Legs', title: 'Six servos in three pairs', say: 'Each pair faces outward, mirror images of each other.', why: 'Pairs spread around the circle make the platform stiff in every direction.', careful: 'Centre all six first: arms horizontal at 1500 µs.', add: ['mount0', 'mount1', 'mount2', 'mount3', 'mount4', 'mount5', 'servo0', 'servo1', 'servo2', 'servo3', 'servo4', 'servo5'], wires: ['s0', 's1', 's2', 's3', 's4', 's5'] },
    { chapter: 'Legs', title: 'Arms and rods', say: 'Long arms on the servos, ball-jointed rods to the top.', why: 'Rods all exactly 112 mm: the maths assumes it.', add: ['horn0', 'horn1', 'horn2', 'horn3', 'horn4', 'horn5', 'rod0', 'rod1', 'rod2', 'rod3', 'rod4', 'rod5'] },
    { chapter: 'Top', title: 'Top plate and its IMU', say: 'Snap the rods onto the plate; the second IMU underneath, AD0 pulled high.', why: 'It reports 0x69, so both IMUs share the bus.', add: ['topPlate', 'stud*', 'imuTop'], wires: ['itv', 'itg', 'itd', 'itc', 'ad0'] },
    { chapter: 'Software', title: 'Inverse kinematics + levelling', say: 'Measure the base tilt, ask for the opposite, solve six angles.', why: 'IK turns "plate pose" into "servo angles".', power: true, code: [[1, 17]] },
  ],
  code: { file: 'stewart.ino', lines: [
    L('// geometry (mm): base anchors B[i], top anchors P[i], arm length a, rod length s', 'Measured from your print.'),
    L('const float a = 26, s = 112, beta[6] = {/* servo arm directions */};'),
    L('float servoAngle(int i, float px, float py, float pz) {', 'One leg: where must its arm point so the rod fits?'),
    L('  float L2 = px*px + py*py + pz*pz - (s*s - a*a);', 'Classic closed-form solution for rotary Stewart platforms.'),
    L('  float M = 2 * a * pz, N = 2 * a * (cos(beta[i]) * px + sin(beta[i]) * py);'),
    L('  return degrees(asin(L2 / sqrt(M*M + N*N)) - atan2(N, M));'),
    L('}'),
    L('void pose(float x, float y, float z, float roll, float pitch, float yaw) {', 'Move the plate to a pose.'),
    L('  for (int i = 0; i < 6; i++) {'),
    L('    Vec p = rotate(P[i], roll, pitch, yaw) + Vec(x, y, z) - B[i];', 'Where this leg\'s top anchor must go, seen from its servo.'),
    L('    setServo(i, servoAngle(i, p.x, p.y, p.z));'),
    L('  }'), L('}'),
    L('void loop() {'),
    L('  float r = baseIMU.roll(), p = baseIMU.pitch();', 'How the base is tipped.'),
    L('  pose(0, 0, 120, -r + pid(topIMU.roll()), -p + pid(topIMU.pitch()), 0);', 'Tilt the other way, then fine-tune from the top IMU.'),
    L('}'),
  ] },
  breaks: [
    { title: 'The plate jerks at the edge of its range', see: 'A sudden twitch when tilted far.', why: 'The IK has no solution there (asin of a number > 1).', fix: 'Clamp the requested pose before solving.' },
    { title: 'Both IMUs read the same', see: 'Levelling does nothing.', why: 'Both at 0x68.', fix: 'Pull AD0 high on the top one.' },
    { title: 'Wobbles around level', see: 'Small oscillation.', why: 'PID gain too high, or servo backlash.', fix: 'Lower Kp, add a little Kd; metal-gear servos.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 4. Pen plotter
// ═════════════════════════════════════════════════════════════════════════════
export const plotter: ProjectDef = {
  id: 'plotter', name: 'Drawing robot (pen plotter)', tagline: 'Two stepper motors move a pen across paper with 0.1 mm precision; a servo lifts it. Feed it an SVG and it draws it, line by line.',
  category: 'Robot arms', level: 'Intermediate', time: '2 weekends', brain: 'Arduino Uno + CNC shield (GRBL)', sensors: ['2 × limit switches'],
  honest: 'This draws a built-in star shape. With a real one you\'d convert drawings to G-code (Inkscape or vpype) and stream them with a G-code sender.',
  howItWorks: [
    'Two stepper motors pull belts: one moves the pen left/right (X), the other moves the whole gantry back/forth (Y). Each step is 1/80 mm.',
    'An SG90 lifts the pen between lines.',
    'The Arduino runs GRBL, free firmware that understands G-code: "G1 X40 Y20" means "draw a straight line to (40, 20)".',
    'At start-up it homes: drives slowly until it presses the limit switches, so it knows where (0, 0) is.',
  ],
  sequence: [['Laptop', 'Uno (GRBL)', 'G-code line by line'], ['Uno (GRBL)', 'Drivers', 'STEP + DIR pulses'], ['Drivers', 'Steppers', 'coil currents'], ['Uno (GRBL)', 'Pen servo', 'pen up / down'], ['Limit switches', 'Uno (GRBL)', 'home reached']],
  build: () => {
    const A = new Asm();
    const FR = mat(0xb9bec6, { metal: 0.7, rough: 0.35 }), PR = PETG(0xe25b2a), DK = PETG(0x2b2d33);
    const BELT = mat(0x1a1a1a, { rough: 0.8 });
    const tg = (geos: THREE.BufferGeometry[], m: THREE.Material) => new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), m);
    const beltLoop = (x0: number, x1: number, r: number, t: number, y0: number, h: number, alongZ: boolean) => {
      const s = new THREE.Shape(); s.moveTo(x0, -r - t); s.lineTo(x1, -r - t); s.absarc(x1, 0, r + t, -Math.PI / 2, Math.PI / 2, false); s.lineTo(x0, r + t); s.absarc(x0, 0, r + t, Math.PI / 2, Math.PI * 1.5, false);
      const hp = new THREE.Path(); hp.moveTo(x0, -r); hp.absarc(x0, 0, r, -Math.PI / 2, -Math.PI * 1.5, true); hp.lineTo(x1, r); hp.absarc(x1, 0, r, Math.PI / 2, -Math.PI / 2, true); hp.lineTo(x0, -r); s.holes.push(hp);
      const g = exXZ(s, h, y0, 0); if (alongZ) g.rotateY(-Math.PI / 2); return g; // x0..x1 along x, or along z when rotated
    };
    // ── base board on rubber feet; paper taped in the middle
    const BT = 13;
    A.add(A.root, 'baseBoard', box(530, 10, 380, mat(0xc9a77a, { rough: 0.8 }), [-40, BT - 5, 0], 1), 1, [0, -30, 0], 'baseBoard');
    [[-295, -175], [215, -175], [-295, 175], [215, 175]].forEach(([x, z], k) => A.add(A.root, 'rubberFoot', cyl(7, 3, mat(0x1a1a1a, { rough: 0.9 }), [x, 1.5, z], 20), 1, [0, -20, 0], 'foot' + k));
    A.add(A.root, 'paper', box(297, 0.5, 210, mat(0xfafafa, { rough: 0.95 }), [0, BT + 0.25, 0]), 1, [0, 10, 0], 'paper');
    // ── Y rails: two 2020 extrusions screwed down from under the board
    for (const [k, z] of [[0, -155], [1, 155]] as const) {
      A.add(A.root, 'frame', box(380, 20, 20, FR, [0, BT + 10, z], 1), 1, [0, 0, z > 0 ? 30 : -30], 'rail' + k);
      [-150, 0, 150].forEach((x, j) => { const s = screwMesh(14, 'M3', 0x2b2d31, true); s.rotation.x = Math.PI; s.position.set(x, 3, z); A.add(A.root, 'm3screw', s, 1, [0, -30, 0], `rail${k}.screw${j}`); });
    }
    const RT = BT + 20;
    // Y motor: hangs under a printed mount at the −x end of the −z rail, shaft up; belt to an idler at the far end
    const YM = { x: -215, z: -155 }, MF = BT + 40;
    const motorPlate = (x0: number, x1: number, z0: number, z1: number, cx: number, cz: number, y: number) => { const s = new THREE.Shape(); s.moveTo(x0, z0); s.lineTo(x1, z0); s.lineTo(x1, z1); s.lineTo(x0, z1); s.closePath(); s.holes.push(circleHole(cx, cz, 11.5)); return exXZ(s, 5, y, 0); };
    A.add(A.root, 'motorMount', tg([motorPlate(YM.x - 23, YM.x + 23, YM.z - 23, YM.z + 23, YM.x, YM.z, MF), boxG(YM.x - 23, YM.x + 23, BT, MF, YM.z - 26, YM.z - 23), boxG(YM.x - 23, YM.x + 23, BT, MF, YM.z + 23, YM.z + 26)], DK), 2, [-30, 0, 0], 'motorY.mount');
    const my = nema17(40); orient(my, [1, 0, 0], [0, 0, -1]); my.position.set(YM.x, MF, YM.z); (my.children[3] as THREE.Mesh).userData.noPhys = true; A.add(A.root, 'nema17', my, 2, [-40, 40, 0], 'motorY');
    [[-15.5, -15.5], [15.5, -15.5], [-15.5, 15.5], [15.5, 15.5]].forEach(([dx, dz], k) => { const s = screwMesh(8, 'M3'); s.position.set(YM.x + dx, MF + 5, YM.z + dz); A.add(A.root, 'm3screw', s, 2, [0, 30, 0], 'motorY.screw' + k); });
    const PY = MF + 5.5;
    const pul = (x: number, y: number, z: number) => { const g = group('pulley', cyl(6.4, 8, mat(0xc9ced4, { metal: 0.8, rough: 0.3 }), [0, 4, 0], 20), cyl(8, 1, mat(0xc9ced4, { metal: 0.8, rough: 0.3 }), [0, 0.5, 0], 20), cyl(8, 1, mat(0xc9ced4, { metal: 0.8, rough: 0.3 }), [0, 7.5, 0], 20)); g.position.set(x, y, z); g.userData.fit = true; return g; };
    A.add(A.root, 'pulley', pul(YM.x, PY, YM.z), 2, [0, 30, 0], 'motorY.pulley');
    A.add(A.root, 'idlerBlock', box(16, PY - BT, 30, DK, [205, (BT + PY) / 2, YM.z], 1), 2, [30, 0, 0], 'idlerY');
    A.add(A.root, 'pulley', pul(205, PY, YM.z), 2, [30, 30, 0], 'idlerY.pulley');
    { const s = screwMesh(14, 'M3'); s.position.set(205, PY + 8, YM.z); A.add(A.root, 'm3screw', s, 2, [30, 40, 0], 'idlerY.screw'); }
    const yb = new THREE.Mesh(beltLoop(YM.x, 205, 6.4, 1.2, PY + 1.5, 6, false), BELT); yb.position.z = YM.z; yb.userData.fit = true; // clamped in the gantry end block
    A.add(A.root, 'belt', group('beltY', yb), 3, [0, 20, 0], 'beltY');
    // ── gantry: two printed end blocks sliding on the rails, a 2020 beam between them
    const gantry = new THREE.Group(); A.root.add(gantry);
    const EB = 95, BY0 = 70, BY1 = 90;
    for (const [k, s] of [[0, -1], [1, 1]] as const) {
      const z0 = s < 0 ? -169 : 141, z1 = z0 + 28;
      A.add(gantry, 'gantryEnd', tg([boxG(-22, 22, RT, EB, z0, z1), boxG(-22, 22, RT - 10, RT, z0, z0 + 4), boxG(-22, 22, RT - 10, RT, z1 - 4, z1)], PR), 3, [0, 30, s * 30], 'gantry.end' + k);
      const sc = screwMesh(16, 'M3'); sc.rotation.x = s < 0 ? -Math.PI / 2 : Math.PI / 2; sc.position.set(0, 80, s < 0 ? z0 : z1); A.add(gantry, 'm3screw', sc, 3, [0, 0, s * 40], `gantry.end${k}.screw`);
    }
    A.add(gantry, 'gantryRail', box(20, BY1 - BY0, 282, FR, [0, (BY0 + BY1) / 2, 0], 1), 3, [0, 40, 0], 'gantry');
    // X motor under a plate on the −z end block; idler on a plate on the +z end block; belt along the beam
    const XZ = -190, XF = EB;
    A.add(gantry, 'motorMount', new THREE.Mesh(motorPlate(-23, 23, -213, -140, 0, XZ, XF), DK), 4, [0, 30, -30], 'motorX.mount');
    const mx = nema17(40); orient(mx, [1, 0, 0], [0, 0, -1]); mx.position.set(0, XF, XZ); (mx.children[3] as THREE.Mesh).userData.noPhys = true; A.add(gantry, 'nema17', mx, 4, [0, 40, -40], 'motorX');
    [[-15.5, -15.5], [15.5, -15.5], [-15.5, 15.5], [15.5, 15.5]].forEach(([dx, dz], k) => { const s = screwMesh(8, 'M3'); s.position.set(dx, XF + 5, XZ + dz); A.add(gantry, 'm3screw', s, 4, [0, 30, 0], 'motorX.screw' + k); });
    const PX = XF + 5.5;
    A.add(gantry, 'pulley', pul(0, PX, XZ), 4, [0, 30, 0], 'motorX.pulley');
    A.add(gantry, 'idlerBlock', box(44, 5, 34, DK, [0, EB + 2.5, 158], 1), 4, [0, 30, 30], 'idlerX');
    A.add(gantry, 'pulley', pul(0, PX, 165), 4, [0, 30, 30], 'idlerX.pulley');
    { const s = screwMesh(14, 'M3'); s.position.set(0, PX + 8, 165); A.add(gantry, 'm3screw', s, 4, [0, 40, 30], 'idlerX.screw'); }
    const xb = new THREE.Mesh(beltLoop(XZ, 165, 6.4, 1.2, PX + 1.5, 6, true), BELT); xb.userData.fit = true;
    A.add(gantry, 'belt', group('beltX', xb), 4, [0, 20, 0], 'beltX');
    // X limit switch on the −z end block, below the beam: the carriage's front plate presses it
    const lx = limitSwitch(); lx.rotation.x = Math.PI / 2; lx.position.set(13, 55, -141); A.add(gantry, 'limitSwitch', lx, 6, [0, 0, 20], 'limX');
    [-6, 6].forEach((dx, k) => { const s = screwMesh(10, 'M2', 0x9aa0a6); s.rotation.x = -Math.PI / 2; s.position.set(13 + dx, 55, -131); A.add(gantry, 'm2screw', s, 6, [0, 0, 30], `limX.screw${k}`); });
    // ── carriage: printed block wrapping the beam; front plate with two pen guides; servo plate on top; belt clamp
    const carriage = new THREE.Group(); gantry.add(carriage);
    const sg = SERVO.SG90, XS = 20, YS = EB + 11, ZS = -21 + sg.tabY + sg.tabT / 2, PENX = 36;
    const ring = (y: number) => { const s = new THREE.Shape(); s.moveTo(16, -8); s.lineTo(44, -8); s.lineTo(44, 8); s.lineTo(16, 8); s.closePath(); s.holes.push(circleHole(PENX, 0, 4.6)); return exXZ(s, 4, y, 0); };
    const cx0 = XS - sg.W / 2 - 0.5, cx1 = XS + sg.W / 2 + 0.5, cy0 = YS - sg.off - 0.5, cy1 = YS + (sg.L - sg.off) + 0.5;
    const cm = tg([boxG(-16, 34, BY1, EB, -24, 24), boxG(-16, -10, 65, BY1, -24, 24), boxG(10, 16, 35, BY1, -24, 24), ring(45), ring(75),
      boxG(10, cx0, EB, EB + 34, -24, -21), boxG(cx1, 34, EB, EB + 34, -24, -21), boxG(cx0, cx1, EB, cy0, -24, -21), boxG(cx0, cx1, cy1, EB + 34, -24, -21),
      boxG(-10, 10, EB, EB + 13, -6, 6)], PR);
    A.add(carriage, 'carriage', cm, 5, [0, 40, 0], 'carriage');
    const ps = servo('SG90'); orient(ps, [0, 1, 0], [0, 0, 1]); ps.position.set(XS, YS, ZS); A.add(carriage, 'sg90', ps, 5, [0, 30, -20], 'penServo');
    servoTabScrews(A, ps, 'SG90', 5, 'penServo', true, [0, 0, 18]);
    const hornG = new THREE.Group(); hornG.position.set(XS, YS, ZS + 3.5 + sg.spline); carriage.add(hornG);
    A.add(hornG, 'horn', orient(horn(16), [1, 0, 0], [0, 0, 1]), 5, [0, 0, 20], 'penServo.horn');
    // pen: slides in the two guides; a collar near the top has a ledge the horn lifts
    const penG = new THREE.Group(); penG.position.set(PENX, BT + 0.5, 0); carriage.add(penG);
    A.add(penG, 'pen', group('pen', cyl(4.2, 94, mat(0x1d3fa8), [0, 53, 0], 14), cyl(1.5, 6, mat(0x111111), [0, 3, 0], 10, 0.4)), 5, [0, 40, 0], 'penBody');
    const LED = YS + 1.8 + 0.2 - (BT + 0.5);
    const col = new THREE.Shape(); col.absarc(0, 0, 8, 0, Math.PI * 2, false); col.holes.push(circleHole(0, 0, 4.2));
    A.add(penG, 'penCollar', tg([exXZ(col, 3, LED, 0), boxG(-4, 4, LED, LED + 3, -11, -7)], DK), 5, [0, 40, 0], 'penBody.collar');
    // ── electronics: Uno on standoffs, CNC shield plugged on top, 12 V jack on foam tape
    const uno = arduinoUno(); uno.position.set(-268, BT + 6, 60); A.add(A.root, 'arduinoUno', uno, 7, [-40, 20, 0], 'uno');
    fasten(A, A.root, uno, 7, { h: 6, nylon: true, under: 10, ex: [-30, 20, 0], name: 'uno' });
    const sh = cncShield(); sh.position.set(-268, BT + 6 + 13, 60); sh.userData.fit = true; A.add(A.root, 'cncShield', sh, 7, [-40, 50, 0], 'shield');
    const pj = barrelJack(); pj.rotation.y = -Math.PI / 2; pj.position.set(-280, BT + 1, 140); A.add(A.root, 'psu', pj, 7, [-30, 0, 0], 'psu');
    A.add(A.root, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-280, BT + 0.5, 140]), 7, [-30, 0, 0], 'psu.tape');
    // Y limit switch on top of the +z rail: the gantry end block presses it at x home
    const ly = limitSwitch(); ly.position.set(-180.5, RT, 155); A.add(A.root, 'limitSwitch', ly, 8, [0, 20, 0], 'limY');
    [-6, 6].forEach((dx, k) => { const s = screwMesh(10, 'M2', 0x9aa0a6); s.position.set(-180.5 + dx, RT + 10, 155); A.add(A.root, 'm2screw', s, 8, [0, 30, 0], `limY.screw${k}`); });
    // the drawing: a star traced as a polyline; trail grows as the pen moves
    const pts: [number, number][] = []; for (let k = 0; k <= 10; k++) { const r = k % 2 ? 40 : 95, a = (k / 10) * Math.PI * 2 - Math.PI / 2; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const props = new THREE.Group(); const trailGeo = new THREE.BufferGeometry(); const trailPos = new Float32Array(3000 * 3); trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setDrawRange(0, 0);
    const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0x1d3fa8 })); props.add(trail);
    let n = 0, s = 0, seg = 0, penDown = 0;
    const PEN0 = BT + 0.5;
    const setPen = (up: number) => { penG.position.y = PEN0 + up; hornG.rotation.z = Math.asin(Math.min(1, up / 16)); };
    const acts = actions([{ id: 'home', label: 'Home (find 0,0)', dur: 3 }, { id: 'clear', label: 'New sheet', dur: 0.2 }]);
    const run: RunHooks = {
      controls: [{ id: 'draw', label: 'Draw', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Speed', kind: 'slider', min: 0.5, max: 3, step: 0.1, value: 1.2 }, ...acts.controls],
      rest: () => { gantry.position.x = 0; carriage.position.z = 0; setPen(0); n = 0; seg = 0; s = 0; penDown = 0; trailGeo.setDrawRange(0, 0); acts.reset(); },
      frame: ({ dt, params }) => {
        const a = acts.tick(dt, params);
        if (a?.id === 'clear') { n = 0; seg = 0; s = 0; trailGeo.setDrawRange(0, 0); }
        if (a?.id === 'home') { setPen(6); penDown = 0; gantry.position.x += (-148 - gantry.position.x) * Math.min(1, dt * 2); carriage.position.z += (-105 - carriage.position.z) * Math.min(1, dt * 2); return { status: 'Homing: creeping toward the limit switches', load: 0.5 }; }
        if (params.draw <= 0 || seg >= pts.length - 1) { setPen(6); penDown = 0; return { status: seg >= pts.length - 1 ? 'Done: press "New sheet" to draw again' : 'Paused', load: 0.2 }; }
        const [x0, z0] = pts[seg], [x1, z1] = pts[seg + 1], len = Math.hypot(x1 - x0, z1 - z0);
        s += dt * 60 * params.speed; penDown = Math.min(1, penDown + dt * 4);
        const k = Math.min(1, s / len); const x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k;
        gantry.position.x = x - PENX; carriage.position.z = z; setPen(6 * (1 - penDown));
        if (penDown >= 1 && n < 3000) { trailPos.set([x, BT + 0.7, z], n * 3); n++; trailGeo.setDrawRange(0, n); trailGeo.attributes.position.needsUpdate = true; }
        if (k >= 1) { seg++; s = 0; }
        return { status: `Drawing a star · G1 X${x.toFixed(1)} Y${z.toFixed(1)} · ${seg + 1}/${pts.length - 1} lines`, load: 0.7 };
      },
    };
    return { asm: A, camera: [420, 460, 420], target: [-30, 40, 0], run, props };
  },
  parts: {
    nema17: { name: 'NEMA 17 stepper motor', cat: 'motor', qty: 2, what: 'A motor that moves in exact 1.8° steps.', why: 'Counting steps = knowing exactly where the pen is, no sensor needed.', without: 'No movement.', specs: [['Steps', '200 per turn'], ['Current', '≈ 1 A per coil']], amps: 0, runAmps: 0.4, peakAmps: 0.8, rail: 'm12', vin: [8, 24] },
    sg90: { name: 'SG90 servo (pen lift)', cat: 'motor', what: 'Tiny servo.', why: 'Lifts the pen between lines.', without: 'One continuous scribble.', amps: 0.01, runAmps: 0.05, peakAmps: 0.3, rail: 'l5', vin: [4.8, 6] },
    arduinoUno: { logic: 5, pinMaxmA: 20, name: 'Arduino Uno', cat: 'brain', what: 'The classic Arduino.', why: 'Runs GRBL, the free firmware that turns G-code into steps.', without: 'Nothing reads the drawing.', amps: 0.05, rail: 'l5' },
    cncShield: { name: 'CNC shield v3 + 2 × A4988', cat: 'brain', what: 'A board that plugs onto the Uno and holds the stepper drivers.', why: 'Each A4988 turns STEP/DIR pulses into stepper coil currents.', without: 'Arduino pins can\'t drive steppers directly.', specs: [['Microstepping', '1/16 (jumpers)'], ['Current limit', 'set with the pot: Vref ≈ 0.6 V']] },
    limitSwitch: { name: 'Limit switch', cat: 'sensor', qty: 2, what: 'A tiny lever switch.', why: 'Homing: the plotter finds (0,0) by touching them.', without: 'It doesn\'t know where the paper starts.' },
    frame: { name: '2020 Y rails', cat: 'hardware', qty: 2, what: '380 mm aluminium extrusions, screwed down through the base board.', why: 'Stiff and parallel: wobble shows up in every line.', without: 'Wobbly drawings.' },
    baseBoard: { name: 'Base board', cat: 'hardware', what: '10 mm MDF, 530 × 380 mm, on rubber feet.', why: 'Flat drawing surface and one reference for both axes.', without: 'Out-of-square drawings.' },
    gantryEnd: { name: 'Gantry end blocks', cat: 'printed', qty: 2, what: 'Printed sliders that straddle each rail.', why: 'Carry the beam; one clamps the Y belt.', without: '...', printed: { material: 'PETG', infill: '40%', time: '1 h 30 m each' } },
    motorMount: { name: 'Motor plates', cat: 'printed', qty: 2, what: 'Plates the steppers hang from by four M3 screws.', why: 'Keep each pulley in line with its belt.', without: '...', printed: { material: 'PETG', infill: '40%', time: '1 h each' } },
    idlerBlock: { name: 'Idler mounts', cat: 'printed', qty: 2, what: 'Post / plate for the idler pulleys.', why: 'The far end of each belt loop.', without: '...', printed: { material: 'PETG', infill: '40%', time: '30 m each' } },
    pulley: { name: 'GT2 pulleys', cat: 'hardware', qty: 4, what: '20-tooth pulleys on the motors, toothless idlers at the far ends.', why: 'Turn rotation into belt travel: 40 mm per motor turn.', without: '...' },
    belt: { name: 'GT2 belt (6 mm)', cat: 'hardware', qty: 2, what: 'Closed loops, one per axis.', why: 'No slip, no backlash to speak of.', without: '...' },
    penCollar: { name: 'Pen collar', cat: 'printed', what: 'Ring on the pen with a ledge.', why: 'The servo horn lifts the pen by this ledge; gravity puts it back down.', without: 'The pen can\'t lift.', printed: { material: 'PLA', infill: '30%', time: '10 m' } },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Single arm horn.', why: 'Lifts the collar.', without: '...' },
    gantryRail: { name: 'Gantry beam', cat: 'hardware', what: '2020 extrusion bolted between the end blocks.', why: 'Carries the pen across the X axis.', without: 'Only one axis.' },
    carriage: { name: 'Pen carriage', cat: 'printed', what: 'Printed block sliding on the beam, with two pen guides, a servo plate and the belt clamp.', why: 'Holds the pen and its lift servo.', without: 'No pen.', printed: { material: 'PETG', infill: '40%', time: '2 h' } },
    pen: { name: 'Pen', cat: 'hardware', what: 'Any fine-liner.', why: 'It draws.', without: 'Air drawing.' },
    paper: { name: 'A4 paper', cat: 'hardware', what: 'Paper, taped down.', why: '297 × 210 mm drawing area.', without: '...' },
    psu: { name: '12 V 3 A power supply', cat: 'power', what: 'Plug-in adapter.', why: 'Steppers run on 12 V.', without: 'No motion.' },
  },
  nameOf: inst => ({ motorX: 'X stepper (pen left/right)', motorY: 'Y stepper (gantry)', limX: 'X limit switch', limY: 'Y limit switch', penServo: 'Pen-lift servo' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'm12', name: '12 V 3 A adapter', volts: 12, capA: 3, from: '', kind: 'supply' }, { id: 'l5', name: 'Uno 5 V (USB)', volts: 5, capA: 0.5, from: '', kind: 'usb' }],
  wires: [
    ...power('ps', ['psu.+', 'shield.12V+'], ['psu.-', 'shield.12V-'], '12 V for the stepper drivers', 12, 0.8, 20),
    W('mx', 'shield.XMOT', 'motorX.plug', 'grey', 'X stepper (4 wires: coil A and coil B)', 'The driver energises the coils in turn.', { volts: 12, amps: 0.4 }),
    W('my', 'shield.YMOT', 'motorY.plug', 'grey', 'Y stepper', 'Same.', { volts: 12, amps: 0.4 }),
    W('lx', 'shield.XLIM', 'limX.NO', 'green', 'X limit switch', 'Pressed = at X home.', { volts: 5 }), W('lxg', 'shield.GND', 'limX.C', 'black', 'Switch ground', 'Common.', { volts: 0 }),
    W('ly', 'shield.YLIM', 'limY.NO', 'green', 'Y limit switch', 'Pressed = at Y home.', { volts: 5 }), W('lyg', 'shield.GND', 'limY.C', 'black', 'Switch ground', 'Common.', { volts: 0 }),
    W('ug', 'uno.GND', 'shield.GND', 'black', 'Shared ground (the shield plugs onto the Uno)', 'Through the stacking headers.', { volts: 0 }),
    W('sv', 'shield.SERVO', 'penServo.plug', 'orange', 'Pen servo (Z+ end-stop pin, servo build of GRBL)', 'A GRBL fork maps "Z up / Z down" to servo angles.', { volts: 5, amps: 0.05 }),
  ],
  steps: [
    { chapter: 'Frame', title: 'Base, rails and paper', say: 'Feet under the base board, both Y rails screwed down parallel, an A4 sheet taped in the middle.', why: 'Out-of-square = slanted drawings.', add: ['baseBoard', 'foot0', 'foot1', 'foot2', 'foot3', 'rail0', 'rail1', 'paper'] },
    { chapter: 'Axes', title: 'Y motor, idler and belt', say: 'Stepper hanging under its plate at one end, idler at the other, belt loop between.', why: 'Y moves the whole gantry back and forth.', add: ['motorY', 'idlerY', 'beltY'] },
    { chapter: 'Axes', title: 'Gantry', say: 'End blocks on the rails, beam bolted between them; the −z block clamps the Y belt.', why: 'Square the beam to the rails before tightening.', add: ['gantry.end0', 'gantry.end1', 'gantry'] },
    { chapter: 'Axes', title: 'X motor and belt', say: 'Second stepper on the gantry end, idler at the far end, belt along the beam.', why: 'X moves the pen along the gantry.', add: ['motorX', 'idlerX', 'beltX'] },
    { chapter: 'Axes', title: 'Carriage, pen and lift servo', say: 'Carriage on the beam with the belt clamped; pen through both guides; SG90 in its plate with the horn under the collar ledge.', why: 'Gravity holds the pen on the paper; the servo only has to lift it.', add: ['carriage', 'penBody', 'penServo'] },
    { chapter: 'Electronics', title: 'Uno + CNC shield', say: 'Uno on nylon spacers, shield plugged on top, two A4988s in the X and Y sockets.', why: 'Set each driver\'s current with its little pot first.', careful: 'Never unplug a stepper while powered: it kills the driver.', add: ['uno', 'shield', 'psu'], wires: ['ps+', 'ps-', 'ug', 'mx', 'my', 'sv'] },
    { chapter: 'Electronics', title: 'Limit switches', say: 'X switch under the beam at the motor end, Y switch on top of a rail.', why: '$H homing finds (0,0) every time.', add: ['limX', 'limY'], wires: ['lx', 'lxg', 'ly', 'lyg'] },
    { chapter: 'Software', title: 'GRBL settings and a drawing', say: 'Flash GRBL (servo version), set steps/mm, home, then stream G-code.', why: 'Steps/mm turns millimetres into motor steps.', power: true, code: [[1, 12]] },
  ],
  code: { file: 'star.gcode', lines: [
    L('$100=80', 'X steps per mm: 200 steps × 16 microsteps ÷ 40 mm per turn (20-tooth GT2 pulley).'),
    L('$101=80', 'Same for Y.'),
    L('$22=1', 'Enable homing.'),
    L('$H', 'Home: creep to the limit switches.'),
    L('G21 G90', 'Millimetres, absolute positions.'),
    L('M3 S0', 'Pen up (servo build: S0 = up).'),
    L('G0 X148 Y10', 'Travel to the first point, pen up.'),
    L('M3 S90', 'Pen down.'),
    L('G1 X171 Y73 F3000', 'Draw at 3000 mm/min.'),
    L('G1 X238 Y73'),
    L('G1 X184 Y112   ; … and so on round the star'),
    L('M3 S0', 'Pen up at the end.'),
  ] },
  breaks: [
    { title: 'Circles come out as ovals', see: 'Squashed shapes.', why: 'Steps/mm wrong on one axis, or a loose belt.', fix: 'Draw a 100 mm square, measure, correct $100/$101; tighten belts.' },
    { title: 'Motors buzz but don\'t turn', see: 'Humming, no movement.', why: 'Driver current too low or acceleration too high.', fix: 'Raise Vref a little; lower $120/$121.' },
    { title: 'Lines have gaps', see: 'Pen skips.', why: 'Pen lift too high or paper not flat.', fix: 'Adjust servo angles; tape the paper on all edges.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 5. Tic-tac-toe robot with Claude + camera
// ═════════════════════════════════════════════════════════════════════════════
export const ttt: ProjectDef = {
  id: 'tictactoe', name: 'Tic-tac-toe robot (Claude plays you)', tagline: 'A SCARA arm with an electromagnet plays real tic-tac-toe with steel-backed tokens. A camera reads the board; Claude decides the move and chats about it.',
  category: 'AI robots', level: 'Advanced', time: '2–3 weekends', brain: 'Raspberry Pi Zero 2 W + Claude API', sensors: ['Camera above the board'],
  honest: 'Tic-tac-toe is easy to solve without AI; Claude is here to explain its moves and trash-talk, and to show how vision + reasoning + a robot fit together. The game in the simulator is scripted. Each move costs a tiny amount of API credit.',
  howItWorks: [
    'A camera looks down at the 3 × 3 board. The Pi sends the photo to Claude and asks: "where are the X and O tokens, and what\'s your best move?"',
    'Claude replies with structured JSON: the board it sees, its move, and one cheeky sentence. The code double-checks that the move is legal.',
    'The arm is a SCARA: two horizontal joints (shoulder and elbow) like your arm on a table, plus a servo that lowers the magnet.',
    'Inverse kinematics turns the square\'s x, y into two angles. The MOSFET switches the electromagnet on to pick a token and off to drop it. The diode protects against the coil\'s kick.',
  ],
  sequence: [['Pi', 'Camera', 'photo of the board'], ['Pi', 'Claude API', 'photo + "your move?"'], ['Claude API', 'Pi', '{board, move, quip}'], ['Pi', 'Pi', 'check move is legal; IK'], ['Pi', 'Servo board', 'shoulder, elbow, lift'], ['Pi', 'MOSFET', 'magnet on / off']],
  build: () => {
    const A = new Asm();
    const DK = PETG(0x2b2d33), WH = PETG(0xf0eee8);
    const tg = (geos: THREE.BufferGeometry[], m: THREE.Material) => new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), m);
    const BT = 12;
    A.add(A.root, 'baseBoard', group('base', box(400, BT, 260, mat(0x8a6a4a, { rough: 0.8 }), [0, BT / 2, 0], 3)), 1, [0, -30, 0], 'board');
    // grid: 3 × 3 squares of 50 mm, centres at x = 30/80/130, z = −50/0/50 (all inside the arm's reach)
    const grid = new THREE.Group();
    for (let i = 1; i < 3; i++) { grid.add(box(150, 0.6, 3, mat(0x222222), [80, BT + 0.3, -75 + i * 50])); grid.add(box(3, 0.6, 150, mat(0x222222), [5 + i * 50, BT + 0.3, 0])); }
    A.add(A.root, 'grid', grid, 1, [0, 10, 0], 'gridLines');
    const tray = new THREE.Shape(); tray.absarc(0, 0, 24, 0, Math.PI * 2, false); tray.holes.push(circleHole(0, 0, 21));
    A.add(A.root, 'tokenTray', (() => { const m = new THREE.Mesh(exXZ(tray, 8, BT, 0), DK); m.position.set(-20, 0, 100); return m; })(), 1, [0, 20, 0], 'tray');
    // ── shoulder: MG996R shaft-up in a printed tower; link1 bolted to its round horn
    const SHX = -60;
    const tw = servoTower(A, A.root, 'MG996R', [SHX, BT, 0], 2, 'shoulder', { baseT: BT, color: 0x2b2d33 });
    const sh = new THREE.Group(); sh.position.set(SHX, tw.tipY, 0); A.root.add(sh);
    A.add(sh, 'hornRound', horn(22), 2, [0, 20, 0], 'shoulder.horn');
    const sm = SERVO.MG90S, L1 = 110, L1Y = 1.8, L1T = 6;
    const l1S = new THREE.Shape(); l1S.moveTo(-15, -15); l1S.lineTo(L1 + 12, -15); l1S.lineTo(L1 + 12, 15); l1S.lineTo(-15, 15); l1S.closePath();
    const ecx = L1 - (sm.L - sm.off) - 0.5, ecx1 = L1 + sm.off + 0.5;
    l1S.holes.push(rotRectHole((ecx + ecx1) / 2, 0, ecx1 - ecx, sm.W + 1, 0));
    A.add(sh, 'link1', new THREE.Mesh(exXZ(l1S, L1T, L1Y, 0), WH), 3, [0, 30, 0], 'link1');
    [-7, 7].forEach((x, k) => { const s = screwMesh(8, 'M2'); s.position.set(x, L1Y + L1T, 0); A.add(sh, 'm2screw', s, 3, [0, 40, 0], 'link1.screw' + k); });
    // elbow: MG90S hangs through link1 by its tabs, case pointing back along the link, shaft up
    const elS = servo('MG90S'); elS.rotation.y = Math.PI; elS.position.set(L1, L1Y + L1T + sm.tabT / 2 + sm.tabY, 0); A.add(sh, 'mg90s', elS, 3, [0, 30, 0], 'elbowServo');
    servoTabScrews(A, elS, 'MG90S', 3, 'elbowServo');
    const el = new THREE.Group(); el.position.set(L1, elS.position.y + 3.5 + sm.spline, 0); sh.add(el);
    A.add(el, 'horn', horn(16), 4, [0, 20, 0], 'elbowServo.horn');
    // link2 with an end pad; the lift servo hangs under the pad (shaft along +z) and swings a lever that carries the magnet
    const sg = SERVO.SG90, L2Y = 1.8, L2T = 6, LEV = 40, DOWN = -0.62, XS = 100 - LEV * Math.cos(DOWN), ZS = -5.5;
    const YS = L2Y - (sg.L / 2 - sg.off + sg.tabL / 2) - 0.5; // lift servo shaft height (el frame): its tabs end just under link2
    A.add(el, 'link2', tg([boxG(-12, 80, L2Y, L2Y + L2T, -11, 11), boxG(50, 80, L2Y, L2Y + L2T, -16, -11)], WH), 4, [0, 30, 0], 'link2');
    [-6, 6].forEach((x, k) => { const s = screwMesh(8, 'M2'); s.position.set(x, L2Y + L2T, 0); A.add(el, 'm2screw', s, 4, [0, 40, 0], 'link2.screw' + k); });
    // plate under the pad: tabs against its +z face, case through a window
    const pz1 = ZS - sg.tabY - sg.tabT / 2, pz0 = pz1 - 3;
    const wx0 = XS - sg.W / 2 - 0.5, wx1 = XS + sg.W / 2 + 0.5, wy0 = YS - sg.off - 0.5, wy1 = YS + (sg.L - sg.off) + 0.5;
    A.add(el, 'liftMount', tg([boxG(52, wx0, YS - 14, L2Y, pz0, pz1), boxG(wx1, 80, YS - 14, L2Y, pz0, pz1), boxG(wx0, wx1, YS - 14, wy0, pz0, pz1), boxG(wx0, wx1, wy1, L2Y, pz0, pz1)], DK), 4, [0, -20, -20], 'liftServo.mount');
    const lift = servo('SG90'); orient(lift, [0, 1, 0], [0, 0, 1]); lift.position.set(XS, YS, ZS); A.add(el, 'sg90', lift, 4, [0, 0, -20], 'liftServo');
    servoTabScrews(A, lift, 'SG90', 4, 'liftServo', true, [0, 0, 18]);
    const lev = new THREE.Group(); lev.position.set(XS, YS, ZS + 3.5 + sg.spline); el.add(lev);
    A.add(lev, 'horn', orient(horn(16), [1, 0, 0], [0, 0, 1]), 4, [0, 0, 20], 'liftServo.horn');
    A.add(lev, 'liftLever', group('lever', box(LEV + 8, 6, 4, DK, [LEV / 2, 0, 1.8 + 2], 2)), 4, [0, 0, 25], 'liftServo.lever');
    // magnet on an M3 pivot at the lever tip: gravity keeps it hanging straight down
    const mgG = new THREE.Group(); mgG.position.set(LEV, 0, 0); lev.add(mgG);
    const mg = electromagnet(); mg.position.set(0, -3.5, 1.8 - 3); A.add(mgG, 'electromagnet', mg, 4, [0, -30, 0], 'magnet');
    { const s = screwMesh(10, 'M3'); s.rotation.x = Math.PI / 2; s.position.set(0, 0, 5.8); A.add(mgG, 'm3screw', s, 4, [0, 0, 20], 'magnet.pivot'); }
    const setLift = (th: number) => { lev.rotation.z = th; mgG.rotation.z = -th; };
    setLift(0.3);
    // ── camera mast at the back, camera looking straight down at the grid centre
    const MX = 80, MZ = -118, MH = 312;
    A.add(A.root, 'mast', tg([boxG(MX - 20, MX + 20, BT, BT + 5, MZ - 10, MZ + 20), boxG(MX - 7, MX + 7, BT + 5, MH, MZ - 7, MZ + 7), boxG(MX - 7, MX + 7, MH, MH + 14, MZ - 7, 15), boxG(MX - 14, MX + 14, MH, MH + 5, -20, 15)], DK), 5, [0, 0, -40], 'mast');
    [[-14, 0], [14, 0]].forEach(([dx, dz], k) => { const s = screwMesh(14, 'M3', 0x2b2d31, true); s.rotation.x = Math.PI; s.position.set(MX + dx, 0, MZ + 8 + dz); A.add(A.root, 'm3screw', s, 5, [0, -30, 0], 'mast.screw' + k); });
    const cam = piCamera(); orient(cam, [1, 0, 0], [0, -1, 0]); cam.position.set(MX, MH - 4, 0); A.add(A.root, 'piCamera', cam, 5, [0, 30, 0], 'cam');
    fasten(A, A.root, cam, 5, { h: 4, size: 'M2', nylon: true, ex: [0, 20, 0], name: 'cam' });
    // ── electronics on the −x end: Pi Zero, servo board, magnet driver perfboard, buck and jack
    const pi = piZero(); pi.position.set(-150, BT + 6, 75); A.add(A.root, 'piZero', pi, 6, [0, 30, 0], 'pi');
    fasten(A, A.root, pi, 6, { h: 6, size: 'M2.5', nylon: true, under: BT, ex: [0, 20, 0], name: 'pi' });
    const pc = pca9685('0x40'); pc.position.set(-150, BT + 6, -30); A.add(A.root, 'pca9685', pc, 6, [0, 30, 0], 'pca');
    fasten(A, A.root, pc, 6, { h: 6, size: 'M3', nylon: true, under: BT, ex: [0, 20, 0], name: 'pca' });
    const pb = perfboardMesh(43.18, 30.48); const pbg = group('perf', pb); pbg.userData.holes = pb.userData.holes; pbg.position.set(-150, BT + 6, -100); A.add(A.root, 'perfboard', pbg, 6, [0, 25, 0], 'fet.perf');
    fasten(A, A.root, pbg, 6, { h: 6, under: BT, ex: [0, 20, 0], name: 'fet.perf', holes: pb.userData.holes });
    const PY = BT + 6 + 1.6;
    const on = (o: THREE.Object3D, x: number, z: number) => { o.position.set(-150 + x, PY, -100 + z); return o; };
    A.add(A.root, 'mosfet', on(mosfet(), -10, -4), 6, [0, 30, 0], 'fet');
    A.add(A.root, 'diode', on(diode(), 8, -6), 6, [0, 30, 0], 'flyback');
    A.add(A.root, 'resistor', on(resistorFlat(10000), 8, 4), 6, [0, 25, 0], 'fet.rPull');
    A.add(A.root, 'resistor', on(resistorFlat(100), -8, 8), 6, [0, 25, 0], 'fet.rGate');
    A.add(A.root, 'cap', on(capacitor(1000, 10), 14, -2), 6, [0, 25, 0], 'fet.cap');
    const bk = buck(); bk.position.set(-100, BT + 1, -100); A.add(A.root, 'buck', bk, 6, [0, 30, 0], 'buck');
    A.add(A.root, 'foamTape', box(20, 1, 15, mat(0x3a3a3a, { rough: 0.95 }), [-100, BT + 0.5, -100]), 6, [0, 25, 0], 'buck.tape');
    const pj = barrelJack(); pj.rotation.y = -Math.PI / 2; pj.position.set(-190, BT + 1, -100); A.add(A.root, 'psu', pj, 6, [-20, 0, 0], 'psu');
    A.add(A.root, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-190, BT + 0.5, -100]), 6, [-20, 0, 0], 'psu.tape');
    // tokens (props)
    const props = new THREE.Group();
    const token = (o: boolean) => { const g = new THREE.Group(); g.add(cyl(18, 6, mat(o ? 0x2a6fd8 : 0xe0483d, { rough: 0.4 }), [0, 3, 0], 32)); if (!o) { g.add(box(26, 1, 5, mat(0xffffff), [0, 6.2, 0]).rotateY(0.785)); g.add(box(26, 1, 5, mat(0xffffff), [0, 6.2, 0]).rotateY(-0.785)); } else { const r = new THREE.Mesh(new THREE.TorusGeometry(9, 2, 8, 24), mat(0xffffff)); r.rotation.x = Math.PI / 2; r.position.y = 6.3; g.add(r); } return g; };
    const cell = (i: number) => new THREE.Vector3(30 + (i % 3) * 50, BT, -50 + Math.floor(i / 3) * 50);
    const SCRIPT: [number, boolean][] = [[4, false], [0, true], [2, false], [6, true], [3, false], [5, true], [1, false], [7, true], [8, false]];
    const QUIPS = ['Centre square. Classic.', 'You took a corner? Bold.', 'I\'ll take this corner, thanks.', 'Blocking you there.', 'Hmm. Interesting choice.', 'Blocked again!', 'Looks like a draw is coming.', 'Last square… it\'s a draw. Good game!', 'Draw. Again?'];
    const placed: THREE.Group[] = [];
    const supply = new THREE.Vector3(-20, BT, 100);
    const stack: THREE.Group[] = []; for (let k = 0; k < 5; k++) { const tk = token(false); tk.position.set(supply.x, BT + k * 6, supply.z); stack.push(tk); props.add(tk); }
    let i = 0, t = 0;
    const L2 = 100;
    const ik = (p: THREE.Vector3) => { const dx = p.x - SHX, dz = p.z, d = Math.min(L1 + L2 - 1, Math.hypot(dx, dz)); const a2 = Math.acos((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2)); const a1 = Math.atan2(-dz, dx) - Math.atan2(L2 * Math.sin(-a2), L1 + L2 * Math.cos(a2)); return [a1, -a2]; };
    // down = 0 → magnet up (lever +0.3), 1 → magnet on the token (lever −0.62)
    const pose = (p: THREE.Vector3, down: number) => { const [a1, a2] = ik(p); sh.rotation.y = a1; el.rotation.y = a2; setLift(0.3 + (DOWN - 0.3) * down); };
    let carry: THREE.Group | null = null;
    const run: RunHooks = {
      controls: [{ id: 'play', label: 'Play', kind: 'toggle', value: 1 }, { id: 'reset', label: 'New game', kind: 'button', value: 0 }],
      rest: () => { placed.forEach(p => props.remove(p)); placed.length = 0; if (carry) { mgG.remove(carry); carry = null; } stack.forEach(s => (s.visible = true)); i = 0; t = 0; pose(supply, 0); },
      frame: ({ dt, params }) => {
        if ((params.reset ?? 0) !== (run as unknown as { _r?: number })._r) { (run as unknown as { _r?: number })._r = params.reset; placed.forEach(p => props.remove(p)); placed.length = 0; stack.forEach(s => (s.visible = true)); i = 0; t = 0; }
        if (params.play <= 0 || i >= SCRIPT.length) { pose(supply, 0); return { status: i >= SCRIPT.length ? 'Game over: a draw. Press "New game".' : 'Paused', load: 0.2 }; }
        t += dt;
        const [sq, human] = SCRIPT[i];
        if (human) {
          if (t > 1.6) { const tk = token(true); tk.position.copy(cell(sq)); props.add(tk); placed.push(tk); i++; t = 0; }
          pose(supply, 0); return { status: 'Your turn (blue O): placing…', load: 0.2 };
        }
        const tgt = cell(sq);
        const lerp = (p0: THREE.Vector3, p1: THREE.Vector3, k: number) => p0.clone().lerp(p1, Math.min(1, Math.max(0, k)));
        if (t < 1.5) { pose(supply, 0); return { status: 'Camera photo → Claude: "where are the tokens, what\'s your move?"', load: 0.3 }; }
        if (t < 2.5) pose(supply, 0);
        else if (t < 3) { pose(supply, Math.sin((t - 2.5) / 0.5 * Math.PI)); if (!carry && t > 2.75) { const top = [...stack].reverse().find(s => s.visible); if (top) top.visible = false; carry = token(false); carry.position.set(0, -3.5 - 15.5 - 6, 1.8 - 3); mgG.add(carry); } }
        else if (t < 4.5) pose(lerp(supply, tgt, (t - 3) / 1.5), 0);
        else if (t < 5) { pose(tgt, Math.sin((t - 4.5) / 0.5 * Math.PI)); if (carry && t > 4.75) { mgG.remove(carry); carry.position.copy(tgt); props.add(carry); placed.push(carry); carry = null; } }
        else if (t < 5.6) pose(lerp(tgt, supply, (t - 5) / 0.6), 0);
        else { i++; t = 0; }
        return { status: `Claude: move ${['top-left', 'top', 'top-right', 'left', 'centre', 'right', 'bottom-left', 'bottom', 'bottom-right'][sq]} · "${QUIPS[i]}"`, load: 0.8 };
      },
    };
    pose(supply, 0);
    return { asm: A, camera: [340, 440, 400], target: [0, 60, 0], run, props };
  },
  parts: {
    piZero: { logic: 3.3, pinMaxmA: 16, name: 'Raspberry Pi Zero 2 W', cat: 'brain', what: 'A tiny Linux computer.', why: 'Camera, internet to Claude, and Python for the arm maths.', without: 'No brain.', amps: 0.3, runAmps: 0.5, rail: 'l5' },
    pca9685: PCA,
    mg996r: { name: 'MG996R servo (shoulder)', cat: 'motor', what: 'Strong metal-gear servo.', why: 'Carries the whole arm sideways.', without: 'No reach.', amps: 0.01, runAmps: 0.3, peakAmps: 0.9, rail: 'sv', vin: [4.8, 7.2] },
    mg90s: { name: 'MG90S servo (elbow)', cat: 'motor', what: 'Small metal-gear servo.', why: 'Light forearm joint.', without: 'Can\'t reach every square.', amps: 0.01, runAmps: 0.15, peakAmps: 0.4, rail: 'sv', vin: [4.8, 6] },
    sg90: { name: 'SG90 servo (lift)', cat: 'motor', what: 'Tiny servo.', why: 'Lowers the magnet onto a token.', without: 'Drags tokens across the board.', amps: 0.01, runAmps: 0.08, peakAmps: 0.3, rail: 'sv', vin: [4.8, 6] },
    electromagnet: { name: '5 V electromagnet 2.5 kg', cat: 'motor', what: 'A coil that becomes a magnet when powered.', why: 'Picks up tokens with a steel washer glued underneath.', without: 'No gripper.', amps: 0, runAmps: 0.3, peakAmps: 0.4, rail: 'sv', vin: [4.5, 6] },
    mosfet: { name: 'IRLZ44N logic-level MOSFET', cat: 'power', what: 'An electronic switch for big currents, on a small perfboard with a 100 Ω gate resistor, a 10 kΩ pull-down and a 1000 µF cap.', why: 'A Pi pin gives 16 mA; the magnet needs 300 mA.', without: 'The Pi pin burns out.' },
    diode: { name: '1N4007 flyback diode', cat: 'power', what: 'One-way valve for current.', why: 'When the magnet turns off its coil kicks back a high voltage; the diode soaks it up.', without: 'The MOSFET dies after a few hundred drops.' },
    piCamera: { name: 'Pi camera module', cat: 'sensor', what: 'Small camera.', why: 'Looks straight down at the board.', without: 'Can\'t see your moves.', amps: 0.1, rail: 'l5' },
    buck: { name: '5 V 5 A buck (12 V in)', cat: 'power', what: 'Switching regulator.', why: 'Servos and magnet from one 12 V adapter.', without: 'Not enough current.' },
    psu: { name: '12 V 2 A adapter', cat: 'power', what: 'Plug-in adapter.', why: 'Feeds the buck.', without: 'No power.' },
    baseBoard: { name: 'Wooden base', cat: 'hardware', what: 'Plywood board with the grid drawn on.', why: 'Everything is screwed to it so positions never shift.', without: 'The camera map drifts.' },
    grid: { name: 'Board grid', cat: 'hardware', what: '3 × 3 squares of 50 mm.', why: 'The code knows each square\'s centre.', without: '...' },
    link1: { name: 'Upper arm (110 mm)', cat: 'printed', what: 'Printed link with a window: the elbow servo hangs in it by its tabs.', why: 'Its length is L1 in the IK.', without: 'No arm.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    link2: { name: 'Forearm (100 mm)', cat: 'printed', what: 'Printed link.', why: 'Its length is L2 in the IK.', without: 'No arm.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    liftLever: { name: 'Lift lever', cat: 'printed', what: '40 mm lever on the SG90 horn; the magnet hangs from its tip on an M3 pivot.', why: 'Swinging the lever lowers the magnet 35 mm; the pivot keeps the magnet pointing straight down.', without: 'The magnet can\'t reach the tokens.', printed: { material: 'PETG', infill: '50%', time: '15 m' } },
    liftMount: { name: 'Lift servo plate', cat: 'printed', what: 'Plate under the end of the forearm with a window for the servo.', why: 'The SG90 hangs in it by its tabs, shaft sideways.', without: '...', printed: { material: 'PETG', infill: '30%', time: '20 m' } },
    hornRound: { name: 'Round horn', cat: 'hardware', what: 'Disc horn on the MG996R.', why: 'The upper arm bolts to it.', without: '...' },
    horn: { name: 'Servo horns', cat: 'hardware', qty: 2, what: 'Arm horns.', why: 'Forearm and lift lever bolt to them.', without: '...' },
    tokenTray: { name: 'Token tray', cat: 'printed', what: 'Ring that holds a stack of the robot\'s tokens.', why: 'Always the same pick-up spot.', without: 'The robot can\'t find its tokens.', printed: { material: 'PLA', infill: '20%', time: '20 m' } },
    servoTower: { name: 'Shoulder tower', cat: 'printed', what: 'Hollow tower; the MG996R hangs in it by its tabs.', why: 'Puts the arm above the tokens.', without: 'Arm hits the board.', printed: { material: 'PETG', infill: '30%', time: '2 h' } },
    mast: { name: 'Camera mast', cat: 'printed', what: 'Printed L-arm screwed to the base; the camera hangs under it on 4 mm spacers.', why: 'Holds the camera 30 cm above the board, looking straight down.', without: 'Skewed photo.', printed: { material: 'PETG', infill: '20%', time: '2 h' } },
  },
  nameOf: inst => ({ shoulder: 'Shoulder servo', elbowServo: 'Elbow servo', liftServo: 'Magnet lift servo', fet: 'Magnet switch (MOSFET)', flyback: 'Flyback diode' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'in', name: '12 V adapter', volts: 12, capA: 2, from: '', kind: 'supply' }, { id: 'sv', name: '5 V 5 A buck', volts: 5, capA: 5, from: 'in', kind: 'buck', vinMax: 28 }, { id: 'l5', name: 'Pi 5 V (USB)', volts: 5, capA: 2.5, from: '', kind: 'usb' }],
  wires: [
    ...power('pi', ['psu.+', 'buck.IN+'], ['psu.-', 'buck.IN-'], '12 V into the buck', 12, 0.6, 20),
    ...power('ps', ['buck.OUT+', 'pca.T+'], ['buck.OUT-', 'pca.T-'], '5 V for the servos', 5, 0.6, 20),
    W('mg+', 'buck.OUT+', 'magnet.+', 'red', '5 V to the magnet', 'The MOSFET switches the other side.', { volts: 5, amps: 0.3, awg: 22 }),
    W('mg-', 'magnet.-', 'fet.D', 'black', 'Magnet − to the MOSFET drain', 'Low-side switch.', { volts: 5, amps: 0.3, awg: 22 }),
    W('fs', 'fet.S', 'buck.OUT-', 'black', 'MOSFET source to ground', 'Current returns through here.', { volts: 0, amps: 0.3, awg: 22 }),
    W('fg', 'pi.GPIO18', 'fet.G', 'green', 'Magnet on/off (gate)', 'A 3.3 V signal turns the MOSFET fully on.', { volts: 3.3 }),
    W('da', 'flyback.A', 'magnet.-', 'grey', 'Diode across the coil (anode to −)', 'Catches the turn-off spike.', { volts: 5 }), W('dk', 'flyback.K', 'magnet.+', 'grey', 'Diode cathode to +', 'Points toward +, so it only conducts during the spike.', { volts: 5 }),
    W('i-v', 'pi.3V3', 'pca.VCC', 'orange', '3.3 V logic for the servo board', 'I²C at the Pi\'s 3.3 V.', { volts: 3.3 }), W('i-g', 'pi.GND2', 'pca.GND', 'black', 'Ground', 'Shared with the servo ground.', { volts: 0 }),
    W('i-d', 'pi.SDA', 'pca.SDA', 'blue', 'I²C data', '3 servo angles.', { volts: 3.3 }), W('i-c', 'pi.SCL', 'pca.SCL', 'yellow', 'I²C clock', 'Same bus.', { volts: 3.3 }),
    W('s0', 'shoulder.plug', 'pca.CH0', 'orange', 'Shoulder', 'Channel 0.', { volts: 5 }), W('s1', 'elbowServo.plug', 'pca.CH1', 'orange', 'Elbow', 'Channel 1.', { volts: 5 }), W('s2', 'liftServo.plug', 'pca.CH2', 'orange', 'Magnet lift', 'Channel 2.', { volts: 5 }),
    W('cam', 'cam.CSI', 'pi.CSI', 'grey', 'Camera ribbon', 'Long 50 cm ribbon up the mast.', { volts: 3.3 }),
  ],
  steps: [
    { chapter: 'Board', title: 'Base, grid and token tray', say: 'Draw a 3 × 3 grid of 50 mm squares within the arm\'s reach; glue the token tray beside it.', why: 'Square centres are fixed numbers in the code.', add: ['board', 'gridLines', 'tray'] },
    { chapter: 'Arm', title: 'Tower and shoulder', say: 'The tower with the MG996R pointing up.', why: 'The shoulder swings the whole arm over the board.', add: ['shoulder', 'link1'] },
    { chapter: 'Arm', title: 'Elbow, forearm, lift and magnet', say: 'Elbow servo hanging in the end of the upper arm; forearm on its horn; lift servo under the forearm with a lever that carries the magnet on a pivot.', why: 'Two links + lift = SCARA arm.', add: ['elbowServo', 'link2', 'liftServo', 'magnet'] },
    { chapter: 'Vision', title: 'Camera mast', say: 'Camera 30 cm above the board, looking straight down.', why: 'A square-on view makes the grid easy to read.', add: ['mast', 'cam'] },
    { chapter: 'Electronics', title: 'Pi, servo board, power', say: 'Pi and servo board on nylon spacers, buck and jack on foam tape.', why: '12 V in, 5 V for the servos and magnet.', add: ['pi', 'pca', 'buck', 'psu'], wires: ['pi+', 'pi-', 'ps+', 'ps-', 'i-v', 'i-g', 'i-d', 'i-c', 's0', 's1', 's2', 'cam'] },
    { chapter: 'Electronics', title: 'Magnet switch', say: 'MOSFET on the low side of the magnet, diode across the coil.', why: 'The Pi pin only switches the gate; the magnet current never touches the Pi.', careful: 'Diode stripe (cathode) to +, or it short-circuits the supply.', add: ['fet', 'flyback'], wires: ['mg+', 'mg-', 'fs', 'fg', 'da', 'dk'] },
    { chapter: 'Software', title: 'Ask Claude for a move', say: 'Photo + instructions in, JSON out, then IK and the arm.', why: 'Structured JSON is easy for code to check before moving.', power: true, code: [[1, 22]] },
  ],
  code: { file: 'ttt.py', lines: [
    L('import anthropic, base64, json, math', 'pip install anthropic adafruit-circuitpython-servokit picamera2 gpiozero'),
    L('from adafruit_servokit import ServoKit'), L('from gpiozero import OutputDevice'), L('from picamera2 import Picamera2'),
    L('kit, magnet, cam = ServoKit(channels=16), OutputDevice(18), Picamera2()'),
    L('client = anthropic.Anthropic()'),
    L('L1, L2 = 110, 100', 'Arm lengths in mm.'),
    L('def ik(x, y):', 'Two angles that put the magnet over (x, y).'),
    L('    d2 = x * x + y * y'),
    L('    elbow = math.acos((d2 - L1 * L1 - L2 * L2) / (2 * L1 * L2))', 'Law of cosines.'),
    L('    shoulder = math.atan2(y, x) - math.atan2(L2 * math.sin(elbow), L1 + L2 * math.cos(elbow))'),
    L('    return math.degrees(shoulder), math.degrees(elbow)'),
    L('PROMPT = ("Photo of a tic-tac-toe board from above. Blue O tokens are the human, red X are you. "', 'Ask for JSON so the code can check it.'),
    L('          "Reply only with JSON: {\\"board\\": [9 of \\"X\\",\\"O\\",\\"\\"], \\"move\\": 0-8, \\"quip\\": \\"short sentence\\"}")'),
    L('def ask():'),
    L('    cam.capture_file("b.jpg"); img = base64.standard_b64encode(open("b.jpg", "rb").read()).decode()'),
    L('    msg = client.messages.create(model="claude-sonnet-5-5", max_tokens=200, messages=[{"role": "user", "content": ['),
    L('        {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": img}}, {"type": "text", "text": PROMPT}]}])'),
    L('    r = json.loads(msg.content[0].text)'),
    L('    assert r["board"][r["move"]] == "", "illegal move"', 'Never trust, always check: the square must be empty.'),
    L('    return r'),
    L('def place(sq):  # pick from the supply, drop on square sq, using ik() + magnet.on()/off()', 'Arm sequence as in the simulation.'),
  ] },
  breaks: [
    { title: 'Arm misses the square centre', see: 'Tokens land on the lines.', why: 'Link lengths or servo zero are off.', fix: 'Measure L1/L2 between axes; trim servo zero angles.' },
    { title: 'Claude misreads the board', see: 'It "sees" a token that isn\'t there.', why: 'Glare or a tilted camera.', fix: 'Diffuse light, camera square above; the legality check catches the rest.' },
    { title: 'The Pi resets when the magnet switches off', see: 'Random reboots.', why: 'Missing or reversed flyback diode.', fix: 'Diode across the coil, stripe to +.' },
  ],
};
