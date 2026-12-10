// Rapier physics for the Phase 6 robots. Each rig is a small, deterministic world that the robot page steps every
// frame and the tests step headless. Units: metres, kilograms, seconds, newtons, newton-metres; y is up.
// Motor and sensor constants marked "typical" are vendor-typical figures, not measurements of one unit.
import type RAPIER_NS from '@dimforge/rapier3d-compat';
type R = typeof RAPIER_NS;
type Body = RAPIER_NS.RigidBody;

let loading: Promise<R> | null = null;
/** Load and initialise the physics engine once (it ships as WebAssembly). */
export function loadRapier(): Promise<R> {
  loading ??= import('@dimforge/rapier3d-compat').then(async m => { const R = m.default; await R.init(); return R; });
  return loading;
}
const G = 9.81;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Rotation angle of a body about the z axis (bodies here only turn about z). */
const angleZ = (b: Body) => { const q = b.rotation(); return 2 * Math.atan2(q.z, q.w); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Colliders that carry mass but touch nothing (rigs where only the joints matter). */
const GHOST = 0x00010000;
/** Small-object tuning: tolerances in centimetres and stiffer contacts, so a 20 g block isn't squashed 6 mm. */
const smallWorld = (w: RAPIER_NS.World) => { const ip = w.integrationParameters; ip.lengthUnit = 0.01; ip.contact_natural_frequency = 400; ip.numSolverIterations = 8; return w; };
const fixedStep = (world: RAPIER_NS.World, dt: number, sub: number, each: (h: number) => void) => {
  const h = dt / sub; world.timestep = h;
  for (let i = 0; i < sub; i++) { each(h); world.step(); }
};

// ───────────────────────── 1. servo joint test rig ─────────────────────────
/** MG996R, typical datasheet figures: 9.4 kg·cm stall at 4.8 V (0.92 N·m), 2.5 A stall, ~0.17 s/60° no load. */
export const MG996R = { stall: 0.92, stallA: 2.5, idleA: 0.12, speed: 6.2 };
export interface JointInputs { target: number; payload: number; dist: number }
/**
 * An arm on a servo horn: a 170 mm printed link (35 g) with a payload hung at `dist` along it. The servo is a
 * stiff position loop that saturates at the stall torque, which is how a hobby servo behaves under load.
 */
export class ServoJointSim {
  world: RAPIER_NS.World; base: Body; arm!: Body; joint!: RAPIER_NS.RevoluteImpulseJoint;
  readonly L = 0.17; readonly armMass = 0.035; readonly k = MG996R.stall / 0.035; readonly c = 0.12; // full torque at 2° of error, like a stiff hobby servo
  private cur: JointInputs = { target: 0, payload: 0, dist: 0.1 };
  private cmd = 0; // commanded angle after the servo's speed limit
  t = 0;
  private R: R;
  constructor(R: R) { this.R = R; this.world = new R.World({ x: 0, y: -G, z: 0 }); this.base = this.world.createRigidBody(R.RigidBodyDesc.fixed()); this.rebuild(); }
  private rebuild() {
    const { R, world } = this;
    const a0 = this.arm ? angleZ(this.arm) : 0;
    if (this.arm) world.removeRigidBody(this.arm);
    const base = this.base;
    this.arm = world.createRigidBody(R.RigidBodyDesc.dynamic().setRotation({ x: 0, y: 0, z: Math.sin(a0 / 2), w: Math.cos(a0 / 2) }).setAngularDamping(0.05));
    world.createCollider(R.ColliderDesc.cuboid(this.L / 2, 0.006, 0.004).setTranslation(this.L / 2, 0, 0).setMass(this.armMass).setCollisionGroups(GHOST), this.arm);
    if (this.cur.payload > 0) world.createCollider(R.ColliderDesc.ball(0.012).setTranslation(this.cur.dist, 0, 0).setMass(this.cur.payload).setCollisionGroups(GHOST), this.arm);
    this.joint = world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), base, this.arm, true) as RAPIER_NS.RevoluteImpulseJoint;
  }
  get angle() { return angleZ(this.arm); }
  get omega() { return this.arm.angvel().z; }
  /**
   * Torque at the horn right now. The servo's controller sets a drive level u (proportional to the angle error,
   * capped at full power); the motor then gives u × stall torque minus what its back-EMF takes at this speed.
   * That back-EMF is why a stalled, sagging servo creeps to a stop instead of swinging like a pendulum.
   */
  get torque() {
    const u = clamp((this.k * (this.cmd - this.angle) - this.c * this.omega) / MG996R.stall, -1, 1);
    return MG996R.stall * (u - this.omega / MG996R.speed);
  }
  /** Gravity torque the load needs held at the current angle. */
  get needed() { return G * (this.armMass * this.L / 2 + this.cur.payload * this.cur.dist) * Math.cos(this.angle); }
  /** Supply current, typical servo behaviour: idle draw plus a share of the stall current proportional to torque. */
  get amps() { return MG996R.idleA + (MG996R.stallA - MG996R.idleA) * Math.abs(this.torque) / MG996R.stall; }
  get saturated() { return Math.abs(this.k * (this.cmd - this.angle) - this.c * this.omega) >= MG996R.stall; }
  step(dt: number, inp: JointInputs) {
    if (inp.payload !== this.cur.payload || inp.dist !== this.cur.dist) { this.cur = { ...inp }; this.rebuild(); }
    this.cur.target = inp.target;
    // the servo's position loop, applied as a torque every 0.5 ms (a hobby servo updates its motor at ~kHz)
    fixedStep(this.world, dt, Math.max(1, Math.ceil(dt / 0.0005)), h => {
      this.cmd += clamp(inp.target - this.cmd, -MG996R.speed * h, MG996R.speed * h);
      this.arm.resetTorques(true); this.arm.addTorque({ x: 0, y: 0, z: this.torque }, true);
      this.t += h;
    });
  }
}

