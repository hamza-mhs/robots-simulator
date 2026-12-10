import { useEffect, useRef, useState } from 'react';
import { onRemote, remoteAvailable, remoteSend } from './remote';

/** A thumb pad: reports x/y in −1…1 while touched (pointer events, so it works with touch, pen and mouse). */
function Pad({ label, sub, onMove, onEnd }: { label: string; sub: string; onMove: (x: number, y: number) => void; onEnd: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<[number, number] | null>(null);
  const at = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    setKnob([x, y]); onMove(x, y);
  };
  return (
    <div className="rm-pad-wrap">
      <div ref={ref} className={knob ? 'rm-pad on' : 'rm-pad'} role="slider" aria-label={label}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
        onPointerMove={e => { if (knob) at(e); }}
        onPointerUp={() => { setKnob(null); onEnd(); }} onPointerCancel={() => { setKnob(null); onEnd(); }}>
        <div className="rm-cross" />
        <div className="rm-knob" style={{ transform: `translate(${(knob?.[0] ?? 0) * 38}%, ${(knob?.[1] ?? 0) * 38}%)` }} />
      </div>
      <div className="rm-pad-label">{label}<span>{sub}</span></div>
    </div>
  );
}

export function RemotePage() {
  const [tel, setTel] = useState<{ x: number; z: number; hdg: number; lines: string[]; at: number } | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const [armed, setArmed] = useState(false);
  const [toggles, setToggles] = useState({ telemetry: true, balance: true });
  const drive = useRef({ v: 0, w: 0, active: false }), head = useRef({ pan: 0, tilt: 0, active: false });
  const ok = remoteAvailable();

  useEffect(() => {
    document.title = 'Robot remote';
    const off = onRemote(m => { if (m.from === 'sim' && m.kind === 'telemetry') setTel({ x: m.x, z: m.z, hdg: m.hdg, lines: m.lines, at: performance.now() }); });
    // 15 Hz while a pad is held; a heartbeat otherwise so the simulation knows the phone is here
    let beat = 0;
    const id = window.setInterval(() => {
      setNow(performance.now());
      if (drive.current.active) remoteSend({ kind: 'drive', v: drive.current.v, w: drive.current.w }, 'phone');
      if (head.current.active) remoteSend({ kind: 'head', pan: head.current.pan, tilt: head.current.tilt, manual: true }, 'phone');
      if (++beat % 15 === 0) remoteSend({ kind: 'hello' }, 'phone');
    }, 66);
    remoteSend({ kind: 'hello' }, 'phone');
    return () => { off(); window.clearInterval(id); };
  }, []);

  const live = !!tel && now - tel.at < 2000;
  const act = (id: string) => remoteSend({ kind: 'act', id }, 'phone');
  const tog = (id: 'telemetry' | 'balance') => { const on = !toggles[id]; setToggles({ ...toggles, [id]: on }); remoteSend({ kind: 'toggle', id, on }, 'phone'); };

  if (!ok) return (
    <div className="rm"><div className="rm-card rm-help">
      <h1>Phone remote</h1>
      <p>This page needs the dev server. On your PC, in the app folder, run:</p>
      <pre>npm run remote</pre>
      <p>Then open the address it prints (<b>Network:</b> …:5173) on your phone, add <b>#/remote</b>, and keep the robot open in Run mode on the PC.</p>
    </div></div>
  );

  return (
    <div className="rm">
      <header className="rm-top">
        <div><b>Robot remote</b><span className={live ? 'rm-dot live' : 'rm-dot'} />{live ? 'Connected to the simulation' : 'Waiting for the simulation… open the robot in Run mode on your PC'}</div>
      </header>
      <section className="rm-card rm-tel" aria-live="polite">
        <div><span>X</span>{tel ? tel.x.toFixed(2) : '—'} m</div><div><span>Z</span>{tel ? tel.z.toFixed(2) : '—'} m</div><div><span>HDG</span>{tel ? tel.hdg.toFixed(0) : '—'}°</div>
        {tel?.lines.map(l => <p key={l}>{l}</p>)}
      </section>
      <section className="rm-pads">
        <Pad label="Drive" sub="up = forward · sideways = turn" onMove={(x, y) => { drive.current = { v: -y, w: x, active: true }; }} onEnd={() => { drive.current = { v: 0, w: 0, active: false }; remoteSend({ kind: 'drive', v: 0, w: 0 }, 'phone'); }} />
        <Pad label="Head" sub="let go = back to tracking" onMove={(x, y) => { head.current = { pan: -x, tilt: -y, active: true }; }} onEnd={() => { head.current.active = false; }} />
      </section>
      <section className="rm-row">
        {[['dance', 'Dance'], ['wave', 'Wave'], ['look', 'Look'], ['turn', 'Turn'], ['talk', 'Talk']].map(([id, l]) => <button key={id} className="rm-btn" onClick={() => act(id)}>{l}</button>)}
      </section>
      <section className="rm-card rm-laser">
        <label className="rm-switch"><input type="checkbox" checked={armed} onChange={e => { setArmed(e.target.checked); remoteSend({ kind: 'laser', arm: e.target.checked }, 'phone'); }} /><span />Arm laser</label>
        <button className="rm-fire" disabled={!armed} onClick={() => remoteSend({ kind: 'laser', fire: true }, 'phone')}>Fire 2 s</button>
      </section>
      <section className="rm-row rm-toggles">
        <button className={toggles.telemetry ? 'rm-chip on' : 'rm-chip'} aria-pressed={toggles.telemetry} onClick={() => tog('telemetry')}>Telemetry</button>
        <button className={toggles.balance ? 'rm-chip on' : 'rm-chip'} aria-pressed={toggles.balance} onClick={() => tog('balance')}>Balance overlay</button>
      </section>
    </div>
  );
}
export default RemotePage;
