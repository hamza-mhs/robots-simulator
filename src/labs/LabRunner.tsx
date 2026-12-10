// Runs any LabDef: one objective, one interaction and one result per step; maths folded until asked;
// three-stage hints; reveal only after trying, then new numbers; resume after reload; evidence to
// progress v2. Shares its look with the LED-resistor lab (lab-* classes).
import { useEffect, useMemo, useRef, useState } from 'react';
import { FidelityBadge } from '../ui/FidelityBadge';
import { addAttempt, addEvidence, complete, type EvidenceKind } from '../ui/progress';
import type { Control, LabDef, Measured, Readout, Step, Vals, Verdict } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type S = { v: 1; step: number; ans: Record<number, any> };
const EVIDENCE: Record<Step['kind'], EvidenceKind | null> = { predict: 'prediction', experiment: 'experiment', explain: null, challenge: 'challenge', choice: 'fault', numeric: 'transfer', own: 'explanation' };
const keyOf = (id: string) => `circuitlab-lab-${id}-v1`;

function load(id: string): S {
  try { const s = JSON.parse(localStorage.getItem(keyOf(id)) || 'null'); if (s?.v === 1 && typeof s.step === 'number') return s; } catch { /* ignore */ }
  return { v: 1, step: 0, ans: {} };
}

