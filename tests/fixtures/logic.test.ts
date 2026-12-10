// Exhaustive truth-table fixtures for the logic lab (src/logic). Every graded logic lesson must be
// solvable by its reference solution, and the empty starting circuit must NOT pass.
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../src/logic/lessons';
import type { Circuit, LNode, LWire } from '../../src/logic/model';
import { compile, runSeq, Sim, truthTable } from '../../src/logic/sim';
import { SOLUTIONS } from '../../src/logic/solutions';

const chips = {};
function build(lid: string, parts: [string, string, number?][], wires: string[]): Circuit {
  const L = LESSONS.find(l => l.id === lid)!;
  const c: Circuit = JSON.parse(JSON.stringify(L.start));
  parts.forEach(([id, kind, n], i) => c.nodes.push({ id, kind, x: 200 + i * 10, y: i * 50, n } as LNode));
  for (const w of wires) {
    const [a, b] = w.split('>'); const [an, ao] = a.split('.'); const [bn, bi] = b.split('.');
    c.wires.push({ id: bn + ':' + bi, a: an, ao: +(ao ?? 0), b: bn, bi: +(bi ?? 0) } as LWire);
  }
  return c;
}

describe('logic lessons: reference solutions', () => {
  for (const L of LESSONS.filter(l => l.fn || l.seq)) {
    it(L.id, () => {
      const s = SOLUTIONS[L.id];
      expect(s, `reference solution for ${L.id}`).toBeTruthy();
      const c = build(L.id, s[0], s[1]);
      if (L.fn) {
        const t = truthTable(c, chips, L.ins!, L.outs!)!;
        for (const r of t) { expect(r.unstable).toBe(false); expect(r.outs).toEqual(L.fn(r.ins)); }
        const empty = truthTable(L.start, chips, L.ins!, L.outs!)!;
        expect(empty.every(r => JSON.stringify(r.outs) === JSON.stringify(L.fn!(r.ins)))).toBe(false);
      } else {
        expect(runSeq(c, chips, L.ins!, L.seq!).every(x => x.ok)).toBe(true);
        expect(runSeq(L.start, chips, L.ins!, L.seq!).every(x => x.ok)).toBe(false);
      }
    });
  }
});

describe('adders: exact outputs for every input', () => {
  it('half adder: S = A xor B, C = A and B', () => {
    const c = build('half-adder', SOLUTIONS['half-adder'][0], SOLUTIONS['half-adder'][1]);
    const t = truthTable(c, chips, ['A', 'B'], ['S', 'C'])!;
    expect(t.map(r => r.outs)).toEqual([[0, 0], [1, 0], [1, 0], [0, 1]]);
  });
  it('full adder: A + B + Cin = 2·Cout + S', () => {
    const c = build('full-adder', SOLUTIONS['full-adder'][0], SOLUTIONS['full-adder'][1]);
    const t = truthTable(c, chips, ['A', 'B', 'Cin'], ['S', 'Cout'])!;
    for (const r of t) expect(r.outs[0] + 2 * r.outs[1]).toBe(r.ins[0] + r.ins[1] + r.ins[2]);
  });
  it('a NOT gate fed back to itself is reported unstable, not hung', () => {
    const loop = LESSONS.find(l => l.id === 'loop')!.start;
    const sim = new Sim(compile(loop, chips));
    sim.settle(new Map());
    expect(sim.unstable).toBe(true);
  });
});
