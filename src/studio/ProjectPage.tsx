import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { inline } from '../ui/Rich';
import { PROJECTS, projectById } from './projects';
import { WIRE_CSS, displayName, partsList, readings } from './core';
import { RemoteInvite } from './RemoteInvite';
import { projectFidelity } from '../content/fidelity';
import { projectStatus, STATUS } from '../content/status';
import { FidelityBadge } from '../ui/FidelityBadge';
import { Viewer, canvasTheme, studioLight, type CanvasTheme, type CamView, type Hover, type Mode, type ViewerApi } from './Viewer';
import { RobotViews } from './RobotViews';
import { download3mf, downloadBom, downloadCode, downloadText, downloadGlb, downloadPack, downloadStl, printChecks } from './downloads';
import type { ProjectDef, PartInfo } from './types';
import { checkProject } from './electric';
import { Sequence, SystemDiagram } from './SystemDiagram';
import { buyFor } from './buy';
import { JointLimits } from './Limits';
import { CALIBRATION } from './calibration';
import { CalibrationTab } from './CalibrationTab';
import { Slider, Switch, Tip } from '../ui/kit';

const CAT_LABEL: Record<PartInfo['cat'], string> = { brain: 'Brains & boards', motor: 'Motors', sensor: 'Sensors', power: 'Power', screen: 'Screens & sound', printed: '3D-printed parts', hardware: 'Nuts, bolts & bits' };

export function ProjectPage({ id }: { id: string }) {
  const p = projectById(id);
  if (!p) return <div className="page-head"><h1>Project not found</h1><p><a href="#/projects">All robots</a></p></div>;
  return <Studio key={p.id} p={p} />;
}

