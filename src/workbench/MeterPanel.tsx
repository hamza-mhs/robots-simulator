import { useEffect, useRef, useState } from 'react';
import type { Meter, MeterMode, SolveResult } from '../engine/solver';

const DIAL: { group: string; modes: [MeterMode, string][] }[] = [
  { group: 'DC V', modes: [['V2', '2'], ['V20', '20'], ['V200', '200']] },
  { group: 'DC mA', modes: [['A20m', '20m'], ['A200m', '200m']] },
  { group: 'Ω', modes: [['O200', '200'], ['O2k', '2k'], ['O20k', '20k'], ['O200k', '200k'], ['O2M', '2M']] },
  { group: '', modes: [['diode', 'diode / beep'], ['off', 'OFF']] },
];

export type ProbeArm = 'red' | 'black' | null;

export default function MeterPanel({ meter, res, arm, setArm, update, history }: {
  meter: Meter;
  res: SolveResult | null;
  arm: ProbeArm;
  setArm: (a: ProbeArm) => void;
  update: (m: Partial<Meter>) => void;
  history: { t: number; v: number }[];
}) {
  const m = res?.meter;
  const beep = !!m?.beep;
  useBeep(beep);
  const jackWrong = meter.redJack === 'mA' && !meter.mode.startsWith('A') && meter.mode !== 'off';
  return (
    <div className="meter">
      <div className="meter-head">
        <span className="meter-brand">DT9205A</span>
        <span className="meter-sub">virtual multimeter</span>
      </div>
      <div className={'lcd' + (meter.mode === 'off' ? ' off' : '')}>
        <span className="lcd-val">{meter.mode === 'off' ? '' : m?.text || '0'}</span>
        <span className="lcd-unit">{m?.unit}</span>
        {beep && <span className="lcd-beep">BEEP</span>}
      </div>
      {m?.note && <div className="meter-note">{m.note}</div>}
      <div className="dial">
        {DIAL.map(g => (
          <div className="dial-group" key={g.group || 'x'}>
            {g.group && <span className="dial-label">{g.group}</span>}
            <div className="seg">
              {g.modes.map(([k, lbl]) => (
                <button key={k} className={meter.mode === k ? 'on' : ''} onClick={() => update({ mode: k })}>{lbl}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="jacks">
        <span className="dial-label">Red lead jack</span>
        <div className="seg">
          <button className={meter.redJack === 'VO' ? 'on' : ''} onClick={() => update({ redJack: 'VO' })}>VΩ</button>
          <button className={meter.redJack === 'mA' ? 'on warn' : ''} onClick={() => update({ redJack: 'mA' })}>mA</button>
        </div>
        <span className="jack-com">Black: COM</span>
      </div>
      {jackWrong && <div className="meter-warn">Red is in the mA jack while the dial isn't on a current range. If you touch a voltage source now, it's a short through the meter.</div>}
      <div className="probes">
        <button className={'probe-btn red' + (arm === 'red' ? ' armed' : '')} onClick={() => setArm(arm === 'red' ? null : 'red')}>{meter.red ? 'Move red' : 'Place red'}</button>
        <button className={'probe-btn black' + (arm === 'black' ? ' armed' : '')} onClick={() => setArm(arm === 'black' ? null : 'black')}>{meter.black ? 'Move black' : 'Place black'}</button>
        <button className="ghost" onClick={() => { update({ red: null, black: null }); setArm(null); }} disabled={!meter.red && !meter.black}>Lift probes</button>
      </div>
      {!meter.fuseOk && (
        <div className="meter-fuse">
          <span>Internal 200 mA fuse: <b>BLOWN</b></span>
          <button onClick={() => update({ fuseOk: true })}>Replace fuse</button>
        </div>
      )}
      <Scope history={history} unit={meter.mode.startsWith('A') ? 'mA' : meter.mode.startsWith('V') ? 'V' : ''} />
    </div>
  );
}

const TIMEBASES = [2, 6, 20];
function Scope({ history, unit }: { history: { t: number; v: number }[]; unit: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tb, setTb] = useState(6);
  const [held, setHeld] = useState<{ t: number; v: number }[] | null>(null);
  const data = held ?? history;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(138,240,174,0.12)';
    g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (H * i) / 4); g.lineTo(W, (H * i) / 4); g.stroke(); }
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo((W * i) / 5, 0); g.lineTo((W * i) / 5, H); g.stroke(); }
    const tEnd = data.length ? data[data.length - 1].t : 0;
    const pts = data.filter(p => p.t >= tEnd - tb);
    if (!unit || pts.length < 2) {
      g.fillStyle = 'rgba(138,240,174,0.45)';
      g.font = '11px ui-monospace, monospace';
      g.fillText(unit ? 'waiting for signal…' : 'scope shows V or mA ranges', 8, H / 2 + 4);
      return;
    }
    const vs = pts.map(p => p.v);
    let lo = Math.min(0, ...vs), hi = Math.max(...vs, 0.001);
    if (hi - lo < 0.01) hi = lo + 0.01;
    const pad = (hi - lo) * 0.1;
    lo -= pad; hi += pad;
    g.strokeStyle = '#8af0ae';
    g.lineWidth = 1.6;
    g.beginPath();
    pts.forEach((p, i) => {
      const x = W - ((tEnd - p.t) / tb) * W;
      const y = H - ((p.v - lo) / (hi - lo)) * H;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.stroke();
    g.fillStyle = 'rgba(138,240,174,0.8)';
    g.font = '10px ui-monospace, monospace';
    g.fillText(`${hi.toFixed(2)} ${unit}`, 4, 11);
    g.fillText(`${lo.toFixed(2)} ${unit}`, 4, H - 4);
    g.fillText(`${tb / 5} s/div`, W - 52, H - 4);
  }, [data, unit, tb]);
  return (
    <div className="scope-wrap">
      <canvas ref={ref} className="scope" role="img" aria-label={`Scope trace, ${tb} seconds wide${held ? ', held' : ''}`} />
      <div className="scope-ctl">
        <div className="seg" role="radiogroup" aria-label="Timebase">{TIMEBASES.map(t => <button key={t} role="radio" aria-checked={tb === t} className={tb === t ? 'on' : ''} onClick={() => setTb(t)}>{t} s</button>)}</div>
        <button className={'ghost small' + (held ? ' on' : '')} aria-pressed={!!held} onClick={() => setHeld(h => (h ? null : [...history]))}>{held ? 'Run' : 'Hold'}</button>
        <span className="muted small">auto-scaled · one sample per frame</span>
      </div>
    </div>
  );
}

let actx: AudioContext | null = null;
function useBeep(on: boolean) {
  const osc = useRef<OscillatorNode | null>(null);
  useEffect(() => {
    if (!on) return;
    try {
      actx ??= new AudioContext();
      const o = actx.createOscillator();
      const gn = actx.createGain();
      gn.gain.value = 0.04;
      o.frequency.value = 2700;
      o.connect(gn).connect(actx.destination);
      o.start();
      osc.current = o;
    } catch { /* audio not available */ }
    return () => { try { osc.current?.stop(); } catch { /* already stopped */ } };
  }, [on]);
}
