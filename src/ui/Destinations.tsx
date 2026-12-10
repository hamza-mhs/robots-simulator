// Top-level destinations added by the Phase 1 shell (spec 02): Build hub and Library.
// My workspace lives in ./MePage.tsx.
import { lazy, Suspense, useMemo, useState } from 'react';
import { GLOSSARY, GROUPS, type GlossaryGroup } from '../content/glossary';
import { SPECS, TOOLBOX } from '../engine/parts';
import Symbol from '../workbench/Symbol';
import { LAB_INDEX } from '../labs/index';
import { useProgress } from './progress';
const Catalog = lazy(() => import('./Catalog'));
const HardwareGallery = lazy(() => import('./HardwareGallery'));

const LAB_GROUPS: [string, string][] = [['s1', 'Electricity'], ['s2', 'Components'], ['s3', 'Microcontrollers'], ['s4', 'Motors and control'], ['s6', 'Robots']];

const TOOLS: { href: string; title: string; blurb: string; tag: string; art: string }[] = [
  { href: '#/sandbox', title: 'Circuit sandbox', tag: 'Free build', blurb: 'Breadboard, parts and an Arduino Uno that runs your code. Break things on purpose; the log explains what happened.', art: 'M6 10h28M6 18h28M6 26h28M12 6v26M28 6v26' },
  { href: '#/logic', title: 'Logic lab', tag: '35 challenges', blurb: 'Gates to adders to flip-flops. Every challenge is checked against its full truth table.', art: 'M8 10h10a8 8 0 010 16H8zM26 18h8M2 14h6M2 22h6' },
  { href: '#/physics', title: 'Physics lab', tag: 'Rigid-body sim', blurb: 'An 18-servo hexapod in a physics engine. Change the battery, the servos or the stance and see whether it stands.', art: 'M20 14l-10 6 2 10M20 14l10 6-2 10M20 14V6' },
  { href: '#/pcb', title: 'Circuit board', tag: 'PCB lesson', blurb: 'Turn the breadboard LED circuit into a two-layer board: exact footprints, routing, rule checks, 3D, and KiCad and Gerber files.', art: 'M6 8h28v24H6zM12 14h4v4h-4zM24 22h4v4h-4zM16 16h6v8h2M12 28h16' },
  { href: '#/hardware', title: 'Real hardware', tag: 'Web Serial', blurb: 'Plug in an Arduino Uno, read its light sensor next to the simulation, and drive an LED and a servo once you arm it.', art: 'M10 12h20v16H10zM15 12V7h10v5M14 28v5M26 28v5M16 18h3M21 18h3' },
  { href: '#/circuits', title: 'Circuit projects', tag: '23 builds', blurb: 'Step-by-step breadboard projects, from a traffic light to a hexapod leg.', art: 'M8 8h24v24H8zM14 14h12v12H14z' },
];

