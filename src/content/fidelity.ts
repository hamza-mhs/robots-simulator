// Simulation fidelity: the four honest labels from the spec (04-SIMULATION-FIDELITY).
// Every lesson, lab and 3D project resolves to exactly one tier plus its stated limits; the UI shows
// the tier next to Run and the details on demand. Never upgrade a tier without a fixture or a
// hardware measurement to back it.

export type Tier = 'concept' | 'behavioral' | 'validated' | 'calibrated';

export const TIERS: Record<Tier, { label: string; short: string; means: string }> = {
  concept: { label: 'Concept visualisation', short: 'Concept', means: 'An explanatory animation. It shows the idea; it does not predict real numbers.' },
  behavioral: { label: 'Behavioural model', short: 'Behavioural', means: 'Approximates how the real thing responds over a stated range. Good for intuition and trends, not for engineering margins.' },
  validated: { label: 'Numerically validated', short: 'Validated', means: 'Checked against analytic or reference results by automated fixtures, with the measured error recorded. Valid only for the model and range listed.' },
  calibrated: { label: 'Hardware-calibrated', short: 'Calibrated', means: 'Compared with a named physical build and instruments, with uncertainty recorded.' },
};

export interface Fidelity {
  tier: Tier;
  model: string;          // what is actually computed
  limits: string[];       // what is left out
  fixtures?: string[];    // test names in tests/fixtures that back a 'validated' claim
}

const MNA: Fidelity = {
  tier: 'behavioral',
  model: 'Modified nodal analysis of the breadboard netlist every frame. LEDs and diodes are piecewise-linear (knee voltage + 10 Ω), transistors switch between off / active / saturated regions, capacitors use backward-Euler steps.',
  limits: ['No temperature effects', 'Wires are ideal (0.05 Ω)', 'Datasheet spreads (Vf, β, tolerance) are not modelled', 'Damage thresholds are simplified'],
};
/** The breadboard solver as used by guided labs (each lab adds its own limits). */
export const MNA_FIDELITY: Fidelity = MNA;
const VALIDATED_DC: Fidelity = {
  tier: 'validated',
  model: MNA.model,
  limits: [...MNA.limits, 'Validated only for resistive dividers, KCL, RC charging and LED + resistor loops; other circuits on the same page are behavioural'],
  fixtures: ['resistive divider (analytic DC)', 'RC charging (analytic exponential)', 'LED + resistor (the LED-resistor lesson model)'],
};
const LOGIC: Fidelity = {
  tier: 'validated',
  model: 'Ideal digital gates relaxed until stable. Every graded lesson is checked against its full truth table or clocked sequence.',
  limits: ['No propagation delay or timing hazards', 'No electrical loading or logic-level voltages'],
  fixtures: ['logic lessons: reference solutions', 'adders: exact outputs for every input'],
};
const MCU: Fidelity = {
  tier: 'behavioral',
  model: MNA.model + ' The Uno runs an Arduino subset translated to JavaScript (pins, PWM, delay/millis, Serial, Servo), isolated in a sandboxed worker; same inputs replay identically.',
  limits: [...MNA.limits, 'Not a C++ compiler: no pointers, classes, interrupts or Wire/I²C', 'Timing is simulated, not cycle-accurate AVR', 'Pin changes reach the circuit about one frame (~16 ms) after the sketch makes them; logged pin times stay exact'],
};
/** The breadboard solver plus the Arduino-subset runtime, as used by guided labs. */
export const MCU_FIDELITY: Fidelity = MCU;
const CONCEPT_WIDGET: Fidelity = { tier: 'concept', model: 'An interactive explainer of the equations.', limits: ['Not a circuit simulation'] };

