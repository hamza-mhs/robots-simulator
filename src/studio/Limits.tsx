// Run mode: every actuator's live value against its limits (spec 09 Phase 3: "mechanical limits are
// visible"). Values come from RunHooks.joints() in firmware units, so what you see is what the code sends.
import { useEffect, useState } from 'react';
import type { ActuatorDef, RunHooks } from './types';

function Gauge({ a, v, compact }: { a: ActuatorDef; v: number | undefined; compact?: boolean }) {
  if (v === undefined || !Number.isFinite(v)) return null;
  const span = a.max - a.min, f = (v - a.min) / span, rest = (a.rest - a.min) / span;
  const edge = Math.min(v - a.min, a.max - v) / span;
  const state = edge <= 0.005 ? 'at' : edge < 0.06 ? 'near' : '';
  const txt = `${Math.round(v)}${a.unit}`;
  return (
    <div className={'lim-g ' + state + (compact ? ' compact' : '')} title={`${a.label}: ${txt} (limits ${a.min}…${a.max}${a.unit}; ${a.limitSource})`}>
      {!compact && <span className="lim-l">{a.label}</span>}
      <span className="lim-bar" aria-hidden>
        <i className="lim-rest" style={{ left: `${rest * 100}%` }} />
        <i className="lim-dot" style={{ left: `${Math.max(0, Math.min(1, f)) * 100}%` }} />
      </span>
      <b className="lim-v">{txt}</b>
      <span className="sr-only">{a.label} {txt}, limits {a.min} to {a.max}{state === 'at' ? ', at its limit' : state === 'near' ? ', near its limit' : ''}</span>
    </div>
  );
}

export function JointLimits({ actuators, getRun, active }: { actuators: ActuatorDef[]; getRun: () => RunHooks | undefined; active: boolean }) {
  const [vals, setVals] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => { const r = getRun(); if (r?.joints) setVals(r.joints()); }, 160);
    return () => clearInterval(id);
  }, [active, getRun]);
  if (!actuators.length) return null;
  // group "RF.coxa / RF.femur / RF.tibia" into one row per leg
  const grouped = actuators.every(a => a.id.includes('.'));
  const groups = grouped ? [...new Set(actuators.map(a => a.id.split('.')[0]))].map(g => ({ g, list: actuators.filter(a => a.id.startsWith(g + '.')) })) : [];
  const atLimit = actuators.filter(a => { const v = vals[a.id]; return v !== undefined && Math.min(v - a.min, a.max - v) / (a.max - a.min) <= 0.005; });
  return (
    <div className="st-block lim">
      <h3>Joints and limits <span className="muted small">{atLimit.length ? `${atLimit.length} at a limit` : 'live, in firmware units'}</span></h3>
      {grouped ? (
        <div className="lim-legs">
          <div className="lim-head"><span /><span>hip</span><span>thigh</span><span>knee</span></div>
          {groups.map(({ g, list }) => (
            <div key={g} className="lim-leg"><span className="lim-l">{list[0].label.split(' ').slice(0, -1).join(' ')}</span>{list.map(a => <Gauge key={a.id} a={a} v={vals[a.id]} compact />)}</div>
          ))}
        </div>
      ) : actuators.map(a => <Gauge key={a.id} a={a} v={vals[a.id]} />)}
      <p className="muted small lim-src">Limits: {[...new Set(actuators.map(a => a.limitSource))].join(' · ')}</p>
    </div>
  );
}
