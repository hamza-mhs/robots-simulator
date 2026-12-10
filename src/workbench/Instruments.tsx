// Sandbox instruments (spec 04): pin timeline (logic analyser), power budget, netlist export.
import { useState } from 'react';
import { pinName } from '../engine/board';
import type { McuView } from '../engine/mcu';
import { buildNetlist, toSpice } from '../engine/netlist';
import type { Part } from '../engine/parts';
import type { SolveResult } from '../engine/solver';

/** Last `span` seconds of every output pin's level, from the runtime's exact transition log. */
export function PinTimeline({ mcu, span = 3 }: { mcu: McuView; span?: number }) {
  const pins = Object.keys(mcu.pins.mode).map(Number).filter(n => mcu.pins.mode[n] === 'out').sort((a, b) => a - b).slice(0, 8);
  if (!pins.length) return null;
  const t1 = mcu.t, t0 = t1 - span, W = 260, rowH = 22, X0 = 40;
  const x = (t: number) => X0 + ((t - t0) / span) * W;
  return (
    <figure className="pin-tl">
      <figcaption>Pin timeline <span className="muted">· last {span} s · exact transition times</span></figcaption>
      <svg viewBox={`0 0 ${X0 + W + 4} ${pins.length * rowH + 16}`} role="img" aria-label={`Output pins over the last ${span} seconds: ${pins.map(pinName).join(', ')}`}>
        {pins.map((n, r) => {
          const ev = (mcu.pinLog[n] ?? []).filter(e => e.t <= t1);
          const before = [...ev].reverse().find(e => e.t <= t0);
          let level = (before?.v ?? ev[0]?.v ?? mcu.pins.out[n] ?? 0) >= 128 ? 1 : 0;
          const y = (l: number) => r * rowH + (l ? 6 : 18);
          let d = `M${X0} ${y(level)}`;
          for (const e of ev.filter(e => e.t > t0)) { const l = e.v >= 128 ? 1 : 0; d += ` H${x(e.t).toFixed(1)}`; if (l !== level) d += ` V${y(l)}`; level = l; }
          d += ` H${X0 + W}`;
          const pwm = (mcu.pins.out[n] ?? 0) > 0 && (mcu.pins.out[n] ?? 0) < 255;
          return (
            <g key={n}>
              <text x={0} y={r * rowH + 15} className="pin-tl-name">{pinName(n)}</text>
              <path d={d} className={'pin-tl-wave' + (pwm ? ' pwm' : '')} />
              {pwm && <text x={X0 + W} y={r * rowH + 15} textAnchor="end" className="pin-tl-note">PWM {Math.round((mcu.pins.out[n] / 255) * 100)} %</text>}
            </g>
          );
        })}
        <text x={X0} y={pins.length * rowH + 12} className="pin-tl-note">−{span} s</text>
        <text x={X0 + W} y={pins.length * rowH + 12} textAnchor="end" className="pin-tl-note">now</text>
      </svg>
    </figure>
  );
}

/** Where the power goes: each battery, the Uno's USB supply, and the hungriest pin. */
export function PowerBudget({ parts, res }: { parts: Part[]; res: SolveResult | null }) {
  if (!res) return null;
  const rows: { label: string; value: string; frac?: number; warn?: string }[] = [];
  for (const b of parts.filter(p => p.kind === 'battery')) {
    const r = res.parts[b.id]; if (!r) continue;
    const i = Math.abs(r.i), v = +b.props.volts;
    rows.push({ label: `Battery ${v} V`, value: `${(i * 1000).toFixed(i < 0.01 ? 2 : 1)} mA · ${(i * v * 1000).toFixed(0)} mW` });
  }
  const m = res.mcu;
  if (m) {
    rows.push({ label: 'Uno USB supply', value: `${(m.supplyI * 1000).toFixed(0)} of ~500 mA`, frac: m.supplyI / 0.5, warn: !m.powered ? 'polyfuse tripped' : m.supplyI > 0.4 ? 'close to the limit' : undefined });
    const worst = Object.entries(m.pinI).map(([k, i]) => [+k, Math.abs(i)] as const).sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] > 1e-4) rows.push({ label: `Busiest pin (${pinName(worst[0])})`, value: `${(worst[1] * 1000).toFixed(1)} of 20 mA`, frac: worst[1] / 0.02, warn: worst[1] > 0.04 ? 'over the 40 mA absolute max' : worst[1] > 0.02 ? 'over the 20 mA recommended' : undefined });
  }
  if (!rows.length) return null;
  return (
    <div className="panel power">
      <h4>Power budget</h4>
      <ul>
        {rows.map(r => (
          <li key={r.label} className={r.warn ? 'warn' : ''}>
            <span>{r.label}</span><b>{r.value}</b>
            {r.frac !== undefined && <span className="pw-bar" aria-hidden><i style={{ width: Math.min(100, r.frac * 100) + '%' }} /></span>}
            {r.warn && <em>{r.warn}</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function download(name: string, text: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function ExportMenu({ parts }: { parts: Part[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="exp-menu">
      <button className="ghost" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(o => !o)}>Export ▾</button>
      {open && (
        <div className="exp-pop" role="menu" onMouseLeave={() => setOpen(false)}>
          <button role="menuitem" onClick={() => { download('circuitlab-netlist.json', JSON.stringify(buildNetlist(parts), null, 2), 'application/json'); setOpen(false); }}>Netlist (JSON)</button>
          <button role="menuitem" onClick={() => { download('circuitlab-board.cir', toSpice(buildNetlist(parts)), 'text/plain'); setOpen(false); }}>SPICE text (.cir)</button>
        </div>
      )}
    </div>
  );
}
