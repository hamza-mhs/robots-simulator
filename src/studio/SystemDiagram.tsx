import { useMemo } from 'react';
import type { Asm } from '../models/assembly';
import { WIRE_CSS, splitPin } from './core';
import { wireKind } from './electric';
import type { PartInfo, ProjectDef, WireDef } from './types';

/** Which "bus" a wire belongs to, from what it carries and its pin names. */
export function busOf(w: WireDef): { id: string; label: string; color: string } {
  const k = wireKind(w), t = `${w.carries} ${w.from} ${w.to}`;
  if (k === 'power') return { id: 'power', label: 'power', color: '#e0483d' };
  if (k === 'ground') return { id: 'gnd', label: 'ground', color: '#555' };
  if (/I²S|BCLK|LRC|\bWS\b|\.SD\b|DIN\b/.test(t) && !/LED|ring/i.test(t)) return { id: 'i2s', label: 'I²S sound', color: '#9a5be0' };
  if (/I²C|SDA|SCL/.test(t) && !/SPI/.test(t)) return { id: 'i2c', label: 'I²C', color: '#3f7fe0' };
  if (/SPI|MOSI|MISO|\bCS\b|\bDC\b|SCK/.test(t)) return { id: 'spi', label: 'SPI', color: '#2bb3a3' };
  if (/STEP|DIR/.test(t)) return { id: 'step', label: 'step / dir', color: '#45b05a' };
  if (/UART|TX|RX|serial/i.test(t)) return { id: 'uart', label: 'serial', color: '#f2c94c' };
  if (/servo|channel|CH\d|PWM|speed|signal/i.test(t)) return { id: 'pwm', label: 'PWM pulses', color: '#f08a24' };
  if (/analog|reading|VR|A\d\b/i.test(t)) return { id: 'analog', label: 'analog', color: '#e6e6e6' };
  return { id: 'sig', label: 'signal', color: WIRE_CSS(w.color) };
}

type Col = 0 | 1 | 2 | 3 | 4;
const COLS = ['Power', 'Senses', 'Brain', 'Helpers', 'Does things'];
function colOf(info: PartInfo | undefined): Col {
  if (!info) return 3;
  if (info.cat === 'power') return 0;
  if (info.cat === 'sensor') return 1;
  if (info.cat === 'brain') return info.pinMaxmA ? 2 : 3;
  if (info.cat === 'motor' || info.cat === 'screen') return 4;
  return 3;
}

