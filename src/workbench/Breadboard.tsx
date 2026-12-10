import { memo, type ReactNode } from 'react';
import { BOARD_X, COLS, PITCH, RAILS, ROWS, ROWY, UNO_BOT, UNO_BOX, UNO_TOP, UNO_XY, VIEW_H, VIEW_W, hole, holeXY, hx, stripOf, type Hole } from '../engine/board';
import { BAND_HEX, CHIPS, chipType, DRIVER_SPECS, LED_COLORS, SERVO_SPECS, colorBands, fmtOhm, type Part } from '../engine/parts';
import type { Damage, McuPins, Meter, SolveResult } from '../engine/solver';

export interface BoardProps {
  parts: Part[];
  res: SolveResult | null;
  damage: Record<string, Damage>;
  selected: string | null;
  hoverHole: Hole | null;
  pendingHole: Hole | null;
  placing: boolean; // a placement/probe tool is active: parts let clicks through to holes
  meter: Meter;
  pressed: Set<string>;
  phase: Record<string, number>;
  showFlow: boolean;
  t: number;
  onHole: (h: Hole) => void;
  onHover: (h: Hole | null) => void;
  onPartDown: (p: Part, e: React.PointerEvent) => void;
  onPartClick: (p: Part) => void;
  mcu?: { pins: McuPins; tx: boolean; running: boolean; error: boolean };
}

const PWM = new Set(['D3', 'D5', 'D6', 'D9', 'D10', 'D11']);
function Uno({ p, hoverStrip, onHole, onHover, damage, mcu, powered, onClick, selected }: {
  p: Part; hoverStrip: string | null; onHole: (h: Hole) => void; onHover: (h: Hole | null) => void;
  damage: Record<string, Damage>; mcu?: BoardProps['mcu']; powered: boolean; onClick: () => void; selected: boolean;
}) {
  void p;
  const { x, y, w, h } = UNO_BOX;
  const pinNo = (n: string) => (n.startsWith('D') ? +n.slice(1) : n.startsWith('A') ? 14 + +n.slice(1) : -1);
  const level = (n: string) => { const k = pinNo(n); return k >= 0 && mcu?.pins.mode[k] === 'out' ? (mcu.pins.out[k] ?? 0) : -1; };
  const header = (names: string[], top: boolean) => names.map(n => {
    if (!n) return null;
    const [hx0, hy] = UNO_XY[n];
    const hh = 'uno:' + n;
    const lit = hoverStrip !== null && stripOf(hh) === hoverStrip;
    const lv = level(n);
    const dead = damage['uno:' + n];
    const label = n.startsWith('GND') ? 'GND' : n.startsWith('D') ? (PWM.has(n) ? '~' : '') + n.slice(1) : n;
    return (
      <g key={n} className="hole" onPointerEnter={() => onHover(hh)} onClick={e => { e.stopPropagation(); onHole(hh); }}>
        <rect x={hx0 - 7} y={hy - 7} width={14} height={14} rx={2} fill="#151515" />
        <rect x={hx0 - 3.4} y={hy - 3.4} width={6.8} height={6.8} rx={1} className={lit ? 'hole-lit' : 'uno-pit'} />
        {lv > 0 && <circle cx={hx0} cy={hy} r={9} fill="none" stroke="#ffb347" strokeWidth={1.6} opacity={0.3 + 0.7 * lv / 255} />}
        {dead && <path d={`M ${hx0 - 6} ${hy - 6} l 12 12 M ${hx0 + 6} ${hy - 6} l -12 12`} stroke="#e2483d" strokeWidth={2} />}
        <text x={hx0} y={top ? hy + 19 : hy - 12} className="uno-lbl">{label}</text>
        <rect x={hx0 - 9} y={hy - 9} width={18} height={18} fill="transparent" />
      </g>
    );
  });
  const d13 = level('D13');
  return (
    <g className={'uno' + (selected ? ' selected' : '')}>
      <g onClick={onClick} className="clickable">
        <rect x={x} y={y} width={w} height={h} rx={10} className="uno-pcb" />
        <rect x={x - 22} y={y + 34} width={44} height={36} rx={3} fill="#b9bec4" stroke="#6b7177" />
        <rect x={x - 16} y={y + 112} width={36} height={40} rx={4} fill="#222" />
        <path d={`M ${x - 22} ${y + 52} C ${x - 60} ${y + 52} ${x - 70} ${y + 90} ${x - 110} ${y + 100}`} stroke="#3a3f45" strokeWidth={7} fill="none" />
        <text x={x - 70} y={y + 122} className="uno-usb">USB 5 V</text>
        <rect x={x + 150} y={y + 70} width={190} height={44} rx={3} fill="#1b1b1b" />
        {Array.from({ length: 14 }, (_, i) => <g key={i}><rect x={x + 156 + i * 13} y={y + 64} width={5} height={6} fill="#bbb" /><rect x={x + 156 + i * 13} y={y + 114} width={5} height={6} fill="#bbb" /></g>)}
        <text x={x + 245} y={y + 96} className="uno-chip">ATMEGA328P</text>
        <text x={x + 66} y={y + 152} className="uno-name">UNO</text>
        <text x={x + 66} y={y + 166} className="uno-sub">R3 · 16 MHz</text>
        <circle cx={x + 30} cy={y + 58} r={7} fill="#c7c7c7" stroke="#777" /><text x={x + 30} y={y + 76} className="uno-tiny">RESET</text>
        {[['L', d13 > 0 ? d13 / 255 : 0, '#ffb347', 50], ['TX', mcu?.tx ? 1 : 0, '#ffb347', 70], ['ON', powered ? 1 : 0, '#7dff8a', 90]].map(([lbl, on, c, dy]) => (
          <g key={lbl as string}>
            <rect x={x + 108} y={y + (dy as number) - 4} width={9} height={6} rx={1} fill={(on as number) > 0 ? (c as string) : '#5a4a2a'} opacity={0.35 + 0.65 * (on as number)} />
            {(on as number) > 0 && <circle cx={x + 112} cy={y + (dy as number) - 1} r={8} fill={c as string} opacity={0.18 * (on as number)} />}
            <text x={x + 122} y={y + (dy as number) + 1} className="uno-tiny" textAnchor="start">{lbl as string}</text>
          </g>
        ))}
        {mcu?.error && <text x={x + 245} y={y + 60} className="uno-err">sketch stopped: error</text>}
        {!mcu?.running && !mcu?.error && <text x={x + 245} y={y + 60} className="uno-tiny">no sketch running · press Upload</text>}
      </g>
      {header(UNO_TOP, true)}
      {header(UNO_BOT, false)}
      <text x={x + 40 + 7.5 * PITCH} y={y + 9} className="uno-tiny">DIGITAL (PWM ~)</text>
      <text x={x + 120 + 8.5 * PITCH} y={y + 142} className="uno-tiny">ANALOG IN</text>
      <text x={x + 120 + 1.5 * PITCH} y={y + 142} className="uno-tiny">POWER</text>
    </g>
  );
}