// ───────────────────────── 2. reaction-wheel pendulum ─────────────────────────
/**
 * Motor constants are estimates for a 24 mm brushless motor with a built-in driver (the Nidec 24H type used in
 * hobby reaction-wheel builds): stall torque and no-load speed should be measured on the real motor.
 */
export const WHEEL_MOTOR = { stall: 0.045, noLoad: 420 }; // N·m, rad/s (≈4000 rpm)
export interface WheelGains { k1: number; k2: number; k3: number }
export const WHEEL_GAINS: WheelGains = { k1: 1.6, k2: 0.16, k3: 0.001 };
export class ReactionWheelSim {
  world: RAPIER_NS.World; pend: Body; wheel: Body;
  readonly m = 0.22; readonly l = 0.085; readonly wheelM = 0.065; readonly wheelR = 0.045; readonly h = 0.11; // h = wheel height on the pendulum
  t = 0; tau = 0; fallen = false; enabled = true;
  private ctl = 0; // controller runs at 200 Hz like the firmware
  private noise: () => number;
  constructor(R: R, tilt = 0.06, seed = 7) {
    this.world = new R.World({ x: 0, y: -G, z: 0 });
    const base = this.world.createRigidBody(R.RigidBodyDesc.fixed());
    this.pend = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setRotation({ x: 0, y: 0, z: Math.sin(tilt / 2), w: Math.cos(tilt / 2) }).setAngularDamping(0.0));
    // pendulum: aluminium/printed arm + motor; its centre of mass sits l above the pivot (fixed 608 bearing)
    this.world.createCollider(R.ColliderDesc.cuboid(0.012, 0.07, 0.01).setTranslation(0, this.l, 0).setMass(this.m).setCollisionGroups(GHOST), this.pend);
    this.world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), base, this.pend, true);
    const wp = this.wheelPos();
    this.wheel = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y, 0).setRotation(this.pend.rotation()));
    this.world.createCollider(R.ColliderDesc.cylinder(0.004, this.wheelR).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }).setMass(this.wheelM).setCollisionGroups(GHOST), this.wheel);
    this.world.createImpulseJoint(R.JointData.revolute({ x: 0, y: this.h, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), this.pend, this.wheel, true);
    let s = seed >>> 0; this.noise = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5);
  }
  private wheelPos() { const a = angleZ(this.pend); return { x: -Math.sin(a) * this.h, y: Math.cos(a) * this.h }; }
  /** Tilt from upright, radians (+ = leaning toward −x). */
  get theta() { return wrap(angleZ(this.pend)); }
  get thetaDot() { return this.pend.angvel().z; }
  /** Wheel speed relative to the pendulum, rad/s: what the motor's hall sensors report. */
  get wheelSpeed() { return this.wheel.angvel().z - this.pend.angvel().z; }
  nudge(impulse = 0.0015) { this.pend.applyTorqueImpulse({ x: 0, y: 0, z: impulse }, true); }
  step(dt: number, gains: WheelGains = WHEEL_GAINS) {
    fixedStep(this.world, dt, Math.max(1, Math.ceil(dt / 0.001)), h => {
      this.t += h; this.ctl += h;
      if (this.ctl >= 0.005) {
        this.ctl -= 0.005;
        // firmware: IMU angle (complementary filter, ~0.1° noise) → state feedback → torque command
        const th = this.theta + this.noise() * 0.003, thd = this.thetaDot + this.noise() * 0.02;
        if (Math.abs(this.theta) > 0.6) this.fallen = true; // past ~35° it can't come back: the firmware cuts the motor
        const want = this.enabled && !this.fallen ? gains.k1 * th + gains.k2 * thd + gains.k3 * this.wheelSpeed : 0;
        // the motor gives less torque the faster it already spins (back-EMF)
        const avail = WHEEL_MOTOR.stall * Math.max(0, 1 - Math.abs(this.wheelSpeed) / WHEEL_MOTOR.noLoad);
        this.tau = clamp(want, -avail, avail);
      }
      // the motor pushes the wheel one way and the pendulum the other
      this.wheel.resetTorques(true); this.pend.resetTorques(true);
      this.wheel.addTorque({ x: 0, y: 0, z: this.tau }, true);
      this.pend.addTorque({ x: 0, y: 0, z: -this.tau }, true);
    });
  }
}

