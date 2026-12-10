import { ARCHIVE_REASONS, isVideoType, SUSPEND_MAX_DAYS, type ArchiveReason, type ModerationItem } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { Ban, Eye, RotateCcw, UserX } from 'lucide-react';
import { useState } from 'react';
import { apiBaseUrl } from '../../lib/api-client';
import { userMessage } from '../../lib/errors';
import { useModerate } from './queries';

export function ModerationCard({ item }: { item: ModerationItem }) {
  const moderate = useModerate(item.publicId);
  const [shown, setShown] = useState(false);
  const [reason, setReason] = useState<ArchiveReason>('SPAM');
  const [note, setNote] = useState('');
  const [days, setDays] = useState(3);
  const text = note.trim();

  return (
    <li className="notice" data-unread={item.moderationState === 'flagged'}>
      <p className="strip">
        <Link className="triage-id" to="/i/$issueId" params={{ issueId: item.publicId }}>{item.publicId}</Link>
        <span className="badge">{item.moderationState === 'flagged' ? 'HIDDEN' : 'VISIBLE'}</span>
      </p>
      <p><strong>{item.title}</strong></p>
      {item.description && <p>{item.description}</p>}
      <p className="hint">{item.flagCount} flags: {Object.entries(item.reasons).map(([r, n]) => `${r.replace('_', ' ')} ×${n}`).join(', ')}</p>
      {item.notes.map((n, i) => <p key={i} className="hint">“{n}”</p>)}
      {item.evidence.length > 0 && !shown && <button type="button" onClick={() => setShown(true)}><Eye size={16} />Reveal {item.evidence.length} attachment(s)</button>}
      {shown && (
        <div className="mod-media">
          {item.evidence.map((e) =>
            isVideoType(e.mediaType)
              ? <video key={e.url} src={new URL(e.url, apiBaseUrl).href} controls preload="metadata" />
              : <img key={e.url} src={new URL(e.url, apiBaseUrl).href} alt={`${e.phase} evidence`} />,
          )}
        </div>
      )}
      <label>Moderator note<textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="actions">
        <button type="button" className="primary" disabled={moderate.isPending} onClick={() => moderate.mutate({ action: 'restore', note: text })}><RotateCcw size={16} />Restore</button>
        <select aria-label="Reason code" value={reason} onChange={(e) => setReason(e.target.value as ArchiveReason)}>
          {ARCHIVE_REASONS.map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
        </select>
        <button type="button" disabled={moderate.isPending} onClick={() => moderate.mutate({ action: 'reject', reasonCode: reason, note: text })}><Ban size={16} />Reject</button>
      </div>
      {item.isPseudonymous ? (
        <p className="hint">Anonymous report: the author cannot be suspended from here.</p>
      ) : (
        <div className="actions">
          <select aria-label="Suspension length" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[1, 3, 7, SUSPEND_MAX_DAYS].map((d) => <option key={d} value={d}>{d} days</option>)}
          </select>
          <button type="button" disabled={moderate.isPending || text.length < 5} onClick={() => moderate.mutate({ action: 'suspend', days, note: text })}>
            <UserX size={16} />Suspend author
          </button>
        </div>
      )}
      {moderate.isSuccess && moderate.variables.action === 'suspend' && <p role="status">Author suspended.</p>}
      {moderate.error && <p className="problem" role="alert">{userMessage(moderate.error)}</p>}
    </li>
  );
}