const HoleLayer = memo(function HoleLayer({ hoverStrip, pending, onHole, onHover }: {
  hoverStrip: string | null; pending: Hole | null; onHole: (h: Hole) => void; onHover: (h: Hole | null) => void;
}) {
  const out: ReactNode[] = [];
  for (const r of ROWS) {
    for (let c = 1; c <= COLS; c++) {
      const h = hole(r, c);
      const x = hx(c), y = ROWY[r];
      const lit = hoverStrip !== null && stripOf(h) === hoverStrip;
      out.push(
        <g key={h} onPointerEnter={() => onHover(h)} onClick={() => onHole(h)} className="hole">
          <rect x={x - 3.6} y={y - 3.6} width={7.2} height={7.2} rx={1.6} className={lit ? 'hole-lit' : 'hole-pit'} />
          <rect x={x - 9} y={y - 9} width={18} height={18} fill="transparent" />
          {pending === h && <circle cx={x} cy={y} r={8} className="pending-ring" />}
        </g>,
      );
    }
  }
  return <g onPointerLeave={() => onHover(null)}>{out}</g>;
});

function BoardBody() {
  const w = COLS * PITCH + 20;
  const x0 = BOARD_X;
  return (
    <g>
      <rect x={x0} y={22} width={w} height={408} rx={8} className="bb-body" />
      <rect x={x0 + 4} y={218} width={w - 8} height={16} rx={3} className="bb-gap" />
      {/* rail stripes */}
      {(['tp', 'tn', 'bn', 'bp'] as const).map(r => (
        <line key={r} x1={x0 + 10} x2={x0 + w - 10} y1={ROWY[r] + (r === 'tp' ? -11 : r === 'tn' ? 11 : r === 'bn' ? -11 : 11)} y2={ROWY[r] + (r === 'tp' ? -11 : r === 'tn' ? 11 : r === 'bn' ? -11 : 11)} stroke={r.endsWith('p') ? '#d64541' : '#3466c9'} strokeWidth={2} opacity={0.8} />
      ))}
      {RAILS.map(r => (
        <text key={'l' + r} x={x0 - 8} y={ROWY[r] + 4} className={'rail-label ' + (r.endsWith('p') ? 'pos' : 'neg')}>{r.endsWith('p') ? '+' : '−'}</text>
      ))}
      {'abcdefghij'.split('').map(r => (
        <text key={r} x={x0 + 4} y={ROWY[r as 'a'] + 3.5} className="row-label">{r}</text>
      ))}
      {Array.from({ length: COLS }, (_, i) => i + 1).filter(c => c === 1 || c % 5 === 0).map(c => (
        <g key={c}>
          <text x={hx(c)} y={98} className="col-label">{c}</text>
          <text x={hx(c)} y={362} className="col-label">{c}</text>
        </g>
      ))}
    </g>
  );
}

