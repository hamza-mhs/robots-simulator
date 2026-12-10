// Phase 6 robots, part 2: the weight-sorting conveyor and the power-aware rover. Same arrangement as phase6a:
// a Rapier world from src/physics/rigs.ts does the physics, the 3D model shows it. mm here, metres there.
import * as THREE from 'three';
import { Asm } from '../../models/assembly';
import { batt18650x2, caster, esp32, mpu6050, rocker, tb6612, ttMotor, wheel } from '../../models/components';
import { arduinoNano, barrelJack } from '../../models/parts2';
import { breakBeam, ina219 } from '../../models/parts3';
import { carrier, servoTower } from '../../models/mount';
import { C, box, cyl, group, mat, mesh, pins, row } from '../../models/kit';
import { FILAMENT, PETG } from '../../models/printed';
import { hexStandoff, panScrew } from '../../models/hardware';
import { ConveyorSim, DECK_L, GATE_OPEN, PowerRoverSim, RAMP_W, RAMP_X, loadRapier } from '../../physics/rigs';
import type { ProjectDef, RunHooks } from '../types';
import { L } from './util';

const BT = 5;
function lazySim<T>(make: (R: Awaited<ReturnType<typeof loadRapier>>) => T) {
  let sim: T | null = null, asked = false;
  return { get: () => { if (!asked) { asked = true; void loadRapier().then(R => { sim = make(R); }); } return sim; }, reset: () => { asked = false; sim = null; } };
}

