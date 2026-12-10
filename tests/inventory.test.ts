// Generates docs/INVENTORY.json: every lesson, logic lesson and studio project the app ships.
// Run with INVENTORY=1 npx vitest run tests/inventory.test.ts
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { PROJECT_LESSONS, STAGES } from '../src/content';
import { LESSONS as LOGIC } from '../src/logic/lessons';

it('inventory', async () => {
  const { PROJECTS } = await import('../src/studio/projects');
  const inv = {
    generatedAt: new Date().toISOString(),
    stages: STAGES.map(s => ({ id: s.id, n: s.n, title: s.title, depth: s.depth, lessons: s.lessons.map(l => ({ id: l.id, kind: l.kind, title: l.title, tasks: l.tasks?.length ?? 0, steps: l.steps?.length ?? 0, widget: l.widget ?? null, quiz: l.quiz?.length ?? 0 })) })),
    projectLessons: PROJECT_LESSONS.map(l => ({ id: l.id, level: l.level, title: l.title, steps: l.steps?.length ?? 0 })),
    logicLessons: LOGIC.map(l => ({ id: l.id, sec: l.sec, title: l.title, graded: !!(l.fn || l.seq) })),
    studioProjects: PROJECTS.map(p => ({ id: p.id, name: p.name, steps: p.steps?.length ?? 0, wires: p.wires?.length ?? 0 })),
  };
  if (process.env.INVENTORY) writeFileSync('docs/INVENTORY.json', JSON.stringify(inv, null, 2));
  console.log('COUNTS', JSON.stringify({ stages: inv.stages.length, lessons: inv.stages.reduce((n, s) => n + s.lessons.length, 0), projectLessons: inv.projectLessons.length, logic: inv.logicLessons.length, studio: inv.studioProjects.length }));
});
