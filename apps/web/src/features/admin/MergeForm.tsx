import { isPublicId } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { Merge } from 'lucide-react';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useMerge } from './queries';

/** FR-13: B (the duplicate) goes into A (the canonical issue). */
export function MergeForm() {
  const merge = useMerge();
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [crossZone, setCrossZone] = useState(false);
  const from = source.trim().toUpperCase();
  const into = target.trim().toUpperCase();

  return (
    <form className="panel" aria-label="Merge duplicates"
      onSubmit={(e) => {
        e.preventDefault();
        merge.mutate({ sourcePublicId: from, targetPublicId: into, confirmCrossZone: crossZone, note: '' });
      }}>
      <h2 className="section-title"><Merge size={18} />Merge duplicates</h2>
      <div className="toolbar">
        <label>Duplicate (will be archived)<input value={source} onChange={(e) => setSource(e.target.value)} placeholder="NITW-INFRA-…" required /></label>
        <label>Canonical (keeps everything)<input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="NITW-INFRA-…" required /></label>
      </div>
      <label className="check"><input type="checkbox" checked={crossZone} onChange={(e) => setCrossZone(e.target.checked)} /> I confirm a merge across two zones</label>
      <button type="submit" className="primary" disabled={merge.isPending || !isPublicId(from) || !isPublicId(into) || from === into}><Merge size={18} />Merge</button>
      {merge.data && (
        <p role="status">
          Merged {merge.data.sourcePublicId} into{' '}
          <Link to="/i/$issueId" params={{ issueId: merge.data.targetPublicId }}>{merge.data.targetPublicId}</Link> ({merge.data.observationCount} saw it).
        </p>
      )}
      {merge.error && <p className="problem" role="alert">{userMessage(merge.error)}</p>}
    </form>
  );
}
