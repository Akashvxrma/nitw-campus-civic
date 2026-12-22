import { ANONYMOUS_AUTHOR } from '@nitw/shared';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { EyeOff, LockKeyhole } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useSession } from '../../lib/session';
import { invalidateUserData } from './api';
import { DevRoleSwitcher } from './DevRoleSwitcher';
import { GoogleSignIn } from './GoogleSignIn';
import { roleLabel } from './roles';

const route = getRouteApi('/auth');

export function AuthPage() {
  const { redirect } = route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const [error, setError] = useState<string | null>(null);

  const onSignedIn = useCallback(() => {
    setError(null);
    void invalidateUserData(queryClient);
    void navigate({ href: redirect ?? '/map', replace: true });
  }, [navigate, queryClient, redirect]);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <header className="board">
          <h1>Sign in</h1>
          <p className="hint">For members of NIT Warangal</p>
        </header>
        {redirect && !user && <p role="status">Sign in with your NITW account to view campus data.</p>}
        {user && (
          <p role="status">
            Signed in as {user.displayName} ({roleLabel(user.role)}).
          </p>
        )}
        <p className="hint">Use your @student.nitw.ac.in or @nitw.ac.in Google account. Other accounts are refused.</p>
        <GoogleSignIn onSignedIn={onSignedIn} onError={setError} />
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <ul className="auth-promises">
          <li><EyeOff size={18} /><span><strong>You can hide your name.</strong> A hidden report shows “{ANONYMOUS_AUTHOR}”; your identity is not written on the report.</span></li>
          <li><LockKeyhole size={18} /><span><strong>Your address is not stored.</strong> The account is matched by a keyed hash of it.</span></li>
        </ul>
        {import.meta.env.DEV && <DevRoleSwitcher onSignedIn={onSignedIn} onError={setError} />}
      </div>
    </div>
  );
}