export default function LabRunner({ lab }: { lab: LabDef }) {
  const [s, setS] = useState<S>(() => load(lab.id));
  const [resumed] = useState(() => s.step > 0);
  useEffect(() => { try { localStorage.setItem(keyOf(lab.id), JSON.stringify(s)); } catch { /* ignore */ } }, [s, lab.id]);
  const [live, setLive] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const setAns = (i: number, p: any) => setS(o => ({ ...o, ans: { ...o.ans, [i]: { ...(o.ans[i] ?? {}), ...p } } }));
  const go = (step: number) => { setS(o => ({ ...o, step })); requestAnimationFrame(() => top.current?.querySelector<HTMLElement>('.lab-card h2')?.focus()); };
  const ev = (i: number, ok: boolean, detail?: string) => { const st = lab.steps[i]; const k = st.kind === 'choice' && st.evidence ? st.evidence : EVIDENCE[st.kind]; if (k) addEvidence(lab.id, { kind: k, ok, detail }, 'lab'); };
  const done = s.step >= lab.steps.length;
  const step = lab.steps[s.step];
  const next = () => { if (s.step === lab.steps.length - 1) complete(lab.id, 'lab'); go(s.step + 1); };
  const props = { i: s.step, a: s.ans[s.step] ?? {}, set: (p: any) => setAns(s.step, p), say: setLive, next, ev, lab };

  return (
    <div className="lab" ref={top}>
      <header className="lab-head">
        <a href="#/build" className="lab-back">← Build</a>
        <div className="lab-title">
          <h1>{lab.title}</h1>
          <div className="lab-meta"><span>{lab.minutes} min</span><FidelityBadge f={lab.fidelity} />{s.step > 0 && <button className="link small" onClick={() => { if (confirm('Start this lab again from the beginning?')) setS({ v: 1, step: 0, ans: {} }); }}>Start over</button>}</div>
        </div>
        <ol className="lab-steps" aria-label="Progress">
          {lab.steps.map((t, i) => (
            <li key={i} className={i < s.step ? 'done' : i === s.step ? 'cur' : ''} aria-current={i === s.step ? 'step' : undefined}>
              {i < s.step ? <button onClick={() => go(i)} aria-label={`Back to step ${i + 1}: ${t.title}`}><span>{i + 1}</span><em>{t.title}</em></button> : <span className="lab-step"><span>{i + 1}</span><em>{t.title}</em></span>}
            </li>
          ))}
        </ol>
        {resumed && s.step > 0 && !done && <p className="lab-resume">Welcome back. You're on step {s.step + 1} of {lab.steps.length}.</p>}
      </header>
      <div className="lab-live" aria-live="polite" role="status">{live}</div>

      {!done && step.kind === 'predict' && <Predict st={step} {...props} />}
      {!done && step.kind === 'experiment' && <Experiment st={step} {...props} />}
      {!done && step.kind === 'explain' && <Explain st={step} {...props} prediction={predictionOf(lab, s)} />}
      {!done && step.kind === 'challenge' && <Challenge key={s.step} st={step} {...props} />}
      {!done && step.kind === 'choice' && <Choice st={step} {...props} />}
      {!done && step.kind === 'numeric' && <Numeric st={step} {...props} />}
      {!done && step.kind === 'own' && <Own st={step} {...props} />}
      {done && <Done lab={lab} s={s} again={() => setS({ v: 1, step: 0, ans: {} })} />}

      <details className="lab-about">
        <summary>About this lab: model, sources and limits</summary>
        <p><b>Objective.</b> {lab.objective}</p>
        {lab.prerequisites.length > 0 && <p><b>You should already know:</b> {lab.prerequisites.join(' · ')}</p>}
        <p><b>Without equipment:</b> {lab.equipmentFree}</p>
        <p><b>Accessibility:</b> {lab.accessibility}</p>
        <p><b>Model limits</b></p>
        <ul>{lab.limitations.map(l => <li key={l}>{l}</li>)}</ul>
        <p><b>Sources and checks</b></p>
        <ul>{lab.sources.map(x => <li key={x.label}>{x.href ? <a href={x.href} target="_blank" rel="noreferrer">{x.label}</a> : x.label}</li>)}<li>Expected observations checked automatically: {lab.observations.length} (tests/labs.test.ts)</li></ul>
        <p className="muted small">Lab v{lab.version} · {lab.review.reviewer} · {lab.review.date}</p>
      </details>
    </div>
  );
}

const predictionOf = (lab: LabDef, s: S) => { const i = lab.steps.findIndex(x => x.kind === 'predict'); return i >= 0 ? s.ans[i]?.choice : undefined; };

type P<T> = { st: T; i: number; a: any; set: (p: any) => void; say: (m: string) => void; next: () => void; ev: (i: number, ok: boolean, d?: string) => void; lab: LabDef };

function Choices({ name, q, options, value, onPick, disabled, correct }: { name: string; q: string; options: { k: string; label: string; note?: string }[]; value?: string; onPick: (k: string) => void; disabled?: boolean; correct?: string }) {
  return (
    <fieldset className="lab-choices" disabled={disabled}>
      <legend>{q}</legend>
      {options.map(o => (
        <label key={o.k} className={'lab-choice' + (value === o.k ? ' on' : '') + (correct === o.k ? ' right' : '')}>
          <input type="radio" name={name} value={o.k} checked={value === o.k} onChange={() => onPick(o.k)} />
          <b>{o.label}</b>{o.note && <small>{o.note}</small>}
        </label>
      ))}
    </fieldset>
  );
}

function Predict({ st, i, a, set, next, ev }: P<Extract<Step, { kind: 'predict' }>>) {
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      {st.scene(st.vals)}
      <Choices name={'p' + i} q={st.q} options={st.options} value={a.choice} onPick={k => set({ choice: k })} />
      <div className="lab-actions"><button className="primary big" disabled={!a.choice} onClick={() => { ev(i, a.choice === st.correct, a.choice); next(); }}>Test it</button></div>
      <p className="lab-note">No wrong answers here: you'll check it in the next step.</p>
    </section>
  );
}