// ───────────── part graphics ─────────────
function legs(p0: [number, number], p1: [number, number], bodyL: number) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L;
  const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
  const half = Math.min(bodyL / 2, L / 2 - 2);
  return {
    mx, my, ang: (Math.atan2(dy, dx) * 180) / Math.PI, L,
    a: [mx - ux * half, my - uy * half] as [number, number],
    b: [mx + ux * half, my + uy * half] as [number, number],
  };
}

const Leg = ({ from, to }: { from: [number, number]; to: [number, number] }) => (
  <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} className="leg" />
);
const Foot = ({ at }: { at: [number, number] }) => <circle cx={at[0]} cy={at[1]} r={2.4} className="foot" />;

function Smoke({ x, y }: { x: number; y: number }) {
  return (
    <g className="smoke" pointerEvents="none">
      <circle cx={x - 3} cy={y - 10} r={4} /><circle cx={x + 3} cy={y - 16} r={5} /><circle cx={x - 1} cy={y - 24} r={6} />
    </g>
  );
}

function TwoPin({ p, children, bodyL }: { p: Part; children: (g: ReturnType<typeof legs>) => ReactNode; bodyL: number }) {
  const p0 = holeXY(p.pins[0]), p1 = holeXY(p.pins[1]);
  const g = legs(p0, p1, bodyL);
  return (
    <g>
      <Leg from={p0} to={g.a} /><Leg from={g.b} to={p1} />
      <Foot at={p0} /><Foot at={p1} />
      <g transform={`translate(${g.mx} ${g.my}) rotate(${g.ang})`}>{children(g)}</g>
    </g>
  );
}

