// #/lab/led-resistor: the Phase 1 vertical-slice lesson (spec 03 exemplar).
// One objective, one interaction and one result per step; the maths stays folded until asked for.
// State survives a reload (resume), every control works with keyboard and touch, results are
// announced through an aria-live region, and evidence goes to progress v2.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LED_COLORS } from '../engine/parts';
import { lessonFidelity } from '../content/fidelity';
import { FidelityBadge } from '../ui/FidelityBadge';
import { addAttempt, addEvidence, complete } from '../ui/progress';
import { LESSON, challengeHints, workedAnswer } from './ledResistor.content';
import {
  E12_RANGE, TRANSFER, explanationNudge, fmtOhm, fmtmA, gradeChallenge, gradeTransfer, makeChallenge, simulate,
  type LedColor, type Topology, type TransferDiag,
} from './ledResistorModel';

const KEY = 'circuitlab-lab-led-resistor-v1';
const LED_ABS_MAX = 0.025; // A, WP7113SGD datasheet absolute maximum DC forward current
const ID = LESSON.id;

interface LabState {
  v: 1; step: number;
  prediction: string | null;
  R: number; tried: number[];
  seed: number; chR: number; chChecked: number | null; chHints: number; chSolved: boolean; chRevealed: boolean; chFails: number;
  faultAnswer: string | null; faultOn: boolean;
  topo: Topology | null; trInput: string; trDiag: TransferDiag | null; trSolved: boolean;
  expl: string; explNudged: boolean; explDone: boolean;
}
const fresh = (): LabState => ({
  v: 1, step: 0, prediction: null, R: LESSON.start.R, tried: [],
  seed: 1 + Math.floor(Math.random() * 1e6), chR: 1000, chChecked: null, chHints: 0, chSolved: false, chRevealed: false, chFails: 0,
  faultAnswer: null, faultOn: false, topo: null, trInput: '', trDiag: null, trSolved: false,
  expl: '', explNudged: false, explDone: false,
});
function load(): LabState {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.v === 1) return { ...fresh(), ...s }; } catch { /* ignore */ }
  return fresh();
}

export default function LedResistorLab() {
  const [s, setS] = useState<LabState>(load);
  const [resumed] = useState(() => s.step > 0);
  const set = (p: Partial<LabState>) => setS(o => ({ ...o, ...p }));
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }, [s]);
  const [live, setLive] = useState('');
  const say = (m: string) => setLive(m);
  const top = useRef<HTMLDivElement>(null);
  const go = (step: number) => { set({ step }); requestAnimationFrame(() => top.current?.querySelector<HTMLElement>('h2')?.focus()); };
  const done = s.step >= LESSON.steps.length;

  return (
    <div className="lab" ref={top}>
      <header className="lab-head">
        <a href="#/build" className="lab-back">← Build</a>
        <div className="lab-title">
          <h1>{LESSON.title}</h1>
          <div className="lab-meta"><span>{LESSON.minutes} min</span><FidelityBadge f={lessonFidelity({ id: ID })} />{s.step > 0 && <button className="link small" onClick={() => { if (confirm('Start this lab again from the beginning?')) { setS(fresh()); say('Started again.'); } }}>Start over</button>}</div>
        </div>
        <ol className="lab-steps" aria-label="Progress">
          {LESSON.steps.map((t, i) => (
            <li key={t} className={i < s.step ? 'done' : i === s.step ? 'cur' : ''} aria-current={i === s.step ? 'step' : undefined}>
              {i < s.step ? <button onClick={() => go(i)} aria-label={`Back to step ${i + 1}: ${t}`}><span>{i + 1}</span><em>{t}</em></button> : <span className="lab-step"><span>{i + 1}</span><em>{t}</em></span>}
            </li>
          ))}
        </ol>
        {resumed && s.step > 0 && !done && <p className="lab-resume">Welcome back. You're on step {s.step + 1} of {LESSON.steps.length}.</p>}
      </header>

      <div className="lab-live" aria-live="polite" role="status">{live}</div>

      {s.step === 0 && <Predict s={s} set={set} next={() => go(1)} />}
      {s.step === 1 && <Experiment s={s} set={set} say={say} next={() => go(2)} />}
      {s.step === 2 && <Why s={s} next={() => go(3)} />}
      {s.step === 3 && <ChallengeStep s={s} set={set} say={say} next={() => go(4)} />}
      {s.step === 4 && <Fault s={s} set={set} say={say} next={() => go(5)} />}
      {s.step === 5 && <Transfer s={s} set={set} say={say} next={() => go(6)} />}
      {s.step === 6 && <Explain s={s} set={set} next={() => { complete(ID, 'lab'); go(7); }} />}
      {done && <Done s={s} again={() => setS(fresh())} />}

      <details className="lab-about">
        <summary>About this lab: model, sources and limits</summary>
        <p><b>Objective.</b> {LESSON.objective}</p>
        <p><b>You should already know:</b> {LESSON.prerequisites.join(' · ')}</p>
        <p><b>Without equipment:</b> {LESSON.equipmentFree}</p>
        <p><b>Model limits</b></p>
        <ul>{LESSON.limitations.map(l => <li key={l}>{l}</li>)}</ul>
        <p><b>Sources and checks</b></p>
        <ul>{LESSON.sources.map(x => <li key={x.label}>{x.href ? <a href={x.href} target="_blank" rel="noreferrer">{x.label}</a> : x.label}</li>)}</ul>
        <p className="muted small">Lesson v{LESSON.version} · {LESSON.review.reviewer} · {LESSON.review.date}</p>
      </details>
    </div>
  );
}

