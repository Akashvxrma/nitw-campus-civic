import {
  ARCHIVE_REASONS, MAX_PHOTOS, NOTE_PROOF_CATEGORIES, RESOLUTION_NOTE_MIN,
  type ArchiveReason, type IssueDetail, type IssueStatus, type StatusChangeResult,
} from '@nitw/shared';
import { Wrench } from 'lucide-react';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useSession } from '../../lib/session';
import { useStatusChange } from './queries';
import { uploadAfter } from './upload-after';

/** FR-14/FR-15 controls for in-scope resolvers and moderators. The API re-checks every rule. */
export function ResolverPanel({ issue }: { issue: IssueDetail }) {
  const { user } = useSession();
  const change = useStatusChange(issue.publicId);
  const options = issue.viewer?.allowedNext ?? [];
  const [to, setTo] = useState<IssueStatus | ''>('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<ArchiveReason | ''>('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [ref, setRef] = useState('');
  const [instantFix, setInstantFix] = useState(false);
  const [override, setOverride] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!issue.viewer?.canManage || !options.length) return null;

  const resolving = to === 'Resolved';
  const noteProof = NOTE_PROOF_CATEGORIES.includes(issue.category);
  const admin = user?.role === 'MODERATOR_ADMIN';
  const submit = async () => {
    if (!to) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const afterMedia = resolving ? await uploadAfter(photos) : [];
      const result = (await change.mutateAsync({
        to, note: note.trim(), instantFix, afterMedia, emergencyOverride: override,
        archiveReason: to === 'Archived' && reason ? reason : undefined, resolutionRef: ref.trim() || undefined,
      })) as StatusChangeResult;
      if (result.overrideRequested) setNotice('Override requested. A second moderator must approve it from /admin before this is resolved.');
      setTo('');
      setNote('');
      setPhotos([]);
    } catch (error) {
      setProblem(userMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="resolver card"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2><Wrench size={18} />Update status</h2>
      <label>Move to
        <select value={to} onChange={(e) => setTo(e.target.value as IssueStatus)} required>
          <option value="">Choose…</option>
          {options.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      {to === 'Archived' && (
        <label>Reason
          <select value={reason} onChange={(e) => setReason(e.target.value as ArchiveReason)} required>
            <option value="">Choose…</option>
            {ARCHIVE_REASONS.map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
          </select>
        </label>
      )}
      {resolving && (
        <label>AFTER photo{noteProof ? ' (or a resolution note below)' : ' (required)'}
          <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, MAX_PHOTOS))} />
        </label>
      )}
      {resolving && noteProof && <label>Diagnostic reference<input value={ref} maxLength={120} onChange={(e) => setRef(e.target.value)} placeholder="Ticket or meter reading" /></label>}
      <label>Note{resolving ? ` (at least ${RESOLUTION_NOTE_MIN} characters for a note-only or instant fix)` : ''}
        <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {resolving && issue.status === 'Open' && (
        <label className="check"><input type="checkbox" checked={instantFix} onChange={(e) => setInstantFix(e.target.checked)} /> Fixed on the spot (instant fix)</label>
      )}
      {resolving && admin && (
        <label className="check"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} /> Emergency override: no photo yet (needs a second moderator; flags “Pending photo proof”)</label>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {notice && <p role="status">{notice}</p>}
      <button type="submit" className="primary" disabled={!to || busy}>{busy ? 'Saving…' : 'Save status'}</button>
    </form>
  );
}