function PartShape({ p, r, dmg, pressed, t }: { p: Part; r?: SolveResult['parts'][string]; dmg?: Damage; pressed: boolean; t: number }) {
  switch (p.kind) {
    case 'resistor': {
      const bands = p.props.hidden ? ['grey', 'grey', 'grey', 'gold'] : colorBands(+p.props.ohms);
      const hot = !!r?.hot;
      return (
        <TwoPin p={p} bodyL={30}>{() => (
          <g>
            <rect x={-15} y={-5.5} width={30} height={11} rx={5} className={'res-body' + (dmg ? ' burnt' : hot ? ' hot' : '')} />
            {!dmg && bands.map((b, i) => <rect key={i} x={-9 + i * 5 + (i === 3 ? 3 : 0)} y={-5.5} width={2.6} height={11} fill={BAND_HEX[b]} />)}
          </g>
        )}</TwoPin>
      );
    }
    case 'led': {
      const c = LED_COLORS[String(p.props.color)] ?? LED_COLORS.red;
      const b = Math.min(1.4, r?.bright ?? 0);
      const p0 = holeXY(p.pins[0]), p1 = holeXY(p.pins[1]);
      const g = legs(p0, p1, 18);
      return (
        <g>
          <Leg from={p0} to={[g.mx, g.my]} /><Leg from={[g.mx, g.my]} to={p1} />
          <Foot at={p0} /><Foot at={p1} />
          {b > 0.02 && <circle cx={g.mx} cy={g.my} r={10 + 16 * Math.min(b, 1)} fill={c.glow} opacity={0.18 + 0.35 * Math.min(b, 1)} filter="url(#glow)" />}
          <g transform={`translate(${g.mx} ${g.my}) rotate(${g.ang})`}>
            <path d="M -9 -8.5 A 9.5 9.5 0 1 1 6.5 7.2 L 6.5 -7.2 Z" transform="rotate(0)" fill={dmg ? '#3a332e' : c.fill} opacity={dmg ? 1 : 0.55 + 0.45 * Math.min(b, 1)} stroke="#0006" strokeWidth={1} />
            <line x1={6.5} y1={-8} x2={6.5} y2={8} stroke="#0008" strokeWidth={1.6} />
            <circle cx={-2} cy={-3} r={2.2} fill="#fff" opacity={0.55} />
            <text x={-8} y={-11} className="pin-tag">+</text>
          </g>
          {dmg && <Smoke x={g.mx} y={g.my} />}
        </g>
      );
    }
    case 'diode': case 'zener':
      return (
        <TwoPin p={p} bodyL={24}>{() => (
          <g>
            <rect x={-12} y={-4.5} width={24} height={9} rx={2} fill={p.kind === 'zener' ? '#c96b2c' : '#1d1d1d'} className={dmg ? 'burnt' : ''} />
            <rect x={6} y={-4.5} width={3} height={9} fill="#d6d6d6" />
          </g>
        )}</TwoPin>
      );
    case 'cap': {
      const big = +p.props.uF >= 1;
      return (
        <TwoPin p={p} bodyL={big ? 18 : 10}>{() => big ? (
          <g>
            <circle r={9.5} fill={dmg ? '#555' : '#2d5fb3'} stroke="#0006" />
            <path d="M 3 -9 A 9.5 9.5 0 0 1 3 9" fill="none" stroke="#cfd8e3" strokeWidth={3} />
            <text x={-1} y={3} className="cap-txt">{+p.props.uF}µ</text>
          </g>
        ) : (
          <g><ellipse rx={5} ry={6} fill="#d79a3b" stroke="#0006" /><text y={2} className="cap-txt small">104</text></g>
        )}</TwoPin>
      );
    }
    case 'fuse':
      return (
        <TwoPin p={p} bodyL={26}>{() => (
          <g>
            <rect x={-13} y={-5} width={26} height={10} rx={3} fill="#dfe8ee" opacity={0.75} stroke="#9aa" />
            <rect x={-13} y={-5} width={5} height={10} fill="#c0c4c8" /><rect x={8} y={-5} width={5} height={10} fill="#c0c4c8" />
            {dmg ? <path d="M -8 0 l 5 -2 M 3 2 l 5 -2" stroke="#3a2d22" strokeWidth={1.2} /> : <line x1={-8} x2={8} y1={0} y2={0} stroke="#8a6d3b" strokeWidth={1} />}
          </g>
        )}</TwoPin>
      );
    case 'switch': {
      const on = !!+p.props.closed;
      return (
        <TwoPin p={p} bodyL={26}>{() => (
          <g className="clickable">
            <rect x={-13} y={-7} width={26} height={14} rx={3} fill="#2a2f36" stroke="#000a" />
            <rect x={on ? 1 : -11} y={-5} width={10} height={10} rx={2} fill={on ? '#43c25c' : '#9aa3ad'} />
          </g>
        )}</TwoPin>
      );
    }
    case 'button':
      return (
        <TwoPin p={p} bodyL={20}>{() => (
          <g className="clickable">
            <rect x={-10} y={-10} width={20} height={20} rx={2} fill="#30353c" stroke="#000a" />
            <circle r={pressed ? 5.5 : 6.5} fill={pressed ? '#c03c33' : '#e2483d'} stroke="#0006" />
          </g>
        )}</TwoPin>
      );
    case 'ntc':
      return (
        <TwoPin p={p} bodyL={10}>{() => (
          <g><ellipse rx={6} ry={5} fill="#2a2a2a" stroke="#000" /><text y={-8} className="pin-tag" textAnchor="middle">{String(p.props.temp)}°C</text></g>
        )}</TwoPin>
      );
    case 'ldr':
      return (
        <TwoPin p={p} bodyL={16}>{() => (
          <g>
            <circle r={8} fill="#e9d8a6" stroke="#8a7a50" />
            <path d="M -5 -3 h 3 v 6 h 3 v -6 h 3 v 6" fill="none" stroke="#b23a2a" strokeWidth={1.4} />
          </g>
        )}</TwoPin>
      );
    case 'buzzer': {
      const on = (r?.i ?? 0) > 0.005;
      return (
        <TwoPin p={p} bodyL={20}>{() => (
          <g>
            <circle r={11} fill="#1d1d1f" stroke="#000" /><circle r={2.5} fill="#444" />
            <text x={-9} y={-12} className="pin-tag">+</text>
            {on && [14, 18, 22].map((rr, i) => <circle key={rr} r={rr} fill="none" stroke="#f2c230" strokeWidth={1.2} opacity={0.6 - i * 0.15} className="buzz" />)}
          </g>
        )}</TwoPin>
      );
    }
    case 'motor': {
      const rpm = r?.rpm ?? 0;
      const rot = (t * rpm * 6) % 360;
      return (
        <TwoPin p={p} bodyL={24}>{(g) => (
          <g transform={`rotate(${-g.ang})`}>
            <rect x={-18} y={-30} width={36} height={22} rx={4} fill="#f2c230" stroke="#8a6d10" />
            <rect x={-12} y={-8} width={24} height={14} rx={3} fill="#c9cdd2" stroke="#6b7177" />
            <g transform={`translate(0 -19) rotate(${rot})`}>
              <circle r={8} fill="#fff7" stroke="#8a6d10" />
              <rect x={-1.5} y={-8} width={3} height={16} fill="#e9eef3" stroke="#555" strokeWidth={0.6} />
            </g>
            <text x={0} y={-33} className="motor-rpm">{Math.abs(rpm) > 5 ? `${Math.abs(rpm).toFixed(0)} rpm ${rpm < 0 ? '⟲' : '⟳'}` : ''}</text>
          </g>
        )}</TwoPin>
      );
    }
    default:
      return null;
  }
}

