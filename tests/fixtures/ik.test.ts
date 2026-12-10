// Two-link inverse kinematics fixtures: the IK solution, pushed back through independent forward
// kinematics, must land on the target (residual ≤ 0.1 mm), both elbow branches must work, and an
// unreachable target must be reported as unreachable rather than silently clamped into a "success".
import { describe, expect, it } from 'vitest';
import { ik2 } from '../../src/physics/hexapodSim';
import { solveIK2 } from '../../src/widgets/IK2';

const fk = (t1: number, t2: number, L1: number, L2: number) => [L1 * Math.cos(t1) + L2 * Math.cos(t1 + t2), L1 * Math.sin(t1) + L2 * Math.sin(t1 + t2)];
const L1 = 90, L2 = 70; // mm, the IK widget's default links

describe('2-link IK (widget solver)', () => {
  it('reaches every reachable grid target within 0.1 mm on both branches', () => {
    let worst = 0, n = 0;
    for (let x = -150; x <= 150; x += 7.5) for (let y = -150; y <= 150; y += 7.5) {
      const r = Math.hypot(x, y);
      if (r > L1 + L2 - 0.5 || r < Math.abs(L1 - L2) + 0.5) continue; // stay off the singular boundaries
      for (const up of [true, false]) {
        const s = solveIK2(x, y, L1, L2, up);
        expect(s.reachable).toBe(true);
        const [fx, fy] = fk(s.t1, s.t2, L1, L2);
        worst = Math.max(worst, Math.hypot(fx - x, fy - y)); n++;
      }
    }
    expect(n).toBeGreaterThan(500);
    expect(worst).toBeLessThanOrEqual(0.1);
  });
  it('elbow-up and elbow-down are different poses for the same target', () => {
    const a = solveIK2(100, 40, L1, L2, true), b = solveIK2(100, 40, L1, L2, false);
    expect(Math.sign(a.t2)).toBe(-Math.sign(b.t2));
  });
  it('flags an out-of-reach target as unreachable', () => {
    expect(solveIK2(L1 + L2 + 5, 0, L1, L2, true).reachable).toBe(false);
    expect(solveIK2(5, 0, L1, L2, true).reachable).toBe(false); // inside the inner dead zone |L1−L2| = 20
  });
  it('near-singular (almost fully stretched) target still solves accurately', () => {
    const r = L1 + L2 - 1e-3;
    const s = solveIK2(r * Math.cos(0.3), r * Math.sin(0.3), L1, L2, true);
    const [fx, fy] = fk(s.t1, s.t2, L1, L2);
    expect(Math.hypot(fx - r * Math.cos(0.3), fy - r * Math.sin(0.3))).toBeLessThanOrEqual(0.1);
  });
});

describe('hexapod leg IK (physics engine ik2)', () => {
  it('femur 50 mm + tibia 75 mm: residual ≤ 0.1 mm across the reachable workspace', () => {
    const a = 0.05, b = 0.075; // metres (SI inside the physics module)
    let worst = 0;
    for (let x = 0.02; x <= 0.12; x += 0.005) for (let y = -0.1; y <= 0.05; y += 0.005) {
      const r = Math.hypot(x, y);
      if (r > a + b - 0.001 || r < b - a + 0.001) continue;
      const [t1, t2, ok] = ik2(x, y, a, b);
      expect(ok).toBe(true);
      const [fx, fy] = fk(t1, t2, a, b);
      worst = Math.max(worst, Math.hypot(fx - x, fy - y) * 1000);
    }
    expect(worst).toBeLessThanOrEqual(0.1);
  });
  it('reports unreachable instead of pretending', () => {
    expect(ik2(0.2, 0, 0.05, 0.075)[2]).toBe(false);
  });
});
