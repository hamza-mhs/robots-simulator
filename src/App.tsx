import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
const ProjectPage = lazy(() => import('./studio/ProjectPage').then(m => ({ default: m.ProjectPage })));
const ProjectGrid = lazy(() => import('./studio/ProjectGrid').then(m => ({ default: m.ProjectGrid })));
import { Modal, TipProvider } from './ui/kit';
import { ALL_LESSONS, PROJECT_LESSONS, SEARCH_INDEX, STAGES, lessonById } from './content';
import LessonView from './ui/LessonView';
import { resetProgress, useProgress } from './ui/progress';
import Widget from './widgets';
const RemotePage = lazy(() => import('./studio/RemotePage'));
const LogicLab = lazy(() => import('./logic/LogicLab'));
import { BuildHub, Library } from './ui/Destinations';
import { authConfigured } from './config/flags';
import { LAB_INDEX } from './labs/index';
const MePage = lazy(() => import('./ui/MePage'));
const SandboxPage = lazy(() => import('./workspace/SandboxPage'));
const LedResistorLab = lazy(() => import('./lab/LedResistorLab'));
const GuidedLab = lazy(() => import('./labs/GuidedLab'));
const HardwarePage = lazy(() => import('./hardware/HardwarePage'));
const HardwareJoin = lazy(() => import('./hardware/HardwareJoin'));
const PcbPage = lazy(() => import('./pcb/PcbPage'));
const RenderGoal = lazy(() => import('./ui/RenderGoal'));
const LearnHome = lazy(() => import('./ui/LearnHome').then(m => ({ default: m.LearnHome })));
const TrackPage = lazy(() => import('./ui/LearnHome').then(m => ({ default: m.TrackPage })));
import { TRACKS, type TrackId } from './ui/tracks';

/** Four destinations. Older routes (#/build, #/circuits, #/course…) still work and light up their parent. */
type Dest = 'learn' | 'projects' | 'parts' | 'me';
const DESTS: { k: Dest; href: string; label: string; icon: string }[] = [
  { k: 'learn', href: '#/learn', label: 'Learn', icon: 'M4 6l8-3 8 3-8 3zM7 8v5c0 1.5 2.5 3 5 3s5-1.5 5-3V8' },
  { k: 'projects', href: '#/projects', label: 'Projects', icon: 'M6 9h12v9H6zM9 9V6h6v3M9 13h.01M15 13h.01M10 16h4' },
  { k: 'parts', href: '#/library', label: 'Library', icon: 'M5 4h4v16H5zM10 4h4v16h-4zM15.5 4.5l3.5 1-4 15-3.5-1' },
  { k: 'me', href: '#/me', label: 'My workspace', icon: 'M12 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM5 20c0-3.5 3-6 7-6s7 2.5 7 6' },
];
function destOf(route: string, arg: string | undefined, lessonKind?: string): Dest {
  if (route === 'lesson') return lessonKind === 'project' ? 'projects' : 'learn';
  if (route === 'projects' || route === 'circuits' || route === 'p' || (route === 'build' && arg)) return 'projects';
  if (route === 'build' || route === 'sandbox' || route === 'logic' || route === 'physics' || route === 'hardware' || route === 'pcb' || route === 'parts' || route === 'library') return 'parts';
  if (route === 'me') return 'me';
  return 'learn';
}
const NavIcon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden><path d={d} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></svg>;

