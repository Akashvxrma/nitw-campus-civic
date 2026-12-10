import type { Department, DirectoryEntry } from '@nitw/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { api } from '../../lib/api-client';
import { unwrap, userMessage } from '../../lib/errors';
import { useSession } from '../../lib/session';

export const DEPARTMENT_LABELS: Record<Department, string> = {
  CAMPUS_SERVICES: 'Campus services', HOSTELS: 'Hostels', ESTATE: 'Estate', CISC: 'CISC', DISPENSARY: 'Dispensary',
  SECURITY: 'Security', HELPLINES: 'Helplines',
};

const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { dateStyle: 'medium' });

export function EntryCard({ entry }: { entry: DirectoryEntry }) {
  const { user } = useSession();
  const [copied, setCopied] = useState(false);
  const report = useMutation({
    mutationFn: () => unwrap(api.api.directory[':contactId'].flag.$post({ param: { contactId: entry.id }, json: { note: '' } })),
  });
  const reference = [entry.officeName, entry.roleTitle, entry.phone, entry.verified ? entry.email : null].filter(Boolean).join(' · ');

  return (
    <li>
      <h2>{entry.officeName}</h2>
      <p>{entry.roleTitle}{entry.officerName ? ` · ${entry.officerName}` : ''}</p>
      <p className="hint">
        {[DEPARTMENT_LABELS[entry.department], entry.zoneCode, entry.tier ? `Tier ${entry.tier} · resolves in ${entry.slaResolveHours} h` : null].filter(Boolean).join(' · ')}
      </p>
      {entry.phone && <p>{entry.phone}</p>}
      {entry.email && <p>{entry.email}</p>}
      <p className="hint">{entry.verifiedAt ? `✓ Verified ${day(entry.verifiedAt)}` : '⚠ Not yet confirmed by the institute'}</p>
      <div className="actions">
        {entry.phone && <a className="button primary" href={`tel:${entry.phone.replaceAll(' ', '')}`}>Call</a>}
        {/* An unconfirmed address is never a one-tap link. */}
        {entry.email && entry.verified && <a className="button" href={`mailto:${entry.email}`}>Email</a>}
        <button type="button" onClick={() => void navigator.clipboard.writeText(reference).then(() => setCopied(true), () => setCopied(false))}>
          {copied ? 'Copied' : 'Copy reference'}
        </button>
        {user ? (
          <button type="button" className="ghost" disabled={report.isPending || report.isSuccess} onClick={() => report.mutate()}>
            {report.isSuccess ? 'Reported to moderators' : 'Report wrong contact info'}
          </button>
        ) : (
          <Link to="/auth" search={{ redirect: '/directory' }}>Sign in to report wrong info</Link>
        )}
      </div>
      {report.error && <p className="problem" role="alert">{userMessage(report.error)}</p>}
    </li>
  );
}
