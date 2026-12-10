import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { nitwAssets } from './build/nitw-assets.ts';

export default defineConfig({
  plugins: [react(), nitwAssets()],
  server: { port: 5173, strictPort: true },
  worker: { format: 'es' },
});