// ───────────────────────── 3. force-sensing gripper ─────────────────────────
/** FSR 402, typical curve from the Interlink guide: ≈6 kΩ at 1 N falling roughly as F^-0.9. Parts vary ±25 %. */
export const fsrOhms = (F: number) => (F < 0.05 ? 1e7 : 6000 * Math.pow(F, -0.9));
/** ADC counts (ESP32, 12-bit, 3.3 V) from the FSR in a divider with a 10 kΩ resistor to ground. */
export const fsrCounts = (F: number) => Math.round(4095 * 10000 / (10000 + fsrOhms(F)));
export type GripObject = 'block' | 'sponge' | 'ball';
export const GRIP_OBJECTS: Record<GripObject, { name: string; mass: number; size: number; k?: number }> = {
  block: { name: 'Wooden block', mass: 0.02, size: 0.03 },
  sponge: { name: 'Foam sponge', mass: 0.006, size: 0.04, k: 260 },
  ball: { name: '40 mm plastic ball', mass: 0.0027, size: 0.04 },
};
export interface GripInputs { close: boolean; targetN: number; lift: boolean }
/**
 * A parallel gripper: one MG90S turns a pinion that drives both finger racks (pinion Ø16 mm, so the stall torque
 * gives ≈24 N on the pair). The firmware closes at a steady speed until the FSR on the left finger reads the target
 * force, then holds. The object sits on the table; "lift" raises the palm, and friction (μ ≈ 0.6 on the rubber
 * pads) decides whether the object comes too.
 */
