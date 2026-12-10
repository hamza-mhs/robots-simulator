// Library glossary: the terms a beginner meets when moving from a breadboard to a real board.
// Each entry is one plain sentence first (`short`), with the detail kept behind a tap (`more`), so the
// list stays scannable (progressive disclosure, spec 02). `see` links to where the idea is practised.

export type GlossaryGroup = 'Circuits' | 'PCB design' | 'Manufacturing' | 'Embedded' | 'Robotics';

export interface Term { term: string; group: GlossaryGroup; short: string; more?: string; see?: { label: string; href: string } }

export const GLOSSARY: Term[] = [
  // Circuits
  { term: 'Voltage', group: 'Circuits', short: 'The electrical "push" between two points, in volts (V).', more: 'Always measured between two points. "The LED has 2 V" means 2 V between its two legs. A node\'s voltage on its own is measured against ground.', see: { label: 'What electricity is', href: '#/lesson/s1-electricity' } },
  { term: 'Current', group: 'Circuits', short: 'How much charge flows through a part per second, in amps (A); LEDs want about 2–20 mA.', more: 'Current is the same everywhere along one series path. A multimeter measures it in series: you break the circuit and let the current flow through the meter.' },
  { term: 'Ground (GND)', group: 'Circuits', short: 'The reference point every other voltage is measured from, usually the battery\'s negative terminal.', more: 'Separate boards that talk to each other need a shared ground. Without one, a "HIGH" signal has nothing to be measured against.' },
  { term: 'Forward voltage (Vf)', group: 'Circuits', short: 'The voltage an LED or diode drops while it conducts: about 1.8 V for red, about 3 V for blue or white.', more: 'Below Vf almost no current flows; above it current rises very steeply. That is why an LED always needs something, usually a resistor, to set its current.' },
  { term: 'Current-limiting resistor', group: 'Circuits', short: 'The resistor in series with an LED that sets its current: R = (Vsupply − Vf) / I.', see: { label: 'LED resistor lab', href: '#/lab/led-resistor' } },
  { term: 'Pull-up / pull-down', group: 'Circuits', short: 'A resistor that holds an input at a known level when the button or switch is open.', more: 'Without it the input "floats" and reads random HIGH or LOW. Arduino pins have a built-in pull-up you enable with INPUT_PULLUP.' },
  { term: 'Decoupling capacitor', group: 'Circuits', short: 'A small capacitor (often 100 nF) placed right at a chip\'s power pins to supply quick bursts of current.', more: 'It keeps the chip\'s supply steady when it switches. It only works if it sits close to the pins, which is why PCB layout matters.' },
  { term: 'Flyback diode', group: 'Circuits', short: 'A diode across a motor or relay coil that gives the coil\'s stored energy a safe path when it switches off.', more: 'Without it the coil\'s voltage spikes high enough to destroy the transistor driving it.' },
  // PCB design
  { term: 'PCB', group: 'PCB design', short: 'Printed circuit board: copper tracks bonded to an insulating board (usually FR-4 fibreglass) that replace breadboard wires.' },
  { term: 'Schematic', group: 'PCB design', short: 'The circuit drawn with symbols. It shows what connects to what, not where the parts physically sit.', more: 'You draw the schematic first; the PCB layout is then built from the connections it defines.' },
  { term: 'Netlist', group: 'PCB design', short: 'The list of every connection in the schematic: which pins share each node ("net").' },
  { term: 'Footprint', group: 'PCB design', short: 'The copper pattern a part solders onto: the size and spacing of its pads and holes.', more: 'A wrong footprint is one of the most common first-board mistakes: the part arrives and simply doesn\'t fit. Check it against the part\'s datasheet drawing.' },
  { term: 'Pad', group: 'PCB design', short: 'The exposed copper area where a component lead is soldered.' },
  { term: 'Trace (track)', group: 'PCB design', short: 'A copper "wire" on the board. Wider traces carry more current and heat up less.', more: 'Signal traces are often 0.2–0.25 mm wide. Power traces carrying an amp or more need to be much wider; a trace-width calculator based on IPC-2221 gives the number.', see: { label: 'Trace width lesson', href: '#/lesson/s7-traces' } },
  { term: 'Via', group: 'PCB design', short: 'A plated hole that carries a connection from one copper layer to another.' },
  { term: 'Layer', group: 'PCB design', short: 'One sheet of copper in the board. Hobby boards are usually 2-layer (top and bottom); dense boards use 4 or more.' },
  { term: 'Ground plane', group: 'PCB design', short: 'A large area of copper connected to ground, often a whole layer.', more: 'It gives every signal a short return path, which lowers noise and makes routing easier. On a 4-layer board one inner layer is usually all ground.' },
  { term: 'Copper pour', group: 'PCB design', short: 'Copper that fills the empty areas of a layer, usually connected to ground.' },
  { term: 'Thermal relief', group: 'PCB design', short: 'Thin spokes joining a pad to a copper pour, so the pad doesn\'t sink all the heat away while you solder it.' },
  { term: 'Ratsnest', group: 'PCB design', short: 'The thin straight lines in a layout tool showing connections that haven\'t been routed as traces yet.' },
  { term: 'Clearance', group: 'PCB design', short: 'The minimum gap between separate pieces of copper. The factory sets the smallest value it can make reliably.' },
  { term: 'DRC', group: 'PCB design', short: 'Design rule check: the layout tool\'s automatic test for gaps, widths and holes too small for the factory to make.', more: 'A passing DRC means the board can be manufactured, not that the circuit is correct. The ERC (electrical rule check) on the schematic catches different mistakes, like an output wired to another output.' },
  { term: 'Silkscreen', group: 'PCB design', short: 'The printed white text and outlines on the board: part labels, polarity marks, pin 1.' },
  { term: 'Solder mask', group: 'PCB design', short: 'The thin coloured coating (often green) over the copper that stops solder bridging between pads.' },
  { term: 'Annular ring', group: 'PCB design', short: 'The ring of copper left around a drilled hole. Too thin and the drill can break out of the pad.' },
  // Manufacturing
  { term: 'Through-hole (THT)', group: 'Manufacturing', short: 'Parts with leads that go through holes in the board. Easy to hand-solder, and what breadboard parts are.' },
  { term: 'Surface mount (SMD)', group: 'Manufacturing', short: 'Parts that solder flat onto pads on the surface. Much smaller, made for machine assembly.', more: 'Sizes like 0805 and 0603 are the length × width in hundredths of an inch: an 0805 resistor is 0.08 × 0.05 in (about 2.0 × 1.25 mm).' },
  { term: 'Gerber files', group: 'Manufacturing', short: 'The standard files a factory uses to make a board: one file per copper layer, mask and silkscreen, plus a drill file.' },
  { term: 'BOM', group: 'Manufacturing', short: 'Bill of materials: the list of every part, its value, footprint and quantity.' },
  { term: 'Stencil', group: 'Manufacturing', short: 'A thin metal sheet with cut-outs used to spread solder paste onto the pads before SMD parts are placed.' },
  { term: 'Pick-and-place', group: 'Manufacturing', short: 'The machine that places SMD parts. It needs a position file giving every part\'s X, Y, rotation and side.' },
  { term: 'Reflow', group: 'Manufacturing', short: 'Heating the whole board in an oven so the solder paste melts and solders every SMD part at once.' },
  // Embedded
  { term: 'Microcontroller (MCU)', group: 'Embedded', short: 'A small computer on one chip (processor, memory, I/O pins), like the ATmega328P on an Arduino Uno.' },
  { term: 'GPIO', group: 'Embedded', short: 'General-purpose input/output: a pin your code can read or drive HIGH and LOW.', more: 'An Uno pin can safely source about 20 mA; 40 mA is the absolute maximum. Motors and servos need a driver or their own supply.' },
  { term: 'PWM', group: 'Embedded', short: 'Switching a pin on and off fast; the share of time it is on (the duty cycle) sets average power. analogWrite(0–255) does this.', see: { label: 'PWM lesson', href: '#/lesson/s3-pwm' } },
  { term: 'ADC', group: 'Embedded', short: 'Analog-to-digital converter: turns a voltage into a number. The Uno\'s analogRead() returns 0–1023 for 0–5 V.' },
  { term: 'I²C', group: 'Embedded', short: 'A two-wire bus (SDA data, SCL clock) for talking to sensors and displays, each with its own address.' },
  // Robotics
  { term: 'Servo', group: 'Robotics', short: 'A motor with a built-in position controller: you send a pulse width (about 1–2 ms) and it holds an angle.' },
  { term: 'Stall torque', group: 'Robotics', short: 'The most turning force a motor can produce before it stops. Design to stay well under it.', more: 'A hobby MG90S is rated around 2 kg·cm at 4.8 V. Running near stall makes servos hot and draws a lot of current.' },
  { term: 'Inverse kinematics (IK)', group: 'Robotics', short: 'Working backwards from where you want a foot or gripper to be, to the joint angles that put it there.', see: { label: '3D hexapod', href: '#/p/hexapod' } },
  { term: 'Support polygon', group: 'Robotics', short: 'The shape outlined by the feet on the ground. A robot standing still is stable while its centre of mass is above it.' },
  { term: 'Gait', group: 'Robotics', short: 'The order and timing of leg movements, like the tripod gait where three legs lift while three push.' },
];

export const GROUPS: GlossaryGroup[] = ['Circuits', 'PCB design', 'Manufacturing', 'Embedded', 'Robotics'];
