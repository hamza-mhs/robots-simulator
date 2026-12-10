import { useMemo, useState } from 'react';
import { Card } from './Calc';
import { widgetBus } from '../ui/widgetBus';

// ───────────────────────── binary ─────────────────────────
export function BinaryWidget() {
  const [bits, setBits] = useState([0, 0, 1, 0, 1, 0, 1, 0]); // MSB first
  const v = bits.reduce((s, b) => s * 2 + b, 0);
  const set = (n: number) => setBits(Array.from({ length: 8 }, (_, i) => (n >> (7 - i)) & 1));
  return (
    <Card title="One byte = 8 switches" foot="Each bit is worth twice the bit to its right. 8 bits give 2⁸ = 256 values (0–255): exactly the range of analogWrite().">
      <div className="bits">
        {bits.map((b, i) => (
          <button key={i} className={'bit' + (b ? ' on' : '')} onClick={() => setBits(x => x.map((y, j) => (j === i ? 1 - y : y)))}>
            <span className="bit-led" />
            <b>{b}</b>
            <small>{2 ** (7 - i)}</small>
          </button>
        ))}
      </div>
      <div className="w-stats">
        <div className="w-stat"><span>Decimal</span><b>{v}</b></div>
        <div className="w-stat"><span>Hex</span><b>0x{v.toString(16).toUpperCase().padStart(2, '0')}</b></div>
        <div className="w-stat"><span>Sum</span><b>{bits.map((b, i) => (b ? 2 ** (7 - i) : 0)).filter(Boolean).join(' + ') || '0'}</b></div>
      </div>
      <div className="seg w-seg">
        <button onClick={() => set((v + 1) & 255)}>+1</button>
        <button onClick={() => set((v - 1) & 255)}>−1</button>
        <button onClick={() => set((v << 1) & 255)}>shift left (×2)</button>
        <button onClick={() => set(v >> 1)}>shift right (÷2)</button>
        <button onClick={() => set(0)}>clear</button>
      </div>
      {v === 255 && <p className="w-warn">Add 1 now and it wraps to 0: there's no 9th bit to carry into. That's integer overflow, the same thing that happens to a byte variable in C.</p>}
    </Card>
  );
}

// ───────────────────────── gate symbols ─────────────────────────
type GT = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR' | 'BUF';
export const GATE_FN: Record<GT, (a: boolean[]) => boolean> = {
  AND: a => a.every(Boolean), OR: a => a.some(Boolean), NOT: a => !a[0], BUF: a => a[0],
  NAND: a => !a.every(Boolean), NOR: a => !a.some(Boolean), XOR: a => a.filter(Boolean).length % 2 === 1, XNOR: a => a.filter(Boolean).length % 2 === 0,
};
function GateShape({ t, x, y, on, s = 1 }: { t: GT; x: number; y: number; on: boolean; s?: number }) {
  const cls = 'g-body' + (on ? ' on' : '');
  const bubble = t === 'NAND' || t === 'NOR' || t === 'NOT' || t === 'XNOR';
  const base = t.replace(/^N(?!OT)/, '').replace('XN', 'X') as string;
  let d = '';
  if (base === 'AND') d = 'M -18 -16 H 0 A 16 16 0 0 1 0 16 H -18 Z';
  else if (base === 'OR' || base === 'XOR' || base === 'XNOR') d = 'M -20 -16 Q -8 0 -20 16 Q 6 16 18 0 Q 6 -16 -20 -16 Z';
  else d = 'M -16 -14 L 12 0 L -16 14 Z';
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {(t === 'XOR' || t === 'XNOR') && <path d="M -26 -16 Q -14 0 -26 16" className="g-line" />}
      <path d={d} className={cls} />
      {bubble && <circle cx={base === 'AND' ? 20 : base === 'BUF' || t === 'NOT' ? 16 : 22} cy={0} r={4} className={cls} />}
      <text y={4} className="g-txt">{t === 'BUF' ? '' : t}</text>
    </g>
  );
}

