// The content register (spec 09 Phase 6 exit: "content and model review capacity grows with catalog;
// unsupported projects remain labeled illustrative"). One row per learnable thing, with what backs it:
// its model tier, how many automated checks it has, and whether a person has reviewed it.
// tests/catalog.test.ts keeps the statuses honest against the evidence.
import { ALL_LESSONS, PROJECT_LESSONS } from './index';
import { lessonFidelity, projectFidelity, TIERS, type Tier } from './fidelity';
import { LABS } from '../labs/registry';
import { PROJECTS } from '../studio/projects';

import { CHECKED_PROJECTS, type Status } from './status';
export { CHECKED_PROJECTS, STATUS, type Status } from './status';

export interface Entry {
  id: string; kind: 'lesson' | 'lab' | 'project' | 'workspace'; title: string; href: string;
  tier: Tier; status: Status; checks: string[]; review: string;
  /** what a reviewer signs off: a review of an older version no longer counts */
  version: string;
}

export function catalog(): Entry[] {
  const out: Entry[] = [];
  for (const l of LABS) out.push({
    id: l.id, kind: 'lab', title: l.title, href: '#/lab/' + l.id, tier: l.fidelity.tier,
    status: l.fidelity.tier === 'validated' ? 'validated' : 'checked',
    checks: [...l.observations.map(o => o.claim), 'challenge solvable for 40 seeds'],
    review: /not yet/i.test(l.review.reviewer) ? 'Not yet reviewed' : `${l.review.reviewer}, ${l.review.date}`,
    version: String(l.version),
  });
  out.push({ id: 'led-resistor', kind: 'lab', title: 'Pick the right resistor for an LED', href: '#/lab/led-resistor', tier: 'validated', status: 'validated', checks: ['LED + resistor model against the analytic formula', 'lab flow tests'], review: 'Not yet reviewed', version: '1' });
  for (const l of [...ALL_LESSONS, ...PROJECT_LESSONS]) {
    const f = lessonFidelity(l);
    // a lesson counts as checked only if a test exercises it: validated fixtures, or its sketch run by the sketch guard
    const checks = f.fixtures ?? (l.code ? ['its sketch passes the sketch guard and runs in the sandbox'] : []);
    out.push({ id: l.id, kind: 'lesson', title: l.title, href: '#/lesson/' + l.id, tier: f.tier, status: f.tier === 'validated' ? 'validated' : checks.length ? 'checked' : 'illustrative', checks, review: 'Not yet reviewed', version: '1' });
  }
  for (const p of PROJECTS) {
    const ok = CHECKED_PROJECTS.has(p.id);
    out.push({
      id: p.id, kind: 'project', title: p.name, href: '#/p/' + p.id, tier: projectFidelity(p.id).tier,
      status: ok ? 'checked' : 'illustrative',
      checks: ['every wire, step and part resolves (reconcile test)', ...(ok ? ['firmware pins and joint limits reconciled', 'run mode stays inside limits', 'print files: closed, sized, fit the bed'] : [])],
      review: 'Not yet reviewed', version: '1',
    });
  }
  out.push({ id: 'pcb-led-board', kind: 'workspace', title: 'From breadboard to circuit board', href: '#/pcb', tier: 'validated', status: 'checked', checks: ['12 known boards classified exactly', 'KiCad round trip', 'third-party Gerber and KiCad parsers'], review: 'Not yet reviewed; not opened in KiCad or by a fab', version: '1' });
  out.push({ id: 'hardware', kind: 'workspace', title: 'Real hardware (Uno over USB)', href: '#/hardware', tier: 'behavioral', status: 'checked', checks: ['firmware byte-identical to the reference device', 'protocol, watchdog, replay and session tests', 'relay security tests'], review: 'Not yet tested on a physical board', version: '1' });
  return out;
}

export const tierLabel = (t: Tier) => TIERS[t].short;
