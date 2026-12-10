// Desktop side of phone sharing. The desktop stays the safety authority: guests can never arm; every
// guest command goes through the same checked path as the desktop's own sliders; if the controlling
// phone's heartbeat stops, the outputs stop.
import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { CONTROLLER_LOST_MS, RelayHost, type SharedState } from './relayClient';

export interface ShareBridge {
  setOut: (pin: 'D6' | 'D9', v: number) => void;
  stop: (why: string) => void;
  snapshot: () => SharedState;
}

function Qr({ text }: { text: string }) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), cells: string[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) cells.push(`M${c} ${r}h1v1h-1z`);
  return <svg className="hw-qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="QR code for the join link"><rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" /><path d={cells.join('')} fill="#000" /></svg>;
}

export function ShareControl({ bridge }: { bridge: React.RefObject<ShareBridge> }) {
  const [host, setHost] = useState<RelayHost | null>(null);
  const [now, setNow] = useState(0); // refreshed by the timers below; Date.now() is not called while rendering
  const [msg, setMsg] = useState('');
  const hostRef = useRef<RelayHost | null>(null);

  const start = () => {
    setMsg('');
    const h = new RelayHost({
      change: () => setNow(Date.now()),
      cmd: (_g, op, pin, val) => {
        if (op === 'stop') bridge.current.stop('Stopped from the phone.');
        else if ((op === 'set' && pin === 'D6') || (op === 'servo' && pin === 'D9')) { if (typeof val === 'number') bridge.current.setOut(pin, val); }
        // anything else (including any attempt to arm) is ignored
      },
      closed: why => { hostRef.current = null; setHost(null); setMsg(why === 'closed' ? 'Sharing ended.' : 'The relay closed the connection (' + why + ').'); },
    });
    hostRef.current = h; setHost(h);
  };
  const end = () => { hostRef.current?.close(); hostRef.current = null; setHost(null); };

  useEffect(() => {
    const id = setInterval(() => {
      const h = hostRef.current; if (!h) return;
      h.share(bridge.current.snapshot());
      for (const g of h.guests.values()) {
        if (g.role === 'control' && Date.now() - g.lastHb > CONTROLLER_LOST_MS) {
          bridge.current.stop(`${g.name} went quiet, so the outputs were stopped.`);
          h.setRole(g.gid, 'view');
        }
      }
      setNow(Date.now());
    }, 100);
    return () => { clearInterval(id); hostRef.current?.close(); };
  }, [bridge]);

  const url = host?.code ? `${location.origin}${location.pathname}#/hardware/join/${host.code}` : '';
  const left = host?.code ? Math.max(0, Math.ceil((host.codeExp - now) / 1000)) : 0;
  const guests = host ? [...host.guests.values()] : [];
  return (
    <section className="hw-card hw-share">
      <h2>Share with a phone</h2>
      {!host ? <>
        <p className="muted">A phone can watch the readings, or move the LED and servo if you allow it. Arming always stays here, at the computer the board is plugged into.</p>
        <button onClick={start}>Get a pairing code</button>
        {msg && <p className="muted small">{msg}</p>}
      </> : <>
        {host.code ? <div className="hw-pair">
          <Qr text={url} />
          <div><p>On the phone, scan the code or open <b>#/hardware/join</b> and enter</p><p className="hw-code">{host.code.slice(0, 3)} {host.code.slice(3)}</p><p className="muted small">Works once · {left} s left</p></div>
        </div> : <p><button onClick={() => host.newCode()}>New pairing code</button></p>}
        {guests.length > 0 && <ul className="hw-guests">{guests.map(g => (
          <li key={g.gid}>
            <b>{g.name}</b>
            {g.role === 'pending' ? <>
              <span className="muted"> wants to join</span>
              <button onClick={() => host.accept(g.gid, 'view')}>Allow watching</button>
              <button onClick={() => host.accept(g.gid, 'control')} disabled={guests.some(x => x.role === 'control')}>Allow control</button>
              <button className="ghost" onClick={() => host.reject(g.gid)}>Refuse</button>
            </> : <>
              <span className={'hw-role ' + g.role}>{g.role === 'control' ? 'can control' : 'watching'}</span>
              {g.role === 'control' ? <button onClick={() => host.setRole(g.gid, 'view')}>Watch only</button> : <button onClick={() => host.setRole(g.gid, 'control')} disabled={guests.some(x => x.role === 'control')}>Allow control</button>}
              <button className="ghost" onClick={() => { if (g.role === 'control') bridge.current.stop(`Removed ${g.name}.`); host.kick(g.gid); }}>Remove</button>
            </>}
          </li>))}</ul>}
        <button className="ghost" onClick={end}>Stop sharing</button>
      </>}
    </section>
  );
}
