// #/hardware/join[/code]: the phone side of sharing. It shows what the desktop shares and, with control,
// sends LED / servo / STOP requests. It can never arm the board.
import { useEffect, useRef, useState } from 'react';
import { RelayGuest, relayConfigured } from './relayClient';

export function HardwareJoin({ code: initial }: { code?: string }) {
  const [code, setCode] = useState(/^\d{6}$/.test(initial ?? '') ? initial! : '');
  const [name, setName] = useState(() => { try { return localStorage.getItem('cl-hw-name') ?? ''; } catch { return ''; } });
  const [guest, setGuest] = useState<RelayGuest | null>(null);
  const [ended, setEnded] = useState('');
  const [now, setNow] = useState(0); // refreshed by the timers below; Date.now() is not called while rendering
  const last = useRef<{ D6?: number; D9?: number }>({});
  const pending = useRef<{ D6?: number; D9?: number }>({});

  useEffect(() => { document.title = 'Join a board · CircuitLab'; }, []);
  useEffect(() => () => guest?.close(), [guest]);
  useEffect(() => { // send the newest slider value at most every 80 ms
    const id = setInterval(() => {
      if (!guest || guest.role !== 'control') return;
      for (const pin of ['D6', 'D9'] as const) {
        const v = pending.current[pin];
        if (v !== undefined && v !== last.current[pin]) { guest.cmd(pin === 'D6' ? 'set' : 'servo', pin, v); last.current[pin] = v; }
      }
      setNow(Date.now());
    }, 80);
    return () => clearInterval(id);
  }, [guest]);

  if (!relayConfigured()) return (
    <div className="hw"><div className="page-head"><h1>Join a board</h1><p>Phone sharing isn't set up on this copy of CircuitLab (it needs a relay server).</p></div></div>
  );

  const join = () => {
    try { localStorage.setItem('cl-hw-name', name); } catch { /* private mode */ }
    setEnded('');
    setGuest(new RelayGuest(code, name.trim(), { change: () => setNow(Date.now()), ended: why => setEnded(why) }));
  };
  const s = guest?.state, fresh = guest && now - guest.stateAt < 1500;

  if (!guest || guest.role === 'ended') return (
    <div className="hw hw-join">
      <div className="page-head"><h1>Join a board</h1><p>Enter the code shown on the computer the board is plugged into.</p></div>
      <form className="hw-card" onSubmit={e => { e.preventDefault(); join(); }}>
        <label>Code<input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required /></label>
        <label>Your name (shown on the computer)<input value={name} maxLength={24} onChange={e => setName(e.target.value)} required /></label>
        <button className="primary" disabled={!/^\d{6}$/.test(code) || !name.trim()}>Join</button>
        {ended && <p className="hw-problem" role="alert">{ended}</p>}
      </form>
    </div>
  );

  const control = guest.role === 'control', armed = !!s?.armed;
  return (
    <div className="hw hw-join">
      <div className="page-head"><h1>{s?.dev ?? 'Board'}</h1>
        {s?.sim && <p className="hw-warn">Simulated board: nothing physical is connected.</p>}
        <p aria-live="polite">{guest.role === 'connecting' ? 'Connecting…' : guest.role === 'pending' ? 'Waiting for the person at the computer to let you in…' : control ? (armed ? 'You can control the outputs.' : 'You can control the outputs once the computer arms the board.') : 'Watching.'}</p>
      </div>
      {guest.role !== 'pending' && guest.role !== 'connecting' && <>
        <section className="hw-card">
          <div className="hw-readout">
            <div><span>Light · A0</span><b>{s?.a0 ?? '—'}</b><small>{fresh ? 'live' : 'no data'}</small></div>
            <div><span>LED</span><b className="dim">{s ? Math.round(s.led / 2.55) + ' %' : '—'}</b></div>
            <div><span>Servo</span><b className="dim">{s?.servo == null ? 'limp' : s.servo + '°'}</b></div>
          </div>
          <p className={'hw-state ' + (armed ? 'armed' : 'safe')}>{armed ? 'ARMED' : 'Outputs off'}</p>
        </section>
        {control && <section className={'hw-card hw-out' + (armed ? '' : ' off')}>
          <label className="hw-slider">LED <input type="range" min={0} max={255} disabled={!armed} defaultValue={0} onChange={e => { pending.current.D6 = +e.target.value; }} /></label>
          <label className="hw-slider">Servo <input type="range" min={15} max={165} disabled={!armed} defaultValue={90} onChange={e => { pending.current.D9 = +e.target.value; }} /></label>
          <button className="hw-stop big" onClick={() => { guest.cmd('stop'); pending.current = {}; last.current = {}; }}>STOP</button>
        </section>}
      </>}
      <p className="hw-leave"><button className="ghost" onClick={() => { guest.close(); setGuest(null); }}>Leave</button></p>
    </div>
  );
}
export default HardwareJoin;
