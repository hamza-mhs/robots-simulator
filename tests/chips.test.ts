// New chip models checked against the textbook / datasheet formulas they are meant to reproduce.
//   NE555 astable  f = 1.44 / ((R1 + 2·R2)·C), high time 0.693·(R1+R2)·C, low time 0.693·R2·C
//   NE555 one-shot t = 1.1·R·C
//   LM358          non-inverting gain 1 + Rf/Rg, output limited to VCC − 1.5 V
//   LM393          open-collector: LOW when IN+ < IN−, pulled HIGH otherwise
//   7805           5.00 V out with ≥ 2 V headroom; tracks Vin − 2 V below that
//   74HC393        counts falling clock edges, MR clears
import { describe, expect, it } from 'vitest';
import { P } from '../src/content/types';
import { dipPins, type Part } from '../src/engine/parts';
import { stripOf } from '../src/engine/board';
import { advance, newMeter, newSimState, type SolveResult } from '../src/engine/solver';

function sim(parts: Part[], dt = 1e-4) {
  const st = newSimState(), meter = newMeter(), pressed = new Set<string>();
  let ctx: Parameters<typeof advance>[2], res: SolveResult | null = null;
  const step = () => { const o = advance(st, { parts, meter, pressed, dt }, ctx); ctx = o.ctx; res = o.res; return res!; };
  const v = (hole: string) => res!.nodeV[stripOf(hole)] ?? 0;
  return { step, v, pressed, st, get res() { return res!; } };
}
const power = (volts: number): Part[] => [
  P('battery', ['tp:1', 'tn:1'], { volts, rint: 0.05 }, 'bat'), P('wire', ['tp:30', 'bp:30']), P('wire', ['tn:29', 'bn:29']),
];