type StepProps = { s: LabState; set: (p: Partial<LabState>) => void; say: (m: string) => void; next: () => void };

// ───────── 1 Predict ─────────
function Predict({ s, set, next }: Omit<StepProps, 'say'>) {
  const P = LESSON.prediction;
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>Predict first</h2>
      <Schematic V={LESSON.start.V} R={LESSON.start.R} color={LESSON.start.color} reading={null} />
      <fieldset className="lab-choices">
        <legend>{P.q}</legend>
        {P.options.map(o => (
          <label key={o.k} className={'lab-choice' + (s.prediction === o.k ? ' on' : '')}>
            <input type="radio" name="pred" value={o.k} checked={s.prediction === o.k} onChange={() => set({ prediction: o.k })} />
            <b>{o.label}</b><small>{o.note}</small>
          </label>
        ))}
      </fieldset>
      <div className="lab-actions"><button className="primary big" disabled={!s.prediction} onClick={() => { addEvidence(ID, { kind: 'prediction', ok: s.prediction === P.correct, detail: s.prediction! }, 'lab'); next(); }}>Test it</button></div>
      <p className="lab-note">No wrong answers here: you'll check it in the next step.</p>
    </section>
  );
}

// ───────── 2 Experiment ─────────
function Experiment({ s, set, say, next }: StepProps) {
  const { V, color } = LESSON.start;
  const r = useMemo(() => simulate(V, s.R, color), [V, s.R, color]);
  const idx = Math.max(0, E12_RANGE.indexOf(s.R));
  const has = (R: number) => s.tried.includes(R);
  const ready = has(LESSON.start.R) && has(LESSON.compareR);
  const pick = (R: number) => {
    const tried = s.tried.includes(R) ? s.tried : [...s.tried, R];
    set({ R, tried });
    const x = simulate(V, R, color);
    say(`${fmtOhm(R)}: ${fmtmA(x.i)}`);
  };
  const a = simulate(V, LESSON.start.R, color).i, b = simulate(V, LESSON.compareR, color).i;
  const predOk = s.prediction === LESSON.prediction.correct;
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>Test it</h2>
      <p className="lab-task">{LESSON.experiment.task}</p>
      <Schematic V={V} R={s.R} color={color} reading={r} />
      <Readouts items={[['Current', fmtmA(r.i), true], ['Across resistor', r.vR.toFixed(2) + ' V'], ['Resistor heat', (r.pR * 1000).toFixed(1) + ' mW']]} />
      <div className="lab-quick">
        <button className={s.R === LESSON.start.R ? 'on' : ''} onClick={() => pick(LESSON.start.R)}>330 Ω{has(330) && <span aria-label="tried"> ✓</span>}</button>
        <button className={s.R === LESSON.compareR ? 'on' : ''} onClick={() => pick(LESSON.compareR)}>680 Ω{has(680) && <span aria-label="tried"> ✓</span>}</button>
      </div>
      <RSlider value={s.R} idx={idx} onPick={pick} label="Resistor" />
      {r.i > LED_ABS_MAX && <p className="lab-fb bad">{fmtmA(r.i)} is over a typical 5 mm LED's 25 mA maximum: a real one would overheat and fade or fail.</p>}
      {ready && (
        <div className={'lab-fb ' + (predOk ? 'ok' : 'info')}>
          <b>{predOk ? 'Your prediction was right.' : 'Not what you predicted, and that\'s the useful part.'}</b>
          <p>330 Ω gave {fmtmA(a)}; 680 Ω gave {fmtmA(b)}. About double the resistance, about half the current.</p>
        </div>
      )}
      <div className="lab-actions"><button className="primary big" disabled={!ready} onClick={() => { addEvidence(ID, { kind: 'experiment', ok: true, detail: s.tried.join(',') }, 'lab'); next(); }}>{ready ? 'Why does that happen?' : `Try ${!has(330) ? '330 Ω' : '680 Ω'} next`}</button></div>
    </section>
  );
}

