import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BAND_HEX, E12, colorBands, fmt, fmtOhm } from '../engine/parts';

export function Slider({ label, value, min, max, step = 1, onChange, show, log }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: string; log?: boolean;
}) {
  const v = log ? Math.log10(value) : value;
  return (
    <label className="w-slider">
      <span className="w-lbl">{label}</span>
      <input type="range" min={log ? Math.log10(min) : min} max={log ? Math.log10(max) : max} step={log ? 0.01 : step} value={v}
        onChange={e => onChange(log ? +(10 ** +e.target.value).toPrecision(3) : +e.target.value)} />
      <span className="w-val">{show ?? value}</span>
    </label>
  );
}
export const Card = ({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) => (
  <div className="widget"><div className="w-title">{title}</div>{children}{foot && <div className="w-foot">{foot}</div>}</div>
);
const Stat = ({ k, v, tone }: { k: string; v: string; tone?: 'ok' | 'warn' | 'bad' }) => (
  <div className={'w-stat ' + (tone ?? '')}><span>{k}</span><b>{v}</b></div>
);

// ───── Ohm's law ─────
export function OhmWidget() {
  const [V, setV] = useState(9);
  const [R, setR] = useState(470);
  const I = V / R, P = V * I;
  return (
    <Card title="Ohm's law playground" foot="P = V × I. Watch power climb with the square of voltage.">
      <Slider label="Voltage V" value={V} min={0} max={24} step={0.1} onChange={setV} show={`${V.toFixed(1)} V`} />
      <Slider label="Resistance R" value={R} min={10} max={100000} log onChange={setR} show={fmtOhm(R)} />
      <div className="w-stats">
        <Stat k="Current I = V/R" v={fmt(I, 'A')} />
        <Stat k="Power P = V·I" v={fmt(P, 'W')} tone={P > 0.25 ? (P > 0.6 ? 'bad' : 'warn') : 'ok'} />
        <Stat k="¼ W resistor" v={P > 0.25 ? (P > 0.6 ? 'burns' : 'too hot') : 'fine'} tone={P > 0.25 ? (P > 0.6 ? 'bad' : 'warn') : 'ok'} />
      </div>
      <svg viewBox="0 0 300 70" className="w-svg">
        <rect x={10} y={10} width={280} height={50} rx={10} className="w-track" />
        {Array.from({ length: 12 }, (_, i) => {
          const speed = Math.min(1, Math.log10(1 + I * 1000) / 3);
          return <circle key={i} cx={20 + ((i * 24 + (Date.now() / 1000) * 120 * speed) % 270)} cy={35} r={4} className="w-dot" opacity={0.25 + speed * 0.75} />;
        })}
      </svg>
      <Ticker />
    </Card>
  );
}
function Ticker() {
  const [, setN] = useState(0);
  useEffect(() => { let r = 0; const f = () => { setN(n => n + 1); r = requestAnimationFrame(f); }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r); }, []);
  return null;
}

// ───── voltage divider (used by concept pages that want it) ─────
export function DividerWidget() {
  const [vin, setVin] = useState(9), [r1, setR1] = useState(10000), [r2, setR2] = useState(10000), [rl, setRl] = useState(1e7);
  const r2eff = (r2 * rl) / (r2 + rl);
  return (
    <Card title="Voltage divider">
      <Slider label="Vin" value={vin} min={1} max={24} step={0.1} onChange={setVin} show={`${vin} V`} />
      <Slider label="R1 (top)" value={r1} min={100} max={1e6} log onChange={setR1} show={fmtOhm(r1)} />
      <Slider label="R2 (bottom)" value={r2} min={100} max={1e6} log onChange={setR2} show={fmtOhm(r2)} />
      <Slider label="Load" value={rl} min={100} max={1e7} log onChange={setRl} show={rl >= 9.9e6 ? 'none' : fmtOhm(rl)} />
      <div className="w-stats">
        <Stat k="Unloaded Vout" v={`${(vin * r2 / (r1 + r2)).toFixed(2)} V`} />
        <Stat k="Loaded Vout" v={`${(vin * r2eff / (r1 + r2eff)).toFixed(2)} V`} tone={r2eff < r2 * 0.9 ? 'warn' : 'ok'} />
      </div>
    </Card>
  );
}

