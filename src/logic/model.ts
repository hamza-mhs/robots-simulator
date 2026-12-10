// Logic lab: circuit model, part geometry and the behaviour of built-in parts.
export type Bit = 0 | 1;

export interface LNode {
  id: string;
  kind: string;          // IN, OUT, CLK, HEX, a gate (AND…), a built-in chip (HA…), or 'C:<chipId>'
  x: number; y: number;
  label?: string;
  n?: number;            // number of inputs on multi-input gates
  on?: Bit;              // switch / clock state
  lock?: boolean;        // placed by a lesson: can't be deleted
}
export interface LWire { id: string; a: string; ao: number; b: string; bi: number }   // from a's output ao to b's input bi
export interface Circuit { nodes: LNode[]; wires: LWire[] }
export interface ChipDef { id: string; name: string; circuit: Circuit }

export const GATES = ['NOT', 'AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR', 'BUF'];
export const MULTI = new Set(['AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR']);
export const IO = new Set(['IN', 'OUT', 'CLK', 'HEX']);

export interface Builtin { name: string; ins: string[]; outs: string[]; fn?: (i: Bit[]) => Bit[]; hidden?: boolean; blurb: string }
const b = (x: boolean | number): Bit => (x ? 1 : 0);
export const BUILTIN: Record<string, Builtin> = {
  HA: { name: 'HALF ADD', ins: ['A', 'B'], outs: ['S', 'C'], fn: ([a, c]) => [b(a ^ c), b(a & c)], blurb: 'Adds two bits: S is the sum, C the carry.' },
  FA: { name: 'FULL ADD', ins: ['A', 'B', 'Cin'], outs: ['S', 'Cout'], fn: ([a, c, d]) => [b(a ^ c ^ d), b((a & c) | (d & (a ^ c)))], blurb: 'Adds two bits plus a carry in.' },
  MUX: { name: 'MUX', ins: ['A', 'B', 'S'], outs: ['Y'], fn: ([a, c, s]) => [s ? c : a], blurb: 'Y copies A when S is 0, B when S is 1.' },
  DL: { name: 'D LATCH', ins: ['D', 'E'], outs: ['Q', "Q'"], blurb: 'While E is on, Q copies D. When E is off, Q holds.' },
  DFF: { name: 'D FLIP-FLOP', ins: ['D', 'CLK'], outs: ['Q', "Q'"], blurb: 'Q takes the value of D only when CLK goes from 0 to 1.' },
  MYS1: { name: '?', ins: ['P', 'Q'], outs: ['?'], fn: ([p, q]) => [b(p && !q)], hidden: true, blurb: 'A mystery gate.' },
  MYS2: { name: '?', ins: ['P', 'Q', 'R'], outs: ['?'], fn: ([p, q, r]) => [p ? r : q], hidden: true, blurb: 'A mystery box.' },
};

export const PART_INFO: Record<string, string> = {
  IN: 'Switch: click it to flip between 0 and 1.',
  OUT: 'Light: on when its input is 1.',
  CLK: 'Clock: flips 0, 1, 0, 1 on a steady beat while the clock runs.',
  HEX: 'Hex display: shows the 4-bit number on its inputs (1, 2, 4, 8) as 0 to F.',
  NOT: 'NOT: the opposite of its input.',
  BUF: 'Buffer: copies its input. Real ones add drive strength.',
  AND: 'AND: 1 only if every input is 1.',
  OR: 'OR: 1 if any input is 1.',
  XOR: 'XOR: 1 if an odd number of inputs are 1 (for two inputs, exactly one).',
  NAND: 'NAND: AND, then flipped. 0 only if every input is 1.',
  NOR: 'NOR: OR, then flipped. 1 only if every input is 0.',
  XNOR: 'XNOR: XOR, then flipped. For two inputs, 1 when they match.',
};

export function gateFn(k: string, i: Bit[]): Bit {
  let v: number;
  switch (k) {
    case 'NOT': return b(!i[0]);
    case 'BUF': return i[0] ?? 0;
    case 'AND': case 'NAND': v = i.every(x => x) ? 1 : 0; break;
    case 'OR': case 'NOR': v = i.some(x => x) ? 1 : 0; break;
    case 'XOR': case 'XNOR': v = i.reduce<number>((s, x) => s ^ x, 0); break;
    default: return 0;
  }
  return b(k.startsWith('N') || k === 'XNOR' ? !v : v);
}

