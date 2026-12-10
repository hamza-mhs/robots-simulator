import * as THREE from 'three';
import { roverDef } from '../../models/robots/rover';
import type { PartInfo, ProjectDef, RunHooks, WireDef } from '../types';
import { L, block, hideDecor, rayDist, rectOf } from './util';

export const CAR_PARTS: Record<string, PartInfo> = {
  uno: { logic: 5, pinMaxmA: 20, name: 'Arduino Uno', cat: 'brain', what: 'A beginner-friendly small computer. It runs one program in a loop forever.', why: 'It reads the distance sensor and decides: go, stop or turn.', without: 'The motors would have no one telling them what to do.', spot: 'On the top deck, easy to reach with a USB cable.', specs: [['Logic', '5 V'], ['Power in', '7–12 V on VIN']], amps: 0.05, rail: 'batt' },
  tb6612: { logic: 5, tol5: true, name: 'TB6612 motor driver', cat: 'brain', what: 'A pair of electronic switches (H-bridges) that let small signals control big motor currents.', why: 'An Arduino pin can give 20 mA. A motor needs up to 1 A. The driver does the heavy lifting and can reverse the motor.', without: 'Connecting a motor straight to the Arduino would damage the pin and the motor couldn\'t reverse.', spot: 'Plugged into the mini breadboard so each pin gets its own column.', specs: [['Motor voltage', '2.5–13.5 V'], ['Current', '1.2 A per motor']], amps: 0.002, rail: 'logic' },
  ttmotor: { vin: [3, 6], peakAmps: 1.0, pwmMax: 0.7, name: 'TT gear motor', cat: 'motor', qty: 2, what: 'A small DC motor with a plastic gearbox that slows it down and makes it stronger.', why: 'One per wheel. Running them at different speeds is how the car steers.', without: 'That wheel doesn\'t drive, so the car spins in circles.', spot: 'Hung under the plate on printed brackets, cans pointing back.', specs: [['Voltage', '3–6 V'], ['Speed', '~200 RPM at 6 V']], amps: 0, runAmps: 0.25, rail: 'batt' },
  wheel: { name: '65 mm wheel', cat: 'hardware', qty: 2, what: 'Rubber-tyred wheel.', why: 'Grip on the floor.', without: 'No movement.' },
  caster: { name: 'Ball caster', cat: 'hardware', what: 'A steel ball in a holder that rolls any direction.', why: 'A third support point that never fights the steering.', without: 'The car tips onto its nose.' },
  sg90: { vin: [4.8, 6], peakAmps: 0.5, name: 'SG90 servo', cat: 'motor', what: 'A tiny servo that points to an angle.', why: 'It turns the distance sensor left and right, so one sensor can look in three directions.', without: 'The car can only see straight ahead.', amps: 0.01, runAmps: 0.12, rail: 'servo5' },
  hcsr04: { logic: 5, outs: ['ECHO'], vin: [4.5, 5.5], name: 'HC-SR04 distance sensor', cat: 'sensor', what: 'Sends a click of sound and times the echo, like a bat.', why: 'Tells the car how far the nearest obstacle is.', without: 'The car crashes into walls.', spot: 'High at the front so the floor doesn\'t reflect the sound.', specs: [['Range', '2–400 cm'], ['Power', '5 V']], amps: 0.015, rail: 'servo5' },
  batt: { name: '2 × 18650 batteries', cat: 'power', what: 'Two rechargeable lithium cells in series: 7.4 V.', why: 'Enough voltage for the Arduino\'s VIN and enough current for the motors.', without: 'No power.', specs: [['Voltage', '7.4 V (8.4 full)'], ['Capacity', '~2500 mAh']] },
  buck: { name: '5 V buck converter', cat: 'power', what: 'A small regulator that makes 5 V from the battery.', why: 'The servo and sensor get their own 5 V so the servo can\'t overload the Arduino.', without: 'The Arduino\'s small regulator would overheat when the servo moves.' },
  rocker: { name: 'Power switch', cat: 'power', what: 'On/off switch.', why: 'Cuts the battery so the car doesn\'t drive off your desk.', without: 'Always on.' },
  breadboard: { name: 'Mini breadboard', cat: 'hardware', what: 'A board with metal strips under the holes.', why: 'Holds the motor driver and joins wires without soldering.', without: 'You\'d have to solder every connection.' },
  plate: { name: 'Bottom plate', cat: 'printed', what: 'Printed chassis.', why: 'Carries motors, battery and caster.', without: 'Nothing to build on.', printed: { material: 'PETG', infill: '30%', time: '2 h' } },
  deck: { name: 'Top deck', cat: 'printed', what: 'Printed upper plate.', why: 'Electronics up top, easy to reach.', without: 'Crowded.', printed: { material: 'PETG', infill: '30%', time: '1 h 50 m' } },
  bracket: { name: 'Motor bracket', cat: 'printed', qty: 2, what: 'Printed L-bracket.', why: 'Holds each motor under the plate.', without: 'Motors fall off.', printed: { material: 'PETG', infill: '50%', time: '15 m each' } },
  riser: { name: 'Caster riser', cat: 'printed', what: 'Printed spacer.', why: 'Makes the car level.', without: 'Car tilts forward.', printed: { material: 'PETG', infill: '40%', time: '15 m' } },
  sonarMount: { name: 'Sensor bracket', cat: 'printed', what: 'Printed holder.', why: 'Clips the sensor onto the servo horn.', without: 'Sensor can\'t turn.', printed: { material: 'PETG', infill: '30%', time: '20 m' } },
  horn: { name: 'Servo horn', cat: 'hardware', what: 'Plastic arm on the servo shaft.', why: 'Holds the sensor bracket.', without: 'Sensor doesn\'t turn.' },
  standoff30: { name: 'Brass post 30 mm', cat: 'hardware', qty: 4, what: 'Metal spacer.', why: 'Holds the deck above the battery.', without: 'No deck.' },
  m3x30: { name: 'M3 × 30 screw', cat: 'hardware', qty: 4, what: 'Long screw.', why: 'Through the motor gearbox.', without: 'Loose motors.' },
  m3x6: { name: 'M3 × 6 screw', cat: 'hardware', qty: 12, what: 'Short screw.', why: 'Plates and brackets.', without: 'Loose parts.' },
};

