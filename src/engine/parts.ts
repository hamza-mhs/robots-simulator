import type { Hole } from './board';

export type Kind =
  | 'battery' | 'resistor' | 'led' | 'diode' | 'zener' | 'wire' | 'switch' | 'button'
  | 'pot' | 'cap' | 'fuse' | 'npn' | 'pnp' | 'nmos' | 'motor' | 'buzzer' | 'ldr' | 'uno' | 'servo' | 'hbridge' | 'ic' | 'ntc' | 'sonar' | 'vreg';

export interface Part {
  id: string;
  kind: Kind;
  pins: Hole[]; // order matters, see PIN_NAMES
  props: Record<string, number | string>;
  locked?: boolean; // lesson parts the learner shouldn't delete
}

export interface PartSpec {
  kind: Kind;
  name: string;
  pins: number;
  pinNames: string[];
  defaults: Record<string, number | string>;
  blurb: string; // one line for the toolbox tooltip
  polarity?: string; // how to tell the legs apart
}

export const LED_COLORS: Record<string, { vf: number; fill: string; glow: string; label: string }> = {
  // vf = knee voltage of the piecewise model. With rd=10Ω the LED reads ≈ vf+0.2V at 20 mA,
  // which matches typical 5 mm datasheets (red ≈2.0V, green ≈2.1–3.0V, blue/white ≈3.0–3.2V).
  red: { vf: 1.8, fill: '#e2483d', glow: '#ff6a5c', label: 'Red' },
  yellow: { vf: 1.9, fill: '#f2c230', glow: '#ffe066', label: 'Yellow' },
  green: { vf: 2.0, fill: '#3fbf5f', glow: '#7dffa0', label: 'Green' },
  blue: { vf: 2.9, fill: '#3d7be2', glow: '#7fb0ff', label: 'Blue' },
  white: { vf: 2.9, fill: '#e8eef5', glow: '#ffffff', label: 'White' },
};

