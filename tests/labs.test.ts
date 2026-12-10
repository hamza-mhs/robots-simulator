// Every guided lab: complete contract (spec 03), and every expected observation holds under the model.
import { describe, expect, it } from 'vitest';
import { LABS } from '../src/labs/registry';

describe.each(LABS.map(l => [l.id, l] as const))('lab %s', (_id, lab) => {
  it('meets the lesson contract', () => {
    expect(lab.title && lab.objective && lab.equipmentFree && lab.accessibility).toBeTruthy();
    expect(lab.fidelity.tier).toBeTruthy();
    expect(lab.sources.length).toBeGreaterThan(0);
    expect(lab.limitations.length).toBeGreaterThan(0);
    expect(lab.review.date).toMatch(/^\d{4}-\d\d-\d\d$/);
    const kinds = lab.steps.map(s => s.kind);
    for (const k of ['predict', 'experiment', 'explain', 'challenge', 'own'] as const) expect(kinds, k).toContain(k);
    expect(kinds.includes('numeric') || lab.steps.some(s => s.kind === 'choice' && s.evidence === 'transfer'), 'transfer task').toBe(true);
    expect(lab.observations.length).toBeGreaterThanOrEqual(3);
  });
  it('predict / choice answers are among the options', () => {
    for (const s of lab.steps) if (s.kind === 'predict' || s.kind === 'choice') expect(s.options.map(o => o.k)).toContain(s.correct);
  });
  for (const o of lab.observations) it('observation: ' + o.claim, () => expect(o.holds()).toBe(true));
  it('challenge: 40 seeds are each solvable with the offered controls, and hints/worked answers exist', () => {
    const ch = lab.steps.find(s => s.kind === 'challenge');
    if (!ch || ch.kind !== 'challenge') return;
    for (let seed = 1; seed <= 40; seed++) {
      const p = ch.make(seed);
      expect(ch.hints(p)).toHaveLength(3);
      expect(ch.worked(p).length).toBeGreaterThan(10);
      const ctl = ch.controls(p);
      // brute force every combination of control values
      let combos: Record<string, unknown>[] = [ch.start(p)];
      for (const c of ctl) combos = combos.flatMap(v => c.options.map(o => ({ ...v, [c.key]: o.v })));
      expect(combos.some(v => ch.grade(p, v as never).ok), `seed ${seed} has a correct answer`).toBe(true);
      expect(combos.some(v => !ch.grade(p, v as never).ok), `seed ${seed} can also be wrong`).toBe(true);
    }
  });
});

import { LAB_INDEX } from '../src/labs/index';
describe('lab index (menus) matches the labs', () => {
  it('every runner lab is listed with the same title, minutes and stage', () => {
    for (const l of LABS) expect(LAB_INDEX.find(e => e.id === l.id)).toMatchObject({ title: l.title, minutes: l.minutes, stageLink: l.stageLink });
    expect(LAB_INDEX.filter(e => e.id !== 'led-resistor')).toHaveLength(LABS.length);
  });
});
