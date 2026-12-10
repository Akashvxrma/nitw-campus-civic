// Self-hosts MediaPipe's WASM at /mediapipe/ (no third-party CDN). Copied beside the bundle, never into it,
// so it is neither part of a JS chunk nor precached by the service worker.
import { copyFileSync, createReadStream, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const SOURCE = resolve(import.meta.dirname, '../node_modules/@mediapipe/tasks-vision/wasm');
const FILES: Record<string, string> = { 'vision_wasm_internal.js': 'text/javascript', 'vision_wasm_internal.wasm': 'application/wasm' };

export function mediapipeAssets(): Plugin {
  let outDir = 'dist';
  return {
    name: 'mediapipe-assets',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/^\/mediapipe\/wasm\//, '');
        if (!Object.hasOwn(FILES, name)) return next();
        res.setHeader('Content-Type', FILES[name]!);
        createReadStream(join(SOURCE, name)).pipe(res);
      });
    },
    closeBundle() {
      const target = join(outDir, 'mediapipe/wasm');
      mkdirSync(target, { recursive: true });
      for (const name of Object.keys(FILES)) copyFileSync(join(SOURCE, name), join(target, name));
    },
  };
}