export function SystemDiagram({ p, asm, onHover }: { p: ProjectDef; asm?: Asm; onHover?: (key: string | null) => void }) {
  const g = useMemo(() => {
    const keyOf = (ref: string) => (asm ? splitPin(asm, ref)?.part.key : ref.split('.')[0]) ?? ref.split('.')[0];
    const nodes = new Map<string, { key: string; col: Col; name: string; qty: number }>();
    const edges = new Map<string, { a: string; b: string; bus: ReturnType<typeof busOf>; n: number; amps: number; volts?: number; carries: string[] }>();
    for (const w of p.wires) {
      const a = keyOf(w.from), b = keyOf(w.to); if (a === b) continue;
      for (const k of [a, b]) if (!nodes.has(k)) { const info = p.parts[k]; nodes.set(k, { key: k, col: colOf(info), name: info?.name ?? k, qty: info?.qty ?? 1 }); }
      const bus = busOf(w); if (bus.id === 'gnd') continue;
      const ca = nodes.get(a)!.col, cb = nodes.get(b)!.col;
      // power edges go from the supply side; others left → right
      const [x, y] = bus.id === 'power' ? (ca === 0 && cb !== 0 ? [a, b] : cb === 0 && ca !== 0 ? [b, a] : ca <= cb ? [a, b] : [b, a]) : (ca <= cb ? [a, b] : [b, a]);
      const id = `${x}|${y}|${bus.id}`;
      const e = edges.get(id) ?? { a: x, b: y, bus, n: 0, amps: 0, volts: w.volts, carries: [] };
      e.n++; e.amps += w.amps ?? 0; if (e.carries.length < 3) e.carries.push(w.carries);
      edges.set(id, e);
    }
    // plain hardware that only carries power (a breadboard rail, a terminal) belongs with the power parts
    for (const n of nodes.values()) if (n.col === 3 && !['brain', 'sensor', 'motor', 'screen'].includes(p.parts[n.key]?.cat ?? '') && [...edges.values()].filter(e => e.a === n.key || e.b === n.key).every(e => e.bus.id === 'power')) n.col = 0;
    const hasPower = [...nodes.values()].some(n => n.col === 0);
    const W = 940, NH = 32, GAP = 12, BAND = hasPower ? 78 : -30;
    const power = [...nodes.values()].filter(n => n.col === 0).map(n => n.key);
    const cols: string[][] = [[], [], [], []];
    for (const n of nodes.values()) if (n.col) cols[n.col - 1].push(n.key);
    const used = cols.map((c, i) => [i + 1, c] as const).filter(([, c]) => c.length);
    const colW = W / Math.max(1, used.length);
    const bodyH = Math.max(1, ...used.map(([, c]) => c.length)) * (NH + GAP);
    const H = BAND + 50 + bodyH + 40;
    const pos = new Map<string, { x: number; y: number; w: number }>();
    const pw = Math.min(190, (W - 20) / Math.max(1, power.length) - 16);
    power.forEach((k, i) => pos.set(k, { x: 10 + i * ((W - 20) / power.length) + ((W - 20) / power.length - pw) / 2, y: 30, w: pw }));
    used.forEach(([, keys], ci) => { const tot = keys.length * (NH + GAP) - GAP, y0 = BAND + 50 + (bodyH - tot) / 2; keys.forEach((k, i) => pos.set(k, { x: ci * colW + 20, y: y0 + i * (NH + GAP), w: colW - 40 })); });
    return { nodes, edges: [...edges.values()], used, colW, W, H, NH, pos, BAND, power };
  }, [p, asm]);

  const labels: React.ReactNode[] = [];
  const lbl = (e: (typeof g.edges)[number]) => e.bus.id === 'power' ? `${e.volts != null ? e.volts + ' V' : ''}${e.amps ? ` · ${e.amps < 0.1 ? Math.round(e.amps * 1000) + ' mA' : e.amps.toFixed(1) + ' A'}` : ''}` : `${e.bus.label}${e.n > 1 ? ` ×${e.n}` : ''}`;
  return (
    <div className="sd-wrap">
      <svg viewBox={`0 0 ${g.W} ${g.H}`} width={g.W} height={g.H} className="sd" role="img" aria-label="Block diagram: how the parts connect">
        {g.power.length > 0 && <text x={14} y={18} className="sd-col" textAnchor="start" style={{ textAnchor: 'start' }}>POWER</text>}
        {g.used.map(([c], i) => <text key={c} x={i * g.colW + g.colW / 2} y={g.BAND + 36} className="sd-col">{COLS[c]}</text>)}
        {g.edges.map((e, i) => {
          const A = g.pos.get(e.a)!, B = g.pos.get(e.b)!;
          const aP = g.nodes.get(e.a)!.col === 0, bP = g.nodes.get(e.b)!.col === 0;
          let d: string, mx: number, my: number;
          if (aP && bP) { const x1 = A.x + A.w, y1 = A.y + g.NH / 2, x2 = B.x, y2 = B.y + g.NH / 2; d = x2 > x1 ? `M${x1},${y1} L${x2},${y2}` : `M${A.x + A.w / 2},${A.y + g.NH} C${A.x + A.w / 2},${A.y + g.NH + 26} ${B.x + B.w / 2},${B.y + g.NH + 26} ${B.x + B.w / 2},${B.y + g.NH}`; mx = (x1 + x2) / 2; my = y1 + 30; if (x2 <= x1) { mx = (A.x + B.x + B.w) / 2; my = A.y + g.NH + 30; } }
          else if (aP) { const x1 = A.x + A.w / 2, y1 = A.y + g.NH, x2 = B.x + Math.min(40, B.w / 4), y2 = B.y; d = `M${x1},${y1} C${x1},${y1 + 60} ${x2},${y2 - 60} ${x2},${y2}`; mx = x2 + 4; my = y2 - 10; }
          else {
            const same = A.x === B.x, skip = !same && B.x - (A.x + A.w) > g.colW;
            const x1 = A.x + A.w, y1 = A.y + g.NH / 2, x2 = same ? B.x + B.w : B.x, y2 = B.y + g.NH / 2;
            const dx = same ? 50 : Math.max(30, (x2 - x1) / 2);
            if (skip) { const low = g.H - 14; d = `M${x1},${y1} C${x1 + 50},${y1} ${x1 + 40},${low} ${(x1 + x2) / 2},${low} S${x2 - 50},${y2} ${x2},${y2}`; mx = (x1 + x2) / 2; my = low - 6; }
            else { d = same ? `M${x1},${y1} C${x1 + dx},${y1} ${x2 + dx},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`; mx = same ? x1 + dx * 0.8 : (x1 + x2) / 2; my = (y1 + y2) / 2 - 5; }
          }
          const w = e.bus.id === 'power' ? Math.min(7, 1.5 + e.amps * 1.2) : 1.6;
          labels.push(<text key={'l' + i} x={mx} y={my} className="sd-elabel" style={aP && !bP ? { textAnchor: 'start' } : undefined}>{lbl(e)}</text>);
          return (
            <g key={i} className="sd-edge">
              <path d={d} stroke={e.bus.color} strokeWidth={w} fill="none" className={e.bus.id === 'power' ? 'pw' : 'sg'}><title>{e.carries.join('\n')}</title></path>
            </g>
          );
        })}
        {[...g.nodes.values()].map(n => { const P = g.pos.get(n.key)!; const max = Math.floor((P.w - 16) / 6.4); return (
          <g key={n.key} className={'sd-node c' + n.col} onMouseEnter={() => onHover?.(n.key)} onMouseLeave={() => onHover?.(null)}>
            <rect x={P.x} y={P.y} width={P.w} height={g.NH} rx={9} />
            <text x={P.x + 12} y={P.y + g.NH / 2 + 4}>{(t => (t.length > max ? t.slice(0, max - 1) + '…' : t))((n.qty > 1 ? `${n.qty} × ` : '') + n.name)}</text>
          </g>
        ); })}
        {labels}
      </svg>
      <div className="sd-legend">
        {[['#e0483d', 'power (thicker = more current)'], ['#3f7fe0', 'I²C: 2 shared wires, each device has an address'], ['#2bb3a3', 'SPI: fast, one device at a time'], ['#9a5be0', 'I²S: sound'], ['#f08a24', 'PWM pulses (servos, motor speed)'], ['#45b05a', 'step / direction']].map(([c, t]) => <span key={t}><i style={{ background: c }} />{t}</span>)}
        <span className="muted">Ground wires are left out to keep it readable. Every part shares the same ground.</span>
      </div>
    </div>
  );
}

