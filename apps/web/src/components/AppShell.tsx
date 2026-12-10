import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { invalidateUserData, signOut } from '../features/auth/api';
import { roleLabel } from '../features/auth/roles';
import { useInbox } from '../features/my-reports/queries';
import { useDrafts } from '../features/report/outbox';
import { sessionStore, useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

export function AppShell() {
  const { theme, toggle } = useTheme();
  const { user, ready, authRequired } = useSession();
  const { pathname, href } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const queued = useDrafts().length;
  const unread = useInbox().data?.unread ?? 0;
  const staff = user?.role === 'RESOLVER' || user?.role === 'MODERATOR_ADMIN';

  // A 401 that survived one refresh (e.g. PUBLIC_READ_ENABLED=false while signed out) lands on /auth.
  useEffect(() => {
    if (!authRequired) return;
    sessionStore.update({ authRequired: false });
    if (pathname !== '/auth') void navigate({ to: '/auth', search: { redirect: href } });
  }, [authRequired, pathname, href, navigate]);

  const onSignOut = () => {
    void signOut().finally(() => void invalidateUserData(queryClient));
  };

  return (
    <div className="app">
      <header className="top">
        <h1>NITW Civic Grid</h1>
        <nav aria-label="Primary">
          <Link to="/report">
            Report
            {queued > 0 && (
              <span className="queue-badge" aria-label={`${queued} queued offline`}>
                {queued}
              </span>
            )}
          </Link>
          <Link to="/map">Map</Link>
          {staff && <Link to="/triage">Triage</Link>}
          <Link to="/my-reports">
            <span className="nav-wide">My reports</span>
            <span className="nav-narrow">Mine</span>
            {unread > 0 && (
              <span className="queue-badge" aria-label={`${unread} unread notifications`}>
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Link>
          <Link to="/scan">Scan</Link>
          <Link to="/">Status</Link>
        </nav>
        {user ? (
          <div className="session">
            <span className="role-badge" title={user.displayName}>
              {roleLabel(user.role)}
            </span>
            <button type="button" className="ghost" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        ) : (
          ready && pathname !== '/auth' && (
            <Link to="/auth" search={{ redirect: href }} className="sign-in">
              Sign in
            </Link>
          )
        )}
        <button type="button" className="ghost" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
          {theme === 'dark' ? '☀' : '☾'}
        </button>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
