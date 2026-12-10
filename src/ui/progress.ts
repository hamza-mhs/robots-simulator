// Progress v2 (spec 07): completion plus the evidence behind it.
//
//   circuitlab-progress-v2 = { schema: 2, lessons: { [id]: LessonProgress }, importedV1At? }
//
// The v1 store (lessonId → timestamp) is imported once, marked `source: 'legacy-v1'` because it only
// proves a lesson was ticked, not what the learner could do. The v1 key is left untouched as a
// backup and is never written again. Existing callers keep `useProgress()` (id → completedAt).
import { useSyncExternalStore } from 'react';

export const V1_KEY = 'circuitlab-progress-v1';
export const V2_KEY = 'circuitlab-progress-v2';

export type EvidenceKind = 'prediction' | 'experiment' | 'challenge' | 'fault' | 'transfer' | 'explanation' | 'checks';
export interface Evidence { kind: EvidenceKind; ok: boolean; detail?: string; at: number }
export interface LessonProgress {
  status: 'started' | 'done';
  source: 'legacy-v1' | 'lesson' | 'lab';
  startedAt?: number;
  completedAt?: number;
  attempts: number;
  hints: number;
  evidence: Evidence[];
}
export interface ProgressV2 { schema: 2; lessons: Record<string, LessonProgress>; importedV1At?: number }

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const MAX_EVIDENCE = 40;
const empty = (): ProgressV2 => ({ schema: 2, lessons: {} });

/** Pure: read v2, or build it from v1 the first time. Never throws on bad data. */
export function loadProgress(store: Store, now = Date.now()): { data: ProgressV2; migrated: boolean } {
  let raw: unknown = null;
  try { raw = JSON.parse(store.getItem(V2_KEY) || 'null'); } catch { raw = null; }
  if (raw && typeof raw === 'object' && (raw as ProgressV2).schema === 2 && typeof (raw as ProgressV2).lessons === 'object') {
    return { data: sanitize(raw as ProgressV2), migrated: false };
  }
  const data = empty();
  let v1: unknown = null;
  try { v1 = JSON.parse(store.getItem(V1_KEY) || 'null'); } catch { v1 = null; }
  if (v1 && typeof v1 === 'object') {
    for (const [id, t] of Object.entries(v1 as Record<string, unknown>)) {
      if (typeof t !== 'number' || !isFinite(t)) continue;
      data.lessons[id] = { status: 'done', source: 'legacy-v1', completedAt: t, attempts: 0, hints: 0, evidence: [] };
    }
  }
  data.importedV1At = now;
  return { data, migrated: true };
}

function sanitize(p: ProgressV2): ProgressV2 {
  const lessons: Record<string, LessonProgress> = {};
  for (const [id, l] of Object.entries(p.lessons ?? {})) {
    if (!l || typeof l !== 'object') continue;
    lessons[id] = {
      status: l.status === 'done' ? 'done' : 'started',
      source: l.source === 'legacy-v1' || l.source === 'lab' ? l.source : 'lesson',
      startedAt: num(l.startedAt), completedAt: num(l.completedAt),
      attempts: num(l.attempts) ?? 0, hints: num(l.hints) ?? 0,
      evidence: Array.isArray(l.evidence) ? l.evidence.filter(e => e && typeof e.kind === 'string').slice(-MAX_EVIDENCE) : [],
    };
  }
  return { schema: 2, lessons, importedV1At: num(p.importedV1At) };
}
const num = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : undefined);

// ── pure updates (tested in tests/progress.test.ts) ──
const touch = (p: ProgressV2, id: string, source: LessonProgress['source'], now: number): LessonProgress =>
  p.lessons[id] ?? { status: 'started', source, startedAt: now, attempts: 0, hints: 0, evidence: [] };

export function withEvidence(p: ProgressV2, id: string, e: Omit<Evidence, 'at'>, source: LessonProgress['source'] = 'lesson', now = Date.now()): ProgressV2 {
  const l = touch(p, id, source, now);
  return { ...p, lessons: { ...p.lessons, [id]: { ...l, evidence: [...l.evidence, { ...e, at: now }].slice(-MAX_EVIDENCE) } } };
}
export function withAttempt(p: ProgressV2, id: string, kind: 'attempt' | 'hint', source: LessonProgress['source'] = 'lesson', now = Date.now()): ProgressV2 {
  const l = touch(p, id, source, now);
  return { ...p, lessons: { ...p.lessons, [id]: { ...l, attempts: l.attempts + (kind === 'attempt' ? 1 : 0), hints: l.hints + (kind === 'hint' ? 1 : 0) } } };
}
export function withComplete(p: ProgressV2, id: string, source: LessonProgress['source'] = 'lesson', now = Date.now()): ProgressV2 {
  const l = touch(p, id, source, now);
  if (l.status === 'done' && l.source !== 'legacy-v1') return p;
  // re-completing a legacy lesson upgrades it to real evidence
  return { ...p, lessons: { ...p.lessons, [id]: { ...l, status: 'done', source, completedAt: now } } };
}

