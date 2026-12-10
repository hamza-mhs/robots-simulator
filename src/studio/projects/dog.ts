import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { batt18650x2, buck, esp32, hcsr04, horn, mpu6050, pca9685, rocker, servo, standoff, ubec } from '../../models/components';
import { box, mat, mesh } from '../../models/kit';
import { FILAMENT, PETG, legLinkG } from '../../models/printed';
import { actions } from './actions';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

const L1 = 50, L2 = 55, HIP_X = 48, HIP_Y = 17, STAND_H = 86;
const LEGS = [
  { id: 'FL', sx: 1, s: -1, name: 'front-left' },
  { id: 'FR', sx: 1, s: 1, name: 'front-right' },
  { id: 'RL', sx: -1, s: -1, name: 'rear-left' },
  { id: 'RR', sx: -1, s: 1, name: 'rear-right' },
] as const;
const CH: Record<string, [number, number]> = { FL: [0, 1], FR: [2, 3], RL: [4, 5], RR: [6, 7] };

/** 2-link IK in the leg plane. fx forward, fy up (negative = below the hip). Front knees bend back, rear knees forward. */
function ik(fx: number, fy: number, front: boolean): [number, number] {
  const d2 = fx * fx + fy * fy;
  const c = Math.max(-1, Math.min(1, (d2 - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
  const k = Math.acos(c) * (front ? 1 : -1);
  const phi = Math.atan2(fx, -fy);
  return [phi - Math.atan2(L2 * Math.sin(k), L1 + L2 * Math.cos(k)), k];
}

function buildDog() {
  const A = new Asm();
  const body = new THREE.Group(); A.root.add(body);
  const P = PETG(FILAMENT.body), O = PETG(FILAMENT.leg);
  A.add(body, 'chassis', box(146, 3, 64, P, [0, 1.5, 0], 2), 1, [0, -40, 0], 'chassis');
  ([[-66, -26], [66, -26], [-66, 26], [66, 26]] as const).forEach(([x, z], k) => { const s = standoff(28); s.position.set(x, 3, z); A.add(body, 'standoff28', s, 1, [0, 20, 0], 'post.' + k); });
  const thighs: THREE.Group[] = [], shins: THREE.Group[] = [];
  for (const g of LEGS) {
    const sh = servo('MG90S'); sh.position.set(g.sx * HIP_X, HIP_Y, g.s * 30); orient(sh, [-g.sx, 0, 0], [0, 0, g.s]);
    A.add(body, 'mg90s', sh, 2, [0, 0, g.s * 40], `servo.${g.id}.shoulder`);
    const th = new THREE.Group(); th.position.set(g.sx * HIP_X, HIP_Y, g.s * 40); body.add(th); thighs.push(th);
    const h1 = horn(16); orient(h1, [0, -1, 0], [0, 0, g.s]); h1.position.z = -g.s * 2.6; A.add(th, 'horn', h1, 3, [0, 0, g.s * 30], `horn.${g.id}.shoulder`);
    A.add(th, 'thigh', mesh(legLinkG(L1, 7, 6.5, 4), O), 3, [0, 0, g.s * 50], `thigh.${g.id}`);
    const kn = servo('MG90S'); kn.position.set(0, -L1, g.s * 2); orient(kn, [0, 1, 0], [0, 0, -g.s]);
    A.add(th, 'mg90s', kn, 4, [0, 0, g.s * 60], `servo.${g.id}.knee`);
    const sn = new THREE.Group(); sn.position.set(0, -L1, -g.s * 5); th.add(sn); shins.push(sn);
    const h2 = horn(16); orient(h2, [0, -1, 0], [0, 0, -g.s]); A.add(sn, 'horn', h2, 4, [0, 0, -g.s * 20], `horn.${g.id}.knee`);
    A.add(sn, 'shin', (() => { const m = mesh(legLinkG(L2 - 3, 6.5, 4.5, 4), O); m.position.z = -g.s * 4; return m; })(), 4, [0, -20, -g.s * 30], `shin.${g.id}`);
    const ft = new THREE.Mesh(new THREE.SphereGeometry(5.5, 20, 14), mat(0x1c1c1e, { rough: 0.95 })); ft.castShadow = true; ft.position.set(0, -L2, -g.s * 4);
    A.add(sn, 'foot', ft, 4, [0, -40, -g.s * 30], `foot.${g.id}`);
  }
  // power
  const bt = batt18650x2(); bt.position.set(0, -22, 0); A.add(body, 'batt18650x2', bt, 5, [0, -80, 0], 'batt');
  const ub = ubec('UBEC 6V 3A'); ub.position.set(-6, 7.5, -12); A.add(body, 'ubec', ub, 5, [0, 0, -90], 'ubec');
  const bk = buck(); bk.position.set(4, 3, 14); A.add(body, 'buck', bk, 5, [0, 0, 90], 'buck');
  const rk = rocker(); orient(rk, [0, 0, 1], [-1, 0, 0]); rk.position.set(-73, 17, 0); A.add(body, 'rocker', rk, 5, [-60, 0, 0], 'rocker');
  // lid + electronics
  A.add(body, 'lid', box(146, 3, 64, P, [0, 32.5, 0], 2), 6, [0, 60, 0], 'lid');
  const pc = pca9685('0x40'); pc.position.set(-40, 34 + 5, 0); A.add(body, 'pca9685', pc, 6, [0, 90, 0], 'pca');
  const es = esp32(); es.position.set(12, 34 + 8.5, 0); A.add(body, 'esp32', es, 7, [0, 110, 0], 'esp32');
  const im = mpu6050(); im.position.set(52, 34 + 6, 0); A.add(body, 'mpu6050', im, 7, [0, 90, 0], 'mpu');
  A.add(body, 'head', box(4, 30, 52, P, [70, 34 + 15, 0], 1.5), 8, [60, 0, 0], 'head');
  const so = hcsr04(); so.rotation.z = -Math.PI / 2; so.position.set(72, 34 + 16, 0); A.add(body, 'hcsr04', so, 8, [90, 0, 0], 'sonar');

  const standY = STAND_H - HIP_Y + 5.5 + 0.5;
  body.position.y = standY;
  let explodeNow = 0;
  const pose = (fx: number[], fy: number[], k = 0) => {
    LEGS.forEach((g, i) => {
      const [a, b] = ik(fx[i], fy[i], g.sx > 0);
      thighs[i].rotation.z = a * (1 - k); shins[i].rotation.z = b * (1 - k);
    });
  };
  const stand = () => pose([0, 0, 0, 0], [-STAND_H, -STAND_H, -STAND_H, -STAND_H], explodeNow);
  stand();
  return { A, body, standY, pose, stand, setExplode: (t: number) => { explodeNow = t; body.position.y = standY; stand(); } };
}

export const dog: ProjectDef = {
  id: 'robot-dog', name: '8-servo robot dog', tagline: 'Four legs with a shoulder and a knee each. It trots like a real dog: diagonal legs move together.',
  category: 'Walking robots', level: 'Intermediate', time: '2 weekends', brain: 'ESP32', sensors: ['Ultrasonic distance', 'IMU (tilt)'],
  honest: 'The simulator moves the legs perfectly. A real 8-servo dog with hobby servos wobbles more, slips on smooth floors, and needs careful trimming of every joint before it walks straight.',
  howItWorks: [
    'Each leg has two joints: a shoulder (swings the leg) and a knee (bends it). That\'s 8 servos.',
    'The ESP32 decides where each foot should be, then works out the two angles that put it there.',
    'Trot: front-left + back-right step together, then front-right + back-left. Two feet are always down.',
    'The tilt sensor notices if it\'s falling over; the sonar stops it before walls.',
  ],
  sequence: [['ESP32', 'Sonar', 'ping'], ['Sonar', 'ESP32', 'distance'], ['ESP32', 'ESP32', 'phase → 4 foot targets → 8 angles'], ['ESP32', 'Servo board', 'I²C: 8 angles'], ['Servo board', 'Servos', 'pulses'], ['ESP32', 'ESP32', '20 ms later, again']],
  build: () => {
    const d = buildDog();
    let x = 0, ph = 0, paw = -9, pawN = 0;
    const acts = actions([{ id: 'sit', label: 'Sit', dur: 3.5 }, { id: 'bow', label: 'Play bow', dur: 3 }, { id: 'look', label: 'Look around', dur: 3.5 }]);
    const run: RunHooks = {
      controls: [
        { id: 'walk', label: 'Trot', kind: 'toggle', value: 1 },
        { id: 'speed', label: 'Speed', kind: 'slider', min: 0.4, max: 1.5, step: 0.1, value: 1 },
        { id: 'paw', label: 'Give a paw', kind: 'button', value: 0 },
        ...acts.controls,
      ],
      rest: () => { acts.reset(); d.body.rotation.set(0, 0, 0); x = 0; ph = 0; d.A.root.position.set(0, 0, 0); d.stand(); },
      frame: ({ t, dt, params }) => {
        if (params.paw !== pawN) { pawN = params.paw; paw = t; }
        const pawing = t - paw < 2.6;
        const a = acts.tick(dt, params);
        const on = params.walk > 0 && !pawing && !a;
        const T = 0.7 / params.speed, stride = 36;
        if (on) ph = (ph + dt / T) % 1;
        const fx: number[] = [], fy: number[] = [];
        LEGS.forEach((_g, i) => {
          const p = (ph + (i === 0 || i === 3 ? 0 : 0.5)) % 1;
          if (!on) { fx.push(pawing && i === 1 ? 0 : -6 * (pawing ? 1 : 0)); fy.push(-STAND_H); return; }
          if (p < 0.5) { fx.push(stride * (0.5 - p * 2) * 0.5); fy.push(-STAND_H); }
          else { const s = (p - 0.5) * 2; fx.push(stride * (s - 0.5) * 0.5); fy.push(-STAND_H + Math.sin(Math.PI * s) * 16); }
        });
        d.body.rotation.set(0, 0, 0);
        if (a) {
          const front = (i: number) => LEGS[i].sx > 0;
          if (a.id === 'sit') LEGS.forEach((_g, i) => { if (!front(i)) fy[i] = -STAND_H + 26 * a.env; else fx[i] = 6 * a.env; });
          if (a.id === 'bow') LEGS.forEach((_g, i) => { if (front(i)) { fy[i] = -STAND_H + 24 * a.env; fx[i] = 14 * a.env; } });
        }
        d.pose(fx, fy);
        if (a?.id === 'sit') d.body.rotation.z = 0.3 * a.env;
        if (a?.id === 'bow') d.body.rotation.z = -0.28 * a.env;
        if (a?.id === 'look') d.body.rotation.y = 0.32 * Math.sin(a.t * 2.4) * a.env;
        if (pawing) {
          const e = t - paw, up = Math.min(1, e / 0.4, (2.6 - e) / 0.4);
          const [a, b] = ik(40 * up, -STAND_H + 55 * up, true);
          const wave = Math.sin(e * 9) * 0.35 * up;
          const legT = d.A.parts.find(p => p.inst === 'thigh.FR')!.obj.parent!, legS = d.A.parts.find(p => p.inst === 'shin.FR')!.obj.parent!;
          legT.rotation.z = a; legS.rotation.z = b + wave;
        }
        if (on) x += dt * (stride / (T / 2)) * 0.5 * 0.9;
        d.A.root.position.x = x;
        d.body.position.y = d.standY + (on ? Math.abs(Math.sin(ph * Math.PI * 2)) * 1.5 : 0);
        if (a) return { status: ({ sit: 'Sitting: back knees fold, front legs stay straight', bow: 'Play bow: front legs fold, tail end up, ready to play', look: 'Looking around: hips twist, feet stay planted' } as Record<string, string>)[a.id], load: 0.6 };
        return { status: pawing ? 'Giving you its right paw' : on ? `Trotting · ≈ ${(stride / T * 0.09).toFixed(1)} cm/s` : 'Standing, holding its weight on 8 servos', load: pawing ? 0.6 : on ? params.speed : 0.4 };
      },
    };
    return { asm: d.A, camera: [230, 170, 280], target: [0, 70, 0], run, setExplode: d.setExplode };
  },
  parts: {
    mg90s: { vin: [4.8, 6], peakAmps: 0.35, name: 'MG90S servo', cat: 'motor', qty: 8, what: 'A small motor that goes to the angle you tell it and holds it.', why: 'Each shoulder and knee needs exact angles. Metal gears survive the bumps.', without: 'That leg goes floppy and the dog sags.', spot: 'Shoulders inside the body, knees on the thighs.', specs: [['Voltage', '4.8–6 V'], ['Strength', '2.2 kg·cm at 6 V']], amps: 0.01, runAmps: 0.2, rail: 'servo' },
    horn: { name: 'Servo horn', cat: 'hardware', qty: 8, what: 'Plastic arm on the servo shaft.', why: 'The leg parts screw onto it.', without: 'The servo turns, the leg doesn\'t.' },
    thigh: { name: 'Thigh', cat: 'printed', qty: 4, what: 'Printed upper leg, 50 mm between joints.', why: 'Its length must match L1 in the code.', without: 'No leg.', printed: { material: 'PETG', infill: '40%', time: '25 m each' } },
    shin: { name: 'Shin', cat: 'printed', qty: 4, what: 'Printed lower leg, 55 mm to the foot.', why: 'Its length must match L2 in the code.', without: 'No leg.', printed: { material: 'PETG', infill: '40%', time: '25 m each' } },
    foot: { name: 'Rubber foot', cat: 'printed', qty: 4, what: 'Soft round toe.', why: 'Grip, and softer landings.', without: 'Slips on smooth floors.', printed: { material: 'TPU', infill: '100%', time: '6 m each' } },
    chassis: { name: 'Body base', cat: 'printed', what: 'Printed bottom plate.', why: 'Holds the four shoulder servos and the battery.', without: 'Nothing to build on.', printed: { material: 'PETG', infill: '30%', time: '1 h 40 m' } },
    lid: { name: 'Body lid', cat: 'printed', what: 'Printed top plate.', why: 'Traps the servos and carries the electronics.', without: 'Shoulder servos wobble loose.', printed: { material: 'PETG', infill: '30%', time: '1 h 30 m' } },
    head: { name: 'Head plate', cat: 'printed', what: 'Printed upright plate.', why: 'Holds the sonar "eyes" facing forward.', without: 'Sensor looks at the sky.', printed: { material: 'PETG', infill: '30%', time: '20 m' } },
    standoff28: { name: 'Brass post 28 mm', cat: 'hardware', qty: 4, what: 'Metal spacer.', why: 'Sets the body height to fit the servos.', without: 'Floppy body.' },
    pca9685: { logic: 3.3, tol5: true, name: 'PCA9685 servo board', cat: 'brain', what: 'Makes steady pulses for up to 16 servos.', why: 'The ESP32 sends 8 angles over 2 wires; the board does the timing.', without: 'Jittery legs and 8 pins used up.', specs: [['Address', '0x40'], ['Servo power', '6 V on V+']], amps: 0.006, rail: '3v3' },
    esp32: { logic: 3.3, pinMaxmA: 20, name: 'ESP32 DevKit', cat: 'brain', what: 'A small computer with Wi-Fi.', why: 'Fast enough to work out 8 joint angles 50 times a second.', without: 'Nothing decides where the feet go.', specs: [['Logic', '3.3 V'], ['Power in', '5 V on VIN']], amps: 0.06, rail: 'logic' },
    mpu6050: { logic: 3.3, name: 'MPU-6050 tilt sensor', cat: 'sensor', what: 'Feels gravity and turning, like your inner ear.', why: 'Lets the dog notice it\'s tipping and stop.', without: 'It keeps walking while falling over.', specs: [['Address', '0x68']], amps: 0.004, rail: '3v3' },
    hcsr04: { logic: 5, outs: ['ECHO'], vin: [4.5, 5.5], name: 'HC-SR04 ultrasonic sensor', cat: 'sensor', what: 'Clicks and listens for the echo, like a bat.', why: 'Stops the dog before it walks into a wall.', without: 'Bonk.', specs: [['Range', '2–400 cm'], ['Echo', '5 V: needs a divider for the ESP32']], amps: 0.015, rail: 'logic' },
    batt18650x2: { name: '2 × 18650 cells', cat: 'power', what: 'Two rechargeable cells in series: 7.4 V.', why: 'Lots of energy for their weight, and easy to swap.', without: 'No power.', spot: 'Under the belly, low, so the dog doesn\'t tip.', specs: [['Voltage', '7.4 V (8.4 full)'], ['Capacity', '~2500 mAh']] },
    ubec: { name: 'UBEC 6 V regulator', cat: 'power', what: 'Turns battery voltage into a steady 6 V.', why: 'Servos max out at 6 V.', without: 'Over-volted servos.', specs: [['Out', '6 V, 3 A']] },
    buck: { name: 'Buck converter (5 V)', cat: 'power', what: 'Makes a clean 5 V.', why: 'A separate supply for the brain so servo spikes don\'t reset it.', without: 'Random resets when legs push.', specs: [['Out', '5 V (set with the knob)']] },
    rocker: { name: 'Power switch', cat: 'power', what: 'On/off switch.', why: 'Cuts battery + so everything is off.', without: 'Unplugging every time.' },
  },
  nameOf: inst => {
    const m = inst.match(/^(servo|horn|thigh|shin|foot)\.(\w\w)(?:\.(\w+))?$/); if (!m) return null;
    const leg = LEGS.find(g => g.id === m[2])!.name;
    return m[1] === 'servo' || m[1] === 'horn' ? `${leg} ${m[3]} ${m[1]}` : `${leg} ${m[1]}`;
  },
  rails: [
    { id: 'batt', name: 'Battery (2 × 18650)', volts: 7.4, capA: 10, from: '', kind: 'battery', cells: 2, mAh: 2500 },
    { id: 'servo', name: 'Servo power (UBEC)', volts: 6, capA: 3, from: 'batt', kind: 'ubec', peakA: 5, vinMax: 25 },
    { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 },
  ],
  wires: [
    { awg: 20, id: 'b-sw', from: 'batt.+', to: 'rocker.1', color: 'red', carries: 'Battery + (7.4 V)', why: 'The switch is on the + side so OFF means off.', amps: 2, volts: 7.4 },
    { awg: 20, id: 'sw-u', from: 'rocker.2', to: 'ubec.IN+', color: 'red', carries: '7.4 V to the servo regulator', why: 'UBEC makes 6 V for the servos.', amps: 1.9, volts: 7.4 },
    { id: 'sw-b', from: 'rocker.2', to: 'buck.IN+', color: 'red', carries: '7.4 V to the logic regulator', why: 'A separate 5 V just for the brain.', amps: 0.1, volts: 7.4 },
    { id: 'g-u', from: 'batt.-', to: 'ubec.IN-', color: 'black', carries: 'Ground', why: 'The way back to the battery.', volts: 0 },
    { id: 'g-b', from: 'batt.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'The way back to the battery.', volts: 0 },
    { awg: 20, id: 'u-p', from: 'ubec.OUT+', to: 'pca.T+', color: 'red', carries: '6 V servo power', why: 'All 8 servos drink from this. Never through the ESP32.', avoid: 'Don\'t power servos from the ESP32 or the 5 V buck.', amps: 1.6, volts: 6 },
    { id: 'u-g', from: 'ubec.OUT-', to: 'pca.T-', color: 'black', carries: 'Servo ground', why: 'Return path for servo current.', volts: 0 },
    { id: 'b-vin', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V for the ESP32', why: 'VIN feeds its own 3.3 V regulator.', avoid: 'Set the buck to 5.0 V with a meter first.', volts: 5, amps: 0.08 },
    { id: 'b-gnd', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'e-v', from: 'esp32.3V3', to: 'pca.VCC_2', color: 'orange', carries: '3.3 V logic for the servo board', why: 'Powers the chip, not the servos.', avoid: 'VCC is not V+.', volts: 3.3 },
    { id: 'e-g', from: 'esp32.GND2', to: 'pca.GND_2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'sda', from: 'esp32.D21', to: 'pca.SDA_2', color: 'blue', carries: 'I²C data', why: 'Angles travel on this wire.', volts: 3.3 },
    { id: 'scl', from: 'esp32.D22', to: 'pca.SCL_2', color: 'yellow', carries: 'I²C clock', why: 'Ticks the bits along.', volts: 3.3 },
    { id: 'i-v', from: 'pca.VCC', to: 'mpu.VCC', color: 'orange', carries: '3.3 V for the IMU', why: 'Passed through the board\'s second header.', volts: 3.3 },
    { id: 'i-g', from: 'pca.GND', to: 'mpu.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-sda', from: 'pca.SDA', to: 'mpu.SDA', color: 'blue', carries: 'I²C data', why: 'Same bus, address 0x68.', volts: 3.3 },
    { id: 'i-scl', from: 'pca.SCL', to: 'mpu.SCL', color: 'yellow', carries: 'I²C clock', why: 'Same clock.', volts: 3.3 },
    { id: 's-v', from: 'buck.OUT+', to: 'sonar.VCC', color: 'red', carries: '5 V for the sonar', why: '5 V part.', volts: 5, amps: 0.015 },
    { id: 's-g', from: 'buck.OUT-', to: 'sonar.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 's-t', from: 'esp32.D18', to: 'sonar.TRIG', color: 'green', carries: 'Trigger', why: '"Ping now."', volts: 3.3 },
    { id: 's-e', from: 'sonar.ECHO', to: 'esp32.D19', color: 'white', carries: 'Echo (through a 1k/2k divider)', divider: true, why: 'Pulse length = round-trip time.', avoid: 'ECHO is 5 V. Divide it down before the 3.3 V pin.', volts: 3.3 },
    ...LEGS.flatMap(g => (['shoulder', 'knee'] as const).map((j, k) => ({
      id: `sv-${g.id}-${j}`, from: `servo.${g.id}.${j}.plug`, to: `pca.CH${CH[g.id][k]}`, color: 'orange' as const,
      carries: `${g.name} ${j}: signal + 6 V + ground`, why: `Channel ${CH[g.id][k]} in the code's CH table.`, avoid: 'Brown wire to the board edge (GND).', amps: 0.2, volts: 6,
    }))),
  ] as WireDef[],
  steps: [
    { title: 'Body base', say: 'A printed base plate and four brass posts.', why: 'The posts are exactly as tall as a servo is wide, so the lid will clamp them.', add: ['chassis', 'standoff28'] },
    { title: 'Shoulder servos', say: 'One servo in each corner, shaft pointing out sideways.', why: 'Shoulders swing each leg forward and back.', careful: 'Cables toward the middle.', add: ['servo.*.shoulder'] },
    { title: 'Thighs', say: 'A horn on each shoulder shaft, then a thigh bolted to it.', why: 'The thigh turns with the shoulder.', careful: 'Centre each servo (90°) before fitting the horn, thigh pointing straight down.', add: ['horn.*.shoulder', 'thigh'] },
    { title: 'Knees, shins and feet', say: 'A knee servo on each thigh, a horn, a shin and a rubber foot.', why: 'The knee bends the leg: that\'s how the dog lifts its feet.', add: ['servo.*.knee', 'horn.*.knee', 'shin', 'foot'] },
    { title: 'Battery and regulators', say: 'Battery under the belly. Its + goes through the switch to two regulators: 6 V for servos, 5 V for the brain.', why: 'Servos are noisy. The brain gets its own clean supply.', careful: 'Set the buck to 5.0 V with a meter before connecting anything.', add: ['batt', 'ubec', 'buck', 'rocker'], wires: ['b-sw', 'sw-u', 'sw-b', 'g-u', 'g-b'] },
    { title: 'Lid and servo board', say: 'The lid goes on, the servo board on top, fed with 6 V by the UBEC.', why: 'One board drives all 8 servos.', add: ['lid', 'pca'], wires: ['u-p', 'u-g'] },
    { title: 'Brain and tilt sensor', say: 'ESP32 and IMU on the lid. 5 V into the ESP32, then the I²C bus to the servo board and on to the IMU.', why: 'Two wires (SDA, SCL) talk to both boards.', careful: 'SDA to SDA, SCL to SCL; VCC is 3.3 V logic, not servo power.', add: ['esp32', 'mpu'], wires: ['b-vin', 'b-gnd', 'e-v', 'e-g', 'sda', 'scl', 'i-v', 'i-g', 'i-sda', 'i-scl'], code: [[3, 3], [31, 33]] },
    { title: 'Eyes', say: 'The sonar on its head plate: 5 V, ground, trigger and echo.', why: 'It stops the dog before walls.', careful: 'Divide the 5 V echo down for the 3.3 V ESP32 pin.', add: ['head', 'sonar'], wires: ['s-v', 's-g', 's-t', 's-e'], code: [[34, 34]] },
    { title: 'Plug in the 8 servos', say: 'Each servo into its channel: front-left 0–1, front-right 2–3, rear-left 4–5, rear-right 6–7.', why: 'Must match the CH table in the code.', careful: 'Brown wire to the board edge.', wires: LEGS.flatMap(g => [`sv-${g.id}-shoulder`, `sv-${g.id}-knee`]), code: [[5, 6], [11, 13]] },
    { title: 'Stand up', say: 'Switch on and upload. All four feet go straight under the shoulders.', why: 'Feet under hips = the weight goes down the legs, not into the servos.', power: true, code: [[15, 22], [41, 41]] },
    { title: 'Trot', say: 'Diagonal pairs step together: front-left with rear-right, then the other two.', why: 'Two feet always on the ground, so it\'s stable enough at walking speed.', power: true, code: [[24, 30], [37, 42]] },
  ],
  code: {
    file: 'robot_dog.ino', lines: [
      L('#include <Wire.h>'),
      L('#include <Adafruit_PWMServoDriver.h>'),
      L('Adafruit_PWMServoDriver pwm(0x40);', 'The servo board at address 0x40.'),
      L('const float L1 = 50, L2 = 55;', 'Thigh and shin lengths in mm. Must match the printed parts.'),
      L('const uint8_t CH[4][2] = {{0,1},{2,3},{4,5},{6,7}};', 'FL, FR, RL, RR: shoulder and knee channels.'),
      L('const int8_t DIR[4][2] = {{1,1},{-1,-1},{1,-1},{-1,1}};', 'Mirrored servos turn the other way.'),
      L('int16_t TRIM[4][2] = {0};', 'Small corrections so every joint is exactly centred.'),
      L('float H = 86, stride = 36, lift = 16, phase = 0;', 'Standing height, step length, foot lift (mm).'),
      L('bool trotting = false;'),
      L(''),
      L('void writeJoint(int leg, int j, float rad) {', 'Angle → pulse.'),
      L('  float us = 1500 + TRIM[leg][j] + DIR[leg][j] * degrees(rad) * 11.1;', '1500 µs = centre.'),
      L('  pwm.writeMicroseconds(CH[leg][j], us);'),
      L('}'),
      L('void footAt(int leg, float x, float y) {', '"Put this foot here" → shoulder and knee angles.'),
      L('  float c = (x*x + y*y - L1*L1 - L2*L2) / (2*L1*L2);', 'Law of cosines.'),
      L('  float knee = acos(constrain(c, -1, 1));'),
      L('  if (leg >= 2) knee = -knee;', 'Back knees bend the other way, like a real dog.'),
      L('  float shoulder = atan2(x, -y) - atan2(L2*sin(knee), L1 + L2*cos(knee));'),
      L('  writeJoint(leg, 0, shoulder);'),
      L('  writeJoint(leg, 1, knee);'),
      L('}'),
      L(''),
      L('void trotStep() {', 'Diagonal pairs: legs 0+3, then 1+2.'),
      L('  for (int leg = 0; leg < 4; leg++) {'),
      L('    float p = fmod(phase + (leg == 0 || leg == 3 ? 0 : 0.5), 1);'),
      L('    if (p < 0.5) footAt(leg, stride * (0.25 - p), -H);', 'Foot down, pushing back.'),
      L('    else footAt(leg, stride * (p - 0.75), -H + sin(PI * (p - 0.5) * 2) * lift);', 'Foot up, swinging forward.'),
      L('  }'),
      L('}'),
      L('void setup() {'),
      L('  Wire.begin(21, 22);', 'I²C on the blue and yellow wires.'),
      L('  pwm.begin(); pwm.setPWMFreq(50);', '50 pulses a second for servos.'),
      L('  pinMode(18, OUTPUT); pinMode(19, INPUT);', 'Sonar TRIG and ECHO.'),
      L('  Serial.begin(115200);', 'Send t to trot, s to stop.'),
      L('}'),
      L('void loop() {'),
      L('  if (Serial.available()) trotting = Serial.read() == \'t\';'),
      L('  if (trotting) phase = fmod(phase + 0.02 / 0.7, 1);', 'One full cycle every 0.7 s.'),
      L('  if (trotting) trotStep();'),
      L('  else for (int leg = 0; leg < 4; leg++) footAt(leg, 0, -H);', 'Stand: every foot straight under its shoulder.'),
      L('  delay(20);', '50 updates a second.'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'One servo trimmed wrong', see: 'It walks in a circle.', why: 'One leg steps shorter than the others.', fix: 'Stand it on a flat table and adjust TRIM until all feet touch evenly.' },
    { title: 'Weak supply', see: 'Legs collapse when it trots.', why: 'Four legs pushing at once can pull 2+ A; the voltage sags.', fix: 'Charged cells, a 3 A+ UBEC.' },
    { title: 'Brain on servo power', see: 'Resets mid-step.', why: 'Servo spikes brown out the ESP32.', fix: 'Separate 5 V buck for the brain.' },
    { title: 'Slippery floor', see: 'Feet slide, it barely moves.', why: 'Hard plastic feet on a smooth floor.', fix: 'TPU feet, or a rug.' },
  ],
};
