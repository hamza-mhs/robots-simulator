// Explanations: the order signals settle in, a Boolean expression per light, and the simplest
// sum-of-products from the truth table (Quine–McCluskey).
import { BUILTIN, GATES, IO, byPos, type Bit, type ChipDef, type Circuit, type LNode } from './model';
import type { Net, Row } from './sim';

export interface TraceStep { id: string; kind: string; name: string; level: number; ins: Bit[]; outs: Bit[]; rule: string; expr: string }

const RULE: Record<string, (i: Bit[], o: Bit[]) => string> = {
  NOT: (i, o) => `NOT flips its input: ${i[0]} → ${o[0]}.`,
  BUF: (i, o) => `A buffer copies: ${i[0]} → ${o[0]}.`,
  AND: (i, o) => (o[0] ? `AND: every input is 1, so the output is 1.` : `AND: at least one input is 0 (${i.join(', ')}), so the output is 0.`),
  NAND: (i, o) => (o[0] ? `NAND: not every input is 1 (${i.join(', ')}), so the output is 1.` : `NAND: every input is 1, so AND would give 1 and NAND flips it to 0.`),
  OR: (i, o) => (o[0] ? `OR: at least one input is 1 (${i.join(', ')}), so the output is 1.` : `OR: every input is 0, so the output is 0.`),
  NOR: (i, o) => (o[0] ? `NOR: every input is 0, so OR gives 0 and NOR flips it to 1.` : `NOR: some input is 1 (${i.join(', ')}), so the output is 0.`),
  XOR: (i, o) => `XOR counts the 1s: ${i.filter(Boolean).length} of them, which is ${i.filter(Boolean).length % 2 ? 'odd → 1' : 'even → 0'}. (${o[0]})`,
  XNOR: (i, o) => `XNOR is 1 when the count of 1s is even: ${i.filter(Boolean).length} → ${o[0]}.`,
};

const SYM: Record<string, string> = { AND: '·', NAND: '·', OR: ' + ', NOR: ' + ', XOR: ' ⊕ ', XNOR: ' ⊕ ' };
const bar = (s: string) => (s.length === 1 || /^[A-Za-z0-9]+$/.test(s) ? s.split('').map(ch => ch + '̅').join('') : `¬(${s})`);

/** Order of evaluation for the top-level parts, with each part's Boolean expression. */
export function trace(c: Circuit, chips: Record<string, ChipDef>, net: Net, v: Map<string, Bit>): { steps: TraceStep[]; outs: { label: string; expr: string; val: Bit }[]; loops: boolean } {
  const byId = new Map(c.nodes.map(n => [n.id, n]));
  const src = new Map<string, { a: string; ao: number }>();
  for (const w of c.wires) src.set(`${w.b}:${w.bi}`, { a: w.a, ao: w.ao });
  const get = (k?: string): Bit => (k ? v.get(k) ?? 0 : 0);
  const nIns = (n: LNode) => (n.kind === 'NOT' || n.kind === 'BUF' ? 1 : GATES.includes(n.kind) ? n.n ?? 2 : BUILTIN[n.kind]?.ins.length ?? (n.kind.startsWith('C:') ? (chips[n.kind.slice(2)]?.circuit.nodes.filter(x => x.kind === 'IN').length ?? 0) : n.kind === 'OUT' ? 1 : n.kind === 'HEX' ? 4 : 0));
  const outName = (n: LNode, o: number) => {
    if (n.kind === 'IN' || n.kind === 'CLK') return n.label ?? '?';
    const b = BUILTIN[n.kind];
    return b && b.outs.length > 1 ? `${b.name}.${b.outs[o]}` : '';
  };
  // levels: longest path from a switch
  const level = new Map<string, number>(); let loops = false;
  const lv = (id: string, stack: Set<string>): number => {
    if (level.has(id)) return level.get(id)!;
    const n = byId.get(id); if (!n) return 0;
    if (n.kind === 'IN' || n.kind === 'CLK') { level.set(id, 0); return 0; }
    if (stack.has(id)) { loops = true; return 0; }
    stack.add(id);
    let m = 0;
    for (let i = 0; i < nIns(n); i++) { const s = src.get(`${id}:${i}`); if (s) m = Math.max(m, lv(s.a, stack) + 1); }
    stack.delete(id); level.set(id, m); return m;
  };
  c.nodes.forEach(n => lv(n.id, new Set()));
  // expressions
  const memo = new Map<string, string>();
  const ex = (id: string, o: number, stack: Set<string>): string => {
    const key = `${id}.${o}`; if (memo.has(key)) return memo.get(key)!;
    const n = byId.get(id); if (!n) return '0';
    if (n.kind === 'IN' || n.kind === 'CLK') return n.label ?? '?';
    if (stack.has(key)) return `${outName(n, o) || n.kind}(loop)`;
    stack.add(key);
    const args: string[] = [];
    for (let i = 0; i < nIns(n); i++) { const s = src.get(`${id}:${i}`); args.push(s ? ex(s.a, s.ao, stack) : '0'); }
    stack.delete(key);
    let r: string;
    const wrap = (s: string) => (/[ ·⊕+]/.test(s) && !/^¬\(.*\)$/.test(s) ? `(${s})` : s);
    if (n.kind === 'NOT') r = bar(args[0]);
    else if (n.kind === 'BUF') r = args[0];
    else if (SYM[n.kind]) { const inner = args.map(wrap).join(SYM[n.kind]); r = n.kind.startsWith('N') || n.kind === 'XNOR' ? `¬(${inner})` : inner; }
    else { const b = BUILTIN[n.kind]; const nm = b?.name ?? (n.kind.startsWith('C:') ? chips[n.kind.slice(2)]?.name ?? 'chip' : n.kind); r = `${nm}${b && b.outs.length > 1 ? '.' + b.outs[o] : ''}(${args.join(', ')})`; }
    memo.set(key, r); return r;
  };
  const steps: TraceStep[] = c.nodes.filter(n => !IO.has(n.kind)).map(n => {
    const ins = Array.from({ length: nIns(n) }, (_, i) => get(net.wireKey.get(`${n.id}:${i}`)));
    const nOut = GATES.includes(n.kind) ? 1 : BUILTIN[n.kind]?.outs.length ?? (n.kind.startsWith('C:') ? chips[n.kind.slice(2)]?.circuit.nodes.filter(x => x.kind === 'OUT').length ?? 0 : 0);
    const outs = Array.from({ length: nOut }, (_, o) => get(net.res(`${n.id}.${o}`)));
    const b = BUILTIN[n.kind];
    const name = GATES.includes(n.kind) ? n.kind : b?.name ?? (n.kind.startsWith('C:') ? chips[n.kind.slice(2)]?.name ?? 'chip' : n.kind);
    const rule = RULE[n.kind]?.(ins, outs) ?? (n.kind === 'DFF' ? `A flip-flop only changes on a rising clock edge. Right now Q = ${outs[0]}.` : n.kind === 'DL' ? (ins[1] ? `Enable is 1, so Q copies D = ${ins[0]}.` : `Enable is 0, so Q holds ${outs[0]}.`) : `${name} takes ${ins.join(', ')} and gives ${outs.join(', ')}.`);
    return { id: n.id, kind: n.kind, name, level: level.get(n.id) ?? 0, ins, outs, rule, expr: ex(n.id, 0, new Set()) };
  }).sort((a, b) => a.level - b.level || byPos(byId.get(a.id)!, byId.get(b.id)!));
  const outs = c.nodes.filter(n => n.kind === 'OUT').sort(byPos).map(n => { const s = src.get(`${n.id}:0`); return { label: n.label ?? '?', expr: s ? ex(s.a, s.ao, new Set()) : '0 (not connected)', val: get(net.read.get(n.id)?.[0]) }; });
  return { steps, outs, loops };
}

