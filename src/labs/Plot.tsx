// A small time plot for lab scenes (inside <Scene>, 340 units wide).
export interface Series { pts: [number, number][]; cls?: string; label?: string; step?: boolean }
export function Plot({ series, x0 = 0, x1, y0, y1, top = 14, h = 150, left = 40, right = 330, yTicks = [], xLabel, marks = [] }: {
  series: Series[]; x0?: number; x1: number; y0: number; y1: number; top?: number; h?: number; left?: number; right?: number;
  yTicks?: [number, string][]; xLabel?: string; marks?: { x: number; label: string }[];
}) {
  const X = (x: number) => left + ((x - x0) / (x1 - x0)) * (right - left);
  const Y = (y: number) => top + h - ((Math.max(y0, Math.min(y1, y)) - y0) / (y1 - y0)) * h;
  const path = (s: Series) => s.pts.map(([x, y], i) => {
    if (!i) return `M${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
    return s.step ? `H${X(x).toFixed(1)} V${Y(y).toFixed(1)}` : `L${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
  }).join(' ');
  return (
    <g>
      <path className="k-wire dim" d={`M${left} ${top} V${top + h} H${right}`} />
      {yTicks.map(([v, l]) => <g key={l}><path className="k-grid" d={`M${left} ${Y(v)} H${right}`} /><text className="k-lbl" x={left - 4} y={Y(v) + 4} textAnchor="end">{l}</text></g>)}
      {marks.map(m => <g key={m.label}><path className="k-grid strong" d={`M${X(m.x)} ${top} V${top + h}`} /><text className="k-lbl" x={X(m.x) + 3} y={top + 10}>{m.label}</text></g>)}
      {series.map((s, i) => <path key={i} className={'k-curve ' + (s.cls ?? '')} d={path(s)} />)}
      {xLabel && <text className="k-lbl" x={right} y={top + h + 14} textAnchor="end">{xLabel}</text>}
    </g>
  );
}
