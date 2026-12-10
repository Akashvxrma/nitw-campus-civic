import { USER_ROLES, type UserRole } from '@nitw/shared';
import { ChevronDown, FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../../lib/errors';
import { roleLabel } from './roles';
import { devSignIn } from './api';

type Props = { onSignedIn: () => void; onError: (message: string) => void };

/** Dev builds only (tree-shaken from production). The API also 404s unless DEV_AUTH_BYPASS=true. */
export function DevRoleSwitcher({ onSignedIn, onError }: Props) {
  const [busy, setBusy] = useState<UserRole | null>(null);

  const pick = (role: UserRole) => {
    setBusy(role);
    devSignIn(role)
      .then(onSignedIn)
      .catch((err: unknown) =>
        onError(err instanceof ApiError && err.status === 404 ? 'Dev login is off. Set DEV_AUTH_BYPASS=true for the local API.' : String((err as Error).message)),
      )
      .finally(() => setBusy(null));
  };

  return (
    <section className="auth-dev" aria-labelledby="dev-login">
      <details open>
        <summary>
          <FlaskConical size={16} />
          <h2 id="dev-login">Dev quick sign-in</h2>
          <ChevronDown size={16} className="auth-chevron" />
        </summary>
        <p className="hint">Local only. Signs in as a seeded test account.</p>
        <div className="auth-roles">
          {USER_ROLES.map((role) => (
            <button key={role} type="button" disabled={busy !== null} onClick={() => pick(role)}>
              {busy === role ? 'Signing in…' : roleLabel(role)}
            </button>
          ))}
        </div>
      </details>
    </section>
  );
}
