import { describe, expect, it } from 'vitest';
import { V1_KEY, V2_KEY, loadProgress, withAttempt, withComplete, withEvidence } from '../src/ui/progress';

const mem = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };

describe('progress v2', () => {
  it('imports v1 as legacy completion and leaves v1 untouched', () => {
    const s = mem({ [V1_KEY]: JSON.stringify({ 's1-first-led': 1700000000000, bad: 'x' }) });
    const { data, migrated } = loadProgress(s, 5);
    expect(migrated).toBe(true);
    expect(data.lessons['s1-first-led']).toMatchObject({ status: 'done', source: 'legacy-v1', completedAt: 1700000000000, evidence: [] });
    expect(data.lessons.bad).toBeUndefined();
    expect(data.importedV1At).toBe(5);
    expect(s.getItem(V1_KEY)).toContain('s1-first-led');
  });
  it('prefers an existing v2 and survives corrupt data', () => {
    expect(loadProgress(mem({ [V2_KEY]: '{not json', [V1_KEY]: '{}' })).migrated).toBe(true);
    const v2 = { schema: 2, lessons: { a: { status: 'done', source: 'lab', attempts: 2, hints: 1, evidence: [{ kind: 'challenge', ok: true, at: 1 }] } } };
    const { data, migrated } = loadProgress(mem({ [V2_KEY]: JSON.stringify(v2) }));
    expect(migrated).toBe(false);
    expect(data.lessons.a.attempts).toBe(2);
  });
  it('records attempts, hints and evidence; completing a legacy lesson upgrades it', () => {
    let p = loadProgress(mem({ [V1_KEY]: JSON.stringify({ x: 1 }) })).data;
    p = withAttempt(p, 'lab', 'attempt', 'lab', 10);
    p = withAttempt(p, 'lab', 'hint', 'lab', 11);
    p = withEvidence(p, 'lab', { kind: 'prediction', ok: true }, 'lab', 12);
    p = withComplete(p, 'lab', 'lab', 13);
    expect(p.lessons.lab).toMatchObject({ status: 'done', source: 'lab', attempts: 1, hints: 1, completedAt: 13 });
    expect(p.lessons.lab.evidence).toHaveLength(1);
    const q = withComplete(p, 'x', 'lesson', 20);
    expect(q.lessons.x).toMatchObject({ source: 'lesson', completedAt: 20 });
    expect(withComplete(q, 'x', 'lesson', 30)).toBe(q);
  });
});

import { importPreview, mergeProgress, type ProgressV2 } from '../src/ui/progress';
describe('progress merge (account import)', () => {
  const L = (o: Partial<ProgressV2['lessons'][string]>) => ({ status: 'done' as const, source: 'lesson' as const, attempts: 0, hints: 0, evidence: [], ...o });
  it('unions completions, keeps all evidence once, prefers real over legacy', () => {
    const local: ProgressV2 = { schema: 2, lessons: {
      a: L({ source: 'legacy-v1', completedAt: 5 }),
      b: L({ source: 'lab', completedAt: 20, attempts: 3, evidence: [{ kind: 'challenge', ok: true, at: 19 }] }),
      c: L({ status: 'started', evidence: [{ kind: 'prediction', ok: false, at: 1 }] }),
    } };
    const remote: ProgressV2 = { schema: 2, lessons: {
      a: L({ source: 'lesson', completedAt: 9, evidence: [{ kind: 'checks', ok: true, at: 8 }] }),
      b: L({ source: 'lab', completedAt: 10, attempts: 1, evidence: [{ kind: 'challenge', ok: true, at: 19 }, { kind: 'prediction', ok: true, at: 9 }] }),
      d: L({ completedAt: 2 }),
    } };
    const m = mergeProgress(local, remote);
    expect(Object.keys(m.lessons).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(m.lessons.a).toMatchObject({ source: 'lesson', status: 'done', completedAt: 5 });
    expect(m.lessons.a.evidence).toHaveLength(1);
    expect(m.lessons.b.evidence.map(e => e.kind)).toEqual(['prediction', 'challenge']);
    expect(m.lessons.b.attempts).toBe(3);
    expect(m.lessons.c.status).toBe('started');
    const p = importPreview(local, remote);
    expect(p).toEqual({ added: 1, upgraded: 0, evidence: 1, legacy: 0 });
    // merging is idempotent
    expect(mergeProgress(m, remote)).toEqual(m);
  });
  it('a legacy-only lesson stays legacy after merge', () => {
    const x: ProgressV2 = { schema: 2, lessons: { a: L({ source: 'legacy-v1', completedAt: 1 }) } };
    expect(mergeProgress(x, { schema: 2, lessons: {} }).lessons.a.source).toBe('legacy-v1');
    expect(importPreview(x, { schema: 2, lessons: {} }).legacy).toBe(1);
  });
});