const useHash = () => {
  const [h, setH] = useState(() => window.location.hash || '#/learn');
  useEffect(() => {
    const f = () => { setH(window.location.hash || '#/learn'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h;
};
const go = (h: string) => { window.location.hash = h; };
const LEVELS = ['', 'Small', 'Medium', 'Robot subsystem'];

export default function App() {
  const hash = useHash();
  const [, route, arg] = hash.split('/');
  const lesson = route === 'lesson' ? lessonById(arg) : undefined;
  const [search, setSearch] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(s => !s); }
      if (e.key === 'Escape') { setSearch(false); setDrawer(false); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => setDrawer(false), [hash]);
  // finish a Google sign-in return (?code=…) or restore a session; no-op when accounts are off
  useEffect(() => { if (authConfigured()) void import('./account/auth').then(m => m.initAuth()); }, []);
  const active = destOf(route, arg, lesson?.kind);
  if (route === 'remote') return <Suspense fallback={null}><RemotePage /></Suspense>;
  if (route === 'render' && arg) return <Suspense fallback={null}><RenderGoal goal={arg} /></Suspense>;
  return (
    <TipProvider>
    <div className="app">
      {/* keyboard users: jump past the header (a button, because a #fragment link would change the hash route) */}
      <button className="skip-link" onClick={() => { const m = document.getElementById('main'); m?.focus(); }}>Skip to content</button>
      <header className="top">
        <div className="top-left">
          {lesson && <button className="ghost drawer-btn" onClick={() => setDrawer(d => !d)} aria-label="Contents">
            <svg viewBox="0 0 20 20" width={18} height={18}><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /></svg>
          </button>}
          <a className="brand" href="#/learn">
            <svg viewBox="0 0 32 32" width={26} height={26}><rect x={3} y={3} width={26} height={26} rx={7} fill="var(--accent)" /><path d="M9 16h4l2-5 3 10 2-5h3" fill="none" stroke="#14171b" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>CircuitLab</span>
          </a>
        </div>
        <nav className="top-nav" aria-label="Main">
          {DESTS.map(d => <a key={d.k} href={d.href} className={active === d.k ? 'on' : ''} aria-current={active === d.k ? 'page' : undefined}>{d.label}</a>)}
        </nav>
        <button className="search-btn" onClick={() => setSearch(true)}>
          <svg viewBox="0 0 20 20" width={15} height={15}><circle cx={8.5} cy={8.5} r={5.5} fill="none" stroke="currentColor" strokeWidth={1.8} /><path d="M13 13l4 4" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /></svg>
          <span>Search</span><kbd>Ctrl K</kbd>
        </button>
      </header>
      <main id="main" tabIndex={-1}>
        {lesson ? <LessonView key={lesson.id} lesson={lesson} go={go} />
          : route === 'sandbox' ? <Suspense fallback={null}><SandboxPage /></Suspense>
          : route === 'projects' ? <Suspense fallback={<div className="page-head"><p className="muted">Loading robots…</p></div>}><ProjectGrid /></Suspense>
          : route === 'circuits' ? <Suspense fallback={null}><ProjectGrid initialCat="Circuit builds" /></Suspense>
          : route === 'parts' || route === 'library' ? <Library tab={arg} />
          : route === 'me' ? <Suspense fallback={null}><MePage /></Suspense>
          : route === 'lab' ? <Suspense fallback={<div className="page-head"><p className="muted">Loading the lab…</p></div>}>{arg && arg !== 'led-resistor' ? <GuidedLab id={arg} /> : <LedResistorLab />}</Suspense>
          : route === 'build' && !arg ? <BuildHub />
          : route === 'logic' ? <Suspense fallback={<div className="page-head"><p className="muted">Loading the logic lab…</p></div>}><LogicLab id={arg} /></Suspense>
          : route === 'hardware' ? <Suspense fallback={null}>{arg === 'join' ? <HardwareJoin code={hash.split('/')[3]} /> : <HardwarePage />}</Suspense>
          : route === 'pcb' ? <Suspense fallback={<div className="page-head"><p className="muted">Loading the board editor…</p></div>}><PcbPage /></Suspense>
          : route === 'physics' ? <PhysicsPage />
          : route === 'course' ? <Learn />
          : route === 'learn' && arg && arg in TRACKS ? <Suspense fallback={null}><TrackPage key={arg} id={arg as TrackId} /></Suspense>
          : route === 'p' || route === 'build' ? <Suspense fallback={<div className="page-head"><p className="muted">Loading the 3D robot…</p></div>}><ProjectPage id={arg} /></Suspense>
          : <Suspense fallback={null}><LearnHome /></Suspense>}
      </main>
      <nav className="tabbar" aria-label="Main">
        {DESTS.map(d => <a key={d.k} href={d.href} className={active === d.k ? 'on' : ''} aria-current={active === d.k ? 'page' : undefined}><NavIcon d={d.icon} /><span>{d.k === 'me' ? 'My work' : d.label}</span></a>)}
      </nav>
      {drawer && lesson && <Drawer current={lesson.id} isProject={lesson.kind === 'project'} onClose={() => setDrawer(false)} />}
      <Search open={search} onClose={() => setSearch(false)} />
    </div>
    </TipProvider>
  );
}

function Drawer({ current, isProject, onClose }: { current: string; isProject: boolean; onClose: () => void }) {
  const prog = useProgress();
  return (
    <div className="overlay" onClick={onClose}>
      <aside className="drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-head"><b>{isProject ? 'Projects' : 'Course contents'}</b><button className="ghost small" onClick={onClose}>Close</button></div>
        {isProject ? [1, 2, 3].map(lv => (
          <div key={lv} className="drawer-group">
            <div className="drawer-stage">{LEVELS[lv]} projects</div>
            {PROJECT_LESSONS.filter(p => p.level === lv).map(p => (
              <a key={p.id} href={'#/lesson/' + p.id} className={(p.id === current ? 'cur ' : '') + (prog[p.id] ? 'done' : '')}><span className="dd" />{p.title}</a>
            ))}
          </div>
        )) : STAGES.map(s => (
          <div key={s.id} className="drawer-group">
            <div className="drawer-stage" style={{ color: s.color }}>{s.n}. {s.title}</div>
            {s.lessons.map(l => <a key={l.id} href={'#/lesson/' + l.id} className={(l.id === current ? 'cur ' : '') + (prog[l.id] ? 'done' : '')}><span className={'dd ' + l.kind} />{l.title}</a>)}
          </div>
        ))}
      </aside>
    </div>
  );
}

function Search({ open: shown, onClose }: { open: boolean; onClose: () => void }) {
  return <Modal open={shown} onOpenChange={o => { if (!o) onClose(); }} title="Search lessons and projects" className="palette">{shown && <SearchBody onClose={onClose} />}</Modal>;
}
function SearchBody({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => inp.current?.focus(), []);
  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return SEARCH_INDEX.filter(r => r.kind === 'project').slice(0, 8);
    return SEARCH_INDEX.filter(r => words.every(w => r.text.includes(w))).slice(0, 12);
  }, [q]);
  const open = (id: string) => { go(id.startsWith('build:') ? '#/p/' + id.slice(6) : '#/lesson/' + id); onClose(); };
  return (
    <>
        <input ref={inp} value={q} role="combobox" aria-expanded aria-controls="search-results" aria-activedescendant={results[i] ? 'sr-' + i : undefined} aria-label="Search lessons and projects" placeholder="Search lessons and projects: transistor, servo, XOR, PWM…" onChange={e => { setQ(e.target.value); setI(0); }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(results.length - 1, x + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
            if (e.key === 'Enter' && results[i]) open(results[i].id);
          }} />
        <ul id="search-results" role="listbox" aria-label="Results">
          {results.map((r, k) => (
            <li key={r.id} id={'sr-' + k} role="option" aria-selected={k === i} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => open(r.id)}>
              <span className={'dd ' + r.kind} /><b>{r.title}</b><small>{r.sub}</small>
            </li>
          ))}
          {!results.length && <li className="muted" role="presentation">No matches.</li>}
        </ul>
    </>
  );
}

