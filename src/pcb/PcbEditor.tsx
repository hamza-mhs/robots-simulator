// The 2D board editor: drag parts, rotate, route tracks on two layers with vias, see the ratsnest and
// rule-check markers. Units are millimetres throughout; the SVG viewBox is in mm.
import { useMemo, useRef, useState } from 'react';
import { courtyard, fpFor, placedPads, type Board, type Component, type Layer, type Track } from './board';
import { gap, type Pt } from './geom';
import { ratsnest } from './route';
import type { Violation } from './drc';

export type Tool = 'select' | 'route';
const GRID = 0.635;
const snap = (v: number) => Math.round(v / GRID) * GRID;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const TRAY = 14; // mm of space left of the board where unplaced parts wait

export interface EditorProps {
  board: Board;
  tool: Tool;
  layer: Layer;
  width: number;
  violations: Violation[] | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (b: Board, label: string) => void;
  onLayer: (l: Layer) => void;
  say: (msg: string) => void;
  readOnly?: boolean;
}

function constrain(from: Pt, to: Pt): Pt {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const len = dx * Math.cos(ang) + dy * Math.sin(ang);
  return [r3(from[0] + len * Math.cos(ang)), r3(from[1] + len * Math.sin(ang))];
}

export function PcbEditor(p: EditorProps) {
  const { board: b, tool } = p;
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ ref: string; dx: number; dy: number; moved: boolean } | null>(null);
  const [route, setRoute] = useState<{ net: string; layer: Layer; pts: Pt[]; vias: Pt[] } | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const fpOf = fpFor(b);
  const pads = useMemo(() => placedPads(b, fpOf), [b, fpOf]);
  const rats = useMemo(() => ratsnest(b), [b]);

  const toMm = (e: React.PointerEvent | React.MouseEvent): Pt => {
    const s = svg.current!, pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(s.getScreenCTM()!.inverse()); return [q.x, q.y];
  };
  const padAt = (m: Pt) => pads.find(pd => gap(pd.shape, { kind: 'stadium', a: m, b: m, r: 0 }) <= 0.05);
  const trackAt = (m: Pt) => b.tracks.findIndex(t => gap({ kind: 'stadium', a: t.a, b: t.b, r: t.w / 2 }, { kind: 'stadium', a: m, b: m, r: 0 }) <= 0.15);
  const compAt = (m: Pt) => [...b.components].reverse().find(c => { const poly = courtyard(c, fpOf(c.footprint)); const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]); return m[0] >= Math.min(...xs) && m[0] <= Math.max(...xs) && m[1] >= Math.min(...ys) && m[1] <= Math.max(...ys); });

  const finish = (pts: Pt[], vias: Pt[], net: string, layers: Layer[]) => {
    const nb: Board = { ...b, tracks: [...b.tracks], vias: [...b.vias] };
    let vi = 0, layer = layers[0];
    for (let i = 0; i + 1 < pts.length; i++) {
      if (Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) > 1e-6) nb.tracks.push({ net, layer, a: pts[i], b: pts[i + 1], w: p.width } as Track);
      // a via placed at this corner switches layer for the following segments
      if (vi < vias.length && Math.hypot(vias[vi][0] - pts[i + 1][0], vias[vi][1] - pts[i + 1][1]) < 1e-6) { nb.vias.push({ net, at: vias[vi], size: 0.8, drill: 0.4 }); layer = layer === 'F.Cu' ? 'B.Cu' : 'F.Cu'; vi++; }
    }
    p.onChange(nb, `route ${net}`);
  };

  const down = (e: React.PointerEvent) => {
    if (p.readOnly) return;
    const m = toMm(e);
    if (tool === 'route') {
      const pad = padAt(m);
      if (!route) {
        const ti = trackAt(m);
        const net = pad?.net || (ti >= 0 ? b.tracks[ti].net : '');
        if (!net) { p.say('Start a track on a pad (or the end of a track).'); return; }
        const start: Pt = pad ? pad.c : (() => { const t = b.tracks[ti]; return Math.hypot(t.a[0] - m[0], t.a[1] - m[1]) < Math.hypot(t.b[0] - m[0], t.b[1] - m[1]) ? t.a : t.b; })();
        setRoute({ net, layer: p.layer, pts: [start], vias: [] });
        p.say(`Routing ${net} on the ${p.layer === 'F.Cu' ? 'top' : 'bottom'} layer. Click to add corners, click a ${net} pad to finish. V adds a via, Esc cancels.`);
        return;
      }
      const last = route.pts[route.pts.length - 1];
      if (pad) {
        if (pad.net !== route.net) { p.say(`That pad is on ${pad.net || 'no net'}, not ${route.net}.`); return; }
        finish([...route.pts, pad.c], route.vias, route.net, [route.layer]);
        setRoute(null); p.say(`${route.net} joined.`); return;
      }
      const next = constrain(last, [snap(m[0]), snap(m[1])]);
      if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 1e-6) return;
      setRoute({ ...route, pts: [...route.pts, next] });
      return;
    }
    // select tool
    const ti = trackAt(m);
    const c = compAt(m);
    if (c) {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      setDrag({ ref: c.ref, dx: m[0] - c.x, dy: m[1] - c.y, moved: false });
      p.onSelect(c.ref);
    } else if (ti >= 0) p.onSelect('t' + ti);
    else if (p.selected && !p.selected.startsWith('t')) {
      // tap-to-place: a part is selected and the user taps empty board (touch-friendly placement)
      const comp = b.components.find(x => x.ref === p.selected)!;
      p.onChange({ ...b, components: b.components.map(x => (x === comp ? { ...x, x: r3(snap(m[0])), y: r3(snap(m[1])) } : x)) }, `place ${comp.ref}`);
    } else p.onSelect(null);
  };
  const move = (e: React.PointerEvent) => {
    const m = toMm(e);
    setCursor(m);
    if (drag && !p.readOnly) {
      const comp = b.components.find(c => c.ref === drag.ref)!;
      const nx = r3(snap(m[0] - drag.dx)), ny = r3(snap(m[1] - drag.dy));
      if (nx !== comp.x || ny !== comp.y) { p.onChange({ ...b, components: b.components.map(c => (c === comp ? { ...c, x: nx, y: ny } : c)) }, drag.moved ? 'drag' : `move ${drag.ref}`); setDrag({ ...drag, moved: true }); }
    }
  };
  const up = () => setDrag(null);
  const key = (e: React.KeyboardEvent) => {
    if (p.readOnly) return;
    if (route) {
      if (e.key === 'Escape') { setRoute(null); p.say('Track cancelled.'); }
      if (e.key === 'v' || e.key === 'V') {
        const last = route.pts[route.pts.length - 1];
        if (route.pts.length < 2) { p.say('Draw at least one segment before adding a via.'); return; }
        const nl: Layer = route.layer === 'F.Cu' ? 'B.Cu' : 'F.Cu';
        finish(route.pts, [last], route.net, [route.layer]);
        setRoute({ net: route.net, layer: nl, pts: [last], vias: [] }); p.onLayer(nl);
        p.say(`Via added; now on the ${nl === 'F.Cu' ? 'top' : 'bottom'} layer.`);
      }
      if (e.key === 'Enter') { if (route.pts.length > 1) finish(route.pts, [], route.net, [route.layer]); setRoute(null); }
      e.preventDefault(); return;
    }
    if (!p.selected) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && p.selected.startsWith('t')) {
      const i = +p.selected.slice(1); p.onChange({ ...b, tracks: b.tracks.filter((_, k) => k !== i) }, 'delete track'); p.onSelect(null); e.preventDefault();
    }
    if ((e.key === 'r' || e.key === 'R') && !p.selected.startsWith('t')) {
      p.onChange({ ...b, components: b.components.map(c => (c.ref === p.selected ? { ...c, rot: (c.rot + 90) % 360 } : c)) }, `rotate ${p.selected}`); e.preventDefault();
    }
    const nudge: Record<string, Pt> = { ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0], ArrowUp: [0, -GRID], ArrowDown: [0, GRID] };
    if (nudge[e.key] && !p.selected.startsWith('t')) {
      p.onChange({ ...b, components: b.components.map(c => (c.ref === p.selected ? { ...c, x: r3(c.x + nudge[e.key][0]), y: r3(c.y + nudge[e.key][1]) } : c)) }, `nudge ${p.selected}`); e.preventDefault();
    }
  };

  const preview: Pt[] = route && cursor ? [...route.pts, constrain(route.pts[route.pts.length - 1], [snap(cursor[0]), snap(cursor[1])])] : [];
  const trackEls = (layer: Layer) => b.tracks.map((t, i) => t.layer !== layer ? null : (
    <line key={'t' + i} x1={t.a[0]} y1={t.a[1]} x2={t.b[0]} y2={t.b[1]} strokeWidth={t.w} className={'pcb-trk ' + (layer === 'F.Cu' ? 'f' : 'b') + (p.selected === 't' + i ? ' sel' : '')} />));
  const compEl = (c: Component) => {
    const fp = fpOf(c.footprint);
    const poly = courtyard(c, fp);
    const r = (c.rot * Math.PI) / 180;
    const P = (q: Pt): Pt => [c.x + q[0] * Math.cos(r) + q[1] * Math.sin(r), c.y - q[0] * Math.sin(r) + q[1] * Math.cos(r)];
    const bad = p.violations?.some(v => v.refs.includes(c.ref));
    const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]);
    return (
      <g key={c.ref} className={'pcb-comp' + (p.selected === c.ref ? ' sel' : '') + (bad ? ' bad' : '')}>
        <polygon points={poly.map(q => q.join(',')).join(' ')} className="pcb-crt" />
        {fp.silk.map((l, i) => { const a = P(l.a), z = P(l.b); return <line key={i} x1={a[0]} y1={a[1]} x2={z[0]} y2={z[1]} className="pcb-silk" strokeWidth={Math.max(0.12, l.w)} />; })}
        <text x={(Math.min(...xs) + Math.max(...xs)) / 2} y={Math.min(...ys) - 0.5} className="pcb-ref">{c.ref}</text>
      </g>
    );
  };
  // the tray only takes space while a part is still in it (it matters on phones)
  const tray = b.components.some(c => c.x < 0);
  const minX = tray ? -TRAY : -3, W = b.w - minX + 4, H = b.h + 8;
  return (
    <svg ref={svg} className={'pcb-svg tool-' + tool} viewBox={`${minX} -4 ${W} ${H}`} style={{ aspectRatio: `${W} / ${H}` }} tabIndex={0} onKeyDown={key}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => setCursor(null)}
      role="application" aria-label={`Board editor, ${b.w} by ${b.h} mm. ${tool === 'route' ? 'Routing tool' : 'Select tool: drag parts, R rotates, arrows nudge, Delete removes a selected track.'}`}>
      {tray && <rect x={minX} y={-4} width={TRAY - 1} height={H} className="pcb-tray" />}
      {tray && <text x={minX + 1} y={-1.5} className="pcb-tray-lbl">Parts tray</text>}
      <rect x={0} y={0} width={b.w} height={b.h} className="pcb-board" />
      <rect x={b.rules.edge} y={b.rules.edge} width={b.w - 2 * b.rules.edge} height={b.h - 2 * b.rules.edge} className="pcb-keepout" />
      <g className={p.layer === 'F.Cu' ? 'dim' : ''}>{trackEls('B.Cu')}</g>
      <g className={p.layer === 'B.Cu' ? 'dim' : ''}>{trackEls('F.Cu')}</g>
      {b.vias.map((v, i) => <g key={'v' + i}><circle cx={v.at[0]} cy={v.at[1]} r={v.size / 2} className="pcb-via" /><circle cx={v.at[0]} cy={v.at[1]} r={v.drill / 2} className="pcb-hole" /></g>)}
      {b.components.map(compEl)}
      {pads.map(pd => {
        const s = pd.shape;
        const key = `${pd.ref}.${pd.pad.num}`;
        const el = s.kind === 'poly' ? <polygon points={s.pts.map(q => q.join(',')).join(' ')} className="pcb-pad" />
          : <line x1={s.a[0]} y1={s.a[1]} x2={s.b[0]} y2={s.b[1]} strokeWidth={2 * s.r} className="pcb-pad-st" />;
        return <g key={key}>{el}{pd.pad.drill && <circle cx={pd.c[0]} cy={pd.c[1]} r={pd.pad.drill / 2} className="pcb-hole" />}<text x={pd.c[0]} y={pd.c[1] + 0.3} className="pcb-padnum">{pd.pad.num}</text><title>{`${pd.ref} pad ${pd.pad.num}: ${pd.net || 'no net'}`}</title></g>;
      })}
      {rats.map((r, i) => <line key={'r' + i} x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} className="pcb-rat"><title>{r.net}: not connected yet</title></line>)}
      {preview.length > 1 && <polyline points={preview.map(q => q.join(',')).join(' ')} className={'pcb-trk preview ' + (route!.layer === 'F.Cu' ? 'f' : 'b')} strokeWidth={p.width} />}
      {p.violations?.map((v, i) => <g key={'x' + i} className="pcb-viol"><circle cx={v.at[0]} cy={v.at[1]} r={1.1} /><text x={v.at[0]} y={v.at[1] + 0.45}>{i + 1}</text><title>{v.text}</title></g>)}
      {cursor && <text x={b.w + 3.5} y={b.h + 3.4} className="pcb-coord">{cursor[0].toFixed(2)}, {cursor[1].toFixed(2)} mm</text>}
    </svg>
  );
}
