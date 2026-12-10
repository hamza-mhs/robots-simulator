// The workspace shell for every hands-on lesson and project: outline and parts on the left, the bench in
// the middle, one step at a time on the right. Beginners see one instruction and one button; the reasons,
// hints and full lesson notes sit one tap away instead of all on screen at once.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ALL_LESSONS, PROJECT_LESSONS } from '../content';
import type { Block, CheckCtx, Lesson, Quiz, Stage, Step } from '../content/types';
import Workbench from '../workbench/Workbench';
import { Blocks, inline } from './Rich';
import { complete, useProgress } from './progress';
import type { Part } from '../engine/parts';
import { partLabel } from '../bench3d/labels';
import { PartThumb } from '../bench3d/PartThumb';
import { trackOf, TRACKS } from './tracks';

type L = Lesson & { stage?: Stage };

/** "Power the chip: pin 14 → + rail" → title "Power the chip", detail "pin 14 → + rail". */
function splitTask(t: string): { title: string; detail: string } {
  const i = t.indexOf(': ');
  if (i > 3 && i < 60) return { title: t.slice(0, i), detail: t.slice(i + 2) };
  const dot = t.indexOf('. ');
  if (dot > 3 && dot < 90) return { title: t.slice(0, dot), detail: t.slice(dot + 2) };
  return { title: t, detail: '' };
}
const whys = (b: Block[]) => b.filter((x): x is { why: string; title?: string } => typeof x === 'object' && 'why' in x);

function groupParts(parts: Part[]) {
  const m = new Map<string, { label: string; n: number; part: Part; ids: string[] }>();
  for (const p of parts) {
    const label = partLabel(p);
    const g = m.get(label);
    if (g) { g.n++; g.ids.push(p.id); } else m.set(label, { label, n: 1, part: p, ids: [p.id] });
  }
  return [...m.values()].sort((a, b) => (a.part.kind === 'wire' ? 1 : 0) - (b.part.kind === 'wire' ? 1 : 0));
}

