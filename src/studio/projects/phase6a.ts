// Phase 6 robots, part 1: the servo joint test rig, the force-sensing gripper and the reaction-wheel pendulum.
// Each one runs on a Rapier world from src/physics/rigs.ts (the same worlds tests/rigs.test.ts checks), and the
// 3D model only shows what that world is doing. Units here are mm; the physics is in metres.
import * as THREE from 'three';
import { Asm } from '../../models/assembly';
import { buck, button, esp32, horn, lipo3s, mpu6050, oled, rocker, servo } from '../../models/components';
import { arduinoNano, barrelJack, fsr } from '../../models/parts2';
import { ina219 } from '../../models/parts3';
import { carrier, fasten, resistorFlat, screwMesh, servoTower } from '../../models/mount';
import { C, box, cyl, group, mat, mesh, pins, row } from '../../models/kit';
import { FILAMENT, PETG, exXY } from '../../models/printed';
import { bearing, capScrew, hexStandoff } from '../../models/hardware';
import { mergeGeometries } from '../../models/merge';
import { GRIP_OBJECTS, GripperSim, MG996R, ReactionWheelSim, ServoJointSim, WHEEL_GAINS, WHEEL_MOTOR, fsrCounts, loadRapier, type GripObject } from '../../physics/rigs';
import type { ProjectDef, RunHooks } from '../types';
import { L, screenTexture } from './util';

const deg = (r: number) => (r * 180) / Math.PI;
const BT = 5; // base plate thickness: its top is the table the rig stands on
/** One Rapier world per open project page, created on first use (the engine is WebAssembly, loaded once). */
function lazySim<T>(make: (R: Awaited<ReturnType<typeof loadRapier>>) => T) {
  let sim: T | null = null, asked = false;
  return { get: () => { if (!asked) { asked = true; void loadRapier().then(R => { sim = make(R); }); } return sim; }, reset: () => { asked = false; sim = null; } };
}
const plate = (w: number, d: number, color = FILAMENT.body) => box(w, BT, d, PETG(color), [0, BT / 2, 0], 3);

// ───────────────────────── 1. servo joint test rig ─────────────────────────
const PIVOT_Y = 200, ARM_L = 170;
function armBar() {
  const s = new THREE.Shape(); s.moveTo(-18, -7); s.lineTo(ARM_L, -7); s.absarc(ARM_L, 0, 7, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-18, 7); s.absarc(-18, 0, 7, Math.PI / 2, Math.PI * 1.5, false);
  for (let x = 30; x <= 150; x += 10) { const h = new THREE.Path(); h.absarc(x, 0, 1.7, 0, Math.PI * 2, true); s.holes.push(h); }
  const hub = new THREE.Path(); hub.absarc(0, 0, 3.2, 0, Math.PI * 2, true); s.holes.push(hub);
  return mesh(exXY(s, 5, 0, 0.4), PETG(FILAMENT.leg));
}
/** Slotted steel masses on a 10 g hanger: Ø40, 5 mm thick, 50 g each. Hook at the origin, stack hanging below. */
function hanger() {
  const g = group('hanger', cyl(1.5, 30, mat(C.silver, { metal: 0.9, rough: 0.3 }), [0, -15, 0], 10), cyl(16, 2, mat(C.silver, { metal: 0.9, rough: 0.3 }), [0, -31, 0], 28));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.8, 8, 20), mat(C.silver, { metal: 0.9, rough: 0.3 })); ring.position.y = 2; g.add(ring);
  const discs: THREE.Mesh[] = [];
  for (let k = 0; k < 16; k++) { const d = cyl(20, 4.6, mat(0x7c838c, { metal: 0.85, rough: 0.35 }), [0, -32 - 2.5 - k * 5, 0], 32); d.userData.noPhys = true; discs.push(d); g.add(d); }
  g.userData.discs = discs;
  return g;
}