/** One pass of the main loop as a sequence diagram. */
export function Sequence({ seq }: { seq: [string, string, string][] }) {
  const actors: string[] = [];
  for (const [a, b] of seq) for (const x of [a, b]) if (!actors.includes(x)) actors.push(x);
  const W = Math.min(940, actors.length * 170), lane = W / actors.length, top = 40, row = 30, H = top + seq.length * row + 14;
  const X = (a: string) => lane * actors.indexOf(a) + lane / 2;
  return (
    <div className="sd-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="sd" role="img" aria-label="What happens each time round the loop">
      {actors.map(a => <g key={a}><rect x={X(a) - Math.min(lane / 2 - 8, 76)} y={4} width={Math.min(lane - 16, 152)} height={24} rx={8} className="seq-actor" /><text x={X(a)} y={20} className="seq-at">{a}</text><line x1={X(a)} x2={X(a)} y1={28} y2={H - 6} className="seq-life" /></g>)}
      {seq.map(([a, b, m], i) => {
        const y = top + i * row + 14, x1 = X(a), x2 = X(b), self = a === b;
        return (
          <g key={i} className="seq-msg">
            <text x={10} y={y + 4} className="seq-n">{i + 1}</text>
            {self ? <path d={`M${x1},${y - 6} h40 v14 h-36`} fill="none" markerEnd="url(#arr)" /> : <line x1={x1} x2={x2 + (x2 > x1 ? -6 : 6)} y1={y} y2={y} markerEnd="url(#arr)" />}
            <text x={self ? x1 + 48 : (x1 + x2) / 2} y={y - 6} className="seq-m" textAnchor={self ? 'start' : 'middle'}>{m}</text>
          </g>
        );
      })}
      <defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#c8c8cc" /></marker></defs>
    </svg>
    </div>
  );
}
