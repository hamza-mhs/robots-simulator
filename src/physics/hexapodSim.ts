// Physics hexapod (Rapier). Real rigid bodies, gravity, friction, and servo joints whose motors have
// a TORQUE LIMIT, so an under-powered robot sags, stalls and falls instead of magically holding pose.
//
// Units: metres, kilograms, seconds, newton-metres. 1 kg·cm ≈ 0.0981 N·m.
// Frame: x forward, y up, z right (matching the kinematic 3D viewer).

import type RAPIER_NS from '@dimforge/rapier3d-compat';
type R = typeof RAPIER_NS;

export const LEG_YAW = [45, 90, 135, -135, -90, -45].map(d => (d * Math.PI) / 180); // RF RM RR LR LM LF
export const LEG_NAMES = ['RF', 'RM', 'RR', 'LR', 'LM', 'LF'];
export const GAITS = {
  tripod: { duty: 0.5, off: [0, 0.5, 0, 0.5, 0, 0.5] },
  ripple: { duty: 2 / 3, off: [0, 2 / 3, 1 / 3, 0.5, 1 / 6, 5 / 6] },
  wave: { duty: 5 / 6, off: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6] },
};
export const SERVOS: Record<string, { torque: number; mass: number; speed: number }> = {
  // stall torque N·m at ~5 V, mass kg, no-load speed rad/s
  SG90: { torque: 0.177, mass: 0.009, speed: 10.5 },
  MG90S: { torque: 0.196, mass: 0.0134, speed: 10.5 },
  MG996R: { torque: 0.92, mass: 0.055, speed: 5.5 },
};

export interface HexConfig {
  servo: keyof typeof SERVOS;
  frameMass: number; // body + electronics + battery (kg)
  coxa: number; femur: number; tibia: number; // m
  mountR: number;
}
export interface GaitParams { gait: keyof typeof GAITS; walking: boolean; stride: number; turn: number; height: number; lift: number; spread: number; period: number }

export const DEFAULT_CFG: HexConfig = { servo: 'MG90S', frameMass: 0.45, coxa: 0.03, femur: 0.05, tibia: 0.075, mountR: 0.06 };
export const DEFAULT_GAIT: GaitParams = { gait: 'tripod', walking: false, stride: 0.035, turn: 0, height: 0.06, lift: 0.025, spread: 0.05, period: 1.0 };

/** 2-link planar IK (law of cosines), knee up. Returns [θ1, θ2] and whether reachable. */
export function ik2(x: number, y: number, L1: number, L2: number): [number, number, boolean] {
  let c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  const ok = c2 >= -1 && c2 <= 1;
  c2 = Math.max(-1, Math.min(1, c2));
  const t2 = -Math.acos(c2);
  const t1 = Math.atan2(y, x) - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
  return [t1, t2, ok];
}

/** Foot targets (body frame) for a gait phase → joint angles for all 18 servos. */
export function legTargets(cfg: HexConfig, g: GaitParams, phase: number): { angles: number[][]; feet: [number, number, number][] } {
  const gait = GAITS[g.gait];
  const reach = cfg.mountR + cfg.coxa + g.spread;
  const angles: number[][] = [], feet: [number, number, number][] = [];
  LEG_YAW.forEach((a, i) => {
    let s = 0, lift = 0;
    if (g.walking) {
      const ph = (phase + gait.off[i]) % 1;
      if (ph < gait.duty) s = 0.5 - ph / gait.duty;
      else { const u = (ph - gait.duty) / (1 - gait.duty); s = -0.5 + u; lift = Math.sin(Math.PI * u) * g.lift; }
    }
    const turnRad = (g.turn * Math.PI) / 180;
    const fx = reach * Math.cos(a) + s * (g.stride - Math.sin(a) * reach * turnRad);
    const fz = reach * Math.sin(a) + s * (Math.cos(a) * reach * turnRad);
    const fy = -g.height + lift;
    feet.push([fx, fy, fz]);
    angles.push(legAngles(cfg, i, [fx, fy, fz]).slice(0, 3) as number[]);
  });
  return { angles, feet };
}

/** One leg's IK: foot position in the body's IK frame (m) → [coxa, femur, tibia, reachable 1/0]. */
export function legAngles(cfg: HexConfig, i: number, f: [number, number, number]): [number, number, number, number] {
  const a = LEG_YAW[i];
  const mx = cfg.mountR * Math.cos(a), mz = cfg.mountR * Math.sin(a);
  const rx = f[0] - mx, rz = f[2] - mz;
  let coxa = Math.atan2(rz, rx) - a; coxa = Math.atan2(Math.sin(coxa), Math.cos(coxa));
  const r = Math.hypot(rx, rz) - cfg.coxa;
  const [t1, t2, ok] = ik2(r, f[1], cfg.femur, cfg.tibia);
  return [coxa, t1, t2, ok ? 1 : 0];
}

