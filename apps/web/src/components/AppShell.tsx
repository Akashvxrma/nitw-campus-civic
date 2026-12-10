import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { Activity, BookUser, Camera, Footprints, Inbox, LayoutGrid, ListChecks, LogIn, LogOut, Map as MapIcon, Menu, Moon, ScanLine, ShieldCheck, Sparkles, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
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
  // The "More" menu belongs to the page it was opened on, so any navigation closes it.
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menuOpen = menuAt === pathname;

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
      <header className="top" onKeyDown={(e) => e.key === 'Escape' && setMenuAt(null)}>
        <h1>
          <Link to="/" className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">NITW Civic Grid</span>
          </Link>
        </h1>
        {/* Desktop shows every link; on phones "wide" ones live in the tab bar and the rest under More. */}
        <nav id="primary-nav" aria-label="Primary" data-open={menuOpen} onClick={() => setMenuAt(null)}>
          <Link to="/map" className="wide"><MapIcon />Map</Link>
          <Link to="/pulse" className="wide"><Activity />Pulse</Link>
          <Link to="/report" className="wide"><Camera />Report{queuedBadge}</Link>
          <Link to="/my-reports" className="wide"><Inbox />My reports{unreadBadge}</Link>
          <Link to="/zones" className="group"><LayoutGrid />Zones</Link>
          <Link to="/directory" className="wide"><BookUser />Directory</Link>
          <Link to="/explore"><Sparkles />Ask AI</Link>
          <Link to="/scan"><ScanLine />Scan</Link>
          {staff && <Link to="/triage" className="group"><ListChecks />Triage</Link>}
          {staff && <Link to="/patrol"><Footprints />Patrol</Link>}
          {user?.role === 'MODERATOR_ADMIN' && <Link to="/admin"><ShieldCheck />Admin</Link>}
        </nav>
        <div className="session">
          {user ? (
            <>
              <span className="role-badge" title={user.displayName}>{roleLabel(user.role)}</span>
              <button type="button" className="ghost" onClick={onSignOut} aria-label="Sign out" title="Sign out">
                <LogOut size={18} />
              </button>
            </>
          ) : (
            ready && pathname !== '/auth' && (
              <Link to="/auth" search={{ redirect: href }} className="button primary sign-in">
                <LogIn size={18} />Sign in
              </Link>
            )
          )}
          <button type="button" className="ghost" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button type="button" className="ghost menu-toggle" aria-label="More pages" aria-expanded={menuOpen} aria-controls="primary-nav" onClick={() => setMenuAt(menuOpen ? null : pathname)}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Tabs">
        <Link to="/map"><MapIcon />Map</Link>
        <Link to="/pulse"><Activity />Pulse</Link>
        <Link to="/report" className="tab-report"><span className="tab-fab"><Camera /></span>Report{queuedBadge}</Link>
        <Link to="/directory"><BookUser />Directory</Link>
        <Link to="/my-reports"><Inbox />Mine{unreadBadge}</Link>
      </nav>
    </div>
  );
}
