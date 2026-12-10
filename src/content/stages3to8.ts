import type { Stage } from './types';
import { driverBuild, servoFirst, servoPower, servoStall } from './stage4builds';
import { analogBuild, buttonBuild, commonGround, millisBuild, pinOverload, unoFirst } from './stage3builds';
import { P, batt } from './types';

export const stage3: Stage = {
  id: 's3', n: 3, title: 'Microcontrollers & code', color: '#3d9be2', depth: 'full',
  tools: [{ href: '#/hardware', title: 'Real hardware: your Uno over USB', minutes: 20, what: 'Hardware' }],
  tagline: 'A live Arduino Uno on the breadboard: write sketches, upload, and watch pins drive real circuits.',
  next: ['Servo library + PCA9685 over I²C', 'I²C sensors (MPU6050), ultrasonic distance (HC-SR04)', 'ESP32 with 3.3 V logic and Wi-Fi'],
  lessons: [
    {
      id: 's3-what-mcu', title: 'What a microcontroller is', minutes: 10, kind: 'concept', widget: 'logic-levels',
      summary: 'A whole tiny computer on one chip, and the electrical limits of its pins.',
      body: [
        'An **Arduino Uno** is a board built around an **ATmega328P** microcontroller: an 8-bit CPU at 16 MHz with 32 KB flash (your program), 2 KB RAM, and timers, ADC and serial hardware. The rest of the board is support: USB-to-serial chip, 5 V regulator, crystal, reset button.',
        'Each digital pin is a switch your code controls: drive it **HIGH (5 V)** or **LOW (0 V)**, or read whether something outside is pulling it high or low.',
        { h: 'Electrical limits you must respect' },
        { table: [
          ['Spec', 'ATmega328P (Uno)', 'ESP32'],
          ['Logic voltage', '5 V', '3.3 V (not 5 V tolerant)'],
          ['Per-pin current', '20 mA recommended, 40 mA abs. max', '~20 mA recommended (40 mA abs. max)'],
          ['Total chip current', '200 mA', 'depends on rail; keep it low'],
          ['ADC', '10-bit (0–1023)', '12-bit (0–4095), noticeably non-linear'],
        ] },
        { why: 'A pin can light one LED. It cannot run a motor, a servo or a relay coil. Those need a transistor/MOSFET/driver (Stage 2) and their own power supply. A motor on a pin either does nothing, resets the board, or kills the pin.', title: 'Why pins can\'t power motors' },
        { warn: 'Feeding a 5 V signal into an ESP32 pin exceeds its rating. It often "works" for a while, then the pin dies. Use a level shifter or a voltage divider (e.g. 1 k / 2 k) on any 5 V output going into a 3.3 V input, such as an HC-SR04 echo pin.' },
      ],
      quiz: [
        { q: 'Can an Uno pin drive an SG90 servo\'s power directly?', options: ['Yes', 'No: signal from the pin, power from a separate 5–6 V supply'], answer: 1, why: 'A pin supplies ~20 mA. A servo can pull hundreds of mA to over 1 A while moving.' },
        { q: 'HC-SR04 echo outputs 5 V. You connect it to an ESP32. You need…', options: ['Nothing', 'A level shifter or divider', 'A bigger resistor on trigger'], answer: 1, why: 'ESP32 inputs are 3.3 V devices.' },
      ],
    },
    {
      id: 's3-blink', title: 'Your first sketch: setup, loop, digitalWrite', minutes: 12, kind: 'concept', widget: 'arduino-blink',
      summary: 'Step through Blink line by line and watch the pin change.',
      body: [
        'An Arduino program ("sketch") has two required functions:',
        { list: ['`setup()` runs once at power-up or reset: configure pins and start Serial.', '`loop()` runs forever, over and over, as fast as it can.'] },
        'Step through the code on the right. Watch the highlighted line, pin 13\'s state, and the elapsed time.',
        { code: 'void setup() {\n  pinMode(13, OUTPUT);     // make pin 13 an output\n}\n\nvoid loop() {\n  digitalWrite(13, HIGH);  // 5 V on pin 13: LED on\n  delay(1000);             // do NOTHING for 1000 ms\n  digitalWrite(13, LOW);   // 0 V: LED off\n  delay(1000);\n}' },
        { why: '`delay()` freezes the whole CPU. While it waits, no buttons are read, no sensors are checked and no servos are updated. Fine for Blink; a disaster for a robot. Lesson 6 shows the `millis()` pattern that replaces it.', title: 'The hidden cost of delay()' },
        'On a real Uno, pin 13 already has an LED (with resistor) on the board, labelled **L**. For an external LED: pin → 220 Ω → LED anode, cathode → GND.',
      ],
      quiz: [{ q: 'How often does setup() run?', options: ['Every loop', 'Once, at start/reset', 'Every 1000 ms'], answer: 1, why: 'setup() runs once; loop() repeats forever.' }],
    },
    unoFirst,
    pinOverload,
    {
      id: 's3-inputs', title: 'Inputs: digitalRead, pull-ups, debouncing', minutes: 12, kind: 'concept', widget: 'arduino-button',
      summary: 'Why an unconnected pin reads garbage, and the one-word fix: INPUT_PULLUP.',
      body: [
        'Set a pin as `INPUT` and `digitalRead()` tells you whether it\'s near 5 V (HIGH) or near 0 V (LOW). But a pin connected to **nothing** is **floating**: its tiny input capacitance picks up noise from your hand, nearby wires and mains hum, and it reads randomly.',
        { h: 'Pull-up and pull-down resistors' },
        'Give the pin a default with a weak resistor (~10 kΩ): **pull-up** to 5 V (reads HIGH until a button connects it to GND) or **pull-down** to GND. The ATmega has built-in ~20–50 kΩ pull-ups: `pinMode(2, INPUT_PULLUP)`. Then wire the button between pin and GND, and **pressed reads LOW**.',
        { code: 'void setup() {\n  pinMode(2, INPUT_PULLUP);\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  bool pressed = digitalRead(2) == LOW;  // inverted logic\n  digitalWrite(13, pressed ? HIGH : LOW);\n}' },
        { h: 'Bounce' },
        'A mechanical contact chatters for ~1–10 ms when pressed. Code that counts presses sees 5–20 presses instead of one. Fixes: ignore changes for 20–50 ms after the first one (software debounce), or add an RC filter (10 kΩ + 100 nF, τ = 1 ms).',
        { why: 'Pull-ups are preferred because GND is the most reliable reference in a system and the button wiring is simpler: one side to GND, no extra 5 V wires running to switches.', title: 'Why pull-up beats pull-down in practice' },
      ],
      quiz: [{ q: 'With INPUT_PULLUP and a button to GND, a pressed button reads…', options: ['HIGH', 'LOW', 'Random'], answer: 1, why: 'The button connects the pin to GND, overpowering the weak pull-up.' }],
    },
    buttonBuild,
    {
      id: 's3-analog', title: 'Analog input: the ADC and map()', minutes: 12, kind: 'concept', widget: 'arduino-analog',
      summary: 'Turning a voltage into a number, and a number into a brightness.',
      body: [
        'Pins **A0–A5** connect to a 10-bit **analog-to-digital converter**. It splits 0–5 V into 1024 steps (0–1023), about **4.9 mV per step**.',
        { eq: 'reading = V / 5 × 1023        V = reading × 5 / 1023' },
        '`map(x, inLow, inHigh, outLow, outHigh)` rescales one range to another using integer maths. `analogWrite(pin, 0–255)` outputs PWM (next lesson).',
        { code: 'int raw = analogRead(A0);               // 0..1023 from a pot or LDR divider\nint bright = map(raw, 0, 1023, 0, 255);  // rescale\nanalogWrite(9, bright);                   // PWM pin 9' },
        { why: 'The ADC measures relative to its reference (5 V from USB, which might really be 4.7 V). For accurate readings, use the internal 1.1 V reference with a divider, or measure the supply. ESP32\'s ADC is noisy and non-linear near the rails: calibrate it or average many samples.', title: 'Why readings drift' },
      ],
      quiz: [{ q: 'analogRead returns 512 on an Uno (5 V reference). The voltage is about…', options: ['0.5 V', '2.5 V', '5.12 V'], answer: 1, why: '512/1023 × 5 ≈ 2.5 V.' }],
    },
    analogBuild,
    {
      id: 's3-pwm', title: 'PWM: faking analog with fast switching', minutes: 12, kind: 'concept', widget: 'pwm',
      summary: 'How analogWrite dims LEDs and controls motor speed, and how servos use PWM differently.',
      body: [
        'A digital pin can only be 0 V or 5 V. **Pulse-width modulation** switches it on and off very fast. The fraction of time it\'s on is the **duty cycle**. LEDs and motors respond to the *average*.',
        { eq: 'Vavg = duty × Vhigh        (50% of 5 V = 2.5 V average)' },
        { list: [
          'Uno PWM pins: **3, 5, 6, 9, 10, 11** (marked ~). Frequency ~490 Hz (pins 5, 6: ~980 Hz).',
          '`analogWrite(pin, 0..255)`: 0 = always off, 255 = always on.',
          'Motors: PWM → MOSFET/driver gate, not straight to the motor.',
        ] },
        { why: 'Hobby servos also use pulses, but the information is the pulse WIDTH (1–2 ms) repeated every 20 ms, not the duty cycle. Use the Servo library, not analogWrite, for servos. That\'s Stage 5.', title: 'Servo PWM is different' },
        { why: 'Switching is efficient: a fully-on or fully-off transistor wastes almost nothing (Stage 2). A "half-on" transistor making 2.5 V would burn energy as heat. PWM keeps the transistor in its cool states and lets the load do the averaging.', title: 'Why switch at all instead of outputting 2.5 V?' },
      ],
      quiz: [{ q: 'analogWrite(9, 64) on 5 V gives an average of about…', options: ['0.64 V', '1.25 V', '3.2 V'], answer: 1, why: '64/255 ≈ 25% × 5 V ≈ 1.25 V.' }],
    },
    {
      id: 's3-millis', title: 'Doing many things at once: millis() and state machines', minutes: 15, kind: 'concept',
      summary: 'The structure every robot program needs: non-blocking timing.',
      body: [
        'A robot must read sensors, update servos and listen for commands *simultaneously*. With `delay()` it can\'t. The fix: check the clock, and only act when enough time has passed.',
        { code: 'unsigned long lastBlink = 0;\nbool ledOn = false;\n\nvoid loop() {\n  unsigned long now = millis();       // ms since power-up\n\n  if (now - lastBlink >= 500) {       // every 500 ms…\n    lastBlink = now;\n    ledOn = !ledOn;\n    digitalWrite(13, ledOn);\n  }\n\n  readSensors();      // these run thousands of times per second\n  updateServos();\n  handleSerial();\n}' },
        { h: 'State machines' },
        'Robot behaviour is best written as **states** (IDLE, WALKING, TURNING, AVOIDING) with rules for switching between them. Each loop: look at the current state, do a small step of work, maybe change state. No waiting.',
        { code: 'enum State { IDLE, FORWARD, AVOID };\nState state = IDLE;\n\nvoid loop() {\n  float d = readDistanceCm();\n  switch (state) {\n    case IDLE:    if (buttonPressed()) state = FORWARD; break;\n    case FORWARD: drive(150, 150); if (d < 20) { state = AVOID; t0 = millis(); } break;\n    case AVOID:   drive(-120, 120); if (millis() - t0 > 600) state = FORWARD; break;\n  }\n}' },
        { why: '`now - lastBlink >= 500` keeps working when millis() overflows after ~49.7 days, because unsigned subtraction wraps correctly. `now >= lastBlink + 500` does not. Always subtract.', title: 'Why subtract instead of compare?' },
      ],
      quiz: [{ q: 'Why is delay() a problem in a walking robot?', options: ['It uses too much RAM', 'It blocks everything else while waiting', 'It\'s inaccurate'], answer: 1, why: 'While delayed, sensors aren\'t read and servos aren\'t updated.' }],
    },
    millisBuild,
    commonGround,
  ],
};

