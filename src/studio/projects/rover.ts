import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { buck, esp32, lipo2s, rocker } from '../../models/components';
import { box, cyl, group, mat } from '../../models/kit';
import { bearing } from '../../models/hardware';
import { bme280, compass, drv8833, gpsModule, n20, piCamera, piZero, vl53l0x } from '../../models/parts2';
import { FILAMENT, PETG, boxG } from '../../models/printed';
import { mergeGeometries } from '../../models/merge';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

const R = 28, BODY_Y = 92;
const PLANS = [
  ['Rock ahead, about 40 cm, slightly left.', 'turn right 25°, forward 80 cm, turn left 25°'],
  ['Clear ground. The sandy patch looks interesting.', 'forward 120 cm, take a photo'],
  ['Slope ahead; tilt is fine (6°).', 'forward 60 cm slowly, check the compass'],
] as const;
/** A bar between two points in the XY plane (z fixed). */
function beam(a: [number, number], b: [number, number], z: number, w = 8, m: THREE.Material = PETG(FILAMENT.leg)) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const bx = box(len, w, w, m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z], 2); bx.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]); return bx;
}
/** Grouser wheel: TPU tyre (rounded shoulders, 16 chevron grousers) on a five-spoke PLA hub with a D-bore boss
 *  and an M3 set screw. Axis along z, grouser tips at R + 1.5 like the plain version it replaces. */
