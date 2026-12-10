// The Calibration tab (data and rules live in ./calibration.ts).
import { useState } from 'react';
import { CALIBRATION, compare, loadMeasurements, saveMeasurements, type Measurement } from './calibration';

export function CalibrationTab({ projectId }: { projectId: string }) {
  const params = CALIBRATION[projectId] ?? [];
  const [m, setM] = useState(() => loadMeasurements(projectId));
  const [draft, setDraft] = useState<Record<string, { v: string; inst: string }>>({});
  const n = params.filter(p => m[p.id]).length;
  const put = (id: string, x: Measurement | null) => { const next = { ...m }; if (x) next[id] = x; else delete next[id]; setM(next); saveMeasurements(projectId, next); };
  return (
    <div className="st-tab cal">
      <p className="st-say"><b>{n} of {params.length}</b> measured on your build. The simulator uses the model values; your measurements are kept here and exported with the pack. A hardware-validation claim needs these, never the model numbers alone.</p>
      <div className="cal-rows">
        {params.map(p => {
          const x = m[p.id], d = draft[p.id] ?? { v: '', inst: '' }, c = x ? compare(p, x.value) : null;
          return (
            <div key={p.id} className={'cal-row' + (c?.out ? ' out' : x ? ' ok' : '')}>
              <div className="cal-what"><b>{p.label}</b><span className="muted small">{p.how}</span></div>
              <div className="cal-model"><span className="cal-v">{p.model} {p.unit}</span><span className={'cal-src s-' + p.source}>{p.source}</span><span className="muted small">{p.ref}</span></div>
              {x ? (
                <div className="cal-meas">
                  <span className="cal-v">{x.value} {p.unit}</span>
                  <span className={c!.out ? 'cal-bad' : 'cal-good'}>{(c!.d * 100 >= 0 ? '+' : '') + (c!.d * 100).toFixed(1)} % {c!.out ? `(more than ±${p.tol * 100} %)` : ''}</span>
                  <span className="muted small">{x.date} · {x.instrument || 'instrument not given'}</span>
                  <button className="link small" onClick={() => put(p.id, null)}>Remove</button>
                </div>
              ) : (
                <form className="cal-meas" onSubmit={e => { e.preventDefault(); const v = Number(d.v.replace(',', '.')); if (!isFinite(v) || v <= 0) return; put(p.id, { value: v, date: new Date().toISOString().slice(0, 10), instrument: d.inst.trim().slice(0, 60) }); setDraft(x => ({ ...x, [p.id]: { v: '', inst: '' } })); }}>
                  <label className="sr-only" htmlFor={'cal-' + p.id}>{p.label}, measured, in {p.unit}</label>
                  <input id={'cal-' + p.id} inputMode="decimal" placeholder={`measured ${p.unit}`} value={d.v} onChange={e => setDraft(x => ({ ...x, [p.id]: { ...d, v: e.target.value } }))} />
                  <input aria-label="Instrument" placeholder="instrument (e.g. calipers)" value={d.inst} onChange={e => setDraft(x => ({ ...x, [p.id]: { ...d, inst: e.target.value } }))} />
                  <button className="ghost small" type="submit" disabled={!d.v.trim()}>Save</button>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