export const stage4: Stage = {
  id: 's4', n: 4, title: 'Motors, drivers & power', color: '#e2483d', depth: 'full',
  tagline: 'DC motors, H-bridges, servos, torque, batteries and regulators: what makes robots move without browning out.',
  next: ['PCA9685 16-servo driver over I²C', 'Buck converter / UBEC parts and a power-budget planner for your hexapod BOM'],
  lessons: [
    {
      id: 's4-dc-motor', title: 'DC motors: stall current and back-EMF', minutes: 12, kind: 'build',
      summary: 'Why motors pull a huge spike when they start, and what that does to your battery.',
      setup: () => [batt(6, 0.3), P('wire', ['tp:4', 'a:4']), P('switch', ['b:4', 'b:8'], { closed: 0 }, 'swm'), P('motor', ['c:8', 'tn:10'], { ohms: 6 }, 'm1')],
      meter: { mode: 'A200m' },
      body: [
        'A DC motor is a coil spinning in a magnetic field. Spinning makes it act like a generator that pushes *back* against the supply: **back-EMF**, proportional to speed.',
        { eq: 'I = (Vsupply − Vback-EMF) / Rcoil' },
        { list: [
          '**Starting / stalled**: speed = 0, so back-EMF = 0 and current = V/R. A TT gear-motor at 6 V draws ~1 A.',
          '**Free-running**: back-EMF nearly cancels the supply and current drops to ~0.15–0.2 A.',
          '**Loaded**: speed drops, back-EMF drops, current rises. Current tells you how hard the motor is working.',
        ] },
        'Close the switch and watch the motor current spike and settle in the inspector. To measure it with the meter, remove the switch\'s wire and insert the meter in series. The 200 mA range may overflow at start-up, which is a real lesson about meter ranges.',
        { why: 'Two motors starting together can draw 2+ A for ~100 ms. If the microcontroller shares that battery, its voltage dips and it resets. Fixes: separate battery (or regulator) for logic, a big capacitor across motor power, ramped PWM start, and a shared ground.', title: 'Why robots reset when motors start' },
      ],
      tasks: [{ text: 'Run the motor and watch it reach speed.', check: c => (c.res?.parts['m1']?.rpm ?? 0) > 150 }],
    },
    {
      id: 's4-hbridge', title: 'Direction: the H-bridge', minutes: 12, kind: 'concept', widget: 'hbridge',
      summary: 'Four switches let you reverse a motor. Two wrong ones short your battery.',
      body: [
        'A MOSFET can turn a motor on, but it can\'t reverse it. To reverse, swap which motor terminal sees + and which sees −. An **H-bridge** uses four switches arranged like the letter H.',
        { list: ['S1 + S4 closed → forward', 'S2 + S3 closed → reverse', 'S1 + S3 (or S2 + S4) closed → **shoot-through**: a dead short across the supply.', 'S3 + S4 closed → **brake**: the motor\'s own back-EMF stops it fast.'] },
        { h: 'Driver chips' },
        { table: [
          ['Driver', 'Type', 'Voltage drop', 'Current', 'Notes'],
          ['L298N', 'BJT', '~2–3 V lost!', '2 A', 'Cheap, hot, inefficient. A 6 V battery gives the motor ~4 V.'],
          ['TB6612FNG', 'MOSFET', '~0.2 V', '1.2 A (3.2 A peak)', 'Best for small robots. 2 motors per chip.'],
          ['DRV8833', 'MOSFET', '~0.2 V', '1.5 A', 'Tiny, good for 2-motor rovers on 1S–2S LiPo.'],
        ] },
        { why: 'Driver chips include logic that makes shoot-through impossible from the input pins, plus thermal shutdown and built-in flyback diodes. Building an H-bridge from discrete MOSFETs is a good exercise but easy to get wrong.', title: 'Why use a chip instead of four transistors' },
      ],
      quiz: [{ q: 'Why does an L298N-driven rover feel weak on 6 V?', options: ['The motors are bad', 'The L298N\'s BJTs drop ~2–3 V', 'PWM frequency'], answer: 1, why: 'Its bipolar output stages lose a lot of voltage. MOSFET drivers like the TB6612 lose very little.' }],
    },
    driverBuild,
    {
      id: 's4-servos', title: 'Servos: position control in a box', minutes: 15, kind: 'concept', widget: 'servo',
      summary: 'Motor + gearbox + pot + controller. How the pulse sets the angle, and why servos brown out boards.',
      body: [
        'A hobby servo contains a small DC motor, a gearbox, a **potentiometer** on the output shaft, and a control chip. You send a target angle; the chip compares it with the pot reading and drives the motor until they match. That\'s a **closed-loop** controller.',
        { h: 'The signal' },
        'Every **20 ms (50 Hz)**, a pulse. Its **width** sets the angle: ~1.0 ms → 0°, 1.5 ms → 90°, 2.0 ms → 180°. Many SG90/MG90S need ~0.5–2.4 ms for the full range. Calibrate each servo: they vary.',
        { table: [
          ['Servo', 'Gears', 'Torque (approx.)', 'Stall current', 'Use'],
          ['SG90', 'Plastic', '~1.8 kg·cm @ 4.8 V', '~0.65 A', 'Light pan/tilt, grippers, learning'],
          ['MG90S', 'Metal', '~2.0–2.2 kg·cm', '~0.7 A', 'Small hexapods/quadrupeds (marginal)'],
          ['MG996R', 'Metal', '~9–11 kg·cm', '~2.5 A', 'Arms, larger walkers'],
        ] },
        { warn: 'Torque and current figures for these cheap servos vary a lot between sellers and clones. Treat them as rough and test yours.' },
        { why: '18 servos (a hexapod) × up to 0.7 A each = over 12 A worst case. That needs a dedicated 5–6 V supply (a high-current BEC or buck converter from a 2S LiPo), thick wires, and a shared ground with the controller. Never power servos from the Arduino 5 V pin.', title: 'Why servo power is the #1 hexapod problem' },
        'The **PCA9685** board generates 16 servo pulse channels over I²C, so your microcontroller only sends target angles and stays free for everything else.',
      ],
      quiz: [{ q: 'A servo gets a 1.5 ms pulse every 20 ms. Where does it go?', options: ['0°', '~90° (centre)', '180°'], answer: 1, why: '1.5 ms is the centre position.' }],
    },
    servoFirst,
    servoPower,
    servoStall,
    {
      id: 's4-torque', title: 'Torque: will it lift?', minutes: 15, kind: 'concept', widget: 'torque',
      summary: 'Torque = force × distance. The most important number when choosing servos for a walking robot.',
      body: [
        '**Torque** is rotational force: a force acting at a distance from a pivot. Servo torque is quoted in **kg·cm**: it can hold 1 kg on an arm 1 cm long, or 0.5 kg at 2 cm.',
        { eq: 'τ = m × g × d     (kg·cm shortcut: τ = mass[kg] × horizontal distance[cm])' },
        'For a walking robot, the worst case is usually the **femur (thigh) servo** holding the body up while only some legs touch the ground: 3 legs in a hexapod tripod gait. The torque it needs depends on the **horizontal** distance from the joint to the foot, so splayed legs need far more torque than tucked legs.',
        { why: 'Design to about 50% of stall torque. A servo near stall draws maximum current, heats up, and its gears wear fast. Plastic SG90 gears strip. If the calculator shows > 50%, shorten the legs, lighten the robot, or use bigger servos.', title: 'Why the 50% rule' },
        'Use the calculator with your planned build: total mass (frame + 18 servos + battery + electronics) and leg reach.',
      ],
      quiz: [{ q: 'You double the leg\'s horizontal reach. The femur torque needed…', options: ['Halves', 'Stays the same', 'Doubles'], answer: 2, why: 'τ = F × d. Double d, double the torque.' }],
    },
    {
      id: 's4-batteries', title: 'Batteries, regulators and power budgets', minutes: 15, kind: 'concept', widget: 'battery',
      summary: 'LiPo vs 18650 vs AA, C-ratings, buck vs linear regulators, and one ground for everything.',
      body: [
        { table: [
          ['Chemistry', 'Per cell', 'Strength', 'Watch out'],
          ['Alkaline AA', '1.5 V → ~1.0 V', 'Easy to buy', 'High internal resistance; sags under motor load'],
          ['NiMH AA', '1.2 V', 'Rechargeable, safe', 'Moderate current'],
          ['Li-ion 18650', '3.6–3.7 V (4.2 full, ~3.0 empty)', 'High capacity', 'Needs protection or a BMS; check the max discharge rating'],
          ['LiPo pack', '3.7 V/cell (1S, 2S = 7.4 V…)', 'Huge current (C-rating)', 'Fire risk if shorted, punctured or over-discharged; use a balance charger'],
        ] },
        { h: 'C-rating' },
        'Max current = capacity × C. A 1500 mAh 20C LiPo can deliver 1.5 × 20 = 30 A. For a hexapod, this is why LiPo packs are popular.',
        { h: 'Regulators' },
        { list: [
          '**Linear** (AMS1117, 7805): burns off the extra voltage as heat. P = (Vin − Vout) × I. From 7.4 V to 5 V at 2 A wastes 4.8 W: it will overheat.',
          '**Buck converter** (switching): ~85–95% efficient. Use one for servo and motor power.',
          '**BEC / UBEC**: a buck converter sold for RC models, rated 3–10 A at 5–6 V. Ideal for servo banks.',
        ] },
        { why: 'Voltages are only meaningful relative to a reference. If the servo supply\'s ground and the Arduino\'s ground aren\'t connected, the servo can\'t "see" the 5 V signal pulses, because there\'s no shared 0 V to measure them against. Separate supplies, ONE common ground.', title: 'Why all grounds must connect' },
        { warn: 'Never discharge a LiPo cell below ~3.0–3.3 V, never charge it unattended, and store it at ~3.8 V per cell. Use a low-voltage alarm on robots.' },
      ],
      quiz: [
        { q: 'AMS1117 from 7.4 V to 5 V at 1.5 A dissipates…', options: ['0.36 W', '3.6 W', '7.5 W'], answer: 1, why: '(7.4 − 5) × 1.5 = 3.6 W, far too much for a small SOT-223 package.' },
        { q: 'Servos on a separate battery, signal from an Arduino. What must you connect?', options: ['Nothing else', 'The grounds of both supplies', 'The two + terminals'], answer: 1, why: 'Signals need a shared 0 V reference.' },
      ],
    },
  ],
};

