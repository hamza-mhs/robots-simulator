// Small product-shot images of parts and whole circuits, rendered from the same 3D models as the bench by
// one shared off-screen renderer (one WebGL context however many thumbnails a page shows), then cached.
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { Part } from '../engine/parts';
import { breadboard, buildPart, deskMat } from './parts3d';
import { cache, renderShot } from './shots';

export function PartThumb({ part, size = 44 }: { part: Part; size?: number }) {
  const key = 'part|' + part.kind + '|' + JSON.stringify(part.props) + '|' + (part.kind === 'wire' ? '' : part.pins.length);
  const [url, setUrl] = useState<string | null>(() => cache.get(key) ?? null);
  useEffect(() => {
    let live = true;
    // a representative instance, not this lesson's wiring: legs into neighbouring holes in the middle of a board
    const demo: Part = { ...part, id: 'thumb', pins: demoPins(part) };
    renderShot(key, () => { const g = buildPart(demo, false).group; g.traverse(o => { if (o.userData.lead) o.visible = false; }); if (part.kind === 'servo' || part.kind === 'motor') { const keep = g.children.filter(c => !c.userData.lead); g.clear(); g.add(...keep); } return [g]; }, size * 2, size * 2).then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="part-thumb" style={{ width: size, height: size }}>{url && <img src={url} alt="" width={size} height={size} />}</span>;
}
function demoPins(p: Part): string[] {
  switch (p.kind) {
    case 'ic': return p.pins.length === 14 ? ['f:10', 'f:11', 'f:12', 'f:13', 'f:14', 'f:15', 'f:16', 'e:16', 'e:15', 'e:14', 'e:13', 'e:12', 'e:11', 'e:10'] : p.pins;
    case 'wire': return ['c:10', 'c:16'];
    case 'resistor': case 'diode': case 'zener': case 'fuse': return ['c:10', 'c:14'];
    case 'switch': case 'button': return ['c:10', 'c:12'];
    case 'npn': case 'pnp': case 'nmos': case 'pot': return ['c:10', 'c:11', 'c:12'];
    default: return p.pins.length === 2 ? ['c:10', 'c:11'] : p.pins.map((_, i) => 'c:' + (10 + i));
  }
}

/** Whole-circuit product shot for cards: the board with every part, from the 3/4 view. */
export function CircuitShot({ id, parts, w = 480, h = 300 }: { id: string; parts: Part[]; w?: number; h?: number }) {
  const key = 'circ|' + id + '|' + w + 'x' + h;
  const [url, setUrl] = useState<string | null>(() => cache.get(key) ?? null);
  useEffect(() => {
    let live = true;
    const slots: Record<string, number> = {};
    renderShot(key, () => [deskMat(), breadboard(), ...parts.map(p => { const off = p.kind === 'battery' || p.kind === 'motor' || p.kind === 'servo'; const slot = off ? (slots[p.kind] = (slots[p.kind] ?? -1) + 1) : 0; try { return buildPart(p, false, slot).group; } catch { return new THREE.Group(); } })], w, h, new THREE.Vector3(-0.25, 0.9, 0.62), '#141416').then(u => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return url ? <img className="circuit-shot" src={url} alt="" /> : <div className="circuit-shot loading" />;
}