// ---------- Quine–McCluskey ----------
type Imp = { bits: string; terms: number[] };
export function minimalSOP(names: string[], rows: Row[], outIdx: number): { sop: string; minterms: number[]; canonical: string } {
  const n = names.length;
  const minterms = rows.map((r, i) => (r.outs[outIdx] ? i : -1)).filter(i => i >= 0);
  const term = (bits: string) => bits.split('').map((b, i) => (b === '-' ? '' : b === '1' ? names[i] : names[i].split('').map(ch => ch + '\u0305').join(''))).filter(Boolean).join('·') || '1';
  const canonical = minterms.length ? minterms.map(m => term(m.toString(2).padStart(n, '0'))).join(' + ') : '0';
  if (!minterms.length) return { sop: '0', minterms, canonical };
  if (minterms.length === rows.length) return { sop: '1', minterms, canonical };
  let groups: Imp[] = minterms.map(m => ({ bits: m.toString(2).padStart(n, '0'), terms: [m] }));
  const primes: Imp[] = [];
  for (let round = 0; round < n + 1 && groups.length; round++) {
    const used = new Set<number>(), next = new Map<string, Imp>();
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i].bits, b = groups[j].bits; let diff = -1, cnt = 0;
      for (let k = 0; k < n; k++) if (a[k] !== b[k]) { cnt++; diff = k; }
      if (cnt === 1 && a[diff] !== '-' && b[diff] !== '-') {
        const bits = a.slice(0, diff) + '-' + a.slice(diff + 1);
        if (!next.has(bits)) next.set(bits, { bits, terms: [...new Set([...groups[i].terms, ...groups[j].terms])] });
        used.add(i); used.add(j);
      }
    }
    groups.forEach((g, i) => { if (!used.has(i) && !primes.some(p => p.bits === g.bits)) primes.push(g); });
    groups = [...next.values()];
  }
  // cover: essential primes first, then greedy
  const left = new Set(minterms), chosen: Imp[] = [];
  for (const m of minterms) { const cov = primes.filter(p => p.terms.includes(m)); if (cov.length === 1 && !chosen.includes(cov[0])) chosen.push(cov[0]); }
  chosen.forEach(p => p.terms.forEach(t => left.delete(t)));
  while (left.size) {
    const best = primes.reduce((a, p) => { const c = p.terms.filter(t => left.has(t)).length, ca = a ? a.terms.filter(t => left.has(t)).length : -1; return c > ca || (c === ca && a && p.bits.split('-').length > a.bits.split('-').length) ? p : a; }, null as Imp | null)!;
    chosen.push(best); best.terms.forEach(t => left.delete(t));
  }
  return { sop: chosen.map(p => term(p.bits)).join(' + '), minterms, canonical };
}