export const stage5: Stage = {
  id: 's5', n: 5, title: 'Mechanics, CAD & 3D', color: '#8a4fc7', depth: 'explainers',
  tagline: 'From a sketch to a printable part: coordinates, tolerances, parametric CAD and design-for-printing.',
  next: ['Servo-bracket and leg design walkthrough exportable to STL', 'Assemblies with joints (Onshape-style mates)', 'Exporting URDF/MJCF for simulation'],
  lessons: [
    {
      id: 's5-frames', title: 'Coordinates, units and tolerances', minutes: 10, kind: 'concept',
      summary: 'Everything mechanical lives in a coordinate frame. Agree on axes before you agree on anything else.',
      body: [
        'Robots are described in **coordinate frames**: an origin and three axes (X, Y, Z). The **right-hand rule**: point your right index finger along X and middle finger along Y, and your thumb points along Z. Robotics (ROS, URDF) usually uses **X forward, Y left, Z up**.',
        'Each joint has its own frame. A leg is a chain of frames: body → hip → knee → foot. **Kinematics** (Stage 7) is the maths of moving between them.',
        { h: 'Units' },
        'CAD and 3D printing use **millimetres**. Robot software (ROS, MuJoCo) uses **metres, radians, kilograms, seconds**. Unit mismatches are a classic bug: a URDF in mm makes a robot 1000× too big.',
        { h: 'Tolerances: real parts aren\'t perfect' },
        { list: [
          'FDM printers are accurate to roughly ±0.1–0.3 mm. Holes print **smaller** than designed.',
          'M3 screw clearance hole: design **3.2–3.4 mm**. Pressing into plastic: ~2.8–2.9 mm.',
          'Two parts that slide together need ~0.2–0.4 mm gap. A press-fit needs ~0–0.1 mm.',
          'Measure the actual part (calipers) before you design around it. The SG90 body is ~22.8 × 12.2 mm, but clones vary.',
        ] },
        { why: 'Plastic melts outward as it\'s laid down, so internal features (holes) shrink and external features grow. Print a small tolerance-test coupon once for your printer and reuse the numbers.', title: 'Why holes come out small' },
      ],
      quiz: [{ q: 'In ROS/URDF, the standard axis convention is…', options: ['X right, Y up, Z out of screen', 'X forward, Y left, Z up'], answer: 1, why: 'REP-103: X forward, Y left, Z up, right-handed.' }],
    },
    {
      id: 's5-parametric', title: 'Parametric CAD: sketch → constrain → extrude', minutes: 20, kind: 'concept', widget: 'cad',
      summary: 'Build a servo mounting bracket from parameters, see it in 3D, and export an STL.',
      body: [
        'Every mechanical CAD tool (Fusion 360, Onshape, FreeCAD, SolidWorks) works the same way:',
        { list: [
          '**Sketch** a 2D profile on a plane: lines, circles, arcs.',
          '**Constrain** it with dimensions (60 mm) and relationships (parallel, concentric, equal). A fully constrained sketch has no ambiguity left.',
          '**Feature**: turn the sketch into 3D: extrude, revolve, cut, fillet, shell.',
          '**Parameters** drive everything, so changing one number (servo width) updates the whole part.',
        ], ordered: true },
        'The widget on the right is a tiny parametric modeller. Change parameters and watch the sketch and solid update. Toggle **Sketch** to see the 2D profile the solid is extruded from. Export the STL and you could slice and print it today.',
        { why: 'Robots change constantly. Design "servo_width = 22.8" once and every bracket, cutout and spacing follows when you switch from SG90 to MG996R. Drawing with fixed numbers means redrawing everything.', title: 'Why parametric instead of just drawing' },
        { h: 'Which tool?' },
        { table: [
          ['Tool', 'Good for', 'Cost'],
          ['Tinkercad', 'First week: boxes and holes', 'Free, browser'],
          ['Onshape', 'Real parametric CAD in a browser, assemblies with mates', 'Free for public projects'],
          ['Fusion 360', 'Full CAD + CAM + simulation', 'Free personal licence (limited)'],
          ['FreeCAD', 'Open source, offline', 'Free'],
          ['KiCad', 'PCBs (Stage 8), exports 3D models of boards', 'Free'],
        ] },
      ],
      quiz: [{ q: 'A "fully constrained" sketch means…', options: ['It is extruded', 'Every line\'s size and position is defined', 'It has no holes'], answer: 1, why: 'Nothing can move without changing a dimension, so the design is unambiguous.' }],
    },
    {
      id: 's5-printing', title: 'Designing for 3D printing', minutes: 12, kind: 'concept',
      summary: 'Layer lines are weak points. Orient, size and fasten parts with that in mind.',
      body: [
        'FDM printers build parts layer by layer. **Layers bond weaker than the plastic itself**: a part is roughly 2–4× weaker when pulled *across* its layers than along them.',
        { list: [
          '**Orientation**: lay a leg segment flat so its long axis runs along the layers, not stacked up them.',
          '**Walls**: 3–4 perimeters (~1.2–1.6 mm) matter more for strength than infill percentage.',
          '**Overhangs** beyond ~45° need supports. Design chamfers instead of flat ceilings.',
          '**Threads**: don\'t screw straight into plastic repeatedly. Use **heat-set brass inserts** (M3) or captive nuts.',
          '**Servo horns**: print a pocket that the supplied horn screws into, rather than printing the spline.',
          '**Material**: PLA is easy but creeps under constant load and softens at ~55 °C. PETG is tougher. For walking robots, PETG is a good default.',
        ] },
        { why: 'A hexapod coxa bracket printed upright snaps along a layer line the first time the robot falls. The same part printed on its side survives. Same file, different orientation, different robot.', title: 'Why orientation beats infill' },
      ],
      quiz: [{ q: 'Your printed leg snapped cleanly between layers. Best first fix?', options: ['100% infill', 'Reorient so stress runs along the layers', 'Print faster'], answer: 1, why: 'Inter-layer adhesion is the weak axis. Orientation addresses the cause.' }],
    },
  ],
};

