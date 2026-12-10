import * as THREE from 'three';
import { Asm } from '../../models/assembly';
import { a4988, buck, esp32, lipo3s, mpu6050, nema17, rocker } from '../../models/components';
import { capacitor, carrier, rehome, screwMesh, socketMesh } from '../../models/mount';
import { mergeGeometries } from '../../models/merge';
import { C, box, circleHole, cyl, group, mat, mesh } from '../../models/kit';
import { FILAMENT, PETG, boxG, exXZ, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L } from './util';

const R = 45; // wheel radius (mm)
const D1 = 25, D2 = 75, D3 = 125; // deck heights above the axle

function bigWheel() {
  const g = group('bwheel', mesh(new THREE.TorusGeometry(R - 5, 5.5, 14, 48), mat(C.rubber, { rough: 0.95 })));
  const hub = cyl(R - 9, 8, PETG(FILAMENT.leg), [0, 0, 0], 48); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let k = 0; k < 5; k++) { const s = box(5, R * 1.3, 9, PETG(0xe56a10), [0, 0, 0]); s.rotation.z = (k * Math.PI) / 5; g.add(s); }
  const cap = cyl(7, 12, mat(C.silver, { metal: 0.85, rough: 0.3 }), [0, 0, 0], 20); cap.rotation.x = Math.PI / 2; g.add(cap);
  return g;
}