export class GripperSim {
  world: RAPIER_NS.World; palm: Body; fingers: Body[] = []; joints: RAPIER_NS.PrismaticImpulseJoint[] = []; parts: Body[] = []; padColliders: RAPIER_NS.Collider[] = []; objColliders: RAPIER_NS.Collider[] = [];
  readonly open = 0.035; readonly speed = 0.02; readonly maxF = 12; // per finger, N
  pos = this.open; force = 0; holding = false; palmY = 0.06; t = 0;
  kind: GripObject;
  constructor(R: R, kind: GripObject = 'block') {
    this.kind = kind;
    const w = this.world = smallWorld(new R.World({ x: 0, y: -G, z: 0 }));
    const ground = w.createRigidBody(R.RigidBodyDesc.fixed());
    w.createCollider(R.ColliderDesc.cuboid(0.3, 0.01, 0.3).setTranslation(0, -0.01, 0).setFriction(0.5), ground);
    this.palm = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, this.palmY, 0));
    for (const s of [-1, 1]) {
      const f = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(s * this.open, this.palmY - 0.035, 0).setGravityScale(0).lockRotations());
      this.padColliders.push(w.createCollider(R.ColliderDesc.cuboid(0.004, 0.022, 0.012).setFriction(0.6).setMass(0.01), f));
      const j = w.createImpulseJoint(R.JointData.prismatic({ x: s * this.open, y: -0.035, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), this.palm, f, true) as RAPIER_NS.PrismaticImpulseJoint;
      j.configureMotorModel(R.MotorModel.ForceBased); j.setMotorMaxForce(this.maxF); j.setContactsEnabled(false);
      this.fingers.push(f); this.joints.push(j);
    }
    const o = GRIP_OBJECTS[kind], hs = o.size / 2;
    if (o.k) {
      // a sponge: two halves joined by a stiff-ish spring, so squeezing it takes travel
      for (const s of [-1, 1]) { const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(s * hs / 2, hs, 0).lockRotations()); this.objColliders.push(w.createCollider(R.ColliderDesc.cuboid(hs / 2, hs, hs).setMass(o.mass / 2).setFriction(0.8), b)); this.parts.push(b); }
      const sj = w.createImpulseJoint(R.JointData.prismatic({ x: hs / 2, y: 0, z: 0 }, { x: -hs / 2, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), this.parts[0], this.parts[1], true) as RAPIER_NS.PrismaticImpulseJoint;
      sj.configureMotorModel(R.MotorModel.ForceBased); sj.configureMotorPosition(0, o.k, 2); sj.setMotorMaxForce(100); sj.setContactsEnabled(false);
    } else {
      const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, hs, 0));
      this.objColliders.push(w.createCollider(kind === 'ball' ? R.ColliderDesc.ball(hs).setMass(o.mass).setFriction(0.5) : R.ColliderDesc.cuboid(hs, hs, hs).setMass(o.mass).setFriction(0.6), b));
      this.parts.push(b);
    }
  }
  /** Contact force on the left finger's pad (what the FSR feels), from the solver's contact impulses. */
  private padForce(h: number) {
    let imp = 0;
    for (const oc of this.objColliders) this.world.contactPair(this.padColliders[0], oc, m => { for (let i = 0; i < m.numContacts(); i++) imp += m.contactImpulse(i); });
    return imp / h;
  }
  get objectY() { return this.parts.reduce((s, p) => s + p.translation().y, 0) / this.parts.length; }
  get gap() { return this.fingers[1].translation().x - this.fingers[0].translation().x - 0.008; }
  step(dt: number, inp: GripInputs) {
    fixedStep(this.world, dt, Math.max(1, Math.ceil(dt / 0.002)), h => {
      this.t += h;
      // the FSR through its RC filter (~10 ms), read by the firmware every loop
      this.force = 0.8 * this.force + 0.2 * this.padForce(h);
      // firmware: close at a steady speed until the FSR reads the target, then stop moving the servo
      const reading = this.force;
      if (!inp.close) { this.holding = false; this.pos = Math.min(this.open, this.pos + this.speed * 2 * h); }
      else if (!this.holding) { if (reading >= inp.targetN) this.holding = true; else this.pos = Math.max(0.003, this.pos - this.speed * h); }
      this.joints.forEach((j, k) => j.configureMotorPosition((k ? 1 : -1) * (this.pos - this.open), 4000, 60));
      const want = inp.lift && this.holding ? 0.11 : 0.06;
      this.palmY += clamp(want - this.palmY, -0.04 * h, 0.04 * h);
      this.palm.setNextKinematicTranslation({ x: 0, y: this.palmY, z: 0 });
    });
  }
}