function Ring({ pct, color }: { pct: number; color: string }) {
  const r = 17, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 40 40" width={40} height={40} className="ring">
      <circle cx={20} cy={20} r={r} className="ring-bg" />
      <circle cx={20} cy={20} r={r} stroke={color} strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 20 20)" className="ring-fg" />
    </svg>
  );
}

function Learn() {
  const prog = useProgress();
  const nextUp = ALL_LESSONS.find(l => !prog[l.id]);
  const total = ALL_LESSONS.length, doneN = ALL_LESSONS.filter(l => prog[l.id]).length;
  const projDone = PROJECT_LESSONS.filter(p => prog[p.id]).length;
  const [open, setOpen] = useState<string | null>(() => nextUp?.stage.id ?? 's1');
  return (
    <div className="learn">
      <section className="hero">
        <div>
          <h1>From your first LED to a walking hexapod.</h1>
          <p>Learn in order on the left, build on the right. Every lesson runs in a real circuit simulator: components behave and fail like the real parts, Arduino code really runs, and a physics engine decides whether your robot stands. You'll learn <em>why</em>, not only how.</p>
          <div className="hero-cta">
            {nextUp && <button className="primary big" onClick={() => go('#/lesson/' + nextUp.id)}>{doneN ? 'Continue' : 'Start'}: {nextUp.title}</button>}
            <button className="ghost big" onClick={() => go('#/projects')}>Browse {PROJECT_LESSONS.length} projects</button>
          </div>
        </div>
        <div className="hero-stats">
          <div><b>{doneN}<small>/{total}</small></b><span>lessons done</span></div>
          <div><b>{projDone}<small>/{PROJECT_LESSONS.length}</small></b><span>projects built</span></div>
          <div><b>{ALL_LESSONS.filter(l => l.kind !== 'concept').length}</b><span>hands-on builds &amp; fault labs</span></div>
        </div>
      </section>
      <section className="howto">
        <div><b>1</b><span><strong>Learn</strong>: stages in order, each lesson ends with checked tasks.</span></div>
        <div><b>2</b><span><strong>Projects</strong>: step-by-step builds, small to complex, using what you learned.</span></div>
        <div><b>3</b><span><strong>Build</strong>: sandbox, logic and physics labs. Free experimentation, no tasks.</span></div>
      </section>
      <section className="path">
        {STAGES.map(s => {
          const d = s.lessons.filter(l => prog[l.id]).length;
          const isOpen = open === s.id;
          return (
            <div key={s.id} className={'stage' + (isOpen ? ' open' : '')} style={{ '--c': s.color } as React.CSSProperties}>
              <button className="stage-head" onClick={() => setOpen(isOpen ? null : s.id)}>
                <span className="stage-n">{s.n}</span>
                <div className="stage-title"><h2>{s.title}</h2><p>{s.tagline}</p></div>
                <span className="stage-count">{d}/{s.lessons.length}</span>
                <Ring pct={d / s.lessons.length} color={s.color} />
              </button>
              {isOpen && (
                <div className="stage-body">
                  <ol className="lesson-list">
                    {s.lessons.map(l => (
                      <li key={l.id} className={prog[l.id] ? 'done' : ''}>
                        <button onClick={() => go('#/lesson/' + l.id)}>
                          <span className={'dot ' + l.kind} />
                          <span className="lt">{l.title}</span>
                          <span className="ls">{l.summary}</span>
                          <span className="lm">{l.kind === 'build' ? 'build' : l.kind === 'fault' ? 'fault lab' : 'concept'} · {l.minutes}m</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                  <div className="stage-side">
                    {s.tools?.map(t => (
                      <a key={t.href} className="coming lab-link" href={t.href}>
                        <span className="why-tag">{t.what} · {t.minutes} min</span>
                        <b>{t.title}</b>
                      </a>
                    ))}
                    {LAB_INDEX.filter(l => l.stageLink === s.id).map(l => (
                      <a key={l.id} className="coming lab-link" href={'#/lab/' + l.id}>
                        <span className="why-tag">Guided lab · {l.minutes} min{prog[l.id] ? ' · done' : ''}</span>
                        <b>{l.title}</b>
                      </a>
                    ))}
                    {(() => {
                      const rel = PROJECT_LESSONS.filter(p => relatedStage(p.id) === s.id).slice(0, 6);
                      return rel.length > 0 && (
                        <div className="coming">
                          <span className="why-tag">Projects for this stage</span>
                          <ul>{rel.map(p => <li key={p.id}><a href={'#/lesson/' + p.id}>{p.title}</a></li>)}</ul>
                        </div>
                      );
                    })()}
                    {s.next && (
                      <div className="coming">
                        <span className="why-tag">Coming later</span>
                        <ul>{s.next.map(n => <li key={n}>{n}</li>)}</ul>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <footer className="foot">
        <span>Progress is saved in this browser. <a href="#/learn">Back to the goals</a></span>
        <button className="link small" onClick={() => { if (confirm('Reset all lesson progress?')) resetProgress(); }}>Reset progress</button>
      </footer>
    </div>
  );
}

const PROJECT_STAGE: Record<string, string> = {
  'p-staircase': 'sL', 'p-full-adder': 'sL',
  'p-traffic': 's3', 'p-morse': 's3', 'p-nightlight': 's3', 'p-reaction': 's3', 'p-binary': 's3', 'p-battery': 's3', 'p-crossing': 's3', 'p-parking': 's3', 'p-tripwire': 's3',
  'p-knob-servo': 's4', 'p-dice': 's3', 'p-servo-gauge': 's4', 'p-combo-lock': 's4', 'p-thermostat': 's4', 'p-tracker': 's4', 'p-motor-ctrl': 's4', 'p-rover': 's4', 'p-teach-arm': 's4',
  'p-ik-arm': 's6', 'p-hex-leg': 's6', 'p-hex-physics': 's6',
};
const relatedStage = (id: string) => PROJECT_STAGE[id];


function PhysicsPage() {
  return (
    <div className="physics-page">
      <div className="page-head">
        <h1>Physics lab</h1>
        <p>An 18-servo hexapod in a real rigid-body physics engine (Rapier). Gravity, friction and each servo's stall torque decide whether it stands, sags or falls. Try a heavy battery on weak servos, splayed legs, or a tall stance. The guided version is the project <a href="#/lesson/p-hex-physics">Hexapod in physics</a>.</p>
      </div>
      <div className="physics-wrap"><Widget id="physics-hexapod" /></div>
    </div>
  );
}


