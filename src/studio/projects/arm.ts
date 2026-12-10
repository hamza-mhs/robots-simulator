import * as THREE from 'three';
import { armDef } from '../../models/robots/arm';
import type { PartInfo, ProjectDef, RunHooks, WireDef } from '../types';
import { L, block, hideDecor } from './util';

export const ARM_PARTS: Record<string, PartInfo> = {
  mg996r: { vin: [4.8, 7.2], peakAmps: 1.4, name: 'MG996R servo', cat: 'motor', qty: 3, what: 'A big, strong servo with metal gears.', why: 'Base, shoulder and elbow carry the whole arm\'s weight. Small servos would stall.', without: 'That joint sags or can\'t lift.', spot: 'At each big joint: base, shoulder, elbow.', specs: [['Voltage', '4.8–7.2 V'], ['Strength', '~10 kg·cm'], ['Stall current', '~2.5 A']], amps: 0.01, runAmps: 0.5, rail: 'servo' },
  mg90s: { vin: [4.8, 6], peakAmps: 0.5, name: 'MG90S servo (gripper)', cat: 'motor', what: 'A small servo.', why: 'Opens and closes the gripper. Light, because it sits at the end of the arm.', without: 'Can\'t grab anything.', amps: 0.01, runAmps: 0.15, rail: 'servo' },
  uno: { logic: 5, pinMaxmA: 20, name: 'Arduino Uno', cat: 'brain', what: 'A small computer that runs your program in a loop.', why: 'Reads the joysticks and sends angles to the servos 60 times a second.', without: 'No control.', amps: 0.05, rail: 'usb' },
  shield: { name: 'Sensor Shield v5', cat: 'brain', what: 'A board that plugs on top of the Uno and gives every pin a 3-pin header (ground, power, signal).', why: 'Servos and joysticks plug straight in, and the servos can take power from a separate supply through its terminal.', without: 'A rat\'s nest of jumper wires and a breadboard.', spot: 'Stacked right on top of the Uno.', specs: [['Servo power', 'from the EXT terminal'], ['Headers', 'G / V / S per pin']] },
  joystick: { logic: 5, name: 'Joystick module', cat: 'sensor', qty: 2, what: 'Two knobs (potentiometers) under a stick: one for left-right, one for up-down.', why: 'Each stick gives two numbers (0–1023), enough to drive two joints.', without: 'No way to steer the arm.', specs: [['Outputs', 'VRx, VRy (analog), SW (button)']], amps: 0.002, rail: 'usb' },
  jack: { name: 'DC jack + 6 V 5 A adapter', cat: 'power', what: 'A wall power supply and its socket.', why: 'The servos need much more current than USB can give.', without: 'Servos twitch and the Uno resets.', specs: [['Output', '6 V, 5 A']] },
  terminal: { name: 'Screw terminal', cat: 'power', what: 'A block where wires are clamped by screws.', why: 'One place to split the 6 V to the shield and the capacitor.', without: 'Messy splices.' },
  cap: { name: '1000 µF capacitor', cat: 'power', what: 'A tiny, very fast "battery" that fills and empties in milliseconds.', why: 'When three servos start at once, it supplies the burst before the adapter catches up.', without: 'Voltage dips and jittery servos.', specs: [['Polarity', 'stripe = −']] },
  base: { name: 'Base housing', cat: 'printed', what: 'Printed round base.', why: 'Holds the base servo and bolts to the board.', without: 'The arm falls over.', printed: { material: 'PETG', infill: '25%', time: '4 h' } },
  turntable: { name: 'Turntable', cat: 'printed', what: 'Printed rotating plate with a cradle.', why: 'Turns with the base servo and holds the shoulder servo.', without: 'No base rotation.', printed: { material: 'PETG', infill: '40%', time: '2 h 30 m' } },
  upperArm: { name: 'Upper arm', cat: 'printed', what: 'Printed link, 105 mm.', why: 'Shoulder to elbow. Longer = more reach but more load on the shoulder.', without: 'No arm.', printed: { material: 'PETG', infill: '40%', time: '1 h 40 m' } },
  forearm: { name: 'Forearm', cat: 'printed', what: 'Printed link, 100 mm.', why: 'Elbow to gripper.', without: 'No arm.', printed: { material: 'PETG', infill: '35%', time: '1 h 10 m' } },
  palm: { name: 'Gripper plate', cat: 'printed', what: 'Printed plate.', why: 'Holds the two gripper gears.', without: 'No gripper.', printed: { material: 'PETG', infill: '40%', time: '40 m' } },
  finger: { name: 'Gripper finger', cat: 'printed', qty: 2, what: 'Printed finger.', why: 'A mirrored pair that pinch together.', without: 'Can\'t grab.', printed: { material: 'PETG', infill: '60%', time: '15 m each' } },
  gear: { name: 'Gripper gear', cat: 'printed', qty: 2, what: 'Printed 14-tooth gear.', why: 'Two meshing gears make both fingers move together from one servo.', without: 'Only one finger would move.', printed: { material: 'PETG', infill: '100%', time: '10 m each' } },
  ctrlBox: { name: 'Control box', cat: 'printed', what: 'Printed box.', why: 'Houses the Uno.', without: 'Loose electronics.', printed: { material: 'PETG', infill: '20%', time: '2 h 30 m' } },
  lid: { name: 'Control box lid', cat: 'printed', what: 'Printed lid with joystick holes.', why: 'Holds the joysticks.', without: 'Loose sticks.', printed: { material: 'PETG', infill: '20%', time: '50 m' } },
  board: { name: 'Base board', cat: 'hardware', what: 'A plank of MDF/plywood.', why: 'Heavy and wide, so the arm can\'t tip itself over when it reaches out.', without: 'It topples.' },
  hornRound: { name: 'Aluminium round horn', cat: 'hardware', what: 'Metal disc that bolts to the servo.', why: 'The whole arm hangs on it. Plastic would strip.', without: 'Wobbly turntable.' },
  horn: { name: 'Servo horn', cat: 'hardware', qty: 2, what: 'Plastic arm.', why: 'Joins servo to link.', without: 'Link doesn\'t move.' },
  wood: { name: 'Wood screws', cat: 'hardware', qty: 4, what: 'Screws.', why: 'Base to board.', without: 'Loose base.' },
  standoff: { name: 'Standoffs', cat: 'hardware', qty: 4, what: 'Short spacers.', why: 'Uno off the box floor.', without: 'Possible short.' },
};

