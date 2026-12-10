// #/hardware: a real Arduino over Web Serial, or the same protocol against a simulated board.
// Spec 06 rules this page keeps: connect only by a user gesture; confirm the board against a manifest
// before anything can move; outputs only after an explicit ARM; STOP always one key away; leaving,
// hiding the tab or unplugging makes outputs safe; never flash firmware from the browser.
import { useCallback, useEffect, useRef, useState } from 'react';
import { HostSession, type DeviceInfo, type SessionState } from './session';
import type { PinCap } from './protocol';
import { confirmDevice, UNO_STARTER } from './manifests';
import { openSerial, openSim, serialSupport, type Link, type SimBoard } from './links';
import { relayConfigured } from './relayClient';
import { ShareControl, type ShareBridge } from './ShareControl';
import inoSrc from '../../firmware/circuitlab_uno/circuitlab_uno.ino?raw';
import cldpSrc from '../../firmware/circuitlab_uno/cldp.h?raw';

const M = UNO_STARTER;
const LUX = [10, 100, 300, 1000, 10000];
const luxName: Record<number, string> = { 10: 'Dim room', 100: 'Living room', 300: 'Office', 1000: 'Overcast day', 10000: 'Daylight' };
type Phase = 'idle' | 'opening' | 'waiting' | 'ready' | 'failed';
interface LogLine { dir: 'in' | 'out' | 'note'; text: string; t: number }