// ───────── 3 Why ─────────
function Why({ s, next }: { s: LabState; next: () => void }) {
  const a = simulate(5, 330, 'green').i;
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>Why it works</h2>
      <div className="lab-why">
        <div className="lab-split" aria-hidden>
          <span style={{ flex: 3 }}>Resistor 3 V</span><span style={{ flex: 2 }}>LED 2 V</span>
        </div>
        <p>{LESSON.explain.plain}</p>
        {s.prediction !== LESSON.prediction.correct && <p className="lab-note">A common first guess is that resistance "pushes" more current. It's the opposite: resistance is what the current has to get through.</p>}
      </div>
      <details className="lab-maths">
        <summary>Show the maths</summary>
        <ol>{LESSON.explain.maths.map(m => <li key={m}>{m}</li>)}</ol>
        <p className="muted small">Simulator at 330 Ω: {fmtmA(a)}.</p>
      </details>
      <div className="lab-actions"><button className="primary big" onClick={next}>Try a challenge</button></div>
    </section>
  );
}

// ───────── 4 Challenge (seeded) ─────────
function ChallengeStep({ s, set, say, next }: StepProps) {
  const c = useMemo(() => makeChallenge(s.seed), [s.seed]);
  const hints = useMemo(() => challengeHints(c), [c]);
  const idx = Math.max(0, E12_RANGE.indexOf(s.chR));
  const checked = s.chChecked === s.chR ? gradeChallenge(c, s.chR) : null;
  const check = () => {
    const g = gradeChallenge(c, s.chR);
    addAttempt(ID, 'attempt', 'lab');
    if (g.ok) { set({ chChecked: s.chR, chSolved: !s.chRevealed || s.chSolved }); addEvidence(ID, { kind: 'challenge', ok: !s.chRevealed, detail: `seed ${c.seed}: ${c.V} V ${c.color}, ${s.chR} Ω, ${s.chHints} hints` }, 'lab'); say(`Correct: ${fmtmA(g.i)}.`); }
    else { set({ chChecked: s.chR, chFails: s.chFails + 1 }); say(`${fmtmA(g.i)}: ${g.why === 'too-much' ? 'too much current' : 'too little to light well'}.`); }
  };
  const hint = () => { if (s.chHints < 3) { addAttempt(ID, 'hint', 'lab'); set({ chHints: s.chHints + 1 }); say(hints[s.chHints]); } };
  const newOne = () => set({ seed: s.seed + 7919, chR: 1000, chChecked: null, chHints: 0, chRevealed: false, chFails: 0 });
  const label = LED_COLORS[c.color].label.toLowerCase();
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>Your turn</h2>
      <p className="lab-task">A <b>{c.V} V</b> supply and a <b>{label}</b> LED. Pick a resistor that keeps the current <b>at or below 10 mA</b>, and at least 2 mA so it still lights.</p>
      <Schematic V={c.V} R={s.chR} color={c.color} reading={checked ? simulate(c.V, s.chR, c.color) : null} />
      <RSlider value={s.chR} idx={idx} onPick={R => set({ chR: R })} label="Your resistor" />
      <Readouts items={[['Current', checked ? fmtmA(checked.i) : '?', true], ['Limit', '2–10 mA']]} />
      {checked && (checked.ok
        ? <div className="lab-fb ok"><b>{s.chRevealed ? 'That one works.' : 'That works.'}</b><p>{fmtOhm(s.chR)} gives {fmtmA(checked.i)}. Other standard values would work too; there's no single right answer.</p></div>
        : <div className="lab-fb bad"><b>{checked.why === 'too-much' ? 'Too much current' : 'Too little current'}</b><p>{fmtOhm(s.chR)} gives {fmtmA(checked.i)}.{checked.i > LED_ABS_MAX ? ' A real LED (25 mA max) would burn out.' : ''} {checked.why === 'too-much' ? 'Try a bigger resistor.' : 'Try a smaller resistor.'}</p></div>)}
      {s.chHints > 0 && <ol className="lab-hints">{hints.slice(0, s.chHints).map((h, i) => <li key={i}>{h}</li>)}</ol>}
      {s.chRevealed && <p className="lab-fb info">{workedAnswer(c)}</p>}
      <div className="lab-actions">
        {checked?.ok
          ? <><button className="primary big" onClick={next}>Next</button>{s.chRevealed && <button className="ghost" onClick={newOne}>Try one with new numbers</button>}</>
          : <>
            <button className="primary big" onClick={check}>Check</button>
            {s.chHints < 3 && <button className="ghost" onClick={hint}>Hint {s.chHints + 1} of 3</button>}
            {s.chHints >= 3 && s.chFails > 0 && !s.chRevealed && <button className="ghost" onClick={() => { set({ chRevealed: true }); addEvidence(ID, { kind: 'challenge', ok: false, detail: 'answer revealed' }, 'lab'); }}>Show an answer</button>}
          </>}
      </div>
    </section>
  );
}

