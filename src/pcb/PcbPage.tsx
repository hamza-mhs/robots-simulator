// #/pcb: "From breadboard to circuit board". One low-voltage two-layer board, made from the same netlist
// the simulator uses: nets → exact footprints → placement → routing → rule checks and repair → 3D
// inspection and KiCad / Gerber export. Statuses stay separate: preview, rule-checked, and
// fabrication-reviewed (which this app never grants).
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { cloneBoard, fpFor, ledBoardBroken, ledBoardGood, ledBoardStart, type Board, type Layer } from './board';
import { boardStatus, drc, RULES, type Violation } from './drc';
import { LIBRARY } from './footprints';
import { PcbEditor, type Tool } from './PcbEditor';
import { assistRoute } from './route';
import { fromKicadPcb, toKicadPcb } from './kicadPcb';
import { fabricationFiles } from './gerber';
import { addEvidence, complete } from '../ui/progress';

const Pcb3D = lazy(() => import('./Pcb3D'));
export const PCB_LESSON_ID = 'pcb-led-board';
const KEY = 'cl-pcb-led-v1';

type Answers = { nets?: string; pin1?: string; d1?: string; r1?: string; viewed3d?: boolean; repaired?: boolean };
interface Saved { board: Board; answers: Answers; step: number }
function load(): Saved {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null; if (s?.board?.format === 'circuitlab-board') return s; } catch { /* fresh start */ }
  return { board: ledBoardStart(), answers: {}, step: 0 };
}

interface History { past: Board[]; future: Board[]; lastLabel: string; at: number }
/** Record `prev` for undo. Consecutive drag moves within 1.5 s are one undo step. */
function pushHistory(h: History, prev: Board, label: string) {
  const now = Date.now();
  if (!(label === 'drag' && h.lastLabel !== '' && now - h.at < 1500)) { h.past.push(prev); if (h.past.length > 100) h.past.shift(); }
  h.future = []; h.lastLabel = label; h.at = now;
}

const STEPS = ['Nets', 'Footprints', 'Place', 'Route', 'Check', 'Inspect'];
const save = (name: string, data: BlobPart, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };

function Schematic() {
  // J1 → R1 → D1 → back to J1, coloured by net
  return (
    <svg className="pcb-sch" viewBox="0 0 360 150" role="img" aria-label="Schematic: J1 pin 1 (D9) to R1 pin 1; R1 pin 2 to the LED's anode (net N1); the LED's cathode to J1 pin 2 (GND).">
      <g className="n-d9"><path d="M60 40H120" /><text x={84} y={32}>D9</text></g>
      <g className="n-n1"><path d="M200 40H260V60" /><text x={222} y={32}>N1</text></g>
      <g className="n-gnd"><path d="M260 112V125H40V60" /><text x={140} y={140}>GND</text></g>
      <rect x={20} y={28} width={40} height={44} rx={4} className="sym" /><text x={40} y={22} className="ref">J1</text><text x={64} y={44} className="pin">1</text><text x={64} y={70} className="pin">2</text><path d="M60 64H40" className="n-gnd" />
      <rect x={120} y={30} width={80} height={20} rx={3} className="sym" /><text x={160} y={22} className="ref">R1 220 Ω</text><text x={112} y={36} className="pin">1</text><text x={204} y={36} className="pin">2</text>
      <path d="M245 60h30l-15 26z M245 86h30" className="sym" /><text x={286} y={78} className="ref">D1</text><text x={266} y={56} className="pin">2 A</text><text x={266} y={104} className="pin">1 K</text><path d="M260 86V112" className="n-gnd" />
    </svg>
  );
}

function Choice({ q, options, value, correct, onPick }: { q: string; options: [string, string][]; value?: string; correct: string; onPick: (v: string) => void }) {
  return (
    <fieldset className="pcb-q">
      <legend>{q}</legend>
      {options.map(([v, label]) => (
        <label key={v} className={value === v ? (v === correct ? 'ok' : 'no') : ''}>
          <input type="radio" name={q} checked={value === v} onChange={() => onPick(v)} /> {label}
        </label>
      ))}
      {value && <p className={value === correct ? 'pcb-ok' : 'pcb-no'} role="status">{value === correct ? 'Right.' : 'Not quite: look again and pick another.'}</p>}
    </fieldset>
  );
}

