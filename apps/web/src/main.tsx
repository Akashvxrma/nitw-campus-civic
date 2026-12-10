import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { restoreSession } from './features/auth/api';
import { startOutboxSync } from './features/report/outbox';
import { ThemeProvider } from './lib/theme';
import { router } from './router';
import './styles/base.css';
import './styles/shell.css';
import './styles/map.css';
import './styles/panels.css';
import './styles/auth.css';

const queryClient = new QueryClient();
restoreSession();
startOutboxSync();
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);

// Development stays uncached; the built app works offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js');
}
