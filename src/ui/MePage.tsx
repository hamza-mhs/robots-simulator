// My workspace (#/me): progress with its evidence, saved circuits, and your data.
import { useCallback, useEffect, useState } from 'react';
import { ALL_LESSONS, PROJECT_LESSONS, lessonById } from '../content';
import { LAB_INDEX } from '../labs/index';
import { deleteAllDocs, deleteDoc, listDocs, loadIntoSandbox, renameDoc, type WorkspaceDoc } from '../workspace/drafts';
import { getProgress, resetProgress, useProgress, useProgressV2, type LessonProgress } from './progress';
import AccountPanel from '../account/AccountPanel';

const labOf = (id: string) => LAB_INDEX.find(l => l.id === id);
const titleOf = (id: string) => labOf(id)?.title ?? lessonById(id)?.title ?? id;
const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return new Date(t).toLocaleDateString();
};
const KIND_LABEL: Record<string, string> = { prediction: 'Prediction', experiment: 'Experiment', challenge: 'Challenge', fault: 'Fault', transfer: 'Transfer', explanation: 'Explanation', checks: 'Checks' };

export default function MePage() {
  const prog = useProgress();
  const p2 = useProgressV2();
  const done = ALL_LESSONS.filter(l => prog[l.id]);
  const next = ALL_LESSONS.find(l => !prog[l.id]);
  const built = PROJECT_LESSONS.filter(p => prog[p.id]).length;
  const legacy = Object.values(p2.lessons).filter(l => l.source === 'legacy-v1').length;
  const withEvidence = Object.entries(p2.lessons).filter(([, l]) => l.evidence.length > 0)
    .sort((a, b) => last(b[1]) - last(a[1])).slice(0, 5);

  const [docs, setDocs] = useState<WorkspaceDoc[] | null>(null);
  const [dbErr, setDbErr] = useState<string | null>(null);
  const refresh = useCallback(() => { listDocs().then(setDocs, e => { setDbErr((e as Error).message); setDocs([]); }); }, []);
  useEffect(() => { refresh(); const f = () => { if (document.visibilityState === 'visible') refresh(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [refresh]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const exportAll = async () => {
    let labState: unknown = null;
    try { labState = JSON.parse(localStorage.getItem('circuitlab-lab-led-resistor-v1') || 'null'); } catch { /* ignore */ }
    const blob = new Blob([JSON.stringify({ app: 'CircuitLab', exportedAt: new Date().toISOString(), progress: getProgress(), circuits: await listDocs().catch(() => []), labs: { 'led-resistor': labState } }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'circuitlab-my-data.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const wipe = async () => {
    if (!confirm('Delete all progress and saved circuits stored in this browser? This can\'t be undone. Export first if you want a copy.')) return;
    resetProgress();
    await deleteAllDocs().catch(() => undefined);
    try { localStorage.removeItem('circuitlab-lab-led-resistor-v1'); } catch { /* ignore */ }
    refresh();
  };

  return (
    <div className="me">
      <div className="page-head">
        <h1>My workspace</h1>
        <p>Your progress and saved work, stored in this browser.</p>
      </div>
      <section className="me-stats">
        <div><b>{done.length}<small>/{ALL_LESSONS.length}</small></b><span>lessons</span></div>
        <div><b>{built}<small>/{PROJECT_LESSONS.length}</small></b><span>projects</span></div>
        <div><b>{docs?.length ?? '–'}</b><span>saved circuits</span></div>
        {next && <a className="me-next" href={'#/lesson/' + next.id}><span>Next up</span><b>{next.title}</b></a>}
      </section>

      <section className="me-sec">
        <div className="me-sec-head"><h2>My circuits</h2><a className="btn ghost" href="#/sandbox">Open sandbox</a></div>
        {dbErr && <p className="lab-fb bad">{dbErr}</p>}
        {docs && docs.length === 0 && !dbErr && <p className="me-empty">Nothing saved yet. Build something in the <a href="#/sandbox">sandbox</a> and press <b>Save to workspace</b>.</p>}
        {docs && docs.length > 0 && (
          <ul className="me-docs">
            {docs.map(d => (
              <li key={d.id}>
                {editing === d.id ? (
                  <form className="ws-name" onSubmit={async e => { e.preventDefault(); await renameDoc(d.id, draftTitle); setEditing(null); refresh(); }}>
                    <label htmlFor={'rn-' + d.id} className="sr-only">New name</label>
                    <input id={'rn-' + d.id} autoFocus value={draftTitle} maxLength={80} onChange={e => setDraftTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setEditing(null); }} />
                    <button className="primary" type="submit">Rename</button>
                  </form>
                ) : (
                  <>
                    <div className="me-doc-main">
                      <b>{d.title}</b>
                      <span className="muted small">{d.data.parts.length} parts · version {d.revision} · {ago(d.updatedAt)}{d.conflictOf ? ' · saved separately after a conflict' : ''}</span>
                    </div>
                    <div className="me-doc-act">
                      <button className="primary" onClick={() => { loadIntoSandbox(d); window.location.hash = '#/sandbox'; }}>Open</button>
                      <button className="ghost" onClick={() => { setDraftTitle(d.title); setEditing(d.id); }}>Rename</button>
                      <button className="ghost danger" onClick={async () => { if (confirm(`Delete "${d.title}"?`)) { await deleteDoc(d.id); refresh(); } }}>Delete</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="me-sec">
        <h2>What you've shown</h2>
        {withEvidence.length === 0
          ? <p className="me-empty">Labs record what you predicted, tested and explained, not just that you finished. Try a <a href="#/build">guided lab</a>.</p>
          : <ul className="me-ev">{withEvidence.map(([id, l]) => <EvidenceRow key={id} id={id} l={l} />)}</ul>}
        {legacy > 0 && <p className="muted small">{legacy} lesson{legacy > 1 ? 's' : ''} carried over from before evidence was recorded (marked done, no details).</p>}
      </section>

      <AccountPanel />

      <GraphicsSetting />

      <section className="me-sec">
        <h2>Your data</h2>
        <p className="muted small">Everything above lives in this browser. Clearing site data removes it.</p>
        <div className="lab-actions">
          <button onClick={exportAll}>Export my data (JSON)</button>
          <button className="ghost danger" onClick={wipe}>Delete everything on this device</button>
        </div>
      </section>
    </div>
  );
}

const last = (l: LessonProgress) => l.evidence[l.evidence.length - 1]?.at ?? 0;
function EvidenceRow({ id, l }: { id: string; l: LessonProgress }) {
  const href = labOf(id) ? '#/lab/' + id : '#/lesson/' + id;
  // latest result per kind
  const latest = new Map<string, boolean>();
  for (const e of l.evidence) latest.set(e.kind, e.ok);
  return (
    <li>
      <div className="me-doc-main">
        <a href={href}><b>{titleOf(id)}</b></a>
        <span className="muted small">{l.status === 'done' ? 'Done' : 'In progress'} · {l.attempts} checks · {l.hints} hints · {ago(last(l))}</span>
      </div>
      <div className="me-chips">{[...latest].map(([k, ok]) => <span key={k} className={ok ? 'ok' : ''}>{ok ? '✓' : '○'} {KIND_LABEL[k] ?? k}</span>)}</div>
    </li>
  );
}

/** 3D quality for this device. "Auto" lets the app pick (low on phones), and every 3D view also lowers its own
 *  resolution when frames get slow. Applies to 3D views opened after the change. */
function GraphicsSetting() {
  const read = () => { try { return localStorage.getItem('cl.quality') ?? 'auto'; } catch { return 'auto'; } };
  const [q, setQ] = useState(read);
  const pick = (v: string) => { setQ(v); try { if (v === 'auto') localStorage.removeItem('cl.quality'); else localStorage.setItem('cl.quality', v); } catch { /* storage unavailable */ } };
  return (
    <section className="me-sec">
      <h2>3D graphics</h2>
      <p className="muted small">Low turns off shadows and renders fewer pixels: use it on an older laptop or if the fan spins up. Every 3D view also lowers its resolution by itself when frames get slow.</p>
      <div className="pills" role="group" aria-label="3D quality">
        {[['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']].map(([v, l]) => <button key={v} className={q === v ? 'on' : ''} aria-pressed={q === v} onClick={() => pick(v)}>{l}</button>)}
      </div>
    </section>
  );
}
