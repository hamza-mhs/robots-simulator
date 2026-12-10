// Schematic drawing kit for guided labs. Two-terminal symbols are drawn between two points (any
// axis-aligned direction); every scene shares one stroke style so labs look like one family.
import type { ReactNode } from 'react';

type Pt = [number, number];
const L = 40; // symbol body length

/** Draw a two-terminal symbol between a and b: leads to the centre, body in local +x coordinates. */
function Two({ a, b, children, label, labelSide = 1 }: { a: Pt; b: Pt; children: ReactNode; label?: ReactNode; labelSide?: 1 | -1 }) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const half = Math.max(0, (len - L) / 2);
  const vertical = Math.abs(dy) > Math.abs(dx);
  return (
    <g>
      <g transform={`translate(${mx} ${my}) rotate(${ang})`}>
        <path className="k-wire" d={`M${-len / 2} 0 H${-len / 2 + half} M${len / 2 - half} 0 H${len / 2}`} />
        {children}
      </g>
      {label !== undefined && (
        <text className="k-lbl" x={vertical ? mx + 18 * labelSide : mx} y={vertical ? my + 4 : my - 16 * labelSide + (labelSide < 0 ? 8 : 0)} textAnchor={vertical ? (labelSide > 0 ? 'start' : 'end') : 'middle'}>{label}</text>
      )}
    </g>
  );
}

export const Wire = ({ d, dim }: { d: string; dim?: boolean }) => <path className={'k-wire' + (dim ? ' dim' : '')} d={d} />;
export const Dot = ({ at }: { at: Pt }) => <circle className="k-dot" cx={at[0]} cy={at[1]} r={2.6} />;

export const Resistor = ({ a, b, label, hot, side }: { a: Pt; b: Pt; label?: ReactNode; hot?: number; side?: 1 | -1 }) => (
  <Two a={a} b={b} label={label} labelSide={side}>
    {hot ? <rect x={-22} y={-11} width={44} height={22} rx={6} className="k-heat" opacity={Math.min(1, hot)} /> : null}
    <path className="k-part" d="M-20 0 l3 -7 l6 14 l6 -14 l6 14 l6 -14 l6 14 l4 -7" />
  </Two>
);

export const Led = ({ a, b, color = '#5fd27a', bright = 0, label, side, dead }: { a: Pt; b: Pt; color?: string; bright?: number; label?: ReactNode; side?: 1 | -1; dead?: boolean }) => (
  <Two a={a} b={b} label={label} labelSide={side}>
    <circle r={22} fill={color} opacity={Math.min(1, bright) * 0.5} className="k-glow" />
    <path className="k-part" d="M-9 -11 V11 L9 0 Z" fill={bright > 0.02 ? color : 'none'} />
    <path className="k-part" d="M9 -11 V11 M-20 0 H-9 M9 0 H20" />
    <path className="k-part thin" d="M2 -14 l7 -8 m-3 0 h3 v3 M9 -12 l7 -8 m-3 0 h3 v3" opacity={bright > 0.02 ? 1 : 0.3} />
    {dead && <path className="k-bad" d="M-12 -12 L12 12 M12 -12 L-12 12" />}
  </Two>
);

export const Diode = ({ a, b, label, side }: { a: Pt; b: Pt; label?: ReactNode; side?: 1 | -1 }) => (
  <Two a={a} b={b} label={label} labelSide={side}>
    <path className="k-part" d="M-9 -10 V10 L9 0 Z M9 -10 V10 M-20 0 H-9 M9 0 H20" />
  </Two>
);

export const Switch = ({ a, b, closed, label, side }: { a: Pt; b: Pt; closed: boolean; label?: ReactNode; side?: 1 | -1 }) => (
  <Two a={a} b={b} label={label} labelSide={side}>
    <path className="k-wire" d="M-20 0 H-12 M12 0 H20" />
    <circle cx={-12} cy={0} r={2.5} className="k-dot" /><circle cx={12} cy={0} r={2.5} className="k-dot" />
    <path className="k-part" d={closed ? 'M-12 0 L12 -1' : 'M-12 0 L10 -13'} style={{ transition: 'd .2s' }} />
  </Two>
);

