import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
const LessonShell = lazy(() => import('./LessonShell'));
import { ALL_LESSONS, PROJECT_LESSONS } from '../content';
import type { CheckCtx, Lesson, Quiz, Stage, Step } from '../content/types';
import { newMeter, newSimState } from '../engine/solver';
import Workbench from '../workbench/Workbench';
import Widget from '../widgets';
import { Blocks, inline } from './Rich';
import { complete, useProgress } from './progress';
import { widgetBus } from './widgetBus';
import { CircuitThumb, hasSolution } from './CircuitThumb';
import { PROJECT_ROBOT } from '../content/projects/robotLinks';
import { lessonFidelity } from '../content/fidelity';
import { FidelityBadge } from './FidelityBadge';

type L = Lesson & { stage?: Stage };

const LEVEL = ['', 'Small project', 'Medium project', 'Robot subsystem'];

export default function LessonView({ lesson, go }: { lesson: L; go: (h: string) => void }) {
  useEffect(() => { try { localStorage.setItem('cl.lastLesson', lesson.id); } catch { /* storage unavailable */ } }, [lesson.id]);
  // hands-on lessons and projects open in the workspace shell (3D bench, one step at a time)
  if (lesson.setup) return <Suspense fallback={<div className="page-head"><p className="muted">Loading the bench…</p></div>}><LessonShell lesson={lesson} go={go} /></Suspense>;
  return <ReadingLesson lesson={lesson} go={go} />;
}

