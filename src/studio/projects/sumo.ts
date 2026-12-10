import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { button, standoff } from '../../models/components';
import { carrier, fasten, screwMesh, socketMesh } from '../../models/mount';
import { box, circleHole, cyl, group, label, mat, pins } from '../../models/kit';
import { arduinoNano, drv8833, edgeSensor, n20, vl53l0x } from '../../models/parts2';
import { PETG, exXZ, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L, block, rectOf } from './util';

function lipo2sSmall() {
  const g = group('lipo300', box(45, 12, 30, mat(0x1d3b72, { rough: 0.35 }), [0, 6, 0], 2));
  const l = label('2S 300 mAh', 36, 10, { fg: '#fff', bg: '#1d3b72', size: 4 }); l.position.set(0, 12.05, 0); g.add(l);
  return pins(g, { '+': [-24, 8, -6], '-': [-24, 8, -2] });
}
function sumoWheel() { const g = group('sw', cyl(16, 12, mat(0x111111, { rough: 0.95 }), [0, 0, 0], 32), cyl(10, 12.4, mat(0x888c92, { metal: 0.6 }), [0, 0, 0], 24)); g.children.forEach(c => (c.rotation.x = Math.PI / 2)); g.userData.fit = true; /* D-hole hub on the motor shaft */ return g; }