export const stage6: Stage = {
  id: 's6', n: 6, title: 'Kinematics, robots & physics', color: '#ef8a1f', depth: 'full',
  tagline: 'Forward and inverse kinematics, gaits and drive systems in 3D, then a real physics engine with gravity and torque-limited servos.',
  next: ['Body IK (lean/rotate while walking)', 'Gait timing editor', 'URDF/MJCF export for MuJoCo and Isaac Sim'],
  lessons: [
    {
      id: 's6-fk-ik', title: 'Forward & inverse kinematics (2 joints)', minutes: 20, kind: 'concept', widget: 'ik2',
      summary: 'Angles → position is easy. Position → angles is the problem every legged robot solves 50 times a second.',
      body: [
        '**Forward kinematics (FK)**: given joint angles, where is the end (foot or gripper)? Just add up the vectors:',
        { eq: 'x = L1·cos θ1 + L2·cos(θ1+θ2)\ny = L1·sin θ1 + L2·sin(θ1+θ2)' },
        '**Inverse kinematics (IK)**: given where you want the foot, what angles get it there? For two links, the law of cosines gives a closed-form answer:',
        { eq: 'cos θ2 = (x² + y² − L1² − L2²) / (2·L1·L2)\nθ1 = atan2(y, x) − atan2(L2·sin θ2, L1 + L2·cos θ2)' },
        { list: [
          'Two solutions exist (**elbow up / elbow down**): pick one consistently.',
          'If |cos θ2| > 1 the target is **out of reach**. Your code must clamp it, or the servo receives NaN.',
          'Drag the target in the widget and watch both angles update.',
        ] },
        { why: 'Walking means moving the FOOT along a path (lift, swing forward, plant, push back). You plan in foot positions because that\'s what touches the ground, then IK converts them to servo angles every frame. Without IK you would hand-tune thousands of angle combinations.', title: 'Why robots need IK' },
      ],
      quiz: [{ q: 'IK returns NaN for a target. Most likely…', options: ['Servo is broken', 'Target is out of reach (|cos θ2| > 1)', 'Wrong baud rate'], answer: 1, why: 'acos of a value outside [−1, 1] is undefined.' }],
    },
    {
      id: 's6-hexapod', title: 'The hexapod: 3-DOF legs and gaits', minutes: 25, kind: 'concept', widget: 'robot-hexapod',
      summary: 'Coxa, femur, tibia; tripod vs wave vs ripple. Watch IK drive 18 joints live.',
      body: [
        'Each hexapod leg has 3 joints (3 DOF): **coxa** (hip yaw, swings the leg forward/back), **femur** (lifts the thigh), **tibia** (bends the knee). 6 legs × 3 = 18 servos.',
        { h: 'Leg IK = 1 rotation + the 2-link problem' },
        { list: [
          'Coxa angle = atan2(y, x) of the foot relative to the hip.',
          'Distance from hip to foot in that plane, minus the coxa length → a 2-link femur/tibia problem (previous lesson) in the vertical plane.',
        ] },
        { h: 'Gaits' },
        { table: [
          ['Gait', 'Legs in air', 'Speed', 'Stability'],
          ['Tripod', '3 (alternating triangles)', 'Fastest', 'Statically stable: always 3 feet down'],
          ['Ripple', '2', 'Medium', 'Smoother'],
          ['Wave', '1', 'Slow', 'Most stable; can carry the most load per leg'],
        ] },
        { why: 'A body is statically stable when its centre of mass lies inside the polygon formed by the feet on the ground (the support polygon). Tripod gait always keeps a triangle under the centre, which is why hexapods can stop mid-step without falling, unlike bipeds.', title: 'Why six legs are easy mode' },
        'In the 3D view: switch gaits, change step height and body height, orbit the camera, and show the IK targets. Body height directly changes femur torque (Stage 5), so try it with the torque calculator in mind.',
      ],
      quiz: [{ q: 'During a tripod gait, how many feet are on the ground?', options: ['1', '3', '6'], answer: 1, why: 'Two alternating tripods: one swings while the other supports.' }],
    },
    {
      id: 's6-rover', title: 'Wheeled robots: differential drive', minutes: 12, kind: 'concept', widget: 'robot-rover',
      summary: 'Two motors, infinite paths. The kinematics behind every robot vacuum.',
      body: [
        'A **differential drive** robot steers by running its left and right wheels at different speeds.',
        { eq: 'v = (vR + vL) / 2        ω = (vR − vL) / track_width' },
        { list: ['Equal speeds → straight line.', 'Opposite speeds → spin in place.', 'One stopped → pivot around that wheel.'] },
        'Drive the rover in 3D with the sliders and watch its path.',
        { why: 'No two motors are identical, so the same PWM makes one wheel slightly faster and the robot curves. Wheel encoders measure actual speed and a PID loop corrects it. That\'s closed-loop control, the same idea as inside a servo.', title: 'Why it never drives straight' },
      ],
      quiz: [{ q: 'vL = −vR. The robot…', options: ['Drives straight', 'Spins in place', 'Stops'], answer: 1, why: 'Linear speed is 0 and angular speed is maximal.' }],
    },
    {
      id: 's6-arm', title: 'Robot arms and the workspace', minutes: 12, kind: 'concept', widget: 'robot-arm',
      summary: 'A 3-DOF arm is a hexapod leg pointing up. Same maths, different job.',
      body: [
        'A base yaw + shoulder + elbow arm uses exactly the leg IK from the hexapod lesson. The **workspace** is the set of points it can reach: a thick shell between (L1 − L2) and (L1 + L2) from the shoulder.',
        { why: 'Torque is worst with the arm stretched horizontally: the shoulder servo holds the whole arm and payload at maximum distance. Put heavy servos near the base, keep the forearm light, and counterbalance if needed.', title: 'Why the shoulder servo is always the biggest' },
      ],
    },
    {
      id: 's6-physics', title: 'Physics simulation: gravity, friction, torque limits', minutes: 25, kind: 'concept', widget: 'physics-hexapod',
      summary: 'Kinematics says where the legs go. Dynamics says whether the motors can actually put them there.',
      body: [
        'The 3D viewers so far are **kinematic**: they assume every joint reaches its target instantly, whatever the load. Real servos have a maximum torque, real bodies have mass, and real feet slip. A **physics engine** integrates Newton\'s laws hundreds of times a second: forces → accelerations → velocities → positions.',
        { list: [
          '**Rigid bodies**: the body and 18 leg links, each with mass and inertia.',
          '**Joints**: revolute (hinge) joints with a **position-controlled motor**, the simulated servo, capped at its stall torque.',
          '**Contacts**: feet touching the ground, with friction (μ ≈ 1).',
          '**Timestep**: 1/240 s. Too large and stiff joints explode numerically, which is why sims run fast internal steps.',
        ] },
        { why: 'A servo holds position only while the torque it needs stays below its stall torque. Past that it can\'t reach its target: the leg bends, the body sags, and with enough overload the robot sits down. The kinematic viewer can\'t show this. The physics lab can, and it\'s the most common reason first hexapods fail.', title: 'What physics adds' },
        { warn: 'Simulated servos are still idealised: no gear backlash, no delay, no voltage sag. Real robots perform somewhat worse than any simulation. Keep a margin (≤ 50% load) and the real build will cope.' },
      ],
      tasks: [
        { text: 'Let the default MG90S hexapod stand for 2 seconds without falling.', check: c => { const p = c.w?.physics; return !!p && !p.fallen && p.t > 2 && p.y > 0.05; } },
        { text: 'Switch to walking and cover 10 cm.', check: c => { const p = c.w?.physics; return !!p && p.walking && p.best > 0.1 && !p.fallen; } },
        { text: 'Push the body height to 85 mm or more and watch the femur loads rise.', check: c => { const p = c.w?.physics; return !!p && p.height >= 0.085 && p.peakFemur > 0; } },
      ],
    },
  ],
};

