import { DISPUTE_NOTE_MIN, type IssueDetail } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { watch } from '../../lib/watchlist';
import { useObserve, useVerify } from './queries';

/** FR-12 "I saw it too" and FR-16 Verify fix / Still broken, offered only when the API says the viewer may. */
export function CommunityActions({ issue }: { issue: IssueDetail }) {
  const observe = useObserve(issue.publicId);
  const verify = useVerify(issue.publicId);
  const [anonymous, setAnonymous] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  const viewer = issue.viewer;
  const error = observe.error ?? verify.error;

  if (!viewer) {
    return (
      <section className="community" aria-label="Community">
        <p>
          <Link to="/auth" search={{ redirect: `/i/${issue.publicId}` }}>Sign in</Link> to confirm this issue or verify a fix.
        </p>
      </section>
    );
  }

  const resolved = issue.status === 'Resolved';
  return (
    <section className="community card" aria-label="Community">
      {!resolved && (
        viewer.canObserve ? (
          <button type="button" className="primary witness" disabled={observe.isPending}
            onClick={() => observe.mutate({ note: '', isPseudonymous: anonymous, media: [] }, {
              onSuccess: () => { if (anonymous) watch({ publicId: issue.publicId, title: issue.title, kind: 'observed' }); },
            })}>
            <Eye size={20} />I saw it too <span className="count mono">{issue.observationCount}</span>
          </button>
        ) : (
          <p className="community-state">
            {viewer.isCreator ? 'You reported this.' : viewer.hasObserved ? 'You confirmed this.' : 'Corroboration is closed for you here.'}{' '}
            {issue.observationCount} {issue.observationCount === 1 ? 'person has' : 'people have'} reported it.
          </p>
        )
      )}
      {resolved && viewer.canVerify && (
        <div className="verify" role="group" aria-label="Was it fixed?">
          <p>Is it actually fixed? Your vote counts once per fix.</p>
          <div className="verify-buttons">
            <button type="button" className="ok" disabled={verify.isPending}
              onClick={() => verify.mutate({ verdict: 'VERIFIED', note: '', isPseudonymous: anonymous })}><Check size={18} />Verify fix</button>
            <button type="button" className="bad" aria-expanded={disputing} onClick={() => setDisputing(!disputing)}><X size={18} />Still broken</button>
          </div>
          {disputing && (
            <form onSubmit={(e) => {
              e.preventDefault();
              verify.mutate({ verdict: 'STILL_BROKEN', note: note.trim(), isPseudonymous: anonymous }, { onSuccess: () => setDisputing(false) });
            }}>
              <label>What is still wrong?
                <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} required minLength={DISPUTE_NOTE_MIN} />
              </label>
              <p className="hint">A fresh photo helps: tap “I saw it too” after a reopen to add one.</p>
              <button type="submit" className="bad" disabled={verify.isPending || note.trim().length < DISPUTE_NOTE_MIN}>Report still broken</button>
            </form>
          )}
        </div>
      )}
      {resolved && !viewer.canVerify && (
        <p className="community-state">
          {viewer.hasVoted ? 'You voted on this fix.' : 'Verification is for students and staff who did not resolve it.'} {issue.verifiedCount} verified · {issue.disputedCount} disputed.
        </p>
      )}
      {(viewer.canObserve || viewer.canVerify) && (
        <label className="check">
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /> <EyeOff size={16} />Hide my name on this
        </label>
      )}
      {error && <p className="problem" role="alert">{userMessage(error)}</p>}
    </section>
  );
}
