// Projects: "Build something real." Every robot and circuit project in one searchable grid, with images
// rendered from the actual models. Robots whose parts haven't passed the fit and print checks sit apart in a
// Concept gallery, so nothing unchecked is presented as a build guide.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { PROJECTS } from './projects';
import type { ProjectDef } from './types';
import { CHECKED_PROJECTS } from '../content/status';
import { PROJECT_LESSONS } from '../content';
import { renderShot } from '../bench3d/shots';
import { CircuitShot } from '../bench3d/PartThumb';
import { Select } from '../ui/kit';
import { deskMat } from '../bench3d/parts3d';
import { useProgress } from '../ui/progress';
import SOL from '../content/projects/solutions.json';
import type { Part } from '../engine/parts';

const SOLUTIONS = SOL as unknown as Record<string, { parts: Part[] }>;
type Level = 'Beginner' | 'Intermediate' | 'Advanced';
interface Item { id: string; title: string; line: string; href: string; level: Level; cat: string; topics: string[]; robot?: ProjectDef; parts?: Part[]; concept: boolean; meta: string }

const short = (s: string) => s.replace(/\s*\(.*\)/, '').replace(/^Arduino /, '').replace(/^Raspberry Pi /, 'Pi ');
function items(): Item[] {
  const out: Item[] = [];
  for (const p of PROJECTS) out.push({
    id: p.id, title: p.name, line: p.tagline, href: '#/p/' + p.id, level: p.level, cat: p.category,
    topics: [Object.values(p.parts).some(x => /servo/i.test(x.name)) ? 'Servos' : 'Motors', ...p.sensors.slice(0, 1).map(short)].slice(0, 2), robot: p, concept: !CHECKED_PROJECTS.has(p.id), meta: `${p.steps.length} steps · ${p.time}`,
  });
  for (const l of PROJECT_LESSONS) {
    const parts = SOLUTIONS[l.id]?.parts ?? l.setup?.() ?? [];
    const kinds = new Set(parts.map(p => p.kind));
    out.push({
      id: l.id, title: l.title, line: l.summary, href: '#/lesson/' + l.id, level: l.level === 1 ? 'Beginner' : l.level === 2 ? 'Intermediate' : 'Advanced',
      cat: 'Circuit builds', topics: [kinds.has('uno') ? 'Arduino code' : kinds.has('ic') ? 'Logic chips' : 'No code', ...(kinds.has('servo') ? ['Servos'] : kinds.has('motor') ? ['Motors'] : kinds.has('ldr') ? ['Light sensing'] : kinds.has('button') ? ['Buttons'] : [])].slice(0, 2),
      parts, concept: false, meta: `${l.steps?.length ?? 0} steps · ${l.minutes} min`,
    });
  }
  return out;
}

function useVisible<T extends Element>() {
  const ref = useRef<T>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    if (vis || !ref.current) return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setVis(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [vis]);
  return [ref, vis] as const;
}

/** The finished robot from its own build camera direction, in the studio look. */
function RobotShot({ p }: { p: ProjectDef }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    renderShot('robotcard|' + p.id, () => {
      const b = p.build();
      try { b.run.frame({ t: 0.8, dt: 0.016, params: Object.fromEntries((b.run.controls ?? []).map(c => [c.id, c.value])) }); } catch { /* a pose is optional */ }
      for (const bp of b.asm.parts) if (bp.obj.userData.decor) bp.obj.visible = false;
      // product shot: no run-mode overlays (balance polygon, telemetry tags, HUD sprites)
      b.asm.root.traverse(o => { if (o.name === 'balanceOverlay' || o.name === 'telemetry' || (o as THREE.Sprite).isSprite) o.visible = false; });
      b.asm.root.updateMatrixWorld(true);
      const floor = deskMat(6000); floor.position.y = new THREE.Box3().setFromObject(b.asm.root).min.y;
      return [floor, b.asm.root];
    }, 560, 350, new THREE.Vector3(1, 0.62, 0.85), '#18181b', { fit: 'box', fill: 0.84 }).then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [p]);
  return url ? <img className="circuit-shot" src={url} alt="" /> : <div className="circuit-shot loading" />;
}