// ───────────────────────── 4. weight-sorting conveyor ─────────────────────────
/** Diverter angle when an item is heavy, radians. */
export const GATE_OPEN = 0.8;
export interface ConveyorItem { body: Body; mass: number; measured?: number; bin?: 'light' | 'heavy'; landed?: 'light' | 'heavy'; counted?: boolean }
/**
 * A belt conveyor whose middle section sits on a 1 kg bar load cell (via an HX711). The belt is a friction drive:
 * anything resting on it is pulled toward belt speed by friction (μ ≈ 0.5), never faster. The weighing bed is a
 * body on a stiff vertical spring, so the reading comes from how far it really sinks. A servo gate at the end
 * sends heavy items right and light ones straight on.
 */
export class ConveyorSim {
  world: RAPIER_NS.World; bed: Body; gate: Body; items: ConveyorItem[] = [];
  readonly beltV = 0.06; readonly kCell = 4.0e4; readonly gateAt: [number, number] = [0.105, 0.045]; readonly bedM = 0.08; readonly bedX: [number, number] = [-0.03, 0.03]; readonly endX = 0.2;
  belt = true; gateAngle = 0; gateNow = 0; state: 'run' | 'settle' | 'weigh' = 'run'; timer = 0; lastGram = 0; private sum = 0; private n = 0; private nextSample = 0; threshold = 60; t = 0; sorted = { light: 0, heavy: 0 }; tare = 0;
  private noise: () => number;
  private R: R;
  constructor(R: R, seed = 3) {
    this.R = R;
    const w = this.world = smallWorld(new R.World({ x: 0, y: -G, z: 0 }));
    const frame = w.createRigidBody(R.RigidBodyDesc.fixed());
    // belt bed either side of the scale, top at y = 0
    // the bed itself is slippery: the belt's pull is applied below as friction toward belt speed
    const slick = (d: RAPIER_NS.ColliderDesc) => d.setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min);
    w.createCollider(slick(R.ColliderDesc.roundCuboid(0.088, 0.003, 0.023, 0.002).setTranslation(-0.125, -0.005, 0)), frame);
    w.createCollider(slick(R.ColliderDesc.roundCuboid(0.0805, 0.003, 0.023, 0.002).setTranslation(0.1175, -0.005, 0)), frame);
    // floor and bins below the end
    w.createCollider(R.ColliderDesc.cuboid(0.6, 0.01, 0.6).setTranslation(0, -0.12, 0), frame);
    this.bed = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, -0.005, 0).lockRotations());
    w.createCollider(slick(R.ColliderDesc.roundCuboid(0.0275, 0.003, 0.023, 0.002)).setMass(this.bedM), this.bed);
    const sj = w.createImpulseJoint(R.JointData.prismatic({ x: 0, y: -0.005, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), frame, this.bed, true) as RAPIER_NS.PrismaticImpulseJoint;
    sj.configureMotorModel(R.MotorModel.ForceBased); sj.configureMotorPosition(0, this.kCell, 60); sj.setMotorMaxForce(1e4); sj.setContactsEnabled(false);
    // diverter: a 100 mm printed arm on a servo just outside the far belt edge. Parked along the edge it lets items
    // pass; swung 46° across the belt it steers them off the near side into the "heavy" bin.
    this.gate = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.gateAt[0], 0.014, this.gateAt[1]));
    w.createCollider(R.ColliderDesc.cuboid(0.05, 0.012, 0.0015).setTranslation(0.05, 0, 0).setFriction(0.1), this.gate);
    let s = seed >>> 0; this.noise = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5);
    for (let i = 0; i < 30; i++) this.world.step();
    this.tare = this.bed.translation().y; // HX711 tare at start: empty bed
  }
  add(mass: number) {
    const R = this.R, s = 0.012;
    const b = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-0.2, s + 0.002, 0).setLinearDamping(0.05));
    this.world.createCollider(R.ColliderDesc.roundCuboid(s - 0.0015, s - 0.0015, s - 0.0015, 0.0015).setMass(mass).setFriction(0.5), b);
    this.items.push({ body: b, mass });
  }
  /** Grams the HX711 reports: spring deflection × stiffness ÷ g, plus ±0.3 g of noise. */
  get grams() { return ((this.tare - this.bed.translation().y) * this.kCell / G) * 1000 + this.noise() * 0.6; }
  /** The break-beam across the belt just before the scale's centre. */
  get beam() { return this.items.some(it => { const p = it.body.translation(); return it.measured === undefined && Math.abs(p.x) < 0.012 && p.y > 0 && p.y < 0.05; }); }
  step(dt: number) {
    fixedStep(this.world, dt, Math.max(1, Math.ceil(dt / 0.004)), h => {
      this.t += h; this.timer += h;
      // firmware state machine
      if (this.state === 'run' && this.beam) { this.belt = false; this.state = 'settle'; this.timer = 0; }
      else if (this.state === 'settle' && this.timer > 0.6) { this.state = 'weigh'; this.timer = 0; this.sum = 0; this.n = 0; this.nextSample = 0; }
      else if (this.state === 'weigh') {
        // average 20 readings: the HX711 delivers 80 per second, so this takes 0.25 s
        if (this.timer >= this.nextSample) { this.sum += this.grams; this.n++; this.nextSample += 1 / 80; }
        if (this.n >= 20) {
          this.lastGram = this.sum / this.n;
          const on = this.items.find(it => it.measured === undefined && Math.abs(it.body.translation().x) < 0.03);
          if (on) { on.measured = this.lastGram; on.bin = this.lastGram >= this.threshold ? 'heavy' : 'light'; }
          this.gateAngle = on?.bin === 'heavy' ? GATE_OPEN : 0;
          this.belt = true; this.state = 'run'; this.timer = 0;
        }
      }
      // friction drive: items on the belt (or on the bed while the belt runs) are pulled toward belt speed
      for (const it of this.items) {
        const p = it.body.translation(), v = it.body.linvel();
        if (p.y < 0.03 && p.y > 0 && p.x > -0.22 && p.x < this.endX && Math.abs(p.z) < 0.03) {
          const target = this.belt ? this.beltV : 0, dv = clamp(target - v.x, -0.5 * G * h, 0.5 * G * h);
          it.body.setLinvel({ x: v.x + dv, y: v.y, z: v.z * 0.9 }, true);
        }
        if (p.y < -0.06 && it.landed === undefined) it.landed = p.z < -0.03 ? 'heavy' : 'light';
      }
      this.gateNow += clamp(this.gateAngle - this.gateNow, -6 * h, 6 * h); // SG90: ~0.1 s/60°
      const q = this.gateNow; this.gate.setNextKinematicRotation({ x: 0, y: Math.sin(q / 2), z: 0, w: Math.cos(q / 2) });
    });
    for (const it of this.items) if (it.bin && !it.counted && it.body.translation().y < -0.06) { it.counted = true; this.sorted[it.bin]++; }
  }
}

