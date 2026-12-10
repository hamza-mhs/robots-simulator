import { useEffect, useId, useRef, useState } from 'react';
import { TIERS, type Fidelity } from '../content/fidelity';

/** Small "how real is this?" chip shown beside Run. Click/tap/Enter opens the details; Escape or outside click closes. */
export function FidelityBadge({ f, align = 'left' }: { f: Fidelity; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && e.target !== btn.current) setOpen(false); };
    window.addEventListener('keydown', key); window.addEventListener('mousedown', click);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', click); };
  }, [open]);
  const t = TIERS[f.tier];
  return (
    <span className="fid">
      <button ref={btn} type="button" className={'fid-chip t-' + f.tier} aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)} title="How realistic is this simulation?">
        <span className="fid-dot" aria-hidden />{t.short}
      </button>
      {open && (
        <div ref={box} id={id} className={'fid-pop ' + align} role="dialog" aria-label={t.label}>
          <b>{t.label}</b>
          <p>{t.means}</p>
          <div className="fid-h">What is computed</div>
          <p>{f.model}</p>
          {f.limits.length > 0 && <><div className="fid-h">Left out</div><ul>{f.limits.map(l => <li key={l}>{l}</li>)}</ul></>}
          {f.fixtures && <><div className="fid-h">Checked by</div><ul className="fid-fx">{f.fixtures.map(x => <li key={x}>{x}</li>)}</ul></>}
        </div>
      )}
    </span>
  );
}
