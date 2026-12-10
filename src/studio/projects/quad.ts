import * as THREE from 'three';
import { Asm } from '../../models/assembly';
import { brushless, elrsRx, esc4in1, flightController, gpsModule, lipo4s, propeller, quadFrame, quadTop } from '../../models/parts2';
import { electrolytic } from '../../models/detail';
import { box, cyl, group, mat, pins } from '../../models/kit';
import { FILAMENT, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L } from './util';

const M = 77.8; // motor position (mm) on each axis
const MOTORS = [{ id: 'm1', x: -M, z: M, name: 'rear-right', dir: 1 }, { id: 'm2', x: M, z: M, name: 'front-right', dir: -1 }, { id: 'm3', x: -M, z: -M, name: 'rear-left', dir: -1 }, { id: 'm4', x: M, z: -M, name: 'front-left', dir: 1 }];

export const quad: ProjectDef = {
  id: 'quadcopter', name: '5-inch quadcopter', tagline: 'A real FPV-style drone: four brushless motors, a flight controller that corrects itself 8 000 times a second, GPS and a radio link.',
  category: 'Flying', level: 'Advanced', time: '2 weekends + practice', brain: 'F405 flight controller (Betaflight)', sensors: ['Gyro + accelerometer', 'GPS + compass', 'Radio receiver (ExpressLRS)'],
  honest: 'Nobody writes a flight controller from scratch for a first drone: the F405 runs Betaflight, open-source firmware you configure, not program. The simulator flies a smooth path; a real 5" quad is fast, loud and can cut you: props go on last, and only outdoors, away from people. Check your local drone rules before flying.',
  howItWorks: [
    'The battery feeds a 4-in-1 ESC: four little motor drivers that turn battery DC into the three-phase pulses brushless motors need.',
    'The flight controller reads its gyro 8 000 times a second. If the drone starts to tip, it tells the ESC to speed up the motors on the low side.',
    'Your radio sends stick positions to the receiver; the flight controller mixes them with its own corrections.',
    'Props spin in opposite directions on neighbouring corners, so the twisting forces cancel out and the drone doesn\'t spin like a top.',
  ],
  sequence: [['Gyro', 'FC', 'tilt rates (8 kHz)'], ['Receiver', 'FC', 'sticks: throttle, roll, pitch, yaw (CRSF)'], ['FC', 'FC', 'PID: error → correction per motor'], ['FC', 'ESC', 'DShot600: 4 motor speeds (digital)'], ['ESC', 'Motors', 'three-phase power from the battery'], ['GPS', 'FC', 'position + heading (10 Hz)']],
  build: () => {
    const A = new Asm();
    // the quad rests on four rubber feet under the arms (the motor screw heads stay off the floor)
    const Q = new THREE.Group(); Q.position.y = 6; A.root.add(Q);
    for (const [k, [sx, sz]] of ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).entries()) A.add(Q, 'rubberFoot', cyl(4, 6, mat(0x111111, { rough: 0.95 }), [sx * 44, -3, sz * 44], 16), 1, [0, -30, 0], 'frame.foot' + k);
    const fr = quadFrame(); A.add(Q, 'frame', fr, 1, [0, -40, 0], 'frame');
    const mots: THREE.Group[] = [], props: THREE.Group[] = [];
    for (const m of MOTORS) {
      const mo = brushless(); mo.position.set(m.x, 4, m.z); mo.rotation.y = Math.atan2(-m.x, -m.z); A.add(Q, 'brushless', mo, 2, [0, 40, 0], m.id); mots.push(mo);
      for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; const s = cyl(1.5, 6, mat(0x2b2d31, { metal: 0.7, rough: 0.35 }), [m.x + Math.cos(a) * 9.5, -1.5, m.z + Math.sin(a) * 9.5], 10); A.add(Q, 'm3x6', s, 2, [0, -20, 0], `screw.${m.id}.${k}`); }
      const pr = propeller(m.dir > 0 ? 0xff5a1f : 0x2fa8ff); pr.position.set(m.x, 32, m.z); A.add(Q, 'prop', pr, 9, [0, 60, 0], 'prop.' + m.id); props.push(pr);
    }
    for (const [x, z] of [[-15.25, -15.25], [15.25, -15.25], [-15.25, 15.25], [15.25, 15.25]] as const) A.add(Q, 'standoff', cyl(2.5, 30, mat(0x7a2fd1, { metal: 0.7, rough: 0.3 }), [x, 19, z], 6), 3, [0, 0, 0]);
    const esc = esc4in1(); esc.position.y = 9; A.add(Q, 'esc4in1', esc, 4, [0, 50, 0], 'esc');
    const cap = pins(group('cap', electrolytic(5, 13, [0, 0, 0], 0x16181b, '1000µF 35V')), { '+': [-1.8, 13, 0], '-': [1.8, 13, 0] }); cap.rotation.set(0, -Math.PI / 4, Math.PI / 2); cap.position.set(-30, 9, 30); A.add(Q, 'lowEsrCap', cap, 4, [0, 30, 30], 'cap');
    const fc = flightController(); fc.position.y = 19; A.add(Q, 'flightController', fc, 6, [0, 70, 0], 'fc');
    const rx = elrsRx(); rx.rotation.set(Math.PI, Math.PI / 2, 0); rx.position.set(-38, 33, 0); A.add(Q, 'foamTape', box(20, 1, 11, mat(0x3a3a3a, { rough: 0.95 }), [-38, 33.5, 0]), 7, [-40, 30, 0], 'rx.tape'); A.add(Q, 'elrsRx', rx, 7, [-40, 30, 0], 'rx');
    const top = quadTop(); top.rotation.y = Math.PI / 2; top.position.y = 34; A.add(Q, 'topPlate', top, 8, [0, 60, 0], 'top');
    const mast = group('mast', cyl(3, 26, PETG(FILAMENT.leg), [0, 13, 0], 12), box(28, 3, 28, PETG(FILAMENT.leg), [0, 27, 0], 1)); mast.position.set(-58, 36.5, 0); A.add(Q, 'gpsMast', mast, 8, [-30, 30, 0], 'mast');
    const gps = gpsModule(); gps.position.set(-58, 36.5 + 28.5, 0); A.add(Q, 'gps', gps, 8, [-30, 60, 0], 'gps');
    const cam = group('fpvcam', box(19, 19, 19, mat(0x1a1a1c, { rough: 0.5 }), [0, 0, 0], 2), cyl(7, 8, mat(0x0d0d0d, { rough: 0.2 }), [11, 0, 0], 24), cyl(5, 0.4, mat(0x223a7a, { rough: 0.05, metal: 0.5 }), [15.2, 0, 0], 24));
    (cam.children[1] as THREE.Mesh).rotation.z = Math.PI / 2; (cam.children[2] as THREE.Mesh).rotation.z = Math.PI / 2; cam.rotation.z = 0.45; cam.position.set(34, 22, 0);
    A.add(Q, 'fpvCam', cam, 8, [40, 0, 0], 'cam');
    const bat = lipo4s(); bat.position.set(-4, 36.5 + 17, 0); A.add(Q, 'lipo4s', bat, 10, [0, 70, 0], 'lipo');
    A.add(Q, 'strap', box(20, 2, 40, mat(0x111111, { rough: 0.9 }), [-4, 36.5 + 35, 0]), 10, [0, 80, 0], 'strap');
    let flying = 0, t0 = 0;
    const p0 = new THREE.Vector3(), vel = new THREE.Vector3();
    const run: RunHooks = {
      controls: [{ id: 'fly', label: 'Fly', kind: 'toggle', value: 1 }, { id: 'path', label: 'Figure-8 (off = hover)', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Speed', kind: 'slider', min: 0.3, max: 1.5, step: 0.1, value: 0.8 }],
      rest: () => { A.root.position.set(0, 0, 0); A.root.rotation.set(0, 0, 0); props.forEach(p => { p.userData.disc.visible = false; p.rotation.y = 0; }); flying = 0; },
      frame: ({ t, dt, params }) => {
        const on = params.fly > 0;
        flying = Math.max(0, Math.min(1, flying + (on ? dt : -dt) * 0.6));
        if (on && flying < 0.02) t0 = t;
        const s = (t - t0) * 0.35 * params.speed, h = flying * 420;
        const tgt = params.path ? new THREE.Vector3(Math.sin(s) * 700, h + Math.sin(s * 2) * 40, Math.sin(s * 2) * 380) : new THREE.Vector3(0, h + Math.sin(t * 1.3) * 6, 0);
        vel.copy(tgt).sub(p0).divideScalar(Math.max(dt, 1e-3)); p0.copy(tgt);
        A.root.position.copy(tgt);
        A.root.rotation.set(THREE.MathUtils.clamp(vel.z * 0.0006, -0.35, 0.35), 0, THREE.MathUtils.clamp(-vel.x * 0.0006, -0.35, 0.35));
        const spin = flying > 0.02 || on;
        mots.forEach((m, i) => { (m.userData.bell as THREE.Object3D).rotation.y += dt * (spin ? 60 : 0) * MOTORS[i].dir; });
        props.forEach((p, i) => { p.rotation.y += dt * (spin ? 60 : 0) * MOTORS[i].dir; p.userData.disc.visible = spin; p.children.forEach((c, k) => { if (k > 0 && c !== p.userData.disc) c.visible = !spin; }); });
        const throttle = flying < 0.02 ? 0 : 0.38 + Math.min(0.35, vel.length() * 0.0004);
        return { status: !on && flying < 0.02 ? 'Disarmed, motors stopped' : flying < 1 && on ? 'Taking off…' : `${params.path ? 'Flying a figure-8' : 'Hovering'} · throttle ${Math.round(throttle * 100)}% · ≈ ${(throttle * 48).toFixed(0)} A from the battery`, load: throttle / 0.38 };
      },
    };
    return { asm: A, camera: [300, 260, 340], target: [0, 30, 0], run, followY: true };
  },
  parts: {
    frame: { name: '5" carbon frame (220 mm)', cat: 'printed', what: 'Carbon-fibre plates: very stiff and very light.', why: 'Stiffness matters: a bendy frame vibrates, and the gyro reads the vibration as movement.', without: 'Nothing to hold the motors at the right distance.', spot: 'True-X: all four motors the same distance from the middle.', printed: { material: 'Carbon fibre (bought, not printed)', infill: '—', time: '—' } },
    brushless: { name: '2207 1950 KV brushless motor', cat: 'motor', qty: 4, what: 'A motor with magnets in a spinning bell and coils standing still in the middle. No brushes to wear out.', why: 'Light, powerful, and can change speed in a few milliseconds, which is what keeps a drone level.', without: 'One corner drops and the drone flips.', spot: 'One per arm tip, wires toward the middle.', specs: [['Size', '22 mm stator, 7 mm tall'], ['KV', '1950 rpm per volt'], ['Hover', '≈ 4–5 A each'], ['Full throttle', '≈ 30–35 A each']], amps: 0.3, runAmps: 4.5, peakAmps: 30, rail: 'batt', vin: [11, 25.2] },
    prop: { name: '5" tri-blade propeller', cat: 'hardware', qty: 4, what: 'Three angled blades that push air down.', why: 'Two spin clockwise, two counter-clockwise, so the twisting cancels.', without: 'No lift.', spot: 'Fit LAST, after everything is tested.', specs: [['Size', '5 × 4.3 × 3']] },
    esc4in1: { name: '4-in-1 45 A ESC', cat: 'power', what: 'Four motor drivers on one board.', why: 'Brushless motors need their three coils switched in turn, thousands of times a second. The ESC does that.', without: 'Motors can\'t run from a battery directly.', specs: [['Current', '45 A per motor continuous'], ['Protocol', 'DShot600 from the FC'], ['Battery', '3–6S']], amps: 0.05, rail: 'batt', logic: 3.3, tol5: true },
    flightController: { name: 'F405 flight controller', cat: 'brain', what: 'A fast computer with a gyro on board, running Betaflight.', why: 'Corrects the drone\'s tilt thousands of times a second. No human is fast enough.', without: 'It flips the instant it leaves the ground.', spot: 'Dead centre, on soft rubber grommets so motor vibration doesn\'t shake the gyro.', specs: [['CPU', 'STM32F405, 168 MHz'], ['Gyro', 'ICM-42688-P'], ['5 V out', '2 A BEC']], amps: 0.15, rail: 'fc5', logic: 3.3, pinMaxmA: 20 },
    elrsRx: { name: 'ExpressLRS 2.4 GHz receiver', cat: 'sensor', what: 'A tiny radio that hears your transmitter.', why: 'Fast (up to 500 updates a second) and long range.', without: 'No way to control it.', spot: 'At the back, antenna away from carbon (carbon blocks radio).', amps: 0.08, rail: 'fc5', logic: 3.3 },
    gps: { name: 'M10 GPS + compass', cat: 'sensor', what: 'Hears satellites to know where it is; the compass knows which way is north.', why: 'GPS Rescue: if the radio link drops, it flies itself back home.', without: 'A lost link means a lost drone.', spot: 'High on a mast, away from the noisy power wires.', amps: 0.05, rail: 'fc5', logic: 3.3 },
    lipo4s: { name: '4S 1300 mAh LiPo', cat: 'power', what: 'Four lithium cells in series: 14.8 V, able to give 100 A+.', why: 'Drones need huge bursts of current. LiPos are the only light batteries that can.', without: 'No flight.', spot: 'On top, strapped tight, centred so the drone balances.', specs: [['Voltage', '14.0–16.8 V'], ['Burst', '≈ 130 A (100C)']] },
    lowEsrCap: { name: '1000 µF 35 V low-ESR capacitor', cat: 'power', what: 'A fast energy store on the battery pads.', why: 'Motors switching on and off make voltage spikes that can kill an ESC. This soaks them up.', without: 'ESC failures and a noisy FPV picture.', spot: 'Soldered right on the ESC battery pads, legs short.' },
    topPlate: { name: 'Top plate', cat: 'printed', what: 'Carbon top plate.', why: 'Protects the stack and holds the battery.', without: 'Battery sits on the electronics.', printed: { material: 'Carbon fibre', infill: '—', time: '—' } },
    gpsMast: { name: 'GPS mast', cat: 'printed', what: 'Printed post.', why: 'Lifts the GPS above the frame for a clear sky view.', without: 'Weak satellite signal.', printed: { material: 'TPU', infill: '40%', time: '30 m' } },
    fpvCam: { name: 'FPV camera', cat: 'sensor', what: 'A small camera tilted up 25°.', why: 'So you can fly through goggles (needs a video transmitter too).', without: 'Line-of-sight flying only.' },
    standoff: { name: 'M3 × 30 standoffs', cat: 'hardware', qty: 4, what: 'Aluminium posts.', why: 'Hold the top plate over the stack.', without: 'No top plate.' },
    m3x6: { name: 'M3 motor screws', cat: 'hardware', qty: 16, what: 'Short screws.', why: 'Four per motor. Too long and they touch the windings, shorting the motor.', without: 'Motor flies off.' },
    strap: { name: 'Battery strap', cat: 'hardware', what: 'Rubberised strap.', why: 'Battery mustn\'t move in a crash.', without: 'Battery ejects.' },
  },
  nameOf: inst => { const m = MOTORS.find(x => inst === x.id || inst.endsWith('.' + x.id) || inst.startsWith('screw.' + x.id)); if (!m) return null; return inst.startsWith('prop') ? `${m.name} prop (${m.dir > 0 ? 'clockwise' : 'counter-clockwise'})` : inst.startsWith('screw') ? `${m.name} motor screw` : `${m.name} motor (${m.id.toUpperCase()})`; },
  rails: [
    { id: 'batt', name: 'Battery (4S LiPo)', volts: 14.8, capA: 65, peakA: 130, from: '', kind: 'battery', cells: 4, mAh: 1300 },
    { id: 'fc5', name: 'FC 5 V (on-board BEC)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 30 },
  ],
  wires: [
    { id: 'b+', from: 'lipo.+', to: 'esc.BAT+', color: 'red', carries: 'Battery + (14.8 V, up to 100 A)', why: 'All the drone\'s power goes through these two wires.', avoid: 'Solder joints must be big and shiny: a bad joint gets hot at 50 A.', amps: 18, volts: 14.8, awg: 12 },
    { id: 'b-', from: 'lipo.-', to: 'esc.BAT-', color: 'black', carries: 'Battery −', why: 'Return path.', volts: 0, amps: 18, awg: 12 },
    { id: 'c+', from: 'cap.+', to: 'esc.BAT+', color: 'red', carries: 'Capacitor +', why: 'Right at the pads, to catch spikes.', avoid: 'Stripe = −. Backwards, it explodes.', volts: 14.8 },
    { id: 'c-', from: 'cap.-', to: 'esc.BAT-', color: 'black', carries: 'Capacitor −', why: 'Other leg.', volts: 0 },
    ...MOTORS.map((m, i) => ({ id: 'mot' + i, from: `${m.id}.plug`, to: `esc.M${i + 1}`, color: 'black' as const, carries: `${m.name} motor: 3 phase wires`, why: 'Order doesn\'t matter: swapping any two wires reverses the motor (or flip it in software).', amps: 4.5, volts: 14.8, awg: 20 })),
    { id: 'ribbon', from: 'esc.FC', to: 'fc.ESC', color: 'grey', carries: '8-wire harness: 4 DShot signals, battery voltage, current, ground', why: 'One plug carries the motor commands down and the battery readings up.', volts: 3.3 },
    { id: 'rx5', from: 'rx.5V', to: 'fc.5V', color: 'red', carries: '5 V for the receiver', why: 'From the FC\'s regulator.', volts: 5, amps: 0.08 },
    { id: 'rxg', from: 'rx.GND', to: 'fc.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'rxt', from: 'rx.TX', to: 'fc.RX2', color: 'yellow', carries: 'Stick data (serial, receiver → FC)', why: 'TX always goes to RX: one talks, the other listens.', avoid: 'TX to TX and nothing works.', volts: 3.3 },
    { id: 'rxr', from: 'rx.RX', to: 'fc.TX2', color: 'white', carries: 'Telemetry (FC → receiver → your radio)', why: 'Battery voltage shows on your radio\'s screen.', volts: 3.3 },
    { id: 'g5', from: 'gps.5V', to: 'fc.4V5', color: 'red', carries: '5 V for the GPS (also on USB)', why: 'This pad is powered even on USB, so you can set GPS up at your desk.', volts: 5, amps: 0.05 },
    { id: 'gg', from: 'gps.GND', to: 'fc.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'gt', from: 'gps.TX', to: 'fc.RX6', color: 'yellow', carries: 'GPS position (serial)', why: 'Ten position fixes a second.', volts: 3.3 },
    { id: 'gr', from: 'gps.RX', to: 'fc.TX6', color: 'white', carries: 'GPS setup commands', why: 'Betaflight configures the GPS at start-up.', volts: 3.3 },
    { id: 'gsda', from: 'gps.SDA', to: 'fc.SDA', color: 'blue', carries: 'Compass I²C data', why: 'Heading for GPS Rescue.', volts: 3.3 },
    { id: 'gscl', from: 'gps.SCL', to: 'fc.SCL', color: 'green', carries: 'Compass I²C clock', why: 'Same bus.', volts: 3.3 },
  ],
  steps: [
    { chapter: 'Frame', title: 'Bottom plate and arms', say: 'The carbon bottom plate with four arms in an X.', why: 'Carbon is stiff and light. Stiff = less vibration for the gyro to mistake for movement.', careful: 'Sand the edges: carbon dust is nasty and sharp edges cut wires.', add: ['frame'] },
    { chapter: 'Motors', title: 'First motor', say: 'Front-right motor on its arm pad, wires pointing to the middle.', why: 'Wires toward the centre are shorter and stay away from the props.', add: ['m2'], from: { m2: [0, 40, 0] } },
    { chapter: 'Motors', title: 'Four M3 screws from underneath', say: 'Four short screws up through the arm into the motor base.', why: 'Too-long screws touch the coils and short the motor. Check: at most 1.5 mm past the arm.', add: ['screw.m2.*'], spin: ['screw.m2.*'], from: Object.fromEntries([0, 1, 2, 3].map(k => [`screw.m2.${k}`, [0, -20, 0]])) },
    { chapter: 'Motors', title: 'The other three motors', say: 'Same again on the other arms.', why: 'Same motor on every corner; the spin direction is set later in software.', add: ['m1', 'm3', 'm4', 'm3x6'], spin: ['m3x6'] },
    { chapter: 'Stack', title: 'Standoffs and grommets', say: 'Four 30 mm posts at the centre; soft rubber grommets go on them.', why: 'Grommets stop motor vibration reaching the gyro.', add: ['standoff'] },
    { chapter: 'Stack', title: '4-in-1 ESC', say: 'The ESC goes on first, arrow pointing forward.', why: 'It\'s the heavy-current board, so it sits at the bottom near the motor wires.', add: ['esc'] },
    { chapter: 'Stack', title: 'Battery lead and capacitor', say: 'Solder the XT60 lead (12 AWG) and the 1000 µF capacitor to the ESC battery pads.', why: 'The capacitor kills voltage spikes from the motors switching.', careful: 'Red to +, stripe of the capacitor to −. Check twice: reverse polarity destroys the ESC instantly.', add: ['cap'], wires: ['c+', 'c-'] },
    { chapter: 'Stack', title: 'Motor wires', say: 'Cut each motor\'s three wires to length and solder them to the ESC corner pads.', why: 'Short wires = less weight and less to snag.', careful: 'Tin the pads first; don\'t bridge two pads with solder.', wires: MOTORS.map((_, i) => 'mot' + i) },
    { chapter: 'Stack', title: 'Flight controller', say: 'The FC goes on top of the ESC, linked by the 8-wire harness.', why: 'The harness carries motor commands down and battery readings up.', careful: 'FC arrow forward too, or every correction goes the wrong way.', add: ['fc'], wires: ['ribbon'] },
    { chapter: 'Radio & GPS', title: 'Receiver', say: 'ExpressLRS receiver at the back: 5 V, ground, TX to RX2, RX to TX2.', why: 'TX crosses to RX: one side talks, the other listens.', add: ['rx'], wires: ['rx5', 'rxg', 'rxt', 'rxr'], code: [[7, 8]] },
    { chapter: 'Radio & GPS', title: 'Top plate, camera and GPS mast', say: 'Top plate on, FPV camera at the front, GPS on its mast at the back.', why: 'GPS needs a clear view of the sky, away from noisy power wires.', add: ['top', 'mast', 'gps', 'cam'], wires: ['g5', 'gg', 'gt', 'gr', 'gsda', 'gscl'], code: [[10, 13]] },
    { chapter: 'Set up', title: 'Configure Betaflight (props OFF)', say: 'Plug the FC into USB and open Betaflight Configurator. Set the receiver, motor protocol, arm switch and GPS Rescue.', why: 'You don\'t write flight code; you set up a proven flight controller.', careful: 'Props stay OFF for everything on this bench.', power: true, code: [[1, 5], [14, 20]] },
    { chapter: 'Set up', title: 'Check motor order and direction', say: 'In the Motors tab, spin each motor slowly. M1 should be rear-right, and props-in direction should match the picture.', why: 'Wrong order = instant flip on take-off.', careful: 'Battery on, PROPS OFF.', power: true, code: [[4, 5]] },
    { chapter: 'Fly', title: 'Props on', say: 'Orange (clockwise) and blue (counter-clockwise) props: front-right and rear-left spin one way, the other two the other way.', why: 'Opposite spins cancel the twist.', careful: 'Only now. Tighten the prop nuts.', add: ['prop'], power: true },
    { chapter: 'Fly', title: 'Battery and first hover', say: 'Strap the battery on, step back 5 m, arm, and lift gently into a low hover.', why: 'Start low and slow: a crash from 50 cm is cheap.', careful: 'Outdoors, nobody nearby. Disarm the moment something looks wrong.', add: ['lipo', 'strap'], wires: ['b+', 'b-'], power: true },
  ],
  code: {
    file: 'betaflight_cli.txt', lines: [
      L('# Betaflight CLI: type these into the CLI tab', 'Settings, not a program. "save" stores them on the FC.'),
      L('set motor_pwm_protocol = DSHOT600', 'Digital motor commands: 600 kbit/s, no calibration needed.'),
      L('set dshot_bidir = ON', 'ESCs report motor rpm back, for smoother filtering.'),
      L('resource list', 'Shows which pad is which. Check M1–M4 match your wiring.'),
      L('set yaw_motors_reversed = OFF', '"Props in": the default spin layout.'),
      L(''),
      L('serial 1 64 115200 57600 0 115200', 'UART2 (id 1) = serial receiver (function 64).'),
      L('set serialrx_provider = CRSF', 'ExpressLRS speaks the CRSF protocol.'),
      L(''),
      L('serial 5 2 115200 57600 0 115200', 'UART6 (id 5) = GPS (function 2).'),
      L('feature GPS'),
      L('set gps_provider = UBLOX'),
      L('set gps_rescue_min_sats = 8', 'Won\'t trust a rescue with fewer than 8 satellites.'),
      L('aux 0 0 0 1700 2100 0 0', 'ARM on switch AUX1, top position.'),
      L('aux 1 1 1 900 1300 0 0', 'ANGLE (self-levelling) mode on AUX2, low position: easier for a first flight.'),
      L('aux 2 46 2 1700 2100 0 0', 'GPS RESCUE on AUX3 (mode 46).'),
      L('set small_angle = 25', 'Refuses to arm if tilted more than 25°.'),
      L('set vbat_warning_cell_voltage = 350', 'Warn at 3.5 V per cell. Land soon after.'),
      L('set failsafe_procedure = GPS-RESCUE', 'Link lost? Fly home.'),
      L('save', 'Store everything and reboot.'),
    ],
  },
  checks: () => [{ level: 'ok', title: 'Thrust-to-weight', detail: 'Four 2207 motors on 5" props make ≈ 1.2 kg thrust each; the drone weighs ≈ 650 g with battery. Hover needs about 14% of full thrust per motor.', math: '4 × 1.2 kg = 4.8 kg ÷ 0.65 kg ≈ 7 : 1' }],
  breaks: [
    { title: 'Flips on take-off', see: 'It flips the instant you throttle up.', why: 'Motor order wrong, props on the wrong motors, or FC mounted backwards.', fix: 'Check the Motors tab order and the prop direction picture.' },
    { title: 'Hot motors after a short hover', see: 'Motors too hot to touch.', why: 'Vibration: the filters let noise through and the motors fight it.', fix: 'Balance props, check grommets, use bidirectional DShot filtering.' },
    { title: 'Dead ESC', see: 'Smoke on plug-in, or one motor dead.', why: 'Reverse polarity, a solder bridge, or no capacitor.', fix: 'Use a smoke stopper for first power-up; always fit the capacitor.' },
    { title: 'Short flights', see: '3–4 minutes and the battery warning goes off.', why: 'Hovering takes ~18 A; 1300 mAh × 80% lasts about 3½ minutes.', fix: 'Normal for a 5" freestyle quad. Bigger battery = heavier = not much longer.' },
    { title: 'GPS Rescue does nothing', see: 'Link lost and it just falls.', why: 'Not enough satellites when you armed, so it never set a home point.', fix: 'Wait for 8+ satellites before arming.' },
  ],
};

