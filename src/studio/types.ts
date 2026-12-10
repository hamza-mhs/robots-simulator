import type * as THREE from 'three';
import type { Asm } from '../models/assembly';

/** What a learner sees when hovering a part. Keep each field to one or two short sentences. */
export interface PartInfo {
  name: string;
  what: string;      // what it is, in plain words
  why: string;       // why it's in this robot
  without: string;   // what happens if it's missing / broken
  spot?: string;     // why it sits where it sits
  specs?: [string, string][];
  amps?: number;     // typical current when powered (A), estimate
  rail?: string;     // rail id it draws from
  runAmps?: number;  // typical current while the robot runs
  printed?: { material: string; infill: string; time: string };
  qty?: number;
  cat: 'brain' | 'motor' | 'sensor' | 'power' | 'printed' | 'hardware' | 'screen';
  // ── electrical facts used by the checker (all optional)
  vin?: [number, number];   // allowed supply voltage on its rail
  logic?: 3.3 | 5;          // I/O voltage
  tol5?: boolean;           // inputs survive 5 V
  outs?: string[];          // pins that DRIVE a voltage (so a 5 V part can hurt a 3.3 V one)
  peakAmps?: number;        // stall / start-up / full-throttle current (per unit)
  pinMaxmA?: number;        // for brains: safe current per GPIO pin
  pwmMax?: number;          // the code never drives it above this fraction of the supply (motors)
  shell?: boolean;          // an enclosure / cover: X-ray makes it see-through
}

export interface WireDef {
  id: string;
  from: string;      // "<part>.<pin>"  part = instance name, or a BOM key that is unique
  to: string;
  color: 'red' | 'black' | 'yellow' | 'blue' | 'green' | 'orange' | 'white' | 'purple' | 'brown' | 'grey';
  carries: string;   // "I²C data", "6 V for the servos"
  why: string;
  avoid?: string;
  amps?: number;     // typical current through it
  volts?: number;
  divider?: boolean; // signal goes through a divider / level shifter
  awg?: number;      // wire thickness when it's not a jumper wire
  conn?: string;     // exactly what physically makes this connection (jumper type and length, servo lead, soldered silicone wire, perfboard trace…)
  via?: string[];    // route the wire through these points ("<part>.<pin>": cable slots, clips, holes)
}

export interface StepDef {
  title: string;
  say: string;          // one or two plain sentences: what happens in this step
  why: string;          // why we do it / why this way
  careful?: string;     // what to avoid
  add?: string[];       // part instances or BOM keys that appear in this step
  wires?: string[];     // wire ids drawn in this step
  code?: [number, number][]; // code line ranges (1-based, inclusive) that matter now
  power?: boolean;      // power is on from this step onward
  focus?: string[];     // what the camera should frame (defaults to add + wire ends)
  chapter?: string;     // groups atomic steps on the timeline
  from?: Record<string, [number, number, number]>; // where a part comes from (offset in its parent's frame)
  spin?: string[];      // parts that turn while they move in (screws, nuts)
}

export interface CodeLine { t: string; n?: string }

export interface Control { id: string; label: string; min?: number; max?: number; step?: number; value: number; kind: 'slider' | 'toggle' | 'button' }
export interface RunState { t: number; dt: number; params: Record<string, number> }
export interface RunHooks {
  /** Animate one frame of the finished robot. Returns a short live status line. */
  frame(s: RunState): { status: string; load: number };
  /** Each actuator's current value in FIRMWARE units (servo degrees as written by the code, motor % of full PWM), keyed by ActuatorDef.id. */
  joints?(): Record<string, number>;
  /** put the robot back in its resting pose (used when leaving Run mode) */
  rest?(): void;
  controls?: Control[];
}

export interface Built3D {
  asm: Asm;
  camera: [number, number, number];
  target: [number, number, number];
  run: RunHooks;
  /** called with explode amount (0..1) so jointed robots can straighten for the exploded view */
  setExplode?: (t: number) => void;
  /** scenery shown only while running (walls, obstacles, a track, a virtual drone) */
  props?: THREE.Object3D;
  /** camera also follows the robot up and down while running (flying things) */
  followY?: boolean;
}

export interface Rail {
  id: string; name: string; volts: number; capA: number; from: string;
  kind?: 'battery' | 'buck' | 'ubec' | 'linear' | 'usb' | 'supply';
  mAh?: number;        // battery capacity
  cells?: number;      // LiPo / Li-ion cells in series (full = 4.2 V, empty ≈ 3.5 V each)
  dropout?: number;    // regulator: needs at least this much more on its input
  vinMax?: number;     // regulator: highest input it survives
  peakA?: number;      // short bursts it can deliver
}

export type CheckLevel = 'ok' | 'warn' | 'fail';
export interface Check { level: CheckLevel; title: string; detail: string; math?: string }

/**
 * One physical actuator, tied across every view (spec 05 "one project, one coherent record"):
 * the 3D part instance, the wire(s) that drive it, the brain-side pin or channel, the firmware text
 * that addresses that same pin, and its limits in the firmware's own units.
 * tests/reconcile.test.ts checks all of these agree.
 */
export interface ActuatorDef {
  id: string;
  label: string;
  kind: 'servo' | 'motor' | 'passive';
  part: string;                 // instance name in the 3D assembly
  control?: string[];           // brain-side pins/channels that command it ("shield.S3", "pcaA.CH0", "esp32.D13")
  driver?: { part: string; ins: string[]; outs: string[] };  // H-bridge between brain and motor
  code?: string[];              // the firmware must contain each of these exactly
  min: number; max: number; rest: number;
  unit: '°' | '%';
  limitSource: string;          // where the limit comes from ("firmware MINA/MAXA", "MG90S travel", "design estimate")
}

export interface ProjectDef {
  id: string;
  name: string;
  tagline: string;
  category: 'Walking robots' | 'Wheeled robots' | 'Robot arms' | 'Sensing & tracking' | 'AI robots' | 'Balancing' | 'Flying' | 'Music & fun';
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  time: string;
  brain: string;
  sensors: string[];
  honest?: string;                    // what the simulator fakes, said plainly
  build(): Built3D;
  parts: Record<string, PartInfo>;    // keyed by BOM key (asm part key)
  nameOf?: (inst: string, key: string) => string | null; // optional per-instance display names
  wires: WireDef[];
  /** Max height (mm) a drawn wire arcs above its end pins; keep it low when a shell sits close over the electronics. */
  wireLift?: number;
  rails: Rail[];
  steps: StepDef[];
  code: { file: string; lines: CodeLine[] };
  /** more files that run somewhere else (a laptop, a GPU machine) */
  extra?: { file: string; where: string; lines: CodeLine[] }[];
  /** a bigger workflow around the robot, e.g. train in simulation → deploy */
  pipeline?: { title: string; where: string; what: string; real?: string }[];
  breaks: { title: string; see: string; why: string; fix: string }[];
  howItWorks: string[];               // 3–5 short sentences, the whole robot explained simply
  /** extra project-specific electrical maths (LED resistors, transistor base current…) */
  checks?: () => Check[];
  /** what happens each time round the main loop: [from, to, message] between named actors */
  sequence?: [string, string, string][];
  /** Actuators reconciled across 3D, wiring and firmware (Phase 3 targets: arm, hexapod, mars-rover). */
  actuators?: ActuatorDef[];
}

export type Obj = THREE.Object3D;