/**
 * Static foot forces: how a body of weight W (N) with its centre of mass at (cx, cz) shares out over the feet on the ground.
 * More than three feet is statically indeterminate; this picks the smoothest split that still balances force and moment
 * (minimum-norm solution, re-solved without any foot that would have to pull). Returns N per foot (0 for feet in the air).
 */
export function footForces(feet: [number, number][], onGround: boolean[], cx: number, cz: number, W: number): number[] {
  let act = feet.map((_, i) => onGround[i]);
  for (let iter = 0; iter < 6; iter++) {
    const idx = act.map((v, i) => (v ? i : -1)).filter(i => i >= 0);
    const N = feet.map(() => 0);
    if (idx.length === 0) return N;
    // rows: Σ N = W, Σ N·dx = 0, Σ N·dz = 0  →  N = Aᵀ (A Aᵀ)⁻¹ b
    const rows = idx.map(i => [1, feet[i][0] - cx, feet[i][1] - cz]);
    const M = [0, 1, 2].map(r => [0, 1, 2].map(c => rows.reduce((s2, row) => s2 + row[r] * row[c], 0)));
    const inv = inv3(M);
    if (!inv) { idx.forEach(i => (N[i] = W / idx.length)); return N; }
    const y = [inv[0][0] * W, inv[1][0] * W, inv[2][0] * W];
    let neg = false;
    idx.forEach((i, k) => { const n = rows[k][0] * y[0] + rows[k][1] * y[1] + rows[k][2] * y[2]; N[i] = n; if (n < -1e-6) neg = true; });
    if (!neg) return N;
    let worst = idx[0]; idx.forEach(i => { if (N[i] < N[worst]) worst = i; });
    act = act.map((v, i) => v && i !== worst);
  }
  return feet.map(() => 0);
}
function inv3(m: number[][]): number[][] | null {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, k] = m[2];
  const A = e * k - f * h, B = -(d * k - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const s = 1 / det;
  return [[A * s, -(b * k - c * h) * s, (b * f - c * e) * s], [B * s, (a * k - c * g) * s, -(a * f - c * d) * s], [C * s, -(a * h - b * g) * s, (a * e - b * d) * s]];
}

/** Signed distance (m) from point p to the convex hull of pts: + inside (margin to the nearest edge), − outside. */
export function supportMargin(pts: [number, number][], p: [number, number]): number {
  if (pts.length < 3) return -1;
  const c = pts.reduce((s2, q) => [s2[0] + q[0] / pts.length, s2[1] + q[1] / pts.length], [0, 0]);
  const hull = [...pts].sort((u, v) => Math.atan2(u[1] - c[1], u[0] - c[0]) - Math.atan2(v[1] - c[1], v[0] - c[0]));
  let m = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length], ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
    // inward normal (hull sorted counter-clockwise around its centroid)
    const d = ((p[0] - a[0]) * -ez + (p[1] - a[1]) * ex) / L;
    const dc = ((c[0] - a[0]) * -ez + (c[1] - a[1]) * ex) / L;
    m = Math.min(m, Math.sign(dc || 1) * d);
  }
  return m;
}

interface Joint { j: RAPIER_NS.RevoluteImpulseJoint; parent: RAPIER_NS.RigidBody; child: RAPIER_NS.RigidBody; axis: [number, number, number]; target: number }

export class HexapodSim {
  R: R;
  world: RAPIER_NS.World;
  body!: RAPIER_NS.RigidBody;
  links: { body: RAPIER_NS.RigidBody; len: number; leg: number; seg: number }[] = [];
  joints: Joint[] = [];
  cfg: HexConfig;
  t = 0;
  phase = 0;
  torqueLimit: number;
  stiffness: number;
  fallen = false;
  startX = 0;