export const SPECS: Record<Kind, PartSpec> = {
  ic: {
    kind: 'ic', name: 'Chip (DIP)', pins: 14, pinNames: ['1', '2', '3', '4', '5', '6', '7 GND', '8', '9', '10', '11', '12', '13', '14 VCC'],
    defaults: { chip: '74HC08' },
    blurb: 'A chip in a DIP package: 74HC logic gates and counters (14 pins: 14 = VCC, 7 = GND), or the 8-pin NE555 timer, LM358 op-amp and LM393 comparator (8 = VCC). Straddles the centre gap. Click a hole in row f (just below the centre gap) for pin 1.',
    polarity: 'Notch on the left, dot at pin 1 (bottom-left). Pins count anticlockwise seen from above: along row f first, then back along row e (1–7 / 8–14 on a 14-pin chip, 1–4 / 5–8 on an 8-pin one).',
  },
  vreg: {
    kind: 'vreg', name: '5 V regulator 7805', pins: 3, pinNames: ['IN', 'GND', 'OUT'],
    defaults: { vout: 5, dropout: 2 },
    blurb: 'Turns 7–25 V into a steady 5 V. The difference is burned as heat: (Vin − 5 V) × current. Needs about 2 V of headroom; below that the output sags.',
    polarity: 'Facing the printed side, legs down: IN, GND, OUT from left to right. The metal tab is GND.',
  },
  ntc: {
    kind: 'ntc', name: 'Thermistor (NTC 10k)', pins: 2, pinNames: ['1', '2'],
    defaults: { temp: 25 },
    blurb: 'Resistance falls as temperature rises: 10 kΩ at 25 °C (B = 3950). Put it in a divider to measure temperature.',
  },
  sonar: {
    kind: 'sonar', name: 'Ultrasonic HC-SR04', pins: 4, pinNames: ['VCC', 'TRIG', 'ECHO', 'GND'],
    defaults: { cm: 50 },
    blurb: '10 µs pulse on TRIG → it sends a 40 kHz ping and holds ECHO HIGH for the round-trip time. Distance = time × 0.0343 / 2 cm. 5 V part.',
    polarity: 'Pins left to right: VCC, TRIG, ECHO, GND. ECHO outputs 5 V: divide it down before an ESP32.',
  },
  servo: {
    kind: 'servo', name: 'Servo motor', pins: 3, pinNames: ['GND (brown)', 'V+ (red)', 'Signal (orange)'],
    defaults: { model: 'SG90', load: 0 },
    blurb: 'Motor + gearbox + position sensor + controller. Send a 50 Hz pulse; its width sets the angle. Power it from a supply that can deliver its stall current.',
    polarity: 'Wire colours: brown = GND, red = V+ (4.8–6 V), orange/yellow = signal.',
  },
  hbridge: {
    kind: 'hbridge', name: 'Motor driver (1 ch)', pins: 6, pinNames: ['IN1', 'IN2', 'VM', 'GND', 'OUT1', 'OUT2'],
    defaults: { model: 'TB6612' },
    blurb: 'One H-bridge channel. IN1/IN2 logic sets direction (PWM one input for speed). VM is motor power. Built-in flyback diodes.',
    polarity: 'IN1=H IN2=L → forward · L/H → reverse · L/L → coast · H/H → brake.',
  },
  uno: {
    kind: 'uno', name: 'Arduino Uno R3', pins: 0, pinNames: [],
    defaults: {},
    blurb: 'ATmega328P microcontroller board, powered over USB. Wire its header pins to the breadboard and upload code.',
    polarity: 'Pins: ~20 mA recommended, 40 mA absolute max each. 5 V pin is limited by a 500 mA USB polyfuse.',
  },
  battery: {
    kind: 'battery', name: 'Battery', pins: 2, pinNames: ['+', '−'],
    defaults: { volts: 9, rint: 1.5 },
    blurb: 'Pushes charge around a loop. Has internal resistance, so its voltage sags under load.',
    polarity: 'Red lead is +, black lead is −.',
  },
  resistor: {
    kind: 'resistor', name: 'Resistor', pins: 2, pinNames: ['1', '2'],
    defaults: { ohms: 470, watts: 0.25 },
    blurb: 'Limits current. V = I·R. Turns the energy it absorbs into heat (P = I²R).',
    polarity: 'No polarity: either way round.',
  },
  led: {
    kind: 'led', name: 'LED', pins: 2, pinNames: ['A (+)', 'K (−)'],
    defaults: { color: 'red' },
    blurb: 'A diode that emits light. Needs a series resistor. Only conducts anode → cathode.',
    polarity: 'Long leg = anode (+). Flat edge on the rim = cathode (−).',
  },
  diode: {
    kind: 'diode', name: 'Diode 1N4007', pins: 2, pinNames: ['A', 'K'],
    defaults: {},
    blurb: 'One-way valve for current. Drops ~0.7 V when conducting. Used for reverse-polarity and flyback protection.',
    polarity: 'The silver band marks the cathode (K).',
  },
  zener: {
    kind: 'zener', name: 'Zener 5.1V', pins: 2, pinNames: ['A', 'K'],
    defaults: { vz: 5.1 },
    blurb: 'A diode built to break down at a precise reverse voltage. Used backwards as a simple voltage clamp.',
    polarity: 'Band = cathode. Install with the band toward + to clamp.',
  },
  wire: {
    kind: 'wire', name: 'Jumper wire', pins: 2, pinNames: ['1', '2'],
    defaults: { color: '#e2483d' },
    blurb: 'Connects two strips. ~0.05 Ω here: nearly zero, which is exactly why a wire across a battery is a short.',
  },
  switch: {
    kind: 'switch', name: 'Slide switch', pins: 2, pinNames: ['1', '2'],
    defaults: { closed: 0 },
    blurb: 'Opens or closes a path. Click it on the board to flip.',
  },
  button: {
    kind: 'button', name: 'Push button', pins: 2, pinNames: ['1', '2'],
    defaults: {},
    blurb: 'Closed only while held. Press and hold it on the board.',
  },
  pot: {
    kind: 'pot', name: 'Potentiometer', pins: 3, pinNames: ['End 1', 'Wiper', 'End 2'],
    defaults: { ohms: 10000, pos: 0.5 },
    blurb: 'A resistor with a sliding middle contact: an adjustable voltage divider.',
    polarity: 'Middle leg is the wiper. Outer legs are the two ends of the track.',
  },
  cap: {
    kind: 'cap', name: 'Capacitor', pins: 2, pinNames: ['+', '−'],
    defaults: { uF: 100, vmax: 16 },
    blurb: 'Stores charge. Resists sudden voltage changes. Electrolytics are polarised and have a voltage limit.',
    polarity: 'Stripe with − marks the negative leg (shorter leg).',
  },
  fuse: {
    kind: 'fuse', name: 'Fuse', pins: 2, pinNames: ['1', '2'],
    defaults: { amps: 0.5 },
    blurb: 'A deliberately weak link. Melts open on overcurrent so the wiring and battery don\'t.',
  },
  npn: {
    kind: 'npn', name: 'NPN 2N2222', pins: 3, pinNames: ['E', 'B', 'C'],
    defaults: { beta: 100 },
    blurb: 'Small base current controls a large collector current (≈ β×). Low-side switch for LEDs, buzzers, relays.',
    polarity: 'Flat face toward you: E, B, C left to right (2N2222A TO-92 / PN2222).',
  },
  pnp: {
    kind: 'pnp', name: 'PNP 2N2907', pins: 3, pinNames: ['E', 'B', 'C'],
    defaults: { beta: 100 },
    blurb: 'The mirror image of the NPN: pull its base LOW (through a resistor) and current flows from emitter to collector. A high-side switch: the load sits between the collector and ground.',
    polarity: 'Flat face toward you: E, B, C left to right (PN2907A TO-92). Emitter goes to the + supply.',
  },
  nmos: {
    kind: 'nmos', name: 'N-MOSFET IRLZ44N', pins: 3, pinNames: ['G', 'D', 'S'],
    defaults: { vth: 1.5, rdson: 0.025 },
    blurb: 'Voltage-controlled switch. Gate draws ~no current. Logic-level type turns fully on from 5 V.',
    polarity: 'Tab facing away, legs down: G, D, S left to right.',
  },
  motor: {
    kind: 'motor', name: 'DC motor (TT)', pins: 2, pinNames: ['1', '2'],
    defaults: { ohms: 6 },
    blurb: 'Draws heavy current, especially at start/stall. A coil: needs a flyback diode when switched.',
  },
  buzzer: {
    kind: 'buzzer', name: 'Active buzzer', pins: 2, pinNames: ['+', '−'],
    defaults: {},
    blurb: 'Has its own oscillator: give it DC (3–5 V) the right way round and it beeps.',
    polarity: 'Longer leg / + mark on top is positive.',
  },
  ldr: {
    kind: 'ldr', name: 'Photoresistor (LDR)', pins: 2, pinNames: ['1', '2'],
    defaults: { lux: 300 },
    blurb: 'Resistance falls as light rises (~1 MΩ dark, ~1 kΩ bright). Pair with a resistor to make a light sensor.',
  },
};