export const servoJoint: ProjectDef = {
  id: 'servo-joint', name: 'Servo joint test rig', tagline: 'Hang weights on a servo arm and watch what holding them costs: torque, current, and the point where the servo gives up.',
  category: 'Robot arms', level: 'Beginner', time: 'An afternoon', brain: 'Arduino Nano', sensors: ['Current sensor (INA219)', 'OLED screen'],
  honest: 'The arm, gravity and the servo\'s torque limit are simulated with real rigid-body physics. The servo is modelled from its datasheet: 0.92 N·m stall, 2.5 A stall current, a stiff position loop and back-EMF. Your MG996R will differ by ±20 %, and the current figure on the screen is an estimate from that model until you measure your own.',
  howItWorks: [
    'A servo holds an angle by pushing back harder the further it\'s pulled away from it, up to a limit: its stall torque.',
    'Torque = weight × distance from the shaft. The same 400 g is easy 4 cm out and too much 15 cm out.',
    'The INA219 measures the current into the servo. More torque means more current, so you can watch the effort.',
    'Past the stall torque the servo can\'t hold. It sags until the arm\'s angle makes the load small enough, and sits there drawing full stall current, which is when servos overheat.',
  ],
  sequence: [['Buttons', 'Nano', 'target angle ±5°'], ['Nano', 'Servo', 'pulse 500–2500 µs on D9'], ['Servo', 'Servo', 'compare pot with target → drive the motor'], ['INA219', 'Nano', 'I²C: current and voltage'], ['Nano', 'OLED', 'I²C: angle, mA, load %']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'base', plate(200, 120), 0, [0, -30, 0], 'base');
    // the upright: a foot screwed to the base and a 215 mm wall the servo tower bolts to
    const wallGeo = mergeGeometries([new THREE.BoxGeometry(90, 5, 34).translate(0, BT + 2.5, -6), new THREE.BoxGeometry(90, 215, 6).translate(0, BT + 107.5, -20)].map(g => (g.index ? g.toNonIndexed() : g)));
    const wall = new THREE.Mesh(wallGeo, PETG(FILAMENT.body)); wall.castShadow = true; A.add(A.root, 'wall', wall, 1, [0, 0, -50], 'wall');
    for (const [k, x] of [[0, -32], [1, 32]] as const) { const s = screwMesh(10, 'M3', 0x2b2d31, true); s.rotation.x = Math.PI; s.position.set(x - 40, 0, 2); s.position.x = x; A.add(A.root, 'm3screw', s, 1, [0, -30, 0], `wall.screw${k}`); }
    // servo tower on the wall's front face, shaft pointing at you (+z)
    const holder = new THREE.Group(); holder.position.set(0, PIVOT_Y, -17); holder.rotation.x = Math.PI / 2; A.root.add(holder);
    const tw = servoTower(A, holder, 'MG996R', [0, 0, 0], 2, 'servo', { color: FILAMENT.leg });
    const pivotZ = -17 + tw.tipY;
    const pivot = new THREE.Group(); pivot.position.set(0, PIVOT_Y, pivotZ); A.root.add(pivot);
    const hn = horn(22); hn.rotation.x = Math.PI / 2; A.add(pivot, 'horn', hn, 3, [0, 0, 30], 'horn');
    const arm = armBar(); arm.position.z = 1.5; A.add(pivot, 'arm', arm, 3, [0, 0, 50], 'arm');
    for (const [k, x] of [[0, -11], [1, 11]] as const) { const s = capScrew(8, 'M2'); s.rotation.x = Math.PI / 2; s.position.set(x, 0, 6.5); A.add(pivot, 'm2screw', s, 3, [0, 0, 40], `arm.screw${k}`); }
    const hg = hanger(); hg.position.set(110, -9, 4); A.add(pivot, 'weights', hg, 7, [0, -40, 30], 'weights');
    // electronics along the front of the base
    const nano = arduinoNano(); nano.position.set(45, 0, 30); A.add(A.root, 'arduinoNano', nano, 4, [0, 30, 0], 'nano');
    carrier(A, A.root, nano, BT, 4, { name: 'nano', stand: 5 });
    const ina = ina219(); ina.position.set(-30, BT + 0.5, 34); A.add(A.root, 'ina219', ina, 4, [0, 30, 20], 'ina');
    const stand = new THREE.Group(); stand.add(box(34, 3, 26, PETG(FILAMENT.leg), [0, 1.5, 0], 1), box(34, 32, 3, PETG(FILAMENT.leg), [0, 17, -10], 1)); stand.position.set(-70, BT, 30); A.add(A.root, 'oledStand', stand, 4, [0, 30, 30], 'oledStand');
    const ol = oled(); ol.rotation.x = Math.PI / 2; ol.position.set(-70, BT + 21, 30 - 10 + 1.5 + 3); A.add(A.root, 'oled', ol, 4, [0, 40, 50], 'oled');
    fasten(A, A.root, ol, 4, { h: 3, size: 'M2', nylon: true, under: 3, ex: [0, 40, 50], name: 'oled' });
    const jack = barrelJack(); jack.position.set(-80, BT, -40); A.add(A.root, 'barrelJack', jack, 4, [0, 30, 0], 'jack');
    const up = button(0x2f9e44); up.position.set(85, BT, -30); A.add(A.root, 'button', up, 4, [0, 30, 0], 'up');
    const dn = button(0xd33a2c); dn.position.set(85, BT, -5); A.add(A.root, 'button', dn, 4, [0, 30, 0], 'down');
    const screen = screenTexture(ol.userData.screen as THREE.Mesh, 256, 128);
    const S = lazySim(R => new ServoJointSim(R));
    const run: RunHooks = {
      controls: [
        { id: 'target', label: 'Target angle (°, 0 = level)', kind: 'slider', min: -60, max: 60, step: 5, value: 0 },
        { id: 'grams', label: 'Weight hung on the arm (g)', kind: 'slider', min: 0, max: 800, step: 50, value: 200 },
        { id: 'dist', label: 'Distance from the shaft (mm)', kind: 'slider', min: 30, max: 150, step: 10, value: 110 },
      ],
      rest: () => { pivot.rotation.z = 0; },
      frame: ({ dt, params }) => {
        const sim = S.get();
        const grams = params.grams ?? 200, dist = params.dist ?? 110;
        hg.position.x = dist; hg.visible = grams > 0;
        (hg.userData.discs as THREE.Mesh[]).forEach((d, k) => (d.visible = k < Math.round((grams - 10) / 50)));
        if (!sim) return { status: 'Loading the physics engine…', load: 0 };
        sim.step(Math.min(dt, 1 / 30), { target: ((params.target ?? 0) * Math.PI) / 180, payload: grams / 1000, dist: dist / 1000 });
        pivot.rotation.z = sim.angle;
        hg.rotation.z = -sim.angle; // the hanger hangs straight down whatever the arm does
        const { g, cv, tex } = screen; const W = cv.width, H = cv.height;
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#7fd3ff'; g.font = '22px monospace';
        g.fillText(`angle ${deg(sim.angle).toFixed(0)}°`, 8, 26); g.fillText(`${(sim.amps * 1000).toFixed(0)} mA`, 8, 54);
        g.fillText(`load ${Math.round((Math.abs(sim.torque) / MG996R.stall) * 100)} %`, 8, 82);
        if (sim.saturated) { g.fillStyle = '#ff6b6b'; g.fillText('STALLED', 8, 112); }
        tex.needsUpdate = true;
        const need = Math.abs(sim.needed), load = Math.min(1, Math.abs(sim.torque) / MG996R.stall);
        const status = sim.saturated
          ? `Stalled: holding it level needs ${(9.81 * (sim.armMass * sim.L / 2 + grams / 1000 * dist / 1000)).toFixed(2)} N·m, the servo gives ${MG996R.stall} · it sags to ${deg(sim.angle).toFixed(0)}° and draws ${sim.amps.toFixed(1)} A`
          : `Holding ${grams} g at ${dist} mm · ${need.toFixed(2)} of ${MG996R.stall} N·m · ${(sim.amps * 1000).toFixed(0)} mA · ${Math.abs(deg(sim.angle - ((params.target ?? 0) * Math.PI) / 180)).toFixed(1)}° off target`;
        return { status, load };
      },
    };
    return { asm: A, camera: [260, 300, 420], target: [20, 110, 0], run };
  },
  parts: {
    base: { name: 'Base plate', cat: 'printed', what: 'A 200 × 120 mm printed plate.', why: 'Everything screws to it, so the rig doesn\'t tip when the arm swings.', without: 'The wall falls over the first time the servo stalls.', printed: { material: 'PETG', infill: '25%', time: '2 h 30 m' } },
    wall: { name: 'Upright', cat: 'printed', what: 'A foot and a 215 mm wall in one print.', why: 'Holds the servo high enough that the hanging weights clear the table even when the arm sags.', without: 'The weights hit the table and hide the stall.', printed: { material: 'PETG', infill: '30%', time: '3 h 10 m' } },
    servoTower: { name: 'Servo tower', cat: 'printed', what: 'A printed box the servo drops into, tabs on its rim.', why: 'Clamps the servo by its tabs so the whole case can\'t twist under load.', without: 'The case rocks and the arm wobbles.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    mg996r: { vin: [4.8, 7.2], peakAmps: MG996R.stallA, name: 'MG996R servo', cat: 'motor', what: 'A metal-gear hobby servo: a motor, gearbox, position sensor and controller in one case.', why: 'Its torque limit is what this rig measures.', without: 'Nothing to test.', specs: [['Stall torque', '9.4 kg·cm (0.92 N·m) at 4.8 V'], ['Stall current', '≈2.5 A at 6 V'], ['Speed', '0.17 s / 60° no load']], amps: 0.12, runAmps: 0.6, rail: 'ext6' },
    horn: { name: 'Round servo horn', cat: 'hardware', what: 'The metal disc that comes with the servo.', why: 'The arm screws to it; it grips the splined shaft.', without: 'The arm slips on the shaft.' },
    arm: { name: 'Arm with holes every 10 mm', cat: 'printed', what: 'A 170 mm printed bar.', why: 'The holes set the distance: torque grows with it.', without: 'No lever, no torque to measure.', printed: { material: 'PETG', infill: '40%', time: '35 m' } },
    weights: { name: 'Slotted masses on a hanger', cat: 'hardware', what: 'A 10 g hanger and 50 g steel discs (Ø40 × 5 mm).', why: 'Known weights make the torque known: mass × 9.81 × distance.', without: 'You can\'t tell how hard the servo is working.' },
    arduinoNano: { logic: 5, pinMaxmA: 20, name: 'Arduino Nano', cat: 'brain', what: 'A small Arduino.', why: 'Sends the servo its angle and reads the current sensor.', without: 'The servo just sits there.', amps: 0.03, rail: 'usb' },
    ina219: { logic: 5, tol5: true, vin: [3, 5.5], name: 'INA219 current sensor', cat: 'sensor', what: 'Measures current through a 0.1 Ω resistor and the voltage after it.', why: 'Sits in the servo\'s + lead so you can see the effort as milliamps.', without: 'You can only guess when it\'s straining.', specs: [['Range', '±3.2 A (0.1 Ω shunt)'], ['Bus', 'I²C 0x40']], amps: 0.001, rail: 'usb' },
    oled: { logic: 5, tol5: true, name: '0.96" OLED screen', cat: 'screen', what: '128 × 64 pixel screen.', why: 'Shows angle, current and load right on the rig.', without: 'You\'d need a laptop to see the numbers.', amps: 0.02, rail: 'usb' },
    oledStand: { name: 'Screen stand', cat: 'printed', what: 'A small printed L.', why: 'Holds the screen upright, facing you.', without: 'The screen lies flat and is hard to read.', printed: { material: 'PETG', infill: '20%', time: '25 m' } },
    barrelJack: { name: 'DC jack (6 V 3 A supply)', cat: 'power', what: 'Socket for a 6 V, 3 A plug-in supply.', why: 'A stalled MG996R draws ~2.5 A: far more than USB can give.', without: 'Powering the servo from the Nano resets the Nano every time the servo strains.' },
    button: { name: 'Push button module', cat: 'sensor', what: 'A button on a small board.', why: 'Green moves the target up 5°, red moves it down.', without: 'You\'d need a laptop to change the angle.' },
  },
  rails: [{ id: 'ext6', name: '6 V 3 A supply', volts: 6, capA: 3, from: '', kind: 'supply', peakA: 3.5 }, { id: 'usb', name: 'USB 5 V', volts: 5, capA: 0.5, from: '', kind: 'usb' }],
  wires: [
    { id: 'j-ina', from: 'jack.+', to: 'ina.IN+', color: 'red', awg: 20, carries: '6 V from the supply', why: 'The servo\'s current passes through the INA219\'s shunt on its way in.', amps: 2.5, volts: 6 },
    { id: 'ina-sv', from: 'ina.IN-', to: 'servo.plug', color: 'red', awg: 20, carries: 'Servo +6 V (after the shunt)', why: 'The servo\'s red wire.', amps: 2.5, volts: 6 },
    { id: 'sv-g', from: 'servo.plug', to: 'jack.-', color: 'brown', awg: 20, carries: 'Servo ground', why: 'Return path for up to 2.5 A.', amps: 2.5, volts: 0 },
    { id: 'gnd', from: 'jack.-', to: 'nano.GND', color: 'black', carries: 'Common ground', why: 'The servo signal is measured against ground: the Nano and the supply must share it.', avoid: 'Without this wire the servo jitters or ignores the signal.', volts: 0 },
    { id: 'sv-s', from: 'servo.plug', to: 'nano.D9', color: 'orange', carries: 'Servo signal', why: 'A pulse 50 times a second; its width is the angle.', volts: 5 },
    { id: 'i-v', from: 'ina.VCC', to: 'nano.5V', color: 'red', carries: '5 V logic for the sensor', why: 'The INA219 chip itself runs from the Nano.', volts: 5 },
    { id: 'i-g', from: 'ina.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-d', from: 'ina.SDA', to: 'nano.A4', color: 'blue', carries: 'I²C data', why: 'A4 is the Nano\'s I²C data pin.', volts: 5 },
    { id: 'i-c', from: 'ina.SCL', to: 'nano.A5', color: 'yellow', carries: 'I²C clock', why: 'A5 is the Nano\'s I²C clock pin.', volts: 5 },
    { id: 'o-v', from: 'oled.VCC', to: 'nano.3V3', color: 'red', carries: '3.3 V for the screen', why: 'This OLED runs on 3.3–5 V.', volts: 3.3 },
    { id: 'o-g', from: 'oled.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'o-d', from: 'oled.SDA', to: 'nano.A4', color: 'blue', carries: 'I²C data', why: 'Same bus as the sensor; the screen is at address 0x3C.', volts: 5 },
    { id: 'o-c', from: 'oled.SCL', to: 'nano.A5', color: 'yellow', carries: 'I²C clock', why: 'Same bus.', volts: 5 },
    { id: 'b-u', from: 'up.S', to: 'nano.D2', color: 'green', carries: 'Up button', why: 'Read with INPUT_PULLUP: pressed = LOW.', volts: 5 },
    { id: 'b-ug', from: 'up.GND', to: 'nano.GND', color: 'black', carries: 'Ground', why: 'The button pulls the pin to ground.', volts: 0 },
    { id: 'b-d', from: 'down.S', to: 'nano.D3', color: 'white', carries: 'Down button', why: 'Read with INPUT_PULLUP.', volts: 5 },
    { id: 'b-dg', from: 'down.GND', to: 'nano.GND', color: 'black', carries: 'Ground', why: 'The button pulls the pin to ground.', volts: 0 },
  ],
  steps: [
    { chapter: 'Frame', title: 'Base and upright', say: 'Screw the upright\'s foot to the base from underneath.', why: 'Countersunk screws sit flush, so the base stands flat.', add: ['base', 'wall', 'wall.screw0', 'wall.screw1'] },
    { chapter: 'Joint', title: 'Servo in its tower', say: 'Drop the MG996R into the tower and screw it through its tabs.', why: 'Tabs clamped on all sides: the case can\'t twist when the arm pulls.', add: ['servo.tower', 'servo'] },
    { chapter: 'Joint', title: 'Horn and arm', say: 'Set the servo to 90° first, then push the horn on with the arm level and screw the arm to it.', why: 'Centring first means "90" is level, so angles on the screen match the arm.', careful: 'Don\'t turn the shaft by hand with the horn on: the gears strip.', add: ['horn', 'arm', 'arm.screw0', 'arm.screw1'] },
    { chapter: 'Electronics', title: 'Nano, sensor, screen, jack and buttons', say: 'Place the Nano in its sockets, the INA219, the screen on its stand, the DC jack and the two buttons.', why: 'Each has its own spot along the front edge, away from the swinging arm.', add: ['nano', 'ina', 'oledStand', 'oled', 'jack', 'up', 'down'] },
    { chapter: 'Wiring', title: 'Servo power through the sensor', say: 'Supply + to the INA219\'s IN+, IN− to the servo\'s red wire, servo brown to supply −, supply − to the Nano\'s GND.', why: 'The sensor has to be in the path of the current it measures.', wires: ['j-ina', 'ina-sv', 'sv-g', 'gnd'] },
    { chapter: 'Wiring', title: 'Signals', say: 'Servo signal to D9, the I²C bus to A4/A5 for both sensor and screen, buttons to D2 and D3.', why: 'Two devices share one I²C bus by having different addresses.', wires: ['sv-s', 'i-v', 'i-g', 'i-d', 'i-c', 'o-v', 'o-g', 'o-d', 'o-c', 'b-u', 'b-ug', 'b-d', 'b-dg'], power: true },
    { chapter: 'Test', title: 'Hang the weights', say: 'Hook the hanger in a hole and add discs: try 200 g at 11 cm, then move it out.', why: 'Same weight, longer distance: more torque, more current. Find where it stalls.', careful: 'Don\'t leave it stalled: 2.5 A heats the motor within a minute.', add: ['weights'] },
  ],
  code: { file: 'servo_joint_rig.ino', lines: [
    L('// Servo joint test rig: hold an angle, see what it costs.'),
    L('#include <Servo.h>'), L('#include <Wire.h>'), L('#include <Adafruit_INA219.h>'), L('#include <Adafruit_SSD1306.h>'),
    L(''),
    L('Servo joint;'), L('Adafruit_INA219 ina;                       // in the servo\'s + lead, I²C address 0x40'), L('Adafruit_SSD1306 oled(128, 64, &Wire, -1);'),
    L('const int SERVO_PIN = 9, UP = 2, DOWN = 3;'), L('int target = 90;                           // servo degrees: 90 = arm level'),
    L(''),
    L('void setup() {'),
    L('  pinMode(UP, INPUT_PULLUP); pinMode(DOWN, INPUT_PULLUP);'),
    L('  joint.attach(SERVO_PIN, 500, 2500);', 'MG996R pulse range: 500–2500 µs'), L('  joint.write(target);'),
    L('  ina.begin();'), L('  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);'), L('  Serial.begin(115200);'),
    L('}'),
    L(''),
    L('void loop() {'),
    L('  if (digitalRead(UP) == LOW && target < 150) target += 5;'), L('  if (digitalRead(DOWN) == LOW && target > 30) target -= 5;'),
    L('  joint.write(target);'),
    L('  float mA = ina.getCurrent_mA();'), L('  float volts = ina.getBusVoltage_V();'),
    L('  // current rises with torque: ~120 mA idle, ~2500 mA at stall (MG996R datasheet; check yours)'),
    L('  float load = constrain((mA - 120) / (2500.0 - 120), 0, 1);'),
    L('  oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE); oled.setTextSize(1); oled.setCursor(0, 0);'),
    L('  oled.print("angle "); oled.println(target - 90);'), L('  oled.print(mA, 0); oled.println(" mA");'), L('  oled.print(volts, 2); oled.println(" V");'),
    L('  oled.print("load "); oled.print(load * 100, 0); oled.println(" %");'),
    L('  if (load > 0.95) oled.println("STALLED: unload it");', 'past here it sags and heats'),
    L('  oled.display();'),
    L('  Serial.print(target - 90); Serial.print(\',\'); Serial.println(mA);   // log it: angle,mA'),
    L('  delay(150);'),
    L('}'),
  ] },
  breaks: [
    { title: 'Nano resets when the arm moves', see: 'Screen blanks, servo twitches.', why: 'The servo is powered from the Nano: its current spike pulls 5 V down.', fix: 'Servo + from the 6 V supply only; join the grounds.' },
    { title: 'Servo hums and gets hot', see: 'Warm case, buzzing.', why: 'It\'s stalled or straining near stall: full current, no movement.', fix: 'Less weight or move it closer to the shaft.' },
    { title: 'Current reads zero', see: '0 mA whatever you do.', why: 'The INA219 isn\'t in the servo\'s path (wired across instead of in line).', fix: 'Supply + → IN+, IN− → servo red. Nothing else on IN−.' },
  ],
};

// ───────────────────────── 2. force-sensing gripper ─────────────────────────
const OBJ_COLOR: Record<GripObject, number> = { block: 0xb88a55, sponge: 0xf2c94c, ball: 0xf4f1ea };
export const forceGripper: ProjectDef = {
  id: 'force-gripper', name: 'Force-sensing gripper', tagline: 'A two-finger gripper with a pressure sensor in one fingertip: it squeezes until it feels the force you asked for, then lifts.',
  category: 'Robot arms', level: 'Intermediate', time: 'A weekend', brain: 'ESP32', sensors: ['Force sensor (FSR 402)'],
  honest: 'The fingers, objects, contact forces and friction come from rigid-body physics; the sponge is two halves on a spring. The FSR\'s resistance curve is the typical one from its maker\'s guide: real FSRs differ by ±25 % and drift, so treat the force as a level, not a measurement, until you calibrate it with weights.',
  howItWorks: [
    'One servo turns a gear between two toothed racks, so both fingers close by the same amount, centred.',
    'The FSR is a pad whose resistance drops as you press it. With a 10 kΩ resistor it makes a voltage the ESP32 reads.',
    'The firmware closes the fingers slowly and reads the pad every loop. The moment the force reaches the target it stops the servo.',
    'Soft things take a lot of travel to reach the force. Hard things reach it almost instantly, and the servo always overshoots a little.',
    'Whether it can lift depends on friction: grip force × 2 fingers × 0.6 must be more than the object\'s weight.',
  ],
  sequence: [['ESP32', 'Grip servo', 'close 1° per loop'], ['FSR', 'ESP32', 'ADC on D34 → newtons'], ['ESP32', 'Grip servo', 'stop at the target force'], ['ESP32', 'Lift servo', 'raise 50 mm'], ['ESP32', 'Serial', 'force, angle']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'base', plate(220, 140), 0, [0, -30, 0], 'base');
    // column with a rack the lift servo climbs
    const col = box(20, 170, 20, PETG(FILAMENT.body), [0, BT + 85, -55], 2); A.add(A.root, 'column', col, 1, [0, 0, -40], 'column');
    const rack = new THREE.Group(); for (let k = 0; k < 28; k++) rack.add(box(3, 2.4, 4, PETG(FILAMENT.leg), [-11.5, BT + 30 + k * 5, -55], 0.3)); A.add(A.root, 'liftRack', rack, 1, [-20, 0, -40], 'liftRack');
    // the moving carriage: lift servo, an arm forward, the gripper
    const car = new THREE.Group(); car.position.y = BT + 60; A.root.add(car);
    A.add(car, 'carriage', group('carriage', box(32, 30, 30, PETG(FILAMENT.leg), [0, 0, -55], 2), box(16, 12, 44, PETG(FILAMENT.leg), [0, 6, -26], 2)), 2, [0, 0, -40], 'carriage');
    const ls = servo('SG90'); ls.rotation.z = Math.PI / 2; ls.position.set(-22, 4, -55); A.add(car, 'sg90', ls, 2, [-40, 0, 0], 'liftServo');
    // palm: the grip servo stands on it, shaft down to the pinion; the racks slide in a slot
    const palm = box(76, 16, 30, PETG(FILAMENT.body), [0, 0, 0], 2); A.add(car, 'palm', palm, 3, [0, 30, 0], 'palm');
    const gs = servo('MG90S'); gs.rotation.x = Math.PI; gs.position.set(0, 8, 0); A.add(car, 'mg90s', gs, 3, [0, 40, 0], 'gripServo');
    const fingers: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const f = new THREE.Group(); f.position.set(s * 35, 0, 0); car.add(f);
      A.add(f, 'finger', group('finger', box(70, 5, 8, PETG(FILAMENT.leg), [-s * 25, -4, 0], 1), box(8, 50, 24, PETG(FILAMENT.leg), [0, -33, 0], 1.5)), 4, [s * 30, 0, 0], s < 0 ? 'fingerL' : 'fingerR');
      // the rubber pad's inner face is where the physics finger's face is (4 mm from the finger's centre)
      A.add(f, 'pad', box(1.5, 44, 22, mat(0x1d1d20, { rough: 0.95 }), [-s * 3.25, -35, 0], 0.5), 4, [s * 10, 0, 0], s < 0 ? 'padL' : 'padR');
      fingers.push(f);
    }
    // pad face toward the object (+x on the left finger), tail running up the finger
    const sensor = fsr(); sensor.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))); sensor.position.set(4.3, -42, 0); A.add(fingers[0], 'fsr', sensor, 5, [10, 0, 30], 'fsr');
    // electronics
    const es = esp32(); es.position.set(55, 0, 38); A.add(A.root, 'esp32', es, 6, [0, 30, 0], 'esp32');
    const cr = carrier(A, A.root, es, BT, 6, { name: 'esp32', size: [66.04, 40.64] });
    const res = resistorFlat(10000); cr.place(res, 0, 17.8); A.add(cr.group, 'resistor', res, 6, [0, 20, 0], 'r10k');
    const jack = barrelJack(); jack.position.set(-85, BT, 45); A.add(A.root, 'barrelJack', jack, 6, [0, 30, 0], 'jack');
    // objects to grip (scenery)
    const props = new THREE.Group();
    const objMesh: Record<GripObject, THREE.Mesh[]> = { block: [], sponge: [], ball: [] };
    for (const k of Object.keys(GRIP_OBJECTS) as GripObject[]) {
      const o = GRIP_OBJECTS[k], sz = o.size * 1000;
      if (k === 'ball') objMesh.ball.push(new THREE.Mesh(new THREE.SphereGeometry(sz / 2, 32, 24), mat(OBJ_COLOR.ball, { rough: 0.35 })));
      else if (k === 'sponge') for (let i = 0; i < 2; i++) objMesh.sponge.push(new THREE.Mesh(new THREE.BoxGeometry(sz / 2, sz, sz), mat(OBJ_COLOR.sponge, { rough: 1 })));
      else objMesh.block.push(new THREE.Mesh(new THREE.BoxGeometry(sz, sz, sz), mat(OBJ_COLOR.block, { rough: 0.7 })));
      objMesh[k].forEach(m => { m.castShadow = true; m.visible = false; props.add(m); });
    }
    const KINDS: GripObject[] = ['block', 'sponge', 'ball'];
    let kindIx = 0, lastPick = 0, phase = 0, phaseT = 0;
    const S = lazySim(R => new GripperSim(R, KINDS[kindIx]));
    const run: RunHooks = {
      controls: [
        { id: 'target', label: 'Target grip force (N)', kind: 'slider', min: 0.5, max: 8, step: 0.5, value: 3 },
        { id: 'next', label: 'Next object', kind: 'button', value: 0 },
      ],
      rest: () => { car.position.y = BT + 60; fingers.forEach((f, k) => (f.position.x = (k ? 1 : -1) * 35)); },
      frame: ({ dt, params }) => {
        if ((params.next ?? 0) !== lastPick) { lastPick = params.next ?? 0; kindIx = (kindIx + 1) % KINDS.length; S.reset(); phase = 0; phaseT = 0; }
        const sim = S.get(); const kind = KINDS[kindIx];
        for (const k of KINDS) objMesh[k].forEach(m => (m.visible = k === kind && !!sim));
        if (!sim) return { status: 'Loading the physics engine…', load: 0 };
        // demo cycle: close until the force is reached, lift, hold, lower, open
        phaseT += dt;
        const close = phase < 3, lift = phase === 1;
        if (phase === 0 && sim.holding && phaseT > 0.8) { phase = 1; phaseT = 0; }
        else if (phase === 1 && phaseT > 2.5) { phase = 2; phaseT = 0; }
        else if (phase === 2 && phaseT > 1.6) { phase = 3; phaseT = 0; }
        else if (phase === 3 && phaseT > 1.4) { S.reset(); phase = 0; phaseT = 0; }
        sim.step(Math.min(dt, 1 / 30), { close, targetN: params.target ?? 3, lift });
        car.position.y = BT + sim.palmY * 1000;
        sim.fingers.forEach((f, k) => (fingers[k].position.x = f.translation().x * 1000));
        objMesh[kind].forEach((m, i) => { const b = sim.parts[i], p = b.translation(), q = b.rotation(); m.position.set(p.x * 1000, BT + p.y * 1000, p.z * 1000); m.quaternion.set(q.x, q.y, q.z, q.w); });
        const F = sim.force, n = fsrCounts(F), o = GRIP_OBJECTS[kind];
        const words = phase === 0 ? (sim.holding ? 'reached the target' : 'closing') : phase === 1 ? (sim.palmY > 0.1 && sim.objectY < 0.03 ? 'lifted, but it slipped out: raise the target force' : 'lifting it') : phase === 2 ? 'lowering' : 'opening';
        return { status: `${o.name} · ${words} · FSR ${F.toFixed(1)} N (ADC ${n}) · target ${(params.target ?? 3).toFixed(1)} N · fingers ${(sim.gap * 1000).toFixed(0)} mm apart`, load: Math.min(1, F / 10) };
      },
    };
    return { asm: A, camera: [240, 260, 330], target: [0, 60, 0], props, run };
  },
  parts: {
    base: { name: 'Base plate', cat: 'printed', what: 'A 220 × 140 mm printed plate.', why: 'Holds the column and the electronics.', without: 'The column tips when the gripper lifts.', printed: { material: 'PETG', infill: '25%', time: '3 h' } },
    column: { name: 'Column', cat: 'printed', what: 'A 170 mm square post.', why: 'The carriage slides up and down it.', without: 'No lift.', printed: { material: 'PETG', infill: '30%', time: '2 h' } },
    liftRack: { name: 'Lift rack', cat: 'printed', what: 'Gear teeth along the column.', why: 'The lift servo\'s gear climbs them.', without: 'The servo has nothing to push on.', printed: { material: 'PETG', infill: '50%', time: '40 m' } },
    carriage: { name: 'Carriage and arm', cat: 'printed', what: 'A sleeve round the column with an arm reaching forward.', why: 'Carries the gripper out over the table.', without: 'The gripper can\'t reach anything.', printed: { material: 'PETG', infill: '30%', time: '1 h 20 m' } },
    sg90: { vin: [4.8, 6], peakAmps: 0.65, name: 'SG90 lift servo', cat: 'motor', what: 'A small plastic-gear servo.', why: 'Turns a gear on the column rack to raise and lower the gripper.', without: 'It can grip but not lift.', amps: 0.01, runAmps: 0.2, rail: 'ext5' },
    palm: { name: 'Palm', cat: 'printed', what: 'The block the fingers slide in.', why: 'Guides both racks so the fingers stay parallel.', without: 'The fingers twist apart under load.', printed: { material: 'PETG', infill: '40%', time: '1 h' } },
    mg90s: { vin: [4.8, 6], peakAmps: 0.7, name: 'MG90S grip servo', cat: 'motor', what: 'A small metal-gear servo.', why: 'Its Ø16 mm pinion drives both racks: ≈24 N total at stall.', without: 'The fingers don\'t move.', specs: [['Stall torque', '2.0 kg·cm (0.196 N·m)']], amps: 0.01, runAmps: 0.25, rail: 'ext5' },
    finger: { name: 'Finger with rack', cat: 'printed', what: 'A rack (toothed bar) and a finger in one print.', why: 'The pinion pushes both racks in opposite directions: the fingers meet in the middle.', without: 'No grip.', printed: { material: 'PETG', infill: '50%', time: '50 m' } },
    pad: { name: 'Rubber pad', cat: 'hardware', what: 'A 1.5 mm self-adhesive rubber strip.', why: 'Friction: rubber on most things is μ ≈ 0.6, printed plastic ≈ 0.3.', without: 'Objects slide out when you lift.' },
    fsr: { name: 'FSR 402 force sensor', cat: 'sensor', what: 'A Ø13 mm pad whose resistance falls as it\'s pressed: ~6 kΩ at 1 N, ~1.5 kΩ at 5 N (typical).', why: 'Tells the firmware how hard it\'s squeezing.', without: 'The gripper either crushes or drops things.', specs: [['Range', '≈0.2–20 N'], ['Accuracy', '±25 % part to part']] },
    resistor: { name: '10 kΩ resistor', cat: 'hardware', what: 'Fixed resistor.', why: 'With the FSR it makes a voltage divider the ESP32 can read.', without: 'The pin floats: random readings.' },
    esp32: { logic: 3.3, pinMaxmA: 12, name: 'ESP32 DevKit', cat: 'brain', what: 'A Wi-Fi microcontroller.', why: 'Reads the FSR with its 12-bit ADC and drives both servos.', without: 'Nothing decides when to stop squeezing.', amps: 0.08, rail: 'ext5' },
    barrelJack: { name: 'DC jack (5 V 2 A supply)', cat: 'power', what: 'Socket for a 5 V, 2 A plug-in supply.', why: 'Two servos starting together can pull over 1 A.', without: 'The ESP32 browns out when the servos move.' },
  },
  rails: [{ id: 'ext5', name: '5 V 2 A supply', volts: 5, capA: 2, from: '', kind: 'supply', peakA: 2.5 }],
  wires: [
    { id: 'e-v', from: 'jack.+', to: 'esp32.VIN', color: 'red', carries: '5 V to the ESP32', why: 'VIN feeds its 3.3 V regulator.', volts: 5, amps: 0.1 },
    { id: 'e-g', from: 'jack.-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground for everything.', volts: 0 },
    { id: 'g-s', from: 'gripServo.plug', to: 'esp32.D18', color: 'orange', carries: 'Grip servo signal', why: 'Any output pin can make servo pulses on the ESP32.', volts: 3.3 },
    { id: 'g-v', from: 'gripServo.plug', to: 'jack.+', color: 'red', carries: 'Grip servo 5 V', why: 'Straight from the supply, not through the ESP32.', volts: 5, amps: 0.7 },
    { id: 'g-g', from: 'gripServo.plug', to: 'jack.-', color: 'brown', carries: 'Grip servo ground', why: 'Return path.', volts: 0 },
    { id: 'l-s', from: 'liftServo.plug', to: 'esp32.D19', color: 'orange', carries: 'Lift servo signal', why: 'Second servo, second pin.', volts: 3.3 },
    { id: 'l-v', from: 'liftServo.plug', to: 'jack.+', color: 'red', carries: 'Lift servo 5 V', why: 'From the supply.', volts: 5, amps: 0.65 },
    { id: 'l-g', from: 'liftServo.plug', to: 'jack.-', color: 'brown', carries: 'Lift servo ground', why: 'Return path.', volts: 0 },
    { id: 'f-1', from: 'fsr.1', to: 'esp32.3V3', color: 'red', carries: '3.3 V to the FSR', why: 'Top of the divider. Use 3.3 V: the ADC pins must never see 5 V.', volts: 3.3 },
    { id: 'f-2', from: 'fsr.2', to: 'esp32.D34', color: 'white', carries: 'Divider middle', why: 'D34 is input-only and on ADC1, which works while Wi-Fi is on.', volts: 3.3 },
    { id: 'r-1', from: 'r10k.1', to: 'esp32.D34', color: 'white', carries: 'Divider middle', why: 'The resistor pulls the pin to ground when the pad isn\'t pressed.', volts: 3.3 },
    { id: 'r-2', from: 'r10k.2', to: 'esp32.GND2', color: 'black', carries: 'Bottom of the divider', why: 'Ground.', volts: 0 },
  ],
  steps: [
    { chapter: 'Frame', title: 'Base, column and rack', say: 'Screw the column to the base and glue the rack strip along it.', why: 'The lift servo\'s gear needs teeth to climb.', add: ['base', 'column', 'liftRack'] },
    { chapter: 'Lift', title: 'Carriage and lift servo', say: 'Slide the carriage on, with the SG90 on its side so its gear meshes with the rack.', why: 'Turning the servo walks the carriage up and down.', add: ['carriage', 'liftServo'] },
    { chapter: 'Gripper', title: 'Palm and grip servo', say: 'Screw the palm under the arm, then the MG90S on top with its shaft down through the palm.', why: 'The pinion on the shaft sits between the two racks.', add: ['palm', 'gripServo'] },
    { chapter: 'Gripper', title: 'Fingers and pads', say: 'Slide both finger racks into the palm slot from opposite sides, meshing with the pinion. Stick a rubber pad on each.', why: 'Opposite sides of one gear move in opposite directions: the fingers close together.', careful: 'Mesh both racks with the fingers equally open, or it grips off-centre.', add: ['fingerL', 'fingerR', 'padL', 'padR'] },
    { chapter: 'Gripper', title: 'Force sensor', say: 'Stick the FSR on the left pad, its tail running up the finger.', why: 'The force on one finger equals the force on the other: one sensor is enough.', careful: 'Don\'t bend the tail sharply where it leaves the pad: the traces crack.', add: ['fsr'] },
    { chapter: 'Electronics', title: 'ESP32, divider resistor, jack', say: 'Seat the ESP32 on its carrier and solder the 10 kΩ resistor next to it.', why: 'The resistor and FSR form the divider; keep it short.', add: ['esp32', 'r10k', 'jack'] },
    { chapter: 'Wiring', title: 'Power', say: 'Supply 5 V to the ESP32\'s VIN and both servos\' red wires; all grounds together.', why: 'Servos get power straight from the supply.', wires: ['e-v', 'e-g', 'g-v', 'g-g', 'l-v', 'l-g'] },
    { chapter: 'Wiring', title: 'Signals and the force divider', say: 'Servo signals to D18 and D19. FSR between 3.3 V and D34, 10 kΩ from D34 to ground.', why: 'More force → lower FSR resistance → higher voltage on D34.', wires: ['g-s', 'l-s', 'f-1', 'f-2', 'r-1', 'r-2'], power: true },
  ],
  code: { file: 'force_gripper.ino', lines: [
    L('// Force-sensing gripper: close until the fingertip feels TARGET_N, then lift.'),
    L('#include <ESP32Servo.h>'),
    L(''),
    L('Servo grip, lift;'),
    L('const int GRIP_PIN = 18, LIFT_PIN = 19, FSR_PIN = 34;'),
    L('float TARGET_N = 3.0;                     // newtons'),
    L('const int OPEN = 20, CLOSED = 160;        // grip servo degrees (set on your build)'),
    L(''),
    L('// FSR 402 in a divider with 10 kΩ to ground, 3.3 V at the top.'),
    L('// Typical curve: R ≈ 6000 / F^0.9 Ω. Calibrate yours with known weights.'),
    L('float newtons() {'),
    L('  int raw = analogRead(FSR_PIN);           // 0–4095'),
    L('  if (raw < 20) return 0;'),
    L('  float rFsr = 10000.0 * (4095.0 / raw - 1);'),
    L('  return pow(6000.0 / rFsr, 1 / 0.9);'),
    L('}'),
    L(''),
    L('void setup() {'),
    L('  grip.attach(GRIP_PIN); lift.attach(LIFT_PIN);'), L('  analogReadResolution(12);'), L('  Serial.begin(115200);'),
    L('}'),
    L(''),
    L('void loop() {'),
    L('  lift.write(0); grip.write(OPEN); delay(800);'),
    L('  // close one degree at a time until the pad reads the target'),
    L('  int a = OPEN;'),
    L('  while (a < CLOSED && newtons() < TARGET_N) { grip.write(++a); delay(15); }', '15 ms per degree: slower = less overshoot'),
    L('  Serial.printf("held at %d deg, %.1f N\\n", a, newtons());'),
    L('  lift.write(90); delay(2500);              // lift ~50 mm and hold'),
    L('  if (newtons() < 0.2) Serial.println("slipped: raise TARGET_N");'),
    L('  lift.write(0); delay(1600);'),
    L('}'),
  ] },
  breaks: [
    { title: 'It crushes soft things', see: 'Sponge squashed flat.', why: 'Target force too high for it.', fix: 'Lower TARGET_N; soft objects need 1–2 N.' },
    { title: 'Hard things get gripped too hard', see: 'Force jumps past the target.', why: 'A rigid object goes from 0 to full force in a fraction of a degree: the servo has already moved past.', fix: 'Close more slowly near contact (longer delay per degree).' },
    { title: 'Readings jump around', see: 'Force flickers with nothing touching.', why: 'D34 floating: the 10 kΩ resistor isn\'t connected to ground.', fix: 'Check the divider: FSR to 3.3 V, resistor to GND, both meeting at D34.' },
  ],
};

