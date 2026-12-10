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

  const queuedBadge = queued > 0 && <span className="queue-badge" aria-label={`${queued} queued offline`}>{queued}</span>;
  const unreadBadge = unread > 0 && <span className="queue-badge" aria-label={`${unread} unread notifications`}>{unread > 99 ? '99+' : unread}</span>;

  const onSignOut = () => {
    void signOut().finally(() => void invalidateUserData(queryClient));
  };

  return (
    <div className="app">
      <header className="top">
        <h1><Link to="/">NITW Civic Grid</Link></h1>
        {/* Desktop shows everything; on phones the links marked "wide" move to the bottom tab bar. */}
        <nav aria-label="Primary">
          <Link to="/map" className="wide">Map</Link>
          <Link to="/pulse" className="wide">Pulse</Link>
          <Link to="/report" className="wide">Report{queuedBadge}</Link>
          <Link to="/zones">Zones</Link>
          <Link to="/explore">Ask AI</Link>
          <Link to="/directory" className="wide">Directory</Link>
          <Link to="/my-reports" className="wide">My reports{unreadBadge}</Link>
          {staff && <Link to="/triage">Triage</Link>}
          {staff && <Link to="/patrol">Patrol</Link>}
          {user?.role === 'MODERATOR_ADMIN' && <Link to="/admin">Admin</Link>}
          <Link to="/scan">Scan</Link>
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
      <nav className="tabbar" aria-label="Tabs">
        <Link to="/map">Map</Link>
        <Link to="/pulse">Pulse</Link>
        <Link to="/report" className="tab-report">Report{queuedBadge}</Link>
        <Link to="/directory">Directory</Link>
        <Link to="/my-reports">Mine{unreadBadge}</Link>
      </nav>
    </div>
  );
}