export const sumo: ProjectDef = {
  id: 'mini-sumo', name: 'Mini-sumo fighting robot', tagline: 'A 10 × 10 cm, 500 g pusher. Laser sensors find the opponent, floor sensors keep it inside the ring, and a steel blade gets underneath.',
  category: 'Wheeled robots', level: 'Intermediate', time: '1–2 weekends', brain: 'Arduino Nano', sensors: ['2 × laser distance (VL53L0X)', '2 × floor-edge sensors', 'Start button'],
  honest: 'The opponent here is a box that just sits there. Real matches are won by traction (soft tyres, weight low and to the front) and by not falling off the edge. Check your competition\'s rules (size, weight, 5-second start delay).',
  howItWorks: [
    'Press start: it waits 5 seconds (the rules), then spins slowly, searching.',
    'Two laser sensors at the front measure distance by timing light. If either sees something within 60 cm, it charges at full power.',
    'If the left sensor sees it but the right doesn\'t, it steers left while charging (and the other way round).',
    'Two sensors underneath watch the floor. The ring is black with a white edge: white = danger, reverse and turn.',
  ],
  sequence: [['Edge sensors', 'Nano', 'black or white?'], ['Nano', 'Nano', 'white → back off and turn'], ['Lasers', 'Nano', 'I²C: left / right distance'], ['Nano', 'Nano', 'target? charge : search'], ['Nano', 'Driver', 'PWM + direction'], ['Driver', 'Motors', 'battery power']],
  build: () => {
    const A = new Asm();
    const bot = new THREE.Group(); A.root.add(bot);
    // chassis 7 mm off the floor, with notches for the wheels; the deck above it has the same notches
    const POSTS: [number, number][] = [[-42, -42], [-42, 42], [28, -42], [28, 42]];
    const plateS = () => { const sh = new THREE.Shape(); sh.moveTo(-48, -48); sh.lineTo(48, -48); sh.lineTo(48, 48); sh.lineTo(-48, 48); sh.closePath(); for (const sz of [-1, 1]) sh.holes.push(rotRectHole(-18, sz * 40.5, 38, 14, 0)); for (const [x, z] of POSTS) sh.holes.push(circleHole(x, z, 1.65)); return sh; };
    const CY = 7, CT = 4;
    A.add(bot, 'chassis', new THREE.Mesh(exXZ(plateS(), CT, CY), PETG(0x2b2d33)), 1, [0, -20, 0], 'chassis');
    // steel wedge: its bottom edge on the floor, its back face against the chassis nose, two M3 screws into the chassis
    const TH = 0.45, cyB = 0.5 + 13 * Math.cos(TH) + 2 * Math.sin(TH), cxB = 48 + (2 + Math.sin(TH) * (CY + CT - cyB)) / Math.cos(TH);
    const blade = group('blade', box(4, 26, 98, mat(0xc9ced4, { metal: 0.85, rough: 0.25 }), [0, 0, 0], 0.5)); blade.rotation.z = TH; blade.position.set(cxB, cyB, 0);
    A.add(bot, 'blade', blade, 2, [40, 0, 0], 'blade');
    for (const [k, z] of [[0, -18], [1, 18]] as const) { const sc = screwMesh(8, 'M3'); sc.position.set(44, CY + CT, z); A.add(bot, 'm3screw', sc, 2, [40, 20, 0], 'blade.screw' + k); A.add(bot, 'bladeMount', box(8, 5.5, 12, PETG(0x2b2d33), [44, CY - 2.75, z], 0.5), 2, [40, 0, 0], 'blade.mount' + k); }
    const wheels: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const m = n20(); m.rotation.y = -side * Math.PI / 2; m.position.set(-18, 16, side * 26); A.add(bot, 'n20', m, 3, [0, -30, side * 20], side < 0 ? 'motorL' : 'motorR');
      // printed clamp over the gearbox, two M2 screws into the chassis
      const cl = group('clamp', box(16, 2, 11, PETG(0x30343b), [0, 6 + 1, 0], 0.5), box(2, 10, 11, PETG(0x30343b), [-7, 1 - 0.0, 0], 0.4), box(2, 10, 11, PETG(0x30343b), [7, 1, 0], 0.4));
      cl.position.set(-18, 15, side * 30.5); A.add(bot, 'motorClamp', cl, 3, [0, 30, 0], (side < 0 ? 'motorL' : 'motorR') + '.clamp');
      const w = sumoWheel(); w.position.set(-18, 16, side * 40.5); A.add(bot, 'wheel', w, 3, [0, 0, side * 30], side < 0 ? 'wheelL' : 'wheelR'); wheels.push(w);
    }
    for (const side of [-1, 1]) {
      const nm = side < 0 ? 'edgeL' : 'edgeR';
      A.add(bot, 'foamTape', box(10, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [38, CY - 0.5, side * 40]), 4, [0, -20, 0], nm + '.tape');
      const e = edgeSensor(); e.position.set(38, CY - 1 - 1.6, side * 40); A.add(bot, 'edgeSensor', e, 4, [0, -30, 0], nm);
    }
    const bt = lipo2sSmall(); bt.position.set(14, CY + CT, 0); A.add(bot, 'lipo2s300', bt, 5, [0, 40, 0], 'batt');
    // deck on four 17.5 mm standoffs
    const DY = 28.5;
    for (const [k, [x, z]] of POSTS.entries()) { const so = standoff(DY - CY - CT); so.position.set(x, CY + CT, z); A.add(bot, 'm3standoff', so, 6, [0, 20, 0], 'deck.post' + k); const sc = screwMesh(6, 'M3'); sc.position.set(x, DY + 3, z); A.add(bot, 'm3screw', sc, 6, [0, 50, 0], 'deck.screw' + k); }
    A.add(bot, 'deck', new THREE.Mesh(exXZ(plateS(), 3, DY), PETG(0x2b2d33)), 6, [0, 30, 0], 'deck');
    // Nano + DRV8833 plug into sockets on one carrier board on the deck
    const nn = arduinoNano(); nn.position.set(10, 0, -2); nn.rotation.y = Math.PI / 2; A.add(bot, 'arduinoNano', nn, 7, [0, 60, 0], 'nano');
    const cr = carrier(A, bot, nn, DY + 3, 7, { size: [66.04, 25.4], offset: [9.7, 0], stand: 3, ex: [0, 40, 0], name: 'nano' });
    const dv = drv8833(); dv.rotation.y = Math.PI / 2; dv.position.set(10, nn.position.y, 30); A.add(bot, 'drv8833', dv, 6, [0, 40, 0], 'drv');
    for (const [k, x] of [[0, -6.35], [1, 6.35]] as const) { const sk = socketMesh(6); sk.position.set(-22.3, 1.6, x); A.add(cr.group, 'socket', sk, 6, [0, 30, 0], 'drv.socket' + k); }
    // laser sensors on a printed bracket at the front of the deck, 8 mm nylon spacers (their pins point back)
    A.add(bot, 'sensorBracket', box(3, 22, 60, PETG(0x30343b), [45.5, DY + 3 + 11, 0], 0.6), 8, [30, 0, 0], 'tofBracket');
    for (const side of [-1, 1]) {
      const nm = side < 0 ? 'tofL' : 'tofR';
      const v = vl53l0x(); orient(v, [0, 0, side], [1, 0, 0]); v.position.set(47 + 8, DY + 3 + 12, side * 20); A.add(bot, 'vl53l0x', v, 8, [30, 0, 0], nm);
      fasten(A, bot, v, 8, { h: 8, size: 'M2', nylon: true, under: 3, ex: [30, 0, 0], name: nm, holes: [[-4.5, -6], [4.5, -6]] });
    }
    const sb = button(0xd33a2c); sb.position.set(-40, DY + 3, 26); A.add(bot, 'startButton', sb, 9, [0, 30, 0], 'start');
    const sw = button(0x333333); sw.position.set(-40, DY + 3, -26); A.add(bot, 'powerSwitch', sw, 9, [0, 30, 0], 'sw');
    // ring + opponent
    const props = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(385, 385, 25, 96), mat(0x111111, { rough: 0.9 })); ring.position.y = -12.5; props.add(ring);
    const edge = new THREE.Mesh(new THREE.RingGeometry(360, 385, 96), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8 })); edge.rotation.x = -Math.PI / 2; edge.position.y = 0.2; props.add(edge);
    const opp = block(100, 60, 100, 200, 120, mat(0x8a3a2a, { rough: 0.6 })); props.add(opp);
    let x = -200, z = -80, h = 0.3, state = 'wait', tState = 0, ox = 200, oz = 120;
    const run: RunHooks = {
      controls: [{ id: 'go', label: 'Start (waits 5 s)', kind: 'button', value: 0 }],
      rest: () => { A.root.position.set(0, 0, 0); bot.rotation.set(0, 0, 0); state = 'wait'; },
      frame: ({ t, dt, params }) => {
        if (params.go && state === 'wait') { state = 'count'; tState = t; }
        if (!params.go && state === 'wait') { x = -200; z = -80; h = 0.3; ox = 200; oz = 120; }
        let vl = 0, vr = 0, seeL = Infinity, seeR = Infinity, onEdge = Math.hypot(x, z) > 330;
        const dOpp = Math.hypot(ox - x, oz - z), aOpp = Math.atan2(-(oz - z), ox - x) - h, rel = Math.atan2(Math.sin(aOpp), Math.cos(aOpp));
        if (dOpp < 650) { if (rel > -0.05 && rel < 0.45) seeL = dOpp; if (rel < 0.05 && rel > -0.45) seeR = dOpp; }
        if (state === 'count' && t - tState > 5) state = 'search';
        if (state === 'search' || state === 'charge') state = seeL < 600 || seeR < 600 ? 'charge' : 'search';
        if (onEdge && state !== 'count' && state !== 'wait') { state = 'escape'; tState = t; }
        if (state === 'escape') { vl = -1; vr = -0.4; if (t - tState > 0.6) state = 'search'; }
        else if (state === 'search') { vl = 0.45; vr = -0.45; }
        else if (state === 'charge') { vl = 1 - (seeR < seeL ? 0 : 0.25) * (seeL === Infinity ? -1 : 0); vr = 1; if (seeL < 600 && seeR === Infinity) { vl = 0.7; vr = 1; } if (seeR < 600 && seeL === Infinity) { vl = 1; vr = 0.7; } }
        const v = (vl + vr) * 0.5 * 420, w = (vr - vl) * 3.2;
        h += w * dt; x += Math.cos(h) * v * dt; z -= Math.sin(h) * v * dt;
        if (dOpp < 105 && state === 'charge') { ox += Math.cos(h) * v * dt * 0.9; oz -= Math.sin(h) * v * dt * 0.9; }
        if (Math.hypot(ox, oz) > 420) { ox = 200; oz = 120; }
        opp.position.set(ox, 30, oz); void rectOf;
        A.root.position.set(x, 0, z); bot.rotation.y = h;
        wheels[0].rotation.z -= vl * dt * 12; wheels[1].rotation.z -= vr * dt * 12;
        const msg = { wait: 'Press Start', count: `Waiting the 5-second start rule… ${Math.max(0, 5 - (t - tState)).toFixed(1)}`, search: 'Searching: spinning slowly', charge: `Target ${Math.round(Math.min(seeL, seeR) / 10)} cm away: CHARGE`, escape: 'White edge! Backing off' } as Record<string, string>;
        return { status: msg[state], load: state === 'charge' ? 1.6 : state === 'search' ? 0.6 : state === 'escape' ? 1.2 : 0.1 };
      },
    };
    return { asm: A, camera: [480, 420, 520], target: [0, 20, 0], props, run };
  },
  parts: {
    motorClamp: { name: 'Motor clamp', cat: 'printed', qty: 2, what: 'Printed strap over the gearbox.', why: 'Two M2 screws pin each N20 to the chassis.', without: 'The motors twist out when you push.', printed: { material: 'PETG', infill: '50%', time: '10 m each' } },
    bladeMount: { name: 'Blade mount', cat: 'printed', qty: 2, what: 'Small printed block.', why: 'Holds the steel wedge at the right angle under the chassis nose.', without: 'The blade folds back.', printed: { material: 'PETG', infill: '60%', time: '10 m each' } },
    sensorBracket: { name: 'Laser sensor bracket', cat: 'printed', what: 'Upright plate at the deck front.', why: 'Both laser sensors screw to it facing forward.', without: 'They\'d look at the ceiling.', printed: { material: 'PETG', infill: '30%', time: '20 m' } },
    chassis: { name: 'Chassis + blade mount', cat: 'printed', what: 'Printed base plate.', why: 'Low and stiff. Everything heavy sits on it.', without: 'No robot.', printed: { material: 'PETG', infill: '60%', time: '1 h 30 m' } },
    blade: { name: 'Steel wedge blade', cat: 'hardware', what: 'A thin, sharp steel plate at an angle.', why: 'Gets under the opponent and lifts it, so its wheels lose grip.', without: 'Shoving match: the heavier robot wins.', spot: 'At the very front, touching the floor.' },
    n20: { name: 'N20 1000 rpm gear motor', cat: 'motor', qty: 2, what: 'Tiny motor with a metal gearbox.', why: 'Small, strong and fast enough for a 10 cm robot.', without: 'No push.', specs: [['Rated', '6 V'], ['Stall', '≈ 1.6 A at 7.4 V']], amps: 0.05, runAmps: 0.4, peakAmps: 1.6, rail: 'batt', vin: [3, 7.4], pwmMax: 0.85 },
    wheel: { name: 'Silicone wheel', cat: 'hardware', qty: 2, what: 'Soft, sticky tyre.', why: 'In sumo, grip is everything.', without: 'Wheels spin, robot doesn\'t.' },
    edgeSensor: { name: 'Floor-edge sensor', cat: 'sensor', qty: 2, what: 'Infrared light + sensor looking at the floor.', why: 'Sees the white ring edge before the wheels reach it.', without: 'It drives itself out of the ring.', spot: 'Front corners, 3 mm above the floor.', amps: 0.02, rail: 'logic', logic: 5 },
    lipo2s300: { name: '2S 300 mAh LiPo', cat: 'power', what: 'Small 7.4 V battery.', why: 'Light, but gives the 3 A bursts the motors want.', without: 'No power.', specs: [['Burst', '≈ 9 A (30C)']] },
    deck: { name: 'Top deck', cat: 'printed', what: 'Printed plate.', why: 'Electronics on top, away from the wheels.', without: 'Messy.', printed: { material: 'PETG', infill: '30%', time: '40 m' } },
    drv8833: { name: 'DRV8833 dual motor driver', cat: 'power', what: 'Two small H-bridges.', why: 'Efficient (MOSFETs: almost no voltage lost), tiny, 1.5 A per motor.', without: 'Motors can\'t be driven.', specs: [['Supply', '2.7–10.8 V'], ['Current', '1.5 A per channel, 2 A peak']], amps: 0.002, rail: 'batt', logic: 3.3, tol5: true },
    arduinoNano: { name: 'Arduino Nano', cat: 'brain', what: 'A small Arduino.', why: 'Reads 4 sensors and decides 200 times a second.', without: 'No decisions.', amps: 0.025, rail: 'logic', logic: 5, pinMaxmA: 20 },
    vl53l0x: { name: 'VL53L0X laser distance sensor', cat: 'sensor', qty: 2, what: 'Times a pulse of invisible laser light: distance up to ~1.2 m.', why: 'Narrow beam (25°), fast, not fooled by sound like ultrasonic sensors.', without: 'Blind.', spot: 'Front, angled slightly outward so together they cover the front.', specs: [['Bus', 'I²C, both start at 0x29'], ['Range', '3–120 cm']], amps: 0.02, rail: 'logic', logic: 3.3, tol5: true },
    startButton: { name: 'Start button', cat: 'hardware', what: 'Push button.', why: 'Starts the 5-second countdown the rules require.', without: 'Disqualified for moving early.' },
    powerSwitch: { name: 'Power switch', cat: 'power', what: 'Small slide switch.', why: 'Off between rounds.', without: 'Unplugging every time.' },
  },
  nameOf: inst => ({ motorL: 'Left motor', motorR: 'Right motor', wheelL: 'Left wheel', wheelR: 'Right wheel', edgeL: 'Left edge sensor', edgeR: 'Right edge sensor', tofL: 'Left laser sensor', tofR: 'Right laser sensor' } as Record<string, string>)[inst] ?? null,
  rails: [
    { id: 'batt', name: '2S LiPo 300 mAh', volts: 7.4, capA: 9, from: '', kind: 'battery', cells: 2, mAh: 300 },
    { id: 'logic', name: 'Nano 5 V regulator', volts: 5, capA: 0.5, from: 'batt', kind: 'linear', dropout: 1.2, vinMax: 20 },
  ],
  wires: [
    { id: 'b+', from: 'batt.+', to: 'nano.VIN', color: 'red', carries: '7.4 V into VIN', why: 'The Nano\'s regulator makes 5 V for it and the sensors.', volts: 7.4, amps: 0.15 },
    { id: 'bm', from: 'batt.+', to: 'drv.VCC', color: 'red', carries: '7.4 V motor power to the driver', why: 'Motor current goes straight from battery to driver.', volts: 7.4, amps: 0.8, awg: 22 },
    { id: 'b-', from: 'batt.-', to: 'nano.GND', color: 'black', carries: 'Ground', why: 'Return.', volts: 0 },
    { id: 'dg', from: 'drv.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared.', volts: 0 },
    { id: 'i1', from: 'drv.IN1', to: 'nano.D5', color: 'yellow', carries: 'Left motor A (PWM)', why: 'DRV8833: PWM one input, hold the other low.', volts: 5 },
    { id: 'i2', from: 'drv.IN2', to: 'nano.D6', color: 'green', carries: 'Left motor B (PWM)', why: 'Swap which one PWMs = reverse.', volts: 5 },
    { id: 'i3', from: 'drv.IN3', to: 'nano.D9', color: 'yellow', carries: 'Right motor A (PWM)', why: 'Second bridge.', volts: 5 },
    { id: 'i4', from: 'drv.IN4', to: 'nano.D10', color: 'green', carries: 'Right motor B (PWM)', why: 'Same.', volts: 5 },
    { id: 'mL', from: 'motorL.+', to: 'drv.OUT1', color: 'red', carries: 'Left motor', why: 'Bridge 1 outputs.', volts: 7.4, amps: 0.4 },
    { id: 'mR', from: 'motorR.+', to: 'drv.OUT3', color: 'red', carries: 'Right motor', why: 'Bridge 2 outputs.', volts: 7.4, amps: 0.4 },
    ...(['edgeL', 'edgeR'] as const).flatMap((e, i) => [
      { id: e + 'v', from: `${e}.VCC`, to: 'nano.5V', color: 'red' as const, carries: '5 V', why: 'Sensor power.', volts: 5 },
      { id: e + 'g', from: `${e}.GND`, to: 'nano.GND2', color: 'black' as const, carries: 'Ground', why: 'Shared.', volts: 0 },
      { id: e + 'o', from: `${e}.OUT`, to: `nano.A${i}`, color: 'white' as const, carries: `${i ? 'Right' : 'Left'} floor brightness`, why: 'Analog: low = black ring, high = white edge.', volts: 5 },
    ]),
    ...(['tofL', 'tofR'] as const).flatMap((s, i) => [
      { id: s + 'v', from: `${s}.VIN`, to: 'nano.5V', color: 'red' as const, carries: '5 V (board has its own 2.8 V regulator)', why: 'Power.', volts: 5 },
      { id: s + 'g', from: `${s}.GND`, to: 'nano.GND2', color: 'black' as const, carries: 'Ground', why: 'Shared.', volts: 0 },
      { id: s + 'c', from: `${s}.SCL`, to: 'nano.A5', color: 'yellow' as const, carries: 'I²C clock (shared)', why: 'Both sensors on one bus…', volts: 5 },
      { id: s + 'd', from: `${s}.SDA`, to: 'nano.A4', color: 'blue' as const, carries: 'I²C data (shared)', why: '…but they both wake up at address 0x29.', volts: 5 },
      { id: s + 'x', from: `${s}.XSHUT`, to: `nano.D${7 + i}`, color: 'purple' as const, carries: 'XSHUT (sleep pin)', why: 'Keep one asleep, give the other a new address, then wake the first. That\'s how two identical sensors share a bus.', volts: 5 },
    ]),
    { id: 'st', from: 'start.S', to: 'nano.D2', color: 'orange', carries: 'Start button', why: 'Pressed = pin pulled to ground.', volts: 5 },
    { id: 'stg', from: 'start.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Button connects to this.', volts: 0 },
  ],
  steps: [
    { chapter: 'Base', title: 'Chassis and blade', say: 'A low printed chassis with the steel wedge bolted to the front.', why: 'The blade must touch the floor to get under the opponent.', careful: 'The blade edge is sharp: file a tiny flat on it.', add: ['chassis', 'blade'] },
    { chapter: 'Base', title: 'Motors and wheels', say: 'Two N20 motors in clamps, soft silicone wheels on their shafts.', why: 'Rear-wheel drive with the weight over the wheels = max grip.', add: ['motorL', 'motorR', 'wheelL', 'wheelR'] },
    { chapter: 'Base', title: 'Floor-edge sensors', say: 'Two edge sensors under the front corners, 3 mm off the floor.', why: 'Front corners reach the edge first.', add: ['edgeL', 'edgeR'] },
    { chapter: 'Power', title: 'Battery', say: 'A small 2S LiPo low in the middle.', why: 'Low weight is hard to tip.', add: ['batt'] },
    { chapter: 'Brain', title: 'Deck and motor driver', say: 'The top deck with the DRV8833: battery in, motors out.', why: 'Efficient MOSFET driver: the motors get almost all the battery voltage.', add: ['deck', 'drv'], wires: ['bm', 'dg', 'mL', 'mR'] },
    { chapter: 'Brain', title: 'Nano and motor pins', say: 'Nano on the deck: 7.4 V into VIN, IN1–IN4 to PWM pins 5, 6, 9, 10.', why: 'All four driver inputs on PWM pins: speed both ways.', add: ['nano'], wires: ['b+', 'b-', 'i1', 'i2', 'i3', 'i4'], code: [[4, 4], [7, 12]] },
    { chapter: 'Senses', title: 'Edge sensor wires', say: 'Edge sensors to A0 and A1.', why: 'Analog reading: how white is the floor?', wires: ['edgeLv', 'edgeLg', 'edgeLo', 'edgeRv', 'edgeRg', 'edgeRo'], code: [[26, 27]] },
    { chapter: 'Senses', title: 'Two laser sensors', say: 'Both VL53L0X on the I²C bus (A4/A5), each XSHUT to its own pin.', why: 'Same default address: the XSHUT trick gives them different ones.', add: ['tofBracket', 'tofL', 'tofR'], wires: ['tofLv', 'tofLg', 'tofLc', 'tofLd', 'tofLx', 'tofRv', 'tofRg', 'tofRc', 'tofRd', 'tofRx'], code: [[17, 21]] },
    { chapter: 'Fight', title: 'Start button and fight', say: 'Start button on pin 2. Press it, step back: 5 seconds, then it hunts.', why: 'The 5-second delay is in the rules.', add: ['start', 'sw'], wires: ['st', 'stg'], power: true, code: [[22, 23], [25, 38]] },
  ],
  code: {
    file: 'sumo.ino', lines: [
      L('#include <Wire.h>'),
      L('#include <VL53L0X.h>', 'Pololu VL53L0X library.'),
      L('VL53L0X tofL, tofR;'),
      L('const int L1 = 5, L2 = 6, R1 = 9, R2 = 10, XL = 7, XR = 8, START = 2;'),
      L('const int WHITE = 600;', 'Edge sensor reading above this = white edge. Measure yours!'),
      L(''),
      L('void motor(int a, int b, int s) {', 'DRV8833: PWM one pin, the other LOW.'),
      L('  s = constrain(s, -216, 216);', '216/255 ≈ 85%: N20s are rated 6 V, the battery gives up to 8.4 V.'),
      L('  if (s >= 0) { analogWrite(a, s); digitalWrite(b, LOW); }'),
      L('  else { digitalWrite(a, LOW); analogWrite(b, -s); }'),
      L('}'),
      L('void drive(int l, int r) { motor(L1, L2, l); motor(R1, R2, r); }'),
      L(''),
      L('void setup() {'),
      L('  for (int p : {L1, L2, R1, R2, XL, XR}) pinMode(p, OUTPUT);'),
      L('  pinMode(START, INPUT_PULLUP);'),
      L('  Wire.begin();'),
      L('  digitalWrite(XL, LOW); digitalWrite(XR, LOW); delay(10);', 'Both sensors asleep.'),
      L('  digitalWrite(XL, HIGH); delay(10); tofL.init(); tofL.setAddress(0x30);', 'Wake the left one and move it to address 0x30.'),
      L('  digitalWrite(XR, HIGH); delay(10); tofR.init();', 'Now wake the right one: it keeps 0x29.'),
      L('  tofL.startContinuous(); tofR.startContinuous();'),
      L('  while (digitalRead(START) == HIGH) {}', 'Wait for the start button.'),
      L('  delay(5000);', 'The 5-second rule.'),
      L('}'),
      L('void loop() {'),
      L('  int edgeL = analogRead(A0), edgeR = analogRead(A1);'),
      L('  if (edgeL > WHITE || edgeR > WHITE) {', 'On the white edge?'),
      L('    drive(-216, -216); delay(250);', 'Back off…'),
      L('    drive(edgeL > WHITE ? 200 : -200, edgeL > WHITE ? -200 : 200); delay(200);', '…and turn away from the edge we saw.'),
      L('    return;'),
      L('  }'),
      L('  int dl = tofL.readRangeContinuousMillimeters(), dr = tofR.readRangeContinuousMillimeters();'),
      L('  bool seeL = dl < 600, seeR = dr < 600;', 'Anything within 60 cm?'),
      L('  if (seeL && seeR) drive(216, 216);', 'Straight ahead: full charge.'),
      L('  else if (seeL) drive(150, 216);', 'Only left sees it: curve left.'),
      L('  else if (seeR) drive(216, 150);'),
      L('  else drive(110, -110);', 'Nothing: spin slowly and search.'),
      L('}'),
    ],
  },
  checks: () => [{ level: 'ok', title: 'Driver current', detail: 'Each N20 stalls at about 1.6 A on a full battery: the DRV8833 allows 2 A peaks per channel, and has thermal shutdown if a shoving match lasts too long.', math: '1.6 A stall < 2 A peak per channel' }],
  breaks: [
    { title: 'Drives straight off the ring', see: 'Ignores the white edge.', why: 'WHITE threshold wrong for your sensors and floor.', fix: 'Print the readings on black and on white; set WHITE halfway.' },
    { title: 'Only one laser works', see: 'Never sees on one side.', why: 'Both at address 0x29.', fix: 'The XSHUT sequence in setup().' },
    { title: 'Loses every push', see: 'Wheels spin, it slides back.', why: 'Not enough grip.', fix: 'Softer tyres, weight over the wheels, clean the tyres.' },
    { title: 'Nano resets in a shove', see: 'Stops mid-fight.', why: 'Stalled motors drag the battery voltage down.', fix: 'A charged battery and a 220 µF capacitor at VIN.' },
  ],
};
