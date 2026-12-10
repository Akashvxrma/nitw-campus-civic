import { Link, Outlet } from '@tanstack/react-router';
import { useTheme } from '../lib/theme';

export function AppShell() {
  const { theme, toggle } = useTheme();
  return (
    <div className="app">
      <header className="top">
        <h1>NITW Civic Grid</h1>
        <nav aria-label="Primary">
          <Link to="/map">Map</Link>
          <Link to="/">Status</Link>
        </nav>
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
