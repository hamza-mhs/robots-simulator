import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Select, Tip } from '../ui/kit';
import { pinName, shiftHole, stripOf, type Hole } from '../engine/board';
import { CHIPS, chipPins, DRIVER_SPECS, LED_COLORS, RES_VALUES, SERVO_SPECS, SPECS, TOOLBOX, dipPins, fmt, fmtOhm, makePart, type Kind, type Part } from '../engine/parts';
import { advance, newMeter, newSimState, type Ctx, type Damage, type Meter, type SimState, type SolveResult } from '../engine/solver';
import { diagnose } from '../engine/diagnose';
import { SKETCHES, type McuView } from '../engine/mcu';
import { McuProxy } from '../sandbox/host';
import { ExportMenu, PinTimeline, PowerBudget } from './Instruments';
import CodePanel from './CodePanel';
import Breadboard from './Breadboard';
import MeterPanel, { type ProbeArm } from './MeterPanel';
import Symbol from './Symbol';
import type { CheckCtx } from '../content/types';
import { InputsStrip, TruthTable } from './ShellParts';
const Board3D = lazy(() => import('../bench3d/Board3D'));
export type BenchView = '3d' | '2d' | 'split';
const prefView = (): BenchView => { try { const v = localStorage.getItem('cl.benchView'); return v === '2d' || v === 'split' ? v : '3d'; } catch { return '3d'; } };

export interface WorkbenchProps {
  initial: () => Part[];
  initialDamage?: Record<string, Damage>;
  initialMeter?: Partial<Meter>;
  storageKey?: string; // autosave (sandbox)
  onTick?: (c: CheckCtx) => void;
  resetSignal?: number;
  initialCode?: string;
  codeSignal?: { code: string; n: number };
  /** 'shell': the workspace layout (view tabs, input toggles, bottom tabs); 'classic': the sandbox layout */
  layout?: 'classic' | 'shell';
  /** highlight one part (e.g. hovered in the lesson's parts list) */
  focus?: string | null;
  /** project title for downloaded files */
  title?: string;
}

type Tool = 'select' | Kind;
const WIRE_COLORS = ['#e2483d', '#2b2b2b', '#3466c9', '#3fbf5f', '#f2c230', '#ef8a1f', '#e8eef5'];

function loadSaved(key?: string): Part[] | null {
  if (!key) return null;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch { return null; }
}