function Controls({ controls, vals, onChange }: { controls: Control[]; vals: Vals; onChange: (k: string, v: any) => void }) {
  return (
    <div className="lab-ctls">
      {controls.map(c => {
        const idx = Math.max(0, c.options.findIndex(o => o.v === vals[c.key]));
        if ((c.kind ?? (c.options.length > 5 ? 'slider' : 'segmented')) === 'slider') {
          return (
            <div className="lab-slider" key={c.key}>
              <label htmlFor={'c-' + c.key}>{c.label}</label>
              <input id={'c-' + c.key} type="range" min={0} max={c.options.length - 1} step={1} value={idx} aria-valuetext={c.options[idx].label} onChange={e => onChange(c.key, c.options[+e.target.value].v)} />
              <output htmlFor={'c-' + c.key}>{c.options[idx].label}</output>
            </div>
          );
        }
        return (
          <div className="lab-seg" key={c.key} role="radiogroup" aria-label={c.label}>
            <span>{c.label}</span>
            <div className="seg">
              {c.options.map(o => <button key={String(o.v)} role="radio" aria-checked={vals[c.key] === o.v} className={vals[c.key] === o.v ? 'on' : ''} onClick={() => onChange(c.key, o.v)}>{o.label}</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Readouts({ items }: { items: Readout[] }) {
  return <dl className="lab-read">{items.map(([k, v, big]) => <div key={k} className={big ? 'big' : ''}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function Experiment({ st, i, a, set, say, next, ev }: P<Extract<Step, { kind: 'experiment' }>>) {
  const vals: Vals = a.vals ?? st.start;
  const m: Measured = useMemo(() => st.measure(vals), [st, vals]);
  const seen: boolean[] = st.mustSee.map((x, k) => !!a.seen?.[k] || x.when(vals));
  useEffect(() => { if (seen.some((x, k) => x && !a.seen?.[k])) set({ seen }); }); // record what has been tried
  const ready = seen.every(Boolean);
  const change = (k: string, v: any) => { const nv = { ...vals, [k]: v }; set({ vals: nv }); const mm = st.measure(nv); say(mm.readouts.filter(r => r[2]).map(r => `${r[0]} ${r[1]}`).join(', ')); };
  const todo = st.mustSee.find((_, k) => !seen[k]);
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      <p className="lab-task">{st.task}</p>
      {st.scene(vals, change)}
      <Readouts items={m.readouts} />
      {m.warn && <p className="lab-fb bad">{m.warn}</p>}
      {m.good && <p className="lab-fb ok">{m.good}</p>}
      <Controls controls={st.controls} vals={vals} onChange={change} />
      <ul className="lab-todo">{st.mustSee.map((x, k) => <li key={x.label} className={seen[k] ? 'ok' : ''}><span aria-hidden>{seen[k] ? '✓' : '○'}</span>{x.label}</li>)}</ul>
      {ready && <div className="lab-fb info"><p>{st.result(vals)}</p></div>}
      <div className="lab-actions"><button className="primary big" disabled={!ready} onClick={() => { ev(i, true); next(); }}>{ready ? 'Why does that happen?' : `Next: ${todo?.label}`}</button></div>
    </section>
  );
}

function Explain({ st, next, prediction }: P<Extract<Step, { kind: 'explain' }>> & { prediction?: string }) {
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      <div className="lab-why">{st.visual}<p>{st.plain}</p>
        {st.misconception && prediction === st.misconception.ifPredicted && <p className="lab-note">{st.misconception.text}</p>}
      </div>
      {st.maths.length > 0 && <details className="lab-maths"><summary>Show the maths</summary><ol>{st.maths.map(m => <li key={m}>{m}</li>)}</ol></details>}
      <div className="lab-actions"><button className="primary big" onClick={next}>Your turn</button></div>
    </section>
  );
}

function Challenge({ st, i, a, set, say, next, ev, lab }: P<Extract<Step, { kind: 'challenge' }>>) {
  const [firstSeed] = useState(() => 1 + Math.floor(Math.random() * 1e6));
  const seed: number = a.seed ?? firstSeed;
  useEffect(() => { if (a.seed === undefined) set({ seed: firstSeed }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const p = useMemo(() => st.make(seed), [st, seed]);
  const hints = useMemo(() => st.hints(p), [st, p]);
  const vals: Vals = a.vals ?? st.start(p);
  const checkedNow = a.checked && JSON.stringify(a.checked) === JSON.stringify(vals);
  const verdict: Verdict | null = checkedNow ? st.grade(p, vals) : null;
  const nh = a.hints ?? 0;
  const check = () => {
    const g = st.grade(p, vals);
    addAttempt(lab.id, 'attempt', 'lab');
    set({ checked: vals, fails: (a.fails ?? 0) + (g.ok ? 0 : 1), solved: g.ok && !a.revealed ? true : a.solved });
    if (g.ok) ev(i, !a.revealed, `seed ${seed}, ${nh} hints`);
    say(g.title + '. ' + g.msg);
  };
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      <div className="lab-task">{st.prompt(p)}</div>
      {st.scene(p, vals, !!checkedNow, (k, v) => set({ vals: { ...vals, [k]: v } }))}
      <Controls controls={st.controls(p)} vals={vals} onChange={(k, v) => set({ vals: { ...vals, [k]: v } })} />
      {verdict && <div className={'lab-fb ' + (verdict.ok ? 'ok' : 'bad')}><b>{verdict.title}</b><p>{verdict.msg}</p>{verdict.readouts && <Readouts items={verdict.readouts} />}</div>}
      {nh > 0 && <ol className="lab-hints">{hints.slice(0, nh).map((h, k) => <li key={k}>{h}</li>)}</ol>}
      {a.revealed && <p className="lab-fb info">{st.worked(p)}</p>}
      <div className="lab-actions">
        {verdict?.ok
          ? <><button className="primary big" onClick={next}>Next</button>{a.revealed && <button className="ghost" onClick={() => set({ seed: seed + 7919, vals: undefined, checked: null, hints: 0, fails: 0, revealed: false })}>Try one with new numbers</button>}</>
          : <>
            <button className="primary big" onClick={check}>Check</button>
            {nh < 3 && <button className="ghost" onClick={() => { addAttempt(lab.id, 'hint', 'lab'); set({ hints: nh + 1 }); say(hints[nh]); }}>Hint {nh + 1} of 3</button>}
            {nh >= 3 && (a.fails ?? 0) > 0 && !a.revealed && <button className="ghost" onClick={() => { set({ revealed: true }); ev(i, false, 'answer revealed'); }}>Show an answer</button>}
          </>}
      </div>
    </section>
  );
}

function Choice({ st, i, a, set, say, next, ev }: P<Extract<Step, { kind: 'choice' }>>) {
  const m = a.revealed && st.reveal ? st.reveal() : null;
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      {st.scene?.(!!a.revealed)}
      <Choices name={'c' + i} q={st.q} options={st.options} value={a.choice} onPick={k => set({ choice: k })} disabled={a.revealed} correct={a.revealed ? st.correct : undefined} />
      {a.revealed && <>{m && <Readouts items={m.readouts} />}
        <div className={'lab-fb ' + (a.choice === st.correct ? 'ok' : 'info')}><b>{a.choice === st.correct ? 'Right.' : 'Here\'s what happens.'}</b><p>{st.after}</p></div></>}
      <div className="lab-actions">
        {!a.revealed
          ? <button className="primary big" disabled={!a.choice} onClick={() => { set({ revealed: true }); ev(i, a.choice === st.correct, a.choice); say(st.after); }}>{st.button ?? 'Check'}</button>
          : <button className="primary big" onClick={next}>Next</button>}
      </div>
    </section>
  );
}

function Numeric({ st, i, a, set, say, next, ev, lab }: P<Extract<Step, { kind: 'numeric' }>>) {
  const topoWrong = st.topology && a.topo ? st.topology.wrong[a.topo] : undefined;
  const check = () => {
    addAttempt(lab.id, 'attempt', 'lab');
    if (topoWrong) { set({ verdict: { ok: false, title: 'Wiring problem', msg: topoWrong } }); ev(i, false, 'topology:' + a.topo); say(topoWrong); return; }
    const raw = String(a.input ?? '');
    const n = Number(raw.replace(/[^\d.,eE+-]/g, '').replace(',', '.'));
    const g: Verdict = !raw.trim() || !isFinite(n) ? { ok: false, title: 'Type a number', msg: `Enter a value in ${st.unit}.` } : st.grade(n, raw);
    set({ verdict: g, solved: g.ok || a.solved });
    ev(i, g.ok, g.ok ? raw : g.title);
    say(g.title + '. ' + g.msg);
  };
  const v: Verdict | undefined = a.verdict;
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      <p className="lab-task">{st.q}</p>
      {st.scene?.()}
      {st.topology && <Choices name={'t' + i} q={st.topology.q} options={st.topology.options} value={a.topo} onPick={k => set({ topo: k, verdict: null })} />}
      {(!st.topology || a.topo) && (
        <div className="lab-num">
          <div><input aria-label={`Answer in ${st.unit}`} inputMode="decimal" autoComplete="off" value={a.input ?? ''} placeholder={st.placeholder ?? ''} onChange={e => set({ input: e.target.value, verdict: null })} onKeyDown={e => { if (e.key === 'Enter') check(); }} /><span>{st.unit}</span></div>
        </div>
      )}
      {v && <div className={'lab-fb ' + (v.ok ? 'ok' : 'info')}><b>{v.title}</b><p>{v.msg}</p>{v.readouts && <Readouts items={v.readouts} />}</div>}
      <div className="lab-actions">
        {v?.ok ? <button className="primary big" onClick={next}>Last step</button> : <button className="primary big" disabled={st.topology ? !a.topo : false} onClick={check}>Check</button>}
      </div>
    </section>
  );
}

function Own({ st, i, a, set, next, ev }: P<Extract<Step, { kind: 'own' }>>) {
  const text: string = a.text ?? '';
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const linked = st.mention[0].test(text) && st.mention[1].test(text);
  const nudge = a.nudged && !a.done ? (words < 6 ? 'Try a full sentence.' : !linked ? st.nudge : null) : null;
  const submit = () => {
    if (!a.nudged && (words < 6 || !linked)) { set({ nudged: true }); return; }
    set({ done: true }); ev(i, words >= 6 && linked, text.slice(0, 280));
  };
  return (
    <section className="lab-card">
      <h2 tabIndex={-1}>{st.title}</h2>
      <label className="lab-q" htmlFor={'own' + i}>{st.q}</label>
      <textarea id={'own' + i} rows={3} maxLength={400} value={text} readOnly={a.done} onChange={e => set({ text: e.target.value })} />
      {nudge && <p className="lab-fb info">{nudge} <span className="muted">Or submit as it is.</span></p>}
      {a.done && <div className="lab-fb ok"><b>One way to say it</b><p>{st.model}</p></div>}
      <div className="lab-actions">
        {a.done ? <button className="primary big" onClick={next}>Finish</button> : <button className="primary big" disabled={text.trim().length < 3} onClick={submit}>{a.nudged ? 'Submit' : 'Done'}</button>}
      </div>
    </section>
  );
}

function Done({ lab, s, again }: { lab: LabDef; s: S; again: () => void }) {
  const rows = lab.steps.map((st, i) => {
    const a = s.ans[i] ?? {};
    switch (st.kind) {
      case 'predict': return [`Predicted: ${st.title.toLowerCase()}`, a.choice === st.correct] as const;
      case 'experiment': return ['Ran the experiment', true] as const;
      case 'challenge': return [`Solved the challenge${a.hints ? ` (${a.hints} hint${a.hints > 1 ? 's' : ''})` : ''}`, !!a.solved] as const;
      case 'choice': return [st.evidence === 'transfer' ? 'Applied it to a new situation' : st.title, a.choice === st.correct] as const;
      case 'numeric': return ['Applied it to a new situation', !!a.solved] as const;
      case 'own': return ['Explained it in a sentence', !!a.done] as const;
      default: return null;
    }
  }).filter(Boolean) as [string, boolean][];
  return (
    <section className="lab-card lab-done">
      <h2 tabIndex={-1}>Lab complete</h2>
      <ul className="lab-evidence">{rows.map(([t, ok]) => <li key={t} className={ok ? 'ok' : ''}><span aria-hidden>{ok ? '✓' : '·'}</span>{t}{!ok && <span className="sr-only"> (not yet)</span>}</li>)}</ul>
      <div className="lab-actions">
        <a className="btn primary big" href="#/build">More labs</a>
        <a className="btn ghost" href="#/me">See your progress</a>
        <button className="link" onClick={again}>Do it again with new numbers</button>
      </div>
    </section>
  );
}
