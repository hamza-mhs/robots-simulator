// Workspace drafts: revisions, conflict → duplicate (never overwrite), validation. Real IndexedDB API
// via fake-indexeddb.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { _resetForTests, createDoc, deleteDoc, getDoc, listDocs, renameDoc, saveDoc } from '../src/workspace/drafts';

const data = (n: number) => ({ parts: [{ kind: 'resistor', id: 'r' + n }], code: '// v' + n });
beforeEach(() => { globalThis.indexedDB = new IDBFactory(); _resetForTests(); });

describe('workspace drafts', () => {
  it('creates, lists newest first, renames, deletes', async () => {
    const a = await createDoc('First', data(1), 1);
    const b = await createDoc('  ', data(2), 2);
    expect(b.title).toBe('Untitled circuit');
    expect((await listDocs()).map(d => d.id)).toEqual([b.id, a.id]);
    await renameDoc(a.id, 'Renamed');
    expect((await getDoc(a.id))!.title).toBe('Renamed');
    await deleteDoc(b.id);
    expect(await listDocs()).toHaveLength(1);
  });
  it('save at the expected revision bumps it', async () => {
    const a = await createDoc('A', data(1));
    const r = await saveDoc(a.id, data(2), 1);
    expect(r.status).toBe('saved');
    if (r.status === 'saved') expect(r.doc.revision).toBe(2);
  });
  it('a stale save never overwrites: it becomes a conflict copy and both survive', async () => {
    const a = await createDoc('Robot', data(1));
    await saveDoc(a.id, data(2), 1);            // tab 1 saves (rev 2)
    const r = await saveDoc(a.id, data(3), 1);  // tab 2 still thinks rev 1
    expect(r.status).toBe('conflict');
    if (r.status !== 'conflict') return;
    expect(r.current.data.code).toBe('// v2');
    expect(r.copy.title).toBe('Robot (conflict copy)');
    expect(r.copy.conflictOf).toBe(a.id);
    const all = await listDocs();
    expect(all).toHaveLength(2);
    expect((await getDoc(a.id))!.data.code).toBe('// v2');
    expect((await getDoc(r.copy.id))!.data.code).toBe('// v3');
  });
  it('saving a deleted doc reports missing', async () => {
    const a = await createDoc('Gone', data(1)); await deleteDoc(a.id);
    expect((await saveDoc(a.id, data(2), 1)).status).toBe('missing');
  });
  it('rejects data that is not a circuit, and oversize documents', async () => {
    await expect(createDoc('x', { parts: 'nope' } as never)).rejects.toThrow();
    await expect(createDoc('x', { parts: [], code: 'x'.repeat(2_100_000) })).rejects.toThrow(/too large/);
  });
});
