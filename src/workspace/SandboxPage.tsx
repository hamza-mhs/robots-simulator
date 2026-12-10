// Sandbox with "Save to workspace". The board keeps autosaving to this browser as before; saving
// to the workspace makes a named, revisioned copy you can reopen from My workspace.
import { useEffect, useRef, useState } from 'react';
import Workbench from '../workbench/Workbench';
import { P } from '../content/types';
import { sandboxFidelity } from '../content/fidelity';
import { FidelityBadge } from '../ui/FidelityBadge';
import { createDoc, openDocRef, saveDoc, setOpenDocRef, snapshotSandbox, type SaveResult } from './drafts';

type Msg = { tone: 'ok' | 'bad' | 'info'; text: string; href?: string } | null;

export default function SandboxPage() {
  const [ref, setRef] = useState(openDocRef);
  const [naming, setNaming] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (naming) input.current?.focus(); }, [naming]);
  useEffect(() => { if (!msg || msg.tone === 'bad') return; const t = setTimeout(() => setMsg(null), 4000); return () => clearTimeout(t); }, [msg]);

  const saveNew = async (name: string) => {
    setBusy(true);
    try {
      const d = await createDoc(name, snapshotSandbox());
      const r = { id: d.id, revision: d.revision, title: d.title };
      setOpenDocRef(r); setRef(r); setNaming(false);
      setMsg({ tone: 'ok', text: `Saved as "${d.title}".` });
    } catch (e) { setMsg({ tone: 'bad', text: (e as Error).message }); }
    setBusy(false);
  };
  const save = async () => {
    if (!ref) { setTitle(''); setNaming(true); return; }
    setBusy(true);
    try {
      const r: SaveResult = await saveDoc(ref.id, snapshotSandbox(), ref.revision);
      if (r.status === 'saved') { const n = { ...ref, revision: r.doc.revision }; setOpenDocRef(n); setRef(n); setMsg({ tone: 'ok', text: `Saved "${ref.title}" (version ${r.doc.revision}).` }); }
      else if (r.status === 'conflict') {
        const n = { id: r.copy.id, revision: r.copy.revision, title: r.copy.title }; setOpenDocRef(n); setRef(n);
        setMsg({ tone: 'info', text: `"${ref.title}" was changed in another tab, so your version was saved separately as "${r.copy.title}". Nothing was overwritten.`, href: '#/me' });
      } else { setOpenDocRef(null); setRef(null); setTitle(ref.title); setNaming(true); setMsg({ tone: 'info', text: 'That saved circuit was deleted. Save this as a new one?' }); }
    } catch (e) { setMsg({ tone: 'bad', text: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <div className="sandbox sb">
      <header className="sb-head">
      <div className="sb-title">
        <h1>Sandbox <FidelityBadge f={sandboxFidelity()} /></h1>
        <p className="muted small">Build anything. Add an Uno to write code. Short a battery or skip a flyback diode on purpose: the Checks tab explains what happened.</p>
      </div>
      <div className="ws-bar">
        {naming ? (
          <form className="ws-name" onSubmit={e => { e.preventDefault(); void saveNew(title); }}>
            <label htmlFor="ws-title" className="sr-only">Name this circuit</label>
            <input id="ws-title" ref={input} value={title} maxLength={80} placeholder="Name this circuit" onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setNaming(false); }} />
            <button type="submit" className="primary" disabled={busy}>Save</button>
            <button type="button" className="ghost" onClick={() => setNaming(false)}>Cancel</button>
          </form>
        ) : (
          <>
            <span className="ws-state">{ref ? <>Editing <b>{ref.title}</b></> : 'Autosaved in this browser'}</span>
            <button className="primary" onClick={save} disabled={busy}>{ref ? 'Save' : 'Save to workspace'}</button>
            {ref && <button className="ghost" onClick={() => { setTitle(ref.title + ' copy'); setNaming(true); }}>Save as new</button>}
            <a className="ws-link" href="#/me">My circuits</a>
          </>
        )}
        <span className="ws-msg" role="status" aria-live="polite">{msg && <span className={'ws-' + msg.tone}>{msg.text}{msg.href && <> <a href={msg.href}>See both</a></>}</span>}</span>
      </div>
      </header>
      <div className="sb-bench"><Workbench layout="shell" title={ref?.title ?? 'sandbox'} storageKey="circuitlab-sandbox-v1" initial={() => [P('battery', ['tp:1', 'tn:1'], { volts: 9, rint: 1.5 }), P('wire', ['tp:30', 'bp:30']), P('wire', ['tn:29', 'bn:29'], { color: '#2b2b2b' })]} /></div>
    </div>
  );
}
