import * as THREE from 'three';
import { Asm } from '../../models/assembly';
import { batt18650x2, joystick, rocker, ttMotor, wheel } from '../../models/components';
import { electrolytic } from '../../models/detail';
import { carrier, fasten, resistorFlat, screwMesh, socketMesh } from '../../models/mount';
import { box, group, label, mat, pins } from '../../models/kit';
import { ams1117Board, arduinoNano, l298n, led5, nrf24 } from '../../models/parts2';
import { FILAMENT, PETG, exXZ, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

const AXY = 34, PY = 46.75, TOP = PY + 1.5; // axle height, plate centre, plate top (TT gearbox top touches the plate underside)
const TXZ = 620;
const cap10 = () => pins(group('cap', electrolytic(2.5, 6, [0, 0, 0], 0x16181b, '10µF')), { '+': [-1, 6, 0], '-': [1, 6, 0] });
function battery9v() {
  const g = group('9v', box(26, 17, 48, mat(0x1e1e22, { rough: 0.5 }), [0, 8.5, 0], 2), box(26.2, 17.2, 20, mat(0xd8b04a, { rough: 0.4 }), [0, 8.5, 10], 2));
  const l = label('9V', 14, 8, { fg: '#111', size: 5 }); l.position.set(0, 17.1, 10); g.add(l);
  return pins(g, { '+': [-5, 18, -22], '-': [5, 18, -22] });
}

export const rccar: ProjectDef = {
  id: 'rc-car', name: 'Radio-controlled car + your own transmitter', tagline: 'Build both halves: a 4-wheel-drive car and the handheld transmitter that drives it, talking over 2.4 GHz radio.',
  category: 'Wheeled robots', level: 'Intermediate', time: '1–2 weekends', brain: '2 × Arduino Nano', sensors: ['2 joysticks', 'nRF24L01 radios'],
  honest: 'The car follows a demo path here; the real one goes wherever your thumbs say. The L298N driver is old-school and wastes about 1.8 V as heat: it\'s used here because it\'s cheap and makes that loss easy to see. A TB6612 or DRV8833 is more efficient.',
  howItWorks: [
    'The transmitter reads two joysticks (left: forward/back, right: steering) as numbers from 0 to 1023.',
    'Its nRF24 radio sends those numbers about 50 times a second.',
    'The car\'s radio receives them; its Nano works out a speed for the left wheels and the right wheels.',
    'The L298N driver turns those into motor power. Different speeds left and right = turning (like a tank).',
    'If no message arrives for a quarter of a second, the car stops by itself. That\'s a failsafe.',
  ],
  sequence: [['Joysticks', 'TX Nano', '4 analog readings'], ['TX Nano', 'TX radio', 'SPI: packet {throttle, steer}'], ['TX radio', 'Car radio', '2.4 GHz, every 20 ms'], ['Car radio', 'Car Nano', 'SPI: packet'], ['Car Nano', 'Car Nano', 'mix: left = t + s, right = t − s'], ['Car Nano', 'L298N', 'PWM speed + direction'], ['L298N', 'Motors', 'battery power']],
  build: () => {
    const A = new Asm();
    const car = new THREE.Group(); A.root.add(car);
    const plateS = new THREE.Shape(); plateS.moveTo(-90, -50); plateS.lineTo(90, -50); plateS.lineTo(90, 50); plateS.lineTo(-90, 50); plateS.closePath();
    plateS.holes.push(rotRectHole(-80, 0, 19.4, 13.4, 0), rotRectHole(-2, 0, 14, 8, 0)); // switch cut-out, wire pass-through
    A.add(car, 'chassis', new THREE.Mesh(exXZ(plateS, 3, PY - 1.5), PETG(FILAMENT.deck)), 1, [0, -30, 0], 'chassis');
    const wheels: THREE.Object3D[] = [];
    for (const [x, side, id] of [[62, -1, 'FL'], [62, 1, 'FR'], [-62, -1, 'RL'], [-62, 1, 'RR']] as const) {
      const m = ttMotor(); m.position.set(x, AXY, side * 34); if (x > 0) m.rotation.y = Math.PI; A.add(car, 'ttmotor', m, 2, [0, -40, side * 30], 'motor' + id);
      // printed L-bracket on the inner face of the gearbox, screwed up into the plate; two M3 × 30 through the gearbox
      const gx0 = x > 0 ? x - 29.5 : x - 7.5, gx1 = x > 0 ? x + 7.5 : x + 29.5, zi = side * (34 - 9.4);
      A.add(car, 'motorBracket', group('br', box(gx1 - gx0, 22.5, 3, PETG(FILAMENT.leg), [(gx0 + gx1) / 2, AXY, zi - side * 1.5], 0.4), box(gx1 - gx0 - 9, 3, 9, PETG(FILAMENT.leg), [(gx0 + gx1) / 2 + (x > 0 ? 4.5 : -4.5), PY - 3, zi - side * 4.5], 0.4)), 2, [0, -30, -side * 15], 'motor' + id + '.bracket');
      for (const [k, dx] of [[0, 4], [1, 26]] as const) { const sc = screwMesh(30, 'M3'); sc.rotation.x = side * Math.PI / 2; sc.position.set(x + (x > 0 ? -dx : dx) - (x > 0 ? 0 : 0), AXY + 5, side * (34 + 9.4)); A.add(car, 'm3x30', sc, 2, [0, -40, side * 30], `motor${id}.screw${k}`); }
      const w = wheel(); w.position.set(x, AXY, side * 62); A.add(car, 'wheel', w, 3, [0, 0, side * 60], 'wheel' + id); wheels.push(w);
    }
    const bt = batt18650x2(); bt.rotation.z = Math.PI; bt.position.set(0, PY - 1.5, 0); A.add(car, 'batt18650x2', bt, 4, [0, -60, 0], 'cbatt');
    for (const [k, x] of [[0, -30], [1, 30]] as const) { const sc = screwMesh(5, 'M3'); sc.position.set(x, TOP, 0); A.add(car, 'm3screw', sc, 4, [0, 30, 0], 'cbatt.screw' + k); }
    const rk = rocker(); rk.position.set(-80, TOP, 0); A.add(car, 'rocker', rk, 4, [0, 40, 0], 'csw');
    const drv = l298n(); drv.position.set(-40, TOP + 5, 0); A.add(car, 'l298n', drv, 5, [0, 60, 0], 'drv');
    fasten(A, car, drv, 5, { h: 5, size: 'M3', nylon: true, under: 3, ex: [0, 60, 0], name: 'drv' });
    // Nano, radio, 3.3 V regulator, capacitor and the LED resistors on one carrier board
    const cn = arduinoNano(); cn.position.set(30, 0, -12); A.add(car, 'nanoCar', cn, 6, [0, 60, 0], 'cnano');
    const crr = carrier(A, car, cn, TOP, 6, { size: [68.58, 48.26], offset: [0, -12], stand: 5, ex: [0, 40, 0], name: 'cboard', under: 3 });
    const at = (o: THREE.Object3D, wx: number, wz: number) => crr.place(o, wx - 30, wz);
    const ca = ams1117Board(); A.add(crr.group, 'ams1117', at(ca, 6, 14), 7, [0, 40, 0], 'cams');
    const cr = nrf24(); cr.position.set(46, cn.position.y, 15); A.add(car, 'nrf24', cr, 7, [0, 50, 0], 'cradio');
    [-11.27, -8.73].forEach((dx, k) => { const sk = socketMesh(4); sk.rotation.y = Math.PI / 2; A.add(crr.group, 'socket', at(sk, 46 + dx, 15), 7, [0, 30, 0], 'cradio.socket' + k); });
    const cc = cap10(); A.add(crr.group, 'cap10u', at(cc, 58, 4), 7, [0, 40, 0], 'ccap');
    // front bumper with two 5 mm LED holes; the LEDs push in from behind
    const bump = box(3, 20, 100, PETG(FILAMENT.leg), [91.5, TOP + 8, 0], 0.8); bump.userData.fit = true; A.add(car, 'bumper', bump, 8, [40, 0, 0], 'bumper');
    for (const [k, z] of [[0, -20], [1, 20]] as const) { const sc = screwMesh(8, 'M3'); sc.rotation.z = -Math.PI / 2; sc.position.set(93, TOP + 4, z); A.add(car, 'm3screw', sc, 8, [40, 0, 0], 'bumper.screw' + k); }
    const lights: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const r = resistorFlat(220); A.add(crr.group, 'res220', at(r, 22, side * 21), 8, [0, 40, 0], side < 0 ? 'rL' : 'rR');
      const l = led5(0xf6f6ff); l.rotation.z = -Math.PI / 2; l.position.set(90, TOP + 10, side * 32); A.add(car, 'led5', l, 8, [40, 0, 0], side < 0 ? 'ledL' : 'ledR'); lights.push(l.userData.lens);
    }
    // ── transmitter: a printed base plate; Nano and radio in sockets on a carrier, sticks and battery on the plate
    const tx = new THREE.Group(); tx.position.set(0, 0, TXZ); A.root.add(tx);
    A.add(tx, 'txCase', box(130, 8, 100, PETG(0x2b2d33), [0, 4, 0], 4), 9, [0, -30, 0], 'txcase');
    const tn = arduinoNano(); tn.position.set(-25, 0, -32); A.add(tx, 'nanoTx', tn, 9, [0, 50, 0], 'tnano');
    const tcr = carrier(A, tx, tn, 8, 9, { size: [111.76, 27.94], offset: [-15, -2], stand: 4, ex: [0, 40, 0], name: 'tnano' });
    const tat = (o: THREE.Object3D, wx: number, wz: number) => tcr.place(o, wx + 10, wz + 30);
    const jl = joystick(); jl.position.set(-42, 8, 18); A.add(tx, 'joystick', jl, 10, [-40, 40, 0], 'joyL');
    const jr = joystick(); jr.position.set(42, 8, 18); jr.rotation.y = Math.PI; A.add(tx, 'joystick', jr, 10, [40, 40, 0], 'joyR');
    const ta = ams1117Board(); ta.position.set(54, 8, -8); A.add(tx, 'ams1117', ta, 11, [0, 40, 0], 'tams');
    const tr = nrf24(true); tr.position.set(16, tn.position.y, -30); A.add(tx, 'nrf24pa', tr, 11, [0, 50, 0], 'tradio');
    [-11.27, -8.73].forEach((dx, k) => { const sk = socketMesh(4); sk.rotation.y = Math.PI / 2; A.add(tcr.group, 'socket', tat(sk, 16 + dx, -30), 11, [0, 30, 0], 'tradio.socket' + k); });
    const tc = cap10(); A.add(tcr.group, 'cap10u', tat(tc, 0, -40), 11, [0, 40, 0], 'tcap');
    const nb = battery9v(); nb.position.set(0, 8, 30); A.add(tx, 'battery9v', nb, 12, [0, 50, 40], 'tbatt');
    const sticks = [jl, jr].map(j => [j.children[2], j.children[3]] as THREE.Object3D[]);
    let x = 0, z = 0, h = 0, v = 0;
    const run: RunHooks = {
      controls: [{ id: 'drive', label: 'Drive (demo path)', kind: 'toggle', value: 1 }, { id: 'lights', label: 'Headlights', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Top speed', kind: 'slider', min: 0.3, max: 1, step: 0.05, value: 0.7 }],
      rest: () => { car.position.set(0, 0, 0); car.rotation.set(0, 0, 0); x = z = h = v = 0; lights.forEach(l => (l.material as THREE.MeshStandardMaterial).emissive.setHex(0)); sticks.flat().forEach(s => s.rotation.set(0, 0, 0)); },
      frame: ({ t, dt, params }) => {
        const on = params.drive > 0;
        const thr = on ? params.speed * (0.75 + 0.25 * Math.sin(t * 0.7)) : 0, steer = on ? 0.6 * Math.sin(t * 0.45) : 0;
        v += (thr * 420 - v) * Math.min(1, dt * 3);
        h += steer * (v / 420) * 1.6 * dt;
        x += Math.cos(h) * v * dt; z -= Math.sin(h) * v * dt;
        if (Math.hypot(x, z) > 700) h += dt * 2.5;
        car.position.set(x, 0, z); car.rotation.y = h;
        wheels.forEach((w, i) => { w.rotation.z -= (v * (1 + (i % 2 ? -steer : steer) * 0.4)) * dt / 32; });
        sticks[0].forEach(s => (s.rotation.z = -thr * 0.45)); sticks[1].forEach(s => (s.rotation.x = steer * 0.45));
        lights.forEach(l => (l.material as THREE.MeshStandardMaterial).emissive.setHex(params.lights ? 0xcfd8ff : 0));
        const left = thr + steer * 0.6, right = thr - steer * 0.6;
        return { status: on ? `Left wheels ${Math.round(Math.min(1, left) * 180)}/255 · right ${Math.round(Math.min(1, right) * 180)}/255 · ${(v / 10).toFixed(0)} cm/s` : 'Sticks centred: car stopped', load: on ? Math.min(1.3, thr * 1.2) : 0.2 };
      },
    };
    return { asm: A, camera: [520, 520, 980], target: [0, 30, 260], run };
  },
  parts: {
    motorBracket: { name: 'Motor bracket', cat: 'printed', qty: 4, what: 'Printed L-bracket.', why: 'Its upright is bolted through the gearbox with two M3 × 30; its foot screws up into the plate.', without: 'The motor twists off under load.', printed: { material: 'PETG', infill: '40%', time: '15 m each' } },
    bumper: { name: 'Front bumper', cat: 'printed', what: 'Printed strip with two 5 mm holes.', why: 'Holds the headlight LEDs and takes the knocks.', without: 'LEDs hang on their legs.', printed: { material: 'PETG', infill: '30%', time: '30 m' } },
    m3x30: { name: 'M3 × 30 screw + nut', cat: 'hardware', what: 'Long machine screw.', why: 'Goes right through the TT gearbox\'s two mounting holes.', without: 'Motor not held.' },
    chassis: { name: 'Chassis plate', cat: 'printed', what: 'A printed plate, 180 × 100 mm.', why: 'Everything bolts to it; the battery hangs underneath to keep the weight low.', without: 'Nothing to build on.', printed: { material: 'PETG', infill: '30%', time: '2 h 10 m' } },
    ttmotor: { name: 'TT gear motor', cat: 'motor', qty: 4, what: 'A small motor with a plastic gearbox.', why: 'Four of them = four-wheel drive, so it climbs over rugs.', without: 'That wheel drags.', specs: [['Rated', '3–6 V'], ['Stall', '≈ 1 A']], amps: 0.1, runAmps: 0.25, peakAmps: 1, rail: 'cbatt', vin: [3, 6], pwmMax: 0.7 },
    wheel: { name: '65 mm wheel', cat: 'hardware', qty: 4, what: 'Rubber tyre on a plastic hub.', why: 'Pushes onto the motor\'s D-shaft.', without: 'No grip.' },
    batt18650x2: { name: '2 × 18650 cells', cat: 'power', what: 'Two Li-ion cells in series: 7.4 V.', why: 'Enough voltage for the motors and the 5 V regulator.', without: 'No power.', spot: 'Under the chassis: low weight = harder to flip.', specs: [['Voltage', '7.0–8.4 V'], ['Capacity', '~2500 mAh']] },
    rocker: { name: 'Power switch', cat: 'power', what: 'On/off switch.', why: 'Cuts battery +.', without: 'Unplugging every time.' },
    l298n: { name: 'L298N motor driver', cat: 'power', what: 'Two H-bridges on a big heat sink, plus a 5 V regulator.', why: 'The Nano says speed and direction; the L298N delivers the current.', without: 'Motors can\'t run from Nano pins (they\'d burn).', spot: 'Next to the motors, so the thick wires are short.', specs: [['Loss', '≈ 1.8 V at 1 A (it\'s bipolar)'], ['5 V out', '≈ 0.5 A from the 78M05']], amps: 0.03, rail: 'cbatt', logic: 5, tol5: true },
    perfboard: { name: 'Perfboard', cat: 'hardware', what: 'A board with a grid of holes.', why: 'The Nano, radio and resistors solder onto it: tidier than a breadboard on a moving car.', without: 'Loose wires shake out.' },
    nanoCar: { name: 'Arduino Nano (car)', cat: 'brain', what: 'A small Arduino.', why: 'Listens to the radio and drives the motors.', without: 'Nothing obeys the transmitter.', amps: 0.025, rail: 'c5', logic: 5, pinMaxmA: 20 },
    nanoTx: { name: 'Arduino Nano (transmitter)', cat: 'brain', what: 'A small Arduino.', why: 'Reads the joysticks and sends them by radio.', without: 'Sticks do nothing.', amps: 0.025, rail: 't5', logic: 5, pinMaxmA: 20 },
    nrf24: { name: 'nRF24L01+ radio', cat: 'sensor', what: 'A 2.4 GHz radio chip on a tiny board.', why: 'Sends small packets quickly and cheaply, up to ~100 m.', without: 'No link.', spot: 'At the edge of the car, antenna clear of metal.', specs: [['Power', '3.3 V only'], ['Bus', 'SPI'], ['Pins', '5 V tolerant']], amps: 0.014, rail: 'c33', logic: 3.3, tol5: true },
    nrf24pa: { name: 'nRF24L01+ PA/LNA (with antenna)', cat: 'sensor', what: 'The same radio with an amplifier and a proper antenna.', why: 'The transmitter gets the long-range version: up to ~800 m line of sight.', without: 'Short range.', specs: [['Power', '3.3 V, up to 115 mA when sending']], amps: 0.06, rail: 't33', logic: 3.3, tol5: true },
    ams1117: { name: 'AMS1117 3.3 V regulator', cat: 'power', qty: 2, what: 'Turns 5 V into 3.3 V.', why: 'The Nano\'s own 3.3 V pin is too weak for the radio\'s bursts.', without: 'Radio drops packets randomly.' },
    cap10u: { name: '10 µF capacitor', cat: 'power', qty: 2, what: 'A tiny energy store.', why: 'The classic nRF24 fix: it covers the radio\'s current spikes when it transmits.', without: 'It works on the desk and fails on the car.', spot: 'Right on the radio\'s VCC and GND pins.' },
    res220: { name: '220 Ω resistor', cat: 'power', qty: 2, what: 'Limits current.', why: 'Without it, an LED would pull as much current as the pin can give and burn.', without: 'Dead LED, maybe a dead pin.', specs: [['Colours', 'red, red, brown, gold']] },
    led5: { name: 'White 5 mm LED', cat: 'screen', qty: 2, what: 'A light that only lets current flow one way.', why: 'Headlights.', without: 'Driving in the dark.', specs: [['Forward voltage', '≈ 3.0 V'], ['Current', '≈ 9 mA here']], amps: 0.009, rail: 'c5' },
    socket: { name: 'Female header strips', cat: 'hardware', qty: 2, what: 'Sockets for the Nano.', why: 'Swap the Nano without desoldering.', without: 'Nano soldered in for good.' },
    txCase: { name: 'Transmitter case', cat: 'printed', what: 'Printed handheld base.', why: 'Holds the sticks where your thumbs go.', without: 'A loose board in your hands.', printed: { material: 'PLA', infill: '20%', time: '3 h' } },
    joystick: { name: 'Thumb joystick', cat: 'sensor', qty: 2, what: 'Two knobs (potentiometers) under a stick.', why: 'Each axis gives a voltage 0–5 V that the Nano reads as 0–1023.', without: 'No control.', amps: 0.001, rail: 't5', logic: 5 },
    battery9v: { name: '9 V battery', cat: 'power', what: 'A small 9 V battery.', why: 'Light, and enough for a Nano and a radio for a few hours.', without: 'No transmitter.', specs: [['Capacity', '~500 mAh']] },
  },
  nameOf: inst => ({ motorFL: 'Front-left motor', motorFR: 'Front-right motor', motorRL: 'Rear-left motor', motorRR: 'Rear-right motor', cradio: 'Car radio', tradio: 'Transmitter radio', cams: 'Car 3.3 V regulator', tams: 'Transmitter 3.3 V regulator', ccap: 'Car radio capacitor', tcap: 'Transmitter radio capacitor', joyL: 'Left stick (throttle)', joyR: 'Right stick (steering)', rL: 'Left headlight resistor', rR: 'Right headlight resistor', ledL: 'Left headlight', ledR: 'Right headlight' } as Record<string, string>)[inst] ?? null,
  rails: [
    { id: 'cbatt', name: 'Car battery (2 × 18650)', volts: 7.4, capA: 5, from: '', kind: 'battery', cells: 2, mAh: 2500 },
    { id: 'c5', name: 'Car 5 V (L298N 78M05)', volts: 5, capA: 0.5, from: 'cbatt', kind: 'linear', dropout: 1.5, vinMax: 35 },
    { id: 'c33', name: 'Car 3.3 V (AMS1117)', volts: 3.3, capA: 0.8, from: 'c5', kind: 'linear', dropout: 1.1 },
    { id: 'tbat', name: 'Transmitter 9 V battery', volts: 9, capA: 0.5, from: '', kind: 'battery', mAh: 500 },
    { id: 't5', name: 'Transmitter 5 V (Nano regulator)', volts: 5, capA: 0.5, from: 'tbat', kind: 'linear', dropout: 1.2, vinMax: 20 },
    { id: 't33', name: 'Transmitter 3.3 V (AMS1117)', volts: 3.3, capA: 0.8, from: 't5', kind: 'linear', dropout: 1.1 },
  ],
  wires: ((): WireDef[] => {
    const W: WireDef[] = [
      { id: 'b-sw', from: 'cbatt.+', to: 'csw.1', color: 'red', carries: 'Battery + (7.4 V)', why: 'Switch on the + side.', amps: 1, volts: 7.4, awg: 22 },
      { id: 'sw-d', from: 'csw.2', to: 'drv.12V', color: 'red', carries: '7.4 V into the driver', why: 'Motor power and the driver\'s own 5 V regulator both come from here.', avoid: 'Leave the 5 V jumper ON (supply under 12 V).', amps: 1, volts: 7.4, awg: 22 },
      { id: 'b-g', from: 'cbatt.-', to: 'drv.GND', color: 'black', carries: 'Battery ground', why: 'Return path.', volts: 0, awg: 22 },
      { id: 'mL1', from: 'motorFL.+', to: 'drv.OUT1', color: 'red', carries: 'Left motors (front + rear in parallel) A', why: 'Both left motors share one H-bridge.', amps: 0.5, volts: 5.4 },
      { id: 'mL2', from: 'motorRL.+', to: 'drv.OUT2', color: 'black', carries: 'Left motors B', why: 'Swap these two if the left side runs backwards.', amps: 0.5, volts: 5.4 },
      { id: 'mR1', from: 'motorFR.+', to: 'drv.OUT3', color: 'red', carries: 'Right motors A', why: 'Second H-bridge.', amps: 0.5, volts: 5.4 },
      { id: 'mR2', from: 'motorRR.+', to: 'drv.OUT4', color: 'black', carries: 'Right motors B', why: 'Swap if backwards.', amps: 0.5, volts: 5.4 },
      { id: 'd5', from: 'drv.5V', to: 'cnano.5V', color: 'red', carries: '5 V from the driver\'s regulator to the Nano', why: 'Saves a regulator: the L298N already makes 5 V.', avoid: 'Don\'t also plug USB and the battery in with a weak USB port: fine, but never feed 5 V into VIN.', amps: 0.05, volts: 5 },
      { id: 'dg', from: 'drv.GND', to: 'cnano.GND', color: 'black', carries: 'Ground', why: 'Shared ground: the Nano\'s signals need it.', volts: 0 },
      { id: 'ena', from: 'cnano.D5', to: 'drv.ENA', color: 'orange', carries: 'Left speed (PWM)', why: 'Pin 5 can do PWM. Remove the ENA jumper first.', volts: 5 },
      { id: 'in1', from: 'cnano.D2', to: 'drv.IN1', color: 'yellow', carries: 'Left direction A', why: 'IN1 high + IN2 low = forward.', volts: 5 },
      { id: 'in2', from: 'cnano.D3', to: 'drv.IN2', color: 'green', carries: 'Left direction B', why: 'Swap highs and lows = reverse.', volts: 5 },
      { id: 'enb', from: 'cnano.D6', to: 'drv.ENB', color: 'orange', carries: 'Right speed (PWM)', why: 'Pin 6 is PWM too.', volts: 5 },
      { id: 'in3', from: 'cnano.D7', to: 'drv.IN3', color: 'yellow', carries: 'Right direction A', why: 'Same for the right side.', volts: 5 },
      { id: 'in4', from: 'cnano.D8', to: 'drv.IN4', color: 'green', carries: 'Right direction B', why: 'Same.', volts: 5 },
    ];
    const radio = (pre: 'c' | 't', nano: string, ams: string, r: string, cap: string, amps: number) => [
      { id: pre + 'a-in', from: `${ams}.IN`, to: `${nano}.5V`, color: 'red' as const, carries: '5 V into the 3.3 V regulator', why: 'The radio needs 3.3 V and more current than the Nano\'s 3.3 V pin can give.', volts: 5, amps },
      { id: pre + 'a-g', from: `${ams}.GND`, to: `${nano}.GND2`, color: 'black' as const, carries: 'Ground', why: 'Shared ground.', volts: 0 },
      { id: pre + 'r-v', from: `${r}.VCC`, to: `${ams}.OUT`, color: 'red' as const, carries: '3.3 V for the radio', why: 'Never 5 V: the radio chip dies above 3.6 V.', avoid: 'VCC to 5 V kills it instantly.', volts: 3.3, amps },
      { id: pre + 'r-g', from: `${r}.GND`, to: `${ams}.GND`, color: 'black' as const, carries: 'Ground', why: 'Shared ground.', volts: 0 },
      { id: pre + 'c+', from: `${cap}.+`, to: `${r}.VCC`, color: 'red' as const, carries: 'Capacitor + on the radio\'s VCC', why: 'Covers the spike when it transmits.', volts: 3.3 },
      { id: pre + 'c-', from: `${cap}.-`, to: `${r}.GND`, color: 'black' as const, carries: 'Capacitor − on GND', why: 'Other leg.', volts: 0 },
      { id: pre + 'sck', from: `${r}.SCK`, to: `${nano}.D13`, color: 'yellow' as const, carries: 'SPI clock', why: 'D13 is the Nano\'s hardware SPI clock.', volts: 5 },
      { id: pre + 'mosi', from: `${r}.MOSI`, to: `${nano}.D11`, color: 'blue' as const, carries: 'SPI data to the radio', why: 'Hardware SPI pin.', volts: 5 },
      { id: pre + 'miso', from: `${r}.MISO`, to: `${nano}.D12`, color: 'green' as const, carries: 'SPI data from the radio', why: 'Hardware SPI pin.', volts: 3.3 },
      { id: pre + 'ce', from: `${r}.CE`, to: `${nano}.D9`, color: 'white' as const, carries: 'Chip enable', why: 'Turns the radio\'s transmitter/receiver on.', volts: 5 },
      { id: pre + 'csn', from: `${r}.CSN`, to: `${nano}.D10`, color: 'purple' as const, carries: 'SPI chip select', why: '"Radio, listen now."', volts: 5 },
    ];
    W.push(...radio('c', 'cnano', 'cams', 'cradio', 'ccap', 0.014), ...radio('t', 'tnano', 'tams', 'tradio', 'tcap', 0.06));
    for (const [s, pin] of [['L', 'A1'], ['R', 'A1']] as const) W.push(
      { id: 'lr' + s, from: `cnano.${pin}`, to: `r${s}.1`, color: 'white', carries: `${s === 'L' ? 'Left' : 'Right'} headlight: pin → resistor`, why: 'The resistor sets the LED current to ≈ 9 mA.', volts: 5, amps: 0.009 },
      { id: 'la' + s, from: `r${s}.2`, to: `led${s}.A`, color: 'white', carries: 'Resistor → LED + (long leg)', why: 'Current goes in the long leg.', volts: 3, amps: 0.009 },
      { id: 'lk' + s, from: `led${s}.K`, to: 'cnano.GND', color: 'black', carries: 'LED − (short leg) to ground', why: 'Back to 0 V.', volts: 0 },
    );
    W.push(
      { id: 't9+', from: 'tbatt.+', to: 'tnano.VIN', color: 'red', carries: '9 V into the Nano\'s VIN', why: 'VIN goes through the Nano\'s own 5 V regulator.', avoid: 'Never 9 V into the 5V pin.', volts: 9, amps: 0.1 },
      { id: 't9-', from: 'tbatt.-', to: 'tnano.GND', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    );
    for (const [j, a, b] of [['joyL', 'A0', 'A1'], ['joyR', 'A2', 'A3']] as const) W.push(
      { id: j + 'v', from: `${j}.5V`, to: 'tnano.5V', color: 'red', carries: '5 V across the stick\'s knobs', why: 'The knob splits this into a position voltage.', volts: 5 },
      { id: j + 'g', from: `${j}.GND`, to: 'tnano.GND2', color: 'black', carries: 'Ground', why: 'Other end of the knob.', volts: 0 },
      { id: j + 'x', from: `${j}.VRx`, to: `tnano.${a}`, color: 'yellow', carries: `${j === 'joyL' ? 'Left' : 'Right'} stick ↔ (analog)`, why: '0 V one way, 5 V the other, 2.5 V centred.', volts: 2.5 },
      { id: j + 'y', from: `${j}.VRy`, to: `tnano.${b}`, color: 'green', carries: `${j === 'joyL' ? 'Left' : 'Right'} stick ↕ (analog)`, why: 'Second axis.', volts: 2.5 },
    );
    return W;
  })(),
  steps: [
    { chapter: 'Car: chassis', title: 'Chassis plate', say: 'Start with the printed plate.', why: 'Everything mounts to it.', add: ['chassis'] },
    { chapter: 'Car: chassis', title: 'Four motors', say: 'A TT motor at each corner, shafts pointing out.', why: 'Four-wheel drive. Front and rear motors face each other so the gearboxes fit.', add: ['motorFL', 'motorFR', 'motorRL', 'motorRR'], from: { motorFL: [0, -40, -30], motorFR: [0, -40, 30], motorRL: [0, -40, -30], motorRR: [0, -40, 30] } },
    { chapter: 'Car: chassis', title: 'Wheels', say: 'Push a wheel onto each D-shaped shaft.', why: 'The flat side of the D stops the wheel slipping.', add: ['wheel'] },
    { chapter: 'Car: power', title: 'Battery underneath, switch on top', say: 'The 18650 holder hangs under the plate; + goes through the switch.', why: 'Heavy things low = harder to flip.', careful: 'Cells in the right way round: flat end to the spring.', add: ['cbatt', 'csw'], wires: ['b-sw'] },
    { chapter: 'Car: power', title: 'L298N motor driver', say: 'Battery into 12V and GND on the L298N.', why: 'It drives the motors and makes 5 V for the Nano with its built-in regulator.', add: ['drv'], wires: ['sw-d', 'b-g'] },
    { chapter: 'Car: power', title: 'Motor wires', say: 'Left motors in parallel to OUT1/OUT2, right motors to OUT3/OUT4.', why: 'Each side gets one H-bridge, so the car steers like a tank.', wires: ['mL1', 'mL2', 'mR1', 'mR2'] },
    { chapter: 'Car: brain', title: 'Perfboard and Nano', say: 'Solder female headers to the perfboard and plug the Nano in. 5 V and GND from the L298N.', why: 'Sockets let you pull the Nano out to reprogram it.', add: ['cnano'], wires: ['d5', 'dg'] },
    { chapter: 'Car: brain', title: 'Speed and direction wires', say: 'ENA/ENB to PWM pins 5 and 6, IN1–IN4 to pins 2, 3, 7, 8.', why: 'EN = how fast. IN = which way.', careful: 'Pull the ENA and ENB jumpers off first, or PWM does nothing.', wires: ['ena', 'in1', 'in2', 'enb', 'in3', 'in4'], code: [[21, 21], [25, 28]] },
    { chapter: 'Car: radio', title: '3.3 V regulator', say: 'An AMS1117 board turns the Nano\'s 5 V into 3.3 V.', why: 'The radio is a 3.3 V chip.', add: ['cams'], wires: ['ca-in', 'ca-g'] },
    { chapter: 'Car: radio', title: 'Radio and its capacitor', say: 'The nRF24 gets 3.3 V, a 10 µF capacitor right on its pins, then five SPI wires.', why: 'The capacitor is the famous fix for "works on the desk, drops out on the car".', careful: 'VCC to 3.3 V only.', add: ['cradio', 'ccap'], wires: ['cr-v', 'cr-g', 'cc+', 'cc-', 'csck', 'cmosi', 'cmiso', 'cce', 'ccsn'], code: [[19, 20], [29, 31]] },
    { chapter: 'Car: lights', title: 'Headlights', say: 'Pin A1 → 220 Ω resistor → LED long leg; short leg to ground. Two of them.', why: 'The resistor limits the current: (5 V − 3 V) ÷ 220 Ω ≈ 9 mA.', add: ['bumper', 'rL', 'rR', 'ledL', 'ledR'], wires: ['lrL', 'laL', 'lkL', 'lrR', 'laR', 'lkR'] },
    { chapter: 'Transmitter', title: 'Case and Nano', say: 'The second Nano goes in the handheld case.', why: 'Same board, different job: read sticks, send packets.', add: ['txcase', 'tnano'] },
    { chapter: 'Transmitter', title: 'Two joysticks', say: 'Left stick on A0/A1, right stick on A2/A3, both powered from 5 V.', why: 'Each stick is two knobs: a voltage for each direction.', add: ['joyL', 'joyR'], wires: ['joyLv', 'joyLg', 'joyLx', 'joyLy', 'joyRv', 'joyRg', 'joyRx', 'joyRy'], code: [[8, 9], [11, 11]] },
    { chapter: 'Transmitter', title: 'Long-range radio', say: 'Same wiring as the car: 3.3 V regulator, capacitor, five SPI wires. This radio has an amplifier and antenna.', why: 'Range lives in the transmitter.', add: ['tams', 'tradio', 'tcap'], wires: ['ta-in', 'ta-g', 'tr-v', 'tr-g', 'tc+', 'tc-', 'tsck', 'tmosi', 'tmiso', 'tce', 'tcsn'], code: [[2, 7]] },
    { chapter: 'Transmitter', title: '9 V battery', say: '9 V into the Nano\'s VIN pin.', why: 'VIN goes through the Nano\'s regulator down to 5 V.', add: ['tbatt'], wires: ['t9+', 't9-'] },
    { chapter: 'Drive', title: 'Upload both, then drive', say: 'Upload transmitter.ino to the handheld and car.ino to the car. Switch on the car, then the transmitter.', why: 'They share an address ("CAR01"), so only your transmitter drives your car.', power: true, code: [[10, 14], [35, 41]] },
  ],
  code: {
    file: 'transmitter.ino + car.ino', lines: [
      L('// ─── transmitter.ino ───'),
      L('#include <RF24.h>', 'The nRF24 radio library.'),
      L('struct Packet { int16_t throttle, steer; };', 'What we send: two numbers, 4 bytes.'),
      L('RF24 radio(9, 10);', 'CE on pin 9, CSN on pin 10.'),
      L('const byte ADDR[6] = "CAR01";', 'A 5-letter address. Car and transmitter must match.'),
      L('void setup() { radio.begin(); radio.openWritingPipe(ADDR);'),
      L('  radio.setPALevel(RF24_PA_HIGH); radio.stopListening(); }', 'HIGH power for range; stopListening = we only send.'),
      L('int axis(int pin) { int v = analogRead(pin) - 512;', 'Centre = 0, full = ±512.'),
      L('  return abs(v) < 30 ? 0 : v; }', 'Dead zone: a centred stick never reads exactly 512.'),
      L('void loop() {'),
      L('  Packet p = { axis(A0), axis(A3) };', 'Left stick up/down = throttle, right stick left/right = steering.'),
      L('  radio.write(&p, sizeof(p));', 'Send it.'),
      L('  delay(20);', '50 packets a second.'),
      L('}'),
      L(''),
      L('// ─── car.ino ───'),
      L('#include <RF24.h>'),
      L('struct Packet { int16_t throttle, steer; };', 'Must be identical on both sides.'),
      L('RF24 radio(9, 10);'),
      L('const byte ADDR[6] = "CAR01";'),
      L('const int ENA = 5, IN1 = 2, IN2 = 3, ENB = 6, IN3 = 7, IN4 = 8, LIGHTS = A1;'),
      L('Packet p = {0, 0};'),
      L('unsigned long lastHeard = 0;', 'When the last packet arrived (ms).'),
      L(''),
      L('void side(int en, int a, int b, int speed) {', 'One side of the car: −255 … 255.'),
      L('  speed = constrain(speed, -180, 180);', 'Max 180/255: with the L298N\'s 1.8 V loss the motors see about 5 V.'),
      L('  digitalWrite(a, speed > 0); digitalWrite(b, speed < 0); analogWrite(en, abs(speed));'),
      L('}'),
      L('void setup() {'),
      L('  radio.begin(); radio.openReadingPipe(0, ADDR);'),
      L('  radio.setPALevel(RF24_PA_LOW); radio.startListening();', 'LOW is plenty for receiving and saves power.'),
      L('  for (int pin : {ENA, IN1, IN2, ENB, IN3, IN4, LIGHTS}) pinMode(pin, OUTPUT);'),
      L('  digitalWrite(LIGHTS, HIGH);', 'Headlights on.'),
      L('}'),
      L('void loop() {'),
      L('  if (radio.available()) { radio.read(&p, sizeof(p)); lastHeard = millis(); }', 'New packet? Keep it and note the time.'),
      L('  if (millis() - lastHeard > 250) p = {0, 0};', 'FAILSAFE: nothing for 250 ms → stop.'),
      L('  int t = p.throttle / 2, s = p.steer / 3;', 'Scale stick values to motor speeds.'),
      L('  side(ENA, IN1, IN2, t + s);', 'Left wheels.'),
      L('  side(ENB, IN3, IN4, t - s);', 'Right wheels: turning = one side faster than the other.'),
      L('}'),
    ],
  },
  checks: () => [
    { level: 'ok', title: 'Headlight resistor: 220 Ω', detail: 'LED current is safe for the LED (max 20 mA) and for the Nano pin (max 20 mA recommended). Two LEDs on one pin = 18 mA total, just inside.', math: 'I = (5 V − 3.0 V) ÷ 220 Ω = 9.1 mA per LED' },
    { level: 'warn', title: 'L298N wastes voltage', detail: 'Its bipolar transistors drop about 1.8 V at 1 A, which turns into heat in the big heat sink. Motors get ≈ 5.6 V from a 7.4 V battery.', math: 'P ≈ 1.8 V × 1 A = 1.8 W of heat at full load' },
    { level: 'ok', title: 'Radio power is separate', detail: 'Each nRF24 runs from its own AMS1117 3.3 V regulator with a 10 µF capacitor, not the Nano\'s weak 3.3 V pin.', math: 'PA radio peak 115 mA ≫ Nano 3V3 pin ≈ 50 mA' },
  ],
  breaks: [
    { title: 'Radio works on the desk, fails on the car', see: 'Car stutters or stops randomly.', why: 'Motor noise and current spikes upset the radio\'s 3.3 V.', fix: '10 µF capacitor on the radio pins, separate 3.3 V regulator, twist motor wires.' },
    { title: 'Car runs away when out of range', see: 'Keeps driving after the link drops.', why: 'No failsafe: it keeps the last command.', fix: 'The 250 ms "lastHeard" check in the code.' },
    { title: 'One side runs backwards', see: 'Car spins instead of driving straight.', why: 'Motor wires swapped on that side.', fix: 'Swap OUT1/OUT2 (or OUT3/OUT4).' },
    { title: 'Nano resets when accelerating', see: 'Headlights blink, car hesitates.', why: 'Motor start current sags the battery below what the 78M05 needs.', fix: 'Charged cells; a 470 µF capacitor on the L298N 12V input.' },
  ],
};
