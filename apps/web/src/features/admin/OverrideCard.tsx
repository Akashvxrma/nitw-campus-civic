import { RESOLUTION_NOTE_MIN, type PendingOverride } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useApproveOverride } from './queries';

/** FR-15: the second moderator's half of an emergency override. */
export function OverrideCard({ request }: { request: PendingOverride }) {
  const approve = useApproveOverride(request.publicId);
  const [note, setNote] = useState('');
  return (
    <li className="notice">
      <Link className="triage-id" to="/i/$issueId" params={{ issueId: request.publicId }}>{request.publicId}</Link>
      <p><strong>{request.title}</strong></p>
      <p className="hint">{request.requestedBy} asked to resolve without an AFTER photo: “{request.note}”</p>
      {request.canApprove ? (
        <>
          <label>Your note (at least {RESOLUTION_NOTE_MIN} characters)<textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button type="button" className="primary" disabled={approve.isPending || note.trim().length < RESOLUTION_NOTE_MIN}
            onClick={() => approve.mutate({ to: 'Resolved', note: note.trim(), instantFix: request.status === 'Open', afterMedia: [], emergencyOverride: true })}>
            Approve and resolve
          </button>
        </>
      ) : (
        <p>Waiting for a second moderator. You cannot approve your own request.</p>
      )}
      {approve.error && <p className="problem" role="alert">{userMessage(approve.error)}</p>}
    </li>
  );
}