// ───────── 5 Fault ─────────
function Fault({ s, set, say, next }: StepProps) {
  const F = LESSON.fault;
  const r = simulate(5, 330, 'green', true);
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>Spot the fault</h2>
      <Schematic V={5} R={330} color="green" reversed reading={s.faultOn ? r : null} />
      <fieldset className="lab-choices" disabled={s.faultOn}>
        <legend>{F.q}</legend>
        {F.options.map(o => (
          <label key={o.k} className={'lab-choice' + (s.faultAnswer === o.k ? ' on' : '') + (s.faultOn && o.k === F.correct ? ' right' : '')}>
            <input type="radio" name="fault" value={o.k} checked={s.faultAnswer === o.k} onChange={() => set({ faultAnswer: o.k })} />
            <b>{o.label}</b>
          </label>
        ))}
      </fieldset>
      {s.faultOn && <>
        <Readouts items={[['Current', fmtmA(r.i), true], ['LED', 'off']]} />
        <div className={'lab-fb ' + (s.faultAnswer === F.correct ? 'ok' : 'info')}><b>{s.faultAnswer === F.correct ? 'Right: it stays dark.' : 'It stays dark.'}</b><p>{F.after}</p></div>
      </>}
      <div className="lab-actions">
        {!s.faultOn
          ? <button className="primary big" disabled={!s.faultAnswer} onClick={() => { set({ faultOn: true }); addEvidence(ID, { kind: 'fault', ok: s.faultAnswer === F.correct, detail: s.faultAnswer! }, 'lab'); say('Power on. Current 0 mA, LED off.'); }}>Switch on</button>
          : <button className="primary big" onClick={next}>Next</button>}
      </div>
    </section>
  );
}

