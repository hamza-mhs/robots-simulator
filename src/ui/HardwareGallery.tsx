// Library → Hardware: the fasteners and bearings every robot is built with, rendered from the same models.
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { HARDWARE_SAMPLES } from '../models/hardware';
import { cache, renderShot } from '../bench3d/shots';

function Shot({ k, make }: { k: string; make: () => THREE.Object3D }) {
  const key = 'hw|' + k;
  const [url, setUrl] = useState<string | null>(() => cache.get(key) ?? null);
  useEffect(() => { let live = true; renderShot(key, () => [make()], 280, 220, new THREE.Vector3(0.5, 1.15, 0.8), null, { fill: 1.05 }).then(u => { if (live) setUrl(u); }); return () => { live = false; }; }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="hwl-shot">{url && <img src={url} alt="" width={140} height={110} />}</span>;
}

export default function HardwareGallery() {
  return (
    <div className="hwl-page">
      <p className="muted hwl-note">Sizes are from the standards named on each card, so what you see on a robot is the size you'll buy. Every robot uses these models for its screws, nuts, standoffs and bearings.</p>
      <div className="hwl-grid">
        {HARDWARE_SAMPLES.map(h => (
          <article key={h.key} className="hwl-card">
            <Shot k={h.key} make={h.make} />
            <b>{h.name}</b>
            <span className="muted small">{h.use}</span>
          </article>
        ))}
      </div>
    </div>
  );
}
