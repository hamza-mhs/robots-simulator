// Robot overview, laid out like a product sheet: the live model turns slowly on the left while this
// panel shows FRONT and SIDE views rendered from the same model, what you'll learn, what's in the box,
// and the way into the build and the exploded assemblies.
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { inline } from '../ui/Rich';
import { renderShot } from '../bench3d/shots';
import type { Built3D, ProjectDef } from './types';
import type { CamView } from './Viewer';

function ViewShot({ p, built, v, label, onClick }: { p: ProjectDef; built?: Built3D; v: 'front' | 'side'; label: string; onClick: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!built) return;
    let live = true;
    const dir = v === 'front' ? new THREE.Vector3(1, 0.06, 0.0001) : new THREE.Vector3(0.0001, 0.06, 1);
    // a long lens reads almost like an orthographic drawing, as on a product sheet
    renderShot(`robot|${p.id}|${v}`, () => { const c = built.asm.root.clone(true); c.traverse(o => { o.visible = o.visible && !o.userData.decor; }); return [c]; }, 320, 260, dir, '#1b1c1f', { fov: 9, keep: true, fill: 0.78 })
      .then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [built, p.id, v]);
  return (
    <button className="ov-shot" onClick={onClick} aria-label={`Turn the model to the ${label.toLowerCase()} view`}>
      <span className="ov-tag">{label}</span>
      {url ? <img src={url} alt="" /> : <span className="ov-wait" />}
    </button>
  );
}

export function RobotViews({ p, built, onView, onStart, onAssemblies }: { p: ProjectDef; built?: Built3D; onView: (v: CamView) => void; onStart: () => void; onAssemblies: () => void }) {
  const counts = Object.values(p.parts).reduce<Record<string, number>>((a, x) => { a[x.cat] = (a[x.cat] ?? 0) + (x.qty ?? 1); return a; }, {});
  const big = Object.values(p.parts).filter(x => x.cat === 'brain' || x.cat === 'motor' || x.cat === 'sensor').slice(0, 5);
  return (
    <div className="ov">
      <span className="eyebrow">{p.level} · {p.time}</span>
      <h2 className="ov-title">{p.name}</h2>
      <p className="st-say">{p.tagline}</p>
      <div className="ov-views">
        <ViewShot p={p} built={built} v="front" label="FRONT" onClick={() => onView('front')} />
        <ViewShot p={p} built={built} v="side" label="SIDE" onClick={() => onView('side')} />
      </div>
      <div className="ov-actions">
        <button className="primary block" onClick={onStart}>Start building</button>
        <button className="block ov-sec" onClick={onAssemblies}>See the assemblies</button>
      </div>
      <h3 className="ov-h">How it works</h3>
      <ol className="st-how">{p.howItWorks.slice(0, 3).map((h, i) => <li key={i}>{inline(h)}</li>)}</ol>
      <h3 className="ov-h">Main parts</h3>
      <ul className="ov-parts">{big.map(x => <li key={x.name}><b>{x.qty && x.qty > 1 ? `${x.qty} × ` : ''}{x.name}</b><span>{x.what}</span></li>)}</ul>
      <p className="muted small">{counts.printed ?? 0} printed parts · {(counts.motor ?? 0)} motors · {(counts.hardware ?? 0)} screws and fittings · controller: {p.brain}</p>
    </div>
  );
}