function Servo({ p, r, dmg }: { p: Part; r?: SolveResult['parts'][string]; dmg?: Damage }) {
  const P = p.pins.map(holeXY);
  const cx = P[1][0], cy = P[1][1];
  const spec = SERVO_SPECS[String(p.props.model)] ?? SERVO_SPECS.SG90;
  const big = p.props.model === 'MG996R';
  const w = big ? 64 : 46, h = big ? 34 : 26;
  const bx = cx - w / 2, by = cy - h - 30;
  const ang = r?.angle ?? 90;
  const shaftX = bx + w * 0.3, shaftY = by + h / 2;
  const legCol = ['#6b3e26', '#d64541', '#ef8a1f'];
  return (
    <g>
      {P.map((q, i) => <g key={i}><path d={`M ${q[0]} ${q[1]} C ${q[0]} ${q[1] - 14} ${cx + (i - 1) * 4} ${by + h + 14} ${cx + (i - 1) * 4} ${by + h}`} stroke={legCol[i]} strokeWidth={2.4} fill="none" /><Foot at={q} /></g>)}
      <rect x={bx - 8} y={by + h / 2 - 3} width={w + 16} height={6} rx={2} fill={spec.color} opacity={0.85} />
      <rect x={bx} y={by} width={w} height={h} rx={3} fill={dmg ? '#4a3a32' : spec.color} stroke="#0008" />
      <text x={bx + w * 0.68} y={by + h / 2 + 3} className="chip-txt">{String(p.props.model)}</text>
      {r?.stalled && <rect x={bx} y={by} width={w} height={h} rx={3} fill="#e2483d" opacity={0.25 + 0.2 * Math.sin(Date.now() / 80)} />}
      <g transform={`translate(${shaftX} ${shaftY}) rotate(${-ang})`}>
        <path d={`M -4 -4 L ${big ? 30 : 22} -2.5 L ${big ? 30 : 22} 2.5 L -4 4 Z`} fill="#f4f4f4" stroke="#999" />
        <circle r={5} fill="#f4f4f4" stroke="#999" />
      </g>
      <circle cx={shaftX} cy={shaftY} r={1.6} fill="#888" />
      <text x={cx} y={by - 6} className="mode-tag">{dmg ? 'burnt out' : `${ang.toFixed(0)}° · ${r?.mode ?? ''}`}</text>
      {dmg && <Smoke x={cx} y={by} />}
    </g>
  );
}

function Driver({ p, r }: { p: Part; r?: SolveResult['parts'][string] }) {
  const P = p.pins.map(holeXY);
  const x0 = P[0][0] - 12, x1 = P[5][0] + 12, cy = P[0][1];
  const by = cy - 46;
  const labels = ['IN1', 'IN2', 'VM', 'GND', 'O1', 'O2'];
  const model = String(p.props.model);
  return (
    <g>
      {P.map((q, i) => <g key={i}><line x1={q[0]} y1={q[1]} x2={q[0]} y2={by + 36} className="leg" /><Foot at={q} /></g>)}
      <rect x={x0} y={by} width={x1 - x0} height={36} rx={3} fill={model === 'L298N' ? '#b3261e' : '#7a2c9e'} stroke="#0008" />
      <rect x={(x0 + x1) / 2 - 14} y={by + 5} width={28} height={13} rx={1} fill="#151515" />
      <text x={(x0 + x1) / 2} y={by + 14} className="chip-txt">{model === 'L298N' ? 'L298' : '6612'}</text>
      {labels.map((l, i) => <text key={l} x={P[i][0]} y={by + 31} className="chip-pin">{l}</text>)}
      <text x={(x0 + x1) / 2} y={by - 4} className="mode-tag">{DRIVER_SPECS[model]?.label.split(' ')[0]} · {r?.mode ?? 'coast'}</text>
    </g>
  );
}

function Dip({ p, r }: { p: Part; r?: SolveResult['parts'][string] }) {
  const P = p.pins.map(holeXY);
  const h = P.length / 2; // 4, 7 or 8 pins per side
  // body spans the gap between the two pin rows, whichever row pin 1 is on
  const rowA = Math.min(P[0][1], P[h][1]), rowB = Math.max(P[0][1], P[h][1]);
  const x0 = Math.min(P[0][0], P[h - 1][0]) - 9, x1 = Math.max(P[0][0], P[h - 1][0]) + 9, y0 = rowA + 4, y1 = rowB - 4;
  const chip = CHIPS[String(p.props.chip)];
  const outs = (r?.mode ?? '').split(' ');
  const pin1Low = P[0][1] > P[h][1];
  const logic = chipType(chip) === 'logic';
  return (
    <g>
      {P.map((q, i) => { const up = q[1] < (y0 + y1) / 2; return <g key={i}><rect x={q[0] - 2.5} y={up ? q[1] - 3 : y1} width={5} height={up ? y0 - q[1] + 3 : q[1] - y1 + 3} fill="#c0c4c8" /><Foot at={q} /></g>; })}
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={2} fill="#1e1f22" stroke="#000" />
      <path d={`M ${x0} ${(y0 + y1) / 2 - 5} a 5 5 0 0 1 0 10`} fill="#3a3d42" />
      <circle cx={x0 + 7} cy={pin1Low ? y1 - 8 : y0 + 8} r={1.8} fill="#6a6f75" />
      <text x={(x0 + x1) / 2} y={(y0 + y1) / 2 - 2} className={'chip-txt' + (h > 4 ? ' big' : '')}>{String(p.props.chip)}</text>
      <text x={(x0 + x1) / 2} y={(y0 + y1) / 2 + 8} className="chip-pin">{chip?.sym}</text>
      {r?.mode === 'unpowered' && <text x={(x0 + x1) / 2} y={y0 - 4} className="mode-tag">no power: pin {chip?.vccPin ?? 14} → +, pin {chip?.gndPin ?? 7} → −</text>}
      {!logic && r?.mode && r.mode !== 'unpowered' && <text x={(x0 + x1) / 2} y={y0 - 4} className="mode-tag">{r.mode}</text>}
      {chip && logic && r?.mode !== 'unpowered' && chip.gates.map((g, k) => {
        const q = P[g.out - 1];
        return <circle key={k} cx={q[0]} cy={q[1] < (y0 + y1) / 2 ? q[1] - 9 : q[1] + 9} r={2.6} fill={outs[k] === '1' ? '#43c25c' : '#3a3f45'} />;
      })}
    </g>
  );
}