export const stage7: Stage = {
  id: 's7', n: 7, title: 'From breadboard to PCB', color: '#2bb5a8', depth: 'intro',
  tagline: 'Schematics, KiCad, trace widths, and putting the ATmega328P on your own board.',
  tools: [{ href: '#/pcb', title: 'From breadboard to circuit board', minutes: 40, what: 'Board lesson' }],
  next: ['Ordering from a fab: DFM checks, quotes and what to check on arrival', 'Decoupling and return paths', 'Hexapod servo-distribution board design'],
  lessons: [
    {
      id: 's7-workflow', title: 'The PCB workflow', minutes: 12, kind: 'concept',
      summary: 'Schematic first, layout second, then manufacturing files. Each step catches different mistakes.',
      body: [
        { list: [
          '**Schematic** (KiCad Eeschema): what connects to what, the logical circuit. Run the **ERC** (electrical rules check).',
          '**Footprints**: assign each symbol a physical footprint (0805 resistor, TQFP-32 chip…).',
          '**Layout** (PCB editor): place parts, route copper traces, add ground planes. Run the **DRC** against your manufacturer\'s rules.',
          '**Fabrication**: export Gerbers + drill files (+ BOM and pick-and-place for assembly), upload to a fab.',
        ], ordered: true },
        { why: 'A breadboard has ~5–20 pF between strips and loose springy contacts. Fine for blinking LEDs, but bad for fast signals, high current and anything that vibrates (robots!). A PCB gives solid, repeatable, compact connections. That\'s the real reason to move.', title: 'Why leave the breadboard at all' },
        { h: 'Correcting a common belief' },
        'A custom PCB doesn\'t *replace* the microcontroller. It *hosts* the microcontroller chip itself (e.g. a bare ATmega328P or an ESP32-WROOM module) plus everything your robot needs (servo headers, regulator, connectors) on one board, and drops the Arduino board\'s extras.',
      ],
      quiz: [{ q: 'Which check catches traces placed too close together?', options: ['ERC', 'DRC'], answer: 1, why: 'Design Rule Check validates the physical layout against the manufacturer\'s rules.' }],
    },
    {
      id: 's7-traces', title: 'Trace width and current', minutes: 10, kind: 'concept', widget: 'tracewidth',
      summary: 'Copper has resistance. Thin traces carrying servo current become fuses.',
      body: [
        'PCB copper is usually **1 oz/ft² ≈ 35 µm thick**. The IPC-2221 standard relates trace width to current and allowed temperature rise:',
        { eq: 'I = k × ΔT^0.44 × A^0.725     (A in mil², k = 0.048 outer layers)' },
        'Signal traces can be 0.2–0.25 mm. A servo power bus for a hexapod needs several mm, or a copper pour/plane.',
        { why: 'A trace is a long thin resistor. Current through it causes voltage drop (servos see less voltage) and heat (P = I²R). Too thin and it delaminates or burns open.', title: 'Why width matters' },
      ],
    },
    {
      id: 's7-atmega', title: 'Your own Arduino: the minimal ATmega328P circuit', minutes: 15, kind: 'concept',
      summary: 'The handful of parts that make a bare chip into a working microcontroller.',
      body: [
        { list: [
          '**Power**: VCC and AVCC to 5 V, both GNDs to ground. **100 nF ceramic capacitor** at each VCC/AVCC pin, as close to the chip as possible.',
          '**Clock**: **16 MHz crystal** across XTAL1/XTAL2 with **22 pF** capacitors from each crystal leg to GND. (Or run on the 8 MHz internal oscillator and skip it.)',
          '**Reset**: **10 kΩ pull-up** from RESET to 5 V, optionally a button to GND.',
          '**Programming**: a 6-pin **ICSP** header (MOSI, MISO, SCK, RESET, VCC, GND) to burn the bootloader, then a 6-pin **FTDI/serial** header with a 100 nF cap on DTR → RESET for auto-reset uploads.',
          '**Bulk capacitor**: ~10 µF near the regulator output.',
        ] },
        { why: 'Without the 100 nF decoupling capacitors, the chip\'s current spikes pull its own supply down for nanoseconds and it resets or corrupts memory, especially next to servos. It\'s the cheapest part on the board and the most often forgotten.', title: 'Why the tiny capacitors matter most' },
        'In Stage 8\'s full build you\'ll design this with servo headers and a buck converter for a hexapod controller board.',
      ],
    },
  ],
};