export const Cap = ({ a, b, label, side, dead }: { a: Pt; b: Pt; label?: ReactNode; side?: 1 | -1; dead?: boolean }) => (
  <Two a={a} b={b} label={label} labelSide={side}>
    <path className="k-part" d="M-20 0 H-4 M-4 -12 V12 M4 -12 Q8 0 4 12 M4 0 H20" />
    <text className="k-pm" x={-12} y={-8} textAnchor="middle">+</text>
    {dead && <path className="k-bad" d="M-12 -12 L12 12 M12 -12 L-12 12" />}
  </Two>
);

export const Ldr = ({ a, b, label, side }: { a: Pt; b: Pt; label?: ReactNode; side?: 1 | -1 }) => (
  <Two a={a} b={b} label={label} labelSide={side}>
    <rect x={-16} y={-8} width={32} height={16} rx={3} className="k-part" />
    <path className="k-part thin" d="M-10 0 l4 -4 l4 8 l4 -8 l4 8 l4 -4" />
    <path className="k-part thin" d="M-14 -22 l7 8 m-3 0 h3 v-3 M-4 -24 l7 8 m-3 0 h3 v-3" />
  </Two>
);

export function Battery({ at, v, flipped, label = true }: { at: Pt; v: number; flipped?: boolean; label?: boolean }) {
  // vertical cell centred at `at`, + on top unless flipped
  const [x, y] = at;
  return (
    <g>
      <g transform={`translate(${x} ${y}) ${flipped ? 'rotate(180)' : ''}`}>
        <path className="k-part" d="M-14 -6 H14 M-8 2 H8 M-14 10 H14 M-8 18 H8" transform="translate(0 -6)" />
        <text className="k-pm" x={20} y={-10}>+</text>
      </g>
      {label && <text className="k-v" x={x - 22} y={y + 4} textAnchor="end">{v} V</text>}
    </g>
  );
}

export function Npn({ at, label }: { at: Pt; label?: string }) {
  // base enters from the left at `at`; collector up, emitter down (relative to at + [24, 0])
  const [x, y] = at;
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx={20} cy={0} r={17} className="k-part thin" />
      <path className="k-part" d="M0 0 H12 M12 -10 V10 M12 -5 L28 -18 V-30 M12 5 L28 18 V30" />
      <path className="k-part" d="M22 13 L28 18 L21 19" />
      {label && <text className="k-lbl" x={42} y={4}>{label}</text>}
    </g>
  );
}

export function Motor({ at, spin = 0 }: { at: Pt; spin?: number }) {
  const [x, y] = at;
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={15} className="k-part" />
      <text className="k-lbl" textAnchor="middle" y={5}>M</text>
      {spin > 0.05 && <circle r={20} className="k-spin" style={{ animationDuration: Math.max(0.15, 1.2 / spin) + 's' }} />}
    </g>
  );
}

export const Gnd = ({ at }: { at: Pt }) => <path className="k-part" d={`M${at[0]} ${at[1]} v6 M${at[0] - 10} ${at[1] + 6} h20 M${at[0] - 6} ${at[1] + 10} h12 M${at[0] - 2} ${at[1] + 14} h4`} />;

/** A probe point the learner can pick. */
export function Tp({ at, label, on, onPick }: { at: Pt; label: string; on?: boolean; onPick?: () => void }) {
  return (
    <g className={'k-tp' + (on ? ' on' : '') + (onPick ? ' pick' : '')} onClick={onPick} role={onPick ? 'button' : undefined} aria-label={onPick ? `Probe ${label}` : undefined} aria-pressed={onPick ? !!on : undefined}
      tabIndex={onPick ? 0 : undefined} onKeyDown={onPick ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } } : undefined}>
      <circle cx={at[0]} cy={at[1]} r={onPick ? 11 : 5} className="k-tp-hit" />
      <circle cx={at[0]} cy={at[1]} r={4.5} className="k-tp-dot" />
      <text x={at[0]} y={at[1] - 10} textAnchor="middle" className="k-tp-lbl">{label}</text>
    </g>
  );
}

/** Moving dots along a closed path; speed grows with current. Explanatory, not electron speed (spec 04). */
export const Flow = ({ d, ma }: { d: string; ma: number }) =>
  ma > 0.05 ? <path className="k-flow" d={d} style={{ animationDuration: Math.max(0.5, Math.min(8, 24 / ma)) + 's' }} /> : null;

export function Scene({ label, children, h = 200 }: { label: string; children: ReactNode; h?: number }) {
  return (
    <figure className="lab-sch kit">
      <svg viewBox={`0 0 340 ${h}`} role="img" aria-label={label}>{children}</svg>
    </figure>
  );
}