function ReadingLesson({ lesson, go }: { lesson: L; go: (h: string) => void }) {
  // Tasks and project steps share one mechanism: sequential, sticky checks.
  const steps: Step[] = useMemo(() => lesson.steps ?? (lesson.tasks ?? []).map(t => ({ title: t.text, body: [], check: t.check, hint: t.hint })), [lesson]);
  const isProject = lesson.kind === 'project';
  const [done, setDone] = useState(0);
  const doneRef = useRef(0);
  const [reset, setReset] = useState(0);
  const [hint, setHint] = useState<number | null>(null);
  const [codeSignal, setCodeSignal] = useState<{ code: string; n: number } | undefined>();
  const [quizOk, setQuizOk] = useState<boolean[]>(() => (lesson.quiz ?? []).map(() => false));
  const progress = useProgress();
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => { doneRef.current = 0; setDone(0); setHint(null); setQuizOk((lesson.quiz ?? []).map(() => false)); }, [lesson.id, reset, lesson.quiz]);

  const advanceTo = (d: number) => {
    if (d === doneRef.current) return;
    doneRef.current = d; setDone(d); setHint(null);
    if (isProject) setTimeout(() => stepRefs.current[d]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  };
  const onTick = useCallback((c: CheckCtx) => {
    let d = doneRef.current;
    while (d < steps.length) {
      const chk = steps[d].check;
      if (!chk) break; // manual step: waits for the button
      let ok = false;
      try { ok = chk(c); } catch { ok = false; }
      if (!ok) break;
      d++;
    }
    advanceTo(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  // widget-driven lessons (physics lab etc.) are checked on a timer
  useEffect(() => {
    if (lesson.setup || !steps.some(s => s.check)) return;
    const st = newSimState(), meter = newMeter();
    const id = setInterval(() => onTick({ parts: [], res: null, st, meter, pressed: new Set(), w: widgetBus }), 250);
    return () => clearInterval(id);
  }, [lesson, steps, onTick]);

  const allSteps = done >= steps.length;
  const allQuiz = quizOk.every(Boolean);
  const finished = allSteps && allQuiz;
  useEffect(() => { if (finished) complete(lesson.id); }, [finished, lesson.id]);

  const list = isProject ? PROJECT_LESSONS : ALL_LESSONS;
  const idx = list.findIndex(l => l.id === lesson.id);
  const prev = list[idx - 1], next = list[idx + 1];
  const hasBench = !!lesson.setup;

  return (
    <div className={'lesson' + (hasBench ? ' with-bench' : ' with-widget')}>
      <article className="lesson-text">
        <div className="crumbs">
          <button className="link" onClick={() => go(isProject ? '#/projects' : '#/learn')}>{isProject ? 'Projects' : 'Learn'}</button>
          <span>/</span>
          {isProject ? <span className={'stage-chip lvl' + lesson.level}>{LEVEL[lesson.level ?? 1]}</span>
            : lesson.stage && <span className="stage-chip" style={{ '--c': lesson.stage.color } as React.CSSProperties}>Stage {lesson.stage.n} · {lesson.stage.title}</span>}
        </div>
        <h1>{lesson.title}</h1>
        <div className="lesson-meta">
          <span className={'kind ' + lesson.kind}>{lesson.kind === 'build' ? 'Hands-on build' : lesson.kind === 'fault' ? 'Fault lab' : lesson.kind === 'project' ? `${steps.length} steps` : 'Concept + interactive'}</span>
          <span>{lesson.minutes} min</span>
          <FidelityBadge f={lessonFidelity(lesson)} />
          {progress[lesson.id] && <span className="done-chip">Completed</span>}
        </div>
        <p className="lede">{lesson.summary}</p>
        {PROJECT_ROBOT[lesson.id] && (
          <a className="robot-link" href={'#/p/' + PROJECT_ROBOT[lesson.id].id}>
            <span className="why-tag">Subsystem rehearsal</span>
            <span>This project bench-tests one part of the <b>{PROJECT_ROBOT[lesson.id].name}</b>. See the whole robot built step by step in 3D →</span>
          </a>
        )}
        {isProject && lesson.parts && (
          <div className="bom">
            <div className="why-tag">You'll use</div>
            <div className="chips">{lesson.parts.map(p => <span key={p}>{p}</span>)}</div>
            {lesson.learn && <><div className="why-tag" style={{ marginTop: 8 }}>You'll learn</div><div className="chips learnchips">{lesson.learn.map(p => <span key={p}>{p}</span>)}</div></>}
          </div>
        )}
        <Blocks blocks={lesson.body} />
        {isProject && hasSolution(lesson.id) && (
          <details className="finished">
            <summary>See the finished, working build</summary>
            <CircuitThumb id={lesson.id} lazy={false} crop={false} />
            <p className="muted small">This is the end state of the steps below, running: the same parts, wiring and code you'll end up with. Try it yourself first, and use this when you're stuck.</p>
          </details>
        )}

        {steps.length > 0 && (
          <section className={'tasks' + (isProject ? ' steps' : '')}>
            <div className="tasks-head">
              <h3>{isProject ? 'Steps' : 'Tasks'} <span className="muted">{Math.min(done, steps.length)}/{steps.length}</span></h3>
              {hasBench && <button className="ghost small" onClick={() => setReset(r => r + 1)}>Reset circuit</button>}
            </div>
            <div className="progress-bar"><div style={{ width: `${(Math.min(done, steps.length) / steps.length) * 100}%` }} /></div>
            <ol>
              {steps.map((t, i) => (
                <li key={i} ref={el => { stepRefs.current[i] = el; }} className={i < done ? 'ok' : i === done ? 'cur' : 'later'}>
                  <span className="tick">{i < done ? <svg viewBox="0 0 16 16" width={14}><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></svg> : i + 1}</span>
                  <div className="step-body">
                    <p className="step-title">{inline(t.title)}</p>
                    {i === done && t.body.length > 0 && <Blocks blocks={t.body} />}
                    {i === done && t.code && (
                      <div className="step-code">
                        <pre className="codeblock"><code>{t.code}</code></pre>
                        <button className="small" onClick={() => setCodeSignal({ code: t.code!, n: Date.now() })}>Load this code into the editor</button>
                      </div>
                    )}
                    {i === done && (
                      <div className="step-actions">
                        {t.hint && (hint === i ? <p className="hint">{inline(t.hint)}</p> : <button className="link small" onClick={() => setHint(i)}>Show hint</button>)}
                        {!t.check && <button className="primary small" onClick={() => advanceTo(i + 1)}>Done, next step</button>}
                        {t.check && <span className="checking">The simulator checks this step automatically</span>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {lesson.quiz && lesson.quiz.length > 0 && (
          <section className="quiz">
            <h3>Check yourself</h3>
            {lesson.quiz.map((q, i) => <QuizQ key={lesson.id + i} q={q} onRight={() => setQuizOk(a => a.map((v, j) => (j === i ? true : v)))} />)}
          </section>
        )}

        {allSteps && lesson.after && steps.length > 0 && (
          <section className="debrief"><div className="why-tag">Debrief · why it worked</div><Blocks blocks={lesson.after} /></section>
        )}
        {finished && (steps.length > 0 || (lesson.quiz?.length ?? 0) > 0) && <div className="complete-banner">{isProject ? 'Project complete' : 'Lesson complete'}{next ? ' · continue when ready' : ''}</div>}

        <nav className="lesson-nav">
          {prev ? <button className="ghost" onClick={() => go('#/lesson/' + prev.id)}>← {prev.title}</button> : <span />}
          {next && <button className="primary" onClick={() => go('#/lesson/' + next.id)}>{next.title} →</button>}
        </nav>
      </article>
      <div className="lesson-stage">
        {hasBench ? (
          <Workbench key={lesson.id} initial={lesson.setup!} initialDamage={lesson.damage} initialMeter={lesson.meter} onTick={onTick} resetSignal={reset} initialCode={lesson.code} codeSignal={codeSignal} />
        ) : lesson.widget ? <div className="widget-stage"><Widget id={lesson.widget} /></div> : (
          <div className="widget-stage"><div className="widget placeholder"><p>Reading lesson: no simulator on this one.</p></div></div>
        )}
        {hasBench && lesson.preview && <div className="preview-3d"><div className="why-tag">What you're building towards</div><Widget id={lesson.preview} /></div>}
      </div>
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
          <button key={i} className={pick === i ? (i === q.answer ? 'right' : 'wrong') : ''}
            onClick={() => { setPick(i); if (i === q.answer) onRight(); }}>{o}</button>
        ))}
      </div>
      {pick !== null && <p className={'qwhy ' + (pick === q.answer ? 'right' : 'wrong')}>{pick === q.answer ? 'Correct. ' : 'Not quite. '}{inline(q.why)}</p>}
    </div>
  );
}
