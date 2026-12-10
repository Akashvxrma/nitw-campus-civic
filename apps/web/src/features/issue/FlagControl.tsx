import { FLAG_REASONS, type FlagReason, type IssueDetail } from '@nitw/shared';
import { Flag } from 'lucide-react';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useFlag } from './queries';

const LABELS: Record<FlagReason, string> = { SPAM: 'Spam', INAPPROPRIATE: 'Inappropriate', PRIVATE_SPACE: 'Shows a private space' };

/** FR-27: any signed-in member can flag once; three flags hide the media until a moderator looks. */
export function FlagControl({ issue }: { issue: IssueDetail }) {
  const flag = useFlag(issue.publicId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<FlagReason>('SPAM');
  const [note, setNote] = useState('');
  if (!issue.viewer || issue.mergedIntoPublicId || issue.moderationState === 'rejected') return null;
  if (issue.viewer.hasFlagged) return <p className="hint">You flagged this report for moderators.</p>;
  return (
    <div className="flagging">
      <button type="button" className="ghost" aria-expanded={open} onClick={() => setOpen(!open)}><Flag size={16} />Flag this report</button>
      {open && (
        <form className="verify" onSubmit={(e) => { e.preventDefault(); flag.mutate({ reason, note: note.trim() }); }}>
          <label>Why?
            <select value={reason} onChange={(e) => setReason(e.target.value as FlagReason)}>
              {FLAG_REASONS.map((r) => <option key={r} value={r}>{LABELS[r]}</option>)}
            </select>
          </label>
          <label>Details (optional)<input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
          <button type="submit" disabled={flag.isPending}>Send flag</button>
        </form>
      )}
      {flag.error && <p className="problem" role="alert">{userMessage(flag.error)}</p>}
    </div>
  );
}
