import { Outlet } from '@tanstack/react-router';

export function AppShell() {
  return (
    <>
      <header>
        <h1>NITW Campus Civic Grid</h1>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