// ── live store ──
const ls = (): Store | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
let state: ProgressV2 = (() => {
  const s = ls(); if (!s) return empty();
  const { data, migrated } = loadProgress(s);
  if (migrated) { try { s.setItem(V2_KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ } }
  return data;
})();
let flat = flatten(state);
const subs = new Set<() => void>();
function flatten(p: ProgressV2): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [id, l] of Object.entries(p.lessons)) if (l.status === 'done') o[id] = l.completedAt ?? 1;
  return o;
}
function commit(next: ProgressV2) {
  if (next === state) return;
  state = next; flat = flatten(next);
  try { ls()?.setItem(V2_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  subs.forEach(f => f());
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key !== V2_KEY || !e.newValue) return;
    try { const p = JSON.parse(e.newValue); if (p?.schema === 2) { state = sanitize(p); flat = flatten(state); subs.forEach(f => f()); } } catch { /* ignore */ }
  });
}

export const complete = (id: string, source: LessonProgress['source'] = 'lesson') => commit(withComplete(state, id, source));
export const addEvidence = (id: string, e: Omit<Evidence, 'at'>, source: LessonProgress['source'] = 'lesson') => commit(withEvidence(state, id, e, source));
export const addAttempt = (id: string, kind: 'attempt' | 'hint', source: LessonProgress['source'] = 'lesson') => commit(withAttempt(state, id, kind, source));
export function resetProgress() { commit({ schema: 2, lessons: {}, importedV1At: state.importedV1At ?? Date.now() }); }
export const getProgress = () => state;
/** Replace everything (used by the account import after the learner confirms a preview). */
export const replaceProgress = (p: ProgressV2) => commit(sanitize(p));

const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** id → completedAt, for existing callers. */
export function useProgress(): Record<string, number> { return useSyncExternalStore(sub, () => flat, () => flat); }
export function useProgressV2(): ProgressV2 { return useSyncExternalStore(sub, () => state, () => state); }

// ── merging (account import, spec 07): union completions, never drop richer evidence ──
export function mergeProgress(a: ProgressV2, b: ProgressV2): ProgressV2 {
  const out: Record<string, LessonProgress> = {};
  for (const id of new Set([...Object.keys(a.lessons), ...Object.keys(b.lessons)])) {
    const x = a.lessons[id], y = b.lessons[id];
    if (!x || !y) { out[id] = (x ?? y)!; continue; }
    const seen = new Set<string>();
    const evidence = [...x.evidence, ...y.evidence].filter(e => { const k = e.kind + '@' + e.at; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((p, q) => p.at - q.at).slice(-MAX_EVIDENCE);
    const done = x.status === 'done' || y.status === 'done';
    const real = [x, y].filter(l => l.source !== 'legacy-v1');
    const doneTimes = [x, y].filter(l => l.status === 'done' && l.completedAt).map(l => l.completedAt!);
    out[id] = {
      status: done ? 'done' : 'started',
      source: real.length ? (real.some(l => l.source === 'lab') ? 'lab' : 'lesson') : 'legacy-v1',
      startedAt: Math.min(...[x.startedAt, y.startedAt].filter((t): t is number => !!t)) || undefined,
      completedAt: doneTimes.length ? Math.min(...doneTimes) : undefined,
      attempts: Math.max(x.attempts, y.attempts), hints: Math.max(x.hints, y.hints), evidence,
    };
    if (!isFinite(out[id].startedAt ?? 0)) out[id].startedAt = undefined;
  }
  return { schema: 2, lessons: out, importedV1At: a.importedV1At ?? b.importedV1At };
}

/** What an import would change, for the preview shown before anything is written. */
export function importPreview(local: ProgressV2, remote: ProgressV2) {
  let added = 0, upgraded = 0, evidence = 0, legacy = 0;
  for (const [id, l] of Object.entries(local.lessons)) {
    const r = remote.lessons[id];
    if (!r) { added++; if (l.source === 'legacy-v1') legacy++; }
    else if (l.status === 'done' && r.status !== 'done') upgraded++;
    const have = new Set((r?.evidence ?? []).map(e => e.kind + '@' + e.at));
    evidence += l.evidence.filter(e => !have.has(e.kind + '@' + e.at)).length;
  }
  return { added, upgraded, evidence, legacy };
}
