// Logic simulator. Custom chips are flattened into primitives; the netlist is relaxed
// (each part re-evaluated with the latest values) until nothing changes. Loops that never
// settle, like a NOT wired to itself, are reported as unstable instead of hanging.
import { BUILTIN, GATES, byPos, chipPins, gateFn, pinsFor, type Bit, type ChipDef, type Circuit, type LNode } from './model';

interface Prim { k: string; ins: string[]; outs: string[]; pc?: Bit; dp?: Bit; fired?: boolean }
export interface Net {
  prims: Prim[];
  drive: Map<string, string>;       // top-level IN/CLK node id -> signal key
  read: Map<string, string[]>;      // top-level OUT/HEX node id -> source keys of its inputs
  wireKey: Map<string, string>;     // wire id -> signal key it carries
  cyclic: boolean;                  // has feedback loops
  memory: boolean;                  // has latches, flip-flops or loops
  res: (k: string) => string;       // follows chip aliases to the real signal
}

const outKey = (pre: string, id: string, o: number) => `${pre}${id}.${o}`;

export function compile(c: Circuit, chips: Record<string, ChipDef>): Net {
  const prims: Prim[] = [];
  const alias = new Map<string, string>();
  const net: Net = { prims, drive: new Map(), read: new Map(), wireKey: new Map(), cyclic: false, memory: false, res: k => k };

  const flat = (circ: Circuit, pre: string, inSrc: string[] | null, stack: string[]): string[] => {
    const src = new Map<string, string>();
    for (const w of circ.wires) src.set(`${w.b}:${w.bi}`, outKey(pre, w.a, w.ao));
    const srcOf = (id: string, i: number) => src.get(`${id}:${i}`) ?? '0';
    if (!inSrc) for (const w of circ.wires) net.wireKey.set(w.id, outKey(pre, w.a, w.ao));
    const insSorted = circ.nodes.filter(n => n.kind === 'IN').sort(byPos);
    const outsSorted = circ.nodes.filter(n => n.kind === 'OUT').sort(byPos);
    for (const n of circ.nodes) {
      const k = n.kind;
      if (k === 'IN' || k === 'CLK') {
        if (!inSrc) net.drive.set(n.id, outKey(pre, n.id, 0));
        else alias.set(outKey(pre, n.id, 0), k === 'IN' ? inSrc[insSorted.indexOf(n)] ?? '0' : '0');
        continue;
      }
      const p = pinsFor(n, chips);
      if (!p) continue;
      const ins = p.ins.map((_, i) => srcOf(n.id, i));
      if (k === 'OUT' || k === 'HEX') { if (!inSrc) net.read.set(n.id, ins); continue; }
      if (k.startsWith('C:')) {
        const ch = chips[k.slice(2)];
        if (!ch || stack.includes(ch.id) || stack.length > 8) continue;
        const outs = flat(ch.circuit, `${pre}${n.id}/`, ins, [...stack, ch.id]);
        outs.forEach((s, j) => alias.set(outKey(pre, n.id, j), s));
        continue;
      }
      if (k === 'DL' || k === 'DFF') net.memory = true;
      prims.push({ k, ins, outs: p.outs.map((_, j) => outKey(pre, n.id, j)) });
    }
    return outsSorted.map(o => srcOf(o.id, 0));
  };
  flat(c, '', null, []);

  const res = (k: string) => { let s = k, g = 0; while (alias.has(s) && g++ < 64) s = alias.get(s)!; return s; };
  net.res = res;
  for (const p of prims) p.ins = p.ins.map(res);
  for (const [id, ks] of net.read) net.read.set(id, ks.map(res));
  for (const [id, k] of net.wireKey) net.wireKey.set(id, res(k));

  // order parts so signals mostly flow forward; anything left over sits in a loop
  const producer = new Map<string, number>();
  prims.forEach((p, i) => p.outs.forEach(o => producer.set(o, i)));
  const deg = prims.map(p => p.ins.filter(k => producer.has(k)).length);
  const users = prims.map(() => [] as number[]);
  prims.forEach((p, i) => p.ins.forEach(k => { const j = producer.get(k); if (j !== undefined) users[j].push(i); }));
  const q = deg.map((d, i) => (d === 0 ? i : -1)).filter(i => i >= 0);
  const order: number[] = [];
  while (q.length) { const i = q.shift()!; order.push(i); for (const u of users[i]) if (--deg[u] === 0) q.push(u); }
  if (order.length < prims.length) { net.cyclic = true; net.memory = true; prims.forEach((_, i) => { if (!order.includes(i)) order.push(i); }); }
  net.prims = order.map(i => prims[i]);
  return net;
}

