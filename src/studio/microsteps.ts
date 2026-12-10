// Splits each authored build step into micro-steps:
//   1. fit the parts (in groups of at most four),
//   2. then one step per group of wires between the same two parts.
// The authored text stays on the first micro-step; wire steps get their own wording from the wire data.
import type { ProjectDef, StepDef, WireDef } from './types';

const human = (s: string) => s.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const instOf = (ref: string) => ref.split('.')[0];
const pinOf = (ref: string) => ref.slice(ref.indexOf('.') + 1).replace(/_2$/, ' (pass-through)');

export function partName(p: ProjectDef, inst: string) {
  if (inst.includes('*')) { const parts = inst.split('.').filter(x => x !== '*'); return `every ${parts.slice(1).join(' ') || ''} ${parts[0]}`.replace(/\s+/g, ' ').trim(); }
  let n: string | null | undefined;
  try { n = p.nameOf?.(inst, inst); } catch { n = null; }
  return n || p.parts[inst]?.name || human(inst);
}

function pick<T>(m: Record<string, T> | undefined, keys: string[]) {
  if (!m) return undefined;
  const o: Record<string, T> = {};
  for (const k of keys) if (k in m) o[k] = m[k];
  return Object.keys(o).length ? o : undefined;
}

function wireSteps(p: ProjectDef, base: StepDef, ids: string[]): StepDef[] {
  const wires = ids.map(id => p.wires.find(w => w.id === id)).filter(Boolean) as WireDef[];
  // group consecutive wires that join the same pair of parts
  const groups: WireDef[][] = [];
  for (const w of wires) {
    const pair = [instOf(w.from), instOf(w.to)].sort().join('|');
    const last = groups[groups.length - 1];
    if (last && last.length < 4 && [instOf(last[0].from), instOf(last[0].to)].sort().join('|') === pair) last.push(w);
    else groups.push([w]);
  }
  // merge tiny neighbouring groups that share a part (e.g. one servo plug after another)
  const merged: WireDef[][] = [];
  for (const g of groups) {
    const last = merged[merged.length - 1];
    const share = last && g.length === 1 && last.length < 4 && last.every(w => w.color === g[0].color) && (instOf(last[0].to) === instOf(g[0].to) || instOf(last[0].from) === instOf(g[0].from));
    if (share) last.push(...g); else merged.push([...g]);
  }
  return merged.map(g => {
    const a = partName(p, instOf(g[0].from)), b = partName(p, instOf(g[0].to));
    const sameEnds = g.every(w => instOf(w.from) === instOf(g[0].from) && instOf(w.to) === instOf(g[0].to));
    const title = sameEnds ? `Wire ${a} → ${b}` : g.length > 1 ? `Wire ${g.length} plugs to ${b}` : `Wire ${a} → ${b}`;
    const say = g.map(w => `${w.color[0].toUpperCase() + w.color.slice(1)} wire: ${partName(p, instOf(w.from))} ${pinOf(w.from)} → ${partName(p, instOf(w.to))} ${pinOf(w.to)} (${w.carries.replace(/\.$/, '')}).`).join(' ');
    const avoid = g.find(w => w.avoid)?.avoid;
    return { title, say, why: g[0].why, careful: avoid, wires: g.map(w => w.id), code: base.code, power: base.power, chapter: base.chapter } as StepDef;
  });
}

export function microSteps(p: ProjectDef): StepDef[] {
  const out: StepDef[] = [];
  for (const s of p.steps) {
    const add = s.add ?? [], wires = s.wires ?? [];
    const chunks: string[][] = [];
    for (let i = 0; i < add.length; i += 4) chunks.push(add.slice(i, i + 4));
    if (!chunks.length) chunks.push([]);
    chunks.forEach((c, i) => {
      if (!c.length && i > 0) return;
      const first = i === 0;
      const names = c.map(x => partName(p, x));
      const noWiresAndOnly = !wires.length && chunks.length === 1;
      out.push({
        ...s,
        title: first ? s.title : `${s.title}: ${names.slice(0, 2).join(', ')}${names.length > 2 ? '…' : ''}`,
        say: first ? s.say : `Fit ${names.join(', ')}.`,
        why: first ? s.why : s.why,
        careful: first ? s.careful : undefined,
        add: c.length ? c : undefined,
        wires: noWiresAndOnly ? s.wires : undefined,
        from: pick(s.from, c), spin: s.spin?.filter(x => c.includes(x)),
      });
    });
    // a step that only adds parts or only has code keeps its single entry; wires get their own micro-steps
    if (wires.length) {
      const ws = wireSteps(p, s, wires);
      if (!add.length && out.length && out[out.length - 1] && out[out.length - 1].title === s.title && !out[out.length - 1].add) {
        // pure wiring step: keep the authored intro on the first wire group
        const intro = out.pop()!;
        ws[0] = { ...ws[0], title: ws.length > 1 ? `${intro.title}: ${ws[0].title.replace(/^Wire /, '')}` : intro.title, say: `${intro.say} ${ws[0].say}`, why: intro.why, careful: intro.careful ?? ws[0].careful };
      }
      out.push(...ws);
    }
  }
  return out;
}
