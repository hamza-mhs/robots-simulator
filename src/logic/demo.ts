// "Show me how": turns a reference solution into build steps, like a robot build:
// place a gate, wire its inputs, and finally wire the light, each with a sentence on why.
import { BUILTIN, PART_INFO, type Circuit, type LNode, type LWire } from './model';
import type { Lesson } from './lessons';
import { SOLUTIONS } from './solutions';

export interface DemoStep { circ: Circuit; title: string; say: string; focus?: string }

const name = (k: string) => BUILTIN[k]?.name ?? k;

export function demoSteps(lesson: Lesson): DemoStep[] | null {
  const sol = SOLUTIONS[lesson.id];
  if (!sol) return null;
  const [parts, wires] = sol;
  const base: Circuit = JSON.parse(JSON.stringify(lesson.start));
  base.nodes.forEach(n => { if (n.kind === 'IN') n.on = 0; });
  const W: LWire[] = wires.map(w => {
    const [a, b] = w.split('>'); const [an, ao] = a.split('.'); const [bn, bi] = b.split('.');
    return { id: `${bn}:${+(bi ?? 0)}`, a: an, ao: +(ao ?? 0), b: bn, bi: +(bi ?? 0) };
  });
  // layout: depth from the switches
  const ids = new Set(parts.map(p => p[0]));
  const depth = new Map<string, number>();
  const d = (id: string, seen = new Set<string>()): number => {
    if (!ids.has(id)) return 0;
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 1;
    seen.add(id);
    const v = 1 + Math.max(0, ...W.filter(w => w.b === id && w.a !== id).map(w => d(w.a, seen)));
    depth.set(id, v); return v;
  };
  parts.forEach(p => d(p[0]));
  const maxD = Math.max(1, ...depth.values());
  const ins = base.nodes.filter(n => n.kind === 'IN'), outs = base.nodes.filter(n => n.kind === 'OUT');
  const x0 = Math.max(...ins.map(n => n.x)) + 120, x1 = Math.min(...outs.map(n => n.x), 9999) - 110;
  const wide = parts.some(p => !['NOT', 'AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR', 'BUF'].includes(p[1]));
  const step = maxD > 1 ? Math.max(wide ? 170 : 130, (x1 - x0) / (maxD - 1)) : 0;
  const need = x0 + (maxD - 1) * step + (wide ? 220 : 170);
  outs.forEach(o => { if (o.x < need) o.x = Math.round(need / 10) * 10; });
  const yOf = (id: string): number => {
    const n = base.nodes.find(m => m.id === id); if (n) return n.y;
    const srcs = W.filter(w => w.b === id && w.a !== id).map(w => w.a);
    return srcs.length ? srcs.reduce((s, a) => s + yOf(a), 0) / srcs.length : 100;
  };
  const placed: LNode[] = [];
  for (let lv = 1; lv <= maxD; lv++) {
    const col = parts.filter(p => depth.get(p[0]) === lv).map(p => ({ p, y: yOf(p[0]) })).sort((a, b) => a.y - b.y);
    let lastY = -1e9;
    col.forEach(({ p, y }) => {
      const yy = Math.max(Math.round((y - 20) / 10) * 10, lastY + 80); lastY = yy;
      placed.push({ id: p[0], kind: p[1], n: p[2] ?? (['AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR'].includes(p[1]) ? 2 : undefined), x: Math.round((x0 + (lv - 1) * step) / 10) * 10, y: yy });
    });
  }
  // steps
  const out: DemoStep[] = [];
  const cur: Circuit = { nodes: [...base.nodes], wires: [] };
  const snap = () => JSON.parse(JSON.stringify(cur)) as Circuit;
  const label = (id: string) => { const n = cur.nodes.find(m => m.id === id) ?? placed.find(m => m.id === id); if (!n) return id; if (n.label) return n.kind === 'OUT' ? `light ${n.label}` : `switch ${n.label}`; const same = placed.filter(m => m.kind === n.kind); return same.length > 1 ? `${name(n.kind)} ${same.indexOf(n) + 1}` : name(n.kind); };
  out.push({ circ: snap(), title: 'Start', say: `We'll build "${lesson.title}" one gate at a time, starting from the switches and working toward the light${outs.length > 1 ? 's' : ''}. A gate only goes in once the signals it needs exist.` });
  for (const n of placed) {
    cur.nodes.push(n);
    out.push({ circ: snap(), title: `Place ${label(n.id)}`, say: PART_INFO[n.kind] ?? BUILTIN[n.kind]?.blurb ?? '', focus: n.id });
    const into = W.filter(w => w.b === n.id);
    if (into.length) {
      cur.wires.push(...into);
      const srcs = into.map(w => label(w.a) + (BUILTIN[cur.nodes.find(m => m.id === w.a)?.kind ?? '']?.outs.length > 1 ? `'s ${BUILTIN[cur.nodes.find(m => m.id === w.a)!.kind].outs[w.ao]} output` : ''));
      out.push({ circ: snap(), title: `Feed ${label(n.id)}`, say: `${label(n.id)} takes ${srcs.join(' and ')}. ${into.some(w => w.a === n.id) ? 'One wire loops back from its own output: that loop is what lets it remember.' : ''}`.trim(), focus: n.id });
    }
  }
  // loop-back wires whose source was placed later, and wires to the lights
  const rest = W.filter(w => !cur.wires.includes(w));
  const toLights = rest.filter(w => outs.some(o => o.id === w.b)), others = rest.filter(w => !toLights.includes(w));
  if (others.length) { cur.wires.push(...others); out.push({ circ: snap(), title: 'Close the loops', say: 'The last wires go backwards, from a later gate to an earlier one. Feedback like this is how latches and flip-flops hold a value.' }); }
  for (const w of toLights) { cur.wires.push(w); out.push({ circ: snap(), title: `Wire ${label(w.b)}`, say: `${label(w.b)} shows ${label(w.a)}'s output.`, focus: w.a }); }
  out.push({ circ: snap(), title: 'Try it', say: lesson.seq ? 'Done. Press Simulate to run the test steps and watch it remember.' : 'Done. Flip the switches, or press Simulate to walk through every row of the truth table.' });
  return out;
}