export function GatesWidget() {
  const [t, setT] = useState<GT>('AND');
  const [a, setA] = useState(false), [b, setB] = useState(false);
  const one = t === 'NOT' || t === 'BUF';
  const out = GATE_FN[t](one ? [a] : [a, b]);
  const rows = one ? [[false], [true]] : [[false, false], [false, true], [true, false], [true, true]];
  const expr: Record<GT, string> = { AND: 'Y = A · B', OR: 'Y = A + B', NOT: 'Y = Ā', BUF: 'Y = A', NAND: 'Y = ¬(A · B)', NOR: 'Y = ¬(A + B)', XOR: 'Y = A ⊕ B', XNOR: 'Y = ¬(A ⊕ B)' };
  const say: Record<GT, string> = {
    AND: 'HIGH only when ALL inputs are HIGH. "Both switches must be on."',
    OR: 'HIGH when ANY input is HIGH. "Either door open → light on."',
    NOT: 'Flips the input. Also called an inverter.',
    BUF: 'Copies the input. Used to strengthen a weak signal.',
    NAND: 'AND, then NOT. Every other gate can be built from NANDs alone, so chips are mostly NAND/NOR inside.',
    NOR: 'OR, then NOT. Also "universal": the Apollo Guidance Computer was built entirely from NOR gates.',
    XOR: 'HIGH when the inputs DIFFER. The "sum" bit of binary addition, and the two-way staircase light switch.',
    XNOR: 'HIGH when the inputs are EQUAL: a 1-bit "are these the same?" comparator.',
  };
  widgetBus.gates = { t, a, b, out };
  return (
    <Card title="Logic gate explorer" foot="On a real chip, 1 = HIGH ≈ VCC and 0 = LOW ≈ 0 V. Click the inputs.">
      <div className="seg w-seg">{(['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR'] as GT[]).map(g => <button key={g} className={t === g ? 'on' : ''} onClick={() => setT(g)}>{g}</button>)}</div>
      <svg viewBox="0 0 320 120" className="w-svg logic">
        <g className="clickable" onClick={() => setA(x => !x)}><rect x={14} y={one ? 46 : 26} width={44} height={26} rx={6} className={'g-in' + (a ? ' on' : '')} /><text x={36} y={one ? 63 : 43} className="g-txt">A = {+a}</text></g>
        {!one && <g className="clickable" onClick={() => setB(x => !x)}><rect x={14} y={70} width={44} height={26} rx={6} className={'g-in' + (b ? ' on' : '')} /><text x={36} y={87} className="g-txt">B = {+b}</text></g>}
        <path d={`M 58 ${one ? 59 : 39} C 100 ${one ? 59 : 39} 100 ${one ? 59 : 52} 138 ${one ? 59 : 52}`} className={'g-wire' + (a ? ' on' : '')} />
        {!one && <path d="M 58 83 C 100 83 100 66 138 66" className={'g-wire' + (b ? ' on' : '')} />}
        <GateShape t={t} x={160} y={59} on={out} s={1.3} />
        <path d="M 192 59 H 250" className={'g-wire' + (out ? ' on' : '')} />
        <circle cx={268} cy={59} r={14} className={'g-led' + (out ? ' on' : '')} />
        <text x={268} y={95} className="g-txt">Y = {+out}</text>
      </svg>
      <div className="logic-row">
        <table className="tt">
          <thead><tr><th>A</th>{!one && <th>B</th>}<th>Y</th></tr></thead>
          <tbody>{rows.map((r, i) => { const y = GATE_FN[t](r); const cur = r[0] === a && (one || r[1] === b); return <tr key={i} className={cur ? 'cur' : ''}>{r.map((v, j) => <td key={j}>{+v}</td>)}<td className={y ? 'one' : ''}>{+y}</td></tr>; })}</tbody>
        </table>
        <div className="logic-say"><code>{expr[t]}</code><p>{say[t]}</p></div>
      </div>
    </Card>
  );
}

// ───────────────────────── gate-level circuits ─────────────────────────
interface CGate { id: string; t: GT; x: number; y: number; in: string[] }
interface Circ { title: string; note: string; inputs: { id: string; label: string; y: number; momentary?: boolean; def?: boolean }[]; gates: CGate[]; outputs: { id: string; label: string; src: string; y: number }[]; seq?: boolean }