function Card({ x, done }: { x: Item; done: boolean }) {
  const [ref, vis] = useVisible<HTMLDivElement>();
  return (
    <a className={'card' + (done ? ' done' : '')} href={x.href}>
      <div className="card-img" ref={ref}>
        {!vis ? <div className="circuit-shot loading" /> : x.robot ? <RobotShot p={x.robot} /> : <CircuitShot id={x.id} parts={x.parts ?? []} />}
        {x.concept && <span className="card-badge" title="Complete design, but its parts haven't passed the fit and print checks">Concept</span>}
      </div>
      <div className="card-body"><h3>{x.title}{done && <span className="card-done" aria-label="done">✓</span>}</h3><p>{x.line}</p></div>
      <div className="card-foot"><b>{x.level}</b><span className="card-div" /><span className="card-topics">{x.topics.join(' · ')}</span><span className="card-go">View project <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden><path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg></span></div>
    </a>
  );
}

const LEVELS: (Level | 'All')[] = ['All', 'Beginner', 'Intermediate', 'Advanced'];
export function ProjectGrid({ initialCat }: { initialCat?: string }) {
  const all = useMemo(() => items(), []);
  const prog = useProgress();
  const [q, setQ] = useState('');
  const [lv, setLv] = useState<Level | 'All'>('All');
  const [cat, setCat] = useState(initialCat ?? 'All');
  const cats = ['All', 'Circuit builds', ...Array.from(new Set(PROJECTS.map(p => p.category)))];
  const match = (x: Item) => (lv === 'All' || x.level === lv) && (cat === 'All' || x.cat === cat) && (!q || (x.title + ' ' + x.line + ' ' + x.topics.join(' ')).toLowerCase().includes(q.toLowerCase()));
  const rank: Record<Level, number> = { Beginner: 0, Intermediate: 1, Advanced: 2 };
  const main = all.filter(x => !x.concept && match(x)).sort((a, b) => (a.robot ? 0 : 1) - (b.robot ? 0 : 1) || rank[a.level] - rank[b.level]);
  const concept = all.filter(x => x.concept && match(x));
  return (
    <div className="track">
      <header className="track-head">
        <h1>Build something real.</h1>
        <p>Projects with every part, wire and line of code, checked in the simulator. Robots are modelled down to the screws; circuits run on the same 3D bench as the lessons.</p>
      </header>
      <div className="track-tools">
        <label className="search-field"><svg viewBox="0 0 20 20" width={15} height={15} aria-hidden><circle cx={8.5} cy={8.5} r={5.5} fill="none" stroke="currentColor" strokeWidth={1.8} /><path d="M13 13l4 4" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /></svg><input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a project" aria-label="Find a project" /></label>
        <div className="pills" role="group" aria-label="Level">{LEVELS.map(l => <button key={l} className={lv === l ? 'on' : ''} aria-pressed={lv === l} onClick={() => setLv(l)}>{l}</button>)}</div>
        <Select value={cat} onChange={setCat} label="Topic" options={cats.map(c => ({ value: c, label: c === 'All' ? 'All topics' : c }))} />
      </div>
      <div className="card-grid">{main.map(x => <Card key={x.id} x={x} done={!!prog[x.id]} />)}{!main.length && <p className="muted">No checked project matches. Try another level or topic.</p>}</div>
      {concept.length > 0 && (
        <section className="concept-gallery">
          <h2>Concept gallery</h2>
          <p className="muted">Complete robot designs you can explore, run and take apart in 3D. Their printed parts haven't passed the fit and print checks yet, so treat them as ideas rather than build guides. Each one moves up to the main list once it does.</p>
          <div className="card-grid">{concept.map(x => <Card key={x.id} x={x} done={!!prog[x.id]} />)}</div>
        </section>
      )}
    </div>
  );
}