export const stage8: Stage = {
  id: 's8', n: 8, title: 'Simulation & AI integration', color: '#d64f8d', depth: 'intro',
  tagline: 'Physics simulation (MuJoCo → Isaac Sim) and connecting robots to LLM APIs safely.',
  next: ['MuJoCo-in-browser hexapod with physics (contacts, falls, torque limits)', 'URDF export from the CAD stage', 'Robot ↔ server ↔ LLM tool-calling demo'],
  lessons: [
    {
      id: 's8-sim', title: 'The simulation ladder', minutes: 12, kind: 'concept',
      summary: 'Which simulator for which job, and what a browser can and can\'t run.',
      body: [
        { table: [
          ['Level', 'Tool', 'Runs where', 'Good for'],
          ['1', 'This app: kinematic viewers', 'Browser', 'Geometry, IK, gaits, no physics'],
          ['1½', 'This app: physics lab (Rapier)', 'Browser (WebAssembly)', 'Gravity, friction, contacts, torque-limited servos: will it stand, will it walk?'],
          ['2', 'MuJoCo', 'Desktop (Python/C); WebAssembly ports exist', 'The robotics-research standard: accurate contacts and actuators, fast'],
          ['3', 'Gazebo + ROS 2', 'Linux desktop', 'Full robot software stacks, sensors'],
          ['4', 'NVIDIA Isaac Sim / Isaac Lab', 'NVIDIA RTX GPU, desktop or cloud', 'Photoreal sensors, massive parallel reinforcement learning'],
        ] },
        { why: 'Isaac Sim needs a CUDA-capable NVIDIA RTX GPU and is a large desktop application. It cannot run in a browser. The route is: design here → export a robot description (URDF/MJCF) → simulate in MuJoCo → scale up in Isaac when you need GPU-parallel training.', title: 'Why not Isaac Sim in the browser?' },
        { h: 'Sim-to-real gap' },
        'Simulated servos are perfect; real ones have backlash, delay and weak torque. Policies trained in simulation are made robust by **domain randomisation**: varying mass, friction and delays during training.',
      ],
    },
    {
      id: 's8-llm', title: 'Connecting a robot to an LLM API', minutes: 15, kind: 'concept',
      summary: 'The architecture that keeps it safe, fast and cheap.',
      body: [
        'A microcontroller should never call an LLM directly with your API key inside it. The standard architecture:',
        { code: 'Robot (ESP32)  ⇄  Wi-Fi / serial  ⇄  Your server or laptop  ⇄  LLM API\n  low-level:              high-level:\n  servos, IK, safety      "walk to the door", vision, planning' },
        { list: [
          '**Keys live on the server**, never in firmware. Anyone with the robot could read flash memory.',
          '**The LLM picks high-level actions** through tool/function calling (`walk(forward, 0.3m)`, `turn(90)`, `say(text)`). It never sends servo angles.',
          '**Safety stays on the robot**: torque limits, tilt cut-off, battery cut-off and a watchdog that stops motors if commands stop arriving.',
          '**Latency**: an LLM call takes ~0.5–several seconds. Balance and gait loops must run locally at 50+ Hz.',
        ] },
        { why: 'LLMs are good at deciding WHAT to do and bad at real-time control. Control loops need guaranteed millisecond timing, and network calls can\'t guarantee that. Split the brain: reflexes on the robot, reasoning in the cloud.', title: 'Why the split matters' },
      ],
    },
  ],
};
