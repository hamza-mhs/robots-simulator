// Phase 3 exit (spec 09): "joint/pin IDs reconcile". One record per project (spec 05): every wire end
// and routing point is a real anchor on a real 3D part, every build step adds parts that exist, every
// visible part explains itself; and for the target robots every actuator agrees across the 3D part, the
// wire that drives it, the brain-side pin, the firmware text and the run-mode limits.
import './support/fakeCanvas';
import { describe, expect, it } from 'vitest';
import { resolve, splitPin } from '../src/studio/core';
import { PROJECTS } from '../src/studio/projects/index';
import { ARM_MAX, ARM_MIN, ARM_START } from '../src/studio/projects/arm';
import { LEG_YAW } from '../src/physics/hexapodSim';
import type { ProjectDef } from '../src/studio/types';

const built = new Map<string, ReturnType<ProjectDef['build']>>();
const build = (p: ProjectDef) => { if (!built.has(p.id)) { const b = p.build(); b.asm.root.updateMatrixWorld(true); built.set(p.id, b); } return built.get(p.id)!; };
const codeText = (p: ProjectDef) => [p.code, ...(p.extra ?? [])].flatMap(f => f.lines.map(l => l.t)).join('\n');

describe.each(PROJECTS.map(p => [p.id, p] as const))('%s: one coherent record', (_id, p) => {
  it('every wire end and routing point is a named anchor on a real part', () => {
    const { asm } = build(p);
    const bad = p.wires.flatMap(w => [w.from, w.to, ...(w.via ?? [])].filter(ref => !splitPin(asm, ref)).map(ref => `${w.id}: ${ref}`));
    expect(bad).toEqual([]);
  });
  it('every build step adds parts that exist and draws wires that exist', () => {
    const { asm } = build(p);
    const bad = p.steps.flatMap((s, i) => [...(s.add ?? []).filter(a => !resolve(asm, a).length).map(a => `step ${i + 1} adds ${a}`), ...(s.wires ?? []).filter(w => !p.wires.some(x => x.id === w)).map(w => `step ${i + 1} wire ${w}`)]);
    expect(bad).toEqual([]);
  });
  it('every wire is drawn in some step', () => expect(p.wires.filter(w => !p.steps.some(s => s.wires?.includes(w.id))).map(w => w.id)).toEqual([]));
  it('every visible part explains itself on hover', () => {
    const { asm } = build(p);
    const shown = (o: { visible: boolean; parent: unknown }) => { for (let x: { visible: boolean; parent: unknown } | null = o; x; x = x.parent as never) if (!x.visible) return false; return true; };
    const keys = new Set(asm.parts.filter(bp => shown(bp.obj as never)).map(bp => bp.key));
    expect([...keys].filter(k => !p.parts[k])).toEqual([]);
  });
});

const targets = PROJECTS.filter(p => p.actuators?.length);
describe('Phase 3 targets have actuator tables', () => {
  it('arm, hexapod and mars-rover', () => expect(targets.map(p => p.id).sort()).toEqual(['arm', 'hexapod', 'mars-rover']));
});

const linked = (p: ProjectDef, a: string, b: string) => p.wires.some(w => (w.from === a && w.to === b) || (w.from === b && w.to === a));
const touches = (p: ProjectDef, part: string, pin: string) => p.wires.some(w => (w.from.startsWith(part + '.') && w.to === pin) || (w.to.startsWith(part + '.') && w.from === pin));