// ───────── 6 Transfer ─────────
function Transfer({ s, set, say, next }: StepProps) {
  const T = LESSON.transfer;
  const check = () => {
    const d = gradeTransfer(s.topo, s.trInput);
    addAttempt(ID, 'attempt', 'lab');
    set({ trDiag: d, trSolved: d.ok || s.trSolved });
    if (d.ok) addEvidence(ID, { kind: 'transfer', ok: true, detail: `${s.topo} ${s.trInput} Ω` }, 'lab');
    else addEvidence(ID, { kind: 'transfer', ok: false, detail: d.kind }, 'lab');
    say(d.ok ? 'Correct.' : T.feedback[d.kind]);
  };
  const R = Number(s.trInput);
  const reading = s.trDiag && s.topo !== 'parallel' && isFinite(R) && R > 0 ? simulate(TRANSFER.V, R, TRANSFER.color) : null;
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>New situation</h2>
      <p className="lab-task">{T.q}</p>
      <fieldset className="lab-choices topo">
        <legend>{T.topologyQ}</legend>
        {T.topologies.map(o => (
          <label key={o.k} className={'lab-choice' + (s.topo === o.k ? ' on' : '')}>
            <input type="radio" name="topo" value={o.k} checked={s.topo === o.k} onChange={() => set({ topo: o.k as Topology, trDiag: null })} />
            <TopoMini k={o.k as Topology} /><b>{o.label}</b>
          </label>
        ))}
      </fieldset>
      {s.topo && (
        <div className="lab-num">
          <label htmlFor="tr-r">{T.valueQ}</label>
          <div><input id="tr-r" inputMode="decimal" autoComplete="off" value={s.trInput} placeholder="e.g. 470" onChange={e => set({ trInput: e.target.value, trDiag: null })} onKeyDown={e => { if (e.key === 'Enter' && s.trInput) check(); }} /><span>Ω</span></div>
        </div>
      )}
      {reading && <Readouts items={[['Current', fmtmA(reading.i), true], ['Target', '4–6 mA']]} />}
      {s.trDiag && <div className={'lab-fb ' + (s.trDiag.ok ? 'ok' : s.trDiag.kind === 'topology' ? 'bad' : 'info')}><b>{s.trDiag.ok ? 'Correct.' : s.trDiag.kind === 'topology' ? 'Wiring problem' : 'Check the arithmetic'}</b><p>{s.trDiag.ok ? T.feedback.ok : T.feedback[s.trDiag.kind]}</p></div>}
      <div className="lab-actions">
        {s.trDiag?.ok ? <button className="primary big" onClick={next}>Last step</button>
          : <button className="primary big" disabled={!s.topo || (s.topo !== 'parallel' && !s.trInput)} onClick={check}>Check</button>}
      </div>
    </section>
  );
}

// ───────── 7 Explain ─────────
function Explain({ s, set, next }: Omit<StepProps, 'say'>) {
  const E = LESSON.explanation;
  const nudge = s.explNudged ? explanationNudge(s.expl) : null;
  const submit = () => {
    if (!s.explNudged && explanationNudge(s.expl)) { set({ explNudged: true }); return; }
    set({ explDone: true });
    addEvidence(ID, { kind: 'explanation', ok: !explanationNudge(s.expl), detail: s.expl.slice(0, 280) }, 'lab');
  };
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>Say it in your words</h2>
      <label className="lab-q" htmlFor="expl">{E.q}</label>
      <textarea id="expl" rows={3} value={s.expl} maxLength={400} readOnly={s.explDone} onChange={e => set({ expl: e.target.value })} placeholder="A bigger resistor…" />
      {nudge && !s.explDone && <p className="lab-fb info">{nudge} <span className="muted">Or submit as it is.</span></p>}
      {s.explDone && <div className="lab-fb ok"><b>One way to say it</b><p>{E.model}</p></div>}
      <div className="lab-actions">
        {s.explDone ? <button className="primary big" onClick={next}>Finish</button>
          : <button className="primary big" disabled={s.expl.trim().length < 3} onClick={submit}>{s.explNudged ? 'Submit' : 'Done'}</button>}
      </div>
    </section>
  );
}

function Done({ s, again }: { s: LabState; again: () => void }) {
  const rows: [string, boolean][] = [
    ['Predicted the effect of doubling R', s.prediction === LESSON.prediction.correct],
    ['Measured both resistors', true],
    ['Solved the challenge' + (s.chHints ? ` (${s.chHints} hint${s.chHints > 1 ? 's' : ''})` : ''), s.chSolved],
    ['Diagnosed the reversed LED', s.faultAnswer === LESSON.fault.correct],
    ['Applied it at 3.3 V', s.trSolved],
    ['Explained it in a sentence', s.explDone],
  ];
  return (
    <section className="lab-card lab-done">
      <h2 tabIndex={-1}>Lab complete</h2>
      <ul className="lab-evidence">{rows.map(([t, ok]) => <li key={t} className={ok ? 'ok' : ''}><span aria-hidden>{ok ? '✓' : '·'}</span>{t}{!ok && <span className="sr-only"> (not yet)</span>}</li>)}</ul>
      <div className="lab-actions">
        <a className="btn primary big" href="#/sandbox">Build it in the sandbox</a>
        <a className="btn ghost" href="#/me">See your progress</a>
        <button className="link" onClick={again}>Do it again with new numbers</button>
      </div>
    </section>
  );
}