export const balancer: ProjectDef = {
  id: 'balancer', name: 'Self-balancing robot', tagline: 'Two wheels, no kickstand. It feels itself tipping and drives the wheels under its own weight, hundreds of times a second.',
  category: 'Balancing', level: 'Advanced', time: '2 weekends', brain: 'ESP32', sensors: ['IMU (tilt + turn rate)'],
  honest: 'The wobble here comes from a simple model. A real one needs patient tuning of three numbers (Kp, Ki, Kd); the first tries fall over a lot, so test with a hand ready to catch it.',
  howItWorks: [
    'It\'s like balancing a broom on your hand: if it leans forward, you move your hand forward under it.',
    'The motion sensor measures the lean angle 200 times a second.',
    'Leaning forward → wheels roll forward. Leaning more, or faster → roll harder (that\'s the PID controller).',
    'Stepper motors are used because they move exactly as far as they\'re told, with no slipping or guessing.',
  ],
  sequence: [['ESP32', 'IMU', 'I²C: read (every 5 ms)'], ['IMU', 'ESP32', 'lean angle + spin rate'], ['ESP32', 'ESP32', 'PID → wheel speed'], ['ESP32', 'Drivers', 'STEP pulses + DIR'], ['Drivers', 'Steppers', 'coil currents from the battery']],
  build: () => {
    const A = new Asm();
    const AX = R + 0.5; // axle height: tyre outer radius
    const body = new THREE.Group(); body.position.y = AX; A.root.add(body);
    const P = PETG(FILAMENT.body), O = PETG(FILAMENT.leg);
    const tg = (geos: THREE.BufferGeometry[], m: THREE.Material) => new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), m);
    const RODS: [number, number][] = [[-28, -35], [28, -35], [-28, 35], [28, 35]];
    const plateWithHoles = (x: number, z: number, y0: number, t: number, extra: (s: THREE.Shape) => void = () => {}) => { const s = new THREE.Shape(); s.moveTo(-x, -z); s.lineTo(x, -z); s.lineTo(x, z); s.lineTo(-x, z); s.closePath(); RODS.forEach(([rx, rz]) => s.holes.push(circleHole(rx, rz, 2.7))); extra(s); return exXZ(s, t, y0, 0); };
    // ── motor cradle: a bottom plate and two face plates; each stepper bolts to its face plate with four M3 screws
    const MB = -21.15, FZ = 45;
    const face = (z0: number) => { const s = new THREE.Shape(); s.moveTo(-23, MB - 5); s.lineTo(23, MB - 5); s.lineTo(23, 23); s.lineTo(-23, 23); s.closePath(); s.holes.push(circleHole(0, 0, 11.5)); const g = new THREE.ExtrudeGeometry(s, { depth: 5, bevelEnabled: false }); g.translate(0, 0, z0); return g; };
    A.add(body, 'motorMount', tg([plateWithHoles(33, FZ + 5, MB - 5, 5), face(FZ), face(-FZ - 5)], O), 1, [0, -40, 0], 'mount');
    const mR = nema17(); mR.position.z = FZ; (mR.children[3] as THREE.Mesh).userData.noPhys = true; A.add(body, 'nema17', mR, 2, [0, 0, 60], 'motorR');
    const mL = nema17(); mL.rotation.y = Math.PI; mL.position.z = -FZ; (mL.children[3] as THREE.Mesh).userData.noPhys = true; A.add(body, 'nema17', mL, 2, [0, 0, -60], 'motorL');
    for (const s of [1, -1]) [[-15.5, -15.5], [15.5, -15.5], [-15.5, 15.5], [15.5, 15.5]].forEach(([dx, dy], k) => { const sc = screwMesh(8, 'M3'); sc.rotation.x = s * Math.PI / 2; sc.position.set(dx, dy, s * (FZ + 5)); A.add(body, 'm3screw', sc, 2, [0, 0, s * 40], `motor${s > 0 ? 'R' : 'L'}.screw${k}`); });
    const wheels = [bigWheel(), bigWheel()];
    wheels[0].position.set(0, AX, FZ + 5 + 0.5 + 6); wheels[1].position.set(0, AX, -(FZ + 5 + 0.5 + 6));
    A.add(A.root, 'wheel', wheels[0], 3, [0, 0, 60], 'wheelR'); A.add(A.root, 'wheel', wheels[1], 3, [0, 0, -60], 'wheelL');
    // ── tower: four M5 threaded rods through the cradle and three decks, each deck sitting on nuts
    const DT = 3, TOP = D3 + DT;
    const nut = (y: number, x: number, z: number, nm: string, st: number) => { const n = cyl(4.6, 4, mat(0x9aa0a6, { metal: 0.85, rough: 0.3 }), [x, y + 2, z], 6); A.add(body, 'rodNut', n, st, [0, 20, 0], nm); };
    RODS.forEach(([x, z], k) => {
      A.add(body, 'rod', cyl(2.5, TOP + 8 - (MB - 9), mat(C.silver, { metal: 0.85, rough: 0.35 }), [x, (TOP + 8 + MB - 9) / 2, z], 12), 4, [0, 0, 0], 'rod.' + k);
      nut(MB - 9, x, z, `rod.${k}.nutB`, 4); nut(D1 - 4, x, z, `rod.${k}.nut1`, 4); nut(D2 - 4, x, z, `rod.${k}.nut2`, 6); nut(D3 - 4, x, z, `rod.${k}.nut3`, 7); nut(TOP, x, z, `rod.${k}.nutT`, 7);
    });
    A.add(body, 'deck', new THREE.Mesh(plateWithHoles(35, 48, D1, DT), P), 4, [0, 40, 0], 'deck1');
    A.add(body, 'deck', new THREE.Mesh(plateWithHoles(35, 48, D2, DT), P), 6, [0, 60, 0], 'deck2');
    A.add(body, 'deck', new THREE.Mesh(plateWithHoles(35, 48, D3, DT, s => { s.holes.push(rotRectHole(-26, 0, 13.6, 19.6, 0), rotRectHole(18, 0, 2.6, 14.6, 0), rotRectHole(-18, 0, 2.6, 14.6, 0)); }), P), 7, [0, 80, 0], 'deck3');
    // ── deck 1: both A4988s in sockets on one perfboard, 100 µF right at VMOT; buck on foam tape
    const dR = a4988(); dR.position.set(-8, 0, 11); A.add(body, 'a4988', dR, 5, [0, 40, 20], 'drvR');
    const cr = carrier(A, body, dR, D1 + DT, 5, { size: [60.96, 45.72], offset: [-8, 11], stand: 5, under: DT, ex: [0, 30, 0], name: 'drvR', rows: [{ n: 8, x: 0, z: -6.35 }, { n: 8, x: 0, z: 6.35 }, { n: 8, x: 0, z: -28.35 }, { n: 8, x: 0, z: -15.65 }] });
    const dL = a4988(); dL.position.set(-8, dR.position.y, -11); A.add(body, 'a4988', dL, 5, [0, 40, -20], 'drvL');
    const cap = capacitor(100, 25); A.add(cr.group, 'cap100', cr.place(cap, 18, 0), 5, [0, 30, 0], 'cap');
    const bk = buck(); bk.position.set(0, D1 + DT + 1, 37); A.add(body, 'buck', bk, 5, [20, 30, 30], 'buck');
    A.add(body, 'foamTape', box(20, 1, 15, mat(0x3a3a3a, { rough: 0.95 }), [0, D1 + DT + 0.5, 37]), 5, [20, 30, 30], 'buck.tape');
    // ── deck 2: ESP32 and the IMU in sockets on one perfboard
    const es = esp32(); es.rotation.y = Math.PI / 2; es.position.set(0, 0, -6); A.add(body, 'esp32', es, 6, [0, 50, 0], 'esp32');
    const ec = carrier(A, body, es, D2 + DT, 6, { size: [93.98, 40.64], offset: [6, 0], stand: 5, under: DT, ex: [0, 40, 0], name: 'esp32' });
    const im = mpu6050(); A.add(ec.group, 'mpu6050', ec.place(im, -35, -6.5), 6, [0, 40, 20], 'mpu'); im.position.y = 1.6 + 8.5; rehome(A, im);
    A.add(ec.group, 'socket', ec.place(socketMesh(8), -35, 0), 6, [0, 30, 0], 'mpu.socket');
    // ── deck 3: battery under a strap through two slots; rocker switch in its cut-out
    const lp = lipo3s(); lp.rotation.y = Math.PI / 2; lp.position.set(0, TOP + 12.5, 0); A.add(body, 'lipo3s', lp, 7, [0, 60, 0], 'lipo');
    A.add(body, 'strap', tg([boxG(-19, 19, TOP + 25, TOP + 26.5, -7, 7), boxG(17, 18.3, D3 - 1.5, TOP + 25, -7, 7), boxG(-18.3, -17, D3 - 1.5, TOP + 25, -7, 7), boxG(-19, 19, D3 - 1.5, D3, -7, 7)], mat(0x111111, { rough: 0.9 })), 7, [0, 80, 0], 'strap');
    const rk = rocker(); rk.rotation.y = Math.PI / 2; rk.position.set(-26, TOP, 0); A.add(body, 'rocker', rk, 7, [20, 60, 30], 'rocker');

    // ── run model: inverted pendulum with a PD controller and a slow position loop
    let th = 0, w = 0, v = 0, x = 0, pushN = 0, fallen = 0;
    const g = 9.81, h = 0.11;
    const pose = () => { body.rotation.z = -th; A.root.position.x = x * 1000; for (const wh of wheels) wh.rotation.z = -(x * 1000) / AX; };
    const run: RunHooks = {
      controls: [
        { id: 'push', label: 'Give it a push', kind: 'button', value: 0 },
        { id: 'kp', label: 'Kp (lean → push)', kind: 'slider', min: 4, max: 40, step: 1, value: 22 },
        { id: 'kd', label: 'Kd (calm the wobble)', kind: 'slider', min: 0, max: 6, step: 0.2, value: 2.2 },
      ],
      rest: () => { th = w = v = x = 0; fallen = 0; pose(); },
      frame: ({ dt, params }) => {
        if (params.push !== pushN) { pushN = params.push; w += 2.6; }
        const n = Math.max(1, Math.round(dt / 0.002)), sdt = dt / n;
        for (let i = 0; i < n; i++) {
          if (fallen) break;
          const target = -0.08 * v - 0.05 * x;
          let u = params.kp * (th - target) + params.kd * w + (Math.random() - 0.5) * 0.4; // wheel accel (m/s²)
          u = Math.max(-25, Math.min(25, u));
          const a = (g * Math.sin(th) - u * Math.cos(th)) / h;
          w += a * sdt; th += w * sdt; v += u * sdt; x += v * sdt;
          if (Math.abs(th) > 0.6) fallen = 1;
        }
        if (fallen) { fallen += dt; th += Math.sign(th) * dt * 2; th = Math.max(-1.25, Math.min(1.25, th)); if (fallen > 2.2) { th = w = v = 0; fallen = 0; } }
        pose();
        const deg = th * 57.3;
        return { status: fallen ? 'Fell over! Kp too low, or Kd too high. Standing it back up…' : `Balancing · leaning ${deg.toFixed(1)}° · wheels ${(v * 100).toFixed(0)} cm/s`, load: Math.min(1, 0.4 + Math.abs(v) * 2) };
      },
    };
    return { asm: A, camera: [260, 200, 300], target: [0, 90, 0], run, setExplode: () => { th = w = 0; pose(); } };
  },
  parts: {
    nema17: { peakAmps: 1.2, name: 'NEMA 17 stepper motor', cat: 'motor', qty: 2, what: 'A motor that turns in tiny exact steps: 200 per turn (3200 with micro-stepping).', why: 'It goes exactly as far as it\'s told, instantly, with lots of turning force at low speed. Perfect for balancing.', without: 'A wheel that doesn\'t respond: it falls.', specs: [['Steps', '200 / turn'], ['Current', '~1 A per coil (set on the driver)']], amps: 0.2, runAmps: 0.6, rail: 'batt' },
    a4988: { logic: 3.3, tol5: true, name: 'A4988 stepper driver', cat: 'power', qty: 2, what: 'A little board that powers the motor coils in the right order.', why: 'The ESP32 sends "step" pulses; the driver does the heavy current.', without: 'The ESP32 pins would burn trying to drive a motor.', spot: 'In sockets, so a dead one is easy to swap.', specs: [['Motor power', '8–35 V'], ['Logic', '3.3–5 V']], amps: 0.005, rail: '3v3' },
    lipo3s: { name: '3S LiPo battery', cat: 'power', what: 'A rechargeable battery, 11.1 V.', why: 'Steppers get faster and stronger with more voltage.', without: 'No power.', spot: 'On top! A high, heavy top makes it tip slower, which is easier to balance (try a tall vs short broom).', specs: [['Voltage', '11.1 V (12.6 full)'], ['Capacity', '2200 mAh']] },
    mpu6050: { logic: 3.3, name: 'MPU-6050 motion sensor', cat: 'sensor', what: 'Measures gravity (which way is down) and spin (how fast it\'s tipping).', why: 'The whole robot is built around this number: the lean angle.', without: 'It has no idea it\'s falling.', spot: 'Fixed firmly to the frame. Wobbly mounting = wobbly readings.', specs: [['Address', '0x68'], ['Read', '200 times a second']], amps: 0.004, rail: '3v3' },
    esp32: { logic: 3.3, pinMaxmA: 20, name: 'ESP32 DevKit', cat: 'brain', what: 'A small fast computer.', why: 'Reads the sensor, does the PID maths and sends step pulses, 200 times a second.', without: 'Nothing decides.', amps: 0.06, rail: 'logic' },
    buck: { name: 'Buck converter (5 V)', cat: 'power', what: 'Turns 11.1 V into a clean 5 V.', why: 'The ESP32 can\'t take 11 V.', without: 'Smoke.', specs: [['Out', '5 V (set with the knob first!)']] },
    cap100: { name: '100 µF capacitor', cat: 'power', what: 'A small fast energy store.', why: 'A4988 boards can be killed by voltage spikes on motor power. This absorbs them.', without: 'Drivers die mysteriously.', spot: 'Right at the drivers\' VMOT pins.' },
    rocker: { name: 'Power switch', cat: 'power', what: 'On/off.', why: 'Cuts the battery.', without: 'Unplugging every time.' },
    wheel: { name: 'Wheel (90 mm)', cat: 'printed', qty: 2, what: 'Printed hub with a rubber tyre.', why: 'Big wheels = more distance per step = faster catches.', without: 'No balancing.', printed: { material: 'PETG + TPU tyre', infill: '30%', time: '1 h 30 m each' } },
    motorMount: { name: 'Motor cradle', cat: 'printed', what: 'Bottom plate and two face plates; each stepper bolts to a face plate with four M3 screws.', why: 'Holds both motors back to back, shafts exactly in line.', without: 'Motors flop.', printed: { material: 'PETG', infill: '50%', time: '1 h' } },
    deck: { name: 'Deck', cat: 'printed', qty: 3, what: 'Printed shelf with four rod holes.', why: 'Three levels: drivers, brain, battery.', without: 'Nowhere to put things.', printed: { material: 'PETG', infill: '25%', time: '1 h each' } },
    rod: { name: 'M5 threaded rod', cat: 'hardware', qty: 4, what: 'Long metal rods.', why: 'Stiff tower; deck heights adjustable with nuts.', without: 'Bendy tower, wobbly sensor.' },
    rodNut: { name: 'M5 nuts', cat: 'hardware', qty: 20, what: 'Nuts on the threaded rods.', why: 'Each deck sits on four nuts: turn them to level it.', without: 'Decks slide down the rods.' },
    strap: { name: 'Battery strap', cat: 'hardware', what: 'Velcro strap through two slots in the top deck.', why: 'Keeps the battery on when it falls (it will).', without: 'Flying battery.' },
  },
  nameOf: inst => ({ motorL: 'Left stepper', motorR: 'Right stepper', drvL: 'Left driver', drvR: 'Right driver', wheelL: 'Left wheel', wheelR: 'Right wheel', deck1: 'Driver deck', deck2: 'Brain deck', deck3: 'Battery deck' } as Record<string, string>)[inst] ?? null,
  rails: [
    { id: 'batt', name: 'Battery (3S LiPo)', volts: 11.1, capA: 40, from: '', kind: 'battery', cells: 3, mAh: 2200 },
    { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 },
  ],
  wires: [
    { awg: 20, id: 'b-sw', from: 'lipo.+', to: 'rocker.1', color: 'red', carries: 'Battery + (11.1 V)', why: 'Switch on the + side.', avoid: 'Never short + and −.', amps: 1.4, volts: 11.1 },
    { id: 'sw-r', from: 'rocker.2', to: 'drvR.VMOT', color: 'red', carries: 'Motor power, right driver', why: 'The motor\'s energy comes straight from the battery.', amps: 0.6, volts: 11.1 },
    { id: 'sw-l', from: 'rocker.2', to: 'drvL.VMOT', color: 'red', carries: 'Motor power, left driver', why: 'Same for the left.', amps: 0.6, volts: 11.1 },
    { id: 'cap+', from: 'cap.+', to: 'drvR.VMOT', color: 'red', carries: 'Capacitor across motor power', why: 'Eats voltage spikes that kill A4988s.', avoid: 'Long leg (+) to VMOT.', volts: 11.1 },
    { id: 'g-r', from: 'lipo.-', to: 'drvR.GNDM', color: 'black', carries: 'Motor ground', why: 'Return path for motor current.', volts: 0 },
    { id: 'g-l', from: 'lipo.-', to: 'drvL.GNDM', color: 'black', carries: 'Motor ground', why: 'Return path.', volts: 0 },
    { id: 'sw-bk', from: 'rocker.2', to: 'buck.IN+', color: 'red', carries: '11.1 V into the 5 V regulator', why: 'The buck brings it down for the ESP32.', volts: 11.1, amps: 0.05 },
    { id: 'g-bk', from: 'lipo.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'bk-v', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V for the ESP32', why: 'VIN takes 5 V.', avoid: 'Set the buck to 5 V before connecting: it might come set to 11 V.', volts: 5, amps: 0.08 },
    { id: 'bk-g', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'l-vdd', from: 'esp32.3V3', to: 'drvL.VDD', color: 'orange', carries: 'Logic power, left driver', why: 'The A4988 chip runs on 3.3 V from the ESP32.', volts: 3.3 },
    { id: 'r-vdd', from: 'esp32.3V3', to: 'drvR.VDD', color: 'orange', carries: 'Logic power, right driver', why: 'Same.', volts: 3.3 },
    { id: 'l-g', from: 'esp32.GND2', to: 'drvL.GND', color: 'black', carries: 'Logic ground', why: 'Shared ground.', volts: 0 },
    { id: 'r-g', from: 'esp32.GND2', to: 'drvR.GND', color: 'black', carries: 'Logic ground', why: 'Shared ground.', volts: 0 },
    { id: 'l-st', from: 'esp32.D25', to: 'drvL.STEP', color: 'green', carries: 'Left STEP pulses', why: 'Each pulse = one tiny step.', volts: 3.3 },
    { id: 'l-dr', from: 'esp32.D26', to: 'drvL.DIR', color: 'white', carries: 'Left direction', why: 'HIGH = forward, LOW = back.', volts: 3.3 },
    { id: 'r-st', from: 'esp32.D32', to: 'drvR.STEP', color: 'green', carries: 'Right STEP pulses', why: 'Each pulse = one tiny step.', volts: 3.3 },
    { id: 'r-dr', from: 'esp32.D33', to: 'drvR.DIR', color: 'white', carries: 'Right direction', why: 'The right motor faces the other way, so the code flips this.', volts: 3.3 },
    { id: 'l-sl', from: 'drvL.SLP', to: 'drvL.RST', color: 'grey', carries: 'Wake-up link', why: 'SLP and RST joined keeps the driver awake.', avoid: 'Forget this and the motor never moves.', volts: 3.3 },
    { id: 'r-sl', from: 'drvR.SLP', to: 'drvR.RST', color: 'grey', carries: 'Wake-up link', why: 'Same on the right.', volts: 3.3 },
    { id: 'm-l', from: 'motorL.plug', to: 'drvL.1A', color: 'blue', carries: 'Left motor (4 wires: 1A 1B 2A 2B)', why: 'Two coils, two wires each.', avoid: 'Never unplug a motor while powered: it kills the driver.', amps: 0.6, volts: 11.1 },
    { id: 'm-r', from: 'motorR.plug', to: 'drvR.1A', color: 'blue', carries: 'Right motor (4 wires)', why: 'Two coils, two wires each.', amps: 0.6, volts: 11.1 },
    { id: 'i-v', from: 'mpu.VCC', to: 'esp32.3V3', color: 'orange', carries: '3.3 V for the sensor', why: 'Same 3.3 V as the ESP32.', volts: 3.3 },
    { id: 'i-g', from: 'mpu.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-d', from: 'mpu.SDA', to: 'esp32.D21', color: 'blue', carries: 'I²C data', why: 'Angle and spin readings.', volts: 3.3 },
    { id: 'i-c', from: 'mpu.SCL', to: 'esp32.D22', color: 'yellow', carries: 'I²C clock', why: 'Ticks the bits along.', volts: 3.3 },
  ],
  steps: [
    { title: 'Motor mount', say: 'A printed block that will hold both motors back to back.', why: 'The axle is the pivot the whole robot balances on.', add: ['mount'] },
    { title: 'Two steppers', say: 'One stepper each side, shafts pointing out.', why: 'Steppers move exactly as commanded: no slipping, no guessing.', add: ['motorL', 'motorR'] },
    { title: 'Wheels', say: 'Big wheels push onto the D-shaped shafts.', why: 'Big wheels cover more ground per step, so it catches itself faster.', add: ['wheelL', 'wheelR'] },
    { title: 'The tower', say: 'Four rods up from the mount, and the first deck.', why: 'A stiff frame keeps the sensor steady.', add: ['rod', 'deck1'] },
    { title: 'Drivers and power', say: 'Two A4988 drivers in sockets, a capacitor and a 5 V buck. Battery power to the drivers and buck.', why: 'Motors take battery voltage through the drivers; the brain gets 5 V.', careful: 'Set each driver\'s current limit (small screw) and the buck voltage before connecting motors and ESP32.', add: ['drvL', 'drvR', 'cap', 'buck'], wires: ['sw-r', 'sw-l', 'cap+', 'g-r', 'g-l', 'sw-bk', 'g-bk', 'l-sl', 'r-sl', 'm-l', 'm-r'] },
    { title: 'Brain and sensor', say: 'ESP32 and MPU-6050 on the middle deck. Logic power, STEP and DIR to each driver, I²C to the sensor.', why: 'The sensor tells the angle; the ESP32 turns it into step pulses.', careful: 'Mount the MPU firmly and flat: every wobble is noise in the angle.', add: ['deck2', 'esp32', 'mpu'], wires: ['bk-v', 'bk-g', 'l-vdd', 'r-vdd', 'l-g', 'r-g', 'l-st', 'l-dr', 'r-st', 'r-dr', 'i-v', 'i-g', 'i-d', 'i-c'], code: [[1, 8], [23, 29]] },
    { title: 'Battery on top', say: 'The LiPo goes on the top deck with a strap, plus the power switch.', why: 'Heavy on top tips more slowly, which gives the controller time to react.', add: ['deck3', 'lipo', 'strap', 'rocker'], wires: ['b-sw'] },
    { title: 'Balance!', say: 'Hold it upright, switch on, let go gently.', why: 'Lean → wheels roll under the lean. 200 corrections a second.', careful: 'Start with Kd = 0 and raise Kp until it oscillates, then add Kd to calm it.', power: true, code: [[10, 20], [31, 39]] },
  ],
  code: {
    file: 'balancer.ino', lines: [
      L('#include <Wire.h>'),
      L('#include <MPU6050_light.h>', 'Simple library that gives the tilt angle directly.'),
      L('#include <AccelStepper.h>', 'Makes smooth step pulses at any speed.'),
      L('MPU6050 mpu(Wire);'),
      L('AccelStepper left(AccelStepper::DRIVER, 25, 26);', 'STEP on 25, DIR on 26.'),
      L('AccelStepper right(AccelStepper::DRIVER, 32, 33);', 'STEP on 32, DIR on 33.'),
      L('float Kp = 22, Ki = 0.5, Kd = 2.2;', 'The three tuning numbers. Try the sliders in "Run it".'),
      L('float setpoint = 0, integral = 0, last = 0;', 'setpoint = the angle that counts as "upright".'),
      L(''),
      L('float pid(float angle, float dt) {', 'PID: how hard to drive the wheels.'),
      L('  float err = angle - setpoint;', 'How far we\'re leaning.'),
      L('  integral = constrain(integral + err * dt, -50, 50);', 'I: fixes a small, steady lean (e.g. battery not centred).'),
      L('  float deriv = (err - last) / dt; last = err;', 'D: how fast the lean is changing.'),
      L('  return Kp * err + Ki * integral + Kd * deriv;', 'P + I + D.'),
      L('}'),
      L(''),
      L('void drive(float speed) {', 'Speed in steps per second.'),
      L('  left.setSpeed(speed);'),
      L('  right.setSpeed(-speed);', 'Right motor faces the other way.'),
      L('}'),
      L('unsigned long t0;'),
      L(''),
      L('void setup() {'),
      L('  Wire.begin(21, 22);'),
      L('  mpu.begin();'),
      L('  mpu.calcOffsets();', 'Keep it still and upright for a second while it calibrates.'),
      L('  left.setMaxSpeed(4000); right.setMaxSpeed(4000);'),
      L('  t0 = micros();'),
      L('}'),
      L(''),
      L('void loop() {'),
      L('  if (micros() - t0 >= 5000) {', 'Every 5 ms = 200 times a second.'),
      L('    float dt = (micros() - t0) / 1e6; t0 = micros();'),
      L('    mpu.update();'),
      L('    float angle = mpu.getAngleY();', 'Lean angle in degrees (axis depends on how the sensor is mounted).'),
      L('    drive(abs(angle) > 35 ? 0 : pid(angle, dt) * 40);', 'Fallen over? Stop the wheels.'),
      L('  }'),
      L('  left.runSpeed(); right.runSpeed();', 'Called as often as possible: makes the actual step pulses.'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'Kp too low', see: 'Falls over slowly, wheels lazy.', why: 'The correction is too weak for gravity.', fix: 'Raise Kp until it starts to oscillate.' },
    { title: 'Kp too high, no Kd', see: 'Shakes faster and faster, then falls.', why: 'It over-corrects every time.', fix: 'Add Kd to damp it (try the sliders).' },
    { title: 'Drives off in one direction', see: 'Balances but creeps away.', why: 'The "upright" angle isn\'t quite right.', fix: 'Adjust setpoint, add a little Ki.' },
    { title: 'Dead driver', see: 'One motor stops, smells hot.', why: 'Voltage spike, or a motor unplugged while powered.', fix: 'The 100 µF capacitor, and only unplug when off.' },
    { title: 'Missed steps', see: 'Wheel stutters with a buzz.', why: 'Asking for more speed than the motor can do.', fix: 'Lower max speed, higher battery voltage, correct current limit.' },
  ],
};