function Sonar({ p, r }: { p: Part; r?: SolveResult['parts'][string] }) {
  const P = p.pins.map(holeXY);
  const x0 = P[0][0] - 22, x1 = P[3][0] + 22, by = P[0][1] - 44;
  return (
    <g>
      {P.map((q, i) => <g key={i}><line x1={q[0]} y1={q[1]} x2={q[0]} y2={by + 30} className="leg" /><Foot at={q} /></g>)}
      <rect x={x0} y={by} width={x1 - x0} height={30} rx={3} fill="#1f5fa8" stroke="#0d3a6b" />
      {[x0 + 15, x1 - 15].map(cx => <g key={cx}><circle cx={cx} cy={by + 14} r={11} fill="#c9cdd2" stroke="#7a8087" /><circle cx={cx} cy={by + 14} r={7} fill="#3a3f45" /></g>)}
      {['VCC', 'TRIG', 'ECHO', 'GND'].map((l, i) => <text key={l} x={P[i][0]} y={by + 27} className="chip-pin">{l}</text>)}
      <text x={(x0 + x1) / 2} y={by - 4} className="mode-tag">{(r?.v ?? 0) > 4.5 ? `object at ${p.props.cm} cm` : 'HC-SR04 · no power'}</text>
    </g>
  );
}

function ThreePin({ p, r, dmg }: { p: Part; r?: SolveResult['parts'][string]; dmg?: Damage }) {
  if (p.kind === 'ic') return <Dip p={p} r={r} />;
  if (p.kind === 'sonar') return <Sonar p={p} r={r} />;
  if (p.kind === 'servo') return <Servo p={p} r={r} dmg={dmg} />;
  if (p.kind === 'hbridge') return <Driver p={p} r={r} />;
  const P = p.pins.map(holeXY);
  const cx = P[1][0], cy = P[1][1];
  const body = cy - 14;
  return (
    <g>
      {P.map((q, i) => <g key={i}><line x1={q[0]} y1={q[1]} x2={cx + (i - 1) * 6} y2={body + 4} className="leg" /><Foot at={q} /></g>)}
      {(p.kind === 'npn' || p.kind === 'pnp') && (
        <g>
          <path d={`M ${cx - 13} ${body + 4} L ${cx + 13} ${body + 4} L ${cx + 13} ${body - 6} A 13 13 0 0 0 ${cx - 13} ${body - 6} Z`} fill={dmg ? '#4a3a32' : '#1e1f22'} stroke="#000" />
          <text x={cx} y={body - 4} className="chip-txt">{p.kind === 'npn' ? '2N2222' : '2N2907'}</text>
          {['E', 'B', 'C'].map((l, i) => <text key={l} x={cx + (i - 1) * 9} y={body + 2.5} className="chip-pin">{l}</text>)}
        </g>
      )}
      {p.kind === 'nmos' && (
        <g>
          <rect x={cx - 15} y={body - 30} width={30} height={14} rx={1} fill="#c4c9ce" stroke="#6b7177" />
          <circle cx={cx} cy={body - 23} r={3.2} fill="#7a8087" />
          <rect x={cx - 15} y={body - 17} width={30} height={21} rx={1} fill={dmg ? '#4a3a32' : '#1e1f22'} stroke="#000" />
          <text x={cx} y={body - 7} className="chip-txt">IRLZ44N</text>
          {['G', 'D', 'S'].map((l, i) => <text key={l} x={cx + (i - 1) * 9} y={body + 2} className="chip-pin">{l}</text>)}
        </g>
      )}
      {p.kind === 'vreg' && (
        <g>
          <rect x={cx - 15} y={body - 30} width={30} height={14} rx={1} fill="#c4c9ce" stroke="#6b7177" />
          <circle cx={cx} cy={body - 23} r={3.2} fill="#7a8087" />
          <rect x={cx - 15} y={body - 17} width={30} height={21} rx={1} fill={dmg ? '#4a3a32' : '#1e1f22'} stroke="#000" />
          <text x={cx} y={body - 7} className="chip-txt">7805</text>
          {['IN', 'G', 'OUT'].map((l, i) => <text key={l} x={cx + (i - 1) * 9} y={body + 2} className="chip-pin">{l}</text>)}
          {r?.mode && <text x={cx} y={body - 34} className="mode-tag">{(r.v ?? 0).toFixed(2)} V · {r.mode}</text>}
        </g>
      )}
      {p.kind === 'pot' && (
        <g>
          <rect x={cx - 15} y={body - 22} width={30} height={26} rx={3} fill="#2f6fb5" stroke="#163d66" />
          <g transform={`translate(${cx} ${body - 9}) rotate(${-135 + 270 * +p.props.pos})`}>
            <circle r={9} fill="#e9eef3" stroke="#7a8087" />
            <rect x={-1.2} y={-9} width={2.4} height={7} fill="#3a3f45" />
          </g>
          <text x={cx} y={body + 13} className="motor-rpm">{fmtOhm(+p.props.ohms)}</text>
        </g>
      )}
      {r?.mode && (p.kind === 'npn' || p.kind === 'pnp' || p.kind === 'nmos') && <text x={cx} y={body - (p.kind === 'nmos' ? 34 : 22)} className={'mode-tag ' + r.mode.replace(/\s/g, '')}>{r.mode}</text>}
      {dmg && <Smoke x={cx} y={body - 10} />}
    </g>
  );
}