  constructor(R: R, cfg: HexConfig, g: GaitParams) {
    this.R = R;
    this.cfg = cfg;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 240;
    this.world.integrationParameters.numSolverIterations = 8;
    this.world.integrationParameters.numInternalPgsIterations = 4; // light links on a heavy body need extra joint iterations
    const sv = SERVOS[cfg.servo];
    this.torqueLimit = sv.torque;
    // servo controller: stiff proportional position loop, saturating at the stall torque
    this.stiffness = sv.torque / 0.05; // full torque at ~3° of error
    // ground
    const G_GROUP = (0x0002 << 16) | 0x0001, ROBOT = (0x0001 << 16) | 0x0002;
    const ground = this.world.createRigidBody(R.RigidBodyDesc.fixed());
    this.world.createCollider(R.ColliderDesc.cuboid(500, 0.05, 500).setTranslation(0, -0.05, 0).setFriction(1.0).setCollisionGroups(G_GROUP), ground);

    const y0 = g.height + 0.02;
    const legMass = sv.mass * 3 + 0.012; // three servos + printed parts
    const bodyMass = Math.max(0.05, cfg.frameMass);
    this.body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, y0, 0).setAngularDamping(0.5));
    this.world.createCollider(R.ColliderDesc.cylinder(0.012, cfg.mountR + 0.008).setMass(bodyMass).setCollisionGroups(ROBOT).setFriction(0.6), this.body);

    LEG_YAW.forEach((a, leg) => {
      const d = [Math.cos(a), 0, Math.sin(a)];
      const h: [number, number, number] = [-Math.sin(a), 0, Math.cos(a)]; // pitch axis: +angle raises the leg
      const mount = [cfg.mountR * d[0], y0, cfg.mountR * d[2]];
      let parent = this.body;
      let start = mount;
      const segs = [cfg.coxa, cfg.femur, cfg.tibia];
      const axes: [number, number, number][] = [[0, -1, 0], h, h];
      segs.forEach((len, seg) => {
        const mid = [start[0] + (d[0] * len) / 2, start[1], start[2] + (d[2] * len) / 2];
        const b = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(mid[0], mid[1], mid[2]).setAngularDamping(0.2));
        const m = seg === 2 ? legMass * 0.25 : legMass * 0.375;
        // capsule along the leg direction
        const q = quatFromTo([0, 1, 0], d);
        this.world.createCollider(R.ColliderDesc.capsule(len / 2 - 0.004, 0.006).setRotation(q).setMass(m).setCollisionGroups(ROBOT).setFriction(1.1), b);
        if (seg === 2) this.world.createCollider(R.ColliderDesc.ball(0.008).setTranslation(d[0] * len / 2, 0, d[2] * len / 2).setMass(0.002).setCollisionGroups(ROBOT).setFriction(1.2), b);
        // joint at `start`
        const pa = parent.translation(), cb = b.translation();
        const jd = R.JointData.revolute(
          { x: start[0] - pa.x, y: start[1] - pa.y, z: start[2] - pa.z },
          { x: start[0] - cb.x, y: start[1] - cb.y, z: start[2] - cb.z },
          { x: axes[seg][0], y: axes[seg][1], z: axes[seg][2] });
        const j = this.world.createImpulseJoint(jd, parent, b, true) as RAPIER_NS.RevoluteImpulseJoint;
        j.setContactsEnabled(false);
        j.configureMotorModel(R.MotorModel.ForceBased);
        j.setMotorMaxForce(this.torqueLimit);
        this.joints.push({ j, parent, child: b, axis: axes[seg], target: 0 });
        this.links.push({ body: b, len, leg, seg });
        parent = b;
        start = [start[0] + d[0] * len, start[1], start[2] + d[2] * len];
      });
    });
    this.startX = 0;
    this.setTargets(legTargets(cfg, g, 0).angles);
  }

  setTargets(angles: number[][]) {
    angles.forEach((leg, i) => leg.forEach((ang, k) => {
      const J = this.joints[i * 3 + k];
      J.target = ang;
      J.j.configureMotorPosition(ang, this.stiffness, this.stiffness * 0.04);
    }));
  }

  /** Current joint angle: relative rotation of child vs parent about the joint axis (both built unrotated). */
  angle(J: Joint) {
    const p = J.parent.rotation(), c = J.child.rotation();
    // q_rel = conj(p) * c
    const w = p.w * c.w + p.x * c.x + p.y * c.y + p.z * c.z;
    const x = p.w * c.x - p.x * c.w - p.y * c.z + p.z * c.y;
    const y = p.w * c.y + p.x * c.z - p.y * c.w - p.z * c.x;
    const z = p.w * c.z - p.x * c.y + p.y * c.x - p.z * c.w;
    // axis is in the parent's original frame = world frame at build time
    const s = x * J.axis[0] + y * J.axis[1] + z * J.axis[2];
    return 2 * Math.atan2(s, w);
  }

  /** Estimated servo torque = stiffness × error, clipped to the stall torque (what the real servo would push). */
  loads(): { torque: number; frac: number; err: number }[] {
    return this.joints.map(J => {
      const err = J.target - this.angle(J);
      const tq = Math.min(this.torqueLimit, Math.abs(err) * this.stiffness);
      return { torque: tq, frac: tq / this.torqueLimit, err };
    });
  }

  step(dt: number, g: GaitParams) {
    const n = Math.max(1, Math.round(dt / this.world.timestep));
    for (let k = 0; k < n; k++) {
      if (g.walking) this.phase = (this.phase + this.world.timestep / g.period) % 1;
      this.setTargets(legTargets(this.cfg, g, this.phase).angles);
      this.world.step();
      this.t += this.world.timestep;
    }
    const up = this.upVector();
    this.fallen = up[1] < 0.5 || this.body.translation().y < 0.02;
  }

  upVector(): [number, number, number] {
    const q = this.body.rotation();
    // rotate (0,1,0)
    return [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)];
  }

  totalMass() { return this.body.mass() + this.links.reduce((s, l) => s + l.body.mass(), 0); }
  free() { this.world.free(); }
}

function quatFromTo(a: number[], b: number[]) {
  const [ax, ay, az] = a, [bx, by, bz] = b;
  const dot = ax * bx + ay * by + az * bz;
  const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
  const w = 1 + dot;
  const n = Math.hypot(cx, cy, cz, w) || 1;
  return { x: cx / n, y: cy / n, z: cz / n, w: w / n };
}