// ───────── shared pieces ─────────
function RSlider({ value, idx, onPick, label }: { value: number; idx: number; onPick: (R: number) => void; label: string }) {
  return (
    <div className="lab-slider">
      <label htmlFor={'rs-' + label}>{label}</label>
      <input id={'rs-' + label} type="range" min={0} max={E12_RANGE.length - 1} step={1} value={idx}
        aria-valuetext={fmtOhm(value)} onChange={e => onPick(E12_RANGE[+e.target.value])} />
      <output htmlFor={'rs-' + label}>{fmtOhm(value)}</output>
    </div>
  );
}

function Readouts({ items }: { items: [string, string, boolean?][] }) {
  return <dl className="lab-read">{items.map(([k, v, big]) => <div key={k} className={big ? 'big' : ''}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/** Battery → resistor → LED loop. Glow and the moving current dots come from the solver reading. */
function Schematic({ V, R, color, reversed = false, reading }: { V: number; R: number; color: LedColor; reversed?: boolean; reading: ReturnType<typeof simulate> | null }) {
  const c = LED_COLORS[color];
  const b = reading ? Math.min(1, reading.bright) : 0;
  const ma = reading ? reading.i * 1000 : 0;
  const dur = ma > 0.05 ? Math.max(0.6, Math.min(8, 24 / ma)) : 0;
  return (
    <figure className="lab-sch">
      <svg viewBox="0 0 320 180" role="img" aria-label={`${V} volt supply, ${fmtOhm(R)} resistor and a ${c.label.toLowerCase()} LED${reversed ? ' fitted backwards' : ''}${reading ? `, ${fmtmA(reading.i)} flowing` : ''}.`}>
        <path className="sch-wire" d="M50 60 V30 H110 M170 30 H260 V70 M260 110 V150 H50 V100" />
        {dur > 0 && <path className="sch-flow" d="M50 60 V30 H110 M170 30 H260 V70 M260 110 V150 H50 V100" style={{ animationDuration: dur + 's' }} />}
        {/* battery */}
        <g className="sch-part"><path d="M32 60 H68 M40 70 H60 M32 80 H68 M40 90 H60" /><path d="M50 90 V100" /></g>
        <text x={14} y={80} className="sch-v">{V} V</text>
        <text x={72} y={62} className="sch-pm">+</text>
        {/* resistor */}
        <path className="sch-part" d="M110 30 l5 -8 l10 16 l10 -16 l10 16 l10 -16 l10 16 l5 -8" />
        <text x={140} y={58} className="sch-lbl" textAnchor="middle">{fmtOhm(R)}</text>
        {/* LED */}
        <g transform={`translate(260 90) rotate(${reversed ? 180 : 0})`}>
          <circle r={26} fill={c.glow} opacity={b * 0.55} className="sch-glow" />
          <path d="M-12 -12 H12 L0 8 Z" fill={b > 0.02 ? c.fill : 'none'} className="sch-part" />
          <path className="sch-part" d="M-12 8 H12 M0 -20 V-12 M0 8 V20" />
        </g>
        <path className="sch-part thin" d="M284 84 l10 -8 m-4 0 h4 v4 M284 94 l10 -8 m-4 0 h4 v4" opacity={b > 0.02 ? 1 : 0.25} />
        <text x={226} y={95} className="sch-lbl" textAnchor="end">{c.label}{reversed ? ' (backwards)' : ''}</text>
        {reading && <text x={150} y={142} className="sch-i" textAnchor="middle">{fmtmA(reading.i)}</text>}
      </svg>
    </figure>
  );
}

function TopoMini({ k }: { k: Topology }) {
  return (
    <svg viewBox="0 0 90 50" width={126} height={70} aria-hidden className="topo-mini">
      <text x={2} y={12}>3.3V</text><text x={2} y={46}>GND</text>
      {k === 'series-before' && <><path d="M24 8 H40 M60 8 H70 V18 M70 32 V42 H24" /><rect x={40} y={4} width={20} height={8} rx={1} /><path d="M64 18 H76 L70 30 Z M64 30 H76" /></>}
      {k === 'series-after' && <><path d="M24 8 H70 V12 M70 24 V30 M70 38 V42 H24" /><path d="M64 12 H76 L70 23 Z M64 23 H76" /><rect x={66} y={30} width={8} height={8} rx={1} /></>}
      {k === 'parallel' && <><path d="M24 8 H80 M24 42 H80 M58 8 V14 M58 30 V42 M80 8 V16 M80 34 V42" /><path d="M52 14 H64 L58 26 Z M52 26 H64 M58 26 V30" /><rect x={76} y={16} width={8} height={18} rx={1} /></>}
    </svg>
  );
}