function Wire({ p, sel }: { p: Part; sel: boolean }) {
  const [x0, y0] = holeXY(p.pins[0]), [x1, y1] = holeXY(p.pins[1]);
  const L = Math.hypot(x1 - x0, y1 - y0);
  const lift = Math.min(28, 6 + L * 0.15);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - lift;
  const d = `M ${x0} ${y0} Q ${mx} ${my} ${x1} ${y1}`;
  const col = String(p.props.color ?? '#e2483d');
  return (
    <g>
      {sel && <path d={d} className="sel-halo" />}
      <path d={d} stroke="#0007" strokeWidth={5.5} fill="none" strokeLinecap="round" />
      <path d={d} stroke={col} strokeWidth={3.6} fill="none" strokeLinecap="round" />
      <path d={d} stroke="#fff" strokeWidth={1} fill="none" opacity={0.25} strokeLinecap="round" transform="translate(-0.6 -0.8)" />
      <circle cx={x0} cy={y0} r={3} fill="#9aa3ad" /><circle cx={x1} cy={y1} r={3} fill="#9aa3ad" />
    </g>
  );
}

function Battery({ p, idx, r }: { p: Part; idx: number; r?: SolveResult['parts'][string] }) {
  const bx = 14, by = 40 + idx * 120;
  const [xp, yp] = holeXY(p.pins[0]), [xn, yn] = holeXY(p.pins[1]);
  const v = +p.props.volts;
  const label = v === 9 ? '9V' : `${v}V`;
  const hot = (r?.i ?? 0) < -2.5;
  return (
    <g>
      <path d={`M ${bx + 70} ${by + 14} C ${bx + 100} ${by + 14} ${xp - 30} ${yp - 30} ${xp} ${yp}`} stroke="#c0392b" strokeWidth={3} fill="none" />
      <path d={`M ${bx + 70} ${by + 44} C ${bx + 104} ${by + 44} ${xn - 30} ${yn + 30} ${xn} ${yn}`} stroke="#222" strokeWidth={3} fill="none" />
      <rect x={bx} y={by} width={70} height={58} rx={6} className={'bat-body' + (hot ? ' hot' : '')} />
      <rect x={bx} y={by} width={70} height={18} rx={6} fill="#f2c230" />
      <text x={bx + 35} y={by + 41} className="bat-v">{label}</text>
      <text x={bx + 35} y={by + 13} className="bat-chem">{v <= 4.2 && +p.props.rint < 0.2 ? 'Li-ion' : v === 5 ? 'USB' : 'Battery'}</text>
      <circle cx={bx + 70} cy={by + 14} r={3.5} fill="#c0392b" /><circle cx={bx + 70} cy={by + 44} r={3.5} fill="#222" />
      <Foot at={[xp, yp]} /><Foot at={[xn, yn]} />
      {r && <text x={bx + 35} y={by + 72} className="bat-read">{r.v.toFixed(2)} V · {(-r.i * 1000).toFixed(0)} mA</text>}
    </g>
  );
}

