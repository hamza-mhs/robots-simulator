# Roadmap

## ✅ Milestone 2: microcontrollers on the breadboard (done)
- Port the Arduino runtime from `Schematic_to_Breadboard.html`: Uno part on the board, pins as real nodes in the MNA solver.
- Code editor with a subset transpiler: pinMode/digitalWrite/digitalRead/analogRead/analogWrite/millis/Serial. (Servo moves to Milestone 3.)
- Lessons: blink on real pins, pull-ups, debouncing with a bouncing-contact model, ADC on LDR/pot, PWM fade, millis() multitasking.
- Still open: ESP32 variant with 3.3 V logic and the 5 V-into-3.3 V damage rule; Serial input; interrupts.

## ✅ Milestone 3: motors & power, hands-on (mostly done)
- ✅ L298N / TB6612 driver with real voltage drops; direction + PWM control from code.
- ✅ Servo part (SG90/MG90S/MG996R): pulse decoding, stall current, brown-out when powered from the Uno 5 V pin.
- Still open: PCA9685 over I²C (Wire + Adafruit_PWMServoDriver emulation); power-budget planner from a BOM; UBEC / buck converter parts.
- See-through component explainers (colorfigures style): servo, DC motor, battery, breadboard internals.

## ✅ Milestone 4: physics simulation + projects (done, with Rapier instead of MuJoCo)
- ✅ Rapier (WebAssembly) hexapod with torque-limited servos; guided project + physics lesson.
- ✅ 23 step-by-step projects; Digital logic stage with real 74HC chips.
- Still open: MuJoCo/MJCF export, rover in physics, line-follower track.
- Export URDF/MJCF from the CAD stage; Isaac Sim / Isaac Lab handoff guide (desktop RTX GPU).

## Milestone 5: PCB design
- Schematic → layout trainer (place, route, DRC) for: LED board → ATmega328P minimal board → hexapod servo-controller board.
- KiCad project templates; Gerber/BOM/CPL export walkthrough; DFM checks.

## Milestone 6: AI integration
- Robot ↔ server ↔ LLM tool-calling demo (server-side API key, high-level actions only, on-robot watchdog).
- Voice → intent → gait commands in the 3D hexapod.

## Publishing
- `npm run build` → deploy `dist/` to Vercel/Netlify/GitHub Pages. Hash routing means no rewrites needed.
- Later: accounts + cloud progress, if wanted.