export const TOOLBOX: Kind[] = [
  'uno', 'battery', 'wire', 'resistor', 'led', 'button', 'switch', 'pot', 'cap',
  'diode', 'zener', 'fuse', 'npn', 'pnp', 'nmos', 'vreg', 'motor', 'servo', 'hbridge', 'buzzer', 'ldr', 'ntc', 'sonar', 'ic',
];

/** LDR resistance vs light (typical GL5528 curve, log-log fit). */
export function ldrOhms(lux: number) {
  return Math.min(1e6, 10000 * Math.pow(Math.max(lux, 0.1) / 10, -0.75));
}

const RES_DIGITS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
export const BAND_HEX: Record<string, string> = {
  black: '#1b1b1b', brown: '#7a4a24', red: '#d33a2c', orange: '#ef8a1f', yellow: '#f3d23a',
  green: '#3f9b46', blue: '#3466c9', violet: '#8a4fc7', grey: '#8e8e8e', white: '#f4f4f4', gold: '#c9a227',
};

/** 4-band colour code for a resistor value (E-series values). */
export function colorBands(ohms: number): string[] {
  let exp = 0;
  let v = ohms;
  while (v >= 100) { v /= 10; exp++; }
  while (v < 10 && exp > -1) { v *= 10; exp--; }
  const d = Math.round(v);
  const d1 = Math.floor(d / 10) % 10, d2 = d % 10;
  return [RES_DIGITS[d1], RES_DIGITS[d2], exp >= 0 ? RES_DIGITS[exp] : 'gold', 'gold'];
}