const CIRCUITS: Record<string, Circ> = {
  half: {
    title: 'Half adder', note: 'Adds two bits: S (sum) = A XOR B, C (carry) = A AND B. 1 + 1 = 10 in binary: sum 0, carry 1.',
    inputs: [{ id: 'A', label: 'A', y: 50 }, { id: 'B', label: 'B', y: 120 }],
    gates: [{ id: 'x', t: 'XOR', x: 170, y: 60, in: ['A', 'B'] }, { id: 'c', t: 'AND', x: 170, y: 140, in: ['A', 'B'] }],
    outputs: [{ id: 'S', label: 'S (sum)', src: 'x', y: 60 }, { id: 'C', label: 'C (carry)', src: 'c', y: 140 }],
  },
  full: {
    title: 'Full adder', note: 'Two half adders plus an OR: adds A + B + carry-in. Chain 8 of these and you have the adder inside an 8-bit CPU\'s ALU.',
    inputs: [{ id: 'A', label: 'A', y: 40 }, { id: 'B', label: 'B', y: 80 }, { id: 'Ci', label: 'Cin', y: 150 }],
    gates: [{ id: 'x1', t: 'XOR', x: 130, y: 55, in: ['A', 'B'] }, { id: 'x2', t: 'XOR', x: 250, y: 70, in: ['x1', 'Ci'] }, { id: 'a1', t: 'AND', x: 130, y: 125, in: ['A', 'B'] },
      { id: 'a2', t: 'AND', x: 250, y: 150, in: ['x1', 'Ci'] }, { id: 'o', t: 'OR', x: 340, y: 140, in: ['a1', 'a2'] }],
    outputs: [{ id: 'S', label: 'Sum', src: 'x2', y: 70 }, { id: 'Co', label: 'Cout', src: 'o', y: 140 }],
  },
  mux: {
    title: '2-to-1 multiplexer', note: 'S chooses which input reaches Y: Y = (A AND NOT S) OR (B AND S). Multiplexers are how a CPU picks which register feeds the ALU.',
    inputs: [{ id: 'A', label: 'A', y: 40 }, { id: 'B', label: 'B', y: 100 }, { id: 'S', label: 'Select', y: 160 }],
    gates: [{ id: 'n', t: 'NOT', x: 110, y: 160, in: ['S'] }, { id: 'a1', t: 'AND', x: 210, y: 55, in: ['A', 'n'] }, { id: 'a2', t: 'AND', x: 210, y: 125, in: ['B', 'S'] }, { id: 'o', t: 'OR', x: 310, y: 90, in: ['a1', 'a2'] }],
    outputs: [{ id: 'Y', label: 'Y', src: 'o', y: 90 }],
  },
  sr: {
    title: 'SR latch (2 NAND gates)', seq: true,
    note: 'Inputs are active-LOW buttons (normally 1). Press S̅ → Q = 1, and it STAYS 1 after you let go: the two gates hold each other in place. Press R̅ → Q = 0. This feedback loop is one bit of memory.',
    inputs: [{ id: 'S', label: 'S̅ (set)', y: 50, momentary: true, def: true }, { id: 'R', label: 'R̅ (reset)', y: 150, momentary: true, def: true }],
    gates: [{ id: 'q', t: 'NAND', x: 220, y: 60, in: ['S', 'qn'] }, { id: 'qn', t: 'NAND', x: 220, y: 140, in: ['R', 'q'] }],
    outputs: [{ id: 'Q', label: 'Q', src: 'q', y: 60 }, { id: 'Qn', label: 'Q̅', src: 'qn', y: 140 }],
  },
  dlatch: {
    title: 'Gated D latch', seq: true,
    note: 'While EN = 1, Q follows D ("transparent"). When EN drops to 0, Q freezes at its last value. Registers are rows of these.',
    inputs: [{ id: 'D', label: 'D (data)', y: 50 }, { id: 'E', label: 'EN', y: 150 }],
    gates: [{ id: 'nd', t: 'NOT', x: 100, y: 120, in: ['D'] }, { id: 's', t: 'NAND', x: 180, y: 60, in: ['D', 'E'] }, { id: 'r', t: 'NAND', x: 180, y: 140, in: ['nd', 'E'] },
      { id: 'q', t: 'NAND', x: 290, y: 65, in: ['s', 'qn'] }, { id: 'qn', t: 'NAND', x: 290, y: 135, in: ['r', 'q'] }],
    outputs: [{ id: 'Q', label: 'Q', src: 'q', y: 65 }],
  },
  dff: {
    title: 'D flip-flop (edge-triggered)', seq: true,
    note: 'Two D latches back to back, enabled on opposite clock levels. Q changes only at the instant CLK goes 0 → 1, copying D. Every counter, shift register and CPU register is built from these, ticking on a shared clock.',
    inputs: [{ id: 'D', label: 'D', y: 45 }, { id: 'C', label: 'CLK', y: 160 }],
    gates: [{ id: 'nc', t: 'NOT', x: 80, y: 160, in: ['C'] }, { id: 'nd', t: 'NOT', x: 80, y: 95, in: ['D'] },
      { id: 'ms', t: 'NAND', x: 150, y: 50, in: ['D', 'nc'] }, { id: 'mr', t: 'NAND', x: 150, y: 110, in: ['nd', 'nc'] },
      { id: 'mq', t: 'NAND', x: 220, y: 55, in: ['ms', 'mqn'] }, { id: 'mqn', t: 'NAND', x: 220, y: 105, in: ['mr', 'mq'] },
      { id: 'ss', t: 'NAND', x: 300, y: 60, in: ['mq', 'C'] }, { id: 'sr', t: 'NAND', x: 300, y: 125, in: ['mqn', 'C'] },
      { id: 'q', t: 'NAND', x: 370, y: 65, in: ['ss', 'qn'] }, { id: 'qn', t: 'NAND', x: 370, y: 125, in: ['sr', 'q'] }],
    outputs: [{ id: 'Q', label: 'Q', src: 'q', y: 65 }],
  },
};

