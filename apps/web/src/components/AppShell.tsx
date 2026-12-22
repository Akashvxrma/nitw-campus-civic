import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { Activity, BookUser, Camera, FileChartColumn, Footprints, Inbox, LayoutGrid, ListChecks, LogIn, LogOut, Map as MapIcon, Menu, Moon, ScanLine, ShieldCheck, Sparkles, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
  // The menu belongs to the page it was opened on, so any navigation closes it.
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menuOpen = menuAt === pathname;
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  // A 401 that survived one refresh (e.g. PUBLIC_READ_ENABLED=false while signed out) lands on /auth.
  useEffect(() => {
    if (!authRequired) return;
    sessionStore.update({ authRequired: false });
    if (pathname !== '/auth') void navigate({ to: '/auth', search: { redirect: href } });
  }, [authRequired, pathname, href, navigate]);

  useEffect(() => {
    if (!menuOpen) return;
    const outside = (e: PointerEvent) => !header.current?.contains(e.target as Node) && setMenuAt(null);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuAt(null);
      menuButton.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menuOpen]);

  const queuedBadge = queued > 0 && <span className="count-badge" aria-label={`${queued} queued offline`}>{queued}</span>;
  const unreadBadge = unread > 0 && <span className="count-badge" aria-label={`${unread} unread notifications`}>{unread > 99 ? '99+' : unread}</span>;

  const onSignOut = () => {
    setMenuAt(null);
    void signOut().finally(() => void invalidateUserData(queryClient));
  };

  return (
    <div className="app">
      <a href="#content" className="button primary skip">Skip to content</a>
      <header className="top" ref={header}>
        <Link to="/" className="brand"><i aria-hidden="true" />NITW Civic Grid</Link>
        <nav className="top-links" aria-label="Primary">
          <Link to="/map">Map</Link>
          <Link to="/pulse">Pulse</Link>
          <Link to="/zones">Zones</Link>
          <Link to="/directory">Directory</Link>
          <Link to="/explore">Ask AI</Link>
          {staff && <Link to="/triage">Triage</Link>}
        </nav>
        <div className="top-tools">
          <Link to="/report" className="button paint wide"><Camera size={18} />Report{queuedBadge}</Link>
          {ready && !user && pathname !== '/auth' && (
            <Link to="/auth" search={{ redirect: href }} className="button sign-in"><LogIn size={18} />Sign in</Link>
          )}
          <Link to="/my-reports" className="tool wide" aria-label="My reports" title="My reports"><Inbox size={21} />{unreadBadge}</Link>
          <button type="button" className="tool" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <button ref={menuButton} type="button" className="tool" aria-label="More pages" aria-expanded={menuOpen} aria-controls="more-menu" onClick={() => setMenuAt(menuOpen ? null : pathname)}>
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {/* "narrow" items are already in the bar on wide screens. */}
        <nav id="more-menu" className="menu" aria-label="More" hidden={!menuOpen} onClick={(e) => (e.target as Element).closest('a') && setMenuAt(null)}>
          <ul>
            <li className="narrow"><Link to="/zones"><LayoutGrid size={20} />Zones</Link></li>
            <li className="narrow"><Link to="/explore"><Sparkles size={20} />Ask Campus AI</Link></li>
            <li><Link to="/scan"><ScanLine size={20} />Scan a tag</Link></li>
            <li><Link to="/reports"><FileChartColumn size={20} />Thematic reports</Link></li>
          </ul>
          {staff && (
            <div>
              <h2>Staff</h2>
              <ul>
                <li className="narrow"><Link to="/triage"><ListChecks size={20} />Triage</Link></li>
                <li><Link to="/patrol"><Footprints size={20} />Patrol</Link></li>
                {user?.role === 'MODERATOR_ADMIN' && <li><Link to="/admin"><ShieldCheck size={20} />Admin</Link></li>}
              </ul>
            </div>
          )}
          {user && (
            <div className="menu-account">
              <p><strong>{user.displayName}</strong><br /><span className="hint">{roleLabel(user.role)}</span></p>
              <button type="button" onClick={onSignOut}><LogOut size={18} />Sign out</button>
            </div>
          )}
        </nav>
      </header>
      <main id="content" tabIndex={-1}>
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Tabs">
        <Link to="/map"><MapIcon size={21} />Map</Link>
        <Link to="/pulse"><Activity size={21} />Pulse</Link>
        <Link to="/report" className="tab-report"><span className="tab-stone"><Camera size={24} /></span>Report{queuedBadge}</Link>
        <Link to="/directory"><BookUser size={21} />Directory</Link>
        <Link to="/my-reports"><Inbox size={21} />Mine{unreadBadge}</Link>
      </nav>
    </div>
  );
}
