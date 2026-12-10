// On-device only. `frames` is a 60 s rolling buffer; `candidates` wait here for the post-walk review.
import { PATROL, type Position } from '@nitw/shared/spatial';

export const PATROL_DB = 'nitw-patrol-buffer';
const CANDIDATE_TTL_MS = 48 * 3600_000;

export type Frame = { at: number; data: ArrayBuffer; sharpness: number; point: Position };
export type Candidate = { id: string; ownerId: string; patrolId: string; at: number; point: Position; data: ArrayBuffer };

type StoreName = 'frames' | 'candidates';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PATROL_DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('frames', { keyPath: 'at' });
      request.result.createObjectStore('candidates', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(name: StoreName, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(name, mode);
      const request = work(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function pushFrame(frame: Frame): Promise<void> {
  await run('frames', 'readwrite', (s) => s.put(frame));
  await run('frames', 'readwrite', (s) => s.delete(IDBKeyRange.upperBound(frame.at - PATROL.bufferMs)));
}

export const framesSince = (at: number) => run('frames', 'readonly', (s) => s.getAll(IDBKeyRange.lowerBound(at))) as Promise<Frame[]>;
export const clearFrames = async (): Promise<void> => void (await run('frames', 'readwrite', (s) => s.clear()));

export const saveCandidate = async (c: Candidate): Promise<void> => void (await run('candidates', 'readwrite', (s) => s.put(c)));
export const removeCandidate = async (id: string): Promise<void> => void (await run('candidates', 'readwrite', (s) => s.delete(id)));

/** Someone else's frames, and stale ones, are deleted rather than shown. */
export async function listCandidates(ownerId: string, now = Date.now()): Promise<Candidate[]> {
  const all = (await run('candidates', 'readonly', (s) => s.getAll())) as Candidate[];
  const keep = all.filter((c) => c.ownerId === ownerId && now - c.at < CANDIDATE_TTL_MS);
  for (const stale of all.filter((c) => !keep.includes(c))) await removeCandidate(stale.id);
  return keep.sort((a, b) => a.at - b.at);
}

export const forgetPatrol = () => void globalThis.indexedDB?.deleteDatabase(PATROL_DB);
