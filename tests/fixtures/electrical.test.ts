// Golden numerical fixtures for the educational MNA solver (src/engine/solver.ts).
// Each test compares the solver with an independent analytic result and records the measured error,
// so a change to the solver that shifts results shows up as a failing, explained number.
import { afterAll, describe, expect, it } from 'vitest';
import { stripOf } from '../../src/engine/board';
import { makePart, type Part } from '../../src/engine/parts';
import { advance, newMeter, newSimState, step } from '../../src/engine/solver';

const solve = (parts: Part[]) => step(newSimState(), { parts, pressed: new Set(), dt: 1e-3, meter: { ...newMeter(), mode: 'off' as never } }).res;
const nodeV = (res: ReturnType<typeof solve>, hole: string) => res.nodeV[stripOf(hole)] - (res.ground ? res.nodeV[res.ground] ?? 0 : 0);
export const measured: Record<string, number> = {};
afterAll(() => console.log('MEASURED', JSON.stringify(measured)));

describe('resistive divider (analytic DC)', () => {
  it('Vout = V·R2/(R1+R2+Rint) within 0.1 %', () => {
    const V = 10, R1 = 1000, R2 = 2200, rint = 0.01;
    const parts = [
      makePart('battery', ['tp:1', 'tn:1'], { volts: V, rint }, 'bat'),
      makePart('resistor', ['tp:5', 'a:5'], { ohms: R1 }, 'r1'),
      makePart('resistor', ['b:5', 'tn:6'], { ohms: R2 }, 'r2'),
    ];
    const res = solve(parts);
    expect(res.powered).toBe(true);
    expect(res.converged).toBe(true);
    const expected = (V * R2) / (R1 + R2 + rint);
    const got = nodeV(res, 'a:5');
    const rel = Math.abs(got - expected) / expected;
    measured.dividerRelErr = rel;
    expect(rel).toBeLessThanOrEqual(1e-3);
  });

  it('KCL: current into the divider node equals current out (residual ≤ 1 nA + 1e-6·I)', () => {
    const parts = [
      makePart('battery', ['tp:1', 'tn:1'], { volts: 9, rint: 0.5 }, 'bat'),
      makePart('resistor', ['tp:5', 'a:5'], { ohms: 470 }, 'r1'),
      makePart('resistor', ['b:5', 'tn:6'], { ohms: 1000 }, 'r2'),
      makePart('resistor', ['c:5', 'tn:8'], { ohms: 3300 }, 'r3'),
    ];
    const res = solve(parts);
    const i1 = res.parts.r1.i, i2 = res.parts.r2.i, i3 = res.parts.r3.i;
    const residual = Math.abs(i1 - (i2 + i3));
    measured.kclResidualA = residual;
    expect(residual).toBeLessThanOrEqual(1e-9 + 1e-6 * Math.abs(i1));
  });
});

describe('RC charging (analytic exponential)', () => {
  it('backward-Euler capacitor stays within 1 % of full scale at dt = 1 ms, τ = 1 s', () => {
    const V = 5, R = 10_000, uF = 100, rint = 0.01;
    const tau = (R + rint) * uF * 1e-6;
    const parts = [
      makePart('battery', ['tp:1', 'tn:1'], { volts: V, rint }, 'bat'),
      makePart('resistor', ['tp:5', 'a:5'], { ohms: R }, 'r'),
      makePart('cap', ['b:5', 'tn:6'], { uF, vmax: 16 }, 'c'),
    ];
    const st = newSimState();
    const dt = 1e-3;
    let worst = 0, ctx: Parameters<typeof advance>[2];
    for (let k = 1; k <= 3000; k++) {
      const out = advance(st, { parts, pressed: new Set(), dt, meter: { ...newMeter(), mode: 'off' as never } }, ctx);
      ctx = out.ctx;
      const t = k * dt;
      const vc = st.capV.c ?? 0;
      const ref = V * (1 - Math.exp(-t / tau));
      worst = Math.max(worst, Math.abs(vc - ref) / V);
    }
    measured.rcWorstFullScaleErr = worst;
    expect(worst).toBeLessThanOrEqual(0.01);
  });
});

describe('LED + resistor (the LED-resistor lesson model)', () => {
  // Educational LED model: piecewise-linear, knee voltage Vf (by colour) in series with rd = 10 Ω.
  const ledCircuit = (V: number, R: number, color = 'red', reversed = false) => [
    makePart('battery', ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat'),
    makePart('resistor', ['tp:5', 'a:5'], { ohms: R }, 'r'),
    makePart('led', reversed ? ['tn:9', 'b:5'] : ['b:5', 'tn:9'], { color }, 'd'),
  ];
  it('forward current matches (V − Vf)/(R + rd + Rint) within 0.1 %', () => {
    for (const [V, R] of [[5, 330], [5, 220], [3.3, 100], [9, 470]] as const) {
      const res = solve(ledCircuit(V, R));
      const expected = (V - 1.8) / (R + 10 + 0.01);
      const got = res.parts.d.i;
      expect(Math.abs(got - expected) / expected).toBeLessThanOrEqual(1e-3);
    }
  });
  it('reversed LED does not conduct forward current in this model', () => {
    const res = solve(ledCircuit(5, 330, 'red', true));
    expect(Math.abs(res.parts.d.i)).toBeLessThan(1e-6);
  });
  it('doubling R lowers the current (the lesson prediction)', () => {
    const a = solve(ledCircuit(5, 330)).parts.d.i, b = solve(ledCircuit(5, 660)).parts.d.i;
    expect(b).toBeLessThan(a);
  });
});
