// Send now, or queue and send when the network returns.
import type { CreatedIssue } from '@nitw/shared';
import { listDrafts, removeDraft, saveDraft, type Draft } from './db';
import { isOffline, isRetryable, sendDraft } from './send';

export type Submitted = { status: 'sent'; issue: CreatedIssue } | { status: 'queued' };
type Deps = { send?: (draft: Draft) => Promise<CreatedIssue>; online?: () => boolean };

export function createOutbox({ send = sendDraft, online = () => navigator.onLine }: Deps = {}) {
  let drafts: Draft[] = [];
  let flushing: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  async function reload() {
    drafts = await listDrafts();
    listeners.forEach((l) => l());
  }

  async function queue(draft: Draft): Promise<Submitted> {
    await saveDraft(draft);
    await reload();
    return { status: 'queued' };
  }

  async function submit(draft: Draft): Promise<Submitted> {
    if (!online()) return queue(draft);
    try {
      return { status: 'sent', issue: await send(draft) };
    } catch (error) {
      // A refusal (422, 429...) goes back to the form; only connectivity trouble is queued.
      if (isOffline(error)) return queue(draft);
      throw error;
    }
  }

  async function drain(userId: string) {
    for (const draft of await listDrafts()) {
      if (!online()) return;
      if (draft.userId !== userId || draft.error) continue;
      try {
        await send(draft);
        await removeDraft(draft.draftId);
      } catch (error) {
        if (isRetryable(error)) return;
        await saveDraft({ ...draft, error: error instanceof Error ? error.message : 'Rejected' });
      }
      await reload();
    }
  }

  return {
    submit,
    reload,
    /** Overlapping triggers share one pass, so a draft is never sent twice at once. */
    flush(userId: string): Promise<void> {
      flushing ??= drain(userId).finally(() => (flushing = null));
      return flushing;
    },
    async discard(draftId: string) {
      await removeDraft(draftId);
      await reload();
    },
    snapshot: () => drafts,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