// ───── RC charge curve ─────
export function RCWidget() {
  const [R, setR] = useState(10000), [C, setC] = useState(100);
  const tau = R * C * 1e-6;
  const pts = Array.from({ length: 101 }, (_, i) => { const t = (i / 100) * 5 * tau; return [i * 2.8 + 10, 120 - 100 * (1 - Math.exp(-t / tau))]; });
  return (
    <Card title="RC charging" foot="After 1τ: 63%. After 3τ: 95%. After 5τ: ~99% ('fully charged').">
      <Slider label="R" value={R} min={100} max={1e6} log onChange={setR} show={fmtOhm(R)} />
      <Slider label="C" value={C} min={0.1} max={2200} log onChange={setC} show={fmt(C * 1e-6, 'F')} />
      <div className="w-stats"><Stat k="τ = R·C" v={fmt(tau, 's')} /><Stat k="5τ" v={fmt(5 * tau, 's')} /></div>
      <svg viewBox="0 0 300 140" className="w-svg">
        <line x1={10} y1={120} x2={290} y2={120} className="w-axis" /><line x1={10} y1={20} x2={10} y2={120} className="w-axis" />
        <line x1={10} y1={120 - 63} x2={290} y2={120 - 63} className="w-guide" />
        <line x1={66} y1={20} x2={66} y2={120} className="w-guide" />
        <text x={70} y={32} className="w-note">1τ</text><text x={250} y={120 - 66} className="w-note">63%</text>
        <polyline points={pts.map(p => p.join(',')).join(' ')} className="w-curve" />
        {[1, 2, 3, 4, 5].map(k => <text key={k} x={10 + k * 56} y={134} className="w-note" textAnchor="middle">{fmt(k * tau, 's', 2)}</text>)}
      </svg>
    </Card>
  );
}

// ───── resistor colour code ─────
const DIG = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
export function ColorCodeWidget() {
  const [b, setB] = useState([4, 7, 2]);
  const ohms = (b[0] * 10 + b[1]) * 10 ** b[2];
  const [target, setTarget] = useState(330);
  return (
    <Card title="Resistor colour code" foot={`E12 bases: ${E12.join(', ')}`}>
      <svg viewBox="0 0 300 70" className="w-svg">
        <line x1={0} y1={35} x2={300} y2={35} stroke="#9aa3ad" strokeWidth={3} />
        <rect x={70} y={14} width={160} height={42} rx={18} fill="#d8c39a" stroke="#8a7a50" />
        {[...b.map(i => DIG[i]), 'gold'].map((c, i) => <rect key={i} x={95 + i * 26 + (i === 3 ? 18 : 0)} y={14} width={12} height={42} fill={BAND_HEX[c]} />)}
      </svg>
      {['1st digit', '2nd digit', 'multiplier'].map((lbl, k) => (
        <div className="band-row" key={lbl}>
          <span className="w-lbl">{lbl}</span>
          {DIG.map((c, i) => (k === 2 && i > 6) ? null : (
            <button key={c} className={'band-btn' + (b[k] === i ? ' on' : '')} style={{ background: BAND_HEX[c] }} title={`${c} = ${k === 2 ? '×10^' + i : i}`}
              onClick={() => setB(x => x.map((y, j) => (j === k ? i : y)))} />
          ))}
        </div>
      ))}
      <div className="w-stats"><Stat k="Value" v={`${fmtOhm(ohms)} ±5%`} /></div>
      <div className="w-sep" />
      <Slider label="Reverse lookup" value={target} min={10} max={1000000} log onChange={v => setTarget(Math.round(v))} show={fmtOhm(target)} />
      <div className="band-chips">{colorBands(target).map((c, i) => <span key={i} style={{ background: BAND_HEX[c], color: ['black', 'brown', 'blue', 'violet', 'red', 'green'].includes(c) ? '#fff' : '#111' }}>{c}</span>)}</div>
    </Card>
  );
}

