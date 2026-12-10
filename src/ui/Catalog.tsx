// Library → Catalog: every lesson, lab, project and workspace with its model tier, status, automated
// checks and review state. Makes the review backlog visible instead of implying everything is vetted.
import { useEffect, useState } from 'react';
import { catalog, STATUS, tierLabel, type Entry, type Status } from '../content/catalog';
import { useAuth } from '../account/auth';
import { isReviewer, latestReviews, reviewKey, signOff, type Review } from '../account/reviews';

const KINDS: [Entry['kind'] | 'all', string][] = [['all', 'All'], ['lab', 'Labs'], ['lesson', 'Lessons'], ['project', 'Robots'], ['workspace', 'Workspaces']];
export function Catalog() {
  const [all] = useState(catalog);
  const [kind, setKind] = useState<Entry['kind'] | 'all'>('all');
  const [status, setStatus] = useState<Status | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const auth = useAuth();
  const [reviews, setReviews] = useState<Map<string, Review> | null>(null);
  const [reviewer, setReviewer] = useState(false);
  const [form, setForm] = useState<{ key: string; verdict: Review['verdict']; notes: string; busy: boolean; err: string } | null>(null);
  const userId = auth.status === 'signed-in' ? auth.user.id : null;
  useEffect(() => { let live = true; latestReviews().then(r => { if (live) setReviews(r); }).catch(() => {}); return () => { live = false; }; }, []);
  useEffect(() => { let live = true; if (userId) isReviewer(userId).then(r => { if (live) setReviewer(r); }).catch(() => {}); return () => { live = false; }; }, [userId]);
  const current = (e: Entry) => { const r = reviews?.get(reviewKey(e.kind, e.id)); return r && r.version === e.version ? r : null; };
  const reviewText = (e: Entry) => {
    const r = reviews?.get(reviewKey(e.kind, e.id));
    if (!r) return e.review;
    const when = new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (r.version !== e.version) return `Reviewed an older version (${r.reviewer}, ${when}): needs a new review`;
    return `${r.verdict === 'approved' ? 'Approved' : 'Changes requested'} by ${r.reviewer}${r.expertise ? ` (${r.expertise})` : ''}, ${when}`;
  };
  const submit = async (e: Entry) => {
    if (!form || !userId) return;
    setForm({ ...form, busy: true, err: '' });
    try { await signOff(userId, e.kind, e.id, e.version, form.verdict, form.notes); setForm(null); setReviews(await latestReviews()); }
    catch (x) { setForm(f => f && { ...f, busy: false, err: (x as Error).message }); }
  };
  const rows = all.filter(e => (kind === 'all' || e.kind === kind) && (status === 'all' || e.status === status));
  const n = (s: Status) => all.filter(e => e.status === s).length;
  const reviewed = all.filter(e => current(e)?.verdict === 'approved').length;
  return (
    <div className="cat">
      <div className="cat-sum" role="status">
        <div><b>{all.length}</b><span>items</span></div>
        <div><b>{n('validated') + n('checked')}</b><span>backed by automated checks</span></div>
        <div><b>{n('illustrative')}</b><span>illustrative</span></div>
        <div><b>{reviewed}</b><span>reviewed by a subject expert</span></div>
        <div><b>{n('calibrated')}</b><span>measured on hardware</span></div>
      </div>
      <p className="muted small">Statuses only go up with evidence: automated checks for "checked" and "validated", a physical build with instruments for "calibrated". An expert's sign-off counts only for the version they reviewed. {reviewed === 0 ? 'Nothing here has been approved by an expert yet; that is the backlog, shown rather than hidden.' : ''}{reviews === null ? ' (Review records need the account server, which isn\'t configured on this copy.)' : ''}</p>
      <div className="cat-filters">
        <div className="seg">{KINDS.map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        <div className="seg">{(['all', 'validated', 'checked', 'illustrative'] as const).map(s => <button key={s} className={status === s ? 'on' : ''} aria-pressed={status === s} onClick={() => setStatus(s)} title={s === 'all' ? '' : STATUS[s].means}>{s === 'all' ? 'Any status' : STATUS[s].label}</button>)}</div>
      </div>
      <table className="cat-table">
        <thead><tr><th>Title</th><th>Kind</th><th>Model</th><th>Status</th><th>Checks</th><th>Review</th></tr></thead>
        <tbody>
          {rows.map(e => { const key = e.kind + e.id; return (
            <tr key={key}>
              <td><a href={e.href}>{e.title}</a>{open === key && e.checks.length > 0 && <ul className="cat-checks">{e.checks.map(c => <li key={c}>{c}</li>)}</ul>}</td>
              <td className="muted">{e.kind}</td>
              <td>{tierLabel(e.tier)}</td>
              <td><span className={'status-chip ' + e.status} title={STATUS[e.status].means}>{STATUS[e.status].label}</span></td>
              <td>{e.checks.length ? <button className="link" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>{e.checks.length}</button> : <span className="muted">0</span>}</td>
              <td className="muted small">{reviewText(e)}
                {reviewer && form?.key !== key && <button className="link small" onClick={() => setForm({ key, verdict: 'approved', notes: '', busy: false, err: '' })}>Sign off</button>}
                {form?.key === key && <form className="cat-review" onSubmit={ev => { ev.preventDefault(); void submit(e); }}>
                  <label><input type="radio" checked={form.verdict === 'approved'} onChange={() => setForm({ ...form, verdict: 'approved' })} /> Approve version {e.version}</label>
                  <label><input type="radio" checked={form.verdict === 'changes-requested'} onChange={() => setForm({ ...form, verdict: 'changes-requested' })} /> Request changes</label>
                  <textarea maxLength={4000} placeholder="What you checked, and anything to fix" value={form.notes} onChange={ev => setForm({ ...form, notes: ev.target.value })} />
                  <div><button className="primary" disabled={form.busy}>{form.busy ? 'Saving…' : 'Record review'}</button> <button type="button" className="ghost" onClick={() => setForm(null)}>Cancel</button></div>
                  {form.err && <p className="pcb-no">{form.err}</p>}
                </form>}
              </td>
            </tr>); })}
        </tbody>
      </table>
    </div>
  );
}
export default Catalog;