// ───────────────────────── 3. reaction-wheel pendulum ─────────────────────────
/** A 24 mm brushless motor with its driver board on the back (the Nidec 24H type): PWM, DIR, BRAKE, FG. Shaft along +z. */
function wheelMotor() {
  const g = group('wheelMotor', cyl(12, 18, mat(0x1b1c1f, { metal: 0.3, rough: 0.5 }), [0, 0, 9], 32).rotateX(Math.PI / 2));
  g.add(box(42, 42, 1.6, mat(C.pcbGreen, { rough: 0.6 }), [0, 0, -0.8], 1));
  g.add(box(10, 5, 6, mat(0xf2f2f2, { rough: 0.6 }), [16, -14, -4], 0.4));
  const shaft = cyl(2, 10, mat(C.silver, { metal: 0.9, rough: 0.3 }), [0, 0, 22], 16); shaft.rotation.x = Math.PI / 2; g.add(shaft);
  return pins(g, row(['VCC', 'GND', 'BRAKE', 'PWM', 'DIR', 'FG'], [16 - 6.35, -18, -6], [2.54, 0, 0]));
}
function flywheel() {
  const prof: [number, number][] = [[3, -3], [45, -3], [45, 3], [38, 3], [38, 1], [8, 1], [8, 3], [3, 3]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 72); g.rotateX(Math.PI / 2);
  const m = mesh(g, mat(0x9aa0a6, { metal: 0.9, rough: 0.28 }));
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, h = cyl(6, 2.2, mat(0x0d0e10, { rough: 0.9 }), [Math.cos(a) * 23, Math.sin(a) * 23, 0], 20); h.rotation.x = Math.PI / 2; h.userData.noPhys = true; m.add(h); }
  return group('flywheel', m);
}
export const reactionWheel: ProjectDef = {
  id: 'reaction-wheel', name: 'Reaction-wheel balancer', tagline: 'A stick on a bearing that stands itself up by spinning a heavy wheel: push it and it catches itself.',
  category: 'Balancing', level: 'Advanced', time: '2 weekends', brain: 'ESP32', sensors: ['IMU (tilt + rate)', 'Motor speed (FG pulses)'],
  honest: 'The pendulum, wheel and bearing are rigid-body physics, and the controller is the same three-number law as the firmware, run at 200 Hz with sensor noise. The motor\'s torque (0.045 N·m) and top speed (≈4000 rpm) are estimates for a 24 mm brushless motor of this type: measure yours, then retune K1–K3. The real thing starts from upright held by hand; it can\'t jump up from lying down.',
  howItWorks: [
    'Spin a wheel one way and its motor pushes the frame the other way. That push is what keeps the stick upright.',
    'The IMU measures the lean angle and how fast it\'s falling, 200 times a second.',
    'Torque = K1 × lean + K2 × lean rate: lean left → spin the wheel to push the frame right.',
    'Each correction leaves the wheel spinning a little faster. K3 × wheel speed slowly bleeds that off, or the wheel reaches top speed and can\'t push any more.',
    'Past about 10° the motor can\'t out-push gravity, and past 35° the firmware gives up and cuts the motor.',
  ],
  sequence: [['IMU', 'ESP32', 'I²C: angle + rate (every 5 ms)'], ['Motor', 'ESP32', 'FG pulses → wheel speed'], ['ESP32', 'ESP32', 'τ = K1·θ + K2·θ̇ + K3·ω'], ['ESP32', 'Motor', 'PWM duty + DIR']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'base', plate(160, 120), 0, [0, -30, 0], 'base');
    const PY = 42; // pivot height
    for (const [k, z] of [[0, -22], [1, 22]] as const) {
      A.add(A.root, 'bearingBlock', box(36, PY + 12 - BT, 10, PETG(FILAMENT.leg), [0, BT + (PY + 12 - BT) / 2, z], 2), 1, [0, 0, z * 2], `block${k}`);
      const b = bearing('608'); b.rotation.x = Math.PI / 2; b.position.set(0, PY, z); A.add(A.root, 'bearing608', b, 1, [0, 0, z * 3], `bearing${k}`);
    }
    // the pendulum: a printed frame on an 8 mm shaft through both bearings
    const pend = new THREE.Group(); pend.position.y = PY; A.root.add(pend);
    A.add(pend, 'shaft8', cyl(4, 60, mat(0xc4c8cd, { metal: 0.92, rough: 0.25 }), [0, 0, 0], 24).rotateX(Math.PI / 2), 2, [0, 0, 40], 'shaft');
    const frameGeo = mergeGeometries([new THREE.BoxGeometry(50, 150, 5).translate(0, 75, 0), new THREE.BoxGeometry(24, 18, 30).translate(0, 0, 0)].map(g => (g.index ? g.toNonIndexed() : g)));
    A.add(pend, 'pendFrame', new THREE.Mesh(frameGeo, PETG(FILAMENT.body)), 2, [0, 30, 0], 'frame');
    const mot = wheelMotor(); mot.position.set(0, 110, 2.5); A.add(pend, 'wheelMotor', mot, 3, [0, 0, 40], 'motor');
    for (const [k, [x, y]] of ([[-15, -15], [15, -15], [-15, 15], [15, 15]] as [number, number][]).entries()) { const s = capScrew(6, 'M2.5'); s.rotation.x = -Math.PI / 2; s.position.set(x, 110 + y, -2.5); A.add(pend, 'm25screw', s, 3, [0, 0, -30], `motor.screw${k}`); }
    const fw = flywheel(); fw.position.set(0, 110, 26); A.add(pend, 'flywheel', fw, 4, [0, 0, 60], 'flywheel');
    const es = esp32(); es.rotation.z = Math.PI / 2; es.rotation.y = Math.PI; es.position.set(0, 72, -12); A.add(pend, 'esp32', es, 5, [0, 0, -40], 'esp32');
    for (const [k, y] of [[0, 52], [1, 92]] as const) for (const x of [-9, 9]) { const so = hexStandoff(9, 'M3'); so.rotation.x = -Math.PI / 2; so.position.set(x, y, -2.5); A.add(pend, 'm3standoff', so, 5, [0, 0, -30], `esp32.so${k}${x}`); }
    const imu = mpu6050(); imu.rotation.x = Math.PI / 2; imu.position.set(0, 25, 4); A.add(pend, 'mpu6050', imu, 5, [0, 0, 40], 'imu');
    // power on the base
    const bat = lipo3s('3S 11.1V 1000mAh'); bat.scale.set(0.7, 1, 0.8); bat.position.set(-38, BT, 38); A.add(A.root, 'lipo3s', bat, 6, [0, 40, 0], 'lipo');
    const sw = rocker(); sw.position.set(55, BT, 40); A.add(A.root, 'rocker', sw, 6, [0, 30, 0], 'sw');
    const bk = buck(); bk.position.set(50, BT + 1, -40); A.add(A.root, 'buck', bk, 6, [0, 30, 0], 'buck');
    const S = lazySim(R => new ReactionWheelSim(R, 0.05));
    let wheelAng = 0, lastPush = 0, lastReset = 0;
    const run: RunHooks = {
      controls: [
        { id: 'on', label: 'Balancing', kind: 'toggle', value: 1 },
        { id: 'k3', label: 'Wheel-speed feedback (K3)', kind: 'toggle', value: 1 },
        { id: 'push', label: 'Push it', kind: 'button', value: 0 },
        { id: 'reset', label: 'Stand it up again', kind: 'button', value: 0 },
      ],
      rest: () => { pend.rotation.z = 0; },
      frame: ({ dt, params }) => {
        if ((params.reset ?? 0) !== lastReset) { lastReset = params.reset ?? 0; S.reset(); }
        const sim = S.get();
        if (!sim) return { status: 'Loading the physics engine…', load: 0 };
        if ((params.push ?? 0) !== lastPush) { lastPush = params.push ?? 0; sim.nudge(); }
        sim.enabled = (params.on ?? 1) > 0;
        sim.step(Math.min(dt, 1 / 30), { ...WHEEL_GAINS, k3: (params.k3 ?? 1) > 0 ? WHEEL_GAINS.k3 : 0 });
        pend.rotation.z = sim.theta;
        wheelAng += (sim.wheelSpeed) * Math.min(dt, 1 / 30); fw.rotation.z = wheelAng;
        const rpm = Math.abs(sim.wheelSpeed) * 60 / (2 * Math.PI), sat = Math.abs(sim.wheelSpeed) / WHEEL_MOTOR.noLoad;
        const status = sim.fallen ? `Fell over at ${deg(sim.theta).toFixed(0)}°: the motor is cut. Press "Stand it up again".`
          : !sim.enabled ? `Motor off: falling (${deg(sim.theta).toFixed(1)}°)`
          : `Upright within ${Math.abs(deg(sim.theta)).toFixed(1)}° · wheel ${rpm.toFixed(0)} rpm (${Math.round(sat * 100)} % of top speed) · torque ${(sim.tau * 1000).toFixed(1)} mN·m${sat > 0.8 ? ' · wheel nearly saturated' : ''}`;
        return { status, load: Math.min(1, Math.abs(sim.tau) / WHEEL_MOTOR.stall) };
      },
    };
    return { asm: A, camera: [300, 240, 380], target: [0, 90, 0], run };
  },
  parts: {
    base: { name: 'Base plate', cat: 'printed', what: 'A 160 × 120 mm printed plate.', why: 'Holds the bearing blocks and the battery.', without: 'Nothing to pivot on.', printed: { material: 'PETG', infill: '25%', time: '2 h' } },
    bearingBlock: { name: 'Bearing block', cat: 'printed', what: 'A printed block with a 22 mm pocket.', why: 'Each one holds a 608 bearing: the pivot.', without: 'A plain hole has too much friction for a balancer.', printed: { material: 'PETG', infill: '40%', time: '45 m' } },
    bearing608: { name: '608-2RS bearing', cat: 'hardware', what: '8 × 22 × 7 mm ball bearing.', why: 'Low friction pivot: the controller only has to fight gravity, not sticking.', without: 'The pendulum sticks, then jumps.' },
    shaft8: { name: '8 mm steel shaft', cat: 'hardware', what: '60 mm of 8 mm rod (or an M8 bolt).', why: 'Runs through both bearings and the frame.', without: 'No pivot.' },
    pendFrame: { name: 'Pendulum frame', cat: 'printed', what: 'A 150 mm printed plate with a hub at the bottom.', why: 'Carries the motor up high and the ESP32 and IMU.', without: 'Nothing to balance.', printed: { material: 'PETG', infill: '30%', time: '2 h' } },
    wheelMotor: { vin: [10, 13], peakAmps: 1.5, name: '24 mm brushless motor with driver (Nidec 24H type)', cat: 'motor', what: 'A flat brushless motor with its driver on the back: takes PWM, direction and brake, and gives speed pulses.', why: 'Fast, precise torque in both directions without a separate driver board.', without: 'Nothing to push against.', specs: [['Torque', '≈0.045 N·m (estimate: measure yours)'], ['Speed', '≈4000 rpm no load (estimate)'], ['Supply', '12 V']], amps: 0.1, runAmps: 0.6, rail: 'bat' },
    flywheel: { name: 'Steel flywheel', cat: 'hardware', what: 'A Ø90 mm steel disc, mass mostly in the rim.', why: 'Rim mass gives the most inertia for its weight: more push per change in speed.', without: 'The motor spins up instantly and pushes nothing.' },
    esp32: { logic: 3.3, pinMaxmA: 12, name: 'ESP32 DevKit', cat: 'brain', what: 'A fast microcontroller.', why: 'Runs the balance loop 200 times a second.', without: 'It falls.', amps: 0.08, rail: '5v' },
    mpu6050: { logic: 3.3, name: 'MPU-6050 IMU', cat: 'sensor', what: 'An accelerometer and a gyroscope on one chip.', why: 'The angle comes from blending both: the gyro is fast, the accelerometer doesn\'t drift.', without: 'It doesn\'t know it\'s leaning.', amps: 0.004, rail: '5v' },
    lipo3s: { name: '3S LiPo 1000 mAh', cat: 'power', what: '11.1 V lithium polymer battery.', why: 'The motor wants 12 V; a 3S pack is 11.1–12.6 V.', without: 'No power.' },
    rocker: { name: 'Power switch', cat: 'power', what: 'A rocker switch on the battery +.', why: 'Lets you cut the motor instantly.', without: 'You have to unplug the battery to stop it.' },
    buck: { name: 'Buck converter (12 V → 5 V)', cat: 'power', what: 'A small switching regulator.', why: 'The ESP32 needs 5 V; it turns 11 V into 5 V without much heat.', without: 'The ESP32 can\'t run from the battery.' },
  },
  rails: [{ id: 'bat', name: '3S LiPo', volts: 11.1, capA: 20, from: '', kind: 'battery', mAh: 1000, cells: 3 }, { id: '5v', name: 'Buck 5 V', volts: 5, capA: 2, from: 'bat', kind: 'buck', dropout: 1.5, vinMax: 28 }],
  wires: [
    { id: 'b-sw', from: 'lipo.+', to: 'sw.1', color: 'red', awg: 20, carries: 'Battery + to the switch', why: 'One switch cuts everything.', volts: 11.1, amps: 1.5 },
    { id: 'sw-m', from: 'sw.2', to: 'motor.VCC', color: 'red', awg: 22, carries: '11 V to the motor', why: 'The driver on the motor\'s back takes battery voltage directly.', volts: 11.1, amps: 1.5 },
    { id: 'b-mg', from: 'lipo.-', to: 'motor.GND', color: 'black', awg: 22, carries: 'Motor ground', why: 'Return path.', volts: 0 },
    { id: 'sw-bk', from: 'sw.2', to: 'buck.IN+', color: 'red', carries: '11 V to the buck', why: 'Makes the ESP32\'s 5 V.', volts: 11.1, amps: 0.1 },
    { id: 'bk-g', from: 'lipo.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'bk-e', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V to the ESP32', why: 'Set the buck to 5.0 V before connecting.', avoid: 'Check the buck output with a meter first: they ship at random voltages.', volts: 5 },
    { id: 'bk-eg', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'm-p', from: 'esp32.D25', to: 'motor.PWM', color: 'yellow', carries: 'Speed (PWM, 20 kHz)', why: 'Duty sets the torque. On this motor type PWM is active low: check yours.', volts: 3.3 },
    { id: 'm-d', from: 'esp32.D26', to: 'motor.DIR', color: 'green', carries: 'Direction', why: 'Which way to push.', volts: 3.3 },
    { id: 'm-b', from: 'esp32.D27', to: 'motor.BRAKE', color: 'white', carries: 'Brake (HIGH = run)', why: 'The firmware pulls it LOW to stop the wheel after a fall.', volts: 3.3 },
    { id: 'm-f', from: 'motor.FG', to: 'esp32.D33', color: 'blue', carries: 'Speed pulses', why: 'Counted in an interrupt: wheel speed for K3.', volts: 3.3 },
    { id: 'i-v', from: 'imu.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V', why: 'Powers the IMU.', volts: 3.3 },
    { id: 'i-g', from: 'imu.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-c', from: 'imu.SCL', to: 'esp32.D22', color: 'yellow', carries: 'I²C clock', why: 'D22 is the ESP32\'s default SCL.', volts: 3.3 },
    { id: 'i-d', from: 'imu.SDA', to: 'esp32.D21', color: 'blue', carries: 'I²C data', why: 'D21 is the default SDA.', volts: 3.3 },
  ],
  steps: [
    { chapter: 'Pivot', title: 'Base, bearing blocks and bearings', say: 'Screw the two blocks to the base and press a 608 bearing into each.', why: 'Two bearings far apart stop the pendulum wobbling sideways.', add: ['base', 'block0', 'block1', 'bearing0', 'bearing1'] },
    { chapter: 'Pendulum', title: 'Frame on its shaft', say: 'Push the 8 mm shaft through one bearing, the frame\'s hub and the other bearing.', why: 'It should swing freely and fall over on its own: if it stops halfway, the bearings are tight.', add: ['shaft', 'frame'] },
    { chapter: 'Pendulum', title: 'Motor', say: 'Screw the motor high on the frame, shaft forward.', why: 'High up, the wheel\'s push has the most leverage.', add: ['motor', 'motor.screw0', 'motor.screw1', 'motor.screw2', 'motor.screw3'] },
    { chapter: 'Pendulum', title: 'Flywheel', say: 'Fix the flywheel to the motor shaft with its grub screw.', why: 'Mass in the rim: more inertia for the same weight.', careful: 'Balance matters: an off-centre wheel shakes the frame at speed.', add: ['flywheel'] },
    { chapter: 'Electronics', title: 'ESP32 and IMU', say: 'ESP32 on standoffs on the back, IMU flat near the pivot.', why: 'Near the pivot the IMU feels less acceleration from the swing, so its angle is cleaner.', add: ['esp32', 'imu'] },
    { chapter: 'Electronics', title: 'Battery, switch, buck', say: 'Battery and switch on the base, buck converter beside them.', why: 'Heavy things low and still: the controller doesn\'t have to balance the battery.', add: ['lipo', 'sw', 'buck'] },
    { chapter: 'Wiring', title: 'Power', say: 'Battery + through the switch to the motor and the buck; buck 5 V to the ESP32.', why: 'Leave slack in the wires crossing the pivot: they must not pull the pendulum.', wires: ['b-sw', 'sw-m', 'b-mg', 'sw-bk', 'bk-g', 'bk-e', 'bk-eg'] },
    { chapter: 'Wiring', title: 'Motor and IMU signals', say: 'PWM, DIR, BRAKE and FG to D25, D26, D27, D33; IMU to the I²C pins.', why: 'Everything the loop needs: angle in, torque out.', wires: ['m-p', 'm-d', 'm-b', 'm-f', 'i-v', 'i-g', 'i-c', 'i-d'], power: true },
  ],
  code: { file: 'reaction_wheel.ino', lines: [
    L('// Reaction-wheel balancer: torque = K1·angle + K2·rate + K3·wheel speed, 200 times a second.'),
    L('#include <Wire.h>'), L('#include <MPU6050_light.h>'),
    L(''),
    L('MPU6050 imu(Wire);'),
    L('const int PWM_PIN = 25, DIR_PIN = 26, BRAKE_PIN = 27, FG_PIN = 33;'),
    L('const float K1 = 1.6, K2 = 0.16, K3 = 0.001;   // N·m per rad, per rad/s, per rad/s of wheel'),
    L('const float TAU_MAX = 0.045;                  // motor torque at full PWM: an estimate, measure yours'),
    L('const float PULSES_PER_REV = 6;               // FG pulses per turn (check your motor)'),
    L('volatile long pulses = 0; int dir = 1;'),
    L('void IRAM_ATTR onPulse() { pulses += dir; }'),
    L(''),
    L('void setup() {'),
    L('  Wire.begin(21, 22); imu.begin(); imu.calcOffsets();   // hold it still and upright here'),
    L('  pinMode(DIR_PIN, OUTPUT); pinMode(BRAKE_PIN, OUTPUT); digitalWrite(BRAKE_PIN, HIGH);'),
    L('  ledcAttach(PWM_PIN, 20000, 8);              // 20 kHz: silent'),
    L('  attachInterrupt(FG_PIN, onPulse, RISING);'),
    L('}'),
    L(''),
    L('void loop() {'),
    L('  static uint32_t last = micros();'),
    L('  if (micros() - last < 5000) return;          // 200 Hz'),
    L('  last += 5000;'),
    L('  imu.update();'),
    L('  float th = imu.getAngleX() * DEG_TO_RAD;     // the axis your board\'s X points along', 'complementary filter inside the library'),
    L('  float thd = imu.getGyroX() * DEG_TO_RAD;'),
    L('  noInterrupts(); long p = pulses; pulses = 0; interrupts();'),
    L('  float wheel = p / PULSES_PER_REV * TWO_PI / 0.005;   // rad/s'),
    L('  if (fabs(th) > 0.6) { ledcWrite(PWM_PIN, 255); digitalWrite(BRAKE_PIN, LOW); return; }   // fallen: stop'),
    L('  float tau = K1 * th + K2 * thd + K3 * wheel;'),
    L('  float duty = constrain(tau / TAU_MAX, -1, 1);'),
    L('  dir = duty >= 0 ? 1 : -1; digitalWrite(DIR_PIN, duty >= 0);'),
    L('  ledcWrite(PWM_PIN, 255 - (int)(fabs(duty) * 255));   // active-low PWM on this motor type'),
    L('}'),
  ] },
  breaks: [
    { title: 'It oscillates harder and harder', see: 'Wobbles grow until it falls.', why: 'K2 (damping) too low, or the IMU axis sign is reversed.', fix: 'Tilt it by hand with the motor off and watch the sign of th on Serial; then raise K2.' },
    { title: 'Balances, then slowly falls', see: 'Fine for 10 s, wheel getting faster, then over it goes.', why: 'The wheel reached top speed and can\'t push any more.', fix: 'Raise K3 a little so the wheel speed is bled off.' },
    { title: 'Twitchy and noisy', see: 'Buzzing, jittering.', why: 'Frame flex or a loose flywheel feeding back into the IMU.', fix: 'Stiffen the frame; tighten the grub screw; keep the IMU near the pivot.' },
  ],
};