function evaluate(c: Circ, inputs: Record<string, boolean>, prev: Record<string, boolean>) {
  const v: Record<string, boolean> = { ...prev, ...inputs };
  for (let k = 0; k < 40; k++) {
    let changed = false;
    for (const g of c.gates) {
      const y = GATE_FN[g.t](g.in.map(n => !!v[n]));
      if (v[g.id] !== y) { v[g.id] = y; changed = true; }
    }
    if (!changed) break;
  }
  return v;
}

export function LogicCircuitsWidget({ initial = 'half' }: { initial?: string }) {
  const [key, setKey] = useState(initial);
  const c = CIRCUITS[key];
  const [ins, setIns] = useState<Record<string, boolean>>(() => Object.fromEntries(c.inputs.map(i => [i.id, !!i.def])));
  const [state, setState] = useState<Record<string, boolean>>(() => ({ qn: true }));
  const vals = useMemo(() => evaluate(c, ins, state), [c, ins, state]);
  const pick = (k: string) => {
    const n = CIRCUITS[k];
    setKey(k); setIns(Object.fromEntries(n.inputs.map(i => [i.id, !!i.def]))); setState({ qn: true, mqn: true });
  };
  const setIn = (id: string, v: boolean) => { const ni = { ...ins, [id]: v }; setState(evaluate(c, ni, vals)); setIns(ni); };
  widgetBus.logic = { circuit: key, ins, out: Object.fromEntries(c.outputs.map(o => [o.id, !!vals[o.src]])) };
  const pos: Record<string, [number, number]> = {};
  c.inputs.forEach(i => (pos[i.id] = [56, i.y]));
  c.gates.forEach(g => (pos[g.id] = [g.x + 22, g.y]));
  const W = Math.max(...c.gates.map(g => g.x)) + 140;
  return (
    <Card title="Gate-level circuits" foot={c.note}>
      <div className="seg w-seg">{Object.entries(CIRCUITS).map(([k, v]) => <button key={k} className={k === key ? 'on' : ''} onClick={() => pick(k)}>{v.title}</button>)}</div>
      <svg viewBox={`0 0 ${W} 200`} className="w-svg logic">
        {c.gates.map(g => g.in.map((src, j) => {
          const [sx, sy] = pos[src];
          const ty = g.y + (g.in.length === 1 ? 0 : j === 0 ? -8 : 8);
          const tx = g.x - 18;
          const mx = (sx + tx) / 2;
          return <path key={g.id + j} d={`M ${sx} ${sy} C ${mx} ${sy} ${mx} ${ty} ${tx} ${ty}`} className={'g-wire' + (vals[src] ? ' on' : '')} />;
        }))}
        {c.outputs.map(o => { const [sx, sy] = pos[o.src]; return <path key={o.id} d={`M ${sx} ${sy} H ${W - 60}`} className={'g-wire' + (vals[o.src] ? ' on' : '')} />; })}
        {c.gates.map(g => <GateShape key={g.id} t={g.t} x={g.x} y={g.y} on={!!vals[g.id]} />)}
        {c.inputs.map(i => (
          <g key={i.id} className="clickable"
            onClick={() => { if (!i.momentary) setIn(i.id, !ins[i.id]); }}
            onPointerDown={() => { if (i.momentary) setIn(i.id, false); }}
            onPointerUp={() => { if (i.momentary) setIn(i.id, true); }}
            onPointerLeave={() => { if (i.momentary && !ins[i.id]) setIn(i.id, true); }}>
            <rect x={4} y={i.y - 13} width={52} height={26} rx={6} className={'g-in' + (ins[i.id] ? ' on' : '')} />
            <text x={30} y={i.y + 4} className="g-txt">{i.label.split(' ')[0]} {+!!ins[i.id]}</text>
          </g>
        ))}
        {c.outputs.map(o => (
          <g key={o.id}>
            <circle cx={W - 46} cy={o.y} r={12} className={'g-led' + (vals[o.src] ? ' on' : '')} />
            <text x={W - 28} y={o.y + 4} className="g-txt" textAnchor="start">{o.label} = {+!!vals[o.src]}</text>
          </g>
        ))}
      </svg>
      {c.seq && <p className="muted small">{c.inputs.some(i => i.momentary) ? 'These inputs are buttons: press and hold, then release.' : 'Toggle the inputs and watch which changes affect Q, and which are ignored.'}</p>}
    </Card>
  );
}