export default function LessonShell({ lesson, go }: { lesson: L; go: (h: string) => void }) {
  const steps: Step[] = useMemo(() => lesson.steps ?? (lesson.tasks ?? []).map(t => ({ title: t.text, body: [], check: t.check, hint: t.hint })), [lesson]);
  const isProject = lesson.kind === 'project';
  const [done, setDone] = useState(0);
  const doneRef = useRef(0);
  const [reset, setReset] = useState(0);
  const [codeSignal, setCodeSignal] = useState<{ code: string; n: number } | undefined>();
  const [quizOk, setQuizOk] = useState<boolean[]>(() => (lesson.quiz ?? []).map(() => false));
  const [nudge, setNudge] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(true);
  const [focus, setFocus] = useState<string | null>(null);
  const [parts, setParts] = useState<Part[]>(() => lesson.setup?.() ?? []);
  const lastCtx = useRef<CheckCtx | null>(null);
  const progress = useProgress();

  useEffect(() => { doneRef.current = 0; setDone(0); setNudge(null); setQuizOk((lesson.quiz ?? []).map(() => false)); }, [lesson.id, reset, lesson.quiz]);

  const advanceTo = (d: number) => { if (d === doneRef.current) return; doneRef.current = d; setDone(d); setNudge(null); if (d > 0) setNotesOpen(false); };
  const partsSig = useRef('');
  const onTick = useCallback((c: CheckCtx) => {
    lastCtx.current = c;
    const sigNow = c.parts.map(p => p.id).join();
    if (sigNow !== partsSig.current) { partsSig.current = sigNow; setParts(c.parts); }
    let d = doneRef.current;
    while (d < steps.length) {
      const chk = steps[d].check;
      if (!chk) break;
      let ok = false;
      try { ok = chk(c); } catch { ok = false; }
      if (!ok) break;
      d++;
    }
    advanceTo(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const allSteps = done >= steps.length;
  const allQuiz = quizOk.every(Boolean);
  const finished = allSteps && allQuiz;
  useEffect(() => { if (finished) complete(lesson.id); }, [finished, lesson.id]);

  const list = isProject ? PROJECT_LESSONS : ALL_LESSONS;
  const idx = list.findIndex(l => l.id === lesson.id);
  const next = list[idx + 1];
  const track = trackOf(lesson);
  const step = steps[Math.min(done, steps.length - 1)];
  const { title, detail } = step ? splitTask(step.title) : { title: '', detail: '' };
  const why = whys(lesson.body);
  const check = () => {
    const s = steps[doneRef.current];
    if (!s) return;
    if (!s.check) { advanceTo(doneRef.current + 1); return; }
    let ok = false;
    try { ok = !!lastCtx.current && s.check(lastCtx.current); } catch { ok = false; }
    if (ok) advanceTo(doneRef.current + 1);
    else setNudge(s.hint ? 'Not yet. ' + s.hint : 'Not yet. Compare your board with the step, and hover a hole to see what it connects to.');
  };

  return (
    <div className="ls">
      <header className="ls-head">
        <nav className="ls-crumbs" aria-label="Breadcrumb">
          <a href="#/learn">Learn</a><span>/</span>
          {track && <><a href={'#/learn/' + track}>{TRACKS[track].title}</a><span>/</span></>}
          <b>{lesson.title}</b>
        </nav>
        <div className="ls-head-actions">
          {progress[lesson.id] && <span className="done-chip">Completed</span>}
          <span className="ls-saved" title="Your progress is saved in this browser"><svg viewBox="0 0 16 16" width={13} height={13} aria-hidden><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>Saved</span>
          <button className="ghost small" onClick={() => setReset(r => r + 1)}>Reset</button>
        </div>
      </header>

      <aside className="ls-left" tabIndex={0} aria-label="Lesson steps">
        <div className="ls-title">
          <span className="eyebrow">{isProject ? 'Project' : lesson.stage?.title ?? 'Lesson'}</span>
          <h1>{lesson.title}</h1>
          <p className="muted small">{lesson.minutes} min · {steps.length} steps</p>
        </div>
        <ol className="ls-outline">
          {steps.map((s, i) => (
            <li key={i} className={i < done ? 'ok' : i === done ? 'cur' : ''} aria-current={i === done ? 'step' : undefined}>
              <span className="ls-dot" aria-hidden>{i < done ? <svg viewBox="0 0 16 16" width={11}><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /></svg> : i === done ? <svg viewBox="0 0 10 10" width={8}><path d="M2 1l7 4-7 4z" fill="currentColor" /></svg> : null}</span>
              <span>{splitTask(s.title).title}</span>
            </li>
          ))}
        </ol>
        <h2 className="ls-sub">Parts in this circuit</h2>
        <ul className="ls-parts">
          {groupParts(parts).map(g => (
            <li key={g.label} onMouseEnter={() => g.part.kind !== 'wire' && setFocus(g.ids[0])} onMouseLeave={() => setFocus(null)}>
              <PartThumb part={g.part} />
              <span><b>{g.label}</b>{g.n > 1 && <small> × {g.n}</small>}</span>
            </li>
          ))}
        </ul>
      </aside>

      <section className="ls-bench">
        <Workbench key={lesson.id} layout="shell" initial={lesson.setup!} initialDamage={lesson.damage} initialMeter={lesson.meter} onTick={onTick} resetSignal={reset} initialCode={lesson.code} codeSignal={codeSignal} focus={focus} title={lesson.title} />
      </section>

      <aside className="ls-right">
        {!allSteps && step && (
          <div className="step-card">
            <span className="eyebrow">Step {done + 1} of {steps.length}</span>
            <h2>{inline(title)}{/[.!?]$/.test(title) ? '' : '.'}</h2>
            {detail && <p className="step-detail">{inline(detail)}</p>}
            {step.body.length > 0 && <div className="step-body"><Blocks blocks={step.body} /></div>}
            {step.code && (
              <div className="step-code">
                <pre className="codeblock"><code>{step.code}</code></pre>
                <button className="small" onClick={() => setCodeSignal({ code: step.code!, n: Date.now() })}>Load this code into the editor</button>
              </div>
            )}
            {step.hint && <details className="disc"><summary>Show me how</summary><p>{inline(step.hint)}</p></details>}
            {why[0] && <details className="disc"><summary>{why[0].title ? why[0].title.replace(/\?$/, '') + '?' : 'Why does this work?'}</summary><p>{inline(why[0].why)}</p></details>}
            {nudge && <p className="nudge" role="status">{inline(nudge)}</p>}
            <button className="primary block" onClick={check}>{step.check ? 'Check my circuit' : 'Done, next step'}</button>
            {step.check && <p className="muted small center">It also checks itself as you build.</p>}
          </div>
        )}
        {allSteps && steps.length > 0 && (
          <div className="step-card done">
            <span className="eyebrow">All {steps.length} steps done</span>
            <h2>It works.</h2>
            {lesson.after && <Blocks blocks={lesson.after} />}
          </div>
        )}
        {allSteps && lesson.quiz && lesson.quiz.length > 0 && (
          <section className="quiz compact">
            <h3>Check yourself</h3>
            {lesson.quiz.map((q, i) => <QuizQ key={lesson.id + i} q={q} onRight={() => setQuizOk(a => a.map((v, j) => (j === i ? true : v)))} />)}
          </section>
        )}
        {finished && next && <button className="primary block" onClick={() => go('#/lesson/' + next.id)}>Next: {next.title} →</button>}
        <details className="notes" open={notesOpen} onToggle={e => setNotesOpen((e.target as HTMLDetailsElement).open)}>
          <summary>About this {isProject ? 'project' : 'circuit'}</summary>
          <p className="lede">{lesson.summary}</p>
          <Blocks blocks={lesson.body} />
        </details>
        <p className="ls-foot muted small">This circuit runs in the simulator: parts behave, and fail, like the real ones.{lesson.code ? '' : ' It runs without a program.'}</p>
      </aside>
    </div>
  );
}

function QuizQ({ q, onRight }: { q: Quiz; onRight: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  return (
    <div className="qq">
      <p className="q">{inline(q.q)}</p>
      <div className="opts">
        {q.options.map((o, i) => (
          <button key={i} className={pick === i ? (i === q.answer ? 'right' : 'wrong') : ''} onClick={() => { setPick(i); if (i === q.answer) onRight(); }}>{o}</button>
        ))}
      </div>
      {pick !== null && <p className={'qwhy ' + (pick === q.answer ? 'right' : 'wrong')}>{pick === q.answer ? 'Correct. ' : 'Not quite. '}{inline(q.why)}</p>}
    </div>
  );
}
