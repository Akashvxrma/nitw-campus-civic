import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { dracoAssets } from './build/draco-assets.ts';
import { mediapipeAssets } from './build/mediapipe-assets.ts';
import { nitwAssets } from './build/nitw-assets.ts';
import { securityHeadersPlugin } from './build/security-headers.ts';

export default defineConfig({
  plugins: [react(), nitwAssets(), mediapipeAssets(), dracoAssets(), securityHeadersPlugin()],
  server: { port: 5173, strictPort: true },
  worker: { format: 'es' },
});
