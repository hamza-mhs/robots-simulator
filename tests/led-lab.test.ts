// LED-resistor lab: the declared equation is validated against the solver, every seeded challenge is
// solvable, and the transfer feedback names the right mistake.
import { describe, expect, it } from 'vitest';
import { E12_RANGE, RD, RINT, TRANSFER, explanationNudge, gradeChallenge, gradeTransfer, knee, makeChallenge, simulate, validChoices } from '../src/lab/ledResistorModel';

describe('LED-resistor lab model', () => {
  it('spec exemplar: 5 V, green (Vf 2 V knee), 330 Ω', () => {
    const r = simulate(5, 330, 'green');
    const expected = (5 - 2) / (330 + RD + RINT);
    expect(Math.abs(r.i - expected) / expected).toBeLessThan(1e-3);
    expect(r.i * 1000).toBeCloseTo(8.82, 1);
    // the hand formula (5 − 2)/330 = 9.09 mA is within 3.1 % of the solver: stated in the lesson
    expect(Math.abs(3 / 330 - r.i) / r.i).toBeLessThan(0.035);
  });
  it('declared equation I = (V − Vf)/(R + 10 Ω) holds across the E12 range for every colour', () => {
    for (const c of ['red', 'yellow', 'green', 'blue'] as const) for (const V of [3.3, 5, 9, 12]) for (const R of E12_RANGE) {
      const got = simulate(V, R, c).i, exp = Math.max(0, V - knee(c)) / (R + RD + RINT);
      expect(Math.abs(got - exp)).toBeLessThanOrEqual(1e-3 * exp + 1e-8);
    }
  });
  it('doubling R lowers the current (the prediction)', () => {
    expect(simulate(5, 660).i).toBeLessThan(simulate(5, 330).i);
  });
  it('reversed LED: no forward conduction', () => {
    expect(simulate(5, 330, 'green', true).i).toBe(0);
    expect(simulate(5, 330, 'green', true).lit).toBe(false);
  });
  it('every seed gives a challenge with at least two valid E12 answers, and grading agrees', () => {
    for (let s = 1; s <= 200; s++) {
      const c = makeChallenge(s), ok = validChoices(c);
      expect(ok.length, `seed ${s}`).toBeGreaterThanOrEqual(2);
      for (const R of ok) expect(gradeChallenge(c, R).ok).toBe(true);
      const bad = E12_RANGE.filter(R => !ok.includes(R));
      for (const R of bad) expect(gradeChallenge(c, R).ok).toBe(false);
    }
  });
  it('same seed, same challenge (reproducible)', () => expect(makeChallenge(42)).toEqual(makeChallenge(42)));
});

describe('transfer feedback separates topology from arithmetic', () => {
  it('parallel resistor is a topology error regardless of the number', () => expect(gradeTransfer('parallel', '300')).toMatchObject({ ok: false, kind: 'topology' }));
  it('accepts the worked answer and either series side', () => {
    const R = Math.round((TRANSFER.V - 1.8) / TRANSFER.target); // 300 Ω
    expect(gradeTransfer('series-before', String(R)).ok).toBe(true);
    expect(gradeTransfer('series-after', R + ' Ω').ok).toBe(true);
  });
  it('660 Ω: used the whole 3.3 V', () => expect(gradeTransfer('series-before', '660')).toMatchObject({ kind: 'forgot-vf' }));
  it('0.3 typed for 300 Ω: units', () => expect(gradeTransfer('series-before', '0.3')).toMatchObject({ kind: 'units-kilo' }));
  it('too small / too large', () => {
    expect(gradeTransfer('series-before', '100')).toMatchObject({ kind: 'too-much' });
    expect(gradeTransfer('series-before', '2000')).toMatchObject({ kind: 'too-little' });
  });
  it('not a number', () => expect(gradeTransfer('series-before', 'abc')).toMatchObject({ kind: 'not-a-number' }));
});

describe('self-explanation', () => {
  it('nudges short or unconnected answers, accepts a real sentence', () => {
    expect(explanationNudge('smaller')).not.toBeNull();
    expect(explanationNudge('the LED gets brighter when things change a lot')).not.toBeNull();
    expect(explanationNudge('A bigger resistor leaves less voltage per ohm so less current flows')).toBeNull();
  });
});