// ───────────────────────── 5. power-aware rover ─────────────────────────
/** TT gear motor (1:48), typical vendor figures at 6 V: ~200 rpm no load, ~0.08 N·m stall, ~1.2 A stall, 0.15 A no load. */
export const TT = { stall6: 0.08, noLoad6: 21, stallA: 1.2, idleA: 0.15 };
/** 2S Li-ion (two 18650s): open-circuit voltage from state of charge, ~0.12 Ω total internal resistance. */
export const ocv2s = (soc: number) => 2 * (3.3 + 0.9 * soc - 0.3 * Math.pow(1 - soc, 6));
/** Course: flat, a 12° ramp up at RAMP_X to a 6 cm deck DECK_L long, and down again. */
export const RAMP_X = 0.6, DECK_L = 0.5, RAMP_W = 1.6;
/** Power-saver budget for the whole rover, watts. */
export const SAVER_W = 3.5;
type V3 = { x: number; y: number; z: number };
const rot = (q: { x: number; y: number; z: number; w: number }, v: V3): V3 => {
  // v' = q v q*
  const ix = q.w * v.x + q.y * v.z - q.z * v.y, iy = q.w * v.y + q.z * v.x - q.x * v.z, iz = q.w * v.z + q.x * v.y - q.y * v.x, iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x };
};
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export interface RoverInputs { drive: number; turn: number; powerSaver: boolean }
/**
 * A two-wheel rover on TT gear motors with an INA219 in the battery lead. The firmware reads volts and amps and
 * sets a PWM ceiling: 70 % normally (≈6 V average from a full pack), 50 % and a 3.5 W budget in power-saver mode,
 * stop below 6.4 V.
 * Patrol: out over the ramp, turn round, back, repeat.
 */
