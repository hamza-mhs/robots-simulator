// Workspace drafts in IndexedDB (spec 07): named, revisioned documents that live on this device.
//
// Every save names the revision it was based on. If another tab saved in between, nothing is
// overwritten: the incoming version is kept as a separate "conflict copy" and both are shown, so a
// learner never silently loses work. The same expected-revision rule is what the server RPC
// `save_document` enforces once sign-in is configured (supabase/migrations).
//
// Ownership: these documents belong to this browser profile. Signing in does not upload them
// unless the learner chooses to (see the account page).

export type DocKind = 'circuit';
export interface CircuitData { parts: unknown[]; code: string }
export interface WorkspaceDoc {
  id: string;
  kind: DocKind;
  title: string;
  data: CircuitData;
  revision: number;
  createdAt: number;
  updatedAt: number;
  conflictOf?: string;
}
export type SaveResult =
  | { status: 'saved'; doc: WorkspaceDoc }
  | { status: 'conflict'; current: WorkspaceDoc; copy: WorkspaceDoc }
  | { status: 'missing' };

const DB = 'circuitlab-workspace';
const STORE = 'docs';
const MAX_BYTES = 2_000_000; // per document; a full breadboard is ~30 kB

export const newId = () => (globalThis.crypto?.randomUUID?.() ?? 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2));

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('This browser has no IndexedDB (private mode?). Drafts can\'t be saved here.')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('updatedAt', 'updatedAt'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('Could not open the workspace database.'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
/** Test hook: forget the open connection (fake-indexeddb resets between tests). */
export function _resetForTests() { dbp = null; }

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('aborted')); });

function validate(data: CircuitData) {
  if (!data || !Array.isArray(data.parts) || typeof data.code !== 'string') throw new Error('That isn\'t a circuit document.');
  if (JSON.stringify(data).length > MAX_BYTES) throw new Error('This circuit is too large to save (over 2 MB).');
}
// eslint-disable-next-line no-control-regex -- stripping control characters from titles is the point
const cleanTitle = (t: string) => (t.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) || 'Untitled circuit');

export async function listDocs(): Promise<WorkspaceDoc[]> {
  const d = await db();
  const all = await req(d.transaction(STORE).objectStore(STORE).getAll()) as WorkspaceDoc[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getDoc(id: string): Promise<WorkspaceDoc | undefined> {
  const d = await db();
  return (await req(d.transaction(STORE).objectStore(STORE).get(id))) as WorkspaceDoc | undefined;
}
export async function createDoc(title: string, data: CircuitData, now = Date.now()): Promise<WorkspaceDoc> {
  validate(data);
  const doc: WorkspaceDoc = { id: newId(), kind: 'circuit', title: cleanTitle(title), data, revision: 1, createdAt: now, updatedAt: now };
  const d = await db(); const t = d.transaction(STORE, 'readwrite');
  t.objectStore(STORE).add(doc); await done(t);
  return doc;
}

/** Save over `id` only if it is still at `expectedRevision`; otherwise keep both. One transaction. */
export async function saveDoc(id: string, data: CircuitData, expectedRevision: number, now = Date.now()): Promise<SaveResult> {
  validate(data);
  const d = await db(); const t = d.transaction(STORE, 'readwrite'); const s = t.objectStore(STORE);
  const cur = (await req(s.get(id))) as WorkspaceDoc | undefined;
  let out: SaveResult;
  if (!cur) out = { status: 'missing' };
  else if (cur.revision !== expectedRevision) {
    const copy: WorkspaceDoc = { id: newId(), kind: cur.kind, title: cleanTitle(cur.title + ' (conflict copy)'), data, revision: 1, createdAt: now, updatedAt: now, conflictOf: cur.id };
    s.add(copy);
    out = { status: 'conflict', current: cur, copy };
  } else {
    const doc = { ...cur, data, revision: cur.revision + 1, updatedAt: now };
    s.put(doc);
    out = { status: 'saved', doc };
  }
  await done(t);
  return out;
}
export async function renameDoc(id: string, title: string): Promise<void> {
  const d = await db(); const t = d.transaction(STORE, 'readwrite'); const s = t.objectStore(STORE);
  const cur = (await req(s.get(id))) as WorkspaceDoc | undefined;
  if (cur) s.put({ ...cur, title: cleanTitle(title), updatedAt: Date.now() });
  await done(t);
}
export async function deleteDoc(id: string): Promise<void> {
  const d = await db(); const t = d.transaction(STORE, 'readwrite');
  t.objectStore(STORE).delete(id); await done(t);
}
export async function deleteAllDocs(): Promise<void> {
  const d = await db(); const t = d.transaction(STORE, 'readwrite');
  t.objectStore(STORE).clear(); await done(t);
}

// ── sandbox bridge: the sandbox autosaves to localStorage; these move it in and out of a doc ──
export const SANDBOX_KEY = 'circuitlab-sandbox-v1';
export const OPEN_DOC_KEY = 'circuitlab-sandbox-doc'; // { id, revision } of the doc the sandbox was opened from
export function snapshotSandbox(): CircuitData {
  let parts: unknown[] = [], code = '';
  try { parts = JSON.parse(localStorage.getItem(SANDBOX_KEY) || '[]'); } catch { parts = []; }
  try { code = localStorage.getItem(SANDBOX_KEY + '-code') || ''; } catch { code = ''; }
  return { parts: Array.isArray(parts) ? parts : [], code };
}
export function loadIntoSandbox(doc: WorkspaceDoc) {
  localStorage.setItem(SANDBOX_KEY, JSON.stringify(doc.data.parts));
  localStorage.setItem(SANDBOX_KEY + '-code', doc.data.code);
  localStorage.setItem(OPEN_DOC_KEY, JSON.stringify({ id: doc.id, revision: doc.revision, title: doc.title }));
}
export function openDocRef(): { id: string; revision: number; title: string } | null {
  try { const r = JSON.parse(localStorage.getItem(OPEN_DOC_KEY) || 'null'); return r && typeof r.id === 'string' ? r : null; } catch { return null; }
}
export function setOpenDocRef(r: { id: string; revision: number; title: string } | null) {
  try { if (r) localStorage.setItem(OPEN_DOC_KEY, JSON.stringify(r)); else localStorage.removeItem(OPEN_DOC_KEY); } catch { /* storage unavailable */ }
}
