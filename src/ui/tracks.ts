// The learning goals on the Learn page ("What would you like to learn?") and which lessons, labs and
// projects belong to each. Every existing lesson keeps its id and route; a track is only a way in.
import { ALL_LESSONS, PROJECT_LESSONS } from '../content';
import type { Lesson, Stage } from '../content/types';
import { LAB_INDEX } from '../labs/index';

export type TrackId = 'robots' | 'circuits' | 'logic' | 'components' | 'mcu' | 'machines';
export const TRACK_ORDER: TrackId[] = ['robots', 'circuits', 'logic', 'components', 'mcu', 'machines'];
export const TRACKS: Record<TrackId, { title: string; line: string; intro: string; href?: string }> = {
  robots: { title: 'Build robots', line: 'Complete robots, one step at a time.', intro: 'Arms, walkers and rovers built from printed parts, servos and an Arduino: every part modelled, every wire traced.', href: '#/projects' },
  circuits: { title: 'Learn circuits', line: 'Connect, measure and understand.', intro: 'Start with one LED and a battery. Build each circuit on a real breadboard, measure it, and find out why it works.' },
  logic: { title: 'Digital logic', line: 'From switches to adders and memory.', intro: 'Real 74HC chips on a breadboard: gates, truth tables, adders and a bit of memory, with no code at all.' },
  components: { title: 'Explore components', line: 'See how each part works.', intro: 'Every part on the bench, close up: what it does, how to tell its legs apart, and where it is used.' },
  mcu: { title: 'Program a microcontroller', line: 'Real Arduino code, running.', intro: 'Wire an Arduino Uno, write the code, and watch the circuit respond: buttons, sensors, timers and motors.' },
  machines: { title: 'Sensors and machines', line: 'Motors, control and motion.', intro: 'Drivers, feedback, kinematics and balance: the ideas that make a machine move the way you meant.' },
};

const STAGE_TRACK: Record<string, TrackId> = { s1: 'circuits', s2: 'circuits', sL: 'logic', s3: 'mcu', s4: 'machines', s5: 'machines', s6: 'machines', s7: 'circuits', s8: 'machines' };
const LOGIC_PROJECTS = new Set(['p-staircase', 'p-full-adder']);

export type Level = 'Beginner' | 'Intermediate' | 'Advanced';
export interface TrackItem { id: string; title: string; summary: string; href: string; level: Level; minutes: number; kind: 'lesson' | 'lab' | 'project'; topics: string[]; lesson?: Lesson }

const STAGE_LEVEL: Record<string, Level> = { s1: 'Beginner', s2: 'Beginner', sL: 'Beginner', s3: 'Beginner', s4: 'Intermediate', s5: 'Intermediate', s6: 'Advanced', s7: 'Advanced', s8: 'Advanced' };
const KIND: Record<string, string> = { build: 'Hands-on build', concept: 'Concept', fault: 'Fault lab', project: 'Project' };

function mainPart(l: Lesson): string | null {
  const parts = l.setup?.() ?? [];
  const k = new Set(parts.map(p => p.kind));
  if (k.has('ic')) return 'Logic chips';
  if (k.has('uno')) return l.code || l.steps?.some(s => s.code) ? 'Arduino code' : 'Arduino';
  if (k.has('servo')) return 'Servos';
  if (k.has('motor')) return 'Motors';
  if (k.has('npn') || k.has('pnp') || k.has('nmos')) return 'Transistors';
  if (k.has('cap')) return 'Capacitors';
  if (k.has('led')) return 'LEDs';
  return null;
}

export function trackOf(l: Lesson & { stage?: Stage }): TrackId | null {
  if (l.kind === 'project') {
    if (LOGIC_PROJECTS.has(l.id)) return 'logic';
    return l.level === 3 ? 'machines' : 'mcu';
  }
  return l.stage ? STAGE_TRACK[l.stage.id] ?? null : null;
}

export function trackItems(t: TrackId): TrackItem[] {
  const out: TrackItem[] = [];
  for (const l of ALL_LESSONS) if (STAGE_TRACK[l.stage.id] === t) {
    let level = STAGE_LEVEL[l.stage.id] ?? 'Intermediate';
    if (l.stage.id === 'sL') level = /latch|sequential|to-mcu/.test(l.id) ? 'Intermediate' : 'Beginner';
    if (l.stage.id === 's3' && l.stage.lessons.indexOf(l) > l.stage.lessons.length / 2) level = 'Intermediate';
    const mp = mainPart(l);
    out.push({ id: l.id, title: l.title, summary: l.summary, href: '#/lesson/' + l.id, level, minutes: l.minutes, kind: 'lesson', topics: [KIND[l.kind] ?? 'Lesson', ...(mp ? [mp] : [])].slice(0, 2), lesson: l });
  }
  const labStage: Record<string, TrackId> = { s1: 'circuits', s2: 'circuits', s3: 'mcu', s4: 'machines', s6: 'machines' };
  for (const lab of LAB_INDEX) if (labStage[lab.stageLink] === t) {
    out.push({ id: lab.id, title: lab.title, summary: lab.blurb, href: '#/lab/' + lab.id, level: STAGE_LEVEL[lab.stageLink] ?? 'Intermediate', minutes: lab.minutes, kind: 'lab', topics: ['Guided lab', 'Predict and test'] });
  }
  for (const p of PROJECT_LESSONS) if (trackOf(p) === t) {
    const level: Level = p.level === 1 ? 'Beginner' : p.level === 2 ? 'Intermediate' : 'Advanced';
    const mp = mainPart(p);
    out.push({ id: p.id, title: p.title, summary: p.summary, href: '#/lesson/' + p.id, level, minutes: p.minutes, kind: 'project', topics: ['Project', ...(mp ? [mp] : [])].slice(0, 2), lesson: p });
  }
  const rank: Record<Level, number> = { Beginner: 0, Intermediate: 1, Advanced: 2 };
  return out.map((x, i) => [x, i] as const).sort((a, b) => rank[a[0].level] - rank[b[0].level] || a[1] - b[1]).map(([x]) => x);
}

export function lastLesson(): string | null { try { return localStorage.getItem('cl.lastLesson'); } catch { return null; } }