export class Sim {
  v = new Map<string, Bit>();
  unstable = false;
  net: Net;
  constructor(net: Net) { this.net = net; }
  get = (k: string): Bit => (k === '0' ? 0 : this.v.get(k) ?? 0);
  settle(inputs: Map<string, Bit>) {
    const ps = this.net.prims;
    for (const p of ps) if (p.k === 'DFF') { p.pc = this.get(p.ins[1]); p.dp = this.get(p.ins[0]); p.fired = false; }
    for (const [k, b] of inputs) this.v.set(k, b);
    let pass = 0, changed = true;
    while (changed && pass < 200) {
      changed = false; pass++;
      for (const p of ps) {
        const i = p.ins.map(this.get);
        let o: Bit[];
        if (GATES.includes(p.k)) o = [gateFn(p.k, i)];
        else if (p.k === 'DL') { const q = i[1] ? i[0] : this.get(p.outs[0]); o = [q, q ? 0 : 1]; }
        else if (p.k === 'DFF') {
          let q = this.get(p.outs[0]);
          if (!p.fired && p.pc === 0 && i[1] === 1) { q = p.dp ?? 0; p.fired = true; }
          o = [q, q ? 0 : 1];
        } else o = BUILTIN[p.k]?.fn?.(i) ?? [];
        o.forEach((b, j) => { const k = p.outs[j]; if ((this.v.get(k) ?? -1) !== b) { this.v.set(k, b); changed = true; } });
      }
    }
    this.unstable = changed;
  }
}

/** current IN/CLK values of a circuit as a signal map */
export function inputsOf(c: Circuit, net: Net, over?: Record<string, Bit>) {
  const m = new Map<string, Bit>();
  for (const n of c.nodes) {
    const k = net.drive.get(n.id);
    if (!k) continue;
    const lbl = n.label ?? '';
    m.set(k, over && lbl in over ? over[lbl] : (n.on ?? 0));
  }
  return m;
}

export const topIns = (c: Circuit) => c.nodes.filter(n => n.kind === 'IN').sort(byPos);
export const topOuts = (c: Circuit) => c.nodes.filter(n => n.kind === 'OUT').sort(byPos);
export const findLabel = (c: Circuit, kind: string, label: string): LNode | undefined => c.nodes.find(n => n.kind === kind && n.label === label);

export interface Row { ins: Bit[]; outs: Bit[]; unstable: boolean }
/** every input combination, each from a fresh start */
export function truthTable(c: Circuit, chips: Record<string, ChipDef>, inL: string[], outL: string[], net = compile(c, chips)): Row[] | null {
  if (inL.length > 8) return null;
  const outNodes = outL.map(l => findLabel(c, 'OUT', l));
  const rows: Row[] = [];
  for (let m = 0; m < 1 << inL.length; m++) {
    const over: Record<string, Bit> = {};
    inL.forEach((l, i) => { over[l] = ((m >> (inL.length - 1 - i)) & 1) as Bit; });
    const s = new Sim(net);
    s.settle(inputsOf(c, net, over));
    const outs = outNodes.map(n => (n ? s.get(net.read.get(n.id)?.[0] ?? '0') : 0) as Bit);
    rows.push({ ins: inL.map(l => over[l]), outs, unstable: s.unstable });
  }
  return rows;
}

export interface SeqStep { set: Record<string, Bit>; expect: Record<string, Bit> }
export interface SeqResult { got: Record<string, Bit>; ok: boolean; unstable: boolean }
export function runSeq(c: Circuit, chips: Record<string, ChipDef>, ins: string[], steps: SeqStep[]): SeqResult[] {
  const net = compile(c, chips);
  const s = new Sim(net);
  const cur: Record<string, Bit> = {};
  ins.forEach(l => { cur[l] = 0; });
  s.settle(inputsOf(c, net, cur));
  return steps.map(st => {
    Object.assign(cur, st.set);
    s.settle(inputsOf(c, net, cur));
    const got: Record<string, Bit> = {};
    let ok = true;
    for (const [l, want] of Object.entries(st.expect)) {
      const n = findLabel(c, 'OUT', l);
      const v = n ? s.get(net.read.get(n.id)?.[0] ?? '0') : 0;
      got[l] = v;
      if (v !== want || s.unstable) ok = false;
    }
    return { got, ok, unstable: s.unstable };
  });
}

export { chipPins };