// ───── PWM ─────
export function PWMWidget() {
  const [duty, setDuty] = useState(25), [hz, setHz] = useState(490);
  const w = 280, periods = 4;
  const path: string[] = [];
  for (let k = 0; k < periods; k++) {
    const x0 = 10 + (k * w) / periods, on = ((w / periods) * duty) / 100;
    path.push(`${k === 0 ? 'M' : 'L'} ${x0} 90 L ${x0} ${duty > 0 ? 20 : 90} L ${x0 + on} ${duty > 0 ? 20 : 90} L ${x0 + on} 90 L ${x0 + w / periods} 90`);
  }
  const avg = (duty / 100) * 5;
  return (
    <Card title="Pulse-width modulation (5 V pin)" foot={`analogWrite value ≈ ${Math.round(duty * 2.55)}. Period = ${fmt(1 / hz, 's')}. Too slow (< ~100 Hz) and LEDs visibly flicker.`}>
      <Slider label="Duty cycle" value={duty} min={0} max={100} onChange={setDuty} show={`${duty}%`} />
      <Slider label="Frequency" value={hz} min={1} max={20000} log onChange={setHz} show={fmt(hz, 'Hz', 2)} />
      <svg viewBox="0 0 300 110" className="w-svg">
        <path d={path.join(' ')} className="w-curve" fill="none" />
        <line x1={10} x2={290} y1={90 - (avg / 5) * 70} y2={90 - (avg / 5) * 70} className="w-avg" />
        <text x={292} y={90 - (avg / 5) * 70 + 4} className="w-note" textAnchor="end">avg {avg.toFixed(2)} V</text>
      </svg>
      <div className="pwm-out">
        <div className="pwm-led" style={{ opacity: hz < 30 ? (Math.floor(Date.now() * hz / 1000 * 2) % 2 ? 1 : 0.1) : 0.12 + 0.88 * (duty / 100), boxShadow: `0 0 ${24 * duty / 100}px #ff6a5c` }} />
        <span>LED looks {hz < 60 ? 'flickery' : `${duty}% bright`}</span>
        <div className="pwm-fan" style={{ animationDuration: duty ? `${(100 / duty) * 0.25}s` : '0s' }}><i /><i /></div>
        <span>motor {duty ? `~${duty}% speed` : 'stopped'}</span>
      </div>
      {hz < 60 && <Ticker />}
    </Card>
  );
}