function Studio({ p }: { p: ProjectDef }) {
  const [mode, setMode] = useState<Mode>('build');
  const [overview, setOverview] = useState(true);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [explode, setExplode] = useState(0);
  const [callouts, setCallouts] = useState(false);
  const exAnim = useRef(0);
  const exNow = useRef(0); exNow.current = explode;
  const playExplode = (to?: number) => {
    cancelAnimationFrame(exAnim.current);
    const from = exNow.current;
    const target = to ?? (from > 0.5 ? 0 : 1), t0 = performance.now(), dur = 2200;
    const tick = (now: number) => { const k = Math.min(1, (now - t0) / dur); setExplode(from + (target - from) * k); if (k < 1) exAnim.current = requestAnimationFrame(tick); };
    exAnim.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(exAnim.current), []);
  const [hover, setHover] = useState<Hover | null>(null);
  const [pinned, setPinned] = useState<Hover | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [status, setStatus] = useState({ status: '', load: 0 });
  const [tab, setTab] = useState<'how' | 'power' | 'code' | 'parts' | 'breaks' | 'cal'>('how');
  const [flow, setFlow] = useState(false);
  const [xray, setXray] = useState(false);
  const [theme, setTheme] = useState<CanvasTheme>(canvasTheme);
  const [studio, setStudio] = useState(studioLight);
  const light = theme === 'gray';
  const [ghosts, setGhosts] = useState<Set<string>>(() => new Set());
  const toggleGhost = (id: string) => setGhosts(g => { const n = new Set(g); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const api = useRef<ViewerApi | null>(null);
  const [params, setParams] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(0);
  const S = p.steps[step];

  useEffect(() => { if (!playing || mode !== 'build') return; if (step >= p.steps.length - 1) { setPlaying(false); return; } const h = setTimeout(() => setStep(s => s + 1), 5200); return () => clearTimeout(h); }, [playing, step, mode, p.steps.length]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,textarea,select')) return; if (e.key === 'ArrowRight') { setMode('build'); setStep(s => Math.min(p.steps.length - 1, s + 1)); } if (e.key === 'ArrowLeft') { setMode('build'); setStep(s => Math.max(0, s - 1)); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [p.steps.length]);

  const built = api.current?.built;
  const getRun = useCallback(() => api.current?.built.run, []);
  const reads = useMemo(() => (built ? readings(p, built.asm, step, mode === 'run', status.load) : []), [built, p, step, mode, status.load, ready]);
  const elec = useMemo(() => checkProject(p, built?.asm), [p, built, ready]);
  const nBad = elec.checks.filter(c => c.level === 'fail').length, nWarn = elec.checks.filter(c => c.level === 'warn').length;
  const goTab = (t: typeof tab) => { setTab(t); document.getElementById('st-tabs')?.scrollIntoView({ behavior: 'smooth' }); };
  const chapters = useMemo(() => { const out: { name: string; from: number; to: number }[] = []; p.steps.forEach((s, i) => { const n = s.chapter ?? ''; if (out.length && out[out.length - 1].name === n) out[out.length - 1].to = i; else out.push({ name: n, from: i, to: i }); }); return out; }, [p]);
  const stepCodeLines = useMemo(() => { const set = new Set<number>(); (S?.code ?? []).forEach(([a, b]) => { for (let i = a; i <= b; i++) set.add(i); }); return set; }, [S]);

  return (
    <div className="studio">
      <header className="st-head">
        <a href="#/projects" className="st-back">← All robots</a>
        <div className="st-title">
          <h1>{p.name}</h1>
          <p>{p.tagline}</p>
          {/hexapod|scout/.test(p.id) && <a className="st-prereq" href="#/lab/one-leg-ik">New to inverse kinematics? Do the one-leg lab first (14 min) →</a>}
        </div>
        <div className="st-meta"><span className="lvl-chip">{p.level}</span><span>{p.time}</span><span>{p.brain}</span></div>
      </header>

      <div className="st-main">
        <div className="st-canvas">
          <Viewer project={p} flow={flow} callouts={callouts} xray={xray} ghosts={ghosts} mode={overview ? 'build' : mode} step={overview ? p.steps.length - 1 : step} explode={overview ? 0 : explode} spin={overview} params={params} highlight={highlight} onHover={setHover} onPick={h => setPinned(h)} onStatus={setStatus}
            api={a => { api.current = a; setParams(Object.fromEntries((a.built.run.controls ?? []).map(c => [c.id, c.value]))); setReady(r => r + 1); }} />
          <div className="st-modes" role="tablist">
            <button role="tab" aria-selected={overview} className={overview ? 'on' : ''} onClick={() => { setOverview(true); setPlaying(false); api.current?.view('hero'); }}>Overview</button>
            {([['build', 'Build it'], ['run', 'Run it'], ['explode', 'Assemblies']] as const).map(([m, l]) => <button key={m} role="tab" aria-selected={!overview && mode === m} className={!overview && mode === m ? 'on' : ''} onClick={() => { const was = overview ? null : mode; setOverview(false); setMode(m); setPlaying(false); if (m === 'explode' && was !== 'explode') { setCallouts(true); setExplode(0); exNow.current = 0; setTimeout(() => playExplode(1), 60); } }}>{l}</button>)}
          </div>
          <div className="st-fid"><FidelityBadge f={projectFidelity(p.id)} /><span className={'status-chip ' + projectStatus(p.id)} title={STATUS[projectStatus(p.id)].means}>{STATUS[projectStatus(p.id)].label}</span></div>
          <div className="st-tools">
            <Tip label="Make enclosures and covers see-through so you can see the wiring inside"><button className={xray ? 'on' : ''} aria-pressed={xray} onClick={() => setXray(x => !x)}>X-ray</button></Tip>
            {ghosts.size > 0 && <Tip label="Make every part solid again"><button onClick={() => setGhosts(new Set())}>Solid ({ghosts.size})</button></Tip>}
            <Tip label="Show current moving through the wires once the robot is switched on"><button className={flow ? 'on' : ''} aria-pressed={flow} onClick={() => setFlow(f => !f)}>Current flow</button></Tip>
            <Tip label="Frame the robot"><button onClick={() => api.current?.fit()}>Fit view</button></Tip>
            <Tip label="Cycle the backdrop: studio, dark grid, gray, blue"><button onClick={() => { const n: CanvasTheme = theme === 'studio' ? 'dark' : theme === 'dark' ? 'gray' : theme === 'gray' ? 'blue' : 'studio'; setTheme(n); api.current?.setTheme(n); }}>Canvas: {theme === 'studio' ? 'Studio' : theme === 'dark' ? 'Dark' : theme === 'gray' ? 'Gray' : 'Blue'}</button></Tip>
            {mode === 'run' && <RemoteInvite />}
            <Tip label="Extra light from above and behind"><button className={studio ? 'on' : ''} aria-pressed={studio} onClick={() => { setStudio(!studio); api.current?.setStudio(!studio); }}>Studio light</button></Tip>
          </div>
          <div className={light ? "st-hint on-light" : "st-hint"}>Drag to turn · scroll to zoom · Space+drag, right-drag or middle-drag to pan · hover anything</div>
          {pinned ? <HoverCard p={p} h={pinned} pinned onClose={() => setPinned(null)} ghosted={ghosts.has(pinned.id)} onGhost={() => { toggleGhost(pinned.id); setPinned(null); }} /> : hover && <HoverCard p={p} h={hover} />}
          {!overview && mode === 'build' && (
            <div className="st-timeline">
              <button onClick={() => { setStep(s => Math.max(0, s - 1)); setPlaying(false); }} disabled={step === 0} aria-label="Previous step">‹</button>
              <button className="play" onClick={() => { if (step >= p.steps.length - 1) setStep(0); setPlaying(!playing); }} aria-label={playing ? 'Pause' : 'Play the build'}>{playing ? '❚❚' : '▶'}</button>
              <button onClick={() => { setStep(s => Math.min(p.steps.length - 1, s + 1)); setPlaying(false); }} disabled={step === p.steps.length - 1} aria-label="Next step">›</button>
              <div className="st-track">
                {chapters.map(c => (
                  <div key={c.from} className={'st-chap' + (step >= c.from && step <= c.to ? ' cur' : '')} style={{ flex: c.to - c.from + 1 }} title={c.name}>
                    {c.name && <span>{c.name}</span>}
                    <div>{p.steps.slice(c.from, c.to + 1).map((s, j) => { const i = c.from + j; return <button key={i} className={(i === step ? 'cur ' : '') + (i < step ? 'done' : '')} title={`${i + 1}. ${s.title}`} onClick={() => { setStep(i); setPlaying(false); }} />; })}</div>
                  </div>
                ))}
                {playing && <div className="st-prog" key={step} />}
              </div>
              <span className="st-count">{step + 1}/{p.steps.length}</span>
            </div>
          )}
          {!overview && mode === 'explode' && (
            <div className="st-timeline st-extl">
              <button className="play" onClick={() => playExplode()} aria-label={explode > 0.5 ? 'Put it back together' : 'Explode'}>{explode > 0.5 ? '⟲' : '▶'}</button>
              <span className="small">{explode > 0.5 ? 'Put together' : 'Pull apart'}</span>
              <input type="range" min={0} max={1} step={0.01} value={explode} onChange={e => { cancelAnimationFrame(exAnim.current); setExplode(+e.target.value); }} aria-label="Explode amount" />
              <button className={'st-lbtn' + (callouts ? ' on' : '')} onClick={() => setCallouts(c => !c)}>Labels</button>
            </div>
          )}
        </div>

        <aside className="st-side">
          {overview && <RobotViews p={p} built={built} onView={(v: CamView) => api.current?.view(v)} onStart={() => { setOverview(false); setMode('build'); setStep(0); }} onAssemblies={() => { setOverview(false); setMode('explode'); setCallouts(true); setExplode(0); exNow.current = 0; setTimeout(() => playExplode(1), 60); }} />}
          {!overview && mode === 'build' && S && (
            <>
              <div className="st-stepno">Step {step + 1} of {p.steps.length}{S.chapter ? ` · ${S.chapter}` : ''}</div>
              <h2>{S.title}</h2>
              <p className="st-say">{inline(S.say)}</p>
              <div className="st-why"><b>Why</b><p>{inline(S.why)}</p></div>
              {S.careful && <div className="st-careful"><b>Careful</b><p>{inline(S.careful)}</p></div>}
              {(S.wires?.length ?? 0) > 0 && (
                <div className="st-block">
                  <h3>Wires in this step</h3>
                  <ul className="st-wires">{S.wires!.map(wid => { const w = p.wires.find(x => x.id === wid); if (!w) return null; return (
                    <li key={wid} onMouseEnter={() => setHighlight('wire:' + wid)} onMouseLeave={() => setHighlight(null)}>
                      <i style={{ background: WIRE_CSS(w.color) }} />
                      <div><span className="st-w-path">{prettyPin(p, w.from)} → {prettyPin(p, w.to)}</span><span className="st-w-carries">{w.carries}</span>{w.conn && <span className="st-w-conn">{w.conn}</span>}</div>
                    </li>
                  ); })}</ul>
                </div>
              )}
              <Power reads={reads} />
              <CheckSummary bad={nBad} warn={nWarn} onOpen={() => goTab('power')} />
              {stepCodeLines.size > 0 && (
                <div className="st-block">
                  <h3>The code that matters now <button className="link" onClick={() => { setTab('code'); document.getElementById('st-tabs')?.scrollIntoView({ behavior: 'smooth' }); }}>all code</button></h3>
                  <div className="st-code">{p.code.lines.map((l, i) => stepCodeLines.has(i + 1) && (
                    <div key={i} className="st-cl"><code>{l.t}</code>{l.n && <span>{l.n}</span>}</div>
                  ))}</div>
                </div>
              )}
            </>
          )}
          {!overview && mode === 'run' && (
            <>
              <div className="st-stepno">The finished robot</div>
              <h2 className="st-live">{status.status || 'Starting…'}</h2>
              {p.honest && <p className="st-honest">{p.honest}</p>}
              {(built?.run.controls ?? []).some(c => c.kind === 'button') && (
                <div className="st-acts"><span>Actions</span><div>{(built?.run.controls ?? []).filter(c => c.kind === 'button').map(c => (
                  <button key={c.id} onClick={() => setParams(x => ({ ...x, [c.id]: (x[c.id] ?? 0) + 1 }))}>{c.label}</button>
                ))}</div></div>
              )}
              <div className="st-controls">{(built?.run.controls ?? []).filter(c => c.kind !== 'button').map(c => (
                <div key={c.id} className={'st-ctl' + (c.kind === 'toggle' ? ' tog' : '')}>
                  <span id={'ctl-' + c.id}>{c.label}</span>
                  {c.kind === 'toggle' ? <Switch checked={!!params[c.id]} onChange={v => setParams(x => ({ ...x, [c.id]: v ? 1 : 0 }))} label={c.label} />
                    : <Slider value={params[c.id] ?? c.value} min={c.min} max={c.max} step={c.step} onChange={v => setParams(x => ({ ...x, [c.id]: v }))} label={c.label} format={v => (c.step && c.step < 1 ? v.toFixed(c.step < 0.1 ? 2 : 1) : String(v))} />}
                </div>
              ))}</div>
              {p.actuators && <JointLimits actuators={p.actuators} getRun={getRun} active={mode === 'run'} />}
              <Power reads={reads} />
              <CheckSummary bad={nBad} warn={nWarn} onOpen={() => goTab('power')} />
              <div className="st-block"><h3>How it works</h3><ol className="st-how">{p.howItWorks.map((h, i) => <li key={i}>{inline(h)}</li>)}</ol></div>
            </>
          )}
          {!overview && mode === 'explode' && (
            <>
              <div className="st-stepno">Assemblies</div>
              <h2>Every part, pulled apart</h2>
              <p className="st-say">Hover any part to see what it is and why it's there. Hover a group below to light it up.</p>
              <PartGroups p={p} setHighlight={setHighlight} />
            </>
          )}
        </aside>
      </div>

      <section className="st-tabs" id="st-tabs">
        <nav>{([['how', 'How it works'], ['power', `Power check${nBad ? ' ✕' + nBad : nWarn ? ' !' + nWarn : ' ✓'}`], ['code', 'Code'], ['parts', 'Parts & files'], ['breaks', 'What can break'], ...(CALIBRATION[p.id] ? [['cal', 'Calibration']] as const : [])] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
        {tab === 'how' && (
          <div className="st-tab how">
            <ol className="st-how big">{p.howItWorks.map((h, i) => <li key={i}>{inline(h)}</li>)}</ol>
            {p.pipeline && <><h3 className="st-sub">The bigger workflow</h3>
              <div className="st-pipe">{p.pipeline.map((s, i) => (
                <div key={i} className="st-pipe-step"><span className="st-pipe-n">{i + 1}</span><b>{s.title}</b><em>{s.where}</em><p>{s.what}</p>{s.real && <p className="st-pipe-real">{s.real}</p>}</div>
              ))}</div></>}
            <h3 className="st-sub">What connects to what</h3>
            <p className="muted small">Hover a box to light that part up in 3D.</p>
            <SystemDiagram p={p} asm={built?.asm} onHover={k => setHighlight(k)} />
            {p.sequence && <><h3 className="st-sub">What happens, in order, every time round the loop</h3><Sequence seq={p.sequence} /></>}
            <div className="st-facts"><div><b>Brain</b><span>{p.brain}</span></div><div><b>Senses</b><span>{p.sensors.join(', ')}</span></div><div><b>Build time</b><span>{p.time}</span></div><div><b>Level</b><span>{p.level}</span></div></div>
            {p.honest && <p className="st-honest">{p.honest}</p>}
          </div>
        )}
        {tab === 'power' && <PowerTab elec={elec} />}
        {tab === 'code' && (
          <div className="st-tab">
            <div className="st-codehead"><b>{p.code.file}</b><span className="muted small">Left: the code. Right: what each line does. Lines used by the current build step are highlighted.</span><button onClick={() => downloadCode(p)}>Download</button></div>
            <div className="st-fullcode">{p.code.lines.map((l, i) => (
              <div key={i} className={'fc-row' + (stepCodeLines.has(i + 1) ? ' on' : '')}><span className="fc-n">{i + 1}</span><code>{l.t || ' '}</code><span className="fc-note">{l.n}</span></div>
            ))}</div>
            {(p.extra ?? []).map(x => (
              <div key={x.file} className="st-extra">
                <div className="st-codehead"><b>{x.file}</b><span className="muted small">Runs on {x.where}.</span><button onClick={() => downloadText(x.file, x.lines)}>Download</button></div>
                <div className="st-fullcode">{x.lines.map((l, i) => (
                  <div key={i} className="fc-row"><span className="fc-n">{i + 1}</span><code>{l.t || ' '}</code><span className="fc-note">{l.n}</span></div>
                ))}</div>
              </div>
            ))}
          </div>
        )}
        {tab === 'parts' && <PartsTab p={p} built={built} />}
        {tab === 'cal' && <CalibrationTab projectId={p.id} />}
        {tab === 'breaks' && (
          <div className="st-tab st-breaks">{p.breaks.map((b, i) => (
            <div key={i} className="st-break"><h4>{b.title}</h4><p><b>You'll see:</b> {b.see}</p><p><b>Why:</b> {b.why}</p><p><b>Fix:</b> {b.fix}</p></div>
          ))}</div>
        )}
      </section>
    </div>
  );
}

function CheckSummary({ bad, warn, onOpen }: { bad: number; warn: number; onOpen: () => void }) {
  return <button className={'st-checksum ' + (bad ? 'fail' : warn ? 'warn' : 'ok')} onClick={onOpen}>{bad ? `✕ ${bad} electrical problem${bad > 1 ? 's' : ''}` : warn ? `! ${warn} thing${warn > 1 ? 's' : ''} to watch` : '✓ Electrical check passes'}<span>see the maths</span></button>;
}

function PowerTab({ elec }: { elec: ReturnType<typeof checkProject> }) {
  const f = (a: number) => (a < 0.1 ? `${(a * 1000).toFixed(0)} mA` : `${a.toFixed(2)} A`);
  return (
    <div className="st-tab">
      <p className="muted">Every supply in the robot, how much the parts on it ask for (typical while working, and the worst short peak), and the rules a real build has to pass. Numbers are estimates from datasheet typicals, so treat them as "is this sane?", not as a measurement.</p>
      <table className="pt-rails"><thead><tr><th>Supply</th><th>Voltage</th><th>Working</th><th>Peak</th><th>Limit</th><th>Use</th></tr></thead>
        <tbody>{elec.rails.map(r => (
          <tr key={r.id}><td>{r.name}</td><td>{r.cells ? `${r.empty.toFixed(1)}–${r.full.toFixed(1)} V` : `${r.volts} V`}</td><td>{f(r.run)}</td><td>{f(r.peak)}</td><td>{f(r.capA)}</td>
            <td><div className="pw-bar"><div style={{ width: `${Math.min(100, (r.run / r.capA) * 100)}%` }} className={r.run > r.capA ? 'over' : r.run > 0.8 * r.capA ? 'near' : ''} /></div></td></tr>
        ))}</tbody></table>
      <ul className="pt-checks">{elec.checks.map((c, i) => (
        <li key={i} className={c.level}><i>{c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '✕'}</i><div><b>{c.title}</b><span>{c.detail}</span>{c.math && <code>{c.math}</code>}</div></li>
      ))}</ul>
    </div>
  );
}

function prettyPin(p: ProjectDef, ref: string) {
  const k = ref.lastIndexOf('.');
  const part = ref.slice(0, k), pin = ref.slice(k + 1).replace(/_2$/, ' (2nd header)').replace(/^CH/, 'channel ').replace(/^GND\d$/, 'GND');
  const info = p.nameOf?.(part, '') ?? p.parts[part]?.name ?? NAMES[part] ?? part;
  return `${info.replace(/ \(.*\)$/, '')} ${pin}`;
}
const NAMES: Record<string, string> = { esp32: 'ESP32', pcaA: 'Board A', pcaB: 'Board B', lipo: 'Battery', rocker: 'Switch', ubec: 'UBEC', buck: 'Buck', mpu: 'IMU', sonar: 'Sonar', uno: 'Uno' };

function Power({ reads }: { reads: ReturnType<typeof readings> }) {
  if (!reads.length || reads.every(r => r.amps === 0)) return null;
  const on = true, live = reads[0].live;
  return (
    <div className="st-block">
      <h3>{live ? 'Power right now' : 'Power once switched on'} <span className="muted small">estimate</span></h3>
      <div className="st-power">{reads.map(r => (
        <div key={r.id} className="st-pw">
          <span className="pw-n">{r.name}</span>
          <span className="pw-v">{on ? `${r.volts.toFixed(1)} V` : '0 V'}</span>
          <div className="pw-bar" title={`Limit ${r.capA} A`}><div style={{ width: `${Math.min(100, (r.amps / r.capA) * 100)}%` }} className={r.amps > r.capA ? 'over' : ''} /></div>
          <span className="pw-a">{r.amps < 0.1 ? `${(r.amps * 1000).toFixed(0)} mA` : `${r.amps.toFixed(2)} A`}</span>
        </div>
      ))}</div>
      <p className="muted tiny">Bar = how much of that supply's limit is being used.</p>
    </div>
  );
}

function PartGroups({ p, setHighlight }: { p: ProjectDef; setHighlight: (s: string | null) => void }) {
  const groups = (Object.keys(CAT_LABEL) as PartInfo['cat'][]).map(c => [c, partsList(p).filter(([, v]) => v.cat === c)] as const).filter(g => g[1].length);
  return <div className="st-groups">{groups.map(([c, items]) => (
    <div key={c}><h4>{CAT_LABEL[c]}</h4>{items.map(([k, v]) => <button key={k} onMouseEnter={() => setHighlight(k)} onMouseLeave={() => setHighlight(null)} onFocus={() => setHighlight(k)} onBlur={() => setHighlight(null)}>{v.qty && v.qty > 1 ? `${v.qty}× ` : ''}{v.name}</button>)}</div>
  ))}</div>;
}

function PartsTab({ p, built }: { p: ProjectDef; built?: ViewerApi['built'] }) {
  const [busy, setBusy] = useState('');
  const groups = (Object.keys(CAT_LABEL) as PartInfo['cat'][]).map(c => [c, partsList(p).filter(([, v]) => v.cat === c)] as const).filter(g => g[1].length);
  const checks = useMemo(() => printChecks(p), [p]);
  void built;
  return (
    <div className="st-tab">
      <div className="st-dl">
        <button className="primary" disabled={!!busy} onClick={async () => { setBusy('Packing…'); try { await downloadPack(p, s => setBusy(s)); } finally { setBusy(''); } }}>{busy || 'Download everything (.zip)'}</button>
        <button onClick={() => downloadGlb(p)}>3D model (.glb)</button>
        <button onClick={() => downloadBom(p)}>Parts list (.csv)</button>
        <button onClick={() => downloadCode(p)}>{p.code.file}</button>
        {(p.extra ?? []).map(x => <button key={x.file} onClick={() => downloadText(x.file, x.lines)}>{x.file}</button>)}
        <span className="muted small">The zip has the 3D model, every printed part as .stl and .3mf with a fit-check report, the parts list, the wiring list and the code.</span>
      </div>
      <div className="st-bom">{groups.map(([c, items]) => (
        <div key={c} className="st-bomg"><h4>{CAT_LABEL[c]}</h4>
          {items.map(([k, v]) => (
            <div key={k} className="st-bomrow">
              <span className="q">{v.qty}×</span>
              <div><b>{v.name}</b><span>{v.why}</span>{v.printed && <span className="pr">{v.printed.material} · {v.printed.infill} infill · {v.printed.time}</span>}
                {!v.printed && (b => <span className="bom-buy">{b.links.map(l => <a key={l.shop} href={l.url} target="_blank" rel="noreferrer" className={l.exact ? 'exact' : ''}>{l.shop}{l.exact ? '' : ' (search)'}</a>)}{b.alt && <em>{b.alt}</em>}</span>)(buyFor(v))}</div>
              {v.printed && checks[k] && (checks[k]!.ok
                ? <span className="pr-ok" title="Closed, outward-facing shells, millimetres, fits a 220 × 220 × 250 mm bed. Not a test print.">print-checked</span>
                : <span className="pr-bad">Not printable as modelled: {checks[k]!.problems.join('; ')}</span>)}
              {v.printed && <span className="pr-dl"><button onClick={() => downloadStl(p, k)}>.stl</button><button onClick={() => void download3mf(p, k)}>.3mf</button></span>}
            </div>
          ))}
        </div>
      ))}</div>
    </div>
  );
}

function HoverCard({ p, h, pinned, onClose, ghosted, onGhost }: { p: ProjectDef; h: Hover; pinned?: boolean; onClose?: () => void; ghosted?: boolean; onGhost?: () => void }) {
  const up = h.y > 300;
  const style: React.CSSProperties = { left: Math.max(8, Math.min(h.x + 16, (h.w ?? 1200) - 336)), ...(up ? { bottom: (h.h ?? 700) - h.y + 14 } : { top: h.y + 14 }) };
  if (h.kind === 'wire') {
    const w = p.wires.find(x => x.id === h.id); if (!w) return null;
    return (
      <div className={'hc' + (pinned ? ' pin' : '')} style={style}>
        {pinned && <button className="hc-x" onClick={onClose} aria-label="Close">×</button>}
        <div className="hc-k"><i style={{ background: WIRE_CSS(w.color) }} /> {w.color} wire</div>
        <div className="hc-t">{prettyPin(p, w.from)} → {prettyPin(p, w.to)}</div>
        <div className="hc-f"><b>Carries</b>{w.carries}</div>
        {w.conn && <div className="hc-f"><b>Use</b>{w.conn}</div>}
        <div className="hc-f"><b>Why</b>{w.why}</div>
        {w.avoid && <div className="hc-f warn"><b>Avoid</b>{w.avoid}</div>}
        {(w.volts != null || w.amps != null) && <div className="hc-now">{w.volts != null ? `${w.volts} V` : ''}{w.amps ? ` · about ${w.amps < 0.1 ? (w.amps * 1000).toFixed(0) + ' mA' : w.amps + ' A'}` : ''} <span>estimate</span></div>}
      </div>
    );
  }
  const info = h.key ? p.parts[h.key] : undefined;
  if (!info) return null;
  const inst = p.nameOf?.(h.id, h.key ?? '');
  return (
    <div className={'hc' + (pinned ? ' pin' : '')} style={style}>
      {pinned && <button className="hc-x" onClick={onClose} aria-label="Close">×</button>}
      <div className="hc-k">{CAT_LABEL[info.cat]}</div>
      <div className="hc-t">{inst ? cap(inst) : info.name}{inst && <span className="muted"> · {info.name}</span>}</div>
      <div className="hc-f"><b>What it is</b>{info.what}</div>
      <div className="hc-f"><b>Why it's here</b>{info.why}</div>
      {info.spot && <div className="hc-f"><b>Why this spot</b>{info.spot}</div>}
      <div className="hc-f"><b>Without it</b>{info.without}</div>
      {info.specs && <div className="hc-specs">{info.specs.map(([k, v]) => <span key={k}><b>{k}</b> {v}</span>)}</div>}
      {info.amps != null && <div className="hc-now">Draws about {fmtA(info.amps)} still, {fmtA(info.runAmps ?? info.amps)} working <span>estimate</span></div>}
      {pinned && onGhost && <button className="hc-ghost" onClick={onGhost}>{ghosted ? 'Make solid again' : 'See through this part'}</button>}
      <BuyRow info={info} pinned={!!pinned} />
    </div>
  );
}
function BuyRow({ info, pinned }: { info: PartInfo; pinned: boolean }) {
  const b = buyFor(info);
  if (b.printed) return <div className="hc-buy"><b>Get it</b><span className="muted">3D-print it: STL in Parts &amp; files.</span></div>;
  return (
    <div className="hc-buy">
      <b>Buy in Pakistan</b>
      <div className="hc-shops">{b.links.map(l => <a key={l.shop} href={l.url} target="_blank" rel="noreferrer" className={l.exact ? 'exact' : ''} title={l.exact ? 'Product page checked Nov 2026' : 'Search results'}>{l.shop}{l.exact ? (l.soldOut ? ' · was sold out' : ' · product') : ' · search'}</a>)}</div>
      {b.alt && <p className="hc-alt">{b.alt}</p>}
      {!pinned && <p className="hc-pinhint">Click the part to pin this card and open the links.</p>}
    </div>
  );
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const fmtA = (a: number) => (a < 0.1 ? `${(a * 1000).toFixed(0)} mA` : `${a.toFixed(2)} A`);
export { displayName, PROJECTS };