export function BuildHub({ embedded = false }: { embedded?: boolean }) {
  const prog = useProgress();
  const done = LAB_INDEX.filter(l => prog[l.id]).length;
  return (
    <div className="hub">
      {!embedded && <div className="page-head">
        <h1>Labs and workspaces</h1>
        <p>Guided labs to learn a single idea well, and open spaces to make anything.</p>
      </div>}
      <section className="hub-labs" aria-labelledby="labs-h">
        <div className="hub-labs-head"><h2 id="labs-h">Guided labs</h2><span className="muted small">{done} of {LAB_INDEX.length} done · predict, test, explain, then prove it</span></div>
        {LAB_GROUPS.map(([sid, name]) => (
          <div key={sid} className="hub-lab-group">
            <h3>{name}</h3>
            <ul>
              {LAB_INDEX.filter(l => l.stageLink === sid).map(l => (
                <li key={l.id}><a href={'#/lab/' + l.id} className={prog[l.id] ? 'done' : ''}>
                  <span className="hub-lab-tick" aria-hidden>{prog[l.id] ? '✓' : ''}</span>
                  <span><b>{l.title}</b><small>{l.blurb}</small></span>
                  <span className="hub-lab-min">{l.minutes} min{prog[l.id] ? <span className="sr-only">, done</span> : ''}</span>
                </a></li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <h2 className="hub-sub">Free building</h2>
      <div className="hub-grid">
        {TOOLS.map(t => (
          <a key={t.href} className="hub-card" href={t.href}>
            <svg viewBox="0 0 40 40" width={40} height={40} aria-hidden><path d={t.art} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>
            <div><h3>{t.title}</h3><span className="hub-tag">{t.tag}</span><p>{t.blurb}</p></div>
          </a>
        ))}
      </div>
    </div>
  );
}

type LibTab = 'tools' | 'parts' | 'terms' | 'hardware' | 'catalog';

export function Library({ tab: initial }: { tab?: string }) {
  const [tab, setTab] = useState<LibTab>(initial === 'terms' ? 'terms' : initial === 'catalog' ? 'catalog' : initial === 'parts' ? 'parts' : initial === 'hardware' ? 'hardware' : 'tools');
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<GlossaryGroup | 'All'>('All');
  const [open, setOpen] = useState<string | null>(null);
  const terms = useMemo(() => {
    const w = q.trim().toLowerCase();
    return GLOSSARY.filter(t => (group === 'All' || t.group === group) && (!w || (t.term + ' ' + t.short).toLowerCase().includes(w)));
  }, [q, group]);
  const parts = useMemo(() => {
    const w = q.trim().toLowerCase();
    return TOOLBOX.filter(k => !w || (SPECS[k].name + ' ' + SPECS[k].blurb).toLowerCase().includes(w));
  }, [q]);
  const pick = (t: LibTab) => { setTab(t); setQ(''); history.replaceState(null, '', '#/library/' + t); };
  return (
    <div className="parts-page">
      <div className="page-head">
        <h1>Library</h1>
        <p>{tab === 'tools' ? 'Guided labs that teach one idea well, and open workspaces where you can build anything.' : tab === 'parts' ? 'Every component in the simulator: its symbol, what it does and how to tell its legs apart.' : tab === 'hardware' ? 'Screws, nuts, standoffs, inserts and bearings, drawn to their standard sizes.' : tab === 'terms' ? 'Words you will meet going from a breadboard to a real circuit board. Tap a term for more.' : 'Everything you can learn here, with how well it is backed: model, automated checks, and review.'}</p>
      </div>
      <div className="lib-bar">
        <div className="seg" role="tablist" aria-label="Library section">
          <button role="tab" aria-selected={tab === 'tools'} className={tab === 'tools' ? 'on' : ''} onClick={() => pick('tools')}>Labs and workspaces</button>
          <button role="tab" aria-selected={tab === 'parts'} className={tab === 'parts' ? 'on' : ''} onClick={() => pick('parts')}>Parts <span className="muted">{TOOLBOX.length}</span></button>
          <button role="tab" aria-selected={tab === 'terms'} className={tab === 'terms' ? 'on' : ''} onClick={() => pick('terms')}>Terms <span className="muted">{GLOSSARY.length}</span></button>
          <button role="tab" aria-selected={tab === 'hardware'} className={tab === 'hardware' ? 'on' : ''} onClick={() => pick('hardware')}>Hardware</button>
          <button role="tab" aria-selected={tab === 'catalog'} className={tab === 'catalog' ? 'on' : ''} onClick={() => pick('catalog')}>Catalog</button>
        </div>
        {(tab === 'parts' || tab === 'terms') && <input className="lib-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={tab === 'parts' ? 'Find a part' : 'Find a term: via, PWM, footprint…'} aria-label="Filter" />}
      </div>
      {tab === 'terms' && (
        <div className="lib-groups">
          {(['All', ...GROUPS] as const).map(g => <button key={g} className={'chip-btn' + (group === g ? ' on' : '')} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
      )}
      {tab === 'tools' ? <BuildHub embedded /> : tab === 'hardware' ? <Suspense fallback={<p className="muted" style={{ padding: '0 24px' }}>Loading…</p>}><HardwareGallery /></Suspense> : tab === 'catalog' ? <Suspense fallback={<p className="muted" style={{ padding: '0 24px' }}>Loading…</p>}><Catalog /></Suspense> : tab === 'parts' ? (
        <div className="parts-grid">
          {parts.map(k => {
            const s = SPECS[k];
            return (
              <div key={k} className="part-card">
                <div className="pc-sym"><Symbol kind={k} size={52} /></div>
                <div>
                  <h3>{s.name}</h3>
                  <p>{s.blurb}</p>
                  {s.polarity && <p className="polarity">{s.polarity}</p>}
                  {s.pinNames.length > 0 && <p className="muted small">Legs: {s.pinNames.join(' · ')}</p>}
                </div>
              </div>
            );
          })}
          {!parts.length && <p className="muted">No parts match.</p>}
        </div>
      ) : (
        <dl className="terms">
          {terms.map(t => {
            const isOpen = open === t.term, expandable = !!(t.more || t.see);
            return (
              <div key={t.term} className={'term' + (isOpen ? ' open' : '')}>
                <dt>
                  {expandable
                    ? <button className="term-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.term)}><b>{t.term}</b><span className="term-g">{t.group}</span><span className="term-chev" aria-hidden>›</span></button>
                    : <span className="term-btn static"><b>{t.term}</b><span className="term-g">{t.group}</span></span>}
                </dt>
                <dd>
                  <p>{t.short}</p>
                  {isOpen && t.more && <p className="term-more">{t.more}</p>}
                  {isOpen && t.see && <a className="term-see" href={t.see.href}>{t.see.label} →</a>}
                </dd>
              </div>
            );
          })}
          {!terms.length && <p className="muted">No terms match.</p>}
        </dl>
      )}
    </div>
  );
}

/** Projects is one destination with two shelves: 3D robots and breadboard circuit projects. */
export function ProjectsSwitch({ on }: { on: 'robots' | 'circuits' }) {
  return (
    <nav className="seg proj-switch" aria-label="Project type">
      <a href="#/projects" className={on === 'robots' ? 'on' : ''} aria-current={on === 'robots' ? 'page' : undefined}>3D robots</a>
      <a href="#/circuits" className={on === 'circuits' ? 'on' : ''} aria-current={on === 'circuits' ? 'page' : undefined}>Circuit projects</a>
    </nav>
  );
}
