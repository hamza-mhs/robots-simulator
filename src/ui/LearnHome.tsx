// Learn: pick a goal, then a track of project cards, then build. Card images are rendered from our own 3D
// models (the goal images by scripts/render-goals.cjs, the circuit cards live by the shared renderer).
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ALL_LESSONS, lessonById } from '../content';
import { SPECS, TOOLBOX, makePart, type Kind } from '../engine/parts';
import { CircuitShot, PartThumb } from '../bench3d/PartThumb';
import SOL from '../content/projects/solutions.json';
import type { Part } from '../engine/parts';
import { useProgress } from './progress';
import { INSIDE_KEYS, INSIDE_TITLES, isInside, type InsideKey } from '../bench3d/insideKeys';

const InsideViewer = lazy(() => import('./InsideViewer'));
import { TRACKS, TRACK_ORDER, lastLesson, trackItems, type Level, type TrackId, type TrackItem } from './tracks';

const IMG = import.meta.glob('../assets/goals/*.{jpg,webp,png}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const goalImg = (id: string) => Object.entries(IMG).find(([k]) => k.includes('/' + id + '.'))?.[1];
const SOLUTIONS = SOL as unknown as Record<string, { parts: Part[] }>;

const Arrow = () => <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden><path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>;


export function LearnHome() {
  const prog = useProgress();
  const last = lastLesson();
  const resume = useMemo(() => {
    const l = last ? lessonById(last) : undefined;
    if (l && !prog[l.id]) return l;
    return ALL_LESSONS.find(x => !prog[x.id]);
  }, [last, prog]);
  const started = Object.keys(prog).length > 0;
  return (
    <div className="home">
      <header className="home-head">
        <h1>What would you like to learn?</h1>
        <p>Build it. Understand it. Test it.</p>
      </header>
      <div className="goal-grid">
        {TRACK_ORDER.map(id => {
          const t = TRACKS[id], img = goalImg(id);
          return (
            <a key={id} className="goal" href={t.href ?? '#/learn/' + id}>
              <div className="goal-img">{img ? <img src={img} alt="" loading="lazy" /> : <div className="goal-ph" />}</div>
              <div className="goal-txt"><div><h2>{t.title}</h2><p>{t.line}</p></div><Arrow /></div>
            </a>
          );
        })}
      </div>
      {resume && (
        <a className="resume" href={'#/lesson/' + resume.id}>
          <div className="resume-img">{resume.setup ? <CircuitShot id={resume.id} parts={resume.setup()} w={320} h={180} /> : <div className="goal-ph" />}</div>
          <div className="resume-txt"><span className="eyebrow">{started ? 'Continue' : 'Start here'}</span><b>{resume.title}</b></div>
          <span className="resume-btn">{started ? 'Resume lesson' : 'Start'} <Arrow /></span>
        </a>
      )}
    </div>
  );
}

const LEVELS: (Level | 'All')[] = ['All', 'Beginner', 'Intermediate', 'Advanced'];

function useVisible<T extends Element>() {
  const ref = useRef<T>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    if (vis || !ref.current) return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setVis(true); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [vis]);
  return [ref, vis] as const;
}

function CardImage({ item, track }: { item: TrackItem; track: TrackId }) {
  const [ref, vis] = useVisible<HTMLDivElement>();
  const parts = item.lesson ? SOLUTIONS[item.id]?.parts ?? item.lesson.setup?.() : undefined;
  const img = goalImg(track);
  return (
    <div className="card-img" ref={ref}>
      {parts && parts.length > 0 ? (vis ? <CircuitShot id={item.id} parts={parts} /> : <div className="circuit-shot loading" />)
        : <div className="card-ph">{img && <img src={img} alt="" loading="lazy" />}<span>{item.kind === 'lab' ? 'Guided lab' : 'Concept'}</span></div>}
    </div>
  );
}

