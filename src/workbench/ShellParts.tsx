// Pieces of the workspace shell around the bench: the input toggles above the board, the live truth
// table for logic circuits, and the gate symbol that mirrors the chip on the board.
import { useState } from 'react';
import { CHIPS, type Part } from '../engine/parts';
import { ioName, ioParts, ledOn } from './io';
import type { SolveResult } from '../engine/solver';

export function InputsStrip({ parts, res, pressed, toggle, press }: {
  parts: Part[]; res: SolveResult | null; pressed: Set<string>;
  toggle: (id: string) => void; press: (id: string, down: boolean) => void;
}) {
  const { ins, outs } = ioParts(parts);
  if (!ins.length && !outs.length) return null;
  return (
    <div className="io-strip" role="group" aria-label="Inputs and outputs">
      {ins.map((p, i) => {
        const name = ioName(p, i);
        const on = p.kind === 'switch' ? +p.props.closed === 1 : pressed.has(p.id);
        return p.kind === 'switch'
          ? <button key={p.id} className={'io-in' + (on ? ' on' : '')} role="switch" aria-checked={on} onClick={() => toggle(p.id)}>
              <span className="io-name">{name} = {on ? 1 : 0}</span><span className="io-toggle" aria-hidden><span /></span>
            </button>
          : <button key={p.id} className={'io-in btn' + (on ? ' on' : '')} aria-pressed={on}
              onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); press(p.id, true); }}
              onPointerUp={() => press(p.id, false)} onPointerCancel={() => press(p.id, false)}
              onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(p.id, true); } }}
              onKeyUp={() => press(p.id, false)}>
              <span className="io-name">{name}</span><span className="io-hold">{on ? 'held' : 'hold'}</span>
            </button>;
      })}
      {ins.length > 0 && outs.length > 0 && <span className="io-sep" aria-hidden />}
      {outs.map((p, i) => {
        const on = ledOn(res, p.id);
        return <div key={p.id} className={'io-out' + (on ? ' on' : '')} aria-live="polite"><span className="io-dot" />{ioName(p, i)} = {on ? 1 : 0}</div>;
      })}
    </div>
  );
}

/** Truth table that fills in as the learner tries each input combination on the real circuit. */
export function TruthTable({ parts, res }: { parts: Part[]; res: SolveResult | null }) {
  const { ins: all, outs } = ioParts(parts);
  const ins = all.filter(p => p.kind === 'switch').slice(0, 3);
  const [seen] = useState(() => new Map<string, string>()); // rows observed so far on this circuit
  const key = ins.map(p => (+p.props.closed ? '1' : '0')).join('');
  const out = outs.map(p => (ledOn(res, p.id) ? '1' : '0')).join('');
  if (res?.powered && ins.length) seen.set(key, out);
  if (!ins.length) return <p className="muted small ttab-empty">This circuit has no input switches to tabulate.</p>;
  if (!outs.length) return (
    <div className="ttab-wrap">
      <table className="ttab"><thead><tr>{ins.map((p, i) => <th key={p.id}>{ioName(p, i)}</th>)}<th className="ttab-out">Y</th></tr></thead>
        <tbody>{Array.from({ length: 1 << ins.length }, (_, r) => r.toString(2).padStart(ins.length, '0')).map(r => <tr key={r} className={r === key ? 'cur' : ''}>{r.split('').map((b, i) => <td key={i}>{b}</td>)}<td className="ttab-out"><span className="muted">–</span></td></tr>)}</tbody></table>
      <p className="muted small ttab-side">The output column fills in once an LED shows the chip's output. Finish the wiring steps, then flip the inputs.</p>
    </div>
  );
  const rows = Array.from({ length: 1 << ins.length }, (_, r) => r.toString(2).padStart(ins.length, '0'));
  const chip = parts.filter(p => p.kind === 'ic');
  const tried = rows.filter(r => seen.has(r)).length;
  return (
    <div className="ttab-wrap">
      <table className="ttab">
        <thead><tr>{ins.map((p, i) => <th key={p.id}>{ioName(p, i)}</th>)}{outs.map((p, i) => <th key={p.id} className="ttab-out">{ioName(p, i)}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => {
            const o = seen.get(r);
            return (
              <tr key={r} className={r === key ? 'cur' : ''}>
                {r.split('').map((b, i) => <td key={i}>{b}</td>)}
                {outs.map((p, i) => <td key={p.id} className="ttab-out">{o ? o[i] : <span className="muted">?</span>}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="ttab-side">
        {chip.length === 1 && ins.length >= 1 && outs.length === 1 && <GateSymbol sym={CHIPS[String(chip[0].props.chip)]?.sym ?? 'AND'} ins={ins.map(p => +p.props.closed)} out={ledOn(res, outs[0].id) ? 1 : 0} names={ins.map((p, i) => ioName(p, i))} outName={ioName(outs[0], 0)} />}
        <p className="muted small">{tried < rows.length ? `${tried} of ${rows.length} rows tried. Flip the inputs to fill in the rest.` : 'Every row tried: this is the gate\'s truth table, measured on your circuit.'}</p>
      </div>
    </div>
  );
}

/** IEC-style distinctive gate shapes, drawn with the live input and output values. */
export function GateSymbol({ sym, ins, out, names, outName }: { sym: string; ins: number[]; out: number; names: string[]; outName: string }) {
  const W = 220, H = 110, x0 = 70, x1 = 150, cy = H / 2;
  const inv = sym === 'NAND' || sym === 'NOR' || sym === 'NOT' || sym === 'XNOR';
  const base = sym.replace(/^N(?!OT)/, '').replace('XNOR', 'XOR');
  const body = base === 'AND' ? `M${x0} 20 H${x0 + 40} A35 35 0 0 1 ${x0 + 40} 90 H${x0} Z`
    : base === 'OR' || base === 'XOR' ? `M${x0} 20 Q${x0 + 60} 20 ${x1} ${cy} Q${x0 + 60} 90 ${x0} 90 Q${x0 + 22} ${cy} ${x0} 20 Z`
    : `M${x0} 22 L${x1 - 10} ${cy} L${x0} 88 Z`;
  const ys = ins.length === 1 ? [cy] : ins.map((_, i) => 36 + i * (38 / Math.max(1, ins.length - 1)));
  const tip = inv ? x1 + 10 : x1;
  const col = (v: number) => (v ? 'var(--ok)' : 'var(--ink3)');
  return (
    <svg className="gate-sym" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${sym} gate: output ${out}`}>
      {ys.map((y, i) => <g key={i}><line x1={18} y1={y} x2={x0 + (base === 'OR' || base === 'XOR' ? 10 : 0)} y2={y} stroke={col(ins[i])} strokeWidth={2.5} /><text x={4} y={y + 4} className="gs-t">{names[i]} = {ins[i]}</text></g>)}
      {base === 'XOR' && <path d={`M${x0 - 9} 20 Q${x0 + 13} ${cy} ${x0 - 9} 90`} fill="none" stroke="var(--ink2)" strokeWidth={2} />}
      <path d={body} fill="var(--panel2)" stroke="var(--ink2)" strokeWidth={2} />
      {inv && <circle cx={x1 + 4} cy={cy} r={5} fill="var(--panel2)" stroke="var(--ink2)" strokeWidth={2} />}
      <line x1={tip} y1={cy} x2={W - 50} y2={cy} stroke={col(out)} strokeWidth={2.5} />
      <text x={W - 46} y={cy + 4} className="gs-t">{outName} = {out}</text>
      <text x={(x0 + x1) / 2 - 4} y={cy + 4} className="gs-l">{sym}</text>
    </svg>
  );
}