export const armServoWires: WireDef[] = [
  { id: 's-base', from: 'servoBase.plug', to: 'shield.S3', color: 'orange', carries: 'Base servo: signal + power + ground', why: 'Pin 3 sends the base angle. The shield\'s middle row is the 6 V from the terminal.', avoid: 'Brown to G (ground) row.', volts: 6, amps: 0.5 },
  { id: 's-sh', from: 'servoShoulder.plug', to: 'shield.S5', color: 'orange', carries: 'Shoulder servo', why: 'Pin 5 → shoulder.', volts: 6, amps: 0.8 },
  { id: 's-el', from: 'servoElbow.plug', to: 'shield.S6', color: 'orange', carries: 'Elbow servo', why: 'Pin 6 → elbow.', volts: 6, amps: 0.5 },
  { id: 's-gr', from: 'servoGrip.plug', to: 'shield.S9', color: 'orange', carries: 'Gripper servo', why: 'Pin 9 → gripper.', volts: 6, amps: 0.15 },
];
export const armPowerWires: WireDef[] = [
  { awg: 20, id: 'j-t', from: 'jack.+', to: 'terminal.P+', color: 'red', carries: '6 V from the adapter', why: 'Servo power comes from the wall, not from the Uno.', volts: 6, amps: 1.5 },
  { id: 'j-tg', from: 'jack.-', to: 'terminal.P-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
  { id: 'c-p', from: 'cap.+', to: 'terminal.P+', color: 'red', carries: 'Capacitor +', why: 'The capacitor sits right across the supply to smooth bursts.', avoid: 'The stripe side is −. Backwards, it can pop.', volts: 6 },
  { id: 'c-n', from: 'cap.-', to: 'terminal.P-', color: 'black', carries: 'Capacitor −', why: 'Stripe side to ground.', volts: 0 },
  { awg: 20, id: 't-s', from: 'terminal.P+', to: 'shield.EXT+', color: 'red', carries: '6 V into the shield\'s servo rail', why: 'Feeds the V row of every 3-pin header.', avoid: 'Remove the shield\'s power jumper so 6 V never reaches the Uno\'s 5 V.', volts: 6, amps: 1.5 },
  { id: 't-sg', from: 'terminal.P-', to: 'shield.EXT-', color: 'black', carries: 'Ground (shared with the Uno)', why: 'Servos and Uno must share ground, or the signal has no reference.', volts: 0 },
];

// Firmware limits and start pose (must match ARM_CODE: MINA, MAXA, pos[]). tests/reconcile.test.ts checks.
export const ARM_MIN = [10, 15, 10, 40], ARM_MAX = [170, 165, 170, 110], ARM_START = [90, 90, 90, 60];
/**
 * Servo degrees (what the code writes) → model joint angles. This is the horn calibration: with the
 * servo at 90° the base faces forward, the upper arm stands vertical and the elbow is bent at a right
 * angle; the gripper's 40–110° opens the fingers 0–0.45 rad.
 */
export const armPose = (d: number[]) => [(d[0] - 90) * Math.PI / 180, d[1] * Math.PI / 180, (d[2] - 180) * Math.PI / 180, ((d[3] - 40) / 70) * 0.45] as const;

/** Run mode does exactly what the firmware does: each stick sets a joint's SPEED (1.5° per 15 ms loop at full deflection), clamped to MINA/MAXA. */
export function armRun(root: THREE.Object3D): RunHooks {
  const set = root.userData.setPose as (y: number, s: number, e: number, o: number) => void;
  let t = 0, acc = 0;
  const pos = [...ARM_START];
  const apply = () => set(...armPose(pos));
  return {
    rest: () => { t = 0; pos.splice(0, 4, ...ARM_START); apply(); },
    controls: [
      { id: 'auto', label: 'Auto demo', kind: 'toggle', value: 1 },
      { id: 'base', label: 'Left stick ↔ (base)', kind: 'slider', min: -1, max: 1, step: 0.01, value: 0 },
      { id: 'shoulder', label: 'Left stick ↕ (shoulder)', kind: 'slider', min: -1, max: 1, step: 0.01, value: 0 },
      { id: 'elbow', label: 'Right stick ↕ (elbow)', kind: 'slider', min: -1, max: 1, step: 0.01, value: 0 },
      { id: 'grip', label: 'Right stick ↔ (grip)', kind: 'slider', min: -1, max: 1, step: 0.01, value: 0 },
    ],
    joints: () => ({ base: pos[0], shoulder: pos[1], elbow: pos[2], grip: pos[3] }),
    frame: ({ dt, params }) => {
      t += dt;
      // the demo moves the sticks for you, smoothly, around the start pose
      const auto = [Math.cos(t * 0.6) * 0.5, Math.cos(t * 0.8) * 0.25, Math.cos(t * 0.8 + 1) * 0.3, Math.cos(t * 1.5) * 0.6];
      const stick = params.auto ? auto : [params.base, params.shoulder, params.elbow, params.grip];
      const dead = (v: number) => (Math.abs(v) < 40 / 512 ? 0 : v); // the firmware's dead zone
      for (acc += dt; acc >= 0.015; acc -= 0.015) for (let i = 0; i < 4; i++) pos[i] = Math.min(ARM_MAX[i], Math.max(ARM_MIN[i], pos[i] + dead(stick[i] ?? 0) * 1.5));
      apply();
      const at = pos.map((p, i) => p <= ARM_MIN[i] || p >= ARM_MAX[i]);
      const r = Math.round;
      return { status: `Base ${r(pos[0])}° · shoulder ${r(pos[1])}° · elbow ${r(pos[2])}° · gripper ${r(pos[3])}°${at.some(Boolean) ? ' · at a limit' : ''}`, load: 0.6 + Math.abs(Math.cos(armPose(pos)[1])) * 0.6 };
    },
  };
}

const ARM_CODE = [
  L('#include <Servo.h>', 'Library for servo pulses.'),
  L(''),
  L('Servo base, shoulder, elbow, grip;', 'One object per joint.'),
  L('float pos[4] = {90, 90, 90, 60};', 'Current angle of each joint, starting in the middle.'),
  L('const int MINA[4] = {10, 15, 10, 40}, MAXA[4] = {170, 165, 170, 110};', 'Safe limits so links never hit each other.'),
  L(''),
  L('void setup() {'),
  L('  base.attach(3); shoulder.attach(5); elbow.attach(6); grip.attach(9);', 'Which shield header each servo is plugged into.'),
  L('}'),
  L(''),
  L('float stick(int pin) {', 'Read a joystick axis as −1 … +1.'),
  L('  int v = analogRead(pin) - 512;', 'Centre is about 512 (of 0–1023).'),
  L('  if (abs(v) < 40) return 0;', 'Dead zone: ignore tiny wobbles when you let go.'),
  L('  return v / 512.0;'),
  L('}'),
  L(''),
  L('void loop() {'),
  L('  float in[4] = {stick(A0), stick(A1), stick(A3), stick(A2)};', 'Left stick → base & shoulder, right stick → elbow & gripper.'),
  L('  for (int i = 0; i < 4; i++)'),
  L('    pos[i] = constrain(pos[i] + in[i] * 1.5, MINA[i], MAXA[i]);', 'The stick sets the SPEED of each joint, not its position. Let go and it stays.'),
  L('  base.write(pos[0]); shoulder.write(pos[1]); elbow.write(pos[2]); grip.write(pos[3]);', 'Send all four angles.'),
  L('  delay(15);', 'About 60 updates per second.'),
  L('}'),
];

export const arm: ProjectDef = {
  id: 'arm', name: 'Joystick robot arm', tagline: 'A desktop arm with a turning base, shoulder, elbow and a geared gripper, driven by two joysticks.',
  category: 'Robot arms', level: 'Intermediate', time: '1–2 weekends', brain: 'Arduino Uno', sensors: ['2 joysticks'],
  howItWorks: [
    'Four servos: base (turn), shoulder (lift), elbow (reach) and gripper (pinch).',
    'Two joysticks give four numbers. Each number sets how fast one joint moves.',
    'The three big joints use strong MG996R servos because they carry the arm\'s weight.',
    'The servos get their own 6 V supply. USB alone couldn\'t give enough current.',
  ],
  sequence: [['Joysticks', 'Uno', '2 × 2 analog voltages'], ['Uno', 'Uno', 'stick → speed, add to each angle'], ['Uno', 'Servos', 'Servo pulses on 4 pins'], ['Servos', '6 V supply', 'current (not from the Uno)']],
  build: () => {
    const b = armDef.build();
    hideDecor(b.asm, ['wiring']);
    const props = new THREE.Group();
    const cubeMat = new THREE.MeshStandardMaterial({ color: 0xd94b3c, roughness: 0.6 });
    props.add(block(25, 25, 25, 160, -110, cubeMat), block(25, 25, 25, 120, 130, new THREE.MeshStandardMaterial({ color: 0x3f7fe0 })));
    return { asm: b.asm, camera: [380, 330, 460], target: [60, 90, 0], props, setExplode: b.setExplode, run: armRun(b.asm.root) };
  },
  parts: ARM_PARTS,
  actuators: [
    { id: 'base', label: 'Base', kind: 'servo', part: 'servoBase', control: ['shield.S3'], code: ['base.attach(3)'], min: ARM_MIN[0], max: ARM_MAX[0], rest: ARM_START[0], unit: '°', limitSource: 'firmware MINA/MAXA' },
    { id: 'shoulder', label: 'Shoulder', kind: 'servo', part: 'servoShoulder', control: ['shield.S5'], code: ['shoulder.attach(5)'], min: ARM_MIN[1], max: ARM_MAX[1], rest: ARM_START[1], unit: '°', limitSource: 'firmware MINA/MAXA' },
    { id: 'elbow', label: 'Elbow', kind: 'servo', part: 'servoElbow', control: ['shield.S6'], code: ['elbow.attach(6)'], min: ARM_MIN[2], max: ARM_MAX[2], rest: ARM_START[2], unit: '°', limitSource: 'firmware MINA/MAXA' },
    { id: 'grip', label: 'Gripper', kind: 'servo', part: 'servoGrip', control: ['shield.S9'], code: ['grip.attach(9)'], min: ARM_MIN[3], max: ARM_MAX[3], rest: ARM_START[3], unit: '°', limitSource: 'firmware MINA/MAXA' },
  ],
  nameOf: inst => ({ servoBase: 'Base servo', servoShoulder: 'Shoulder servo', servoElbow: 'Elbow servo', servoGrip: 'Gripper servo', joyL: 'Left joystick', joyR: 'Right joystick' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'servo', name: 'Servo supply (6 V adapter)', volts: 6, capA: 5, from: '', kind: 'supply', peakA: 6 }, { id: 'usb', name: 'USB 5 V (Uno)', volts: 5, capA: 0.5, from: '', kind: 'usb' }],
  wires: [...armPowerWires, ...armServoWires,
    { id: 'jl-v', from: 'joyL.5V', to: 'shield.5V', color: 'red', carries: '5 V for the left stick', why: 'The stick\'s knobs need a voltage to divide.', volts: 5 },
    { id: 'jl-g', from: 'joyL.GND', to: 'shield.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'jl-x', from: 'joyL.VRx', to: 'shield.A0', color: 'yellow', carries: 'Left stick ↔ (base speed)', why: 'An analog voltage 0–5 V the Uno reads as 0–1023.', volts: 2.5 },
    { id: 'jl-y', from: 'joyL.VRy', to: 'shield.A1', color: 'green', carries: 'Left stick ↕ (shoulder speed)', why: 'Second axis.', volts: 2.5 },
    { id: 'jr-v', from: 'joyR.5V', to: 'shield.5V', color: 'red', carries: '5 V for the right stick', why: 'Power for its knobs.', volts: 5 },
    { id: 'jr-g', from: 'joyR.GND', to: 'shield.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'jr-x', from: 'joyR.VRx', to: 'shield.A2', color: 'yellow', carries: 'Right stick ↔ (gripper)', why: 'Third number.', volts: 2.5 },
    { id: 'jr-y', from: 'joyR.VRy', to: 'shield.A3', color: 'green', carries: 'Right stick ↕ (elbow speed)', why: 'Fourth number.', volts: 2.5 },
  ],
  steps: [
    { title: 'Base on the board', say: 'The round printed base screws to a heavy board.', why: 'When the arm reaches out, it tries to tip over. A wide, heavy base stops that.', add: ['board', 'base', 'wood'] },
    { title: 'Base servo', say: 'A big MG996R drops into the base lid, shaft up.', why: 'It turns the whole arm left and right.', careful: 'Centre every servo (90°) before fitting its horn.', add: ['servoBase'] },
    { title: 'Turntable', say: 'An aluminium horn and the printed turntable go on the base servo.', why: 'The whole arm hangs on this one joint, so it gets a metal horn.', add: ['hornRound', 'turntable'] },
    { title: 'Shoulder', say: 'The shoulder servo slides into the turntable\'s cradle; the upper arm bolts to its horn.', why: 'The shoulder lifts everything after it. It works hardest of all.', add: ['servoShoulder', 'horn', 'upperArm'] },
    { title: 'Elbow and forearm', say: 'The elbow servo sits in the end of the upper arm and turns the forearm.', why: 'Shoulder + elbow together decide how far and how high the gripper reaches.', add: ['servoElbow', 'forearm'] },
    { title: 'Gripper', say: 'A small servo turns one gear; the second gear makes the other finger move the opposite way.', why: 'One motor, two fingers, always symmetrical.', add: ['servoGrip', 'palm', 'gear', 'finger'] },
    { title: 'Control box and brain', say: 'The Uno sits in the box with a Sensor Shield stacked on top.', why: 'The shield gives every pin a 3-pin header, so servos plug straight in.', add: ['ctrlBox', 'standoff', 'uno', 'shield'], code: [[3, 5]] },
    { title: 'Servo power', say: 'A 6 V 5 A adapter feeds a screw terminal, with a big capacitor across it, then the shield\'s EXT terminal.', why: 'Three big servos can pull several amps. USB gives half an amp.', careful: 'Capacitor stripe to ground. Remove the shield\'s power jumper.', add: ['jack', 'terminal', 'cap'], wires: ['j-t', 'j-tg', 'c-p', 'c-n', 't-s', 't-sg'] },
    { title: 'Plug in the servos', say: 'Base → pin 3, shoulder → 5, elbow → 6, gripper → 9.', why: 'The attach() lines in the code must match these pins.', careful: 'Brown wire on the G row.', wires: ['s-base', 's-sh', 's-el', 's-gr'], code: [[7, 9]] },
    { title: 'Joysticks', say: 'Two joysticks in the lid: power, ground and two signal wires each.', why: 'Each stick is two knobs. The Uno reads their voltages as numbers.', add: ['lid', 'joyL', 'joyR'], wires: ['jl-v', 'jl-g', 'jl-x', 'jl-y', 'jr-v', 'jr-g', 'jr-x', 'jr-y'], code: [[11, 15]] },
    { title: 'Power on and play', say: 'Plug in USB and the adapter. Push the sticks: each joint moves while you push, and stays when you let go.', why: 'Controlling speed instead of position makes small, precise moves easy.', power: true, code: [[17, 23]] },
  ],
  code: { file: 'arm.ino', lines: ARM_CODE },
  breaks: [
    { title: 'Servos twitch randomly', see: 'Jittery joints, even when the sticks are still.', why: 'The servo ground isn\'t joined to the Uno ground, or the supply is too weak.', fix: 'One common ground; a 5 A supply; the capacitor.' },
    { title: 'Shoulder sags when reaching', see: 'The arm droops at full stretch.', why: 'Torque = weight × distance. Far out, the shoulder needs much more strength.', fix: 'Shorter links, a lighter gripper, or a stronger servo.' },
    { title: 'Arm drifts on its own', see: 'Slow movement with the sticks centred.', why: 'The joystick doesn\'t rest at exactly 512.', fix: 'The dead zone (±40) in the code.' },
    { title: 'Powering servos from USB', see: 'The Uno keeps resetting.', why: 'Three servos starting at once pull far more than USB\'s 0.5 A.', fix: 'Separate 6 V supply into the shield\'s EXT terminal.' },
  ],
};
