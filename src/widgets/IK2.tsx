import { useRef, useState } from 'react';
import { Card, Slider } from './Calc';

const deg = (r: number) => (r * 180) / Math.PI;

export function solveIK2(x: number, y: number, L1: number, L2: number, elbowUp: boolean) {
  const d2 = x * x + y * y;
  let c2 = (d2 - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  const reachable = c2 >= -1 && c2 <= 1;
  c2 = Math.max(-1, Math.min(1, c2));
  const t2 = (elbowUp ? -1 : 1) * Math.acos(c2);
  const t1 = Math.atan2(y, x) - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
  return { t1, t2, reachable };
}

export default function IK2Widget() {
  const [mode, setMode] = useState<'ik' | 'fk'>('ik');
  const [L1, setL1] = useState(90), [L2, setL2] = useState(70);
  const [tgt, setTgt] = useState<[number, number]>([110, 60]);
  const [elbowUp, setElbowUp] = useState(true);
  const [fk, setFk] = useState<[number, number]>([30, -60]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef(false);

  let t1: number, t2: number, reachable = true;
  if (mode === 'ik') ({ t1, t2, reachable } = solveIK2(tgt[0], tgt[1], L1, L2, elbowUp));
  else { t1 = (fk[0] * Math.PI) / 180; t2 = (fk[1] * Math.PI) / 180; }
  const ox = 150, oy = 200;
  const ex = ox + L1 * Math.cos(t1), ey = oy - L1 * Math.sin(t1);
  const fx = ex + L2 * Math.cos(t1 + t2), fy = ey - L2 * Math.sin(t1 + t2);

  const toLocal = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * 320, sy = ((e.clientY - r.top) / r.height) * 260;
    return [sx - ox, oy - sy] as [number, number];
  };

  return (
    <Card title="2-link arm: forward & inverse kinematics" foot={mode === 'ik' ? 'Drag the target. The shaded ring is the reachable workspace: |L1 − L2| ≤ distance ≤ L1 + L2.' : 'Set angles; the foot position follows (FK). Switch to IK to go the other way.'}>
      <div className="seg w-seg">
        <button className={mode === 'ik' ? 'on' : ''} onClick={() => setMode('ik')}>Inverse (drag target)</button>
        <button className={mode === 'fk' ? 'on' : ''} onClick={() => setMode('fk')}>Forward (set angles)</button>
        {mode === 'ik' && <button className={elbowUp ? 'on' : ''} onClick={() => setElbowUp(u => !u)}>{elbowUp ? 'elbow up' : 'elbow down'}</button>}
      </div>
      <svg ref={svg} viewBox="0 0 320 260" className="w-svg ik"
        onPointerDown={e => { if (mode === 'ik') { drag.current = true; setTgt(toLocal(e)); (e.target as Element).setPointerCapture?.(e.pointerId); } }}
        onPointerMove={e => { if (drag.current) setTgt(toLocal(e)); }}
        onPointerUp={() => (drag.current = false)}>
        <circle cx={ox} cy={oy} r={L1 + L2} className="ik-ws" />
        <circle cx={ox} cy={oy} r={Math.abs(L1 - L2)} className="ik-ws-in" />
        <line x1={0} y1={oy} x2={320} y2={oy} className="w-axis" />
        <line x1={ox} y1={oy} x2={ex} y2={ey} className="ik-l1" />
        <line x1={ex} y1={ey} x2={fx} y2={fy} className="ik-l2" />
        <circle cx={ox} cy={oy} r={7} className="ik-j" /><circle cx={ex} cy={ey} r={6} className="ik-j" /><circle cx={fx} cy={fy} r={5} className="ik-foot" />
        {mode === 'ik' && <g><circle cx={ox + tgt[0]} cy={oy - tgt[1]} r={9} className={'ik-tgt' + (reachable ? '' : ' bad')} /><line x1={ox + tgt[0] - 5} x2={ox + tgt[0] + 5} y1={oy - tgt[1]} y2={oy - tgt[1]} stroke="currentColor" /><line y1={oy - tgt[1] - 5} y2={oy - tgt[1] + 5} x1={ox + tgt[0]} x2={ox + tgt[0]} stroke="currentColor" /></g>}
        <text x={ox + 14} y={oy - 6} className="w-note">θ1 {deg(t1).toFixed(0)}°</text>
        <text x={ex + 10} y={ey - 8} className="w-note">θ2 {deg(t2).toFixed(0)}°</text>
      </svg>
      {mode === 'fk' && <>
        <Slider label="θ1 shoulder" value={fk[0]} min={-180} max={180} onChange={v => setFk([v, fk[1]])} show={`${fk[0]}°`} />
        <Slider label="θ2 elbow" value={fk[1]} min={-170} max={170} onChange={v => setFk([fk[0], v])} show={`${fk[1]}°`} />
      </>}
      <Slider label="L1 upper link" value={L1} min={30} max={120} onChange={setL1} show={`${L1} mm`} />
      <Slider label="L2 lower link" value={L2} min={30} max={120} onChange={setL2} show={`${L2} mm`} />
      <div className="w-stats">
        <div className="w-stat"><span>Foot (x, y)</span><b>{(fx - ox).toFixed(0)}, {(oy - fy).toFixed(0)} mm</b></div>
        {mode === 'ik' && <div className={'w-stat ' + (reachable ? 'ok' : 'bad')}><span>Target</span><b>{reachable ? 'reachable' : 'OUT OF REACH (clamped)'}</b></div>}
      </div>
    </Card>
  );
}