export const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
export const RES_VALUES = [10, 22, 47, 100, 150, 220, 330, 470, 680, 1000, 2200, 4700, 10000, 22000, 47000, 100000, 1000000];

export function fmt(v: number, unit: string, digits = 3): string {
  if (!isFinite(v)) return '—';
  const a = Math.abs(v);
  const pre: [number, string][] = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']];
  if (a === 0) return `0 ${unit}`;
  for (const [m, p] of pre) {
    if (a >= m * 0.9995) return `${+(v / m).toPrecision(digits)} ${p}${unit}`;
  }
  return `${+(v / 1e-9).toPrecision(digits)} n${unit}`;
}
export const fmtOhm = (r: number) => fmt(r, 'Ω');

let seq = 0;
export function newId(kind: Kind) {
  seq++;
  return `${kind}-${Date.now().toString(36)}-${seq}`;
}

export function makePart(kind: Kind, pins: Hole[], props: Record<string, number | string> = {}, id?: string): Part {
  return { id: id ?? newId(kind), kind, pins, props: { ...SPECS[kind].defaults, ...props } };
}

/** Approximate hobby-servo specs (they vary a lot between sellers and clones). */
export const SERVO_SPECS: Record<string, { torque: number; stallA: number; speed: number; color: string; label: string }> = {
  // torque kg·cm @ 4.8 V, stall current A, speed °/s @ 4.8 V (0.1 s/60° = 600 °/s)
  SG90: { torque: 1.8, stallA: 0.65, speed: 600, color: '#2d5fb3', label: 'SG90 (plastic)' },
  MG90S: { torque: 2.0, stallA: 0.7, speed: 600, color: '#1e1f22', label: 'MG90S (metal)' },
  MG996R: { torque: 9.4, stallA: 2.5, speed: 315, color: '#1e1f22', label: 'MG996R (metal, big)' },
};
export const DRIVER_SPECS: Record<string, { ron: number; drop: number; label: string }> = {
  // per switch: on-resistance and fixed (bipolar) drop
  TB6612: { ron: 0.5, drop: 0, label: 'TB6612FNG (MOSFET)' },
  L298N: { ron: 0.4, drop: 1.0, label: 'L298N (bipolar, ~2 V total loss)' },
};

export const ntcOhms = (tC: number) => 10000 * Math.exp(3950 * (1 / (tC + 273.15) - 1 / 298.15));