// ---------- chip pins (custom chips use their IN / OUT nodes, top to bottom) ----------
export const byPos = (a: LNode, c: LNode) => a.y - c.y || a.x - c.x;
export function chipPins(ch: ChipDef) {
  const ins = ch.circuit.nodes.filter(n => n.kind === 'IN').sort(byPos);
  const outs = ch.circuit.nodes.filter(n => n.kind === 'OUT').sort(byPos);
  return { ins: ins.map(n => n.label || '?'), outs: outs.map(n => n.label || '?'), inIds: ins.map(n => n.id), outIds: outs.map(n => n.id) };
}

// ---------- geometry ----------
export interface Pin { x: number; y: number; name: string }
export interface Geo { w: number; h: number; ins: Pin[]; outs: Pin[]; title?: string }
const PITCH = 20;

export function pinsFor(n: LNode, chips: Record<string, ChipDef>): { ins: string[]; outs: string[]; title?: string } | null {
  if (n.kind === 'IN' || n.kind === 'CLK') return { ins: [], outs: [''] };
  if (n.kind === 'OUT') return { ins: [''], outs: [] };
  if (n.kind === 'HEX') return { ins: ['1', '2', '4', '8'], outs: [] };
  if (n.kind === 'NOT' || n.kind === 'BUF') return { ins: [''], outs: [''] };
  if (MULTI.has(n.kind)) return { ins: Array.from({ length: n.n ?? 2 }, () => ''), outs: [''] };
  if (BUILTIN[n.kind]) { const d = BUILTIN[n.kind]; return { ins: d.ins, outs: d.outs, title: d.name }; }
  if (n.kind.startsWith('C:')) {
    const ch = chips[n.kind.slice(2)];
    if (!ch) return { ins: [], outs: [], title: 'missing chip' };
    const p = chipPins(ch);
    return { ins: p.ins, outs: p.outs, title: ch.name };
  }
  return null;
}

export function geo(n: LNode, chips: Record<string, ChipDef>): Geo {
  const p = pinsFor(n, chips) ?? { ins: [], outs: [] };
  const k = n.kind;
  if (k === 'IN' || k === 'CLK') return { w: 60, h: 32, ins: [], outs: [{ x: 60, y: 16, name: '' }] };
  if (k === 'OUT') return { w: 40, h: 32, ins: [{ x: 0, y: 16, name: '' }], outs: [] };
  if (k === 'HEX') return { w: 64, h: 96, ins: p.ins.map((name, i) => ({ x: 0, y: 18 + i * PITCH, name })), outs: [] };
  if (GATES.includes(k)) {
    const ni = p.ins.length;
    const h = Math.max(40, ni * PITCH);
    return { w: 72, h, ins: p.ins.map((name, i) => ({ x: 0, y: h / 2 + (i - (ni - 1) / 2) * PITCH, name })), outs: [{ x: 72, y: h / 2, name: '' }] };
  }
  // chip
  const rows = Math.max(p.ins.length, p.outs.length, 1);
  const h = 24 + rows * PITCH;
  const longest = Math.max(0, ...p.ins.map(s => s.length)) + Math.max(0, ...p.outs.map(s => s.length));
  const w = Math.max(96, (p.title?.length ?? 0) * 7.2 + 24, longest * 7 + 46);
  const col = (names: string[], x: number) => names.map((name, i) => ({ x, y: 24 + (rows - names.length) * PITCH / 2 + i * PITCH + PITCH / 2, name }));
  return { w, h, ins: col(p.ins, 0), outs: col(p.outs, w), title: p.title };
}

// ---------- 7-segment ----------
export const SEG: Record<number, string> = {
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc',
  8: 'abcdefg', 9: 'abcdfg', 10: 'abcefg', 11: 'cdefg', 12: 'adef', 13: 'bcdeg', 14: 'adefg', 15: 'aefg',
};

export const uid = () => Math.random().toString(36).slice(2, 9);
