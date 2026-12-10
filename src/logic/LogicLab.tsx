import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './logic.css';
import { BUILTIN, GATES, IO, MULTI, PART_INFO, SEG, geo, uid, type Bit, type ChipDef, type Circuit, type LNode, type LWire } from './model';
import { LESSONS, SECTIONS, lessonById, type Lesson } from './lessons';
import { Sim, compile, inputsOf, runSeq, topIns, topOuts, truthTable, type Net } from './sim';
import { minimalSOP, trace } from './explain';
import { demoSteps, type DemoStep } from './demo';
import { logicFidelity } from '../content/fidelity';
import { FidelityBadge } from '../ui/FidelityBadge';

// ---------------- storage ----------------
const KEY = 'circuitlab-logic-v1', CHIP_KEY = 'circuitlab-logic-chips-v1';
interface Store { solved: Record<string, number>; work: Record<string, Circuit>; last?: string }
const load = <T,>(k: string, d: T): T => { try { const s = localStorage.getItem(k); return s ? { ...d, ...JSON.parse(s) } : d; } catch { return d; } };
const loadArr = <T,>(k: string): T[] => { try { const s = localStorage.getItem(k); const v = s ? JSON.parse(s) : []; return Array.isArray(v) ? v : []; } catch { return []; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off */ } };
const clone = (c: Circuit): Circuit => JSON.parse(JSON.stringify(c));

const structSig = (c: Circuit) => c.nodes.map(n => `${n.id}|${n.kind}|${n.n ?? ''}|${n.label ?? ''}|${Math.round(n.y)}|${Math.round(n.x)}`).join(';') + '#' + c.wires.map(w => w.id + '<' + w.a + '.' + w.ao).join(';');
const go = (h: string) => { window.location.hash = h; };
const partsUsed = (c: Circuit) => c.nodes.filter(n => !IO.has(n.kind) && !n.lock).length;

