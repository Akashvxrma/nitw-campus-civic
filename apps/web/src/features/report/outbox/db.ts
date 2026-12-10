// IndexedDB outbox. Holds only redacted, compressed media, as ArrayBuffers (Safari mishandles stored Blobs).
import type { CreateIssueInput, MediaType } from '@nitw/shared';

export const DB_NAME = 'nitw-civic-outbox';
export const MAX_DRAFTS = 20;
const STORE = 'drafts';

export type DraftFile = { data: ArrayBuffer; type: MediaType; width?: number; height?: number };
export type Draft = {
  draftId: string;
  /** Only this account may send it. */
  userId: string;
  createdAt: number;
  fields: Omit<CreateIssueInput, 'draftId' | 'media' | 'turnstileToken'>;
  files: DraftFile[];
  /** Set when the server refused it; it is not retried. */
  error?: string;
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'draftId' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const listDrafts = async (): Promise<Draft[]> =>
  ((await run('readonly', (s) => s.getAll())) as Draft[]).sort((a, b) => a.createdAt - b.createdAt);

export const removeDraft = async (draftId: string): Promise<void> => void (await run('readwrite', (s) => s.delete(draftId)));

export async function saveDraft(draft: Draft): Promise<void> {
  const drafts = await listDrafts();
  if (drafts.length >= MAX_DRAFTS && !drafts.some((d) => d.draftId === draft.draftId)) {
    throw new Error(`The offline queue is full (${MAX_DRAFTS}). Reconnect to send or discard some drafts.`);
  }
  await run('readwrite', (s) => s.put(draft));
}