const UP_R = ['deck.slotRBot', 'deck.slotRTop'], UP_L = ['deck.slotLBot', 'deck.slotLTop'];
const THRU = (side: string[]) => ['plate.passBot', 'plate.passTop', ...side];
export const CAR_POWER_WIRES: WireDef[] = [
  { id: 'b-sw', from: 'batt.+', to: 'rocker.1', color: 'red', carries: 'Battery + (7.4 V)', why: 'The switch cuts power to everything.', avoid: 'Never let + touch −.', volts: 7.4, amps: 0.6 },
  { id: 'sw-vm', via: UP_R, from: 'rocker.2', to: 'tb6612.VM', color: 'red', carries: 'Motor power (7.4 V)', why: 'The motors take their energy straight from the battery through the driver.', volts: 7.4, amps: 0.5 },
  { id: 'sw-vin', via: UP_R, from: 'rocker.2', to: 'uno.VIN', color: 'red', carries: 'Power for the Arduino', why: 'VIN feeds the Uno\'s own 5 V regulator.', volts: 7.4, amps: 0.05 },
  { id: 'sw-buck', from: 'rocker.2', to: 'buck.IN+', color: 'red', carries: 'Battery into the 5 V buck', why: 'The buck makes a separate 5 V for the servo and sensor.', volts: 7.4 },
  { id: 'g-buck', from: 'batt.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Every part shares one ground, the battery −.', volts: 0 },
  { id: 'g-uno', via: UP_R, from: 'batt.-', to: 'uno.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 'g-tb', from: 'uno.GND2', to: 'tb6612.GND', color: 'black', carries: 'Ground', why: 'The driver needs the same ground as the Arduino, so its signals make sense.', volts: 0 },
];
export const CAR_DRIVE_WIRES: WireDef[] = [
  { id: 'vcc-tb', from: 'uno.5V', to: 'tb6612.VCC', color: 'orange', carries: '5 V logic for the driver chip', why: 'Separate from VM: VCC runs the chip, VM runs the motors.', volts: 5 },
  { id: 'stby', from: 'uno.D2', to: 'tb6612.STBY', color: 'purple', carries: 'Standby (HIGH = awake)', why: 'Pulling STBY high turns the driver on.', volts: 5 },
  { id: 'pwma', from: 'uno.D5', to: 'tb6612.PWMA', color: 'yellow', carries: 'Left motor speed (PWM)', why: 'PWM = switching on and off fast. More "on" time = faster.', volts: 5 },
  { id: 'ain1', from: 'uno.D7', to: 'tb6612.AIN1', color: 'green', carries: 'Left motor direction bit 1', why: 'AIN1/AIN2 = 1/0 forward, 0/1 backward.', volts: 5 },
  { id: 'ain2', from: 'uno.D4', to: 'tb6612.AIN2', color: 'green', carries: 'Left motor direction bit 2', why: 'See AIN1.', volts: 5 },
  { id: 'pwmb', from: 'uno.D6', to: 'tb6612.PWMB', color: 'yellow', carries: 'Right motor speed (PWM)', why: 'Same as the left, for the right motor.', volts: 5 },
  { id: 'bin1', from: 'uno.D8', to: 'tb6612.BIN1', color: 'blue', carries: 'Right motor direction bit 1', why: 'Direction for the right motor.', volts: 5 },
  { id: 'bin2', from: 'uno.D12', to: 'tb6612.BIN2', color: 'blue', carries: 'Right motor direction bit 2', why: 'Direction for the right motor.', volts: 5 },
  { id: 'mla', via: THRU(UP_L), from: 'tb6612.AO1', to: 'motorL.+', color: 'red', carries: 'Left motor power', why: 'The driver switches battery power into the motor either way round.', avoid: 'If the wheel spins backwards, swap these two motor wires.', volts: 7.4, amps: 0.25 },
  { id: 'mlb', via: THRU(UP_L), from: 'tb6612.AO2', to: 'motorL.-', color: 'black', carries: 'Left motor power (other side)', why: 'A motor has two wires; the driver flips which is + to reverse it.', volts: 0 },
  { id: 'mra', via: THRU(UP_R), from: 'tb6612.BO1', to: 'motorR.+', color: 'red', carries: 'Right motor power', why: 'Same for the right side.', volts: 7.4, amps: 0.25 },
  { id: 'mrb', via: THRU(UP_R), from: 'tb6612.BO2', to: 'motorR.-', color: 'black', carries: 'Right motor power (other side)', why: 'Same.', volts: 0 },
];

export function carRun(asm: THREE.Object3D, rects: ReturnType<typeof rectOf>[], line?: (x: number, z: number) => number, start: [number, number, number] = [-300, 0, 0]): RunHooks {
  const pan = asm.userData.pan as THREE.Object3D | undefined, wheels = asm.userData.wheels as THREE.Object3D[];
  let [x, z, h] = start, mode: 'drive' | 'look' | 'turn' = 'drive', timer = 0, turnTo = 0, look = 0, lastD = 0;
  const rest = () => { [x, z, h] = start; mode = 'drive'; if (pan) pan.rotation.y = 0; };
  return {
    rest,
    controls: [{ id: 'go', label: 'Drive', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Speed', kind: 'slider', min: 0.4, max: 1.6, step: 0.1, value: 1 }],
    frame: ({ dt, params }) => {
      const v = 200 * params.speed;
      if (!params.go) { return { status: 'Parked. Switch on "Drive".', load: 0 }; }
      let status = '';
      if (line) {
        // line follower: steer toward the line using the error from the 5 sensors
        const err = line(x + Math.cos(h) * 70, z + Math.sin(h) * 70);
        h += -err * 0.012 * dt * 60 * params.speed;
        x += Math.cos(h) * v * dt; z += Math.sin(h) * v * dt;
        status = `Following the line · error ${err > 0 ? '+' : ''}${err.toFixed(1)}`;
      } else {
        lastD = rayDist(x + Math.cos(h) * 70, z + Math.sin(h) * 70, h + (pan?.rotation.y ?? 0) * -1, rects) / 10;
        if (mode === 'drive') {
          if (pan) pan.rotation.y *= 0.9;
          const ahead = rayDist(x + Math.cos(h) * 70, z + Math.sin(h) * 70, h, rects) / 10;
          if (ahead < 22) { mode = 'look'; timer = 0; }
          else { x += Math.cos(h) * v * dt; z += Math.sin(h) * v * dt; }
          status = `Driving · ${ahead.toFixed(0)} cm to the nearest thing ahead`;
        } else if (mode === 'look') {
          timer += dt;
          if (pan) pan.rotation.y = timer < 0.6 ? 1.1 : timer < 1.2 ? -1.1 : 0;
          if (timer > 1.3) {
            const left = rayDist(x, z, h - 1.2, rects), right = rayDist(x, z, h + 1.2, rects);
            look = left > right ? -1 : 1; turnTo = h + look * Math.PI / 2; mode = 'turn';
          }
          status = `Blocked! Looking ${timer < 0.6 ? 'left' : 'right'}…`;
        } else {
          const step = Math.sign(turnTo - h) * 2.4 * dt;
          if (Math.abs(turnTo - h) <= Math.abs(step)) { h = turnTo; mode = 'drive'; } else h += step;
          status = `Turning ${look < 0 ? 'left' : 'right'} toward the open side`;
        }
      }
      asm.position.set(x, 0, z); asm.rotation.y = -h;
      wheels?.forEach(w => { w.rotation.z -= (mode === 'turn' ? 0.5 : 1) * v * dt / 32.5; });
      void lastD;
      return { status, load: mode === 'drive' || line ? params.speed : 0.6 };
    },
  };
}

export const car: ProjectDef = {
  id: 'car', name: 'Obstacle-avoiding car', tagline: 'A two-wheel robot car that looks around with an ultrasonic "head" and drives itself around obstacles.',
  category: 'Wheeled robots', level: 'Beginner', time: '1 weekend', brain: 'Arduino Uno', sensors: ['Ultrasonic distance'],
  howItWorks: [
    'Two motors drive two wheels. Spinning one faster than the other steers the car, like a tank.',
    'The Arduino can\'t power motors directly, so a motor driver does the heavy lifting.',
    'An ultrasonic sensor on a little servo measures distance by timing an echo.',
    'Clear ahead? Drive. Something close? Stop, look left and right, turn toward the open side.',
  ],
  sequence: [['Uno', 'Pan servo', 'point left / ahead / right'], ['Uno', 'Sonar', 'TRIG'], ['Sonar', 'Uno', 'ECHO: distance'], ['Uno', 'Uno', 'decide: go, slow, or turn'], ['Uno', 'Motor driver', 'PWM speed + direction pins'], ['Motor driver', 'Motors', 'battery power, switched']],
  build: () => {
    const b = roverDef.build();
    hideDecor(b.asm, ['jumpers', 'wiring']);
    const props = new THREE.Group();
    const walls = [block(1800, 120, 20, 300, -700), block(1800, 120, 20, 300, 700), block(20, 120, 1400, -600, 0), block(20, 120, 1400, 1200, 0), block(160, 120, 160, 500, -150), block(200, 120, 120, 250, 360), block(140, 120, 220, 900, 250)];
    walls.forEach(w => props.add(w));
    return { asm: b.asm, camera: b.camera, target: b.target, props, run: carRun(b.asm.root, walls.map(rectOf)) };
  },
  parts: CAR_PARTS,
  nameOf: inst => ({ motorL: 'Left motor', motorR: 'Right motor', wheelL: 'Left wheel', wheelR: 'Right wheel' } as Record<string, string>)[inst] ?? null,
  rails: [
    { id: 'batt', name: 'Battery (2 × 18650)', volts: 7.4, capA: 5, from: '', kind: 'battery', cells: 2, mAh: 2500 },
    { id: 'logic', name: 'Uno 5 V (on-board regulator)', volts: 5, capA: 0.5, from: 'batt', kind: 'linear', dropout: 1.1, vinMax: 20 },
    { id: 'servo5', name: 'Servo & sensor 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
  ],
  wires: [...CAR_POWER_WIRES, ...CAR_DRIVE_WIRES,
    { id: 'sv', from: 'sg90.plug', to: 'uno.D10', color: 'orange', carries: 'Servo signal (its red/brown go to the 5 V buck)', why: 'The Arduino tells the servo which way to point the sensor.', volts: 5 },
    { id: 'so-v', from: 'buck.OUT+', to: 'hcsr04.VCC', color: 'red', carries: '5 V for the sensor', why: 'The HC-SR04 needs 5 V.', volts: 5, amps: 0.015 },
    { id: 'so-g', from: 'buck.OUT-', to: 'hcsr04.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'so-t', from: 'uno.A0', to: 'hcsr04.TRIG', color: 'green', carries: 'Trigger: "ping now"', why: 'A 10 µs pulse starts a measurement. Analog pins work as normal digital pins too.', volts: 5 },
    { id: 'so-e', from: 'hcsr04.ECHO', to: 'uno.A1', color: 'white', carries: 'Echo: pulse as long as the sound\'s trip', why: 'The Uno is a 5 V board, so no divider is needed here (unlike an ESP32).', volts: 5 },
  ],
  steps: [
    { title: 'The chassis plate', say: 'Everything is built on one printed plate.', why: 'Motors hang underneath; electronics go on a deck above.', add: ['plate'] },
    { title: 'Motors on brackets', say: 'Each motor hangs under the plate on a printed bracket, held by two long screws through the gearbox.', why: 'The gearbox face is strong; the motor can is thin metal.', add: ['ttmotor', 'bracket', 'm3x30'] },
    { title: 'Wheels and caster', say: 'Push the wheels onto the motor shafts. A ball caster at the back is the third leg.', why: 'Two driven wheels plus a free-rolling ball: simple and stable.', add: ['wheel', 'riser', 'caster'] },
    { title: 'Battery, switch and 5 V buck', say: 'Battery + goes through the switch. A small buck makes 5 V for the servo and sensor.', why: 'Motors, Arduino and servo each get power from a place that can handle it.', careful: 'Set the buck to 5.0 V with a meter before connecting anything.', add: ['batt', 'rocker', 'buck'], wires: ['b-sw', 'sw-buck', 'g-buck'] },
    { title: 'Deck and Arduino', say: 'Four posts hold the deck. The Arduino sits on top, powered from the switch into VIN.', why: 'VIN accepts 7–12 V and the Uno makes its own 5 V.', add: ['standoff30', 'deck', 'm3x6', 'nylonSpacer', 'uno'], wires: ['sw-vin', 'g-uno'] },
    { title: 'Motor driver', say: 'The TB6612 goes on the mini breadboard. It gets motor power (VM), logic power (VCC) and ground.', why: 'VM is the big power for the motors. VCC is tiny power for the chip. Two different jobs.', add: ['breadboard', 'tb6612'], wires: ['sw-vm', 'g-tb', 'vcc-tb', 'stby'], code: [[3, 6]] },
    { title: 'Speed and direction wires', say: 'Three wires per motor: one for speed (PWM) and two for direction.', why: 'PWM pins (~) can switch on and off very fast. The direction pair picks forwards or backwards.', careful: 'Pins 9 and 10 can\'t do PWM while the Servo library runs. That\'s why we use 5 and 6.', wires: ['pwma', 'ain1', 'ain2', 'pwmb', 'bin1', 'bin2'], code: [[9, 13]] },
    { title: 'Motor wires', say: 'Each motor\'s two wires go to the driver\'s outputs.', why: 'The driver flips which side gets + to make the wheel go backwards.', careful: 'If a wheel runs backwards, swap its two wires.', wires: ['mla', 'mlb', 'mra', 'mrb'] },
    { title: 'Servo and ultrasonic head', say: 'The servo goes in the deck. The sensor clips onto it with a printed bracket.', why: 'Turning the head lets one sensor look left, ahead and right.', careful: 'Centre the servo (90°) before fitting the horn, so "ahead" really is ahead.', add: ['sg90', 'horn', 'sonarMount', 'hcsr04'], wires: ['sv', 'so-v', 'so-g', 'so-t', 'so-e'], code: [[15, 19]] },
    { title: 'Upload and drive', say: 'Switch on and upload. It drives, slows near walls, looks around and turns.', why: 'The loop runs again and again: measure → decide → move.', power: true, code: [[21, 37]] },
  ],
  code: {
    file: 'car.ino', lines: [
      L('#include <Servo.h>', 'Library that makes servo pulses.'),
      L(''),
      L('const int STBY = 2;', 'Driver on/off pin.'),
      L('const int PWMA = 5, AIN1 = 7, AIN2 = 4;', 'Left motor: speed pin + two direction pins.'),
      L('const int PWMB = 6, BIN1 = 8, BIN2 = 12;', 'Right motor.'),
      L('const int TRIG = A0, ECHO = A1;', 'Ultrasonic sensor pins.'),
      L('Servo head;', 'The servo that turns the sensor.'),
      L(''),
      L('void motor(int pwm, int a, int b, int speed) {', 'speed from −255 (full back) to 255 (full forward).'),
      L('  digitalWrite(a, speed > 0); digitalWrite(b, speed < 0);', 'Direction: which of the two pins is HIGH.'),
      L('  analogWrite(pwm, min(abs(speed), 180));', 'Speed: PWM duty. Capped at 180/255 ≈ 70%: the motors are rated 6 V and a full battery gives 8.4 V.'),
      L('}'),
      L('void drive(int left, int right) { motor(PWMA, AIN1, AIN2, left); motor(PWMB, BIN1, BIN2, right); }', 'Both wheels. Different speeds = turning.'),
      L(''),
      L('long cm() {', 'Measure distance once.'),
      L('  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);', 'Ping!'),
      L('  return pulseIn(ECHO, HIGH, 25000) / 58;', 'Echo time ÷ 58 = centimetres.'),
      L('}'),
      L('long lookAt(int deg) { head.write(deg); delay(250); return cm(); }', 'Turn the head, wait for it to arrive, measure.'),
      L(''),
      L('void setup() {'),
      L('  for (int p : {STBY, PWMA, AIN1, AIN2, PWMB, BIN1, BIN2, TRIG}) pinMode(p, OUTPUT);', 'All these pins are outputs.'),
      L('  digitalWrite(STBY, HIGH);', 'Wake the driver.'),
      L('  head.attach(10); head.write(90);', 'Servo on pin 10, looking straight ahead.'),
      L('}'),
      L(''),
      L('void loop() {'),
      L('  long ahead = lookAt(90);', 'How far is the thing in front?'),
      L('  if (ahead > 22) { drive(150, 150); return; }', 'Far enough: drive forward at speed 150 and start the loop again.'),
      L('  drive(0, 0);', 'Too close: stop.'),
      L('  long left = lookAt(160), right = lookAt(20);', 'Look left, then right.'),
      L('  head.write(90);'),
      L('  if (left > right) drive(-140, 140);', 'More room on the left: spin left (left wheel back, right forward).'),
      L('  else drive(140, -140);', 'Otherwise spin right.'),
      L('  delay(350);', 'Turn for about a quarter turn.'),
      L('  drive(0, 0);'),
      L('}'),
      L(''),
    ],
  },
  breaks: [
    { title: 'One wheel spins backwards', see: 'The car circles instead of going straight.', why: 'That motor\'s two wires are swapped.', fix: 'Swap the motor\'s two wires (or swap AIN1/AIN2 in code).' },
    { title: 'Arduino resets when the motors start', see: 'The servo twitches and the car stutters.', why: 'Motors pull a burst of current and the battery voltage dips.', fix: 'Charged batteries, short thick power wires, a 470 µF capacitor across VM.' },
    { title: 'Sensor sees phantom walls', see: 'It stops for no reason.', why: 'The sensor is tilted toward the floor or a wire is in front of it.', fix: 'Mount it level and keep cables behind it.' },
    { title: 'Using pins 9/10 for speed', see: 'One motor won\'t change speed.', why: 'The Servo library takes over the timer for pins 9 and 10.', fix: 'Use 5 and 6 for PWM, as in this build.' },
  ],
};