// ───────────────────────── 4. weight-sorting conveyor ─────────────────────────
const BELT_Y = BT + 120; // belt top; the physics floor (−120 mm) is the base top
/** 1 kg aluminium bar load cell (80 × 12.7 × 12.7) with its strain-gauge window and 4-wire lead. Long axis x. */
function loadCell() {
  const g = group('loadcell', box(80, 12.7, 12.7, mat(0xc9ced4, { metal: 0.8, rough: 0.35 }), [0, 0, 0], 0.6));
  g.add(cyl(4.2, 13, mat(0x2a2c30, { rough: 0.7 }), [-2, 0, 0], 20).rotateX(Math.PI / 2), cyl(4.2, 13, mat(0x2a2c30, { rough: 0.7 }), [6, 0, 0], 20).rotateX(Math.PI / 2));
  g.add(box(10, 2, 13, mat(0xf2f2f2, { rough: 0.6 }), [2, 7.2, 0], 0.5));
  return pins(g, row(['E+', 'E-', 'A-', 'A+'], [-40, 0, -3.8], [0, 0, 2.54]));
}
/** HX711 24-bit load-cell amplifier board (34 × 20). */
function hx711() {
  const g = group('hx711', box(34, 1.6, 20, mat(C.pcbGreen, { rough: 0.6 }), [0, 0.8, 0], 0.4), box(8, 1.4, 6, mat(0x111111, { rough: 0.5 }), [0, 2.3, 0], 0.2));
  pins(g, row(['E+', 'E-', 'A-', 'A+', 'B-', 'B+'], [-15.5, 1.6, -6.35], [0, 0, 2.54]));
  return pins(g, row(['GND', 'DT', 'SCK', 'VCC'], [15.5, 1.6, -3.81], [0, 0, 2.54]));
}
function tray(w: number, d: number) {
  const m = PETG(FILAMENT.leg);
  return group('bin', box(w, 3, d, m, [0, 1.5, 0], 1), box(w, 30, 3, m, [0, 15, -d / 2 + 1.5], 1), box(w, 30, 3, m, [0, 15, d / 2 - 1.5], 1), box(3, 30, d, m, [-w / 2 + 1.5, 15, 0], 1), box(3, 30, d, m, [w / 2 - 1.5, 15, 0], 1));
}
const ITEM_GRAMS = [30, 90, 45, 110, 25, 70, 55, 130];
export const weightSorter: ProjectDef = {
  id: 'weight-sorter', name: 'Weight-sorting conveyor', tagline: 'A belt brings each item onto a load cell, stops, weighs it, and a servo arm sends heavy ones one way and light ones the other.',
  category: 'Sensing & tracking', level: 'Intermediate', time: 'A weekend', brain: 'Arduino Nano', sensors: ['Load cell + HX711', 'Break-beam'],
  honest: 'The items, belt friction, the springy weighing bed and the diverter are rigid-body physics; the reading comes from how far the bed really sinks, with ±0.3 g of noise like an HX711. A real load cell also drifts with temperature and needs calibrating with a known weight; the 420 counts-per-gram in the code is a placeholder.',
  howItWorks: [
    'The belt carries an item until it breaks the infrared beam across the weighing section.',
    'The belt stops. After 0.6 s for the bounce to settle, the HX711 takes 20 readings and averages them.',
    'Inside the load cell, a strain gauge stretches by millionths of a millimetre. The HX711 amplifies that into a 24-bit number: grams after calibration.',
    'Heavier than the threshold → the servo swings its arm across the belt, steering the item off into the "heavy" bin. Lighter → the arm stays parked and the item rides off the end.',
  ],
  sequence: [['Break-beam', 'Nano', 'LOW: item on the scale'], ['Nano', 'TB6612', 'belt stop'], ['HX711', 'Nano', '20 readings → grams'], ['Nano', 'Servo', 'arm across (heavy) or parked'], ['Nano', 'TB6612', 'belt on']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'board', box(600, BT, 260, mat(0xc8a878, { rough: 0.8 }), [20, BT / 2, 0], 2), 0, [0, -30, 0], 'board');
    for (const [k, [x, z]] of ([[-200, -29.5], [-200, 29.5], [195, -29.5], [195, 29.5]] as [number, number][]).entries()) A.add(A.root, 'leg', box(10, 102, 10, PETG(FILAMENT.body), [x, BT + 51, z], 1.5), 1, [0, -30, 0], `leg${k}`);
    for (const [k, z] of [[0, -29.5], [1, 29.5]] as const) A.add(A.root, 'rail', box(450, 20, 5, PETG(FILAMENT.body), [-7.5, BELT_Y - 8, z], 1.5), 1, [0, 0, z], `rail${k}`);
    for (const [k, x] of [[0, -225], [1, 210]] as const) { const r = cyl(10, 54, PETG(FILAMENT.leg), [x, BELT_Y - 10, 0], 32); r.rotation.x = Math.PI / 2; A.add(A.root, 'roller', r, 2, [0, 30, 0], `roller${k}`); }
    const belt = group('belt', box(435, 1.2, 50, mat(0x1b1c1f, { rough: 0.9 }), [-7.5, BELT_Y - 0.6, 0]), box(435, 1.2, 50, mat(0x1b1c1f, { rough: 0.9 }), [-7.5, BELT_Y - 19.4, 0]));
    for (const x of [-225, 210]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 10.6, 50, 32, 1, true, x < 0 ? Math.PI : 0, Math.PI), mat(0x1b1c1f, { rough: 0.9 })); w.rotation.x = Math.PI / 2; w.position.set(x, BELT_Y - 10, 0); w.userData.noPhys = true; belt.add(w); }
    A.add(A.root, 'belt', belt, 3, [0, 40, 0], 'belt');
    // weighing section: a bed under the belt, on a cantilevered bar load cell fixed to a cross-bar
    A.add(A.root, 'cellMount', box(20, 8, 54, PETG(FILAMENT.body), [-45, BELT_Y - 26, 0], 1), 2, [0, -20, 0], 'cellMount');
    const lc = loadCell(); lc.position.set(-5, BELT_Y - 15.5, 0); A.add(A.root, 'loadCell', lc, 2, [0, -30, 0], 'cell');
    A.add(A.root, 'weighBed', box(55, 5, 46, PETG(FILAMENT.leg), [0, BELT_Y - 3.7, 0], 1), 2, [0, 25, 0], 'bed');
    for (const [k, x] of [[0, -40], [1, 30]] as const) { const s = panScrew(20, 'M4', 'zinc'); s.position.set(x, BELT_Y - 1.2 - (x > 0 ? 0 : 22), 0); A.add(A.root, 'm4screw', s, 2, [0, 20, 0], `cell.screw${k}`); }
    // drive motor on the right roller, outside the rail
    const mot = ttMotor(); mot.rotation.y = Math.PI; mot.position.set(210, BELT_Y - 10, -44); A.add(A.root, 'ttMotor', mot, 3, [0, 0, -40], 'motor');
    // diverter: SG90 in a tower on a post beside the belt, arm hanging from its horn
    const post = box(26, BELT_Y - 5.4 - BT, 30, PETG(FILAMENT.body), [105, BT + (BELT_Y - 5.4 - BT) / 2, 54], 2); A.add(A.root, 'gatePost', post, 4, [0, -30, 30], 'gatePost');
    servoTower(A, A.root, 'SG90', [105, BELT_Y - 5.4, 45], 4, 'gate', { yaw: -Math.PI / 2, color: FILAMENT.leg });
    const pivot = new THREE.Group(); pivot.position.set(105, BELT_Y + 14, 45); A.root.add(pivot);
    A.add(pivot, 'gateArm', group('gateArm', box(100, 24, 3, PETG(0xe56a10), [50, 0, 0], 1), cyl(5, 14, PETG(0xe56a10), [0, 6, 0], 20)), 4, [0, 30, 0], 'gateArm');
    // break-beam across the weighing section
    for (const [k, z] of [[0, -62], [1, 62]] as const) {
      A.add(A.root, 'beamPost', box(14, BELT_Y + 3 - BT, 10, PETG(FILAMENT.body), [0, BT + (BELT_Y + 3 - BT) / 2, z + (z < 0 ? -2 : 2)], 1), 4, [0, -20, 0], `beamPost${k}`);
      const b = breakBeam(); b.position.set(0, BELT_Y + 3, z); if (z > 0) b.rotation.y = Math.PI; A.add(A.root, 'breakBeam', b, 4, [0, 20, 0], k ? 'beamRx' : 'beamTx');
    }
    A.add(A.root, 'bin', (() => { const t = tray(120, 90); t.position.set(285, BT, 0); return t; })(), 5, [40, 0, 0], 'binLight');
    A.add(A.root, 'bin', (() => { const t = tray(100, 90); t.position.set(150, BT, -95); return t; })(), 5, [0, 0, -40], 'binHeavy');
    // electronics on the board
    const nano = arduinoNano(); nano.position.set(-150, 0, -85); A.add(A.root, 'arduinoNano', nano, 6, [0, 30, 0], 'nano');
    carrier(A, A.root, nano, BT, 6, { name: 'nano', stand: 5 });
    const hx = hx711(); hx.position.set(-70, BT + 4, -80); A.add(A.root, 'hx711', hx, 6, [0, 30, 0], 'hx');
    const tb = tb6612(); tb.position.set(-60, 0, 85); A.add(A.root, 'tb6612', tb, 6, [0, 30, 0], 'tb');
    carrier(A, A.root, tb, BT, 6, { name: 'tb', stand: 5 });
    const jack = barrelJack(); jack.position.set(-200, BT, 90); A.add(A.root, 'barrelJack', jack, 6, [0, 30, 0], 'jack');
    // items (scenery): colour from light (pale) to heavy (dark)
    const props = new THREE.Group();
    const itemMesh = (g: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(24, 24, 24), mat(new THREE.Color().setHSL(0.08, 0.55, 0.78 - Math.min(0.5, g / 300)).getHex(), { rough: 0.7 })); m.castShadow = true; props.add(m); return m; };
    let meshes: THREE.Mesh[] = [], next = 0, feedT = 7, lastAdd = 0; // the first item drops straight away
    const S = lazySim(R => new ConveyorSim(R));
    const add = (sim: ConveyorSim) => { const g = ITEM_GRAMS[next++ % ITEM_GRAMS.length]; sim.add(g / 1000); meshes.push(itemMesh(g)); };
    const run: RunHooks = {
      controls: [
        { id: 'threshold', label: 'Heavy above (g)', kind: 'slider', min: 20, max: 150, step: 5, value: 60 },
        { id: 'feed', label: 'Feed items automatically', kind: 'toggle', value: 1 },
        { id: 'add', label: 'Drop an item on the belt', kind: 'button', value: 0 },
      ],
      rest: () => { meshes.forEach(m => props.remove(m)); meshes = []; S.reset(); next = 0; feedT = 7; pivot.rotation.y = 0; },
      frame: ({ dt, params }) => {
        const sim = S.get();
        if (!sim) return { status: 'Loading the physics engine…', load: 0 };
        sim.threshold = params.threshold ?? 60;
        feedT += dt;
        if ((params.feed ?? 1) > 0 && feedT > 7 && sim.items.filter(it => it.body.translation().x < -0.12).length === 0) { feedT = 0; add(sim); }
        if ((params.add ?? 0) !== lastAdd) { lastAdd = params.add ?? 0; add(sim); }
        sim.step(Math.min(dt, 1 / 30));
        sim.items.forEach((it, i) => { const p = it.body.translation(), q = it.body.rotation(); meshes[i].position.set(p.x * 1000, BELT_Y + p.y * 1000, p.z * 1000); meshes[i].quaternion.set(q.x, q.y, q.z, q.w); });
        // tidy: forget items that have been in a bin a while
        while (sim.items.length > 8 && sim.items[0].counted) { sim.world.removeRigidBody(sim.items[0].body); sim.items.shift(); props.remove(meshes.shift()!); }
        pivot.rotation.y = sim.gateNow;
        const last = [...sim.items].reverse().find(it => it.measured !== undefined);
        const what = sim.state === 'settle' ? 'item on the scale: letting it settle' : sim.state === 'weigh' ? 'weighing (20 readings)…' : last ? `last item ${last.measured!.toFixed(1)} g → ${last.bin}` : 'belt running';
        return { status: `${what} · reading ${Math.max(0, sim.grams).toFixed(1)} g · sorted: ${sim.sorted.light} light, ${sim.sorted.heavy} heavy · diverter ${sim.gateNow > GATE_OPEN / 2 ? 'across' : 'parked'}`, load: sim.belt ? 0.4 : 0.1 };
      },
    };
    return { asm: A, camera: [180, 420, 520], target: [40, 80, 0], props, run };
  },
  parts: {
    board: { name: 'Plywood base board', cat: 'hardware', what: 'A 600 × 260 mm board.', why: 'Everything screws to it.', without: 'The frame shifts and the belt runs off.' },
    leg: { name: 'Leg', cat: 'printed', what: 'A 102 mm printed leg.', why: 'Lifts the belt so items fall into bins below.', without: 'Nowhere for them to fall.', printed: { material: 'PETG', infill: '30%', time: '35 m' } },
    rail: { name: 'Side rail', cat: 'printed', what: 'A 450 mm rail (printed in two halves and joined).', why: 'Holds the rollers and keeps items on the belt.', without: 'No frame.', printed: { material: 'PETG', infill: '30%', time: '2 h 30 m' } },
    roller: { name: 'Roller', cat: 'printed', what: 'A Ø20 mm drum on a 5 mm axle with two bearings.', why: 'The belt wraps round one at each end.', without: 'No belt.', printed: { material: 'PETG', infill: '40%', time: '40 m' } },
    belt: { name: 'Rubber belt loop', cat: 'hardware', what: '50 mm wide, 0.8–1.2 mm thick rubber band, ~900 mm round.', why: 'Grips the items (μ ≈ 0.5) and carries them.', without: 'Items don\'t move.' },
    cellMount: { name: 'Load-cell cross-bar', cat: 'printed', what: 'A bar between the rails.', why: 'Holds one end of the load cell rigidly; the other end carries the bed.', without: 'The load cell can\'t bend, so it reads nothing.', printed: { material: 'PETG', infill: '60%', time: '30 m' } },
    loadCell: { name: '1 kg bar load cell', cat: 'sensor', what: 'An aluminium bar with strain gauges where it\'s thinnest.', why: 'Bends by microns under weight; the gauges turn that into a tiny voltage.', without: 'Nothing to weigh with.', specs: [['Capacity', '1 kg'], ['Output', '1 mV/V (≈5 mV at full load)']] },
    weighBed: { name: 'Weighing bed', cat: 'printed', what: 'A 55 × 46 mm plate under the belt.', why: 'The belt passes over it; whatever sits on it presses on the load cell.', without: 'The belt\'s weight hides the item\'s.', printed: { material: 'PETG', infill: '40%', time: '20 m' } },
    m4screw: { name: 'M4 screw', cat: 'hardware', what: 'A 4 mm machine screw.', why: 'Load cells use M4 (or M5) threads.', without: 'The bed slides off.' },
    ttMotor: { vin: [3, 6], peakAmps: 1.2, name: 'TT gear motor', cat: 'motor', what: 'A small DC motor with a 1:48 gearbox.', why: 'Turns the right-hand roller.', without: 'The belt doesn\'t move.', amps: 0.15, runAmps: 0.3, rail: 'ext6' },
    gatePost: { name: 'Diverter post', cat: 'printed', what: 'A post beside the belt.', why: 'Holds the servo above belt level.', without: 'No diverter.', printed: { material: 'PETG', infill: '25%', time: '1 h' } },
    servoTower: { name: 'Servo tower', cat: 'printed', what: 'A printed box the servo drops into.', why: 'Clamps the SG90 by its tabs.', without: 'The servo twists in its mount.', printed: { material: 'PETG', infill: '30%', time: '40 m' } },
    sg90: { vin: [4.8, 6], peakAmps: 0.65, name: 'SG90 servo', cat: 'motor', what: 'A small servo.', why: 'Swings the diverter arm across the belt for heavy items.', without: 'Everything goes in one bin.', amps: 0.01, runAmps: 0.2, rail: 'ext6' },
    gateArm: { name: 'Diverter arm', cat: 'printed', what: 'A 100 mm arm hanging from the servo horn.', why: 'Across the belt at 46°, it steers items off the side.', without: 'Items can\'t be separated.', printed: { material: 'PETG', infill: '30%', time: '20 m' } },
    beamPost: { name: 'Beam post', cat: 'printed', what: 'A small post.', why: 'Holds a break-beam half at item height.', without: 'The beam misses short items.', printed: { material: 'PETG', infill: '20%', time: '15 m' } },
    breakBeam: { logic: 5, name: 'IR break-beam (3 mm, pair)', cat: 'sensor', what: 'An infrared emitter and a receiver facing each other.', why: 'The receiver output goes LOW the moment an item blocks the beam: exactly on the scale.', without: 'The Nano doesn\'t know when to stop and weigh.', amps: 0.01, rail: 'usb' },
    bin: { name: 'Bin', cat: 'printed', what: 'An open tray.', why: 'Catches sorted items.', without: 'Items end up on the floor.', printed: { material: 'PETG', infill: '15%', time: '1 h 30 m' } },
    arduinoNano: { logic: 5, pinMaxmA: 20, name: 'Arduino Nano', cat: 'brain', what: 'A small Arduino.', why: 'Runs the stop, weigh, sort, go loop.', without: 'Nothing coordinates the belt and the scale.', amps: 0.03, rail: 'usb' },
    hx711: { logic: 5, name: 'HX711 load-cell amplifier', cat: 'sensor', what: 'A 24-bit converter made for load cells.', why: 'The load cell gives millivolts; the HX711 turns them into numbers, 10 or 80 times a second.', without: 'The Nano\'s own ADC is far too coarse for millivolt signals.', specs: [['Resolution', '24 bit'], ['Rate', '10 or 80 Hz']], amps: 0.0015, rail: 'usb' },
    tb6612: { logic: 5, vin: [2.5, 13.5], name: 'TB6612FNG motor driver', cat: 'brain', what: 'Two small H-bridges.', why: 'Lets a 5 V Arduino pin switch the motor\'s 6 V supply on and off fast.', without: 'Arduino pins can\'t power a motor.', amps: 0.001, rail: 'usb' },
    barrelJack: { name: 'DC jack (6 V 2 A supply)', cat: 'power', what: 'Socket for a 6 V supply.', why: 'Motor and servo power, away from the Nano\'s USB.', without: 'The Nano resets when the motor starts.' },
  },
  rails: [{ id: 'ext6', name: '6 V 2 A supply', volts: 6, capA: 2, from: '', kind: 'supply', peakA: 2.5 }, { id: 'usb', name: 'USB 5 V', volts: 5, capA: 0.5, from: '', kind: 'usb' }],
  wires: [
    { id: 'j-vm', from: 'jack.+', to: 'tb.VM', color: 'red', carries: '6 V motor supply', why: 'The driver switches this onto the motor.', volts: 6, amps: 0.6 },
    { id: 'j-g', from: 'jack.-', to: 'tb.GND', color: 'black', carries: 'Motor ground', why: 'Return path.', volts: 0 },
    { id: 'gnd', from: 'jack.-', to: 'nano.GND', color: 'black', carries: 'Common ground', why: 'Signals need a shared reference.', volts: 0 },
    { id: 'm-a', from: 'tb.AO1', to: 'motor.+', color: 'red', carries: 'Motor +', why: 'Channel A output.', volts: 6, amps: 0.6 },
    { id: 'm-b', from: 'tb.AO2', to: 'motor.-', color: 'black', carries: 'Motor −', why: 'Swap these two if the belt runs backwards.', volts: 0 },
    { id: 't-p', from: 'tb.PWMA', to: 'nano.D5', color: 'yellow', carries: 'Belt speed (PWM)', why: 'D5 is a PWM pin.', volts: 5 },
    { id: 't-s', from: 'tb.STBY', to: 'nano.D6', color: 'white', carries: 'Standby (HIGH = on)', why: 'LOW disables the driver completely.', volts: 5 },
    { id: 't-1', from: 'tb.AIN1', to: 'nano.D7', color: 'green', carries: 'Direction A1', why: 'HIGH/LOW pair sets the direction.', volts: 5 },
    { id: 't-2', from: 'tb.AIN2', to: 'nano.D8', color: 'blue', carries: 'Direction A2', why: 'Both LOW = coast.', volts: 5 },
    { id: 't-v', from: 'tb.VCC', to: 'nano.5V', color: 'red', carries: '5 V logic', why: 'The driver\'s logic side.', volts: 5 },
    { id: 't-g', from: 'tb.GND2', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'g-s', from: 'gate.plug', to: 'nano.D9', color: 'orange', carries: 'Diverter servo signal', why: 'Servo pulses on D9.', volts: 5 },
    { id: 'g-v', from: 'gate.plug', to: 'jack.+', color: 'red', carries: 'Servo 6 V', why: 'From the supply.', volts: 6, amps: 0.5 },
    { id: 'g-g', from: 'gate.plug', to: 'jack.-', color: 'brown', carries: 'Servo ground', why: 'Return path.', volts: 0 },
    { id: 'c-e1', from: 'cell.E+', to: 'hx.E+', color: 'red', carries: 'Excitation +', why: 'The HX711 powers the gauge bridge.', volts: 4.3 },
    { id: 'c-e2', from: 'cell.E-', to: 'hx.E-', color: 'black', carries: 'Excitation −', why: 'Bottom of the bridge.', volts: 0 },
    { id: 'c-a1', from: 'cell.A-', to: 'hx.A-', color: 'white', carries: 'Signal −', why: 'Millivolt signal: keep these two wires twisted together.', volts: 2 },
    { id: 'c-a2', from: 'cell.A+', to: 'hx.A+', color: 'green', carries: 'Signal +', why: 'If weights read negative, swap white and green.', volts: 2 },
    { id: 'h-v', from: 'hx.VCC', to: 'nano.5V', color: 'red', carries: '5 V', why: 'Powers the amplifier.', volts: 5 },
    { id: 'h-g', from: 'hx.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'h-d', from: 'hx.DT', to: 'nano.D2', color: 'blue', carries: 'Data', why: 'The HX711 talks its own two-wire protocol, not I²C.', volts: 5 },
    { id: 'h-c', from: 'hx.SCK', to: 'nano.D3', color: 'yellow', carries: 'Clock', why: 'The Nano clocks out each 24-bit reading.', volts: 5 },
    { id: 'bt-v', from: 'beamTx.VCC', to: 'nano.5V', color: 'red', carries: '5 V for the emitter', why: 'The emitter just needs power.', volts: 5 },
    { id: 'bt-g', from: 'beamTx.GND', to: 'nano.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'br-v', from: 'beamRx.VCC', to: 'nano.5V', color: 'red', carries: '5 V for the receiver', why: 'Powers the receiver.', volts: 5 },
    { id: 'br-g', from: 'beamRx.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'br-o', from: 'beamRx.OUT', to: 'nano.D4', color: 'white', carries: 'Beam broken (LOW)', why: 'Open-collector output: needs INPUT_PULLUP.', volts: 5 },
  ],
  steps: [
    { chapter: 'Frame', title: 'Board, legs and rails', say: 'Screw the legs to the board and the rails on top of the legs.', why: 'Rails parallel and level, or the belt drifts sideways.', add: ['board', 'leg0', 'leg1', 'leg2', 'leg3', 'rail0', 'rail1'] },
    { chapter: 'Frame', title: 'Weighing section', say: 'Fix the cross-bar, screw one end of the load cell to it and the bed to the other end.', why: 'A bar load cell must be held at one end and loaded at the other: the arrow on it points down.', careful: 'Nothing else may touch the bed, or it carries some of the weight.', add: ['cellMount', 'cell', 'cell.screw0', 'cell.screw1', 'bed'] },
    { chapter: 'Belt', title: 'Rollers and belt', say: 'Fit both rollers and stretch the belt over them and the bed.', why: 'Just enough tension that it doesn\'t slip on the drive roller: too tight presses on the bed.', add: ['roller0', 'roller1', 'belt'] },
    { chapter: 'Belt', title: 'Drive motor', say: 'Push the TT motor\'s shaft into the right-hand roller.', why: 'It turns the roller; the roller pulls the belt.', add: ['motor'] },
    { chapter: 'Sorting', title: 'Diverter and break-beam', say: 'Post and servo tower beside the belt, arm on the horn parked along the far edge; beam posts either side of the bed.', why: 'The beam sits exactly over the bed so the belt stops with the item on it.', add: ['gatePost', 'gate.tower', 'gate', 'gateArm', 'beamPost0', 'beamPost1', 'beamTx', 'beamRx'] },
    { chapter: 'Sorting', title: 'Bins', say: 'One bin past the end, one beside the belt under the diverter.', why: 'Light items ride off the end; heavy ones are pushed off the side.', add: ['binLight', 'binHeavy'] },
    { chapter: 'Electronics', title: 'Nano, HX711, driver, jack', say: 'Nano and TB6612 in their sockets, HX711 near the load cell, the jack at the corner.', why: 'Keep the load-cell wires short: they carry millivolts.', add: ['nano', 'hx', 'tb', 'jack'] },
    { chapter: 'Wiring', title: 'Power and motor', say: '6 V to the driver and servo, grounds together, motor on channel A.', why: 'Motor current never flows through the Nano.', wires: ['j-vm', 'j-g', 'gnd', 'm-a', 'm-b', 'g-v', 'g-g'] },
    { chapter: 'Wiring', title: 'Load cell', say: 'Red, black, white, green from the load cell to E+, E−, A−, A+ on the HX711.', why: 'That\'s the standard colour code; the bridge needs all four.', wires: ['c-e1', 'c-e2', 'c-a1', 'c-a2'] },
    { chapter: 'Wiring', title: 'Signals', say: 'Driver PWM/STBY/IN to D5–D8, servo to D9, HX711 to D2/D3, beam receiver to D4.', why: 'Each signal on its own pin.', wires: ['t-p', 't-s', 't-1', 't-2', 't-v', 't-g', 'g-s', 'h-v', 'h-g', 'h-d', 'h-c', 'bt-v', 'bt-g', 'br-v', 'br-g', 'br-o'], power: true },
  ],
  code: { file: 'weight_sorter.ino', lines: [
    L('// Weight-sorting conveyor: stop on the beam, weigh, steer, go.'),
    L('#include <HX711.h>'), L('#include <Servo.h>'),
    L(''),
    L('HX711 scale; Servo gate;'),
    L('const int DT = 2, SCK = 3, BEAM = 4, PWMA = 5, STBY = 6, AIN1 = 7, AIN2 = 8, GATE = 9;'),
    L('const float COUNTS_PER_GRAM = 420.0;        // placeholder: weigh a known mass and adjust'),
    L('float THRESHOLD_G = 60;'),
    L('const int PARKED = 5, ACROSS = 51;           // servo degrees for the diverter arm'),
    L(''),
    L('void belt(bool on) { digitalWrite(AIN1, HIGH); digitalWrite(AIN2, LOW); analogWrite(PWMA, on ? 150 : 0); }'),
    L(''),
    L('void setup() {'),
    L('  pinMode(BEAM, INPUT_PULLUP);'), L('  pinMode(STBY, OUTPUT); pinMode(AIN1, OUTPUT); pinMode(AIN2, OUTPUT); digitalWrite(STBY, HIGH);'),
    L('  scale.begin(DT, SCK); scale.set_scale(COUNTS_PER_GRAM);'),
    L('  scale.tare();                              // empty bed = 0 g'),
    L('  gate.attach(GATE); gate.write(PARKED);'), L('  Serial.begin(115200);'), L('  belt(true);'),
    L('}'),
    L(''),
    L('void loop() {'),
    L('  if (digitalRead(BEAM) == HIGH) return;     // nothing on the scale yet'),
    L('  belt(false);'),
    L('  delay(600);                                // let the bed stop bouncing'),
    L('  float g = scale.get_units(20);             // average of 20 readings'),
    L('  bool heavy = g >= THRESHOLD_G;'),
    L('  gate.write(heavy ? ACROSS : PARKED);'),
    L('  Serial.print(g, 1); Serial.println(heavy ? " g heavy" : " g light");'),
    L('  belt(true);'),
    L('  while (digitalRead(BEAM) == LOW) delay(5);  // wait until it has left the beam'),
    L('}'),
  ] },
  breaks: [
    { title: 'Weights read negative', see: '−45 g for a 45 g item.', why: 'Signal wires swapped, or the load cell is mounted upside down.', fix: 'Swap A+ and A−, or flip the cell so its arrow points down.' },
    { title: 'Reading drifts while the belt runs', see: 'Empty bed reads 3, 5, 8 g…', why: 'The belt is too tight and drags on the bed.', fix: 'Loosen the belt; tare again with the belt stopped.' },
    { title: 'Light items get diverted too', see: 'Everything ends up in "heavy".', why: 'The arm hasn\'t parked in time for the next item.', fix: 'Space the items out, or move the arm back as soon as the heavy one has passed.' },
  ],
};

// ───────────────────────── 5. power-aware rover ─────────────────────────
/** LM393 slot-type speed sensor board with a U fork. Pins: VCC GND D0. */
function encoder() {
  const g = group('encoder', box(32, 1.6, 14, mat(C.pcbBlue, { rough: 0.6 }), [0, 0.8, 0], 0.4), box(10, 11, 3, mat(0x111111), [10, 7, -3.5], 0.3), box(10, 11, 3, mat(0x111111), [10, 7, 3.5], 0.3));
  return pins(g, row(['VCC', 'GND', 'D0'], [-14, 1.6, -2.54], [0, 0, 2.54]));
}
function encoderDisc() {
  const g = new THREE.Group(); g.name = 'encDisc';
  const ring = new THREE.Mesh(new THREE.RingGeometry(6, 12.5, 40), mat(0x111111, { rough: 0.6 })); g.add(ring);
  for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2, s = box(1.2, 4, 0.4, mat(0x111111), [Math.cos(a) * 14.5, Math.sin(a) * 14.5, 0]); s.rotation.z = a + Math.PI / 2; g.add(s); }
  return g;
}
export const powerRover: ProjectDef = {
  id: 'power-rover', name: 'Power-aware rover', tagline: 'A two-wheel rover that measures its own battery voltage and current, keeps under a power budget on hills, and stops before the cells are damaged.',
  category: 'Wheeled robots', level: 'Intermediate', time: 'A weekend', brain: 'ESP32', sensors: ['Current + voltage (INA219)', 'Gyro (MPU-6050)', 'Wheel encoders'],
  honest: 'The rover, ramp, wheels and motor torque are rigid-body physics; the motor and battery figures are vendor-typical (TT motor 0.08 N·m stall, 2600 mAh cells, 0.12 Ω), not measured. The battery drains 60× faster here than in life so you can watch it. Measured in this simulator over a minute of patrol: power-saver halves the peak current (1.6 A → 0.8 A) but uses slightly more energy per metre (7.0 vs 6.7 J/m), because the electronics\' constant draw is spread over a slower trip. Its real benefit is less voltage sag and gentler treatment of the cells, not range.',
  howItWorks: [
    'The INA219 sits in the battery\'s + lead and reports voltage and current. Volts × amps = watts.',
    'Normal mode allows 70 % PWM: from a full 8.4 V pack that averages about 6 V, the most a TT motor is rated for. Power-saver allows 50 % and also scales PWM down whenever the 0.25 s average goes over 3.5 W, which happens on the ramp.',
    'Below 6.4 V (3.2 V per cell) the firmware stops the motors. Li-ion cells drained lower than that lose capacity for good.',
    'It patrols by the wheel encoders (2.6 m each way) and turns by the gyro, so its route doesn\'t depend on speed.',
  ],
  sequence: [['INA219', 'ESP32', 'I²C: volts, amps'], ['ESP32', 'ESP32', 'PWM ceiling from the power policy'], ['Encoders', 'ESP32', 'slots → metres'], ['MPU-6050', 'ESP32', 'gyro → heading'], ['ESP32', 'TB6612', 'PWM A/B + direction']],
  build: () => {
    const A = new Asm();
    const root = A.root; root.position.y = 50; // the physics chassis centre sits 50 mm up
    A.add(root, 'chassisLower', box(150, 4, 100, PETG(FILAMENT.body), [0, -4, 0], 3), 0, [0, -30, 0], 'lower');
    for (const s of [-1, 1]) {
      const m = ttMotor(); m.rotation.y = s < 0 ? Math.PI : 0; m.rotation.x = s < 0 ? 0 : Math.PI; m.position.set(35, -17.5, s * 45); A.add(root, 'ttMotor', m, 1, [0, -20, s * 30], s < 0 ? 'motorL' : 'motorR');
      const disc = encoderDisc(); disc.position.set(35, -17.5, s * 33); A.add(root, 'encDisc', disc, 1, [0, -20, s * 20], s < 0 ? 'discL' : 'discR');
      const w = wheel(); w.position.set(35, -17.5, s * 65); A.add(root, 'wheel', w, 2, [0, 0, s * 40], s < 0 ? 'wheelL' : 'wheelR');
      const en = encoder(); en.rotation.z = Math.PI; en.position.set(25, -6, s * 33); A.add(root, 'encoder', en, 1, [0, -20, 0], s < 0 ? 'encL' : 'encR');
    }
    const cs = caster(44); cs.position.set(-65, -6, 0); A.add(root, 'caster', cs, 2, [0, -30, 0], 'caster');
    const bat = batt18650x2(); bat.position.set(-20, -2, 0); bat.scale.set(1, 1, 0.98); A.add(root, 'batt18650', bat, 3, [0, 40, 0], 'bat');
    for (const [k, [x, z]] of ([[-65, -42], [65, -42], [-65, 42], [65, 42]] as [number, number][]).entries()) { const so = hexStandoff(26, 'M3'); so.position.set(x, -2, z); A.add(root, 'm3standoff', so, 4, [0, 10, 0], `deck.so${k}`); }
    A.add(root, 'chassisUpper', box(150, 4, 100, PETG(FILAMENT.leg), [0, 26, 0], 3), 4, [0, 50, 0], 'upper');
    const es = esp32(); es.position.set(-25, 0, 0); A.add(root, 'esp32', es, 5, [0, 30, 0], 'esp32');
    carrier(A, root, es, 28, 5, { name: 'esp32', size: [66.04, 40.64], stand: 4 });
    const tb = tb6612(); tb.position.set(45, 0, -25); A.add(root, 'tb6612', tb, 5, [0, 30, 0], 'tb');
    carrier(A, root, tb, 28, 5, { name: 'tb', stand: 4 });
    const ina = ina219(); ina.position.set(45, 28.5, 24); A.add(root, 'ina219', ina, 5, [0, 30, 0], 'ina');
    const imu = mpu6050(); imu.position.set(14, 28.5, 0); A.add(root, 'mpu6050', imu, 5, [0, 30, 0], 'imu');
    const sw = rocker(); sw.position.set(-62, 28, 34); A.add(root, 'rocker', sw, 5, [0, 30, 0], 'sw');
    // the course (scenery), built from the same constants as the physics
    const props = new THREE.Group();
    const RA = 0.21, half = 150, rise = 2 * half * Math.sin(RA), run_ = 2 * half * Math.cos(RA), x0 = RAMP_X * 1000, W = RAMP_W * 1000, DL = DECK_L * 1000;
    const course = mat(0x6b6f76, { rough: 0.85 });
    const ramp = (x: number, ang: number) => { const m = mesh(new THREE.BoxGeometry(half * 2, 20, W), course); m.position.set(x, half * Math.sin(RA) - 10 * Math.cos(RA), 0); m.rotation.z = ang; props.add(m); };
    ramp(x0 + run_ / 2, RA); const deck = mesh(new THREE.BoxGeometry(DL, rise, W), course); deck.position.set(x0 + run_ + DL / 2, rise / 2, 0); props.add(deck); ramp(x0 + run_ + DL + run_ / 2, -RA);
    for (const x of [-300, 2600]) { const mk = mesh(new THREE.BoxGeometry(20, 1, 600), mat(0xf2c230)); mk.position.set(x, 0.5, 0); props.add(mk); }
    const wheels = [A.parts.find(p => p.inst === 'wheelL')!.obj, A.parts.find(p => p.inst === 'wheelR')!.obj];
    const discs = [A.parts.find(p => p.inst === 'discL')!.obj, A.parts.find(p => p.inst === 'discR')!.obj];
    let lastFresh = 0;
    const S = lazySim(R => new PowerRoverSim(R));
    const pose = (sim: PowerRoverSim) => {
      const p = sim.chassis.translation(), q = sim.chassis.rotation();
      root.position.set(p.x * 1000, p.y * 1000, p.z * 1000); root.quaternion.set(q.x, q.y, q.z, q.w);
      sim.wheels.forEach((wb, k) => { const qw = wb.rotation(); const rel = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert().multiply(new THREE.Quaternion(qw.x, qw.y, qw.z, qw.w)); const a = 2 * Math.atan2(rel.z, rel.w); wheels[k].rotation.z = a; discs[k].rotation.z = a; });
    };
    const run: RunHooks = {
      controls: [
        { id: 'patrol', label: 'Patrol', kind: 'toggle', value: 1 },
        { id: 'saver', label: 'Power-saver (3.5 W budget)', kind: 'toggle', value: 0 },
        { id: 'fresh', label: 'Fresh batteries', kind: 'button', value: 0 },
      ],
      rest: () => { root.position.set(0, 50, 0); root.quaternion.identity(); S.reset(); },
      frame: ({ dt, params }) => {
        const sim = S.get();
        if (!sim) return { status: 'Loading the physics engine…', load: 0 };
        if ((params.fresh ?? 0) !== lastFresh) { lastFresh = params.fresh ?? 0; sim.soc = 1; }
        const cmd = (params.patrol ?? 1) > 0 ? sim.autopilot() : { drive: 0, turn: 0 };
        sim.step(Math.min(dt, 1 / 30), { ...cmd, powerSaver: (params.saver ?? 0) > 0 });
        pose(sim);
        const leg = { out: 'heading out over the ramp', turnBack: 'turning round', back: 'coming back', turnOut: 'turning round' }[sim.leg];
        const mode = sim.mode === 'low' ? 'LOW BATTERY: motors stopped' : sim.mode === 'saver' ? 'power-saver' : 'normal';
        return { status: `${mode} · ${sim.volts.toFixed(2)} V · ${sim.amps.toFixed(2)} A · ${sim.watts.toFixed(1)} W · battery ${Math.round(sim.soc * 100)} % · ${leg} · ${sim.odo.toFixed(1)} m, ${(sim.energy / Math.max(0.1, sim.odo)).toFixed(1)} J/m`, load: Math.min(1, sim.watts / 15) };
      },
    };
    return { asm: A, camera: [-520, 380, 640], target: [60, 40, 0], props, run };
  },
  parts: {
    chassisLower: { name: 'Lower plate', cat: 'printed', what: 'A 150 × 100 mm printed plate.', why: 'Motors hang under it, the battery sits on it.', without: 'No rover.', printed: { material: 'PETG', infill: '25%', time: '1 h 40 m' } },
    chassisUpper: { name: 'Upper deck', cat: 'printed', what: 'A second plate on four 26 mm standoffs.', why: 'The electronics live up here, away from the motor wires.', without: 'Everything crammed beside the battery.', printed: { material: 'PETG', infill: '25%', time: '1 h 40 m' } },
    ttMotor: { vin: [3, 6], pwmMax: 0.7, peakAmps: 1.2, name: 'TT gear motor', cat: 'motor', what: 'A small DC motor with a 1:48 gearbox.', why: 'Cheap, light, enough torque for a 12° ramp.', without: 'It doesn\'t move.', specs: [['Stall', '≈0.08 N·m, ≈1.2 A at 6 V (typical)']], amps: 0.15, runAmps: 0.4, rail: 'bat' },
    wheel: { name: '65 mm wheel', cat: 'hardware', what: 'Rubber tyre on a plastic hub.', why: 'Push-fits the TT motor\'s double-D shaft.', without: 'No grip.' },
    caster: { name: 'Ball caster on a spacer', cat: 'hardware', what: 'A steel ball in a socket.', why: 'The third point of contact; it rolls any direction.', without: 'The rover drags its tail.' },
    encDisc: { name: '20-slot encoder disc', cat: 'hardware', what: 'A slotted disc on the motor\'s inner shaft.', why: 'Each slot passing the sensor is 1/20 of a wheel turn.', without: 'No odometry.' },
    encoder: { logic: 3.3, name: 'LM393 slot speed sensor', cat: 'sensor', what: 'An infrared fork that outputs a pulse per slot.', why: 'Counts the disc\'s slots: distance driven.', without: 'The patrol would have to go by time, so it would end in a different place at every speed.', amps: 0.005, rail: '3v3' },
    batt18650: { name: '2 × 18650 holder', cat: 'power', what: 'Two Li-ion cells in series: 8.4 V full, 7.4 V nominal, 6.4 V cut-off.', why: 'Enough voltage for the motors through the driver.', without: 'No power.' },
    esp32: { logic: 3.3, pinMaxmA: 12, name: 'ESP32 DevKit', cat: 'brain', what: 'Wi-Fi microcontroller.', why: 'Reads power, encoders and gyro; drives the motors.', without: 'It just sits there.', amps: 0.08, rail: 'bat' },
    tb6612: { logic: 3.3, vin: [2.5, 13.5], name: 'TB6612FNG motor driver', cat: 'brain', what: 'Two H-bridges, 1.2 A each.', why: 'Each motor forwards, backwards and at any speed.', without: 'Motors only spin one way at full speed.', amps: 0.001, rail: '3v3' },
    ina219: { logic: 3.3, vin: [3, 5.5], name: 'INA219 current/voltage sensor', cat: 'sensor', what: 'Measures current through a 0.1 Ω shunt and the voltage after it.', why: 'In the battery\'s + lead, it sees everything the rover uses.', without: 'The rover can\'t know when it\'s working hard or running flat.', amps: 0.001, rail: '3v3' },
    mpu6050: { logic: 3.3, name: 'MPU-6050', cat: 'sensor', what: 'Gyro and accelerometer.', why: 'The gyro turns the rover exactly 180° and keeps it straight.', without: 'Turns are by guesswork.', amps: 0.004, rail: '3v3' },
    rocker: { name: 'Power switch', cat: 'power', what: 'Rocker switch.', why: 'On/off without unplugging cells.', without: 'Always on.' },
  },
  rails: [{ id: 'bat', name: '2S Li-ion (2 × 18650)', volts: 7.4, capA: 5, from: '', kind: 'battery', mAh: 2600, cells: 2 }, { id: '3v3', name: 'ESP32 3.3 V', volts: 3.3, capA: 0.5, from: 'bat', kind: 'linear', dropout: 1.2, vinMax: 12 }],
  wires: [
    { id: 'b-i', from: 'bat.+', to: 'ina.IN+', color: 'red', awg: 20, carries: 'Battery +', why: 'Everything\'s current goes through the INA219\'s shunt.', volts: 7.4, amps: 1.5 },
    { id: 'i-sw', from: 'ina.IN-', to: 'sw.1', color: 'red', awg: 20, carries: 'Battery + after the shunt', why: 'Into the switch.', volts: 7.4, amps: 1.5 },
    { id: 'sw-vm', from: 'sw.2', to: 'tb.VM', color: 'red', awg: 22, carries: 'Motor supply', why: 'The driver switches it onto the motors.', volts: 7.4, amps: 1.4 },
    { id: 'sw-e', from: 'sw.2', to: 'esp32.VIN', color: 'red', carries: 'ESP32 supply', why: 'VIN feeds the board\'s regulator (fine up to ~12 V).', volts: 7.4, amps: 0.1 },
    { id: 'b-g', from: 'bat.-', to: 'tb.GND', color: 'black', awg: 22, carries: 'Motor ground', why: 'Return path.', volts: 0 },
    { id: 'b-eg', from: 'bat.-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'ml-1', from: 'tb.AO1', to: 'motorL.+', color: 'red', carries: 'Left motor', why: 'Channel A.', volts: 7.4, amps: 0.7 },
    { id: 'ml-2', from: 'tb.AO2', to: 'motorL.-', color: 'black', carries: 'Left motor', why: 'Channel A.', volts: 0 },
    { id: 'mr-1', from: 'tb.BO1', to: 'motorR.+', color: 'red', carries: 'Right motor', why: 'Channel B (swap if it runs backwards).', volts: 7.4, amps: 0.7 },
    { id: 'mr-2', from: 'tb.BO2', to: 'motorR.-', color: 'black', carries: 'Right motor', why: 'Channel B.', volts: 0 },
    { id: 't-pa', from: 'tb.PWMA', to: 'esp32.D25', color: 'yellow', carries: 'Left speed', why: 'PWM from the ESP32\'s LEDC.', volts: 3.3 },
    { id: 't-a1', from: 'tb.AIN1', to: 'esp32.D26', color: 'green', carries: 'Left direction 1', why: 'Direction pair.', volts: 3.3 },
    { id: 't-a2', from: 'tb.AIN2', to: 'esp32.D27', color: 'blue', carries: 'Left direction 2', why: 'Direction pair.', volts: 3.3 },
    { id: 't-pb', from: 'tb.PWMB', to: 'esp32.D14', color: 'yellow', carries: 'Right speed', why: 'PWM.', volts: 3.3 },
    { id: 't-b1', from: 'tb.BIN1', to: 'esp32.D12', color: 'green', carries: 'Right direction 1', why: 'Direction pair.', avoid: 'D12 must be LOW at boot on most ESP32 boards: the TB6612 input is fine.', volts: 3.3 },
    { id: 't-b2', from: 'tb.BIN2', to: 'esp32.D13', color: 'blue', carries: 'Right direction 2', why: 'Direction pair.', volts: 3.3 },
    { id: 't-s', from: 'tb.STBY', to: 'esp32.D33', color: 'white', carries: 'Standby (HIGH = on)', why: 'LOW cuts both motors at once: used at the low-battery cut-off.', volts: 3.3 },
    { id: 't-v', from: 'tb.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V logic', why: 'The TB6612 runs its logic at 3.3 V too.', volts: 3.3 },
    { id: 't-g', from: 'tb.GND2', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-v', from: 'ina.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V', why: 'Powers the sensor chip.', volts: 3.3 },
    { id: 'i-g', from: 'ina.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-d', from: 'ina.SDA', to: 'esp32.D21', color: 'blue', carries: 'I²C data', why: 'Default SDA.', volts: 3.3 },
    { id: 'i-c', from: 'ina.SCL', to: 'esp32.D22', color: 'yellow', carries: 'I²C clock', why: 'Default SCL.', volts: 3.3 },
    { id: 'm-v', from: 'imu.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V', why: 'Powers the IMU.', volts: 3.3 },
    { id: 'm-g', from: 'imu.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'm-d', from: 'imu.SDA', to: 'esp32.D21', color: 'blue', carries: 'I²C data', why: 'Same bus as the INA219 (0x68 vs 0x40).', volts: 3.3 },
    { id: 'm-c', from: 'imu.SCL', to: 'esp32.D22', color: 'yellow', carries: 'I²C clock', why: 'Same bus.', volts: 3.3 },
    { id: 'el-v', from: 'encL.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V', why: 'These modules work at 3.3 V.', volts: 3.3 },
    { id: 'el-g', from: 'encL.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'el-o', from: 'encL.D0', to: 'esp32.D34', color: 'white', carries: 'Left slot pulses', why: 'Counted in an interrupt.', volts: 3.3 },
    { id: 'er-v', from: 'encR.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V', why: 'Power.', volts: 3.3 },
    { id: 'er-g', from: 'encR.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'er-o', from: 'encR.D0', to: 'esp32.D35', color: 'white', carries: 'Right slot pulses', why: 'Counted in an interrupt.', volts: 3.3 },
  ],
  steps: [
    { chapter: 'Chassis', title: 'Motors, discs and encoders', say: 'Screw both TT motors under the lower plate, press an encoder disc on each inner shaft and fit the fork sensors over them.', why: 'The disc must spin freely in the middle of the fork.', add: ['lower', 'motorL', 'motorR', 'discL', 'discR', 'encL', 'encR'] },
    { chapter: 'Chassis', title: 'Wheels and caster', say: 'Push the wheels onto the outer shafts and screw the caster at the back.', why: 'Three contact points: it can\'t rock.', add: ['wheelL', 'wheelR', 'caster'] },
    { chapter: 'Chassis', title: 'Battery holder', say: 'Battery holder in the middle of the lower plate.', why: 'The heaviest part low and between the wheels.', add: ['bat'] },
    { chapter: 'Chassis', title: 'Upper deck', say: 'Four 26 mm standoffs and the upper deck.', why: 'Room for the battery underneath.', add: ['deck.so0', 'deck.so1', 'deck.so2', 'deck.so3', 'upper'] },
    { chapter: 'Electronics', title: 'ESP32, driver, sensors, switch', say: 'ESP32 and TB6612 in their sockets, INA219 and MPU-6050 beside them, switch at the back corner.', why: 'Short I²C wires; the IMU flat and near the middle.', add: ['esp32', 'tb', 'ina', 'imu', 'sw'] },
    { chapter: 'Wiring', title: 'Battery through the sensor and switch', say: 'Battery + → INA219 IN+ → IN− → switch → driver VM and ESP32 VIN. Grounds together.', why: 'Everything downstream of the shunt gets measured.', wires: ['b-i', 'i-sw', 'sw-vm', 'sw-e', 'b-g', 'b-eg'] },
    { chapter: 'Wiring', title: 'Motors', say: 'Left motor on channel A, right on channel B.', why: 'Each side driven separately: that\'s how it turns.', wires: ['ml-1', 'ml-2', 'mr-1', 'mr-2'] },
    { chapter: 'Wiring', title: 'Driver control, sensors and encoders', say: 'Driver pins to D25–D27, D14, D12, D13, D33; I²C to D21/D22; encoders to D34/D35.', why: 'D34 and D35 are input-only: perfect for the encoder pulses.', wires: ['t-pa', 't-a1', 't-a2', 't-pb', 't-b1', 't-b2', 't-s', 't-v', 't-g', 'i-v', 'i-g', 'i-d', 'i-c', 'm-v', 'm-g', 'm-d', 'm-c', 'el-v', 'el-g', 'el-o', 'er-v', 'er-g', 'er-o'], power: true },
  ],
  code: { file: 'power_rover.ino', lines: [
    L('// Power-aware rover: patrol by encoders and gyro, under a power budget, never below 6.4 V.'),
    L('#include <Wire.h>'), L('#include <Adafruit_INA219.h>'), L('#include <MPU6050_light.h>'),
    L(''),
    L('Adafruit_INA219 ina; MPU6050 imu(Wire);'),
    L('const int PWMA = 25, AIN1 = 26, AIN2 = 27, PWMB = 14, BIN1 = 12, BIN2 = 13, STBY = 33, ENC_L = 34, ENC_R = 35;'),
    L('const float M_PER_SLOT = 0.065 * PI / 20;   // 65 mm wheel, 20-slot disc'),
    L('const float CUTOFF_V = 6.4, BUDGET_W = 3.5;'),
    L('bool saver = false;'),
    L('volatile long slotsL = 0, slotsR = 0;'),
    L('void IRAM_ATTR tickL() { slotsL++; }'), L('void IRAM_ATTR tickR() { slotsR++; }'),
    L(''),
    L('void motor(int pwm, int in1, int in2, float d) {   // d: −1 … 1'),
    L('  digitalWrite(in1, d >= 0); digitalWrite(in2, d < 0); ledcWrite(pwm, (int)(fabs(d) * 255));'),
    L('}'),
    L(''),
    L('float avgW = 0;'),
    L('float ceilingNow() {                            // the power policy'),
    L('  float v = ina.getBusVoltage_V(), a = ina.getCurrent_mA() / 1000.0;'),
    L('  avgW += (v * a - avgW) * 0.2;                  // ≈0.25 s average at 50 Hz'),
    L('  if (v < CUTOFF_V) { digitalWrite(STBY, LOW); return 0; }   // protect the cells'),
    L('  float c = saver ? 0.5 : 0.7;                   // 70 % of 8.4 V ≈ 6 V: the TT motor\'s rating'),
    L('  if (saver && avgW > BUDGET_W) c *= BUDGET_W / avgW;'),
    L('  return c;'),
    L('}'),
    L(''),
    L('void setup() {'),
    L('  Wire.begin(21, 22); ina.begin(); imu.begin(); imu.calcOffsets();'),
    L('  for (int p : {AIN1, AIN2, BIN1, BIN2, STBY}) pinMode(p, OUTPUT);'),
    L('  digitalWrite(STBY, HIGH);'),
    L('  ledcAttach(PWMA, 20000, 8); ledcAttach(PWMB, 20000, 8);'),
    L('  attachInterrupt(ENC_L, tickL, RISING); attachInterrupt(ENC_R, tickR, RISING);'),
    L('  Serial.begin(115200);'),
    L('}'),
    L(''),
    L('float heading = 0; int leg = 0; float legStart = 0;   // leg 0 out, 1 turn, 2 back, 3 turn'),
    L('void loop() {'),
    L('  static uint32_t last = millis(); if (millis() - last < 20) return; last = millis();   // 50 Hz'),
    L('  imu.update(); heading = imu.getAngleZ() * DEG_TO_RAD;'),
    L('  float metres = (slotsL + slotsR) / 2.0 * M_PER_SLOT;'),
    L('  float c = ceilingNow(), want = (leg < 2) ? 0 : PI, err = atan2(sin(want - heading), cos(want - heading));'),
    L('  float drive = 0, turn = 0;'),
    L('  if (leg == 0 || leg == 2) { drive = 1; turn = constrain(err * 3, -0.4, 0.4); if (metres - legStart > 2.6) { leg++; } }'),
    L('  else { turn = constrain(err * 1.5, -0.6, 0.6); if (fabs(err) < 0.06) { leg = (leg + 1) % 4; legStart = metres; } }'),
    L('  motor(PWMA, AIN1, AIN2, constrain(drive - turn, -1, 1) * c);'),
    L('  motor(PWMB, BIN1, BIN2, constrain(drive + turn, -1, 1) * c);'),
    L('  Serial.printf("%.2f V %.0f mA %.1f W\\n", ina.getBusVoltage_V(), ina.getCurrent_mA(), avgW);'),
    L('}'),
  ] },
  breaks: [
    { title: 'ESP32 resets on the ramp', see: 'Reboots when the motors work hard.', why: 'Voltage sags under load and the board browns out.', fix: 'Power-saver mode, fresh cells, or a 470 µF capacitor across VM.' },
    { title: 'Reads 0 mA', see: 'Current always zero.', why: 'The INA219 is across the supply instead of in line with it.', fix: 'Battery + → IN+, IN− → everything else. Nothing connects to IN+ but the battery.' },
    { title: 'Turns overshoot', see: 'Ends up facing 200° instead of 180°.', why: 'Gyro not calibrated, or the turn gain is too high.', fix: 'Keep it still during calcOffsets(); lower the 1.5 turn gain.' },
  ],
};
