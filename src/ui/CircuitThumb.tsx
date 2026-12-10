import { useEffect, useRef, useState } from 'react';
import type { Part } from '../engine/parts';
import { newMeter, type SolveResult, type McuPins } from '../engine/solver';
import Breadboard from '../workbench/Breadboard';
import SOL from '../content/projects/solutions.json';

interface Snap { parts: Part[]; res: SolveResult | null; pins: McuPins | null; running: boolean; ok: boolean }
const SOLUTIONS = SOL as unknown as Record<string, Snap>;
export const hasSolution = (id: string) => !!SOLUTIONS[id];

const noop = () => {};
const meter = newMeter();
const empty = new Set<string>();

/** Static render of a project's finished, working circuit (state captured from the verified walkthrough). */
export function CircuitThumb({ id, lazy = true, crop = true }: { id: string; lazy?: boolean; crop?: boolean }) {
  const s = SOLUTIONS[id];
  const host = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(!lazy);
  useEffect(() => {
    if (vis || !host.current) return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setVis(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(host.current);
    return () => io.disconnect();
  }, [vis]);
  if (!s) return null;
  const res = s.res ? ({ ...s.res, nodeV: {}, ground: null, meter: { text: '', unit: '', beep: false, i: 0 }, converged: true } as SolveResult) : null;
  return (
    <div ref={host} className={'circuit-thumb' + (crop ? ' crop' : '')} aria-label="Finished circuit">
      {vis && (
        <Breadboard parts={s.parts} res={res} damage={{}} selected={null} hoverHole={null} pendingHole={null} placing meter={meter} pressed={empty}
          phase={{}} showFlow={false} t={0} onHole={noop} onHover={noop} onPartDown={noop} onPartClick={noop}
          mcu={s.pins ? { pins: s.pins, tx: false, running: s.running, error: false } : undefined} />
      )}
    </div>
  );
}
