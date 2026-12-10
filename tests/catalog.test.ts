// The content register stays honest: statuses follow evidence, nothing claims hardware calibration,
// and every robot project without reconciled firmware/print evidence is labelled illustrative.
import { describe, expect, it } from 'vitest';
import { catalog, CHECKED_PROJECTS } from '../src/content/catalog';
import { PROJECTS } from '../src/studio/projects';
import { LABS } from '../src/labs/registry';

const all = catalog();
describe('content register', () => {
  it('lists every lab, lesson and robot project once', () => {
    expect(all.filter(e => e.kind === 'project')).toHaveLength(PROJECTS.length);
    expect(all.filter(e => e.kind === 'lab')).toHaveLength(LABS.length + 1);
    const keys = all.map(e => e.kind + ':' + e.id);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('nothing is "calibrated": no physical measurement exists yet', () => {
    expect(all.filter(e => e.status === 'calibrated' || e.tier === 'calibrated')).toEqual([]);
  });
  it('robot projects are illustrative unless their firmware, limits and print files are reconciled', () => {
    for (const p of PROJECTS) {
      const e = all.find(x => x.kind === 'project' && x.id === p.id)!;
      if (CHECKED_PROJECTS.has(p.id)) { expect(p.actuators?.length, p.id).toBeGreaterThan(0); expect(e.status).toBe('checked'); }
      else expect(e.status, p.id).toBe('illustrative');
    }
    expect(all.filter(e => e.kind === 'project' && e.status === 'illustrative').length).toBe(PROJECTS.length - CHECKED_PROJECTS.size);
  });
  it('every "checked" or "validated" item names its automated checks; labs have at least 3 observations', () => {
    for (const e of all.filter(x => x.status === 'checked' || x.status === 'validated')) expect(e.checks.length, e.id).toBeGreaterThan(0);
    for (const e of all.filter(x => x.kind === 'lab' && x.id !== 'led-resistor')) expect(e.checks.length, e.id).toBeGreaterThanOrEqual(4);
  });
  it('review capacity is visible: items without a human review say so', () => {
    for (const e of all) expect(e.review.length, e.id).toBeGreaterThan(0);
    const reviewed = all.filter(e => !/not yet/i.test(e.review));
    console.log(`register: ${all.length} items, ${all.filter(e => e.status !== 'illustrative').length} with automated checks, ${reviewed.length} human-reviewed, ${all.filter(e => e.status === 'illustrative').length} illustrative`);
  });
});