export interface Gate { ins: number[]; out: number }
export type ChipType = 'logic' | 'timer' | 'opamp' | 'comparator' | 'counter';
export interface ChipDef {
  name: string; sym: string; gates: Gate[]; fn: (a: boolean[]) => boolean;
  /** package pins (DIP); logic chips are 14 */
  pins?: 8 | 14 | 16; type?: ChipType; pinNames?: string[]; vccPin?: number; gndPin?: number;
}
export const chipPins = (c: ChipDef | undefined) => c?.pins ?? 14;
export const chipType = (c: ChipDef | undefined): ChipType => c?.type ?? 'logic';
export const CHIPS: Record<string, ChipDef> = {
  '74HC00': { name: 'Quad NAND', fn: a => !(a[0] && a[1]), sym: 'NAND', gates: [{ ins: [1, 2], out: 3 }, { ins: [4, 5], out: 6 }, { ins: [9, 10], out: 8 }, { ins: [12, 13], out: 11 }] },
  '74HC08': { name: 'Quad AND', fn: a => a[0] && a[1], sym: 'AND', gates: [{ ins: [1, 2], out: 3 }, { ins: [4, 5], out: 6 }, { ins: [9, 10], out: 8 }, { ins: [12, 13], out: 11 }] },
  '74HC32': { name: 'Quad OR', fn: a => a[0] || a[1], sym: 'OR', gates: [{ ins: [1, 2], out: 3 }, { ins: [4, 5], out: 6 }, { ins: [9, 10], out: 8 }, { ins: [12, 13], out: 11 }] },
  '74HC86': { name: 'Quad XOR', fn: a => a[0] !== a[1], sym: 'XOR', gates: [{ ins: [1, 2], out: 3 }, { ins: [4, 5], out: 6 }, { ins: [9, 10], out: 8 }, { ins: [12, 13], out: 11 }] },
  '74HC02': { name: 'Quad NOR', fn: a => !(a[0] || a[1]), sym: 'NOR', gates: [{ ins: [2, 3], out: 1 }, { ins: [5, 6], out: 4 }, { ins: [8, 9], out: 10 }, { ins: [11, 12], out: 13 }] },
  '74HC04': { name: 'Hex NOT (inverter)', fn: a => !a[0], sym: 'NOT', gates: [{ ins: [1], out: 2 }, { ins: [3], out: 4 }, { ins: [5], out: 6 }, { ins: [9], out: 8 }, { ins: [11], out: 10 }, { ins: [13], out: 12 }] },
  // ── beyond gates: timer, op-amp, comparator, counter (pin numbers from the TI / ST datasheets) ──
  NE555: { name: 'Timer', sym: '555', type: 'timer', pins: 8, vccPin: 8, gndPin: 1, gates: [], fn: () => false,
    pinNames: ['1 GND', '2 TRIG', '3 OUT', '4 RESET', '5 CTRL', '6 THRES', '7 DISCH', '8 VCC'] },
  LM358: { name: 'Dual op-amp', sym: 'OP-AMP', type: 'opamp', pins: 8, vccPin: 8, gndPin: 4, gates: [], fn: () => false,
    pinNames: ['1 OUT A', '2 IN− A', '3 IN+ A', '4 GND', '5 IN+ B', '6 IN− B', '7 OUT B', '8 VCC'] },
  LM393: { name: 'Dual comparator', sym: 'COMP', type: 'comparator', pins: 8, vccPin: 8, gndPin: 4, gates: [], fn: () => false,
    pinNames: ['1 OUT A', '2 IN− A', '3 IN+ A', '4 GND', '5 IN+ B', '6 IN− B', '7 OUT B', '8 VCC'] },
  '74HC393': { name: 'Dual 4-bit counter', sym: 'CTR', type: 'counter', pins: 14, vccPin: 14, gndPin: 7, gates: [], fn: () => false,
    pinNames: ['1 CLK A', '2 MR A', '3 QA0', '4 QA1', '5 QA2', '6 QA3', '7 GND', '8 QB3', '9 QB2', '10 QB1', '11 QB0', '12 MR B', '13 CLK B', '14 VCC'] },
};
/** DIP-14 across the centre gap, notch to the left, as a real chip sits seen from above: pin 1 at row f
 *  (the lower row by the gap), column c; pins run 1–7 rightwards on f, then 8–14 back leftwards on e. */
export function dipPins(col: number, n: 8 | 14 | 16 = 14): string[] {
  const out: string[] = [], h = n / 2;
  for (let i = 0; i < h; i++) out.push(`f:${col + i}`);
  for (let i = h - 1; i >= 0; i--) out.push(`e:${col + i}`);
  return out;
}