async function downloadFirmware() {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  const d = z.folder('circuitlab_uno')!;
  d.file('circuitlab_uno.ino', inoSrc);
  d.file('cldp.h', cldpSrc);
  d.file('README.txt', [
    'CircuitLab Uno sensor starter firmware',
    '',
    '1. Open circuitlab_uno/circuitlab_uno.ino in the Arduino IDE (keep cldp.h next to it).',
    '2. Tools > Board: Arduino Uno. Tools > Port: your board. Upload.',
    '3. Close the Serial Monitor: only one program can use the port at a time.',
    '4. In CircuitLab, open Build > Hardware and press "Connect a board".',
    '',
    'Wiring: ' + M.wiring.map(w => `${w.from} -> ${w.to}`).join('; '),
    '',
    ...M.safety.map(s => '- ' + s),
  ].join('\n'));
  const blob = await z.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'circuitlab_uno.zip'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function Chart({ samples, model, now }: { samples: { t: number; v: number }[]; model: number; now: number }) {
  const W = 560, H = 150, span = 10_000;
  const x = (t: number) => W - ((now - t) / span) * W, y = (v: number) => H - 6 - (v / 1023) * (H - 12);
  const pts = samples.filter(s => now - s.t <= span).map(s => `${x(s.t).toFixed(1)},${y(s.v).toFixed(1)}`).join(' ');
  return (
    <svg className="hw-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Last 10 seconds of A0 readings; the model predicts ${model}.`}>
      {[0, 256, 512, 768, 1023].map(v => <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="hw-grid" />)}
      <line x1={0} x2={W} y1={y(model)} y2={y(model)} className="hw-model" />
      {pts && <polyline points={pts} className="hw-trace" />}
    </svg>
  );
}

/** LED glow and servo horn, drawn from what the board has confirmed (not from the sliders). */
function BoardView({ led, servo }: { led: number; servo: number | null }) {
  const a = servo === null ? 90 : servo;
  return (
    <svg className="hw-board" viewBox="0 0 220 110" role="img" aria-label={`LED at ${Math.round(led / 2.55)} %; servo ${servo === null ? 'not driven' : `at ${servo}°`}.`}>
      <circle cx={52} cy={52} r={30} fill="#ff5a4e" opacity={0.08 + 0.55 * (led / 255)} filter="url(#hwglow)" />
      <defs><filter id="hwglow"><feGaussianBlur stdDeviation={8} /></filter></defs>
      <path d="M40 66V44a12 12 0 0124 0v22z" fill={led > 0 ? '#ff6b5e' : '#5a2a28'} stroke="#8a3d39" />
      <rect x={36} y={66} width={32} height={5} rx={1.5} fill="#5a2a28" />
      <text x={52} y={96} className="hw-lbl">LED · D6</text>
      <rect x={124} y={34} width={64} height={36} rx={4} fill="#1d4f8f" stroke="#2c66b0" />
      <circle cx={170} cy={52} r={7} fill="#e8e8ea" />
      {/* 90° points up; the horn is faded while the servo gets no pulses */}
      <g transform={`rotate(${90 - a} 170 52)`} opacity={servo === null ? 0.4 : 1}>
        <rect x={166.5} y={22} width={7} height={34} rx={3.5} fill="#f4f4f5" />
      </g>
      <circle cx={170} cy={52} r={2.5} fill="#9a9aa2" />
      <text x={156} y={96} className="hw-lbl">{servo === null ? 'Servo · D9 · limp' : `Servo · D9 · ${servo}°`}</text>
    </svg>
  );
}

export function HardwarePage() {
  const support = serialSupport();
  const [phase, setPhase] = useState<Phase>('idle');
  const [kind, setKind] = useState<'serial' | 'sim' | null>(null);
  const [state, setState] = useState<SessionState>('connecting');
  const [problem, setProblem] = useState<string>('');
  const [faults, setFaults] = useState<{ code: string; text: string; t: number }[]>([]);
  // what the page renders, copied from the session (which lives in refs) by pump()
  const [view, setView] = useState<{ info: DeviceInfo | null; caps: PinCap[]; samples: { t: number; v: number }[]; log: LogLine[]; now: number }>({ info: null, caps: [], samples: [], log: [], now: 0 });
  const [lux, setLux] = useState(100);
  const [showTel, setShowTel] = useState(false);
  const [desiredUi, setDesiredUi] = useState<{ D6: number; D9: number | null }>({ D6: 0, D9: null });
  const [confirmed, setConfirmed] = useState<{ D6: number; D9: number | null }>({ D6: 0, D9: null });
  const session = useRef<HostSession | null>(null), link = useRef<Link | null>(null);
  const samples = useRef<{ t: number; v: number }[]>([]);
  const log = useRef<LogLine[]>([]);
  const bridge = useRef<ShareBridge>(null as unknown as ShareBridge);
  const desired = useRef<Record<string, number | undefined>>({}), sent = useRef<Record<string, number | undefined>>({}), inflight = useRef<Record<string, boolean>>({});

  useEffect(() => { document.title = 'Hardware · CircuitLab'; }, []);
  const pump = useCallback(() => { const x = session.current; setView({ info: x?.info ?? null, caps: x?.caps ?? [], samples: samples.current.slice(), log: log.current, now: performance.now() }); }, []);
  const note = (text: string) => { log.current = [...log.current.slice(-79), { dir: 'note', text, t: Date.now() }]; };
  useEffect(() => { const id = setInterval(pump, 100); return () => clearInterval(id); }, [pump]);
  const safeUi = useCallback(() => { desired.current = {}; sent.current = {}; setDesiredUi({ D6: 0, D9: null }); setConfirmed({ D6: 0, D9: null }); }, []);

  const disconnect = useCallback(async (why?: string) => {
    const s = session.current, l = link.current;
    session.current = null; link.current = null;
    if (s) { if (s.state === 'armed') await s.stop(); s.close(); }
    if (l) await l.close();
    safeUi(); setPhase('idle'); setKind(null);
    if (why) setProblem(why);
  }, [safeUi]);

  const connect = async (k: 'serial' | 'sim') => {
    setProblem(''); setFaults([]); log.current = []; samples.current = []; safeUi();
    setPhase('opening'); setKind(k);
    let l: Link;
    try { l = k === 'sim' ? openSim(M) : await openSerial(M.baud); }
    catch (e) {
      setPhase('idle'); setKind(null);
      const n = (e as Error).name;
      if (n === 'NotFoundError') return; // picker cancelled
      setProblem(n === 'InvalidStateError' || n === 'NetworkError' ? 'That port is busy. Close the Arduino IDE\'s Serial Monitor (or any other program using the board) and try again.' : 'Couldn\'t open the port: ' + (e as Error).message);
      return;
    }
    const s = new HostSession(line => l.write(line), {
      state: st => { setState(st); if (st === 'safe') safeUi(); pump(); },
      info: () => pump(),
      telemetry: (t, v) => { if (v.A0 !== undefined) { samples.current.push({ t, v: v.A0 }); if (samples.current.length > 200) samples.current.shift(); } },
      fault: (code, text) => { setFaults(f => [...f.slice(-4), { code, text, t: Date.now() }]); if (code === 'reset' || code === 'desync' || code === 'wdt') safeUi(); },
      log: (dir, text) => { log.current = [...log.current.slice(-79), { dir, text, t: Date.now() }]; },
    });
    l.onData = c => s.receive(c);
    l.onClose = why => { void disconnect(why); };
    session.current = s; link.current = l;
    setPhase('waiting'); setState(s.state);
    note(k === 'serial' ? 'Port open. An Uno restarts when the port opens; waiting for it to say hello…' : 'Simulated board starting…');
    const until = (ms: number) => new Promise<boolean>(res => { const t0 = performance.now(); const id = setInterval(() => { if (s.info && s.state !== 'connecting') { clearInterval(id); res(true); } else if (performance.now() - t0 > ms || session.current !== s) { clearInterval(id); res(false); } }, 50); });
    if (!(await until(2500))) {
      if (session.current !== s) return;
      note('No hello yet; asking the board to identify itself.');
      s.hello().catch(() => {});
      if (!(await until(2000))) {
        if (session.current !== s) return;
        await disconnect();
        setPhase('failed');
        setProblem('The board didn\'t answer in CircuitLab\'s protocol. Upload the CircuitLab starter firmware (below), close the Serial Monitor, and connect again. If you chose the wrong port, pick the one that appears when you plug the Uno in.');
        return;
      }
    }
    setPhase('ready');
  };

  // Outputs: send only the latest value per pin, one request in flight per pin.
  useEffect(() => {
    const id = setInterval(() => {
      const s = session.current;
      if (!s || s.state !== 'armed') return;
      for (const pin of Object.keys(desired.current)) {
        const v = desired.current[pin];
        if (v === undefined || v === sent.current[pin] || inflight.current[pin]) continue;
        inflight.current[pin] = true;
        s.output(pin, v).then(() => { sent.current[pin] = v; setConfirmed(c => ({ ...c, [pin]: v })); })
          .catch(e => setFaults(f => [...f.slice(-4), { code: 'cmd', text: (e as Error).message, t: Date.now() }]))
          .finally(() => { inflight.current[pin] = false; });
      }
    }, 50);
    return () => clearInterval(id);
  }, []);

  // Make outputs safe when the user leaves: hidden tab, page close, route change, unmount.
  useEffect(() => {
    const hide = () => { if (document.hidden && session.current?.state === 'armed') { void session.current.stop(); note('Tab hidden: outputs stopped.'); } };
    const bye = () => { if (session.current?.state === 'armed') void session.current.stop(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && session.current) { void session.current.stop(); } };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', bye);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', bye); window.removeEventListener('keydown', key); void disconnect(); };
  }, [disconnect]);

  // Simulated light follows the chosen light level.
  useEffect(() => { if (link.current?.kind === 'sim') (link.current as SimBoard).env.lux = lux; }, [lux, phase]);

  const check = view.info ? confirmDevice(M, view.info, view.caps) : null;
  const armed = state === 'armed';
  const last = view.samples[view.samples.length - 1];
  const stale = phase === 'ready' && (!last || view.now - last.t > 1500);
  const model = M.model('A0', { lux });
  const setOut = (pin: 'D6' | 'D9', v: number) => { desired.current[pin] = v; setDesiredUi(d => ({ ...d, [pin]: v })); };
  const arm = async () => { const s = session.current; if (!s) return; safeUi(); try { await s.arm(); note('Armed. The board will make itself safe if it stops hearing from this tab for 0.5 s.'); } catch (e) { setFaults(f => [...f.slice(-4), { code: 'arm', text: (e as Error).message, t: Date.now() }]); } };
  const stop = () => { const s = session.current; if (s) { void s.stop(); safeUi(); } };
  useEffect(() => {
    bridge.current = {
      setOut: (pin, v) => { if (session.current?.state === 'armed') setOut(pin, v); },
      stop: why => { note(why); stop(); },
      snapshot: () => ({ dev: view.info?.dev ?? '', sim: kind === 'sim', armed, a0: last ? last.v : null, led: confirmed.D6, servo: confirmed.D9 }),
    };
  });
  const lines = view.log.filter(l => showTel || !/^\$CL1,(TEL|HB),/.test(l.text));

  return (
    <div className="hw">
      <div className="page-head">
        <h1>Hardware</h1>
        <p>Plug in a real Arduino Uno, read its light sensor next to the simulation, and drive its LED and servo. Nothing moves until you press <b>Arm</b>.</p>
      </div>

      {phase !== 'ready' && phase !== 'waiting' && (
        <div className="hw-start">
          <section className="hw-card">
            <h2>USB board</h2>
            <p className="muted">An Uno running the CircuitLab starter firmware: light sensor on A0, LED on D6, small servo on D9.</p>
            {support.ok
              ? <button className="primary" disabled={phase === 'opening'} onClick={() => void connect('serial')}>{phase === 'opening' && kind === 'serial' ? 'Choose the port…' : 'Connect a board'}</button>
              : <p className="hw-warn" role="note">{support.why}</p>}
            <ol className="hw-steps">
              <li><button className="link" onClick={() => void downloadFirmware()}>Download the starter firmware</button> and upload it with the Arduino IDE. CircuitLab never writes firmware to your board.</li>
              <li>Wire it as shown under <b>Wiring</b> below.</li>
              <li>Close the IDE's Serial Monitor, then connect.</li>
            </ol>
          </section>
          <section className="hw-card">
            <h2>Simulated board</h2>
            <p className="muted">The same protocol and firmware rules, running in this page. Use it to learn the controls, or when you have no board with you.</p>
            <button disabled={phase === 'opening'} onClick={() => void connect('sim')}>Start a simulated board</button>
          </section>
          {problem && <p className="hw-problem" role="alert">{problem}</p>}
        </div>
      )}

      {(phase === 'waiting' || phase === 'ready') && (
        <>
          <div className={'hw-bar' + (kind === 'sim' ? ' sim' : '') + (armed ? ' armed' : '')}>
            <span className="hw-src">{kind === 'sim' ? 'Simulated board: nothing physical is connected' : 'USB board'}</span>
            <span className={'hw-state ' + state} aria-live="polite">{phase === 'waiting' ? 'Waiting for the board…' : armed ? 'ARMED: outputs live' : state === 'safe' ? 'Safe: outputs off' : 'Connected: outputs off'}</span>
            <span className="hw-bar-gap" />
            <button className="hw-stop" onClick={stop} title="Stop all outputs (Esc)">STOP <kbd>Esc</kbd></button>
            <button className="ghost" onClick={() => void disconnect()}>Disconnect</button>
          </div>

          <div className="hw-grid">
            <section className="hw-card">
              <h2>Board</h2>
              {view.info ? <>
                <p className="hw-id"><code>{view.info.dev}</code> · {view.info.board} · firmware <code>{view.info.fw}</code></p>
                {check?.ok
                  ? <p className="hw-ok">Matches the {M.name}: {M.caps.map(c => `${c.pin} ${c.what ?? c.mode}`).join(', ')}.</p>
                  : <div className="hw-problem" role="alert"><b>This isn't the board this page expects, so it can't be armed:</b><ul>{check?.problems.map(p => <li key={p}>{p}</li>)}</ul><button className="link" onClick={() => void downloadFirmware()}>Get the starter firmware</button></div>}
                <div className="hw-arm">
                  {!armed
                    ? <button className="primary" disabled={!check?.ok || phase !== 'ready'} onClick={() => void arm()}>Arm outputs</button>
                    : <span className="hw-armed-note">Armed by this tab. Hiding the tab, closing it or pulling the cable turns everything off.</span>}
                </div>
              </> : <p className="muted">Waiting for the board to identify itself…</p>}
            </section>

            <section className="hw-card hw-tel">
              <div className="hw-tel-head">
                <h2>Light sensor · A0</h2>
                <label className="hw-lux">{kind === 'sim' ? 'Simulated light' : 'Light where you are'}
                  <select value={lux} onChange={e => setLux(+e.target.value)}>{LUX.map(l => <option key={l} value={l}>{luxName[l]} ({l.toLocaleString('en-GB')} lx)</option>)}</select>
                </label>
              </div>
              <div className="hw-readout">
                <div><span>Board</span><b>{last ? last.v : '—'}</b><small>{last ? (last.v * 5 / 1023).toFixed(2) + ' V' : ''}</small></div>
                <div><span>Model</span><b className="dim">{model}</b><small>{(model * 5 / 1023).toFixed(2)} V</small></div>
                <div><span>Difference</span><b className="dim">{last ? (last.v - model > 0 ? '+' : '') + (last.v - model) : '—'}</b><small>{last ? Math.round(Math.abs(last.v - model) / 10.23) + ' % of full scale' : ''}</small></div>
              </div>
              <Chart samples={view.samples} model={model} now={view.now} />
              {stale && <p className="hw-warn" role="status">No readings for over a second. Is the cable still in?</p>}
              <p className="muted small">{M.modelNote}</p>
            </section>

            <section className={'hw-card hw-out' + (armed ? '' : ' off')}>
              <h2>Outputs</h2>
              <BoardView led={confirmed.D6} servo={confirmed.D9} />
              <label className="hw-slider">LED brightness <output>{Math.round(desiredUi.D6 / 2.55)} %</output>
                <input type="range" min={0} max={255} value={desiredUi.D6} disabled={!armed} onChange={e => setOut('D6', +e.target.value)} />
              </label>
              <label className="hw-slider">Servo angle <output>{desiredUi.D9 === null ? 'not driven' : desiredUi.D9 + '°'}</output>
                <input type="range" min={15} max={165} value={desiredUi.D9 ?? 90} disabled={!armed} onChange={e => setOut('D9', +e.target.value)} />
              </label>
              <p className="muted small">{armed ? 'The picture shows what the board has confirmed, not just what you asked for.' : 'Arm the board to use these. They start off every time you arm.'}</p>
            </section>
          </div>

          {faults.length > 0 && <ul className="hw-faults" aria-live="polite">{faults.map(f => <li key={f.t + f.code}><b>{f.code}</b> {f.text}</li>)}</ul>}

          {relayConfigured() && phase === 'ready' && <ShareControl bridge={bridge} />}

          <details className="hw-card hw-log">
            <summary>Protocol log <span className="muted small">the exact text going over the cable</span></summary>
            <label className="small"><input type="checkbox" checked={showTel} onChange={e => setShowTel(e.target.checked)} /> include telemetry and heartbeats</label>
            <pre>{lines.slice(-40).map((l, i) => <div key={i} className={'hw-l ' + l.dir}>{l.dir === 'in' ? '← ' : l.dir === 'out' ? '→ ' : '· '}{l.text}</div>)}</pre>
          </details>
        </>
      )}

      <details className="hw-card hw-wiring">
        <summary>Wiring and safety · {M.name}</summary>
        <div className="hw-wiring-cols">
          <div><h3>Parts</h3><ul>{M.parts.map(p => <li key={p.ref}><code>{p.ref}</code> {p.part}{p.value ? ` (${p.value})` : ''}</li>)}</ul></div>
          <div><h3>Connections</h3><ul>{M.wiring.map(w => <li key={w.from + w.to}><code>{w.from}</code> → <code>{w.to}</code>{w.note ? <span className="muted"> · {w.note}</span> : ''}</li>)}</ul></div>
        </div>
        <h3>Before you arm</h3>
        <ul>{M.safety.map(x => <li key={x}>{x}</li>)}</ul>
      </details>
    </div>
  );
}
export default HardwarePage;
