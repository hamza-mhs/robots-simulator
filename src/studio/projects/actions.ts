// Shared "action buttons" for Run mode: each button starts a timed move; the frame code asks
// which move is playing and how far along it is (0..1), with an ease-in/out envelope.
import type { Control } from '../types';

export interface Act { id: string; label: string; dur: number }
export function actions(list: Act[]) {
  const last: Record<string, number> = {};
  let cur: Act | null = null, t = 0;
  return {
    controls: list.map(a => ({ id: a.id, label: a.label, kind: 'button', value: 0 }) as Control),
    /** call once per frame; returns the playing move (or null) */
    tick(dt: number, params: Record<string, number>) {
      for (const a of list) {
        const v = params[a.id] ?? 0;
        if (last[a.id] === undefined) { last[a.id] = v; continue; }
        if (v !== last[a.id]) { last[a.id] = v; cur = a; t = 0; }
      }
      if (cur) { t += dt; if (t >= cur.dur) cur = null; }
      return cur ? { id: cur.id, label: cur.label, k: t / cur.dur, t, env: Math.min(1, t / 0.45, (cur.dur - t) / 0.45) } : null;
    },
    reset() { cur = null; t = 0; },
  };
}