function roverWheel() {
  const W = 11, rIn = 17, rT = R - 0.5;
  const prof: THREE.Vector2[] = [];
  for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; prof.push(new THREE.Vector2(rT - 2.5 + Math.sin(a) * 2.5, -W + 2.5 - Math.cos(a) * 2.5)); }
  for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; prof.push(new THREE.Vector2(rT - 2.5 + Math.cos(a) * 2.5, W - 2.5 + Math.sin(a) * 2.5)); }
  prof.push(new THREE.Vector2(rIn, W), new THREE.Vector2(rIn, -W), prof[0].clone());
  const tyreG = new THREE.LatheGeometry(prof, 48); tyreG.rotateX(Math.PI / 2);
  const tpu = mat(0x26262a, { rough: 0.92 });
  const g = group('rw', new THREE.Mesh(tyreG, tpu));
  // chevron grousers: two angled bars per ridge meeting on the centre line
  const gr: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    for (const s of [-1, 1]) {
      const b = new THREE.BoxGeometry(3, 2.6, 10.5); b.rotateY(s * 0.42); b.translate(s * 2.1, 0, s * 5.2);
      b.translate(0, rT + 0.6, 0); b.rotateZ(a - Math.PI / 2); gr.push(b.toNonIndexed());
    }
  }
  g.add(new THREE.Mesh(mergeGeometries(gr), tpu));
  // hub: rim ring, outer face plate with five lightening windows (as spokes), boss
  const pla = PETG(0xd9d4c0), hub: THREE.BufferGeometry[] = [];
  const rim = new THREE.LatheGeometry([[rIn - 1.8, -W + 0.5], [rIn, -W + 0.5], [rIn, W - 0.5], [rIn - 1.8, W - 0.5], [rIn - 1.8, -W + 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 40); rim.rotateX(Math.PI / 2); hub.push(rim.toNonIndexed());
  const ring = new THREE.Shape(); ring.absarc(0, 0, rIn, 0, Math.PI * 2, false);
  for (let k = 0; k < 5; k++) {
    const a0 = (k / 5) * Math.PI * 2 + 0.22, a1 = a0 + (Math.PI * 2) / 5 - 0.44, h = new THREE.Path();
    h.absarc(0, 0, rIn - 2.6, a0, a1, false); h.absarc(0, 0, 8.5, a1 - 0.08, a0 + 0.08, true); ring.holes.push(h);
  }
  const face = new THREE.ExtrudeGeometry(ring, { depth: 2.4, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 2, curveSegments: 32 });
  face.translate(0, 0, W - 3.4); hub.push(face.toNonIndexed());
  const boss = new THREE.CylinderGeometry(6.5, 7.2, 2 * W - 2, 28); boss.rotateX(Math.PI / 2); hub.push(boss.toNonIndexed());
  g.add(new THREE.Mesh(mergeGeometries(hub), pla));
  // D-bore and set screw
  const bore = cyl(1.6, 2 * W - 1.4, mat(0x111113), [0, 0, 0], 16); bore.rotation.x = Math.PI / 2; g.add(bore);
  const ss = cyl(1.4, 4, mat(0x2b2b2e, { metal: 0.8, rough: 0.35 }), [0, 6.2, W - 6], 12); g.add(ss);
  return g;
}

export const rover: ProjectDef = {
  id: 'mars-rover', name: 'Rocker-bogie rover with a Claude mission planner', tagline: 'A six-wheeled rover with the same suspension as NASA\'s Mars rovers. It looks around, reads its sensors, and asks Claude what to do next.',
  category: 'AI robots', level: 'Advanced', time: '3–4 weekends', brain: 'Raspberry Pi Zero 2 W + ESP32 + Claude API', sensors: ['Camera', 'GPS', 'Compass', 'Temperature / pressure / humidity', 'Laser distance'],
  honest: 'Claude plans; it doesn\'t drive. Every few metres the Pi sends a photo and sensor readings and gets back a short plan as JSON. The ESP32 executes it and the laser sensor can always stop it, whatever the plan says. Needs internet (Wi-Fi or a phone hotspot) and an API key. Plans here are pre-written so the simulator works offline.',
  howItWorks: [
    'Rocker-bogie: each side has a big rocker and a small bogie on pivots. All six wheels stay on the ground over rocks, with no springs.',
    'The ESP32 drives six motors through three small motor drivers, and stops instantly if the laser sensor sees something closer than 15 cm.',
    'The Pi reads GPS, compass, weather and a camera photo, and sends them to Claude with the mission ("explore, avoid rocks, report anything interesting").',
    'Claude replies with a short plan like [turn right 25°, forward 80 cm]. The Pi passes each step to the ESP32 over a serial cable.',
  ],
  sequence: [['Camera', 'Pi', 'photo'], ['Sensors', 'Pi', 'I²C: heading, temperature, distance'], ['GPS', 'Pi', 'position'], ['Pi', 'Claude API', 'photo + readings + mission'], ['Claude API', 'Pi', 'JSON plan'], ['Pi', 'ESP32', 'serial: "F 80", "T 25"…'], ['ESP32', 'Drivers', '6 × PWM + direction'], ['Laser', 'ESP32', 'STOP if < 15 cm (always wins)']],
  build: () => {
    const A = new Asm();
    const root = new THREE.Group(); A.root.add(root);
    const body = new THREE.Group(); body.position.y = BODY_Y; root.add(body);
    // an open tub with 3 mm walls and floor (the deck closes it): printable, with room for the electronics inside
    const tub = mergeGeometries([boxG(-95, 95, -23, -20, -55, 55), boxG(-95, -92, -20, 23, -55, 55), boxG(92, 95, -20, 23, -55, 55), boxG(-92, 92, -20, 23, -55, -52), boxG(-92, 92, -20, 23, 52, 55)].map(g => (g.index ? g.toNonIndexed() : g)));
    A.add(body, 'chassis', new THREE.Mesh(tub, PETG(0xd9d4c0)), 1, [0, 40, 0], 'chassis');
    A.add(body, 'deck', box(200, 4, 120, PETG(0x2b2d33), [0, 25, 0], 2), 8, [0, 40, 0], 'deck');
    const rockers: THREE.Group[] = [], bogies: THREE.Group[] = [], wheels: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const z = side * 72;
      // pivot: an 8 mm steel shaft in a 608-2RS bearing seated in the body wall, through the rocker, held by a shaft collar
      const pv = group('pivot', cyl(4, 26, mat(0xc4c8cd, { metal: 0.92, rough: 0.25 }), [0, 0, side * 64], 24).rotateX(Math.PI / 2));
      const brg = bearing('608', '2RS'); brg.rotation.x = Math.PI / 2; brg.position.z = side * 58.5; pv.add(brg);
      const collar = cyl(7, 4, mat(0x2b2d31, { metal: 0.75, rough: 0.35 }), [0, 0, side * 78.5], 24).rotateX(Math.PI / 2); pv.add(collar);
      A.add(body, 'pivot', pv, 2, [0, 0, side * 30], side < 0 ? 'pivotL' : 'pivotR');
      const rk = new THREE.Group(); rk.position.set(0, BODY_Y, z); root.add(rk); rockers.push(rk);
      A.add(rk, 'rockerArm', group('rk', beam([0, 0], [90, R - BODY_Y], 0), beam([0, 0], [-40, 50 - BODY_Y + 5], 0)), 2, [0, 0, side * 40], side < 0 ? 'rockerL' : 'rockerR');
      // the bogie hangs on the outside face of the rocker (8 mm arms side by side, not through each other)
      const bg = new THREE.Group(); bg.position.set(-40, 50 - BODY_Y + 5, side * 8); rk.add(bg); bogies.push(bg);
      A.add(bg, 'bogieArm', group('bg', beam([45, R - 55], [0, 0], 0), beam([0, 0], [-45, R - 55], 0)), 3, [0, -20, side * 40], side < 0 ? 'bogieL' : 'bogieR');
      const mounts: [THREE.Object3D, number, number, string][] = [[rk, 90, R - BODY_Y, 'F'], [bg, 45, R - 55, 'M'], [bg, -45, R - 55, 'B']];
      for (const [par, x, y, n] of mounts) {
        const id = `${side < 0 ? 'L' : 'R'}${n}`;
        const m = n20(); m.rotation.y = side * Math.PI / 2; m.position.set(x, y, -side * 12); A.add(par, 'n20', m, 4, [0, -20, 0], 'motor' + id);
        // wheels stand 0.5 mm clear of their arm; the front one is set 8 mm further out so all three track in line
        const w = roverWheel(); w.position.set(x, y, side * (par === rk ? 23.5 : 15.5)); A.add(par, 'wheel', w, 5, [0, 0, side * 40], 'wheel' + id); wheels.push(w);
      }
    }
    const bat = lipo2s('2S 7.4V 2200mAh'); bat.position.set(-30, 0, 0); A.add(body, 'lipo2s', bat, 6, [0, 60, 0], 'lipo');
    const sw = rocker(); sw.position.set(-85, 27, 40); A.add(body, 'rocker', sw, 6, [0, 40, 0], 'sw');
    const bk = buck(); bk.position.set(-70, 27, -30); A.add(body, 'buck', bk, 7, [0, 40, 0], 'buck');
    const drvs = [0, 1, 2].map(i => { const d = drv8833(); d.position.set(30 + i * 22 - 22, 27 + 6, 40); A.add(body, 'drv8833', d, 7, [0, 40, 0], 'drv' + (i + 1)); return d; });
    void drvs;
    const es = esp32(); es.position.set(20, 27 + 8.5, -10); A.add(body, 'esp32', es, 8, [0, 60, 0], 'esp32');
    const pi = piZero(); pi.position.set(-30, 27 + 4, -10); pi.rotation.y = Math.PI; A.add(body, 'piZero', pi, 9, [0, 60, 0], 'pi');
    // mast with camera + GPS
    A.add(body, 'mast', box(14, 110, 14, PETG(FILAMENT.leg), [70, 27 + 55, 0], 2), 10, [0, 60, 0], 'mast');
    const cam = piCamera(); orient(cam, [0, 0, -1], [1, 0, 0]); cam.position.set(77, 27 + 100, 0); A.add(body, 'piCamera', cam, 10, [40, 0, 0], 'cam');
    const gp = gpsModule(); gp.position.set(70, 27 + 110, 0); A.add(body, 'gps', gp, 11, [0, 40, 0], 'gps');
    const cp = compass(); cp.position.set(-80, 27, -5); A.add(body, 'compass', cp, 11, [0, 30, 0], 'mag');
    const bm = bme280(); bm.position.set(-90, 27, -40); A.add(body, 'bme280', bm, 11, [0, 30, 0], 'env');
    const tof = vl53l0x(); orient(tof, [0, 0, 1], [1, 0, 0]); tof.position.set(96, 0, 0); A.add(body, 'vl53l0x', tof, 11, [30, 0, 0], 'tof');
    // terrain
    const bumps = [[500, 30, 70], [900, 45, 90], [1300, 25, 60], [1700, 55, 110], [2200, 35, 80]];
    const H = (x: number) => bumps.reduce((a, [c, h, w]) => a + h * Math.exp(-((x - c) ** 2) / (2 * w * w)), 0);
    const props = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 900, 300, 1), new THREE.MeshStandardMaterial({ color: 0x9c5a35, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(1200, 0.3, 0);
    const gp2 = ground.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < gp2.count; i++) gp2.setZ(i, H(gp2.getX(i) + 1200)); ground.geometry.computeVertexNormals(); ground.receiveShadow = true; props.add(ground);
    for (let k = 0; k < 14; k++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(10 + (k * 37) % 30), new THREE.MeshStandardMaterial({ color: 0x6b4a36, roughness: 1, flatShading: true })); r.position.set(200 + k * 170, 5, ((k * 113) % 600) - 300 > 0 ? 160 + (k % 3) * 40 : -160 - (k % 3) * 40); r.castShadow = true; props.add(r); }
    let x = 0, plan = 0, planT = 0, wheelPct = 0, rockDeg = 0, bogDeg = 0;
    const run: RunHooks = {
      // Speed is the firmware's PWM value: wheels(200, 200) by default; 255 is the most a DRV8833 input can get
      controls: [{ id: 'drive', label: 'Explore', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Motor PWM (of 255)', kind: 'slider', min: 80, max: 255, step: 5, value: 200 }],
      joints: () => ({ ...Object.fromEntries(['LF', 'LM', 'LB', 'RF', 'RM', 'RB'].map(k => [k, wheelPct])), rockerL: rockDeg, rockerR: rockDeg, bogieL: bogDeg, bogieR: bogDeg }),
      rest: () => { A.root.position.set(0, 0, 0); body.position.y = BODY_Y; body.rotation.z = 0; rockers.forEach(r => (r.rotation.z = 0)); bogies.forEach(b => (b.rotation.z = 0)); x = 0; },
      frame: ({ dt, params }) => {
        planT += dt;
        const thinking = planT % 9 < 2.5;
        if (planT % 9 < dt) plan = (plan + 1) % PLANS.length;
        const on = params.drive > 0 && !thinking;
        // ground speed: the firmware's assumption (40 ms per cm = 250 mm/s at PWM 200), never past the
        // no-load ceiling of a 100 rpm N20 on 56 mm wheels (≈ 293 mm/s). Calibration tab: measure yours.
        const mmps = Math.min(293, 250 * params.speed / 200), k = mmps / 70;
        wheelPct = on ? (params.speed / 255) * 100 : 0;
        if (on) x += dt * 70 * k;
        if (x > 2400) x = 0;
        const hF = H(x + 90), hM = H(x - 35), hB = H(x - 115);
        const bog = Math.atan2(hM - hB, 90), bogY = (hM + hB) / 2;
        const rock = Math.atan2(hF - bogY, 130);
        const bodyY = BODY_Y + (hF + bogY) / 2 - 0;
        A.root.position.set(x, 0, 0);
        body.position.y = bodyY; body.rotation.z = rock * 0.5;
        rockers.forEach(r => { r.position.y = bodyY; r.rotation.z = rock; });
        bogies.forEach(b => (b.rotation.z = bog - rock));
        wheels.forEach(w => (w.rotation.z -= on ? dt * 70 * k / R : 0));
        rockDeg = (rock * 180) / Math.PI; bogDeg = ((bog - rock) * 180) / Math.PI;
        const [see, todo] = PLANS[plan];
        return { status: !params.drive ? 'Parked' : thinking ? 'Photo + sensors sent to Claude… thinking' : `Claude: "${see}" → ${todo}`, load: on ? 1 : 0.3 };
      },
    };
    return { asm: A, camera: [380, 330, 520], target: [0, 70, 0], props, run };
  },
  actuators: [
    ...(['F', 'M', 'B'] as const).flatMap((n, i) => (['L', 'R'] as const).map(side => {
      const fw = [[13, 14, 27, 26], [25, 33, 32, 23], [22, 21, 19, 18]][i];
      const pins = side === 'L' ? fw.slice(0, 2) : fw.slice(2);
      const where = { F: 'front', M: 'middle', B: 'back' }[n];
      return { id: side + n, label: `${side === 'L' ? 'Left' : 'Right'} ${where} wheel`, kind: 'motor' as const, part: `motor${side}${n}`,
        control: pins.map(p => `esp32.D${p}`), driver: { part: `drv${i + 1}`, ins: side === 'L' ? ['IN1', 'IN2'] : ['IN3', 'IN4'], outs: side === 'L' ? ['OUT1', 'OUT2'] : ['OUT3', 'OUT4'] },
        code: ['const int IN[3][4] = {{13, 14, 27, 26}, {25, 33, 32, 23}, {22, 21, 19, 18}};'], min: -100, max: 100, rest: 0, unit: '%' as const, limitSource: 'PWM 0–255 per direction' };
    })),
    ...(['L', 'R'] as const).flatMap(side => [
      { id: 'rocker' + side, label: `${side === 'L' ? 'Left' : 'Right'} rocker`, kind: 'passive' as const, part: 'rocker' + side, min: -25, max: 25, rest: 0, unit: '°' as const, limitSource: 'design estimate: rocker clears the body up to about ±25°' },
      { id: 'bogie' + side, label: `${side === 'L' ? 'Left' : 'Right'} bogie`, kind: 'passive' as const, part: 'bogie' + side, min: -35, max: 35, rest: 0, unit: '°' as const, limitSource: 'design estimate: bogie clears the rocker up to about ±35°' },
    ]),
  ],
  parts: {
    chassis: { name: 'Body box', cat: 'printed', what: 'Printed electronics box.', why: 'Keeps dust out and holds the rocker pivots.', without: 'No rover.', printed: { material: 'PETG', infill: '20%', time: '8 h' } },
    deck: { name: 'Deck', cat: 'printed', what: 'Top plate.', why: 'Electronics sit here, easy to reach.', without: 'Messy.', printed: { material: 'PETG', infill: '25%', time: '3 h' } },
    pivot: { name: 'Rocker pivot: 608-2RS bearing + 8 mm shaft', cat: 'hardware', qty: 2, specs: [['Bearing', '608-2RS, 8 × 22 × 7 mm (skateboard size)'], ['Shaft', '8 mm steel rod or M8 bolt, 26 mm'], ['Retainer', '8 mm shaft collar']], what: 'A shaft in a ball bearing.', why: 'Lets each rocker swing freely: that\'s the whole suspension.', without: 'Wheels lift off on bumps.' },
    rockerArm: { name: 'Rocker', cat: 'printed', qty: 2, what: 'The big bent arm.', why: 'Front wheel at one end, the bogie at the other.', without: 'No suspension.', printed: { material: 'PETG', infill: '40%', time: '2 h each' } },
    bogieArm: { name: 'Bogie', cat: 'printed', qty: 2, what: 'The small arm with two wheels.', why: 'Lets the middle and back wheels climb independently.', without: 'Middle wheel lifts on rocks.', printed: { material: 'PETG', infill: '40%', time: '1 h each' } },
    n20: { name: 'N20 gear motor (100 rpm)', cat: 'motor', qty: 6, what: 'Tiny metal-gear motor.', why: 'One in every wheel: six-wheel drive climbs over rocks.', without: 'That wheel drags.', amps: 0.03, runAmps: 0.15, peakAmps: 0.8, rail: 'batt', vin: [3, 9] },
    wheel: { name: 'Wheel with grousers', cat: 'printed', qty: 6, what: 'Printed wheel with ridges.', why: 'Ridges (grousers) grip sand and gravel.', without: 'Spins in place.', printed: { material: 'TPU tread, PLA hub', infill: '30%', time: '1 h each' } },
    lipo2s: { name: '2S 2200 mAh LiPo', cat: 'power', what: '7.4 V battery.', why: 'Enough for the motors and, through a buck, the Pi.', without: 'No power.' },
    rocker: { name: 'Power switch', cat: 'power', what: 'On/off.', why: 'Cuts battery +.', without: 'Unplugging.' },
    buck: { name: '5 V 3 A buck', cat: 'power', what: 'Turns 7.4 V into 5 V.', why: 'The Pi needs a steady 5 V with peaks near 1 A.', without: 'Pi crashes.' },
    drv8833: { name: 'DRV8833 motor driver', cat: 'power', qty: 3, what: 'Two small H-bridges.', why: 'Each drives a front, middle or rear pair of wheels.', without: 'Motors can\'t be driven.', amps: 0.002, rail: 'batt', logic: 3.3, tol5: true },
    esp32: { name: 'ESP32 (motor controller)', cat: 'brain', what: 'Fast microcontroller.', why: 'Real-time jobs: motor speed, ramping, the emergency stop. The Pi can be slow; this can\'t.', without: 'No driving.', amps: 0.08, rail: 'v5', logic: 3.3, pinMaxmA: 20 },
    piZero: { name: 'Raspberry Pi Zero 2 W (planner)', cat: 'brain', what: 'A small Linux computer with Wi-Fi.', why: 'Camera, sensors, internet and the conversation with Claude.', without: 'No planning: just a remote-control car.', amps: 0.3, runAmps: 0.5, peakAmps: 0.9, rail: 'v5', logic: 3.3, pinMaxmA: 16 },
    mast: { name: 'Camera mast', cat: 'printed', what: 'Tall post.', why: 'A high camera sees over rocks.', without: 'It sees only the nearest rock.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    piCamera: { name: 'Pi camera', cat: 'sensor', what: '8 MP camera.', why: 'Claude looks at the photo to decide where to go.', without: 'Blind planner.', amps: 0.1, rail: 'v5' },
    gps: { name: 'GPS + compass module', cat: 'sensor', what: 'Satellite position.', why: 'Lets the plan say "go back to the start".', without: 'Lost.', amps: 0.05, rail: 'v5', logic: 3.3 },
    compass: { name: 'QMC5883L compass', cat: 'sensor', what: 'Magnetic heading.', why: 'Knows which way it faces, even standing still.', without: 'Turns are guesses.', amps: 0.001, rail: 'v5', logic: 3.3 },
    bme280: { name: 'BME280 weather sensor', cat: 'sensor', what: 'Temperature, humidity, air pressure.', why: 'Science data for the mission log.', without: 'No weather report.', amps: 0.001, rail: 'v5', logic: 3.3 },
    vl53l0x: { name: 'VL53L0X laser distance', cat: 'sensor', what: 'Laser range finder.', why: 'Emergency stop: it overrides any plan.', without: 'Drives into rocks if the plan is wrong.', amps: 0.02, rail: 'v5', logic: 3.3, tol5: true },
  },
  nameOf: inst => { const m = inst.match(/^(motor|wheel)([LR])([FMB])$/); if (!m) return null; return `${m[2] === 'L' ? 'left' : 'right'} ${({ F: 'front', M: 'middle', B: 'back' } as Record<string, string>)[m[3]]} ${m[1]}`; },
  rails: [
    { id: 'batt', name: '2S LiPo 2200 mAh', volts: 7.4, capA: 40, from: '', kind: 'battery', cells: 2, mAh: 2200 },
    { id: 'v5', name: '5 V 3 A buck', volts: 5, capA: 3, from: 'batt', kind: 'buck', vinMax: 28 },
  ],
  wires: ((): WireDef[] => {
    const W: WireDef[] = [
      { id: 'b-sw', from: 'lipo.+', to: 'sw.1', color: 'red', carries: 'Battery +', why: 'Switch on +.', volts: 7.4, amps: 1.6, awg: 20 },
      { id: 'sw-bk', from: 'sw.2', to: 'buck.IN+', color: 'red', carries: '7.4 V into the buck', why: 'For the Pi and ESP32.', volts: 7.4, amps: 0.6 },
      { id: 'g-bk', from: 'lipo.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Return.', volts: 0 },
      { id: 'bk-pi', from: 'buck.OUT+', to: 'pi.5V', color: 'red', carries: '5 V for the Pi', why: 'Into the 5 V header pin.', volts: 5, amps: 0.6 },
      { id: 'bk-pig', from: 'buck.OUT-', to: 'pi.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
      { id: 'bk-es', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V for the ESP32', why: 'VIN.', volts: 5, amps: 0.08 },
      { id: 'bk-esg', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground: the serial link needs it.', volts: 0 },
      { id: 'tx', from: 'pi.TX', to: 'esp32.RX2', color: 'yellow', carries: 'Plan steps (Pi → ESP32)', why: 'Both are 3.3 V: no level shifting needed.', volts: 3.3 },
      { id: 'rx', from: 'pi.RX', to: 'esp32.TX2', color: 'white', carries: 'Status back (ESP32 → Pi)', why: '"done", "blocked at 12 cm"…', volts: 3.3 },
    ];
    const pins = [['D13', 'D14', 'D27', 'D26'], ['D25', 'D33', 'D32', 'D23'], ['D22', 'D21', 'D19', 'D18']];
    ['F', 'M', 'B'].forEach((n, i) => {
      const d = `drv${i + 1}`;
      W.push({ id: d + 'v', from: `${d}.VCC`, to: 'sw.2', color: 'red', carries: `Motor power for the ${({ F: 'front', M: 'middle', B: 'back' } as Record<string, string>)[n]} pair`, why: 'Straight from the battery (after the switch).', volts: 7.4, amps: 0.3 });
      W.push({ id: d + 'g', from: `${d}.GND`, to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared.', volts: 0 });
      pins[i].forEach((p, k) => W.push({ id: `${d}i${k}`, from: `${d}.IN${k + 1}`, to: `esp32.${p}`, color: (['yellow', 'green', 'yellow', 'green'] as const)[k], carries: `${k < 2 ? 'Left' : 'Right'} ${n === 'F' ? 'front' : n === 'M' ? 'middle' : 'back'} motor ${k % 2 ? 'B' : 'A'} (PWM)`, why: 'PWM one input, LOW on the other: speed + direction.', volts: 3.3 }));
      W.push({ id: `${d}mL`, from: `motorL${n}.+`, to: `${d}.OUT1`, color: 'red', carries: 'Left motor', why: 'Bridge A.', volts: 7.4, amps: 0.15 });
      W.push({ id: `${d}mR`, from: `motorR${n}.+`, to: `${d}.OUT3`, color: 'red', carries: 'Right motor', why: 'Bridge B.', volts: 7.4, amps: 0.15 });
      // a DC motor needs BOTH leads on its bridge: the H-bridge reverses it by swapping which side is +
      W.push({ id: `${d}mL2`, from: `motorL${n}.-`, to: `${d}.OUT2`, color: 'black', carries: 'Left motor, second lead', why: 'The bridge drives the motor between OUT1 and OUT2; swapping them reverses it.', volts: 7.4, amps: 0.15 });
      W.push({ id: `${d}mR2`, from: `motorR${n}.-`, to: `${d}.OUT4`, color: 'black', carries: 'Right motor, second lead', why: 'Between OUT3 and OUT4.', volts: 7.4, amps: 0.15 });
    });
    for (const [s, sda, scl] of [['mag', 'SDA', 'SCL'], ['env', 'SDA', 'SCL']] as const) W.push(
      { id: s + 'v', from: `${s}.VCC`.replace('env.VCC', 'env.VIN'), to: 'pi.3V3', color: 'red', carries: '3.3 V', why: 'Sensor power.', volts: 3.3 },
      { id: s + 'g', from: `${s}.GND`, to: 'pi.GND2', color: 'black', carries: 'Ground', why: 'Shared.', volts: 0 },
      { id: s + 'd', from: `${s}.${sda}`, to: 'pi.SDA', color: 'blue', carries: 'I²C data', why: 'Pi I²C bus.', volts: 3.3 },
      { id: s + 'c', from: `${s}.${scl}`, to: 'pi.SCL', color: 'yellow', carries: 'I²C clock', why: 'Same bus.', volts: 3.3 },
    );
    W.push(
      { id: 'tofv', from: 'tof.VIN', to: 'buck.OUT+', color: 'red', carries: '5 V for the laser sensor', why: 'Board has its own regulator.', volts: 5 },
      { id: 'tofg', from: 'tof.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared.', volts: 0 },
      { id: 'tofd', from: 'tof.SDA', to: 'esp32.D4', color: 'blue', carries: 'I²C data (ESP32\'s own bus)', why: 'The emergency stop lives on the ESP32, not the Pi.', volts: 3.3 },
      { id: 'tofc', from: 'tof.SCL', to: 'esp32.D15', color: 'yellow', carries: 'I²C clock', why: 'Second I²C bus on free pins.', volts: 3.3 },
      { id: 'gpsv', from: 'gps.5V', to: 'buck.OUT+', color: 'red', carries: '5 V for GPS', why: 'Power.', volts: 5, amps: 0.05 },
      { id: 'gpsg', from: 'gps.GND', to: 'pi.GND3', color: 'black', carries: 'Ground', why: 'Shared.', volts: 0 },
      { id: 'gpst', from: 'gps.TX', to: 'pi.USB', color: 'grey', carries: 'GPS position (via a USB-serial adapter)', why: 'The Pi\'s only UART is busy talking to the ESP32.', volts: 3.3 },
      { id: 'camw', from: 'cam.CSI', to: 'pi.CSI', color: 'grey', carries: 'Camera ribbon', why: 'Long ribbon up the mast.', volts: 3.3 },
    );
    return W;
  })(),
  steps: [
    { chapter: 'Body', title: 'Body box', say: 'The printed body box.', why: 'Electronics inside, pivots on the sides.', add: ['chassis'] },
    { chapter: 'Suspension', title: 'Pivots and rockers', say: 'A bearing pivot on each side, and a rocker on each pivot.', why: 'The rockers swing freely: no springs at all.', add: ['pivotL', 'pivotR', 'rockerL', 'rockerR'] },
    { chapter: 'Suspension', title: 'Bogies', say: 'A bogie hangs from the back end of each rocker.', why: 'A second pivot so the middle and back wheels can each follow the ground.', add: ['bogieL', 'bogieR'] },
    { chapter: 'Wheels', title: 'Six motors', say: 'An N20 motor at each wheel position.', why: 'Six-wheel drive: the wheels that touch push.', add: ['n20'] },
    { chapter: 'Wheels', title: 'Six wheels', say: 'Grouser wheels on every motor.', why: 'Ridges bite into sand and gravel.', add: ['wheel'] },
    { chapter: 'Power', title: 'Battery and switch', say: 'LiPo inside the body, switch on the deck.', why: 'Low weight in the middle keeps it stable on slopes.', add: ['lipo', 'sw'], wires: ['b-sw'] },
    { chapter: 'Drive', title: 'Buck and motor drivers', say: 'A 5 V buck for the computers, three DRV8833s for the motors.', why: 'Motors from the battery, computers from clean 5 V.', careful: 'Set the buck to 5.1 V before connecting the Pi.', add: ['buck', 'drv1', 'drv2', 'drv3'], wires: ['sw-bk', 'g-bk', 'drv1v', 'drv1g', 'drv2v', 'drv2g', 'drv3v', 'drv3g', 'drv1mL', 'drv1mL2', 'drv1mR', 'drv1mR2', 'drv2mL', 'drv2mL2', 'drv2mR', 'drv2mR2', 'drv3mL', 'drv3mL2', 'drv3mR', 'drv3mR2'] },
    { chapter: 'Drive', title: 'ESP32 motor controller', say: 'Deck on, ESP32 on the deck, 12 PWM wires to the three drivers.', why: 'The ESP32 does the fast, safety-critical jobs.', add: ['deck', 'esp32'], wires: ['bk-es', 'bk-esg', ...[1, 2, 3].flatMap(i => [0, 1, 2, 3].map(k => `drv${i}i${k}`))], code: [[34, 37], [40, 46]] },
    { chapter: 'Brain', title: 'Raspberry Pi and serial link', say: 'Pi Zero 2 W on the deck: 5 V from the buck; TX/RX crossed to the ESP32.', why: 'The Pi plans, the ESP32 executes.', add: ['pi'], wires: ['bk-pi', 'bk-pig', 'tx', 'rx'], code: [[5, 5]] },
    { chapter: 'Senses', title: 'Mast and camera', say: 'A tall mast at the front with the camera on top.', why: 'Sees over the rocks ahead.', add: ['mast', 'cam'], wires: ['camw'] },
    { chapter: 'Senses', title: 'GPS, compass, weather, laser', say: 'GPS on the mast; compass and BME280 on the Pi\'s I²C; the laser sensor at the front on the ESP32.', why: 'The laser\'s emergency stop must not depend on the Pi or the internet.', add: ['gps', 'mag', 'env', 'tof'], wires: ['magv', 'magg', 'magd', 'magc', 'envv', 'envg', 'envd', 'envc', 'tofv', 'tofg', 'tofd', 'tofc', 'gpsv', 'gpsg', 'gpst'], code: [[38, 39]] },
    { chapter: 'Mission', title: 'Add your key and explore', say: 'Set ANTHROPIC_API_KEY on the Pi, start mission.py, put it outside.', why: 'Look → ask Claude → do the plan → look again.', power: true, code: [[8, 28]] },
  ],
  code: {
    file: 'mission.py + motors.ino', lines: [
      L('# ─── mission.py (Raspberry Pi) ───'),
      L('import base64, json, serial, time'),
      L('import anthropic'),
      L('from picamera2 import Picamera2'),
      L('esp = serial.Serial("/dev/serial0", 115200, timeout=10)', 'The serial wires to the ESP32.'),
      L('client = anthropic.Anthropic()', 'Key from ANTHROPIC_API_KEY.'),
      L('cam = Picamera2(); cam.start()'),
      L('MISSION = "Explore the area, avoid rocks taller than 4 cm, photograph anything unusual."'),
      L('RULES = ("You plan moves for a small 6-wheel rover. Reply ONLY with JSON: "'),
      L('         \'{"see": "...", "plan": [{"do": "forward|turn|photo", "cm": n, "deg": n}]}. Max 3 steps.\')', 'Asking for JSON makes the answer easy for code to read.'),
      L(''),
      L('def readings():', 'Your sensor code: GPS, compass heading, temperature…'),
      L('    return {"heading_deg": read_compass(), "temp_c": read_bme280(), "gps": read_gps()}'),
      L(''),
      L('while True:'),
      L('    cam.capture_file("view.jpg")'),
      L('    img = base64.standard_b64encode(open("view.jpg", "rb").read()).decode()'),
      L('    msg = client.messages.create(model="claude-sonnet-5-5", max_tokens=300, system=RULES,'),
      L('        messages=[{"role": "user", "content": ['),
      L('            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": img}},'),
      L('            {"type": "text", "text": f"Mission: {MISSION}\\nSensors: {json.dumps(readings())}"}]}])'),
      L('    reply = json.loads("".join(b.text for b in msg.content if b.type == "text"))', 'Turn Claude\'s JSON text into a Python dict.'),
      L('    print("Claude sees:", reply["see"])'),
      L('    for step in reply["plan"]:'),
      L('        cmd = {"forward": f"F {step.get(\'cm\', 0)}", "turn": f"T {step.get(\'deg\', 0)}", "photo": "P"}[step["do"]]'),
      L('        esp.write((cmd + "\\n").encode())', 'Send one step…'),
      L('        if esp.readline().decode().strip() != "done": break', '…and wait. If the ESP32 says "blocked", stop the plan and look again.'),
      L('    time.sleep(1)'),
      L(''),
      L('// ─── motors.ino (ESP32) ───'),
      L('#include <Wire.h>'),
      L('#include <VL53L0X.h>'),
      L('VL53L0X tof;'),
      L('const int IN[3][4] = {{13, 14, 27, 26}, {25, 33, 32, 23}, {22, 21, 19, 18}};', 'Front, middle, back drivers: L-A, L-B, R-A, R-B.'),
      L('void wheels(int l, int r) {', 'Same speed for all three wheels on a side.'),
      L('  for (auto& d : IN) { analogWrite(d[l >= 0 ? 0 : 1], abs(l)); analogWrite(d[l >= 0 ? 1 : 0], 0);'),
      L('                       analogWrite(d[r >= 0 ? 2 : 3], abs(r)); analogWrite(d[r >= 0 ? 3 : 2], 0); } }'),
      L('void setup() { Serial2.begin(115200); Wire.begin(4, 15); tof.init(); tof.startContinuous(); }', 'Laser on its own I²C pins (4, 15).'),
      L('bool blocked() { return tof.readRangeContinuousMillimeters() < 150; }', 'The emergency stop: nothing closer than 15 cm.'),
      L('void loop() {'),
      L('  if (!Serial2.available()) return;'),
      L('  char c = Serial2.read(); int n = Serial2.parseInt();'),
      L('  unsigned long t = millis() + abs(n) * (c == \'F\' ? 40 : 12);', 'Time-based: ~25 cm/s forward, ~80°/s turning (calibrate yours).'),
      L('  while (millis() < t) { if (c == \'F\' && blocked()) { wheels(0, 0); Serial2.println("blocked"); return; }'),
      L('    c == \'F\' ? wheels(200, 200) : wheels(n > 0 ? 180 : -180, n > 0 ? -180 : 180); }'),
      L('  wheels(0, 0); Serial2.println("done"); }'),
    ],
  },
  checks: () => [{ level: 'ok', title: 'Safety doesn\'t depend on the AI', detail: 'The laser stop runs on the ESP32 in a tight loop. If the Pi, the Wi-Fi or Claude stops answering, the rover simply stops after its current step.', math: 'stop check every loop (~1 ms) vs plan every ~10 s' }],
  breaks: [
    { title: 'Claude replies with text, not JSON', see: 'json.loads error.', why: 'The model added a sentence around the JSON.', fix: 'Keep the strict RULES, wrap json.loads in try/except, and ask again on failure.' },
    { title: 'Pi resets when motors start', see: 'Mission restarts.', why: 'Battery sag under six stalled motors drags the buck input down.', fix: 'Charged battery; ramp motor speed up over 200 ms.' },
    { title: 'Middle wheels lift on rocks', see: 'Wheels spinning in the air.', why: 'Bogie pivot too stiff.', fix: 'Real bearings, not printed holes.' },
    { title: 'Turns are wrong', see: 'Asks for 30°, turns 50°.', why: 'Time-based turning depends on battery and ground.', fix: 'Use the compass heading to finish turns.' },
  ],
};
