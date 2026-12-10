import { stage1 } from './stage1';
import { stage2 } from './stage2';
import { stageLogic } from './stageLogic';
import { stage3, stage4, stage5, stage6, stage7, stage8 } from './stages3to8';
import { smallProjects } from './projects/small';
import { mediumProjects } from './projects/medium';
import { complexProjects } from './projects/complex';
import { extraMedium, extraSmall } from './projects/extra';
import type { Lesson, Stage } from './types';
import { moreComponentBuilds, moreLogicBuilds } from './buildsMore';

// Phase 4 builds join their stages: component circuits at the end of stage 2, logic builds next to the
// lessons they extend.
stage2.lessons.push(...moreComponentBuilds);
{
  const at = (id: string) => stageLogic.lessons.findIndex(l => l.id === id) + 1;
  const [not, or, maj, cnt] = moreLogicBuilds;
  stageLogic.lessons.splice(at('sL-and-chip'), 0, not, or);
  stageLogic.lessons.splice(at('sL-half-adder'), 0, maj);
  stageLogic.lessons.splice(at('sL-latch-build'), 0, cnt);
}

export const STAGES: Stage[] = [stage1, stage2, stageLogic, stage3, stage4, stage5, stage6, stage7, stage8];
STAGES.forEach((s, i) => (s.n = i + 1));

export const ALL_LESSONS: (Lesson & { stage: Stage })[] = STAGES.flatMap(s => s.lessons.map(l => ({ ...l, stage: s })));
export const PROJECT_LESSONS: Lesson[] = [...smallProjects, ...extraSmall, ...mediumProjects, ...extraMedium, ...complexProjects];
export const lessonById = (id: string): (Lesson & { stage?: Stage }) | undefined => ALL_LESSONS.find(l => l.id === id) ?? PROJECT_LESSONS.find(l => l.id === id);

/** Everything searchable, for the quick-jump palette. */
export const SEARCH_INDEX = [
  ...ALL_LESSONS.map(l => ({ id: l.id, title: l.title, sub: `Stage ${l.stage.n} · ${l.stage.title}`, text: (l.summary + ' ' + l.title).toLowerCase(), kind: l.kind })),
  ...[
    ['build:hexapod', '18-servo hexapod: full build', 'hexapod esp32 pca9685 mg90s lipo walking robot legs ik gait 3d exploded bom stl'],
    ['build:rover', '2WD obstacle rover: full build', 'rover car arduino tb6612 tt motor hc-sr04 ultrasonic 18650 3d exploded bom stl'],
    ['build:arm', '4-DOF robot arm: full build', 'robot arm mg996r gripper joystick teach replay arduino 3d exploded bom stl'],
  ].map(([id, title, text]) => ({ id, title, sub: 'Robot build · 3D, BOM, assembly, firmware', text: title.toLowerCase() + ' ' + text, kind: 'project' as const })),
  ...PROJECT_LESSONS.map(l => ({ id: l.id, title: l.title, sub: ['', 'Small project', 'Medium project', 'Robot subsystem'][l.level ?? 1], text: (l.summary + ' ' + l.title + ' ' + (l.learn ?? []).join(' ') + ' ' + (l.parts ?? []).join(' ')).toLowerCase(), kind: 'project' as const })),
];
