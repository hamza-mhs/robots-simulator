// Phase 2 exit: every authored lesson states how realistic its model is.
import { describe, expect, it } from 'vitest';
import { ALL_LESSONS, PROJECT_LESSONS } from '../src/content';
import { TIERS, lessonFidelity, projectFidelity } from '../src/content/fidelity';
import { PROJECTS } from '../src/studio/projects/index';
import { LABS } from '../src/labs/registry';

describe('fidelity labels cover everything', () => {
  it('every lesson and circuit project resolves to a tier with a model description', () => {
    for (const l of [...ALL_LESSONS, ...PROJECT_LESSONS]) {
      const f = lessonFidelity(l);
      expect(TIERS[f.tier], l.id).toBeTruthy();
      expect(f.model.length, l.id).toBeGreaterThan(10);
    }
  });
  it('every 3D project resolves to a tier', () => { for (const p of PROJECTS) expect(TIERS[projectFidelity(p.id).tier], p.id).toBeTruthy(); });
  it('every guided lab states its tier and limits', () => { for (const l of LABS) { expect(TIERS[l.fidelity.tier]).toBeTruthy(); expect(l.fidelity.limits.length).toBeGreaterThan(0); } });
  it('a "validated" claim always names its fixtures', () => {
    for (const f of [...[...ALL_LESSONS, ...PROJECT_LESSONS].map(lessonFidelity), ...LABS.map(l => l.fidelity)]) if (f.tier === 'validated') expect(f.fixtures?.length).toBeGreaterThan(0);
  });
});