describe.each(targets.map(p => [p.id, p] as const))('%s: actuators reconcile', (_id, p) => {
  it('each actuator is a real 3D part', () => { const { asm } = build(p); expect(p.actuators!.filter(a => !resolve(asm, a.part).length).map(a => a.part)).toEqual([]); });
  it('each servo is wired to the pin or channel the firmware drives', () => {
    for (const a of p.actuators!.filter(a => a.kind === 'servo')) for (const c of a.control ?? []) expect(touches(p, a.part, c), `${a.id} → ${c}`).toBe(true);
  });
  it('each motor has both leads on its H-bridge, and the bridge inputs on the firmware\'s pins', () => {
    for (const a of p.actuators!.filter(a => a.kind === 'motor')) {
      const d = a.driver!;
      const leads = [`${a.part}.+`, `${a.part}.-`];
      const outs = d.outs.map(o => `${d.part}.${o}`);
      expect((linked(p, leads[0], outs[0]) && linked(p, leads[1], outs[1])) || (linked(p, leads[0], outs[1]) && linked(p, leads[1], outs[0])), `${a.id}: both motor leads on ${outs.join('/')}`).toBe(true);
      d.ins.forEach((inp, k) => expect(linked(p, `${d.part}.${inp}`, a.control![k]), `${a.id}: ${d.part}.${inp} ↔ ${a.control![k]}`).toBe(true));
    }
  });
  it('the firmware addresses each actuator exactly as wired', () => {
    const code = codeText(p);
    for (const a of p.actuators!) for (const c of a.code ?? []) expect(code.includes(c), `${a.id}: firmware contains "${c}"`).toBe(true);
  });
  it('run mode reports every actuator, in firmware units, inside its limits (default, random and extreme inputs)', { timeout: 180_000 }, () => {
    const { run } = build(p);
    expect(run.joints).toBeTypeOf('function');
    const base = Object.fromEntries((run.controls ?? []).map(c => [c.id, c.value]));
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const scenarios: Record<string, number>[] = [base];
    for (let k = 0; k < 6; k++) scenarios.push(Object.fromEntries((run.controls ?? []).map(c => [c.id, c.kind === 'slider' ? (c.min ?? 0) + rnd() * ((c.max ?? 1) - (c.min ?? 0)) : c.kind === 'toggle' ? (rnd() < 0.5 ? 0 : 1) : 0])));
    for (const ext of [0, 1]) scenarios.push(Object.fromEntries((run.controls ?? []).map(c => [c.id, c.kind === 'slider' ? (ext ? c.max ?? 1 : c.min ?? 0) : c.kind === 'toggle' ? 0 : 0])));
    // every action button, pressed once and allowed to finish (they fire when the value changes)
    const presses = (run.controls ?? []).filter(c => c.kind === 'button').map(c => c.id);
    const runs: ((f: number) => Record<string, number>)[] = [...scenarios.map(s => () => s), ...presses.map(id => (f: number) => ({ ...base, [id]: f > 0 ? 1 : 0 }))];
    for (const at of runs) {
      run.rest?.();
      for (let f = 0; f < 600; f++) {
        const params = at(f);
        run.frame({ t: f / 60, dt: 1 / 60, params });
        const j = run.joints!();
        for (const a of p.actuators!) {
          const v = j[a.id];
          expect(Number.isFinite(v), `${a.id} reported`).toBe(true);
          expect(v, `${a.id} = ${v?.toFixed(1)}${a.unit} at frame ${f} (limits ${a.min}…${a.max}, ${a.limitSource})`).toBeGreaterThanOrEqual(a.min - 0.01);
          expect(v).toBeLessThanOrEqual(a.max + 0.01);
        }
      }
    }
  });
});

describe('firmware constants match the model', () => {
  it('arm: MINA, MAXA and the start pose in the code are the limits the 3D run uses', () => {
    const code = codeText(PROJECTS.find(p => p.id === 'arm')!);
    expect(code).toContain(`MINA[4] = {${ARM_MIN.join(', ')}}, MAXA[4] = {${ARM_MAX.join(', ')}}`);
    expect(code).toContain(`pos[4] = {${ARM_START.join(', ')}}`);
  });
  it('hexapod: the firmware\'s LEG_YAW is the simulator\'s leg order and directions', () => {
    const code = codeText(PROJECTS.find(p => p.id === 'hexapod')!);
    const m = code.match(/LEG_YAW\[6\] = \{([^}]*)\}/)!;
    expect(m[1].split(',').map(Number)).toEqual(LEG_YAW.map(r => Math.round((r * 180) / Math.PI)));
  });
  it('hexapod: the annotated firmware can\'t send NaN or over-travel pulses', () => {
    const code = codeText(PROJECTS.find(p => p.id === 'hexapod')!);
    expect(code).toMatch(/constrain\(\(r\*r \+ z\*z - FEMUR\*FEMUR - TIBIA\*TIBIA\) \/ \(2\*FEMUR\*TIBIA\), -1, 1\)/);
    expect(code).toContain('constrain(us, 600, 2400)');
  });
});
