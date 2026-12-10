import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useSession } from '../../lib/session';

/** Hides the console from everyone else; the API enforces MODERATOR_ADMIN on every call. */
export function AdminGate({ redirect, children }: { redirect: string; children: ReactNode }) {
  const { user, ready } = useSession();
  if (!ready) return <p className="page-state" role="status">Loading…</p>;
  if (user?.role !== 'MODERATOR_ADMIN') {
    return (
      <div className="page-state">
        <p>This console is for moderators.</p>
        {!user && <Link to="/auth" search={{ redirect }}>Sign in</Link>}
      </div>
    );
  }
  return children;
}