function Probe({ h, color, n, viewH }: { h: Hole; color: string; n: number; viewH: number }) {
  const [x, y] = holeXY(h);
  return (
    <g pointerEvents="none">
      <path d={`M ${x} ${y} C ${x + 30} ${y + 60} ${VIEW_W - 40 - n * 14} ${viewH - 60} ${VIEW_W - 10 - n * 14} ${viewH}`} stroke={color} strokeWidth={2.4} fill="none" opacity={0.85} />
      <g transform={`translate(${x} ${y}) rotate(-25)`}>
        <rect x={-3} y={-34} width={6} height={22} rx={2} fill={color} stroke="#0008" />
        <rect x={-1} y={-12} width={2} height={12} fill="#cfd4d9" />
      </g>
    </g>
  );
}

export default function Breadboard(props: BoardProps) {
  const { parts, res, damage, selected, hoverHole, pendingHole, placing, meter, pressed, phase, showFlow, t } = props;
  const hoverStrip = hoverHole ? stripOf(hoverHole) : null;
  const bats = parts.filter(p => p.kind === 'battery');
  const uno = parts.find(p => p.kind === 'uno');
  const viewH = uno ? UNO_BOX.y + UNO_BOX.h + 20 : VIEW_H;
  const ordered = [...parts].sort((a, b) => (a.kind === 'wire' ? 1 : 0) - (b.kind === 'wire' ? 1 : 0));
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${viewH}`} className="board-svg" role="img" aria-label="Breadboard">
      <defs>
        <filter id="glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      <BoardBody />
      <HoleLayer hoverStrip={hoverStrip} pending={pendingHole} onHole={props.onHole} onHover={props.onHover} />
      {uno && <Uno p={uno} hoverStrip={hoverStrip} onHole={props.onHole} onHover={props.onHover} damage={damage} mcu={props.mcu}
        powered={!!res?.mcu?.powered} onClick={() => props.onPartClick(uno)} selected={selected === uno.id} />}
      {pendingHole?.startsWith('uno:') && <circle cx={holeXY(pendingHole)[0]} cy={holeXY(pendingHole)[1]} r={9} className="pending-ring" />}
      {pendingHole && hoverHole && pendingHole !== hoverHole && (
        <line x1={holeXY(pendingHole)[0]} y1={holeXY(pendingHole)[1]} x2={holeXY(hoverHole)[0]} y2={holeXY(hoverHole)[1]} className="ghost-line" />
      )}
      <g style={{ pointerEvents: placing ? 'none' : 'auto' }}>
        {ordered.map(p => {
          const r = res?.parts[p.id];
          const sel = selected === p.id;
          if (p.kind === 'uno') return null;
          const inner = p.kind === 'battery' ? <Battery p={p} idx={bats.indexOf(p)} r={r} />
            : p.kind === 'wire' ? <Wire p={p} sel={sel} />
            : p.pins.length >= 3 ? <ThreePin p={p} r={r} dmg={damage[p.id]} />
            : <PartShape p={p} r={r} dmg={damage[p.id]} pressed={pressed.has(p.id)} t={t} />;
          return (
            <g key={p.id} className={'part' + (sel ? ' selected' : '')} data-part-kind={p.kind} data-part-id={p.id}
              onPointerDown={e => props.onPartDown(p, e)} onClick={e => { e.stopPropagation(); props.onPartClick(p); }}>
              {inner}
            </g>
          );
        })}
      </g>
      {showFlow && res?.powered && (
        <g pointerEvents="none">
          {parts.map(p => {
            const r = res.parts[p.id];
            if (!r || Math.abs(r.i) < 2e-4 || p.pins.length !== 2 || p.kind === 'battery') return null;
            const [x0, y0] = holeXY(p.pins[0]), [x1, y1] = holeXY(p.pins[1]);
            const off = phase[p.id] ?? 0;
            return <line key={p.id} x1={x0} y1={y0} x2={x1} y2={y1} className="flow" strokeDashoffset={-off} />;
          })}
        </g>
      )}
      {meter.red && <Probe h={meter.red} color="#e2483d" n={1} viewH={viewH} />}
      {meter.black && <Probe h={meter.black} color="#1d1d1f" n={0} viewH={viewH} />}
      {hoverHole && <text x={BOARD_X + 6} y={14} className="hover-info">{hoverHole.replace(':', '')} · {describeStrip(stripOf(hoverHole))}{res?.powered && res.nodeV[stripOf(hoverHole)] !== undefined ? ` · ${res.nodeV[stripOf(hoverHole)].toFixed(2)} V` : ''}</text>}
    </svg>
  );
}

function describeStrip(s: string) {
  const m: Record<string, string> = { tp: 'top + rail', tn: 'top − rail', bp: 'bottom + rail', bn: 'bottom − rail' };
  if (s === 'uno:GND') return 'Uno GND (all GND pins are one net)';
  if (s.startsWith('uno:')) return `Uno pin ${s.slice(4)}`;
  return m[s] ?? `strip ${s} (all highlighted holes are connected)`;
}