export class PowerRoverSim {
  world: RAPIER_NS.World; chassis: Body; wheels: Body[] = [];
  readonly r = 0.0325; readonly track = 0.13; readonly capAh = 2.6; readonly rint = 0.12;
  soc = 1; volts = 8.4; amps = 0; watts = 0; avgW = 0; duty = [0, 0]; t = 0; odo = 0; energy = 0; mode: 'normal' | 'saver' | 'low' = 'normal';
  leg: 'out' | 'turnBack' | 'back' | 'turnOut' = 'out'; private legOdo = 0;
  /** The simulator drains the battery this many times faster than real life, so a run shows the effect. */
  drainScale = 60;
  constructor(R: R) {
    const w = this.world = new R.World({ x: 0, y: -G, z: 0 });
    const ground = w.createRigidBody(R.RigidBodyDesc.fixed());
    w.createCollider(R.ColliderDesc.cuboid(20, 0.01, 20).setTranslation(0, -0.01, 0).setFriction(0.9), ground);
    // a 12° ramp up to a 6 cm deck, then back down
    const A = 0.21, half = 0.15, rise = 2 * half * Math.sin(A), run = 2 * half * Math.cos(A), x0 = RAMP_X;
    const ramp = (x: number, ang: number) => w.createCollider(R.ColliderDesc.cuboid(half, 0.01, RAMP_W / 2).setTranslation(x, half * Math.sin(A) - 0.01 * Math.cos(A), 0).setRotation({ x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) }).setFriction(0.9), ground);
    ramp(x0 + run / 2, A);
    w.createCollider(R.ColliderDesc.cuboid(DECK_L / 2, rise / 2, RAMP_W / 2).setTranslation(x0 + run + DECK_L / 2, rise / 2, 0).setFriction(0.9), ground);
    ramp(x0 + run + DECK_L + run / 2, -A);
    this.chassis = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, 0.05, 0).setAngularDamping(0.5));
    w.createCollider(R.ColliderDesc.cuboid(0.075, 0.02, 0.05).setMass(0.42), this.chassis);
    w.createCollider(R.ColliderDesc.ball(0.008).setTranslation(-0.065, -0.042, 0).setFriction(0.0).setFrictionCombineRule(R.CoefficientCombineRule.Min).setMass(0.005), this.chassis); // ball caster: rolls, so no sliding friction
    for (const s of [-1, 1]) {
      const wb = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0.035, this.r, s * this.track / 2).setAngularDamping(0.1));
      w.createCollider(R.ColliderDesc.cylinder(0.0125, this.r).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }).setFriction(1.0).setMass(0.03), wb);
      const j = w.createImpulseJoint(R.JointData.revolute({ x: 0.035, y: this.r - 0.05, z: s * this.track / 2 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), this.chassis, wb, true);
      j.setContactsEnabled(false);
      this.wheels.push(wb);
    }
  }
  get x() { return this.chassis.translation().x; }
  private fwd() { return rot(this.chassis.rotation(), { x: 1, y: 0, z: 0 }); }
  /** Nose-up angle, radians. */
  get pitch() { return Math.asin(clamp(this.fwd().y, -1, 1)); }
  /** Heading about the vertical, radians (0 = +x, π = coming back). */
  get yaw() { const f = this.fwd(); return Math.atan2(-f.z, f.x); }
  /** Firmware power policy: INA219 volts/amps in, PWM ceiling out. */
  private cap(saver: boolean) {
    this.mode = this.volts < 6.4 ? 'low' : saver ? 'saver' : 'normal';
    // TT motors are rated 3–6 V: on a full 8.4 V pack 70 % PWM averages ≈5.9 V, so that's the ceiling
    let c = this.mode === 'low' ? 0 : this.mode === 'saver' ? 0.5 : 0.7;
    // keep the whole rover under ~3.5 W, from a 0.25 s average of the INA219 readings
    if (this.mode === 'saver' && this.avgW > SAVER_W) c *= SAVER_W / this.avgW;
    return c;
  }
  /**
   * Patrol firmware: 2.6 m out by the wheel encoders (over the ramp), turn 180° by the gyro, 2.6 m back, turn,
   * repeat. Heading is held with the gyro on the straights.
   */
  autopilot(): { drive: number; turn: number } {
    const yaw = this.yaw, err = (want: number) => Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
    const go = (next: typeof this.leg) => { this.leg = next; this.legOdo = this.odo; };
    const run = this.odo - this.legOdo;
    if (this.leg === 'out' || this.leg === 'back') {
      const want = this.leg === 'out' ? 0 : Math.PI;
      if (run > 2.6) go(this.leg === 'out' ? 'turnBack' : 'turnOut');
      return { drive: run > 2.4 ? 0.5 : 1, turn: clamp(err(want) * 3, -0.4, 0.4) }; // slow down for the turn
    }
    const want = this.leg === 'turnBack' ? Math.PI : 0, e = err(want);
    if (Math.abs(e) < 0.06) go(this.leg === 'turnBack' ? 'back' : 'out');
    return { drive: 0, turn: clamp(e * 1.5, -0.6, 0.6) };
  }
  step(dt: number, inp: RoverInputs) {
    fixedStep(this.world, dt, Math.max(1, Math.ceil(dt / 0.004)), h => {
      this.t += h;
      const c = this.cap(inp.powerSaver);
      // right wheel (index 1, +z) faster turns left
      const want = [inp.drive - inp.turn, inp.drive + inp.turn].map(d => clamp(d, -1, 1) * c);
      this.duty = this.duty.map((d, k) => d + clamp(want[k] - d, -3 * h, 3 * h));
      const q = this.chassis.rotation(), axle = rot(q, { x: 0, y: 0, z: 1 }), cw = this.chassis.angvel();
      let iTot = 0.09, fwd = 0; // ESP32 + INA219 + driver logic
      this.chassis.resetTorques(true);
      this.wheels.forEach((wb, k) => {
        // each motor sees duty × battery volts (minus ~0.3 V in the TB6612); torque falls with speed (back-EMF)
        const d = this.duty[k], v = d * Math.max(0, this.volts - 0.3), aw = wb.angvel();
        const spin = -dot({ x: aw.x - cw.x, y: aw.y - cw.y, z: aw.z - cw.z }, axle); // + = rolling forward
        const w0 = TT.noLoad6 * v / 6, tStall = TT.stall6 * v / 6;
        const tau = Math.abs(w0) > 0.1 ? clamp(tStall * (1 - spin / w0), -Math.abs(tStall), Math.abs(tStall)) : 0;
        wb.resetTorques(true);
        wb.addTorque({ x: -axle.x * tau, y: -axle.y * tau, z: -axle.z * tau }, true);
        this.chassis.addTorque({ x: axle.x * tau, y: axle.y * tau, z: axle.z * tau }, true);
        iTot += Math.abs(d) > 0.01 ? TT.idleA * Math.abs(d) + (TT.stallA - TT.idleA) * Math.abs(tau) / TT.stall6 * Math.abs(d) : 0;
        fwd += spin / 2;
      });
      this.odo += Math.abs(fwd) * this.r * h; // encoders: the average of both wheels (a turn on the spot adds nothing)
      this.amps = iTot;
      this.volts = ocv2s(this.soc) - this.amps * this.rint;
      this.watts = this.volts * this.amps;
      this.energy += this.watts * h;
      this.avgW += (this.watts - this.avgW) * Math.min(1, h / 0.25);
      this.soc = Math.max(0, this.soc - (this.amps * h * this.drainScale) / (this.capAh * 3600));
    });
  }
}