// ---------------- page ----------------
export default function LogicLab({ id }: { id?: string }) {
  const [store, setStore] = useState<Store>(() => load<Store>(KEY, { solved: {}, work: {} }));
  const [chips, setChips] = useState<ChipDef[]>(() => loadArr<ChipDef>(CHIP_KEY));
  const lesson = lessonById(id ?? store.last) ?? LESSONS[0];
  useEffect(() => { if (!id) go('#/logic/' + lesson.id); }, [id, lesson.id]);

  const [circ, setCirc] = useState<Circuit>(() => clone(store.work[lesson.id] ?? lesson.start));
  const [sel, setSel] = useState<{ t: 'n' | 'w'; id: string } | null>(null);
  const demoRef = useRef(false);
  const [cid, setCid] = useState(lesson.id);
  if (cid !== lesson.id) {
    setCid(lesson.id);
    setCirc(clone(store.work[lesson.id] ?? lesson.start));
    setSel(null);
  }
  useEffect(() => {
    if (demoRef.current) return;
    const t = setTimeout(() => setStore(s => { const n = { ...s, work: { ...s.work, [lesson.id]: circ }, last: lesson.id }; save(KEY, n); return n; }), 250);
    return () => clearTimeout(t);
  }, [circ, lesson.id]);
  useEffect(() => save(CHIP_KEY, chips), [chips]);

  const chipMap = useMemo(() => Object.fromEntries(chips.map(c => [c.id, c])), [chips]);
  const sig = structSig(circ);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const net = useMemo(() => compile(circ, chipMap), [sig, chipMap]);
  const simRef = useRef<Sim | null>(null);
  const sim = useMemo(() => { const s = new Sim(net); if (simRef.current) s.v = simRef.current.v; simRef.current = s; return s; }, [net]);
  const inSig = circ.nodes.map(n => (n.on ? 1 : 0)).join('');
  const hist = useRef<Record<string, Bit>[]>([]);
  const histFor = useRef(lesson.id);
  if (histFor.current !== lesson.id) { histFor.current = lesson.id; hist.current = []; }
  const live = useMemo(() => {
    sim.settle(inputsOf(circ, net));
    const rec: Record<string, Bit> = {};
    const byY = [...circ.nodes].sort((a, b) => a.y - b.y);
    for (const n of byY) if ((n.kind === 'IN' || n.kind === 'CLK') && n.label) rec[n.label] = n.on ?? 0;
    for (const n of byY) if (n.kind === 'OUT' && n.label) rec[n.label] = sim.get(net.read.get(n.id)?.[0] ?? '0');
    const h = hist.current, last = h[h.length - 1];
    if (!last || JSON.stringify(last) !== JSON.stringify(rec)) { h.push(rec); if (h.length > 48) h.shift(); }
    return { v: new Map(sim.v), unstable: sim.unstable };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim, inSig]);

  // ---------- checking ----------
  const insL = lesson.ins ?? (lesson.id === 'free' ? topIns(circ).map(n => n.label ?? '') : []);
  const outsL = lesson.outs ?? (lesson.id === 'free' ? topOuts(circ).map(n => n.label ?? '') : []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const table = useMemo(() => (insL.length && outsL.length && !lesson.seq ? truthTable(circ, chipMap, insL, outsL, net) : null), [net, lesson.id, insL.join(), outsL.join()]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seq = useMemo(() => (lesson.seq ? runSeq(circ, chipMap, lesson.ins ?? [], lesson.seq) : null), [net, lesson.id]);
  const goalKey = insL.join(',') + '|' + outsL.join(',');
  const [goals, setGoals] = useState<Record<string, number[][]>>({});
  const freeGoal = lesson.id === 'free' && table ? goals[goalKey] : undefined;
  const want = lesson.fn && table ? table.map(r => lesson.fn!(r.ins)) : freeGoal && table && freeGoal.length === table.length ? freeGoal : null;
  const toggleGoal = (row: number, col: number) => setGoals(g => {
    const cur = g[goalKey] && table && g[goalKey].length === table.length ? g[goalKey].map(r => [...r]) : (table ?? []).map(r => [...r.outs]);
    cur[row][col] = cur[row][col] ? 0 : 1; return { ...g, [goalKey]: cur };
  });
  // Simulate: walk the switches through every row (or every test step), then give a verdict
  const [simRowI, setSimRowI] = useState(-1);
  const [verdict, setVerdict] = useState<{ id: string; ok: boolean; bad: number; of: number } | null>(null);
  const simTimer = useRef<number[]>([]);
  useEffect(() => () => simTimer.current.forEach(clearTimeout), []);
  useEffect(() => { setVerdict(null); }, [lesson.id, sig]);
  const matches = !!(table && want && table.every((r, i) => !r.unstable && r.outs.every((o, j) => o === want[i][j])));
  const correct = lesson.fn ? matches : lesson.seq ? !!seq?.every(r => r.ok) : false;
  const solved = lesson.exam ? !!(verdict && verdict.id === lesson.id && verdict.ok) : correct;
  const simulate = () => {
    simTimer.current.forEach(clearTimeout); simTimer.current = [];
    setVerdict(null);
    if (lesson.seq && seq) { play(); simTimer.current.push(window.setTimeout(() => setVerdict({ id: lesson.id, ok: seq.every(r => r.ok), bad: seq.filter(r => !r.ok).length, of: seq.length }), 700 * (seq.length + 1) + 200)); return; }
    if (!table) return;
    const dt = Math.max(160, Math.min(450, 5000 / table.length));
    table.forEach((r, i) => simTimer.current.push(window.setTimeout(() => { setRow(r.ins); setSimRowI(i); }, dt * i)));
    simTimer.current.push(window.setTimeout(() => {
      setSimRowI(-1);
      const bad = want ? table.filter((r, i) => r.unstable || r.outs.some((o, j) => o !== want[i][j])).length : 0;
      setVerdict({ id: lesson.id, ok: !!want && bad === 0, bad, of: table.length });
    }, dt * table.length + 250));
  };
  const used = partsUsed(circ);
  useEffect(() => {
    const explore = !lesson.fn && !lesson.seq && lesson.id !== 'free';
    if ((solved || explore) && (store.solved[lesson.id] === undefined || (solved && used < store.solved[lesson.id]))) {
      setStore(s => { const n = { ...s, solved: { ...s.solved, [lesson.id]: explore ? 0 : used } }; save(KEY, n); return n; });
    }
  }, [solved, used, lesson, store.solved]);

  // ---------- clock ----------
  const hasClk = circ.nodes.some(n => n.kind === 'CLK');
  const [run, setRun] = useState(false);
  const [hz, setHz] = useState(2);
  const tick = useCallback(() => setCirc(c => ({ ...c, nodes: c.nodes.map(n => (n.kind === 'CLK' ? { ...n, on: n.on ? 0 : 1 } : n)) })), []);
  useEffect(() => {
    if (!run || !hasClk) return;
    const t = setInterval(tick, 500 / hz);
    return () => clearInterval(t);
  }, [run, hz, hasClk, tick]);

  // ---------- test playback ----------
  const [playing, setPlaying] = useState(-1);
  const [ptab, setPtab] = useState<'table' | 'explain' | 'timing'>('table');
  const [focusId, setFocusId] = useState<string | null>(null);
  const play = () => {
    if (!lesson.seq) return;
    const steps = lesson.seq, ins = lesson.ins ?? [];
    const setVals = (vals: Record<string, Bit>) => setCirc(c => ({ ...c, nodes: c.nodes.map(n => (n.kind === 'IN' && n.label && n.label in vals ? { ...n, on: vals[n.label] } : n)) }));
    const cur: Record<string, Bit> = {}; ins.forEach(l => { cur[l] = 0; });
    setVals(cur); setPlaying(0);
    steps.forEach((st, i) => setTimeout(() => { Object.assign(cur, st.set); setVals({ ...cur }); setPlaying(i + 1); if (i === steps.length - 1) setTimeout(() => setPlaying(-1), 900); }, 700 * (i + 1)));
  };

  const setRow = (ins: Bit[]) => setCirc(c => ({ ...c, nodes: c.nodes.map(n => { const i = n.kind === 'IN' ? insL.indexOf(n.label ?? '') : -1; return i >= 0 ? { ...n, on: ins[i] } : n; }) }));
  const reset = () => { setCirc(clone(lesson.start)); setSel(null); hist.current = []; };
  // ---------- "show me how" ----------
  const [demo, setDemo] = useState<{ steps: DemoStep[]; i: number; saved: Circuit; playing: boolean } | null>(null);
  const demoOk = useMemo(() => !!demoSteps(lesson), [lesson]);
  const startDemo = () => { const st = demoSteps(lesson); if (!st) return; setDemo({ steps: st, i: 0, saved: circ, playing: true }); setCirc(clone(st[0].circ)); setSel(null); };
  const demoGo = (i: number) => setDemo(d => { if (!d) return d; const k = Math.max(0, Math.min(d.steps.length - 1, i)); setCirc(clone(d.steps[k].circ)); setFocusId(d.steps[k].focus ?? null); return { ...d, i: k }; });
  const endDemo = (keep: boolean) => { if (!demo) return; if (!keep) setCirc(demo.saved); setDemo(null); setFocusId(null); };
  useEffect(() => {
    if (!demo?.playing) return;
    if (demo.i >= demo.steps.length - 1) { setDemo(d => (d ? { ...d, playing: false } : d)); return; }
    const t = setTimeout(() => demoGo(demo.i + 1), 2600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo?.playing, demo?.i]);
  useEffect(() => { setDemo(null); }, [lesson.id]);
  demoRef.current = !!demo;

  const idx = LESSONS.findIndex(l => l.id === lesson.id);
  const next = idx >= 0 ? LESSONS[idx + 1] : undefined;
  const palette = lesson.palette.filter(k => k !== 'MY');
  const showMine = lesson.palette.includes('MY');
  const doneN = LESSONS.filter(l => store.solved[l.id] !== undefined).length;

  return (
    <div className="logic">
      <aside className="lg-side">
        <div className="lg-side-head">
          <h1>Logic <FidelityBadge f={logicFidelity()} /></h1>
          <p className="muted small">{doneN} of {LESSONS.length} done</p>
          <div className="lg-prog"><i style={{ width: `${(doneN / LESSONS.length) * 100}%` }} /></div>
          <select className="lg-pick" value={lesson.id} onChange={e => go('#/logic/' + e.target.value)} aria-label="Lesson">
            <option value="free">Free build</option>
            {SECTIONS.map(sec => <optgroup key={sec} label={sec}>{LESSONS.filter(l => l.sec === sec).map(l => <option key={l.id} value={l.id}>{store.solved[l.id] !== undefined ? '✓ ' : ''}{l.title}</option>)}</optgroup>)}
          </select>
        </div>
        <a className={'lg-free' + (lesson.id === 'free' ? ' cur' : '')} href="#/logic/free">Free build <span>save your own chips</span></a>
        {SECTIONS.map(sec => (
          <div key={sec} className="lg-sec">
            <h4>{sec}</h4>
            {LESSONS.filter(l => l.sec === sec).map(l => (
              <a key={l.id} href={'#/logic/' + l.id} className={(l.id === lesson.id ? 'cur ' : '') + (store.solved[l.id] !== undefined ? 'done' : '')}>
                <span className="dd" />{l.title}
              </a>
            ))}
          </div>
        ))}
      </aside>

      <section className="lg-main">
        <Editor circ={circ} setCirc={setCirc} net={net} v={live.v} unstable={live.unstable} chipMap={chipMap} palette={palette}
          mine={showMine ? chips : []} setChips={setChips} sel={sel} setSel={setSel} key={lesson.id} focusId={focusId}
          clock={hasClk ? { run, setRun, hz, setHz, tick } : null} />
        {demo && (
          <div className="lg-demo">
            <div className="lg-demo-top"><span>Show me how · step {demo.i + 1} of {demo.steps.length}</span><b>{demo.steps[demo.i].title}</b></div>
            <p>{demo.steps[demo.i].say}</p>
            <div className="lg-demo-bar">
              <button className="small ghost" onClick={() => { setDemo(d => d && { ...d, playing: false }); demoGo(demo.i - 1); }} disabled={demo.i === 0}>‹</button>
              <button className="small" onClick={() => setDemo(d => d && { ...d, playing: !d.playing, i: d.playing ? d.i : d.i >= d.steps.length - 1 ? 0 : d.i })}>{demo.playing ? 'Pause' : demo.i >= demo.steps.length - 1 ? 'Replay' : 'Play'}</button>
              <button className="small ghost" onClick={() => { setDemo(d => d && { ...d, playing: false }); demoGo(demo.i + 1); }} disabled={demo.i >= demo.steps.length - 1}>›</button>
              <div className="lg-demo-track">{demo.steps.map((_, i) => <i key={i} className={i <= demo.i ? 'on' : ''} onClick={() => { setDemo(d => d && { ...d, playing: false }); demoGo(i); }} />)}</div>
              <button className="small ghost" onClick={() => endDemo(false)}>Back to my circuit</button>
              {demo.i >= demo.steps.length - 1 && <button className="small" onClick={() => endDemo(true)}>Keep this one</button>}
            </div>
          </div>
        )}
      </section>

      <aside className="lg-panel">
        <LessonCard demo={demoOk && !demo ? startDemo : undefined} lesson={lesson} solved={solved} used={used} best={store.solved[lesson.id]} next={next} reset={reset}
          simulate={simulate} simulating={simRowI >= 0 || playing >= 0} verdict={verdict && verdict.id === lesson.id ? verdict : null}
          canSim={!!((lesson.fn || lesson.seq) || (lesson.id === 'free' && want))} />
        {(solved || lesson.id === 'free') && <SaveChip circ={circ} chips={chips} setChips={setChips} defName={lesson.id === 'free' ? '' : lesson.title} />}
        <div className="seg lg-ptabs">{([['table', lesson.seq ? 'Test' : 'Truth table'], ['explain', 'How it settles'], ['timing', 'Timing']] as const).map(([k, l]) => <button key={k} className={ptab === k ? 'on' : ''} onClick={() => setPtab(k)}>{l}</button>)}</div>
        {ptab === 'table' && <>
          {table && <TruthTable insL={insL} outsL={outsL} rows={table} want={want} hide={!!lesson.hideGoal || (!!lesson.exam && !verdict)} live={circ} setRow={setRow} memory={net.memory}
            simRow={simRowI} goalEdit={lesson.id === 'free' ? toggleGoal : undefined} hasGoal={!!want} />}
          {lesson.id === 'free' && !table && <p className="muted small lg-note">Add at least one switch and one light to see the truth table.</p>}
          {lesson.seq && seq && <SeqTable lesson={lesson} res={seq} play={play} playing={playing} />}
        </>}
        {ptab === 'explain' && <Explain circ={circ} chipMap={chipMap} net={net} v={live.v} table={table} insL={insL} outsL={outsL} memory={net.memory} onFocus={setFocusId} math={lesson.math} />}
        {ptab === 'timing' && <Timing hist={hist.current} />}
      </aside>
    </div>
  );
}

// ---------------- lesson card ----------------
function LessonCard({ demo, lesson, solved, used, best, next, reset, simulate, simulating, verdict, canSim }: { lesson: Lesson; solved: boolean; used: number; best?: number; next?: Lesson; reset: () => void; simulate: () => void; simulating: boolean; verdict: { ok: boolean; bad: number; of: number } | null; canSim: boolean; demo?: () => void }) {
  const [hint, setHint] = useState(false);
  useEffect(() => setHint(false), [lesson.id]);
  const checkable = !!(lesson.fn || lesson.seq);
  return (
    <div className="lg-card">
      {lesson.sec && <p className="lg-kicker">{lesson.sec}</p>}
      <h2>{lesson.title}</h2>
      {lesson.intro.map((p, i) => <p key={i}>{p}</p>)}
      {lesson.why && <p className="lg-why"><b>In robots:</b> {lesson.why}</p>}
      {lesson.math && <div className="lg-math"><b>The maths</b>{lesson.math.map((m, i) => <code key={i}>{m}</code>)}</div>}
      {lesson.task && <div className="lg-task"><b>{lesson.exam ? 'Test yourself' : 'Your task'}</b><span>{lesson.task}</span></div>}
      {canSim && <button className="primary lg-simbtn" onClick={simulate} disabled={simulating}>{simulating ? 'Simulating…' : '▶ Simulate'}</button>}
      {verdict && !verdict.ok && <div className="lg-bad"><b>Not yet</b><span>{verdict.bad} of {verdict.of} {lesson.seq ? 'test steps' : 'rows'} give the wrong answer. Rows marked red in the table show where.</span></div>}
      {checkable && (solved
        ? <div className="lg-ok">
            <b>Solved</b>
            <span>{used} part{used === 1 ? '' : 's'}{lesson.best !== undefined && lesson.best > 0 ? (used <= lesson.best ? ' · at or under par' : ` · par is ${lesson.best}, can you get there?`) : ''}{verdict?.ok ? ` · simulated all ${verdict.of}` : ''}</span>
            {next && <button className="primary small" onClick={() => go('#/logic/' + next.id)}>Next: {next.title}</button>}
          </div>
        : <div className="lg-todo">{best !== undefined ? `Solved before with ${best} parts. ` : ''}{lesson.exam ? 'No live hints here: build it, then press Simulate.' : lesson.seq ? 'Checked by the test below, or press Simulate to watch it.' : 'Checked live against the truth table below. Simulate plays every row on your circuit.'}</div>)}
      <div className="lg-card-tools">
        {lesson.hint && <button className="ghost small" onClick={() => setHint(h => !h)}>{hint ? 'Hide hint' : 'Hint'}</button>}
        <button className="ghost small" onClick={reset}>Start over</button>
        {demo && <button className="ghost small" onClick={demo}>Show me how</button>}
      </div>
      {hint && lesson.hint && <p className="lg-hint">{lesson.hint}</p>}
    </div>
  );
}

function SaveChip({ circ, chips, setChips, defName }: { circ: Circuit; chips: ChipDef[]; setChips: (f: (c: ChipDef[]) => ChipDef[]) => void; defName: string }) {
  const [name, setName] = useState(defName.toUpperCase().slice(0, 14));
  const [msg, setMsg] = useState('');
  useEffect(() => { setName(defName.toUpperCase().slice(0, 14)); setMsg(''); }, [defName]);
  const ins = circ.nodes.filter(n => n.kind === 'IN').length, outs = circ.nodes.filter(n => n.kind === 'OUT').length;
  const doSave = () => {
    const nm = name.trim().toUpperCase();
    if (!nm) return setMsg('Give it a name.');
    if (!ins || !outs) return setMsg('A chip needs at least one switch and one light.');
    if (circ.nodes.some(n => n.kind === 'CLK')) return setMsg('Clocks can\'t go inside a chip. Use a switch for the clock input.');
    const lbls = circ.nodes.filter(n => n.kind === 'IN' || n.kind === 'OUT').map(n => n.label);
    if (new Set(lbls).size !== lbls.length) return setMsg('Every switch and light needs a different name.');
    const old = chips.find(c => c.name === nm);
    const body: Circuit = clone({ nodes: circ.nodes.map(n => ({ ...n, lock: false, on: 0 })), wires: circ.wires });
    setChips(cs => old ? cs.map(c => (c.id === old.id ? { ...c, circuit: body } : c)) : [...cs, { id: uid(), name: nm, circuit: body }]);
    setMsg(old ? `Updated ${nm}.` : `Saved. ${nm} is now in the parts bar under "My chips" in Free build and the last lessons.`);
  };
  return (
    <div className="lg-save">
      <b>Save as chip</b>
      <p className="muted small">Your switches become its inputs and your lights its outputs, top to bottom.</p>
      <div className="lg-save-row">
        <input value={name} maxLength={14} placeholder="CHIP NAME" onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSave()} />
        <button className="small" onClick={doSave}>Save</button>
      </div>
      {msg && <p className="small lg-save-msg">{msg}</p>}
    </div>
  );
}

function TruthTable({ insL, outsL, rows, want, live, setRow, memory, hide, simRow, goalEdit, hasGoal }: { simRow: number; goalEdit?: (row: number, col: number) => void; hasGoal: boolean; hide: boolean; insL: string[]; outsL: string[]; rows: ReturnType<typeof truthTable>; want: number[][] | null; live: Circuit; setRow: (b: Bit[]) => void; memory: boolean }) {
  if (!rows) return <p className="muted small lg-note">Too many inputs for a truth table (8 is the limit).</p>;
  const cur = insL.map(l => live.nodes.find(n => n.kind === 'IN' && n.label === l)?.on ?? 0);
  const curI = rows.findIndex(r => r.ins.every((b, i) => b === cur[i]));
  const bad = want ? rows.filter((r, i) => r.outs.some((o, j) => o !== want[i][j]) || r.unstable).length : 0;
  return (
    <div className="lg-block">
      <div className="lg-block-head">
        <b>Truth table</b>
        <span className="muted small">{goalEdit ? (hasGoal ? (bad ? `${bad} of ${rows.length} rows differ from your goal` : 'matches your goal') : 'click a goal cell to set the answer you want') : want && !hide ? (bad ? `${bad} of ${rows.length} rows wrong` : 'all rows match') : 'click a row to set the switches'}</span>
      </div>
      {memory && !want && <p className="muted small">This circuit has a loop or memory, so its outputs depend on what happened before. Each row starts fresh.</p>}
      <div className="lg-tt-wrap">
        <table className="lg-tt">
          <thead><tr>{insL.map(l => <th key={l}>{l}</th>)}<th className="sep" />{outsL.map(l => <th key={l}>{l}</th>)}{(want || goalEdit) && <th className="goal">goal</th>}</tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const ok = hide || !want || (!r.unstable && r.outs.every((o, j) => o === want[i][j]));
              return (
                <tr key={i} className={(i === curI ? 'cur ' : '') + (i === simRow ? 'sim ' : '') + (ok ? '' : 'bad')} onClick={() => setRow(r.ins)}>
                  {r.ins.map((b, j) => <td key={j} className={b ? 'one' : ''}>{b}</td>)}
                  <td className="sep" />
                  {r.outs.map((b, j) => <td key={j} className={(b ? 'one ' : '') + (want && !hide && want[i][j] !== b ? 'wrong' : '')}>{r.unstable ? '~' : b}</td>)}
                  {goalEdit ? <td className="goal edit">{(want?.[i] ?? r.outs).map((g, j) => <button key={j} onClick={e => { e.stopPropagation(); goalEdit(i, j); }} className={g ? 'one' : ''}>{g}</button>)}</td>
                    : want && <td className="goal">{hide ? '?' : want[i].join(' ')}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SeqTable({ lesson, res, play, playing }: { lesson: Lesson; res: ReturnType<typeof runSeq>; play: () => void; playing: number }) {
  const steps = lesson.seq!;
  const okN = res.filter(r => r.ok).length;
  return (
    <div className="lg-block">
      <div className="lg-block-head">
        <b>Test</b>
        <span className="muted small">{okN} of {steps.length} steps pass</span>
        <button className="small" onClick={play} disabled={playing >= 0}>{playing >= 0 ? 'Playing…' : 'Run test'}</button>
      </div>
      <p className="muted small">Each step changes some switches, then checks the light. "Run test" plays it on your circuit so you can watch.</p>
      <table className="lg-tt lg-seq">
        <thead><tr><th>#</th><th>change</th><th>expect</th><th>got</th></tr></thead>
        <tbody>
          {steps.map((st, i) => (
            <tr key={i} className={(playing === i + 1 ? 'cur ' : '') + (res[i].ok ? '' : 'bad')}>
              <td>{i + 1}</td>
              <td>{Object.entries(st.set).map(([k, v]) => `${k}=${v}`).join(' ')}</td>
              <td>{Object.entries(st.expect).map(([k, v]) => `${k}=${v}`).join(' ')}</td>
              <td className={res[i].ok ? 'okc' : 'wrong'}>{res[i].unstable ? 'unstable' : Object.entries(res[i].got).map(([k, v]) => `${k}=${v}`).join(' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Timing({ hist }: { hist: Record<string, Bit>[] }) {
  if (hist.length < 2) return <div className="lg-block"><div className="lg-block-head"><b>Timing</b><span className="muted small">flip a switch to start drawing</span></div></div>;
  const keys = [...new Set(hist.flatMap(h => Object.keys(h)))].slice(0, 10);
  const H = 22, CW = 12, LW = 46, W = LW + hist.length * CW + 4;
  return (
    <div className="lg-block">
      <div className="lg-block-head"><b>Timing</b><span className="muted small">each change, oldest on the left</span></div>
      <div className="lg-timing">
        <svg width={W} height={keys.length * H + 4}>
          {keys.map((k, r) => {
            const y0 = r * H + 4, hi = y0 + 3, lo = y0 + H - 7;
            let d = '';
            hist.forEach((h, i) => { const y = h[k] ? hi : lo; const x = LW + i * CW; d += (i ? ` L${x} ${y}` : `M${x} ${y}`) + ` L${x + CW} ${y}`; });
            return (
              <g key={k}>
                <text x={0} y={y0 + H / 2} className="lg-tk">{k}</text>
                <line x1={LW} x2={W} y1={lo} y2={lo} className="lg-tbase" />
                <path d={d} className="lg-twave" />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ---------------- editor ----------------
type Drag =
  | { mode: 'move'; id: string; ox: number; oy: number; sx: number; sy: number; moved: boolean }
  | { mode: 'wire'; node: string; pin: number; out: boolean; x0: number; y0: number }
  | { mode: 'pan'; sx: number; sy: number; vx: number; vy: number; k: number };
interface View { x: number; y: number; w: number; h: number }

interface EditorProps {
  circ: Circuit; setCirc: (f: (c: Circuit) => Circuit) => void; net: Net; v: Map<string, Bit>; unstable: boolean;
  chipMap: Record<string, ChipDef>; palette: string[]; mine: ChipDef[]; setChips: (f: (c: ChipDef[]) => ChipDef[]) => void;
  sel: { t: 'n' | 'w'; id: string } | null; setSel: (s: { t: 'n' | 'w'; id: string } | null) => void; focusId?: string | null;
  clock: { run: boolean; setRun: (f: (b: boolean) => boolean) => void; hz: number; setHz: (n: number) => void; tick: () => void } | null;
}

const LETTERS_IN = 'ABCDEFGHIJKLMNOP'.split(''), LETTERS_OUT = 'YZXWVUTS'.split('');

function Editor({ circ, setCirc, net, v, unstable, chipMap, palette, mine, setChips, sel, setSel, clock, focusId }: EditorProps) {
  const [names, setNames] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const fit = useCallback((c: Circuit): View => {
    if (!c.nodes.length) return { x: 0, y: 0, w: 720, h: 420 };
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const n of c.nodes) { const g = geo(n, chipMap); x0 = Math.min(x0, n.x - 50); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + g.w + 60); y1 = Math.max(y1, n.y + g.h); }
    const narrow = (svgRef.current?.clientWidth ?? 1000) < 600;
    const w = Math.max(narrow ? 300 : 640, x1 - x0 + (narrow ? 40 : 80)), h = Math.max(narrow ? 240 : 380, y1 - y0 + 80);
    return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
  }, [chipMap]);
  const [view, setView] = useState<View>(() => fit(circ));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => setView(fit(circ)), []);
  const drag = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [hoverPin, setHoverPin] = useState<string | null>(null);

  const toSvg = (cx: number, cy: number) => {
    const s = svgRef.current!; const pt = s.createSVGPoint(); pt.x = cx; pt.y = cy;
    const p = pt.matrixTransform(s.getScreenCTM()!.inverse()); return { x: p.x, y: p.y };
  };
  const nodeById = (id: string) => circ.nodes.find(n => n.id === id);
  const pinPos = (n: LNode, out: boolean, i: number) => { const g = geo(n, chipMap); const p = (out ? g.outs : g.ins)[i]; return { x: n.x + p.x, y: n.y + p.y }; };
  const val = (k?: string): Bit => (k ? v.get(k) ?? 0 : 0);

  // ---- editing ----
  const addNode = (kind: string, at?: { x: number; y: number }) => {
    const n: LNode = { id: uid(), kind, x: 0, y: 0 };
    if (kind === 'IN') { n.label = LETTERS_IN.find(l => !circ.nodes.some(m => m.label === l)) ?? 'IN'; n.on = 0; }
    if (kind === 'OUT') n.label = LETTERS_OUT.find(l => !circ.nodes.some(m => m.label === l)) ?? 'OUT';
    if (kind === 'CLK') { n.label = circ.nodes.some(m => m.label === 'CLK') ? 'CLK' + (circ.nodes.filter(m => m.kind === 'CLK').length + 1) : 'CLK'; n.on = 0; }
    if (MULTI.has(kind)) n.n = 2;
    const g = geo(n, chipMap);
    let x = at ? at.x - g.w / 2 : view.x + view.w / 2 - g.w / 2, y = at ? at.y - g.h / 2 : view.y + view.h / 2 - g.h / 2;
    const hit = (yy: number) => circ.nodes.some(m => { const mg = geo(m, chipMap); return x < m.x + mg.w + 10 && x + g.w + 10 > m.x && yy < m.y + mg.h + 10 && yy + g.h + 10 > m.y; });
    let tries = 0; while (!at && hit(y) && tries++ < 30) y += 30;
    n.x = Math.round(x / 10) * 10; n.y = Math.round(y / 10) * 10;
    setCirc(c => ({ ...c, nodes: [...c.nodes, n] }));
    setSel({ t: 'n', id: n.id });
  };
  const del = useCallback(() => {
    if (!sel) return;
    if (sel.t === 'w') setCirc(c => ({ ...c, wires: c.wires.filter(w => w.id !== sel.id) }));
    else {
      const n = circ.nodes.find(m => m.id === sel.id);
      if (!n || n.lock) return;
      setCirc(c => ({ nodes: c.nodes.filter(m => m.id !== sel.id), wires: c.wires.filter(w => w.a !== sel.id && w.b !== sel.id) }));
    }
    setSel(null);
  }, [sel, circ.nodes, setCirc, setSel]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
      if (e.key === 'Escape') setSel(null);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [del, setSel]);
  const patchNode = (id: string, p: Partial<LNode>) => setCirc(c => ({ ...c, nodes: c.nodes.map(n => (n.id === id ? { ...n, ...p } : n)) }));
  const setInputs = (id: string, k: number) => setCirc(c => ({ nodes: c.nodes.map(n => (n.id === id ? { ...n, n: k } : n)), wires: c.wires.filter(w => !(w.b === id && w.bi >= k)) }));
  const connect = (a: string, ao: number, bb: string, bi: number) => {
    const w: LWire = { id: `${bb}:${bi}`, a, ao, b: bb, bi };
    setCirc(c => ({ ...c, wires: [...c.wires.filter(x => x.id !== w.id), w] }));
  };

  // ---- pointer ----
  const onPinDown = (e: React.PointerEvent, n: LNode, out: boolean, i: number) => {
    e.stopPropagation(); e.preventDefault();
    svgRef.current?.setPointerCapture(e.pointerId);
    let start = { node: n.id, pin: i, out };
    if (!out) {
      const ex = circ.wires.find(w => w.b === n.id && w.bi === i);
      if (ex) { setCirc(c => ({ ...c, wires: c.wires.filter(w => w.id !== ex.id) })); start = { node: ex.a, pin: ex.ao, out: true }; }
    }
    const sn = nodeById(start.node)!;
    const p0 = pinPos(sn, start.out, start.pin);
    drag.current = { mode: 'wire', ...start, x0: p0.x, y0: p0.y };
    const p = toSvg(e.clientX, e.clientY);
    setGhost({ x1: p0.x, y1: p0.y, x2: p.x, y2: p.y });
  };
  const onNodeDown = (e: React.PointerEvent, n: LNode) => {
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    const p = toSvg(e.clientX, e.clientY);
    drag.current = { mode: 'move', id: n.id, ox: p.x - n.x, oy: p.y - n.y, sx: e.clientX, sy: e.clientY, moved: false };
    setSel({ t: 'n', id: n.id });
  };
  const onBgDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    const s = svgRef.current!;
    drag.current = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, k: Math.max(view.w / s.clientWidth, view.h / s.clientHeight) };
    setSel(null);
  };
  const findPin = (x: number, y: number, wantOut: boolean) => {
    let best: { n: LNode; i: number; d: number } | null = null;
    for (const n of circ.nodes) {
      const g = geo(n, chipMap);
      (wantOut ? g.outs : g.ins).forEach((p, i) => { const d = Math.hypot(n.x + p.x - x, n.y + p.y - y); if (d < 16 && (!best || d < best.d)) best = { n, i, d }; });
    }
    if (best) return best as { n: LNode; i: number; d: number };
    // dropped on a part's body: take its nearest pin of the right kind
    for (const n of circ.nodes) {
      const g = geo(n, chipMap);
      if (x < n.x || x > n.x + g.w || y < n.y || y > n.y + g.h) continue;
      const pins = wantOut ? g.outs : g.ins;
      if (!pins.length) continue;
      let bi = 0, bd = 1e9;
      pins.forEach((p, i) => { const taken = !wantOut && circ.wires.some(w => w.b === n.id && w.bi === i); const d = Math.abs(n.y + p.y - y) + (taken ? 30 : 0); if (d < bd) { bd = d; bi = i; } });
      return { n, i: bi, d: 0 };
    }
    return null;
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) {
      const p = toSvg(e.clientX, e.clientY);
      const hit = findPin(p.x, p.y, true) ?? null;
      setHoverPin(hit && hit.d > 0 ? `${hit.n.id}.o${hit.i}` : null);
      return;
    }
    if (d.mode === 'move') {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
      if (!d.moved) return;
      const p = toSvg(e.clientX, e.clientY);
      patchNode(d.id, { x: Math.round((p.x - d.ox) / 10) * 10, y: Math.round((p.y - d.oy) / 10) * 10 });
    } else if (d.mode === 'wire') {
      const p = toSvg(e.clientX, e.clientY);
      const hit = findPin(p.x, p.y, !d.out);
      const end = hit ? pinPos(hit.n, !d.out, hit.i) : p;
      setGhost({ x1: d.x0, y1: d.y0, x2: end.x, y2: end.y });
    } else {
      setView(vw => ({ ...vw, x: d.vx - (e.clientX - d.sx) * d.k, y: d.vy - (e.clientY - d.sy) * d.k }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (d.mode === 'move' && !d.moved) {
      const n = nodeById(d.id);
      if (n?.kind === 'IN') patchNode(n.id, { on: n.on ? 0 : 1 });
    }
    if (d.mode === 'wire') {
      setGhost(null);
      const p = toSvg(e.clientX, e.clientY);
      const hit = findPin(p.x, p.y, !d.out);
      if (hit) { if (d.out) connect(d.node, d.pin, hit.n.id, hit.i); else connect(hit.n.id, hit.i, d.node, d.pin); }
    }
  };
  useEffect(() => {
    const s = svgRef.current; if (!s) return;
    const wh = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      const f = Math.exp(Math.max(-0.4, Math.min(0.4, e.deltaY * 0.0015)));
      setView(vw => { const w = Math.min(4000, Math.max(240, vw.w * f)); const k = w / vw.w; return { x: p.x - (p.x - vw.x) * k, y: p.y - (p.y - vw.y) * k, w, h: vw.h * k }; });
    };
    s.addEventListener('wheel', wh, { passive: false });
    return () => s.removeEventListener('wheel', wh);
  });
  const zoom = (f: number) => setView(vw => { const cx = vw.x + vw.w / 2, cy = vw.y + vw.h / 2; return { x: cx - (vw.w * f) / 2, y: cy - (vw.h * f) / 2, w: vw.w * f, h: vw.h * f }; });

  const selNode = sel?.t === 'n' ? nodeById(sel.id) : undefined;
  const [armDel, setArmDel] = useState<string | null>(null);

  return (
    <div className="lg-editor">
      <div className="lg-bar">
        <div className="lg-pal">
          {palette.length > 0 && <span className="lg-pal-l">Parts</span>}
          {palette.map(k => <PalItem key={k} kind={k} label={BUILTIN[k]?.name ?? k} tip={PART_INFO[k] ?? BUILTIN[k]?.blurb} onAdd={() => addNode(k)} />)}
          {mine.length > 0 && <span className="lg-pal-l">My chips</span>}
          {mine.map(c => (
            <span key={c.id} className="lg-mine">
              <PalItem kind={'C:' + c.id} label={c.name} tip={`Your chip: ${c.circuit.nodes.filter(n => n.kind === 'IN').length} in, ${c.circuit.nodes.filter(n => n.kind === 'OUT').length} out`} onAdd={() => addNode('C:' + c.id)} />
              <button className="lg-x" title="Delete this chip" onClick={() => { if (armDel === c.id) { setChips(cs => cs.filter(x => x.id !== c.id)); setArmDel(null); } else { setArmDel(c.id); setTimeout(() => setArmDel(a => (a === c.id ? null : a)), 2500); } }}>{armDel === c.id ? 'delete?' : '×'}</button>
            </span>
          ))}
        </div>
        {clock && (
          <div className="lg-clock">
            <button className={'small' + (clock.run ? ' on' : '')} onClick={() => clock.setRun(r => !r)}>{clock.run ? 'Pause clock' : 'Run clock'}</button>
            <button className="small ghost" onClick={clock.tick} title="Flip the clock once">Step</button>
            <div className="seg">{[1, 2, 4].map(h => <button key={h} className={clock.hz === h ? 'on' : ''} onClick={() => clock.setHz(h)}>{h} Hz</button>)}</div>
          </div>
        )}
      </div>
      <div className="lg-canvas">
        <svg ref={svgRef} className={names ? '' : 'lg-noname'} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet"
          onPointerDown={onBgDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setGhost(null); }}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { const k = e.dataTransfer.getData('text/logic'); if (k) { e.preventDefault(); addNode(k, toSvg(e.clientX, e.clientY)); } }}>
          <defs>
            <pattern id="lg-dots" width={20} height={20} patternUnits="userSpaceOnUse"><circle cx={1} cy={1} r={1} fill="#2a2a30" /></pattern>
            <filter id="lg-glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation={4} /></filter>
          </defs>
          <rect x={view.x - 2000} y={view.y - 2000} width={view.w + 4000} height={view.h + 4000} fill="url(#lg-dots)" />
          {circ.wires.map(w => {
            const a = nodeById(w.a), bn = nodeById(w.b);
            if (!a || !bn) return null;
            const ga = geo(a, chipMap), gb = geo(bn, chipMap);
            if (!ga.outs[w.ao] || !gb.ins[w.bi]) return null;
            const p1 = pinPos(a, true, w.ao), p2 = pinPos(bn, false, w.bi);
            const d = wirePath(p1.x, p1.y, p2.x, p2.y);
            const on = val(net.wireKey.get(w.id)) === 1;
            const isSel = sel?.t === 'w' && sel.id === w.id;
            return (
              <g key={w.id} className={'lg-wire' + (on ? ' on' : '') + (isSel ? ' sel' : '')}>
                <path d={d} className="hit" onPointerDown={e => { e.stopPropagation(); setSel({ t: 'w', id: w.id }); }} onDoubleClick={() => setCirc(c => ({ ...c, wires: c.wires.filter(x => x.id !== w.id) }))} />
                {on && <path d={d} className="glow" />}
                <path d={d} className="core" />
              </g>
            );
          })}
          {circ.nodes.map(n => (
            <NodeView key={n.id} n={n} g={geo(n, chipMap)} sel={sel?.t === 'n' && sel.id === n.id} focus={focusId === n.id} v={v} net={net} hoverPin={hoverPin}
              wired={(i: number) => circ.wires.some(w => w.b === n.id && w.bi === i)}
              onDown={e => onNodeDown(e, n)} onPin={(e, out, i) => onPinDown(e, n, out, i)} />
          ))}
          {ghost && <path d={wirePath(ghost.x1, ghost.y1, ghost.x2, ghost.y2)} className="lg-ghost" />}
        </svg>
        <div className="lg-zoom">
          <button className={'small ghost' + (names ? ' on' : '')} onClick={() => setNames(x => !x)} title="Show gate names under the symbols">Names</button>
          <button className="small ghost" onClick={() => zoom(0.8)} aria-label="Zoom in">+</button>
          <button className="small ghost" onClick={() => zoom(1.25)} aria-label="Zoom out">−</button>
          <button className="small ghost" onClick={() => setView(fit(circ))}>Fit</button>
        </div>
        {unstable && <div className="lg-unstable">Unstable: a loop keeps flipping and never settles</div>}
        {circ.wires.length === 0 && circ.nodes.length > 0 && <div className="lg-tip">Drag from a dot on the right of a part to a dot on the left of another to wire them.</div>}
        {selNode && (
          <div className="lg-inspect">
            <b>{selNode.kind === 'IN' ? 'Switch' : selNode.kind === 'OUT' ? 'Light' : selNode.kind === 'CLK' ? 'Clock' : selNode.kind === 'HEX' ? 'Hex display' : BUILTIN[selNode.kind]?.name ?? (selNode.kind.startsWith('C:') ? chipMap[selNode.kind.slice(2)]?.name ?? 'chip' : selNode.kind)}</b>
            {(selNode.kind === 'IN' || selNode.kind === 'OUT' || selNode.kind === 'CLK') && !selNode.lock && (
              <input value={selNode.label ?? ''} maxLength={6} onChange={e => patchNode(selNode.id, { label: e.target.value.replace(/\s/g, '').toUpperCase() })} aria-label="Name" />
            )}
            {MULTI.has(selNode.kind) && !selNode.lock && (
              <div className="seg">{[2, 3, 4].map(k => <button key={k} className={(selNode.n ?? 2) === k ? 'on' : ''} onClick={() => setInputs(selNode.id, k)}>{k} in</button>)}</div>
            )}
            {selNode.lock ? <span className="muted small">part of the lesson</span> : <button className="small danger" onClick={del}>Delete</button>}
          </div>
        )}
        {sel?.t === 'w' && <div className="lg-inspect"><b>Wire</b><button className="small danger" onClick={del}>Delete</button></div>}
      </div>
    </div>
  );
}

function wirePath(x1: number, y1: number, x2: number, y2: number) {
  if (x2 < x1 - 4) {
    // backwards (feedback): loop out, under, and back in
    const yb = Math.max(y1, y2) + 46, r = 40;
    return `M${x1} ${y1} C${x1 + r} ${y1} ${x1 + r} ${yb} ${x1} ${yb} L${x2} ${yb} C${x2 - r} ${yb} ${x2 - r} ${y2} ${x2} ${y2}`;
  }
  const dx = Math.max(30, Math.abs(x2 - x1) * 0.5);
  return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
}

function PalItem({ kind, label, tip, onAdd }: { kind: string; label: string; tip?: string; onAdd: () => void }) {
  return (
    <button className="lg-pi" title={tip} draggable onDragStart={e => { e.dataTransfer.setData('text/logic', kind); e.dataTransfer.effectAllowed = 'copy'; }} onClick={onAdd}>
      {GATES.includes(kind) && <svg viewBox="10 -2 60 44" width={28} height={20}>{(gb => <><path d={gb.body} className="g" />{gb.extra && <path d={gb.extra} className="gx" />}{gb.bubble && <circle cx={gb.tip + 4} cy={20} r={4} className="g" />}</>)(gateBody(kind, 40))}</svg>}
      <span>{label}</span>
    </button>
  );
}

// Gate symbols in the ANSI/IEEE "distinctive shape" style, in a 72-wide box: inputs at x = 0,
// output at x = 72. The body is always 40 high; taller gates (3-4 inputs) extend their back edge.
const GX = 12;
function gateBody(kind: string, h: number) {
  const c = h / 2, t = c - 20, b = c + 20;
  const bubble = kind === 'NOT' || kind === 'NAND' || kind === 'NOR' || kind === 'XNOR';
  let body = '', extra = '', tip = 0;
  const xo = kind === 'XOR' || kind === 'XNOR' ? 5 : 0;
  if (kind === 'NOT' || kind === 'BUF') { tip = GX + 30; body = `M${GX} ${c - 16} L${tip} ${c} L${GX} ${c + 16} Z`; }
  else if (kind === 'AND' || kind === 'NAND') { tip = GX + 40; body = `M${GX} ${t} H${GX + 20} A20 20 0 0 1 ${GX + 20} ${b} H${GX} Z`; if (h > 40) extra = `M${GX} 0 V${h}`; }
  else {
    const a = GX + xo; tip = a + 38;
    body = `M${a} ${t} Q${a + 24} ${t} ${tip} ${c} Q${a + 24} ${b} ${a} ${b} Q${a + 10} ${c} ${a} ${t} Z`;
    if (xo) extra = `M${GX} ${t} Q${GX + 10} ${c} ${GX} ${b}`;
    if (h > 40) extra += ` M${a + 1} 0 V${t + 1} M${a + 1} ${b - 1} V${h}`;
  }
  const out = bubble ? tip + 8 : tip;
  // where an input line meets the back of the gate
  const back = (y: number) => {
    if (kind === 'NOT' || kind === 'BUF' || kind === 'AND' || kind === 'NAND') return GX;
    const a = GX + xo, d = (y - c) / 20;
    return Math.abs(d) <= 1 ? a + 5 * (1 - d * d) : a + 1;
  };
  return { body, extra, bubble, tip, out, back, c };
}

function NodeView({ n, g, sel, focus, v, net, hoverPin, wired, onDown, onPin }: {
  n: LNode; g: ReturnType<typeof geo>; sel: boolean; focus?: boolean; v: Map<string, Bit>; net: Net; hoverPin: string | null;
  wired: (i: number) => boolean; onDown: (e: React.PointerEvent) => void; onPin: (e: React.PointerEvent, out: boolean, i: number) => void;
}) {
  const val = (k?: string): Bit => (k ? v.get(k) ?? 0 : 0);
  const outV = (i: number): Bit => (n.kind === 'IN' || n.kind === 'CLK' ? (n.on ?? 0) : val(net.res(`${n.id}.${i}`)));
  const inV = (i: number): Bit => val(net.wireKey.get(`${n.id}:${i}`));
  const k = n.kind;
  let body: React.ReactNode = null;
  if (k === 'IN') {
    const on = n.on === 1;
    body = <>
      <text x={-8} y={21} className="lg-lbl end">{n.label}</text>
      <rect x={0} y={4} width={44} height={24} rx={12} className={'lg-sw' + (on ? ' on' : '')} />
      <circle cx={on ? 32 : 12} cy={16} r={8} className="lg-knob" />
      <text x={on ? 14 : 30} y={20} className="lg-swv">{on ? 1 : 0}</text>
      <line x1={44} y1={16} x2={60} y2={16} className={'lg-stub' + (on ? ' on' : '')} />
    </>;
  } else if (k === 'CLK') {
    const on = n.on === 1;
    body = <>
      <text x={-8} y={21} className="lg-lbl end">{n.label}</text>
      <rect x={0} y={2} width={44} height={28} rx={6} className={'lg-box' + (on ? ' hot' : '')} />
      <path d="M7 22 H14 V10 H22 V22 H30 V10 H37" className={'lg-sq' + (on ? ' on' : '')} />
      <line x1={44} y1={16} x2={60} y2={16} className={'lg-stub' + (on ? ' on' : '')} />
    </>;
  } else if (k === 'OUT') {
    const on = inV(0) === 1;
    body = <>
      <line x1={0} y1={16} x2={12} y2={16} className={'lg-stub' + (on ? ' on' : '')} />
      {on && <circle cx={24} cy={16} r={14} className="lg-led-glow" filter="url(#lg-glow)" />}
      <circle cx={24} cy={16} r={11} className={'lg-led' + (on ? ' on' : '')} />
      <circle cx={20} cy={12} r={3} className="lg-led-hl" />
      <text x={42} y={21} className="lg-lbl">{n.label}</text>
    </>;
  } else if (k === 'HEX') {
    const num = inV(0) + inV(1) * 2 + inV(2) * 4 + inV(3) * 8;
    const on = SEG[num] ?? '';
    const X = 28, Y = 14, W = 22, Hh = 30, t = 4;
    const segs: Record<string, [number, number, number, number]> = {
      a: [X + t, Y, W - 2 * t, t], d: [X + t, Y + 2 * Hh - t, W - 2 * t, t], g: [X + t, Y + Hh - t / 2, W - 2 * t, t],
      f: [X, Y + t, t, Hh - 1.5 * t], b: [X + W - t, Y + t, t, Hh - 1.5 * t], e: [X, Y + Hh + t / 2, t, Hh - 1.5 * t], c: [X + W - t, Y + Hh + t / 2, t, Hh - 1.5 * t],
    };
    body = <>
      <rect x={10} y={0} width={54} height={96} rx={6} className="lg-box dark" />
      {g.ins.map((p, i) => <g key={i}><line x1={0} y1={p.y} x2={10} y2={p.y} className={'lg-stub' + (inV(i) ? ' on' : '')} /><text x={14} y={p.y + 3.5} className="lg-pn">{p.name}</text></g>)}
      {Object.entries(segs).map(([s, [x, y, w, h]]) => <rect key={s} x={x} y={y} width={w} height={h} rx={1.5} className={'lg-seg' + (on.includes(s) ? ' on' : '')} />)}
      <text x={37} y={92} className="lg-pn mid">{num}</text>
    </>;
  } else if (GATES.includes(k)) {
    const gb = gateBody(k, g.h);
    const o = outV(0) === 1;
    body = <>
      {g.ins.map((p, i) => <line key={i} x1={0} y1={p.y} x2={gb.back(p.y)} y2={p.y} className={'lg-stub' + (inV(i) ? ' on' : '')} />)}
      <line x1={gb.out} y1={gb.c} x2={72} y2={gb.c} className={'lg-stub' + (o ? ' on' : '')} />
      <path d={gb.body} className={'lg-gate' + (o ? ' hot' : '')} />
      {gb.extra && <path d={gb.extra} className="lg-gate-x" />}
      {gb.bubble && <circle cx={gb.tip + 4} cy={gb.c} r={4} className={'lg-gate' + (o ? ' hot' : '')} />}
      <text x={36} y={g.h + 11} className="lg-gk">{k}</text>
    </>;
  } else {
    const hidden = BUILTIN[k]?.hidden;
    body = <>
      {g.ins.map((p, i) => <line key={'i' + i} x1={0} y1={p.y} x2={8} y2={p.y} className={'lg-stub' + (inV(i) ? ' on' : '')} />)}
      {g.outs.map((p, i) => <line key={'o' + i} x1={g.w - 8} y1={p.y} x2={g.w} y2={p.y} className={'lg-stub' + (outV(i) ? ' on' : '')} />)}
      <rect x={8} y={0} width={g.w - 16} height={g.h} rx={6} className={'lg-chip' + (hidden ? ' mys' : '')} />
      <text x={g.w / 2} y={hidden ? g.h / 2 + 8 : 16} className={'lg-ct' + (hidden ? ' big' : '')}>{g.title}</text>
      {!hidden && <line x1={8} y1={22} x2={g.w - 8} y2={22} className="lg-chip-rule" />}
      {!hidden && g.ins.map((p, i) => <text key={'a' + i} x={13} y={p.y + 3.5} className="lg-pn">{p.name}</text>)}
      {g.outs.map((p, i) => <text key={'b' + i} x={g.w - 13} y={p.y + 3.5} className="lg-pn end">{hidden ? '' : p.name}</text>)}
      {k === 'DFF' && <path d={`M8 ${g.ins[1].y - 5} L14 ${g.ins[1].y} L8 ${g.ins[1].y + 5}`} className="lg-chip-rule" />}
    </>;
  }
  return (
    <g transform={`translate(${n.x} ${n.y})`} className={'lg-node' + (sel ? ' sel' : '') + (focus ? ' focus' : '') + (n.kind === 'IN' ? ' clicky' : '')}>
      <rect x={-4} y={-4} width={g.w + 8} height={g.h + 8} rx={8} className="lg-sel" />
      <g onPointerDown={onDown}>
        <rect x={0} y={0} width={g.w} height={g.h} className="lg-hitbox" />
        {body}
      </g>
      {g.ins.map((p, i) => (
        <g key={'pi' + i} className="lg-pin-g" onPointerDown={e => onPin(e, false, i)}>
          <circle cx={p.x} cy={p.y} r={10} className="lg-pin-hit" />
          <circle cx={p.x} cy={p.y} r={4.5} className={'lg-pin' + (wired(i) ? (inV(i) ? ' on' : ' wired') : '')} />
        </g>
      ))}
      {g.outs.map((p, i) => (
        <g key={'po' + i} className={'lg-pin-g' + (hoverPin === `${n.id}.o${i}` ? ' hov' : '')} onPointerDown={e => onPin(e, true, i)}>
          <circle cx={p.x} cy={p.y} r={10} className="lg-pin-hit" />
          <circle cx={p.x} cy={p.y} r={4.5} className={'lg-pin out' + (outV(i) ? ' on' : '')} />
        </g>
      ))}
    </g>
  );
}

// ---------------- explain ----------------
function Explain({ circ, chipMap, net, v, table, insL, outsL, memory, onFocus, math }: {
  circ: Circuit; chipMap: Record<string, ChipDef>; net: Net; v: Map<string, Bit>; table: ReturnType<typeof truthTable>; insL: string[]; outsL: string[]; memory: boolean; onFocus: (id: string | null) => void; math?: string[];
}) {
  const tr = useMemo(() => trace(circ, chipMap, net, v), [circ, chipMap, net, v]);
  const [step, setStep] = useState(-1);
  const timer = useRef(0);
  useEffect(() => () => { clearInterval(timer.current); onFocus(null); }, [onFocus]);
  const playT = () => {
    clearInterval(timer.current);
    let i = 0; setStep(0); onFocus(tr.steps[0]?.id ?? null);
    timer.current = window.setInterval(() => { i++; if (i >= tr.steps.length) { clearInterval(timer.current); setStep(-1); onFocus(null); return; } setStep(i); onFocus(tr.steps[i].id); }, 1100);
  };
  const levels = [...new Set(tr.steps.map(s => s.level))];
  const sops = table && !memory && insL.length <= 6 ? outsL.map((l, j) => ({ l, ...minimalSOP(insL, table, j) })) : [];
  return (
    <div className="lg-block lg-explain">
      <div className="lg-block-head"><b>How it settles</b><span className="muted small">for the switches as they are now</span>{tr.steps.length > 0 && <button className="small" onClick={playT}>▶ Step through</button>}</div>
      <p className="muted small">A gate can only decide once its inputs have decided. So signals settle in waves: first the gates that only see switches, then the gates fed by those, and so on. Real gates each take a few billionths of a second, so the deepest path sets how fast the circuit can run.</p>
      {tr.loops && <p className="small lg-loopnote">This circuit has a loop (an output feeds back to an earlier gate). Loops can hold a value (memory) or never settle (an oscillator), so the order below is approximate.</p>}
      {levels.map(lv => (
        <div key={lv} className="lg-wave">
          <span className="lg-wave-n">Wave {lv}</span>
          {tr.steps.filter(s => s.level === lv).map(s => {
            const i = tr.steps.indexOf(s);
            return (
              <div key={s.id} className={'lg-ts' + (i === step ? ' on' : '')} onMouseEnter={() => onFocus(s.id)} onMouseLeave={() => step < 0 && onFocus(null)}>
                <div className="lg-ts-h"><b>{s.name}</b><span className="lg-io">{s.ins.join(' ')} → <em className={s.outs[0] ? 'one' : ''}>{s.outs.join(' ')}</em></span></div>
                <p>{s.rule}</p>
                <code>{s.expr}</code>
              </div>
            );
          })}
        </div>
      ))}
      {tr.steps.length === 0 && <p className="muted small">Add some gates and wire them up.</p>}
      {tr.outs.length > 0 && <div className="lg-exprs"><b>What each light computes</b>{tr.outs.map(o => <div key={o.label}><span className={'lg-dot' + (o.val ? ' on' : '')} /><code>{o.label} = {o.expr}</code></div>)}</div>}
      {sops.length > 0 && (
        <div className="lg-exprs">
          <b>Simplest version (from the truth table)</b>
          <p className="muted small">Every row where a light is 1 is a "minterm". OR-ing them all always works; merging rows that differ in one input (the Quine–McCluskey method) gives the shortest sum of products.</p>
          {sops.map(x => <div key={x.l}><code>{x.l} = {x.sop}</code>{x.canonical !== x.sop && <span className="muted small"> from {x.minterms.length} row{x.minterms.length === 1 ? '' : 's'}: {x.canonical.length > 90 ? x.canonical.slice(0, 88) + '…' : x.canonical}</span>}</div>)}
        </div>
      )}
      {math && <div className="lg-exprs"><b>Laws used in this lesson</b>{math.map((m, i) => <div key={i}><code>{m}</code></div>)}</div>}
    </div>
  );
}