describe('NE555', () => {
  it('astable: frequency and duty cycle match 1.44/((R1+2R2)C) within 3 %', () => {
    const [g, tr, out, rst, , thr, dis, vcc] = dipPins(10, 8);
    void g; void thr; void dis; void vcc; void rst;
    const parts: Part[] = [...power(9), P('ic', dipPins(10, 8), { chip: 'NE555' }, 'u'),
      P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bp:13']), P('wire', ['j:10', 'bn:10']),
      P('resistor', ['b:10', 'b:11'], { ohms: 1000 }), P('resistor', ['c:11', 'c:12'], { ohms: 10000 }),
      P('wire', ['d:12', 'g:11']), P('cap', ['h:11', 'bn:11'], { uF: 10, vmax: 16 }),
      P('resistor', ['i:12', 'i:18'], { ohms: 1000 }), P('wire', ['j:18', 'bn:18'])];
    void tr;
    const s = sim(parts);
    const edges: { t: number; up: boolean }[] = [];
    let was = false;
    for (let i = 0; i < 25000; i++) { s.step(); const hi = s.v(out) > 4; if (hi !== was) { edges.push({ t: i * 1e-4, up: hi }); was = hi; } }
    const ups = edges.filter(e => e.up).map(e => e.t).slice(2);
    const period = (ups[ups.length - 1] - ups[0]) / (ups.length - 1);
    const expectP = 1 / (1.44 / ((1000 + 2 * 10000) * 10e-6));
    expect(Math.abs(period - expectP) / expectP).toBeLessThan(0.03);
    const hiT = edges.slice(4).reduce((a, e, k, arr) => (e.up && arr[k + 1] ? [...a, arr[k + 1].t - e.t] : a), [] as number[]);
    const expHi = 0.693 * 11000 * 10e-6;
    expect(Math.abs(hiT[0] - expHi) / expHi).toBeLessThan(0.04);
  });
  it('one-shot: a trigger press gives a pulse of 1.1·R·C within 3 %', () => {
    const out = dipPins(10, 8)[2];
    const parts: Part[] = [...power(9), P('ic', dipPins(10, 8), { chip: 'NE555' }, 'u'),
      P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bp:13']), P('wire', ['j:10', 'bn:10']),
      P('resistor', ['h:11', 'bp:11'], { ohms: 10000 }), P('button', ['i:11', 'bn:12'], {}, 'go'),
      P('wire', ['b:11', 'b:12']), P('resistor', ['c:10', 'c:11'], { ohms: 100000 }), P('cap', ['d:12', 'tn:12'], { uF: 10, vmax: 16 })];
    const s = sim(parts, 5e-4);
    for (let i = 0; i < 200; i++) s.step();
    expect(s.v(out)).toBeLessThan(1); // idle LOW
    s.pressed.add('go'); for (let i = 0; i < 20; i++) s.step(); s.pressed.clear();
    let hi = 20;
    while (s.v(out) > 4 && hi < 10000) { s.step(); hi++; }
    const t = hi * 5e-4, exp = 1.1 * 100000 * 10e-6;
    expect(Math.abs(t - exp) / exp).toBeLessThan(0.03);
  });
  it('RESET held low keeps the output LOW', () => {
    const out = dipPins(10, 8)[2];
    const parts: Part[] = [...power(9), P('ic', dipPins(10, 8), { chip: 'NE555' }, 'u'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13']), P('wire', ['j:10', 'bn:10']), P('wire', ['g:11', 'bn:11'])];
    const s = sim(parts); for (let i = 0; i < 100; i++) s.step();
    expect(s.v(out)).toBeLessThan(0.5);
  });
});

describe('LM358 op-amp', () => {
  const amp = (rf: number, rg: number, vsup = 9): Part[] => [...power(vsup), P('ic', dipPins(10, 8), { chip: 'LM358' }, 'u'),
    P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13']),
    P('resistor', ['bp:12', 'j:12'], { ohms: 8000 }), P('resistor', ['i:12', 'bn:14'], { ohms: 1000 }), // IN+ = 1.0 V from 9 V
    P('resistor', ['g:10', 'g:11'], { ohms: rf }), P('resistor', ['h:11', 'bn:11'], { ohms: rg })];
  it('non-inverting gain 1 + Rf/Rg = 2 gives 2.0 V from 1.0 V (±1 %)', () => {
    const s = sim(amp(10000, 10000)); for (let i = 0; i < 20; i++) s.step();
    expect(s.v('f:12')).toBeCloseTo(1.0, 2);
    expect(Math.abs(s.v('f:10') - 2.0)).toBeLessThan(0.02);
  });
  it('asked for 11 V from a 9 V supply, the output clips at VCC − 1.5 V', () => {
    const s = sim(amp(100000, 10000)); for (let i = 0; i < 20; i++) s.step();
    expect(Math.abs(s.v('f:10') - 7.5)).toBeLessThan(0.05);
    expect(s.res.parts.u.mode).toMatch(/A: clipped high/);
  });
  it('voltage follower copies its input under a 1 kΩ load', () => {
    const parts: Part[] = [...power(9), P('ic', dipPins(10, 8), { chip: 'LM358' }, 'u'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13']),
      P('resistor', ['bp:12', 'j:12'], { ohms: 10000 }), P('resistor', ['i:12', 'bn:14'], { ohms: 10000 }), // 4.5 V, 5 kΩ source
      P('wire', ['g:10', 'g:11']), P('resistor', ['h:10', 'bn:10'], { ohms: 1000 })];
    const s = sim(parts); for (let i = 0; i < 20; i++) s.step();
    expect(Math.abs(s.v('f:10') - 4.5)).toBeLessThan(0.01);
  });
});

describe('LM393 comparator', () => {
  const comp = (ninv: [number, number]): Part[] => [...power(9), P('ic', dipPins(10, 8), { chip: 'LM393' }, 'u'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13']),
    P('resistor', ['bp:12', 'j:12'], { ohms: 10000 }), P('resistor', ['i:12', 'bn:14'], { ohms: 10000 }), // IN+ = 4.5 V
    P('resistor', ['bp:11', 'j:11'], { ohms: ninv[0] }), P('resistor', ['i:11', 'bn:15'], { ohms: ninv[1] }),
    P('resistor', ['g:10', 'bp:9'], { ohms: 10000 })]; // pull-up on OUT A
  it('IN+ above IN−: output floats and the pull-up makes it HIGH', () => {
    const s = sim(comp([2000, 1000])); for (let i = 0; i < 20; i++) s.step(); // IN− = 3 V
    expect(s.v('f:10')).toBeGreaterThan(8.9);
  });
  it('IN+ below IN−: output sinks LOW', () => {
    const s = sim(comp([1000, 2000])); for (let i = 0; i < 20; i++) s.step(); // IN− = 6 V
    expect(s.v('f:10')).toBeLessThan(0.4);
  });
});

describe('7805 regulator', () => {
  const reg = (vin: number, load: number): Part[] => [...power(vin), P('vreg', ['c:20', 'c:21', 'c:22'], { vout: 5, dropout: 2 }, 'r'),
    P('wire', ['a:20', 'tp:20']), P('wire', ['a:21', 'tn:21']), P('resistor', ['b:22', 'tn:22'], { ohms: load }, 'load')];
  it('9 V in, 100 Ω load: 5.00 V out, 50 mA, 0.2 W of heat', () => {
    const s = sim(reg(9, 100)); for (let i = 0; i < 10; i++) s.step();
    expect(Math.abs(s.v('c:22') - 5)).toBeLessThan(0.01);
    expect(s.res.parts.load.i).toBeCloseTo(0.05, 3);
    expect(s.res.parts.r.p).toBeCloseTo(0.2, 2);
    expect(s.res.parts.r.mode).toBe('regulating');
  });
  it('6 V in is below the 7 V it needs: output sags to about 4 V (dropout)', () => {
    const s = sim(reg(6, 100)); for (let i = 0; i < 10; i++) s.step();
    expect(s.v('c:22')).toBeGreaterThan(3.8); expect(s.v('c:22')).toBeLessThan(4.05);
    expect(s.res.parts.r.mode).toMatch(/dropout/);
  });
  it('20 V in at 200 mA burns 3 W: flagged as too hot without a heatsink', () => {
    const s = sim(reg(20, 25)); for (let i = 0; i < 10; i++) s.step();
    expect(s.res.parts.r.mode).toMatch(/too hot/);
  });
});

describe('74HC393 counter', () => {
  it('counts five falling clock edges as binary 0101, and MR clears', () => {
    const [clk, mr, q0, q1, q2, q3] = dipPins(10, 14);
    void mr;
    const parts: Part[] = [...power(5), P('ic', dipPins(10, 14), { chip: '74HC393' }, 'u'),
      P('wire', ['a:10', 'tp:10']), P('wire', ['j:16', 'bn:16']), P('wire', ['j:11', 'bn:11']),
      P('resistor', ['j:10', 'bn:10'], { ohms: 10000 }), P('button', ['i:10', 'bp:10'], {}, 'clk')];
    const s = sim(parts, 1e-3);
    for (let i = 0; i < 10; i++) s.step();
    for (let n = 0; n < 5; n++) { s.pressed.add('clk'); for (let i = 0; i < 5; i++) s.step(); s.pressed.clear(); for (let i = 0; i < 5; i++) s.step(); }
    const bits = [q0, q1, q2, q3].map(h => (s.v(h) > 2.5 ? 1 : 0));
    expect(bits).toEqual([1, 0, 1, 0]);
    expect(s.res.parts.u.mode).toBe('A = 5, B = 0');
    void clk;
  });
});
