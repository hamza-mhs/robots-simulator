import * as THREE from 'three';
import { button, esp32, mpu6050, pca9685 } from '../../models/components';
import { carrier, rehome, socketMesh } from '../../models/mount';
import { box, cyl, group, label, mat } from '../../models/kit';
import { armDef } from '../../models/robots/arm';
import { FILAMENT, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { ARM_PARTS, armPowerWires } from './arm';
import { L, block, hideDecor } from './util';

function gloveModel() {
  const skin = mat(0x2d2f36, { rough: 0.95 });
  const g = group('glove', box(80, 22, 90, skin, [0, 11, 0], 10));
  for (let k = 0; k < 4; k++) g.add(box(16, 16, 60, skin, [-27 + k * 18, 9, 70], 7));
  const th = box(18, 16, 45, skin, [52, 9, 22], 7); th.rotation.y = -0.6; g.add(th);
  g.add(box(84, 24, 30, mat(0x1b1c1f, { rough: 0.9 }), [0, 12, -55], 6));
  return g;
}

export const gesture: ProjectDef = {
  id: 'gesture-arm', name: 'Gesture-controlled arm', tagline: 'Wear a glove with a motion sensor. Tilt your hand and the robot arm copies you, over a wireless link.',
  category: 'Robot arms', level: 'Intermediate', time: '1–2 weekends', brain: '2 × ESP32 (ESP-NOW radio)', sensors: ['MPU-6050 on the glove', 'Push button'],
  howItWorks: [
    'A motion sensor on the back of your hand feels which way gravity pulls, so it knows how your hand is tilted.',
    'The glove\'s ESP32 turns tilt into angles and sends them by radio (ESP-NOW) 50 times a second.',
    'The arm\'s ESP32 receives them and moves the servos. Tilt left and right → base turns. Tilt forward and back → shoulder.',
    'A button under your finger opens and closes the gripper.',
  ],
  honest: 'Real ESP-NOW range is roughly 10–50 m indoors, with a few ms of delay. The simulator shows the arm smoothly following a moving hand; it doesn\'t model radio drop-outs.',
  sequence: [['Glove IMU', 'Glove ESP32', 'I²C: tilt angles'], ['Glove ESP32', 'Arm ESP32', 'ESP-NOW radio: angles + button'], ['Arm ESP32', 'Servo board', 'I²C: 4 angles'], ['Servo board', 'Servos', '50 Hz pulses']],
  build: () => {
    const b = armDef.build();
    hideDecor(b.asm, ['wiring', 'uno', 'shield', 'joystick', 'lid']);
    const A = b.asm;
    const e = esp32(); e.position.set(128, 14, 46); A.add(A.root, 'esp32', e, 7, [0, 80, 0], 'espArm');
    const pc = pca9685('0x40'); pc.position.set(152, 5, 14); A.add(A.root, 'pca9685', pc, 7, [0, 100, 0], 'pca');
    // the glove, next to the arm
    const gl = new THREE.Group(); gl.position.set(330, 0, 160); A.root.add(gl); // hand resting flat on the table
    A.add(gl, 'glove', gloveModel(), 10, [0, -40, 0], 'glove');
    const plate = box(64, 3, 56, PETG(FILAMENT.body), [0, 23.5, -4], 2); A.add(gl, 'gloveMount', plate, 10, [0, 30, 0], 'gloveMount');
    // ESP32 and IMU plug into sockets on one small perfboard on 3 mm spacers
    const ge = esp32(); ge.position.set(0, 0, 5); A.add(gl, 'esp32', ge, 10, [0, 70, 0], 'espGlove');
    const cr = carrier(A, gl, ge, 25, 10, { size: [60.96, 50.8], offset: [0, 9], stand: 3, under: 3, ex: [0, 40, 0], name: 'espGlove' });
    const gm = mpu6050(); A.add(cr.group, 'mpu6050', cr.place(gm, -15, -21.5), 11, [0, 60, 0], 'imuGlove'); gm.position.y = 1.6 + 8.5; rehome(A, gm);
    A.add(cr.group, 'socket', cr.place(socketMesh(8), -15, -15), 11, [0, 40, 0], 'imuGlove.socket');
    const bt = button(); bt.position.set(-27, 17, 88); A.add(gl, 'button', bt, 12, [0, 40, 0], 'btn');
    const pb = group('powerbank', box(26, 14, 70, mat(0xe9e9ec, { rough: 0.6 }), [0, 7, 0], 5), cyl(2, 1, mat(0x45b05a, { emissive: 0x114411 }), [8, 14.2, 28], 12));
    const tag = label('5V USB', 18, 8, { fg: '#333' }); tag.position.set(0, 14.1, -10); pb.add(tag);
    pb.rotation.y = Math.PI / 2; pb.position.set(0, 24, -55); A.add(gl, 'powerbank', pb, 10, [-40, 0, 0], 'powerbank');
    const props = new THREE.Group();
    props.add(block(25, 25, 25, 160, -110, new THREE.MeshStandardMaterial({ color: 0xd94b3c })));
    const set = A.root.userData.setPose as (y: number, s: number, e: number, o: number) => void;
    let t = 0, cur = [0, 1.1, -1.5, 0.3];
    const run: RunHooks = {
      rest: () => { t = 0; gl.rotation.set(0, 0, 0); set(0, Math.PI / 2, 0, 0.2); },
      controls: [{ id: 'auto', label: 'Moving hand', kind: 'toggle', value: 1 }, { id: 'roll', label: 'Tilt left ↔ right', kind: 'slider', min: -1, max: 1, step: 0.01, value: 0 }, { id: 'pitch', label: 'Tilt back ↕ forward', kind: 'slider', min: -1, max: 1, step: 0.01, value: 0 }, { id: 'press', label: 'Press button', kind: 'toggle', value: 0 }],
      frame: ({ dt, params }) => {
        t += dt;
        const roll = params.auto ? Math.sin(t * 0.7) * 0.8 : params.roll, pitch = params.auto ? Math.sin(t * 0.9 + 1) * 0.7 : params.pitch;
        const press = params.auto ? Math.sin(t * 1.3) > 0.3 : params.press > 0;
        gl.rotation.set(-pitch * 0.5, 0, roll * 0.6);
        const target = [roll * 1.1, 1.1 + pitch * 0.4, -1.5 - pitch * 0.3, press ? 0.02 : 0.4];
        cur = cur.map((c, i) => c + (target[i] - c) * Math.min(1, dt * 6));
        set(cur[0], cur[1], cur[2], cur[3]);
        return { status: `Hand tilt ${Math.round(roll * 35)}° / ${Math.round(pitch * 35)}° → base ${Math.round(90 + cur[0] * 57)}°, gripper ${press ? 'closing' : 'open'}`, load: 0.7 };
      },
    };
    return { asm: A, camera: [520, 420, 560], target: [140, 70, 40], props, setExplode: b.setExplode, run };
  },
  parts: {
    ...Object.fromEntries(Object.entries(ARM_PARTS).filter(([k]) => !['uno', 'shield', 'joystick', 'lid'].includes(k))),
    esp32: { logic: 3.3, pinMaxmA: 20, name: 'ESP32 DevKit', cat: 'brain', qty: 2, what: 'A small computer with a built-in radio.', why: 'One on the glove sends; one at the arm receives. ESP-NOW lets them talk directly, with no Wi-Fi router.', without: 'No wireless link.', specs: [['Radio', 'ESP-NOW (2.4 GHz)'], ['Logic', '3.3 V']], amps: 0.08, rail: 'usb' },
    pca9685: { logic: 3.3, tol5: true, name: 'PCA9685 servo board', cat: 'brain', what: 'Makes servo pulses and gives each servo a 3-pin header with power.', why: 'Clean, steady pulses, plus a terminal for the servos\' 6 V supply.', without: 'Messy servo power wiring.', amps: 0.006, rail: 'usb' },
    mpu6050: { logic: 3.3, name: 'MPU-6050 motion sensor', cat: 'sensor', what: 'Feels gravity and rotation, like your inner ear.', why: 'From gravity\'s direction we get the hand\'s tilt.', without: 'The glove can\'t tell how your hand is held.', spot: 'Flat on the back of the hand.', amps: 0.004, rail: 'usb' },
    button: { name: 'Push button', cat: 'sensor', what: 'A tiny switch.', why: 'Press to close the gripper.', without: 'No way to grab.' },
    powerbank: { name: 'USB power bank', cat: 'power', what: 'A small rechargeable battery with USB, velcroed to the wrist cuff.', why: 'Powers the glove\'s ESP32 safely, no loose LiPo on your hand.', without: 'The glove is dead.' },
    glove: { name: 'Fabric glove', cat: 'hardware', what: 'Any thin glove.', why: 'Something to mount the electronics on your hand.', without: 'Hold the board in your hand instead.' },
    gloveMount: { name: 'Glove plate', cat: 'printed', what: 'Printed plate, sewn to the glove; the ESP32 and IMU plug into a perfboard on it.', why: 'Holds the ESP32 and sensor flat on your hand.', without: 'Parts flop around and the tilt reading is wrong.', printed: { material: 'PETG', infill: '20%', time: '40 m' } },
  },
  nameOf: inst => ({ servoBase: 'Base servo', servoShoulder: 'Shoulder servo', servoElbow: 'Elbow servo', servoGrip: 'Gripper servo', espArm: 'ESP32 at the arm (receiver)', espGlove: 'ESP32 on the glove (sender)', imuGlove: 'Glove motion sensor', pca: 'Servo board' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'servo', name: 'Servo supply (6 V)', volts: 6, capA: 5, from: '', kind: 'supply', peakA: 6 }, { id: 'usb', name: 'USB 5 V', volts: 5, capA: 1, from: '', kind: 'usb' }],
  wires: [
    ...armPowerWires.filter(w => !['t-s', 't-sg'].includes(w.id)),
    { awg: 20, id: 't-p', from: 'terminal.P+', to: 'pca.T+', color: 'red', carries: '6 V servo power', why: 'Feeds the middle pin of every servo header.', volts: 6, amps: 1.5 },
    { id: 't-pg', from: 'terminal.P-', to: 'pca.T-', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'a-v', from: 'espArm.3V3', to: 'pca.VCC', color: 'orange', carries: '3.3 V logic', why: 'Runs the chip and its I²C.', volts: 3.3 },
    { id: 'a-g', from: 'espArm.GND2', to: 'pca.GND', color: 'black', carries: 'Ground', why: 'Shared ground with the servo supply.', volts: 0 },
    { id: 'a-d', from: 'espArm.D21', to: 'pca.SDA', color: 'blue', carries: 'I²C data', why: 'Angles go to the servo board over two wires.', volts: 3.3 },
    { id: 'a-c', from: 'espArm.D22', to: 'pca.SCL', color: 'yellow', carries: 'I²C clock', why: 'Clock for the data.', volts: 3.3 },
    ...([['servoBase', 0], ['servoShoulder', 1], ['servoElbow', 2], ['servoGrip', 3]] as const).map(([s, ch]) => ({ id: 'sv' + ch, from: `${s}.plug`, to: `pca.CH${ch}`, color: 'orange' as const, carries: `${s.replace('servo', '')} servo on channel ${ch}`, why: 'Channel number must match the code.', avoid: 'Brown to GND row.', volts: 6, amps: 0.4 })),
    { id: 'g-v', from: 'espGlove.3V3', to: 'imuGlove.VCC', color: 'orange', carries: '3.3 V for the sensor', why: 'Power for the motion sensor.', volts: 3.3 },
    { id: 'g-g', from: 'espGlove.GND', to: 'imuGlove.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'g-d', from: 'espGlove.D21', to: 'imuGlove.SDA', color: 'blue', carries: 'I²C data', why: 'The ESP32 asks the sensor for its readings.', volts: 3.3 },
    { id: 'g-c', from: 'espGlove.D22', to: 'imuGlove.SCL', color: 'yellow', carries: 'I²C clock', why: 'Clock.', volts: 3.3 },
    { id: 'b-s', from: 'btn.S', to: 'espGlove.D4', color: 'green', carries: 'Button signal', why: 'Pressed = pin pulled to ground = LOW.', volts: 3.3 },
    { id: 'b-g', from: 'btn.GND', to: 'espGlove.GND2', color: 'black', carries: 'Ground', why: 'The other side of the button.', volts: 0 },
  ],
  steps: [
    { title: 'Build the arm', say: 'Same mechanical arm as the joystick version: base, turntable, shoulder, elbow, gripper.', why: 'Only the control changes. The arm itself is identical.', add: ['board', 'base', 'wood', 'servoBase', 'hornRound', 'turntable', 'servoShoulder', 'horn', 'upperArm', 'servoElbow', 'forearm', 'servoGrip', 'palm', 'gear', 'finger'] },
    { title: 'Receiver brain', say: 'An ESP32 and a PCA9685 servo board go in the control box.', why: 'The ESP32 listens to the radio; the PCA9685 makes steady pulses for all four servos.', add: ['ctrlBox', 'standoff', 'espArm', 'pca'], wires: ['a-v', 'a-g', 'a-d', 'a-c'], code: [[1, 4]] },
    { title: 'Servo power', say: 'A 6 V 5 A adapter feeds the servo board\'s terminal, with a big capacitor across it.', why: 'Servos are hungry; the ESP32 runs from USB separately.', careful: 'Capacitor stripe to ground.', add: ['jack', 'terminal', 'cap'], wires: ['j-t', 'j-tg', 'c-p', 'c-n', 't-p', 't-pg'] },
    { title: 'Plug in the servos', say: 'Base, shoulder, elbow, gripper into channels 0–3.', why: 'The code sends joint i to channel i.', wires: ['sv0', 'sv1', 'sv2', 'sv3'] },
    { title: 'The glove', say: 'A printed plate on the back of a glove carries the second ESP32, powered by a small USB power bank.', why: 'A power bank is a safe battery to wear.', add: ['glove', 'gloveMount', 'espGlove', 'powerbank'] },
    { title: 'Motion sensor', say: 'The MPU-6050 sits flat on the plate, wired over I²C.', why: 'Flat on the hand, so "level hand" reads as zero tilt.', add: ['imuGlove'], wires: ['g-v', 'g-g', 'g-d', 'g-c'], code: [[12, 18]] },
    { title: 'Grip button', say: 'A small button under your index finger, between pin D4 and ground.', why: 'INPUT_PULLUP holds the pin HIGH; pressing pulls it LOW.', add: ['btn'], wires: ['b-s', 'b-g'], code: [[20, 20]] },
    { title: 'Pair and play', say: 'Upload the sender to the glove and the receiver to the arm. Tilt your hand: the arm follows.', why: 'ESP-NOW needs the receiver\'s MAC address in the sender code, like a phone number.', power: true, code: [[19, 26], [28, 34]] },
  ],
  code: {
    file: 'gesture_arm.ino', lines: [
      L('// ===== RECEIVER (on the arm) =====', 'Two programs in one file: flash the right half to each ESP32.'),
      L('#include <esp_now.h>', 'ESP-NOW: direct ESP32-to-ESP32 radio, no router.'),
      L('#include <Adafruit_PWMServoDriver.h>'),
      L('Adafruit_PWMServoDriver servos(0x40);', 'The PCA9685 servo board.'),
      L('struct Pose { float roll, pitch; bool grip; } pose;', 'The little message the glove sends.'),
      L('void onData(const esp_now_recv_info*, const uint8_t* d, int n) { memcpy(&pose, d, sizeof(pose)); }', 'Runs every time a message arrives: store the newest pose.'),
      L('void deg(int ch, float a) { servos.writeMicroseconds(ch, 1500 + a * 11.1); }', 'Angle (° from centre) → pulse width.'),
      L('void setupReceiver() { WiFi.mode(WIFI_STA); esp_now_init(); esp_now_register_recv_cb(onData); servos.begin(); servos.setPWMFreq(50); }'),
      L('void loopReceiver() {'),
      L('  deg(0, pose.roll * 1.2); deg(1, -pose.pitch); deg(2, pose.pitch * 0.6); deg(3, pose.grip ? 30 : -20);', 'Tilt → joint angles. The mapping is up to you!'),
      L('  delay(20); }'),
      L('// ===== SENDER (on the glove) =====', 'The glove side.'),
      L('#include <Wire.h>'),
      L('const uint8_t MPU = 0x68;', 'Motion sensor address.'),
      L('void readTilt(float& roll, float& pitch) {', 'Gravity direction → tilt.'),
      L('  Wire.beginTransmission(MPU); Wire.write(0x3B); Wire.endTransmission(false); Wire.requestFrom(MPU, (uint8_t)6);', 'Ask for 6 bytes of acceleration.'),
      L('  int16_t ax = Wire.read() << 8 | Wire.read(), ay = Wire.read() << 8 | Wire.read(), az = Wire.read() << 8 | Wire.read();'),
      L('  roll = degrees(atan2(ay, az)); pitch = degrees(atan2(-ax, sqrt((float)ay * ay + (float)az * az))); }', 'Trigonometry turns the gravity vector into two tilt angles.'),
      L('uint8_t armMac[] = {0x24, 0x6F, 0x28, 0x00, 0x00, 0x01};', 'The receiver\'s MAC address: put yours here.'),
      L('const int BTN = 4;', 'Grip button on D4.'),
      L('float sRoll = 0, sPitch = 0;', 'Smoothed values.'),
      L('void setupSender() { Wire.begin(21, 22); Wire.beginTransmission(MPU); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();', 'Wake the sensor up.'),
      L('  pinMode(BTN, INPUT_PULLUP); WiFi.mode(WIFI_STA); esp_now_init();'),
      L('  esp_now_peer_info_t p = {}; memcpy(p.peer_addr, armMac, 6); esp_now_add_peer(&p); }', 'Tell the radio who to talk to.'),
      L('void loopSender() {'),
      L('  float r, p; readTilt(r, p);'),
      L('  sRoll += (r - sRoll) * 0.2; sPitch += (p - sPitch) * 0.2;', 'Smoothing: take 20% of each new reading, so hand tremor doesn\'t shake the arm.'),
      L('  Pose msg = {constrain(sRoll, -45, 45), constrain(sPitch, -45, 45), digitalRead(BTN) == LOW};', 'Limit the range and add the button.'),
      L('  esp_now_send(armMac, (uint8_t*)&msg, sizeof(msg));', 'Send it!'),
      L('  delay(20); }', '50 messages per second.'),
      L(''),
      L('void setup() { /* call setupReceiver() OR setupSender() */ }'),
      L('void loop() { /* call loopReceiver() OR loopSender() */ }'),
      L(''),
    ],
  },
  breaks: [
    { title: 'Wrong MAC address', see: 'The arm never moves.', why: 'The glove is "calling" a number nobody answers.', fix: 'Print the arm ESP32\'s MAC (WiFi.macAddress()) and paste it into armMac.' },
    { title: 'Sensor mounted crooked', see: 'Level hand = arm turned to one side.', why: 'The sensor reads its own tilt, not your hand\'s.', fix: 'Mount it flat, or subtract the resting tilt at startup.' },
    { title: 'No smoothing', see: 'The arm shakes along with every tiny hand tremor.', why: 'Raw sensor readings are noisy.', fix: 'The 0.2 smoothing factor; lower = smoother but slower.' },
    { title: 'Servos on the ESP32\'s 3.3 V', see: 'Resets and brownouts.', why: 'Servos need far more current than the ESP32 can give.', fix: '6 V adapter into the servo board terminal.' },
  ],
};