export function TrackPage({ id }: { id: TrackId }) {
  const t = TRACKS[id];
  const prog = useProgress();
  const [lv, setLv] = useState<Level | 'All'>('All');
  const [q, setQ] = useState('');
  const all = useMemo(() => trackItems(id), [id]);
  const list = all.filter(x => (lv === 'All' || x.level === lv) && (!q || (x.title + ' ' + x.summary).toLowerCase().includes(q.toLowerCase())));
  if (id === 'components') return <ComponentsPage />;
  return (
    <div className="track">
      <nav className="ls-crumbs" aria-label="Breadcrumb"><a href="#/learn">Learn</a><span>/</span><b>{t.title}</b></nav>
      <header className="track-head">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
      </header>
      <div className="track-tools">
        <label className="search-field"><svg viewBox="0 0 20 20" width={15} height={15} aria-hidden><circle cx={8.5} cy={8.5} r={5.5} fill="none" stroke="currentColor" strokeWidth={1.8} /><path d="M13 13l4 4" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /></svg><input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a project" aria-label="Find a project" /></label>
        <div className="pills" role="group" aria-label="Level">
          {LEVELS.filter(l => l === 'All' || all.some(x => x.level === l)).map(l => <button key={l} className={lv === l ? 'on' : ''} aria-pressed={lv === l} onClick={() => setLv(l)}>{l === 'All' ? 'All' : l}<span>{l === 'All' ? all.length : all.filter(x => x.level === l).length}</span></button>)}
        </div>
      </div>
      <div className="card-grid">
        {list.map(x => (
          <a key={x.id} className={'card' + (prog[x.id] ? ' done' : '')} href={x.href}>
            <CardImage item={x} track={id} />
            <div className="card-body">
              <h3>{x.title}{prog[x.id] && <span className="card-done" aria-label="done">✓</span>}</h3>
              <p>{x.summary}</p>
            </div>
            <div className="card-foot">
              <b>{x.level}</b><span className="card-div" />
              <span className="card-topics">{x.topics.join(' · ')}</span>
              <span className="card-go">{x.kind === 'project' ? 'View project' : 'Open'} <Arrow /></span>
            </div>
          </a>
        ))}
        {!list.length && <p className="muted">Nothing matches that filter.</p>}
      </div>
    </div>
  );
}

function ComponentsPage() {
  const t = TRACKS.components;
  const [open, setOpen] = useState<Kind | null>(null);
  const [inside, setInside] = useState<InsideKey>('led');
  const insideRef = useRef<HTMLElement>(null);
  const kinds = TOOLBOX.filter(k => k !== 'uno' && k !== 'battery');
  return (
    <div className="track">
      <nav className="ls-crumbs" aria-label="Breadcrumb"><a href="#/learn">Learn</a><span>/</span><b>{t.title}</b></nav>
      <header className="track-head"><h1>{t.title}</h1><p>{t.intro}</p></header>
      <section className="inside-wrap" ref={insideRef} aria-label="Look inside a component">
        <div className="inside-head">
          <h2>Look inside</h2>
          <div className="pills" role="group" aria-label="Component">
            {INSIDE_KEYS.map(k => <button key={k} className={inside === k ? 'on' : ''} aria-pressed={inside === k} onClick={() => setInside(k)}>{INSIDE_TITLES[k]}</button>)}
          </div>
        </div>
        <Suspense fallback={<div className="inside inside-loading">Loading the 3D model…</div>}><InsideViewer key={inside} kind={inside} /></Suspense>
      </section>
      <h2 className="comp-h">Every part in the kit</h2>
      <div className="comp-grid">
        {kinds.map(k => {
          const s = SPECS[k];
          const p = makePart(k, Array.from({ length: s.pins }, () => 'c:10'));
          return (
            <button key={k} className={'comp' + (open === k ? ' on' : '')} aria-expanded={open === k} onClick={() => { setOpen(open === k ? null : k); if (open !== k && isInside(k)) setInside(k); }}>
              <PartThumb part={p} size={120} />
              <b>{s.name}</b>
              <span className="muted small">{s.blurb}</span>
              {open === k && s.polarity && <span className="comp-pol"><b>Telling the legs apart</b>{s.polarity}</span>}
              {open === k && isInside(k) && <span className="comp-look">Its insides are in the 3D view above.</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