const ROBOT_3D: Fidelity = {
  tier: 'concept',
  model: 'Assembly, wiring and motion are visualised from authored dimensions. Moves are scripted animations.',
  limits: ['Dimensions are not yet checked against datasheets for every part', 'No dynamics: nothing falls or slips', 'Not a substitute for a test fit of printed parts'],
};
const HEXAPOD_3D: Fidelity = {
  tier: 'behavioral',
  model: 'Leg angles come from inverse kinematics with the feet planted (tip error ≤ 0.1 mm in fixtures). Balance uses the centre of mass over the support polygon; servo load is static torque from foot force × lever arm.',
  limits: ['Quasi-static: no inertia, impacts or slipping', 'Servo torque from the MG90S datasheet, not measured on your servos', 'Masses are estimates'],
  fixtures: ['2-link IK (widget solver)', 'hexapod leg IK (physics engine ik2)'],
};
const RAPIER: Fidelity = {
  tier: 'behavioral',
  model: 'Rapier rigid-body physics with torque-limited joints in SI units.',
  limits: ['Masses and inertias are estimates', 'Servos are ideal torque-limited motors (no backlash, no voltage sag)'],
};

/** Lessons whose circuits fall inside the validated fixtures. */
const VALIDATED_LESSONS = new Set(['s1-first-led', 's1-divider', 'led-resistor']);
const DC_WIDGETS = new Set(['ohm', 'divider', 'rc', 'colorcode', 'pwm', 'tracewidth', 'battery', 'torque', 'binary']);

export function lessonFidelity(l: { id: string; widget?: string; code?: string; setup?: unknown; kind?: string }): Fidelity {
  if (VALIDATED_LESSONS.has(l.id)) return VALIDATED_DC;
  if (l.widget === 'physics-hexapod') return RAPIER;
  if (l.widget === 'ik2') return { ...CONCEPT_WIDGET, tier: 'validated', model: 'Analytic two-link inverse kinematics.', limits: ['Planar links, no joint limits or mass'], fixtures: ['2-link IK (widget solver)'] };
  if (l.widget === 'gates' || l.widget === 'logic-circuits' || l.widget === 'logic-seq') return LOGIC;
  if (l.code) return MCU;
  if (l.setup) return MNA;
  if (l.widget && DC_WIDGETS.has(l.widget)) return CONCEPT_WIDGET;
  return { tier: 'concept', model: 'Explanation and diagrams.', limits: [] };
}
export const logicFidelity = (): Fidelity => LOGIC;
export const sandboxFidelity = (): Fidelity => MCU;
/** Phase 6 robots: their Run mode is a Rapier world (src/physics/rigs.ts), checked by tests/rigs.test.ts. */
const RIG_3D: Record<string, Fidelity> = {
  'servo-joint': { tier: 'behavioral', model: 'Rapier rigid body on a hinge. The servo is a stiff position loop capped at the MG996R datasheet stall torque, with back-EMF; current is a linear function of torque.', limits: ['Datasheet servo figures, not measured (±20 %)', 'No gear backlash or heating', 'Current is modelled, not measured'] },
  'force-gripper': { tier: 'behavioral', model: 'Rapier fingers on prismatic joints squeezing rigid or spring-loaded objects; the FSR force is the solver\'s contact impulse through the typical FSR 402 curve.', limits: ['FSR curve is typical (±25 % part to part)', 'Sponge is two bodies on a spring, not a soft body', 'Friction coefficients are estimates'] },
  'weight-sorter': { tier: 'behavioral', model: 'Rapier items on a friction-driven belt over a weighing bed on a stiff spring; grams come from the bed\'s deflection, with HX711-sized noise.', limits: ['Load cell is linear and drift-free', 'Belt is a friction model, not a flexible body', 'Calibration factor is a placeholder'] },
  'power-rover': { tier: 'behavioral', model: 'Rapier chassis and wheels driven by a DC-motor torque–speed line; battery voltage from a Li-ion curve minus I·R; INA219 readings are the model\'s volts and amps.', limits: ['Motor and cell figures are vendor-typical', 'Battery drains 60× faster than real', 'No motor heating or driver losses beyond 0.3 V'] },
  'reaction-wheel': { tier: 'behavioral', model: 'Rapier pendulum and flywheel with equal and opposite motor torques; 200 Hz state-feedback controller with sensor noise, torque falling with wheel speed.', limits: ['Motor torque and speed are estimates', 'Bearing friction and frame flex are ignored', 'Starts near upright: no swing-up'] },
};
export function projectFidelity(id: string): Fidelity {
  if (RIG_3D[id]) return RIG_3D[id];
  if (/hexapod|scout/.test(id)) return HEXAPOD_3D;
  return ROBOT_3D;
}
