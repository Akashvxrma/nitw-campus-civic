import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { mediapipeAssets } from './build/mediapipe-assets.ts';
import { nitwAssets } from './build/nitw-assets.ts';

export default defineConfig({
  plugins: [react(), nitwAssets(), mediapipeAssets()],
  server: { port: 5173, strictPort: true },
  worker: { format: 'es' },
});