export function PcbPage() {
  const [init] = useState(load);
  const [board, setBoard] = useState<Board>(init.board);
  const [answers, setAnswers] = useState<Answers>(init.answers);
  const [step, setStep] = useState(init.step);
  const [tool, setTool] = useState<Tool>('select');
  const [layer, setLayer] = useState<Layer>('F.Cu');
  const [width, setWidth] = useState(0.5);
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [checked, setChecked] = useState<Violation[] | null>(null);
  const [mode, setMode] = useState<'lesson' | 'repair' | 'import'>('lesson');
  const [other, setOther] = useState<Board | null>(null); // repair board or imported board
  const [show3d, setShow3d] = useState(false);
  const hist = useRef<History>({ past: [], future: [], lastLabel: '', at: 0 });

  useEffect(() => { document.title = 'Circuit board · CircuitLab'; }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ board, answers, step } satisfies Saved)); } catch { /* storage full or blocked */ } }, [board, answers, step]);

  const cur = mode === 'lesson' ? board : other!;
  const setCur = (b: Board) => (mode === 'lesson' ? setBoard(b) : setOther(b));
  const change = (b: Board, label: string) => { pushHistory(hist.current, cur, label); setCur(b); setChecked(null); };
  const undo = () => { const h = hist.current; const p = h.past.pop(); if (p) { h.future.push(cur); setCur(p); setChecked(null); } };
  const redo = () => { const h = hist.current; const f = h.future.pop(); if (f) { h.past.push(cur); setCur(f); setChecked(null); } };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  const v = useMemo(() => drc(cur), [cur]);
  const codes = new Set(v.map(x => x.code));
  const placedOk = !codes.has('edge') && !codes.has('courtyard') && !codes.has('body');
  const done = [
    answers.nets === 'r2-a',
    answers.d1 === 'LED_D5.0mm' && answers.pin1 === 'K',
    answers.d1 === 'LED_D5.0mm' && placedOk,
    answers.d1 === 'LED_D5.0mm' && placedOk && !codes.has('unrouted'),
    drc(board).length === 0 && !!answers.repaired,
    !!answers.viewed3d,
  ];
  useEffect(() => { if (done.every(Boolean)) complete(PCB_LESSON_ID, 'lab'); });
  const answer = (k: keyof Answers, val: string, correct: string) => { setAnswers(a => ({ ...a, [k]: val })); addEvidence(PCB_LESSON_ID, { kind: 'prediction', ok: val === correct, detail: `${k}=${val}` }, 'lab'); };
  const setFootprint = (ref: string, fp: string, k: 'd1' | 'r1') => { setAnswers(a => ({ ...a, [k]: fp })); change({ ...board, components: board.components.map(c => (c.ref === ref ? { ...c, footprint: fp } : c)) }, 'footprint'); };

  const runChecks = () => { setChecked(v); if (mode === 'repair' && v.length === 0) { setAnswers(a => ({ ...a, repaired: true })); addEvidence(PCB_LESSON_ID, { kind: 'fault', ok: true, detail: 'repaired board' }, 'lab'); } };
  const assist = (net: string) => {
    const t = assistRoute(cur, net, width);
    if (t === null) setMsg(`No simple route for ${net} keeps every rule. Move parts to make room, or route it by hand.`);
    else if (!t.length) setMsg(`${net} is already connected.`);
    else { change({ ...cur, tracks: [...cur.tracks, ...t] }, 'assist'); setMsg(`${net}: routed on the ${t[0].layer === 'F.Cu' ? 'top' : 'bottom'} layer.`); }
  };
  const openImport = async (f: File) => {
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error('That file is over 8 MB.');
      const r = fromKicadPcb(await f.text(), f.name);
      setOther(r.board); setMode('import'); setChecked(drc(r.board)); hist.current = { past: [], future: [], lastLabel: '', at: 0 };
      setMsg(Object.keys(r.lost).length ? 'Imported, with losses: see the list.' : 'Imported everything this viewer supports.');
    } catch (e) { setMsg('Couldn\'t read that file: ' + (e as Error).message); }
  };
  const downloadFab = async (b: Board) => {
    const { default: JSZip } = await import('jszip');
    const z = new JSZip();
    const vs = drc(b), st = boardStatus(vs);
    for (const f of fabricationFiles(b)) z.file(f.name, f.text);
    z.file('README.txt', [
      `${b.name}: ${b.w} x ${b.h} mm, 2 layers, 1.6 mm`,
      `STATUS: ${st === 'rule-checked' ? 'RULE-CHECKED (passes CircuitLab\'s rule checks)' : `PREVIEW (${vs.length} rule violation${vs.length === 1 ? '' : 's'})`}. NOT fabrication-reviewed.`,
      'Before ordering: open every file in a Gerber viewer, check the outline, drill alignment and pad sizes, and run your fab\'s own DFM check.',
      `Rules used: clearance ${b.rules.clearance} mm, track >= ${b.rules.minTrack} mm, drill >= ${b.rules.minDrill} mm, annular ring >= ${b.rules.minAnnular} mm, edge >= ${b.rules.edge} mm.`,
      'Origin: board lower-left = (0, 0) in all files; units mm; Gerber format 4.6; Excellon decimal mm.',
      'Not included: silkscreen text, paste layers (no SMD parts), panelisation.',
      ...fabricationFiles(b).map(f => `${f.name}: ${f.what}`),
      ...vs.map((x, i) => `Violation ${i + 1}: ${RULES[x.code].title}: ${x.text}`),
    ].join('\n'));
    save(`${b.name.replace(/\W+/g, '_')}-gerbers.zip`, await z.generateAsync({ type: 'blob' }), 'application/zip');
  };

  const status = boardStatus(v);
  const fpOf = fpFor(cur);
  const opts = (ref: 'D1' | 'R1') => (ref === 'D1' ? ['LED_D5.0mm', 'LED_D3.0mm'] : ['R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal', 'R_Axial_DIN0207_L6.3mm_D2.5mm_P7.62mm_Horizontal', 'R_Axial_DIN0207_L6.3mm_D2.5mm_P2.54mm_Vertical']);
  const fpFacts = (n: string) => { const f = LIBRARY[n]; const [x0, y0, x1, y1] = f.courtyard; return `${f.pads.length} pads, ${Math.abs(f.pads[1].at[0] - f.pads[0].at[0]) || Math.abs(f.pads[1].at[1] - f.pads[0].at[1])} mm apart, ${f.pads[0].drill} mm holes, space reserved ${(x1 - x0).toFixed(2)} × ${(y1 - y0).toFixed(2)} mm`; };
  const nets = [...new Set(cur.parts.flatMap(p => p.pins.map(x => x.net)).filter(Boolean))];

  const editor = (
    <div className="pcb-stage">
      <div className="pcb-tools" role="toolbar" aria-label="Board tools">
        <button className={tool === 'select' ? 'on' : ''} aria-pressed={tool === 'select'} onClick={() => setTool('select')}>Move</button>
        <button className={tool === 'route' ? 'on' : ''} aria-pressed={tool === 'route'} onClick={() => setTool('route')} disabled={mode === 'import'}>Route</button>
        <span className="pcb-sep" />
        <button className={'pcb-layer ' + (layer === 'F.Cu' ? 'f on' : 'f')} aria-pressed={layer === 'F.Cu'} onClick={() => setLayer('F.Cu')}>Top</button>
        <button className={'pcb-layer ' + (layer === 'B.Cu' ? 'b on' : 'b')} aria-pressed={layer === 'B.Cu'} onClick={() => setLayer('B.Cu')}>Bottom</button>
        <label className="pcb-w">Width <select value={width} onChange={e => setWidth(+e.target.value)}>{[0.25, 0.5, 0.8].map(w => <option key={w} value={w}>{w} mm</option>)}</select></label>
        <span className="pcb-sep" />
        <button onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
        <button onClick={redo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
        {selected && !selected.startsWith('t') && mode !== 'import' && <button onClick={() => change({ ...cur, components: cur.components.map(c => (c.ref === selected ? { ...c, rot: (c.rot + 90) % 360 } : c)) }, 'rotate')}>Rotate {selected}</button>}
        {selected?.startsWith('t') && <button onClick={() => { const i = +selected.slice(1); change({ ...cur, tracks: cur.tracks.filter((_, k) => k !== i) }, 'delete'); setSelected(null); }}>Delete track</button>}
      </div>
      <PcbEditor board={cur} tool={tool} layer={layer} width={width} violations={checked} selected={selected} onSelect={setSelected} onChange={change} onLayer={setLayer} say={setMsg} readOnly={mode === 'import'} />
      <p className="pcb-msg" aria-live="polite">{msg || (tool === 'route' ? 'Click a pad to start a track; click to add corners; click a pad on the same net to finish. V = via, Esc = cancel.' : 'Drag a part (or tap it, then tap where it goes). R rotates, arrow keys nudge.')}</p>
    </div>
  );

  return (
    <div className="pcb">
      <div className="page-head">
        <h1>From breadboard to circuit board</h1>
        <p>Turn the LED circuit you built on the breadboard into a real two-layer board: the same nets, exact footprints, your layout, rule checks, then files a factory could read.</p>
      </div>
      <div className="pcb-modes" role="tablist">
        <button role="tab" aria-selected={mode === 'lesson'} className={mode === 'lesson' ? 'on' : ''} onClick={() => { setMode('lesson'); setChecked(null); setMsg(''); }}>Lesson</button>
        <button role="tab" aria-selected={mode === 'repair'} className={mode === 'repair' ? 'on' : ''} onClick={() => { setOther(ledBoardBroken()); setMode('repair'); setChecked(null); setMsg(''); hist.current = { past: [], future: [], lastLabel: '', at: 0 }; }}>Repair challenge{answers.repaired ? ' ✓' : ''}</button>
        <label className="pcb-import"><input type="file" accept=".kicad_pcb" onChange={e => { const f = e.target.files?.[0]; if (f) void openImport(f); e.target.value = ''; }} />Open a KiCad board…</label>
      </div>

      {mode === 'lesson' && <ol className="pcb-steps" aria-label="Steps">
        {STEPS.map((s, i) => <li key={s}><button className={(i === step ? 'on ' : '') + (done[i] ? 'done' : '')} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}><span>{done[i] ? '✓' : i + 1}</span>{s}</button></li>)}
      </ol>}

      <div className="pcb-main">
        <section className="pcb-side">
          {mode === 'repair' && <>
            <h2>Repair challenge</h2>
            <p>This board has three mistakes students really make. Find them with <b>Check rules</b>, fix them, and check again until it's clean.</p>
            <p className="muted small">Tips: select a part and press R to turn it; select a track and press Delete, then route it again with the right width.</p>
          </>}
          {mode === 'import' && other && <>
            <h2>{other.name}</h2>
            <p className="muted">{other.w} × {other.h} mm, {other.components.length} parts, {other.tracks.length} track segments, {other.vias.length} vias. View only.</p>
            {other.imported && Object.keys(other.imported.lost).length > 0
              ? <div className="pcb-lost" role="alert"><b>Not shown or checked here (still in your original file):</b><ul>{Object.entries(other.imported.lost).map(([k, n]) => <li key={k}>{k} × {n}</li>)}</ul></div>
              : <p className="pcb-ok">Everything in the file is supported by this viewer.</p>}
            <p className="muted small">Rule checks on an imported board use CircuitLab's default rules, not the ones saved in your KiCad project, and know nothing about the real parts' sizes.{other.imported && Object.keys(other.imported.lost).some(k => /zone|inner|bottom/.test(k)) ? ' Connections made through copper zones, inner layers or bottom-side parts weren\'t imported, so they show as "not connected" here.' : ''}</p>
            <button onClick={() => save(other.imported!.from, other.imported!.original)}>Download the original, unchanged</button>
          </>}
          {mode === 'lesson' && step === 0 && <>
            <h2>1 · Nets: what must connect</h2>
            <p>On the breadboard you made this circuit: Uno pin D9 → 220 Ω → LED → GND. CircuitLab's netlist gave each connection a name. The board uses <b>the same names</b>, so the simulator, the board and the files all agree.</p>
            <Schematic />
            <p className="muted small">The Uno itself won't be on the board: a 2-pin header, <b>J1</b>, takes a cable back to D9 and GND. A <b>symbol</b> (this drawing) says how pins connect; a <b>footprint</b> (next step) is the copper the real part is soldered to.</p>
            <Choice q="Which pads does net N1 join?" value={answers.nets} correct="r2-a" onPick={x => answer('nets', x, 'r2-a')}
              options={[['r2-a', 'R1 pin 2 and the LED\'s anode (pin 2)'], ['r2-k', 'R1 pin 2 and the LED\'s cathode (pin 1)'], ['j1-a', 'J1 pin 1 and the LED\'s anode']]} />
          </>}
          {mode === 'lesson' && step === 1 && <>
            <h2>2 · Footprints: exact copper for real parts</h2>
            <p>A footprint must match the part's datasheet: hole size for the lead, spacing between holes, and room for the body. These come straight from KiCad's footprint library.</p>
            {(['D1', 'R1'] as const).map(ref => { const spec = board.parts.find(p => p.ref === ref)!; return (
              <fieldset key={ref} className="pcb-q">
                <legend><b>{ref}</b>: {spec.value}. Datasheet: {spec.body}; {spec.source}.</legend>
                {opts(ref).map(n => <label key={n} className={board.components.find(c => c.ref === ref)!.footprint === n ? 'sel' : ''}><input type="radio" name={ref} checked={answers[ref === 'D1' ? 'd1' : 'r1'] === n} onChange={() => setFootprint(ref, n, ref === 'D1' ? 'd1' : 'r1')} /> <code>{n}</code><small>{fpFacts(n)}</small></label>)}
                {(() => { const bad = drc(board).filter(x => x.refs.includes(ref) && (x.code === 'body' || x.code === 'lead')); return answers[ref === 'D1' ? 'd1' : 'r1'] ? (bad.length ? <p className="pcb-no">{bad.map(x => x.text).join(' ')}</p> : <p className="pcb-ok">Fits: the lead goes through the hole and the body fits the reserved space.{ref === 'R1' && /Vertical/.test(answers.r1 ?? '') ? ' (Standing up saves board space but the part sits taller and is easier to knock over.)' : ''}</p>) : null; })()}
              </fieldset>); })}
            <Choice q="LED_D5.0mm's pad 1 is square. Which LED leg goes in it?" value={answers.pin1} correct="K" onPick={x => answer('pin1', x, 'K')}
              options={[['K', 'The cathode (K): the short leg, by the flat edge of the rim'], ['A', 'The anode (A): the long leg']]} />
            <p className="muted small">KiCad's LED symbol numbers the cathode 1 and the anode 2, and pad numbers match pin numbers. Get this wrong and the LED goes in backwards.</p>
          </>}
          {mode === 'lesson' && step === 2 && <>
            <h2>3 · Place the parts</h2>
            <p>Drag J1, R1 and D1 from the tray onto the board. Put the header near an edge (a cable plugs in), and keep the order the current flows: J1 → R1 → D1, so tracks stay short.</p>
            <p>The dashed boxes are <b>courtyards</b>: the space each part needs. They may touch, not overlap. Keep everything {board.rules.edge} mm from the edge.</p>
            <p className={placedOk ? 'pcb-ok' : 'muted'}>{placedOk ? 'Every part is on the board, clear of the edge and of each other.' : [...new Set(v.filter(x => ['edge', 'courtyard', 'body'].includes(x.code)).map(x => RULES[x.code].title))].join(' · ') || ''}</p>
            {answers.d1 !== 'LED_D5.0mm' && <p className="pcb-no">Choose D1's footprint in step 2 first.</p>}
          </>}
          {mode === 'lesson' && step === 3 && <>
            <h2>4 · Route the tracks</h2>
            <p>The thin dashed lines (the <b>ratsnest</b>) show connections still missing. Choose <b>Route</b>, then join each one with copper. Tracks on the top (red) and bottom (blue) can cross each other; tracks on the same layer can't. A <b>via</b> (press V while routing) takes a track to the other layer.</p>
            <p>Use 0.5 mm: an LED's ~10 mA needs far less, but wider tracks are easier to make and repair.</p>
            <div className="pcb-assist"><span className="muted small">On a phone, or stuck? Route one net for me:</span>{nets.map(n => <button key={n} onClick={() => assist(n)}>{n}</button>)}</div>
            <p className={!codes.has('unrouted') ? 'pcb-ok' : 'muted'}>{!codes.has('unrouted') ? 'All nets are connected.' : `${v.filter(x => x.code === 'unrouted').length} net${v.filter(x => x.code === 'unrouted').length === 1 ? '' : 's'} still to join.`}</p>
          </>}
          {mode === 'lesson' && step === 4 && <>
            <h2>5 · Check the rules</h2>
            <p>Rule checks catch broken manufacturing rules: copper too close, holes too small, parts off the board, missing connections. <b>They don't prove the circuit works</b>: the simulator does that, on the same netlist.</p>
            <p>Then try the <b>Repair challenge</b> tab: a board with three classic mistakes to find and fix.</p>
            <p className={answers.repaired ? 'pcb-ok' : 'muted'}>{answers.repaired ? 'Repair challenge: done.' : 'Repair challenge: not done yet.'}</p>
          </>}
          {mode === 'lesson' && step === 5 && <>
            <h2>6 · Inspect and export</h2>
            <p>Turn the board in 3D to see what you made: holes, pads, tracks under the green solder mask, and the parts at their real size.</p>
            <p>Then download it for KiCad, or as the Gerber and drill files a factory reads.</p>
            <p className="muted small">The 3D view is a picture of shapes, not a simulation. Files from a board that fails checks are marked <b>preview</b>; passing gives <b>rule-checked</b>. Neither is <b>fabrication-reviewed</b>: that needs a person and the fab's own checks.</p>
          </>}

          <div className="pcb-check">
            <div className="pcb-status"><span className={'pcb-chip ' + status}>{status === 'rule-checked' ? 'Rule-checked' : 'Preview'}</span><span className="pcb-chip none" title="Needs a person and the fab's own checks">Not fabrication-reviewed</span></div>
            <button className="primary" onClick={runChecks}>Check rules</button>
            {checked && (checked.length === 0 ? <p className="pcb-ok" role="status">No rule violations.</p> : <ol className="pcb-viols" role="status">{checked.map((x, i) => <li key={i}><b>{RULES[x.code].title}</b> {x.text}<small>{RULES[x.code].why}</small></li>)}</ol>)}
          </div>
          <div className="pcb-out">
            <button onClick={() => { setShow3d(s => !s); if (!show3d && mode === 'lesson') setAnswers(a => ({ ...a, viewed3d: true })); }}>{show3d ? 'Back to 2D' : 'View in 3D'}</button>
            <button onClick={() => save(`${cur.name.replace(/\W+/g, '_')}.kicad_pcb`, toKicadPcb(cur))}>KiCad board (.kicad_pcb)</button>
            <button onClick={() => void downloadFab(cur)}>Gerber + drill (.zip)</button>
            {mode === 'lesson' && <button className="ghost" onClick={() => { change(ledBoardStart(), 'reset'); setMsg('Parts are back in the tray. Ctrl+Z brings your layout back.'); }}>Start again</button>}
            {mode === 'lesson' && <button className="ghost" onClick={() => change(cloneBoard(ledBoardGood()), 'answer')}>Show a finished board</button>}
          </div>
        </section>
        <section className="pcb-view">
          {show3d ? <Suspense fallback={<p className="muted">Loading 3D…</p>}><Pcb3D board={cur} label={`3D view of ${cur.name}: ${cur.components.map(c => `${c.ref} on ${fpOf(c.footprint).name}`).join(', ')}.`} /></Suspense> : editor}
          {mode === 'lesson' && <div className="pcb-nav">
            <button disabled={step === 0} onClick={() => setStep(s => s - 1)}>Back</button>
            <button className="primary" disabled={step === STEPS.length - 1} onClick={() => setStep(s => s + 1)}>Next</button>
          </div>}
        </section>
      </div>
    </div>
  );
}
export default PcbPage;
