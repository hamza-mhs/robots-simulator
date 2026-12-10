// PNP transistor (2N2907): the NPN model with every voltage and current reversed. Fixtures against hand
// calculations, the NPN mirror image, cut-off, and the "base straight to ground" failure.
import { describe, expect, it } from 'vitest';
import { P, dc, run } from '../src/labs/circuit';
import { buildNetlist, toSpice } from '../src/engine/netlist';

// 5 V on the top rails; PNP emitter to +5, base via Rb to ground, collector via RL to ground (high-side switch)
const high = (rb: number | null, rl: number) => [
  P('battery', ['tp:1', 'tn:1'], { volts: 5, rint: 0 }, 'bat'),
  P('pnp', ['a:10', 'a:11', 'a:12'], { beta: 100 }, 'q'),
  P('wire', ['tp:10', 'b:10']),
  ...(rb === null ? [] : [P('resistor', ['b:11', 'tn:11'], { ohms: rb }, 'rb')]),
  P('resistor', ['b:12', 'tn:12'], { ohms: rl }, 'rl'),
];
// the NPN mirror: emitter to ground, base via Rb to +5, collector via RL to +5 (low-side switch)
const low = (rb: number, rl: number) => [
  P('battery', ['tp:1', 'tn:1'], { volts: 5, rint: 0 }, 'bat'),
  P('npn', ['a:10', 'a:11', 'a:12'], { beta: 100 }, 'q'),
  P('wire', ['tn:10', 'b:10']),
  P('resistor', ['b:11', 'tp:11'], { ohms: rb }, 'rb'),
  P('resistor', ['b:12', 'tp:12'], { ohms: rl }, 'rl'),
];

describe('PNP 2N2907', () => {
  it('saturates as a high-side switch: Ic = (5 − 0.1) / (RL + 0.5 Ω)', () => {
    const q = dc(high(4700, 220)).parts.q;
    expect(q.mode).toBe('saturated');
    expect(Math.abs((q.ic ?? 0) - (5 - 0.1) / 220.5) / ((5 - 0.1) / 220.5)).toBeLessThan(1e-3);
    expect(q.ib).toBeCloseTo((5 - 0.65) / (4700 + 20), 6);
    expect(q.vce).toBeCloseTo(0.1 + 0.5 * (5 - 0.1) / 220.5, 4); // reported as Vec
  });
  it('in the active region Ic = β·Ib (+ leakage) within 0.1 %, Ib as calculated within 1 %', () => {
    const q = dc(high(470_000, 1000)).parts.q;
    expect(q.mode).toBe('active');
    // base current: (5 − 0.65) / 470 kΩ, less the 65 nA the 10 MΩ base–emitter leakage takes (within 1 %)
    expect(Math.abs((q.ib ?? 0) - ((5 - 0.65) / 470_020 - 0.65e-7)) / (q.ib ?? 1)).toBeLessThan(0.01);
    // Ic = β·Ib plus the model's 1 µS collector–emitter leakage (an Early-effect stand-in)
    const ic = 100 * (q.ib ?? 0) + 1e-6 * (q.vce ?? 0);
    expect(Math.abs((q.ic ?? 0) - ic) / ic).toBeLessThan(1e-3);
    expect(q.vce).toBeCloseTo(5 - (q.ic ?? 0) * 1000, 3);
  });
  it('is the NPN\'s mirror image: same currents and voltages in the mirrored circuit', () => {
    for (const [rb, rl] of [[4700, 220], [470_000, 1000], [100_000, 470]]) {
      const p = dc(high(rb, rl)).parts.q, n = dc(low(rb, rl)).parts.q;
      expect(p.mode).toBe(n.mode);
      for (const k of ['ic', 'ib', 'vce'] as const) expect(Math.abs(p[k]! - n[k]!) / Math.abs(n[k]!)).toBeLessThan(1e-3); // they differ by the solver's 1 nS node-to-ground conductance at nodes near 5 V (≈ 5 nA) // differs only by the solver's tiny node-to-ground conductance
    }
  });
  it('with the base left open it is off', () => {
    const q = dc(high(null, 220)).parts.q;
    expect(q.mode).toBe('cut-off');
    expect(Math.abs(q.ic ?? 0)).toBeLessThan(1e-6);
  });
  it('base straight to ground (no resistor) destroys it, with an explanation', () => {
    const { st, res } = run([...high(null, 220), P('wire', ['b:11', 'tn:11'])], 0.5);
    expect(st.damage.q).toBe('shorted');
    expect(st.log.some(e => /base pulled straight to ground/.test(e.text))).toBe(true);
    void res;
  });
  it('exports to SPICE as a named PNP model', () => {
    expect(toSpice(buildNetlist(high(4700, 220)), 'pnp')).toMatch(/^Q\S+ \S+ \S+ \S+ Q2N2907$/m);
  });
});