// ───── servo pulse ─────
export function ServoWidget() {
  const [us, setUs] = useState(1500);
  const [lo, hi] = [500, 2500];
  const ang = Math.max(0, Math.min(180, ((us - lo) / (hi - lo)) * 180));
  const px = (us / 20000) * 280;
  return (
    <Card title="Servo signal → angle" foot="Every 20 ms (50 Hz) the servo gets one pulse. Only the pulse WIDTH matters. Range shown: 0.5–2.5 ms (typical SG90/MG90S; calibrate yours).">
      <Slider label="Pulse width" value={us} min={400} max={2600} step={10} onChange={setUs} show={`${(us / 1000).toFixed(2)} ms`} />
      <svg viewBox="0 0 300 70" className="w-svg">
        <path d={`M 10 55 L 10 15 L ${10 + px} 15 L ${10 + px} 55 L 290 55`} className="w-curve" fill="none" />
        <text x={150} y={68} className="w-note" textAnchor="middle">20 ms period</text>
      </svg>
      <svg viewBox="0 0 300 150" className="w-svg">
        <rect x={95} y={70} width={110} height={60} rx={6} fill="#2d5fb3" stroke="#163d66" />
        <text x={150} y={110} className="w-note light" textAnchor="middle">SG90</text>
        <path d="M 60 70 A 90 90 0 0 1 240 70" fill="none" className="w-guide" />
        <g transform={`translate(150 70) rotate(${-180 + ang})`}>
          <rect x={0} y={-6} width={80} height={12} rx={6} fill="#f4f4f4" stroke="#999" />
          <circle r={9} fill="#f4f4f4" stroke="#999" />
        </g>
        <text x={150} y={30} className="w-big" textAnchor="middle">{ang.toFixed(0)}°</text>
      </svg>
      {(us < lo || us > hi) && <p className="w-warn">Outside the servo's range: it strains against its end-stop, draws stall current and heats up.</p>}
    </Card>
  );
}

// ───── torque (hexapod femur) ─────
const SERVOS = [{ n: 'SG90', t: 1.8 }, { n: 'MG90S', t: 2.2 }, { n: 'MG996R', t: 10 }];
export function TorqueWidget() {
  const [mass, setMass] = useState(1.0), [reach, setReach] = useState(8), [legs, setLegs] = useState(3), [s, setS] = useState(1);
  const need = (mass / legs) * reach; // kg·cm
  const have = SERVOS[s].t;
  const pct = (need / have) * 100;
  return (
    <Card title="Femur torque check" foot="τ = (mass ÷ supporting legs) × horizontal reach. Static only: real walking adds dynamic loads, so aim for ≤ 50%.">
      <Slider label="Robot mass" value={mass} min={0.2} max={4} step={0.05} onChange={setMass} show={`${mass.toFixed(2)} kg`} />
      <Slider label="Femur joint → foot (horizontal)" value={reach} min={3} max={20} step={0.5} onChange={setReach} show={`${reach} cm`} />
      <Slider label="Legs on ground" value={legs} min={2} max={6} onChange={setLegs} show={`${legs}${legs === 3 ? ' (tripod)' : ''}`} />
      <div className="seg w-seg">{SERVOS.map((x, i) => <button key={x.n} className={i === s ? 'on' : ''} onClick={() => setS(i)}>{x.n} ~{x.t} kg·cm</button>)}</div>
      <div className="w-bar"><div style={{ width: `${Math.min(100, pct)}%` }} className={pct > 80 ? 'bad' : pct > 50 ? 'warn' : 'ok'} /><span className="w-bar-mark" /></div>
      <div className="w-stats">
        <Stat k="Needed" v={`${need.toFixed(2)} kg·cm`} />
        <Stat k="% of stall" v={`${pct.toFixed(0)}%`} tone={pct > 80 ? 'bad' : pct > 50 ? 'warn' : 'ok'} />
        <Stat k="Verdict" v={pct > 100 ? 'collapses' : pct > 80 ? 'stalls & cooks' : pct > 50 ? 'marginal' : 'good'} tone={pct > 80 ? 'bad' : pct > 50 ? 'warn' : 'ok'} />
      </div>
    </Card>
  );
}

// ───── battery runtime ─────
export function BatteryWidget() {
  const [mah, setMah] = useState(2200), [cells, setCells] = useState(2), [avg, setAvg] = useState(3), [peak, setPeak] = useState(12), [c, setC] = useState(25);
  const V = cells * 3.7, Wh = (V * mah) / 1000;
  const runtime = ((mah / 1000) * 0.8) / avg; // use 80% of capacity
  const maxA = (mah / 1000) * c;
  return (
    <Card title="LiPo power budget" foot="Runtime uses 80% of capacity (don't run LiPos flat). Max current = capacity (Ah) × C-rating.">
      <Slider label="Capacity" value={mah} min={500} max={6000} step={100} onChange={setMah} show={`${mah} mAh`} />
      <Slider label="Cells (S)" value={cells} min={1} max={4} onChange={setCells} show={`${cells}S = ${V.toFixed(1)} V`} />
      <Slider label="C-rating" value={c} min={1} max={60} onChange={setC} show={`${c}C`} />
      <Slider label="Average draw" value={avg} min={0.2} max={20} step={0.1} onChange={setAvg} show={`${avg} A`} />
      <Slider label="Peak draw" value={peak} min={1} max={60} step={0.5} onChange={setPeak} show={`${peak} A`} />
      <div className="w-stats">
        <Stat k="Energy" v={`${Wh.toFixed(1)} Wh`} />
        <Stat k="Runtime" v={`${(runtime * 60).toFixed(0)} min`} />
        <Stat k="Max current" v={`${maxA.toFixed(0)} A`} tone={peak > maxA ? 'bad' : peak > maxA * 0.7 ? 'warn' : 'ok'} />
      </div>
      {peak > maxA && <p className="w-warn">Peak exceeds what the pack can deliver: voltage will sag hard and the pack will heat. Use a higher C-rating or bigger capacity.</p>}
    </Card>
  );
}

// ───── PCB trace width (IPC-2221) ─────
export function TraceWidthWidget() {
  const [I, setI] = useState(3), [dT, setDT] = useState(10), [oz, setOz] = useState(1), [ext, setExt] = useState(true);
  const k = ext ? 0.048 : 0.024;
  const area = (I / (k * dT ** 0.44)) ** (1 / 0.725); // mil²
  const thick = oz * 1.378; // mil
  const wMil = area / thick;
  const wMm = wMil * 0.0254;
  return (
    <Card title="Trace width calculator (IPC-2221)" foot="Rule-of-thumb only. Short, wide traces or copper pours are always better for servo power.">
      <Slider label="Current" value={I} min={0.1} max={20} step={0.1} onChange={setI} show={`${I} A`} />
      <Slider label="Allowed temp rise" value={dT} min={5} max={40} onChange={setDT} show={`${dT} °C`} />
      <div className="seg w-seg">
        {[1, 2].map(o => <button key={o} className={oz === o ? 'on' : ''} onClick={() => setOz(o)}>{o} oz copper</button>)}
        <button className={ext ? 'on' : ''} onClick={() => setExt(true)}>outer layer</button>
        <button className={!ext ? 'on' : ''} onClick={() => setExt(false)}>inner layer</button>
      </div>
      <div className="w-stats"><Stat k="Min width" v={`${wMm.toFixed(2)} mm`} /><Stat k="" v={`${wMil.toFixed(0)} mil`} /></div>
      <svg viewBox="0 0 300 60" className="w-svg"><rect x={10} y={30 - Math.min(26, wMm * 4) / 2} width={280} height={Math.min(26, Math.max(1, wMm * 4))} rx={2} fill="#d4a24c" /></svg>
    </Card>
  );
}

// ───── 3.3 V vs 5 V logic levels ─────
export function LogicLevelsWidget() {
  const [v, setV] = useState(2.6);
  const uno = v >= 3.0 ? 'HIGH' : v <= 1.5 ? 'LOW' : 'undefined';
  const esp = v > 3.6 ? 'DAMAGE' : v >= 2.48 ? 'HIGH' : v <= 0.83 ? 'LOW' : 'undefined';
  return (
    <Card title="Logic thresholds" foot="Uno (5 V): HIGH ≥ 0.6·VCC = 3.0 V, LOW ≤ 0.3·VCC = 1.5 V. ESP32 (3.3 V): HIGH ≥ 0.75·VDD ≈ 2.48 V, LOW ≤ 0.25·VDD ≈ 0.83 V, max ≈ VDD + 0.3 V.">
      <Slider label="Signal voltage" value={v} min={0} max={5.5} step={0.05} onChange={setV} show={`${v.toFixed(2)} V`} />
      <svg viewBox="0 0 300 120" className="w-svg">
        {[{ y: 20, n: 'Uno', bands: [[0, 1.5, 'lo'], [1.5, 3, 'mid'], [3, 5.5, 'hi']] }, { y: 70, n: 'ESP32', bands: [[0, 0.83, 'lo'], [0.83, 2.48, 'mid'], [2.48, 3.6, 'hi'], [3.6, 5.5, 'bad']] }].map(row => (
          <g key={row.n}>
            <text x={4} y={row.y + 16} className="w-note">{row.n}</text>
            {row.bands.map(([a, b, c]) => <rect key={String(c)} x={50 + (+a / 5.5) * 240} y={row.y} width={((+b - +a) / 5.5) * 240} height={24} className={'lvl-' + c} />)}
          </g>
        ))}
        <line x1={50 + (v / 5.5) * 240} x2={50 + (v / 5.5) * 240} y1={10} y2={104} stroke="var(--ink)" strokeWidth={2} />
      </svg>
      <div className="w-stats"><Stat k="Uno reads" v={uno} tone={uno === 'undefined' ? 'warn' : 'ok'} /><Stat k="ESP32 reads" v={esp} tone={esp === 'DAMAGE' ? 'bad' : esp === 'undefined' ? 'warn' : 'ok'} /></div>
    </Card>
  );
}

// ───── H-bridge ─────
export function HBridgeWidget() {
  const [s, setS] = useState([false, false, false, false]); // S1 top-left, S2 top-right, S3 bottom-left, S4 bottom-right
  const short = (s[0] && s[2]) || (s[1] && s[3]);
  const fwd = s[0] && s[3] && !short, rev = s[1] && s[2] && !short, brake = s[2] && s[3] && !s[0] && !s[1];
  const state = short ? 'SHOOT-THROUGH: battery shorted!' : fwd ? 'Forward' : rev ? 'Reverse' : brake ? 'Brake (motor shorted through low side)' : 'Coast (off)';
  const t = useRef(0);
  const [, force] = useState(0);
  useEffect(() => { let r = 0; const f = () => { t.current += fwd ? 6 : rev ? -6 : 0; force(n => n + 1); r = requestAnimationFrame(f); }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r); }, [fwd, rev]);
  const sw = (i: number, x: number, y: number) => (
    <g key={i} onClick={() => setS(a => a.map((v, j) => (j === i ? !v : v)))} className="clickable">
      <rect x={x - 22} y={y - 16} width={44} height={32} rx={6} className={'hb-sw' + (s[i] ? ' on' : '')} />
      <text x={x} y={y + 5} textAnchor="middle" className="w-note">S{i + 1}</text>
    </g>
  );
  return (
    <Card title="H-bridge: click the switches" foot="Never close both switches on the same side. Driver chips prevent it for you.">
      <svg viewBox="0 0 300 220" className="w-svg">
        <line x1={60} y1={20} x2={240} y2={20} className="hb-rail pos" /><line x1={60} y1={200} x2={240} y2={200} className="hb-rail neg" />
        <text x={250} y={24} className="w-note">+V</text><text x={250} y={204} className="w-note">GND</text>
        <line x1={70} y1={20} x2={70} y2={200} className="hb-wire" /><line x1={230} y1={20} x2={230} y2={200} className="hb-wire" />
        <line x1={70} y1={110} x2={125} y2={110} className="hb-wire" /><line x1={175} y1={110} x2={230} y2={110} className="hb-wire" />
        {sw(0, 70, 60)}{sw(1, 230, 60)}{sw(2, 70, 160)}{sw(3, 230, 160)}
        <g transform="translate(150 110)">
          <circle r={25} className={'hb-motor' + (short ? ' bad' : '')} />
          <g transform={`rotate(${t.current})`}><rect x={-2} y={-20} width={4} height={40} fill="var(--ink)" /></g>
          <text y={42} textAnchor="middle" className="w-note">M</text>
        </g>
      </svg>
      <div className={'w-state ' + (short ? 'bad' : fwd || rev ? 'ok' : '')}>{state}</div>
    </Card>
  );
}