export default function Workbench({ initial, initialDamage, initialMeter, storageKey, onTick, resetSignal, initialCode, codeSignal, layout = 'classic', focus, title = 'circuitlab-project' }: WorkbenchProps) {
  const [view, setViewRaw] = useState<BenchView>(prefView);
  const setView = (v: BenchView) => { setViewRaw(v); try { localStorage.setItem('cl.benchView', v); } catch { /* storage unavailable */ } };
  const codeKey = storageKey ? storageKey + '-code' : undefined;
  const [code, setCode] = useState<string>(() => { try { return (codeKey && localStorage.getItem(codeKey)) || initialCode || SKETCHES.blink; } catch { return initialCode || SKETCHES.blink; } });
  const [uploaded, setUploaded] = useState<string | null>(null);
  const mcu = useRef<McuProxy>(null as unknown as McuProxy);
  if (!mcu.current) mcu.current = new McuProxy();
  useEffect(() => { mcu.current.attach(); return () => mcu.current.dispose(); }, []);
  const lastRes = useRef<SolveResult | null>(null);
  const resetsSeen = useRef(0);
  useEffect(() => { if (codeSignal) setCode(codeSignal.code); }, [codeSignal]);
  const [parts, setPartsRaw] = useState<Part[]>(() => loadSaved(storageKey) ?? initial());
  // undo/redo (spec 02): every board edit goes through setParts. Edits within 600 ms of each other
  // (a drag, a value slider) count as one step. Clearing the board is undoable too.
  const past = useRef<Part[][]>([]), future = useRef<Part[][]>([]), lastEdit = useRef(0);
  const [, setHist] = useState(0);
  const setParts = useCallback((u: Part[] | ((p: Part[]) => Part[])) => {
    const prev = partsRef.current, next = typeof u === 'function' ? u(prev) : u;
    if (next === prev) return;
    const now = performance.now();
    if (now - lastEdit.current > 600) { past.current.push(prev); if (past.current.length > 100) past.current.shift(); }
    lastEdit.current = now; future.current = [];
    partsRef.current = next; setPartsRaw(next); setHist(h => h + 1);
  }, []);
  const undo = useCallback(() => {
    const p = past.current.pop(); if (!p) return;
    future.current.push(partsRef.current); lastEdit.current = 0;
    partsRef.current = p; setPartsRaw(p); setHist(h => h + 1); setSelected(null);
  }, []);
  const redo = useCallback(() => {
    const n = future.current.pop(); if (!n) return;
    past.current.push(partsRef.current); lastEdit.current = 0;
    partsRef.current = n; setPartsRaw(n); setHist(h => h + 1); setSelected(null);
  }, []);
  const [tool, setTool] = useState<Tool>('select');
  const [pending, setPending] = useState<Hole | null>(null);
  const [hover, setHover] = useState<Hole | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [meter, setMeter] = useState<Meter>(() => ({ ...newMeter(), ...initialMeter }));
  const [arm, setArm] = useState<ProbeArm>(null);
  const [res, setRes] = useState<SolveResult | null>(null);
  const [frame, setFrame] = useState(0);
  const [showFlow, setShowFlow] = useState(true);
  const [paused, setPaused] = useState(false);
  const [wireColor, setWireColor] = useState(0);

  const st = useRef<SimState>(newSimState());
  const ctx = useRef<Ctx | undefined>(undefined);
  const partsRef = useRef(parts);
  const meterRef = useRef(meter);
  const pressed = useRef(new Set<string>());
  const phase = useRef<Record<string, number>>({});
  const hist = useRef<{ t: number; v: number }[]>([]);
  const tickN = useRef(0);
  partsRef.current = parts;
  meterRef.current = meter;
  const codeRef = useRef(code);
  codeRef.current = code;

  // reset when the lesson asks
  useEffect(() => {
    if (resetSignal === undefined) return;
    { const p = initial(); partsRef.current = p; setPartsRaw(p); past.current = []; future.current = []; }
    st.current = newSimState();
    if (initialDamage) st.current.damage = { ...initialDamage };
    ctx.current = undefined;
    mcu.current.dispose(); mcu.current = new McuProxy(); setUploaded(null); setCode(initialCode || SKETCHES.blink); lastRes.current = null;
    setMeter({ ...newMeter(), ...initialMeter });
    setSelected(null); setPending(null); setTool('select'); setArm(null);
    hist.current = [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  useEffect(() => { if (initialDamage) st.current.damage = { ...initialDamage }; }, [initialDamage]);

  useEffect(() => {
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(parts)); } catch { /* storage unavailable */ }
  }, [parts, storageKey]);
  useEffect(() => { if (codeKey) try { localStorage.setItem(codeKey, code); } catch { /* storage unavailable */ } }, [code, codeKey]);

  // simulation loop: 16 × 1 ms steps per animation frame ≈ real time
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const elapsed = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!paused) {
        const steps = Math.max(1, Math.round(elapsed / 0.001));
        let out: ReturnType<typeof advance> | null = null;
        const m = meterRef.current;
        const fuseBefore = m.fuseOk;
        const ps = partsRef.current;
        const hasUno = ps.some(p => p.kind === 'uno');
        const M = mcu.current;
        if (hasUno) {
          // the sketch runs isolated (src/sandbox): send this frame's inputs; the circuit uses the
          // pins it reported last frame, so its outputs land about one frame later
          const s = st.current;
          if (s.mcuResets !== resetsSeen.current) { resetsSeen.current = s.mcuResets; M.reset(); }
          M.frame(s.t, steps, 0.001, lastRes.current, ps, pressed.current, s.damage, s.polyUntil <= s.t);
        }
        for (let i = 0; i < steps; i++) {
          out = advance(st.current, { parts: ps, meter: m, pressed: pressed.current, dt: 0.001, mcu: hasUno ? M.pins : undefined }, ctx.current);
          ctx.current = out.ctx;
          lastRes.current = out.res;
        }
        if (out) {
          const r = out.res;
          for (const p of partsRef.current) {
            const i = r.parts[p.id]?.i ?? 0;
            if (Math.abs(i) > 2e-4) phase.current[p.id] = ((phase.current[p.id] ?? 0) + Math.sign(i) * (8 + 14 * Math.log10(1 + Math.abs(i) * 1000)) * elapsed * 3) % 1000;
          }
          // scope sample
          let sample: number | null = null;
          if (m.red && m.black && m.mode.startsWith('V') && m.redJack === 'VO') sample = (r.nodeV[stripOf(m.red)] ?? 0) - (r.nodeV[stripOf(m.black)] ?? 0);
          else if (m.mode.startsWith('A') && m.redJack === 'mA') sample = r.meter.i * 1000;
          if (sample !== null) { hist.current.push({ t: st.current.t, v: sample }); if (hist.current.length > 2400) hist.current.shift(); }
          setRes(r);
          if (fuseBefore !== m.fuseOk) setMeter({ ...m });
          setFrame(f => f + 1);
          if (onTick && ++tickN.current % 6 === 0) onTick({ parts: partsRef.current, res: r, st: st.current, meter: m, pressed: pressed.current, mcu: hasUno ? M : undefined, code: codeRef.current });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused, onTick]);

  const findings = useMemo(() => {
    const f = diagnose(parts, res, st.current);
    const M = mcu.current;
    if (parts.some(p => p.kind === 'uno') && M.running) {
      for (const k of Object.keys(M.reads)) {
        const n = +k;
        if ((M.pins.mode[n] ?? 'in') === 'in' && !M.isDriven(n)) f.unshift({ level: 'warn', text: `Pin ${pinName(n)} is an input with nothing setting its voltage: it's floating, so ${n >= 14 ? 'analogRead() returns noise' : 'digitalRead() returns random 0/1'}. Connect it to a source, or use a pull-up/pull-down.` });
      }
    }
    return f;
  }, [parts, res]);
  const sel = parts.find(p => p.id === selected) ?? null;

  const updatePart = useCallback((id: string, patch: Partial<Part> | ((p: Part) => Part)) => {
    setParts(ps => ps.map(p => (p.id === id ? (typeof patch === 'function' ? patch(p) : { ...p, ...patch }) : p)));
  }, [setParts]);
  const removePart = useCallback((id: string) => {
    setParts(ps => ps.filter(p => p.id !== id));
    delete st.current.damage[id];
    setSelected(null);
  }, [setParts]);

  const onHole = (h: Hole) => {
    if (arm) {
      setMeter(m => ({ ...m, [arm]: h }));
      setArm(arm === 'red' && !meter.black ? 'black' : null);
      return;
    }
    if (tool === 'select') { setSelected(null); return; }
    const spec = SPECS[tool];
    if (tool === 'ic') {
      const col = +h.split(':')[1];
      if (h.startsWith('uno:') || col > 24) return;
      const p = makePart('ic', dipPins(col));
      setParts(ps => [...ps, p]); setSelected(p.id);
      return;
    }
    if (spec.pins >= 3) {
      const hs = Array.from({ length: spec.pins }, (_, i) => (i === 0 ? h : shiftHole(h, i)));
      if (hs.some(x => !x)) return;
      const p = makePart(tool, hs as Hole[]);
      setParts(ps => [...ps, p]);
      setSelected(p.id);
      return;
    }
    if (!pending) { setPending(h); return; }
    if (pending === h) { setPending(null); return; }
    const props: Record<string, string> = tool === 'wire' ? { color: WIRE_COLORS[wireColor] } : {};
    const p = makePart(tool, [pending, h], props);
    setParts(ps => [...ps, p]);
    setPending(null);
    setSelected(p.id);
  };

  const pickTool = (t: Tool) => {
    if (t === 'uno') {
      const ex = parts.find(p => p.kind === 'uno');
      if (ex) { setSelected(ex.id); setTool('select'); return; }
      const p = makePart('uno', []);
      setParts(ps => [...ps, p]); setSelected(p.id); setTool('select'); setPending(null); setArm(null);
      return;
    }
    setTool(t); setPending(null); setArm(null); if (t !== 'select') setSelected(null);
  };
  const upload = () => { mcu.current.load(code); setUploaded(code); setFrame(f => f + 1); };
  const hasUno = parts.some(p => p.kind === 'uno');

  // keyboard
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,select,textarea')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (e.key === 'Escape') { setPending(null); setArm(null); setTool('select'); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); removePart(selected); }
      if (e.key === 'f' && selected) updatePart(selected, p => ({ ...p, pins: [...p.pins].reverse() }));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [selected, removePart, updatePart, undo, redo]);

  useEffect(() => {
    const up = () => { pressed.current.clear(); };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const placing = tool !== 'select' || arm !== null;
  const status = arm ? `Click a hole to place the ${arm} probe` : tool === 'select' ? 'Select a part to inspect it · hover holes to see what connects' : SPECS[tool].pins >= 3 ? `Click the hole for the LEFT leg (${SPECS[tool].pinNames[0]}). The others follow to the right.` : pending ? `Now click the hole for leg 2 (${SPECS[tool].pinNames[1]}) · Esc to cancel` : `Click the hole for leg 1 (${SPECS[tool].pinNames[0]})`;

  const boardProps = {
    parts, res, damage: st.current.damage, selected: selected ?? focus ?? null, hoverHole: hover, pendingHole: pending,
    placing, meter, pressed: pressed.current, phase: phase.current, showFlow, t: st.current.t,
    onHole, onHover: setHover,
    mcu: hasUno ? { pins: mcu.current.pins, tx: st.current.t - mcu.current.txFlash < 0.05, running: mcu.current.running, error: !!mcu.current.error } : undefined,
    onPartDown: (p: Part, e: React.PointerEvent) => { if (p.kind === 'button') { pressed.current.add(p.id); (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId); } },
    onPartClick: (p: Part) => {
      setSelected(p.id);
      if (p.kind === 'switch') updatePart(p.id, q => ({ ...q, props: { ...q.props, closed: +q.props.closed ? 0 : 1 } }));
    },
  };
  const boards = (
    <div className={'boards v-' + view}>
      {view !== '2d' && <Suspense fallback={<div className="b3d b3d-loading"><span className="muted small">Loading the 3D bench…</span></div>}><Board3D {...boardProps} /></Suspense>}
      {view !== '3d' && <div className="board-2d"><Breadboard {...boardProps} /></div>}
    </div>
  );
  const viewSeg = (
    <div className="seg view-seg" role="tablist" aria-label="Bench view">
      {([['3d', '3D'], ['2d', 'Circuit'], ['split', 'Split']] as [BenchView, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
    </div>
  );
  const toggleSwitch = (id: string) => updatePart(id, q => ({ ...q, props: { ...q.props, closed: +q.props.closed ? 0 : 1 } }));
  const pressBtn = (id: string, d: boolean) => { if (d) pressed.current.add(id); else pressed.current.delete(id); setFrame(f => f + 1); };
  if (layout === 'shell') return (
    <ShellLayout
      viewSeg={viewSeg} boards={boards} tool={tool} pickTool={pickTool} status={status} placing={placing}
      undo={undo} redo={redo} canUndo={past.current.length > 0} canRedo={future.current.length > 0}
      parts={parts} res={res} pressed={pressed.current} toggle={toggleSwitch} press={pressBtn}
      wireColor={wireColor} setWireColor={setWireColor} showFlow={showFlow} setShowFlow={setShowFlow}
      code={hasUno ? <CodePanel code={code} setCode={setCode} mcu={mcu.current} dirty={uploaded !== null && uploaded !== code} onUpload={upload} onResetBoard={() => { mcu.current.reset(); setFrame(f => f + 1); }} parts={parts} selected={sel ?? null} title={title} /> : null}
      meter={<MeterPanel meter={meter} res={res} arm={arm} setArm={a => { setArm(a); setTool('select'); setPending(null); }} update={m => setMeter(x => ({ ...x, ...m }))} history={hist.current} />}
      checks={<div className="below"><Findings items={findings} onPick={setSelected} /><EventLog st={st.current} frame={frame} /></div>}
      findings={findings.filter(f => f.level === 'error').length}
      inspector={sel ? (sel.kind === 'uno'
        ? <UnoInspector mcu={mcu.current} res={res} damage={st.current.damage} remove={() => removePart(sel.id)} replace={() => { for (const k of Object.keys(st.current.damage)) if (k.startsWith('uno:')) delete st.current.damage[k]; setFrame(f => f + 1); }} />
        : <Inspector part={sel} res={res} damage={st.current.damage[sel.id]} update={(patch) => updatePart(sel.id, patch)} remove={() => removePart(sel.id)} replace={() => { delete st.current.damage[sel.id]; delete st.current.stress[sel.id]; delete st.current.kicks[sel.id]; setFrame(f => f + 1); }} />) : null}
      closeInspector={() => setSelected(null)}
    />
  );
  return (
    <div className="wb">
      <aside className="toolbox">
        <button className={'tool' + (tool === 'select' ? ' on' : '')} onClick={() => pickTool('select')}>
          <svg viewBox="0 0 24 24" width={22} height={22}><path d="M5 3l14 8-6 2-2 6z" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" /></svg>
          <span>Select</span>
        </button>
        {TOOLBOX.map(k => (
          <button key={k} className={'tool' + (tool === k ? ' on' : '')} onClick={() => pickTool(k)} title={SPECS[k].blurb}>
            <Symbol kind={k} />
            <span>{SPECS[k].name.replace(/ \(.*\)/, '')}</span>
          </button>
        ))}
        {tool === 'wire' && (
          <div className="wire-colors">
            {WIRE_COLORS.map((c, i) => <button key={c} style={{ background: c }} className={i === wireColor ? 'on' : ''} onClick={() => setWireColor(i)} aria-label="wire colour" />)}
          </div>
        )}
      </aside>

      <section className="bench">
        <div className="bench-bar">
          <span className="status">{status}</span>
          <div className="bench-actions">
            {viewSeg}
            <label className="chk"><input type="checkbox" checked={showFlow} onChange={e => setShowFlow(e.target.checked)} /> current flow</label>
            <button className="ghost" onClick={undo} disabled={!past.current.length} title="Undo (Ctrl/⌘ + Z)" aria-label="Undo">↶ Undo</button>
            <button className="ghost" onClick={redo} disabled={!future.current.length} title="Redo (Ctrl/⌘ + Shift + Z)" aria-label="Redo">↷ Redo</button>
            <button className="ghost" onClick={() => setPaused(p => !p)}>{paused ? 'Resume' : 'Pause'}</button>
            <ExportMenu parts={parts} />
            {storageKey && <button className="ghost" onClick={() => { setParts([]); st.current = newSimState(); }} title="Clear the board (Undo brings it back)">Clear board</button>}
          </div>
        </div>
        <div className="board-wrap" onPointerUp={() => pressed.current.clear()}>{boards}</div>
        {hasUno && (
          <CodePanel code={code} setCode={setCode} mcu={mcu.current} dirty={uploaded !== null && uploaded !== code}
            onUpload={upload} onResetBoard={() => { mcu.current.reset(); setFrame(f => f + 1); }} />
        )}
        <div className="below">
          <Findings items={findings} onPick={setSelected} />
          <EventLog st={st.current} frame={frame} />
        </div>
      </section>

      <aside className="side">
        <MeterPanel meter={meter} res={res} arm={arm} setArm={a => { setArm(a); setTool('select'); setPending(null); }} update={m => setMeter(x => ({ ...x, ...m }))} history={hist.current} />
        <PowerBudget parts={parts} res={res} />
        {sel?.kind === 'uno' ? (
          <UnoInspector mcu={mcu.current} res={res} damage={st.current.damage} remove={() => removePart(sel.id)}
            replace={() => { for (const k of Object.keys(st.current.damage)) if (k.startsWith('uno:')) delete st.current.damage[k]; setFrame(f => f + 1); }} />
        ) : sel ? (
          <Inspector part={sel} res={res} damage={st.current.damage[sel.id]} update={(patch) => updatePart(sel.id, patch)}
            remove={() => removePart(sel.id)}
            replace={() => { delete st.current.damage[sel.id]; delete st.current.stress[sel.id]; delete st.current.kicks[sel.id]; setFrame(f => f + 1); }} />
        ) : (
          <div className="inspector empty">
            <p>Select a part on the board to see its live voltage, current and power, change its value, flip it or replace it.</p>
            <p className="kbd-hint"><kbd>Del</kbd> remove · <kbd>F</kbd> flip · <kbd>Esc</kbd> cancel</p>
          </div>
        )}
      </aside>
    </div>
  );
}

function ShellLayout(p: {
  viewSeg: React.ReactNode; boards: React.ReactNode; tool: Tool; pickTool: (t: Tool) => void; status: string; placing: boolean;
  undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  parts: Part[]; res: SolveResult | null; pressed: Set<string>; toggle: (id: string) => void; press: (id: string, d: boolean) => void;
  wireColor: number; setWireColor: (i: number) => void; showFlow: boolean; setShowFlow: (b: boolean) => void;
  code: React.ReactNode; meter: React.ReactNode; checks: React.ReactNode; findings: number; inspector: React.ReactNode; closeInspector: () => void;
}) {
  const logic = p.parts.some(x => x.kind === 'ic') && p.parts.some(x => x.kind === 'switch');
  const tabs: [string, string][] = [...(logic ? [['table', 'Truth table']] as [string, string][] : []), ...(p.code ? [['code', 'Code']] as [string, string][] : []), ['meter', 'Meter'], ['checks', p.findings ? `Checks (${p.findings})` : 'Checks']];
  const [tab, setTab] = useState<string>(tabs[0][0]);
  const [open, setOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const cur = tabs.some(t => t[0] === tab) ? tab : tabs[0][0];
  return (
    <div className="wbs">
      <div className="wbs-bar">
        {p.viewSeg}
        <div className="add-part">
          <button className={'ghost' + (adding || p.tool !== 'select' ? ' on' : '')} aria-expanded={adding} onClick={() => setAdding(a => !a)}>
            <svg viewBox="0 0 20 20" width={14} height={14} aria-hidden><path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth={2} strokeLinecap="round" /></svg> {p.tool !== 'select' ? SPECS[p.tool].name.replace(/ \(.*\)/, '') : 'Add part'}
          </button>
          {adding && (
            <div className="add-pop" role="menu">
              {TOOLBOX.map(k => (
                <button key={k} role="menuitem" className={p.tool === k ? 'on' : ''} onClick={() => { p.pickTool(k); setAdding(false); }} title={SPECS[k].blurb}>
                  <Symbol kind={k} size={26} /><span>{SPECS[k].name.replace(/ \(.*\)/, '')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {p.tool === 'wire' && <div className="wire-colors">{WIRE_COLORS.map((c, i) => <button key={c} style={{ background: c }} className={i === p.wireColor ? 'on' : ''} onClick={() => p.setWireColor(i)} aria-label="wire colour" />)}</div>}
        {p.placing && <span className="wbs-status">{p.status} <button className="link small" onClick={() => p.pickTool('select')}>Done</button></span>}
        <span className="wbs-spacer" />
        <Tip label="Show current flowing through the wires"><button className={'ghost small flow-tog' + (p.showFlow ? ' on' : '')} aria-pressed={p.showFlow} onClick={() => p.setShowFlow(!p.showFlow)}><span className="flow-dot" aria-hidden />Current</button></Tip>
        <Tip label="Undo (Ctrl/⌘ + Z)"><button className="ghost icon" onClick={p.undo} disabled={!p.canUndo} aria-label="Undo"><svg viewBox="0 0 20 20" width={16} height={16}><path d="M7 5L3 9l4 4M3 9h9a5 5 0 010 10h-2" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></svg></button></Tip>
        <Tip label="Redo (Ctrl/⌘ + Shift + Z)"><button className="ghost icon" onClick={p.redo} disabled={!p.canRedo} aria-label="Redo"><svg viewBox="0 0 20 20" width={16} height={16}><path d="M13 5l4 4-4 4M17 9H8a5 5 0 000 10h2" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></svg></button></Tip>
      </div>
      <InputsStrip parts={p.parts} res={p.res} pressed={p.pressed} toggle={p.toggle} press={p.press} />
      <div className="wbs-board">
        {p.boards}
        {p.inspector && <div className="wbs-insp"><button className="ghost small wbs-insp-x" onClick={p.closeInspector} aria-label="Close">×</button>{p.inspector}</div>}
      </div>
      <div className={'wbs-tabs' + (open ? ' open' : '')}>
        <div className="wbs-tabbar">
          <div className="wbs-tablist" role="tablist" aria-label="Bench panels">
            {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={cur === k && open} className={cur === k && open ? 'on' : ''} onClick={() => { if (cur === k) setOpen(o => !o); else { setTab(k); setOpen(true); } }}>{l}</button>)}
          </div>
          <span className="wbs-spacer" />
          <button className="ghost icon" onClick={() => setOpen(o => !o)} aria-label={open ? 'Collapse panel' : 'Expand panel'}>{open ? '▾' : '▴'}</button>
        </div>
        {open && <div className="wbs-tabbody">
          {cur === 'table' && <TruthTable parts={p.parts} res={p.res} />}
          {cur === 'code' && p.code}
          {cur === 'meter' && p.meter}
          {cur === 'checks' && p.checks}
        </div>}
      </div>
    </div>
  );
}

function Findings({ items, onPick }: { items: ReturnType<typeof diagnose>; onPick: (id: string) => void }) {
  return (
    <div className="panel findings">
      <h4>Diagnostics</h4>
      {items.length === 0 ? <p className="muted">No problems detected.</p> : (
        <ul>
          {items.map((f, i) => (
            <li key={i} className={f.level} onClick={() => f.partId && onPick(f.partId)}>
              <span className="lvl">{f.level === 'error' ? 'Fault' : f.level === 'warn' ? 'Check' : 'Note'}</span>{f.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EventLog({ st, frame }: { st: SimState; frame: number }) {
  void frame;
  const items = st.log.slice(-6).reverse();
  return (
    <div className="panel events">
      <h4>What happened</h4>
      {items.length === 0 ? <p className="muted">Damage, blown fuses and spikes are reported here, with the reason.</p> : (
        <ul>{items.map((e, i) => <li key={i} className={e.kind}><span className="t">{e.t.toFixed(1)}s</span>{e.text}</li>)}</ul>
      )}
    </div>
  );
}

function Inspector({ part, res, damage, update, remove, replace }: {
  part: Part; res: SolveResult | null; damage?: Damage;
  update: (patch: Partial<Part> | ((p: Part) => Part)) => void; remove: () => void; replace: () => void;
}) {
  const spec = SPECS[part.kind];
  const r = res?.parts[part.id];
  const setProp = (k: string, v: number | string) => update(p => ({ ...p, props: { ...p.props, [k]: v } }));
  const sel = (k: string, opts: [number | string, string][]) => (
    <Select value={String(part.props[k])} onChange={v => setProp(k, isNaN(+v) ? v : +v)} label={k} options={opts.map(([v, l]) => ({ value: String(v), label: l }))} className="k-sm" />
  );
  return (
    <div className="inspector">
      <div className="insp-head">
        <Symbol kind={part.kind} size={34} />
        <div>
          <h4>{spec.name}</h4>
          <p className="muted small">{spec.blurb}</p>
        </div>
      </div>
      {spec.polarity && <p className="polarity">{spec.polarity}</p>}
      {damage && (
        <div className="dmg">
          <b>{damage === 'shorted' ? 'Destroyed (failed short)' : damage === 'blown' ? 'Blown' : 'Burnt out'}</b>
          <button onClick={replace}>Replace part</button>
        </div>
      )}
      <div className="props">
        {part.kind === 'battery' && (
          <label>Source {sel('volts', [[3, '2×AA 3 V'], [5, 'USB 5 V'], [6, '4×AA 6 V'], [7.4, '2S LiPo 7.4 V'], [9, '9 V PP3'], [3.7, '18650 3.7 V']])}</label>
        )}
        {part.kind === 'battery' && <label>Internal R <input type="number" step="0.05" min="0.01" value={+part.props.rint} onChange={e => setProp('rint', +e.target.value)} /> Ω</label>}
        {part.kind === 'resistor' && (part.props.hidden
          ? <p className="muted">Value hidden: measure it with the Ω range. <button className="link" onClick={() => setProp('hidden', 0)}>Reveal</button></p>
          : <label>Resistance {sel('ohms', RES_VALUES.map(v => [v, fmtOhm(v)]))}</label>)}
        {part.kind === 'resistor' && <label>Rating {sel('watts', [[0.25, '¼ W'], [0.5, '½ W'], [1, '1 W'], [5, '5 W']])}</label>}
        {part.kind === 'led' && <label>Colour {sel('color', Object.entries(LED_COLORS).map(([k, v]) => [k, v.label]))}</label>}
        {part.kind === 'cap' && <label>Capacitance {sel('uF', [[0.1, '100 nF'], [1, '1 µF'], [10, '10 µF'], [100, '100 µF'], [470, '470 µF'], [1000, '1000 µF']])}</label>}
        {part.kind === 'cap' && <label>Voltage rating {sel('vmax', [[6.3, '6.3 V'], [10, '10 V'], [16, '16 V'], [25, '25 V'], [50, '50 V']])}</label>}
        {part.kind === 'fuse' && <label>Rating {sel('amps', [[0.2, '200 mA'], [0.5, '500 mA'], [1, '1 A'], [2, '2 A'], [5, '5 A']])}</label>}
        {part.kind === 'zener' && <label>Vz {sel('vz', [[3.3, '3.3 V'], [5.1, '5.1 V'], [6.2, '6.2 V'], [9.1, '9.1 V']])}</label>}
        {part.kind === 'pot' && <label>Track {sel('ohms', [[1000, '1 kΩ'], [10000, '10 kΩ'], [100000, '100 kΩ']])}</label>}
        {part.kind === 'pot' && <label className="slider">Knob <input type="range" min={0} max={1} step={0.005} value={+part.props.pos} onChange={e => setProp('pos', +e.target.value)} /> {(+part.props.pos * 100).toFixed(0)}%</label>}
        {part.kind === 'ldr' && <label className="slider">Light <input type="range" min={-1} max={5} step={0.01} value={Math.log10(+part.props.lux)} onChange={e => setProp('lux', +(10 ** +e.target.value).toPrecision(2))} /> {fmt(+part.props.lux, 'lux', 2)}</label>}
        {part.kind === 'switch' && <label>State <button onClick={() => setProp('closed', +part.props.closed ? 0 : 1)}>{+part.props.closed ? 'ON (closed)' : 'OFF (open)'}</button></label>}
        {part.kind === 'ic' && <label>Chip <Select value={String(part.props.chip)} label="Chip" className="k-sm" onChange={c => { const n = chipPins(CHIPS[c]); const col = +part.pins[0].split(':')[1]; update(q => ({ ...q, props: { ...q.props, chip: c }, pins: q.pins.length === n ? q.pins : dipPins(Math.min(col, 31 - n / 2), n) })); }}
          options={Object.entries(CHIPS).map(([k, v]) => ({ value: k, label: `${k} ${v.name}` }))} /></label>}
        {part.kind === 'ntc' && <label className="slider">Temperature <input type="range" min={-10} max={100} step={1} value={+part.props.temp} onChange={e => setProp('temp', +e.target.value)} /> {part.props.temp} °C</label>}
        {part.kind === 'sonar' && <label className="slider">Object distance <input type="range" min={2} max={450} step={1} value={+part.props.cm} onChange={e => setProp('cm', +e.target.value)} /> {+part.props.cm > 400 ? 'out of range' : `${part.props.cm} cm`}</label>}
        {part.kind === 'servo' && <label>Model {sel('model', Object.entries(SERVO_SPECS).map(([k, v]) => [k, v.label]))}</label>}
        {part.kind === 'servo' && <label className="slider">Load on horn <input type="range" min={0} max={12} step={0.1} value={+part.props.load} onChange={e => setProp('load', +e.target.value)} /> {(+part.props.load).toFixed(1)} kg·cm</label>}
        {part.kind === 'servo' && <p className="muted small">Rated ≈ {SERVO_SPECS[String(part.props.model)]?.torque} kg·cm @ 4.8 V, stall ≈ {SERVO_SPECS[String(part.props.model)]?.stallA} A.</p>}
        {part.kind === 'hbridge' && <label>Chip {sel('model', Object.entries(DRIVER_SPECS).map(([k, v]) => [k, v.label]))}</label>}
        {(part.kind === 'npn' || part.kind === 'pnp') && <label>β (hFE) <input type="number" min={10} max={500} value={+part.props.beta} onChange={e => setProp('beta', +e.target.value)} /></label>}
        {part.kind === 'wire' && <label>Colour <span className="wire-colors inline">{WIRE_COLORS.map(c => <button key={c} style={{ background: c }} className={part.props.color === c ? 'on' : ''} onClick={() => setProp('color', c)} aria-label="wire colour" />)}</span></label>}
      </div>
      {r && res?.powered && (
        <table className="readings">
          <tbody>
            {part.kind === 'npn' || part.kind === 'pnp' ? (<>
              <tr><td>Region</td><td><b>{r.mode}</b></td></tr>
              <tr><td>{part.kind === 'npn' ? 'Vbe' : 'Veb'}</td><td>{(r.vbe ?? 0).toFixed(3)} V</td></tr>
              <tr><td>{part.kind === 'npn' ? 'Vce' : 'Vec'}</td><td>{(r.vce ?? 0).toFixed(3)} V</td></tr>
              <tr><td>Ib</td><td>{fmt(r.ib ?? 0, 'A')}</td></tr>
              <tr><td>Ic</td><td>{fmt(r.ic ?? 0, 'A')}</td></tr>
            </>) : part.kind === 'nmos' ? (<>
              <tr><td>State</td><td><b>{r.mode}</b></td></tr>
              <tr><td>Vgs</td><td>{(r.vgs ?? 0).toFixed(2)} V</td></tr>
              <tr><td>Vds</td><td>{r.v.toFixed(3)} V</td></tr>
              <tr><td>Id</td><td>{fmt(r.i, 'A')}</td></tr>
            </>) : (<>
              <tr><td>{part.kind === 'pot' ? 'Wiper V' : 'Voltage'}</td><td>{r.v.toFixed(3)} V</td></tr>
              {part.kind !== 'pot' && <tr><td>Current</td><td>{fmt(part.kind === 'battery' ? -r.i : r.i, 'A')}</td></tr>}
            </>)}
            <tr><td>Power</td><td>{fmt(Math.abs(r.p), 'W')}{part.kind === 'resistor' ? ` of ${part.props.watts} W` : ''}</td></tr>
            {r.rpm !== undefined && <tr><td>Speed</td><td>{Math.abs(r.rpm).toFixed(0)} rpm{r.rpm < -5 ? ' (reverse)' : ''}</td></tr>}
            {r.angle !== undefined && <tr><td>Angle</td><td>{r.angle.toFixed(1)}°</td></tr>}
            {(part.kind === 'servo' || part.kind === 'hbridge') && <tr><td>State</td><td><b>{r.mode}</b></td></tr>}
            {part.kind === 'ic' && <tr><td>Gate outputs</td><td><b>{r.mode}</b></td></tr>}
            {part.kind === 'led' && <tr><td>State</td><td>{r.mode === 'on' ? 'conducting' : r.mode}</td></tr>}
          </tbody>
        </table>
      )}
      <div className="insp-actions">
        <button onClick={() => update(p => ({ ...p, pins: [...p.pins].reverse() }))}>Flip</button>
        <button className="danger" onClick={remove}>Delete</button>
      </div>
    </div>
  );
}

function UnoInspector({ mcu, res, damage, remove, replace }: { mcu: McuView; res: SolveResult | null; damage: Record<string, Damage>; remove: () => void; replace: () => void }) {
  const m = res?.mcu;
  const used = Array.from({ length: 20 }, (_, n) => n).filter(n => m?.pinV[n] !== null && m?.pinV[n] !== undefined || mcu.pins.mode[n] || damage['uno:' + pinName(n)]);
  const deadPins = Object.keys(damage).filter(k => k.startsWith('uno:'));
  return (
    <div className="inspector">
      <div className="insp-head">
        <Symbol kind="uno" size={34} />
        <div><h4>Arduino Uno R3</h4><p className="muted small">{SPECS.uno.blurb}</p></div>
      </div>
      <p className="polarity">{SPECS.uno.polarity}</p>
      {deadPins.length > 0 && <div className="dmg"><b>Dead pins: {deadPins.map(k => k.slice(4)).join(', ')}</b><button onClick={replace}>Replace board</button></div>}
      <table className="readings pins">
        <thead><tr><td>Pin</td><td>Mode</td><td>Out</td><td>V</td><td>mA</td></tr></thead>
        <tbody>
          {used.length === 0 && <tr><td colSpan={5} className="muted">Wire a header pin to the breadboard to see it here.</td></tr>}
          {used.map(n => {
            const mode = mcu.pins.mode[n] ?? 'in';
            const out = mcu.pins.out[n];
            const v = m?.pinV[n];
            const i = (m?.pinI[n] ?? 0) * 1000;
            return (
              <tr key={n} className={damage['uno:' + pinName(n)] ? 'dead' : Math.abs(i) > 20 ? 'hot' : ''}>
                <td>{pinName(n)}</td>
                <td>{mode === 'out' ? 'OUTPUT' : mode === 'pullup' ? 'PULLUP' : 'INPUT'}</td>
                <td>{mode === 'out' ? (out === 255 ? 'HIGH' : out === 0 ? 'LOW' : `PWM ${out}`) : mcu.reads[n] !== undefined ? `reads ${mcu.reads[n]}` : '—'}</td>
                <td>{v === null || v === undefined ? 'float' : v.toFixed(2)}</td>
                <td>{mode === 'in' ? '0' : i.toFixed(1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <PinTimeline mcu={mcu} />
      {m && <p className="muted small" style={{ marginTop: 8 }}>USB draw: {(m.supplyI * 1000).toFixed(0)} mA of ~500 mA · 5 V pin: {m.v5.toFixed(2)} V{!m.powered ? ' · POLYFUSE TRIPPED' : ''}</p>}
      <div className="insp-actions"><button className="danger" onClick={remove}>Remove Uno</button></div>
    </div>
  );
}
