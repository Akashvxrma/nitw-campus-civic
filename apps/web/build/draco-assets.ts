// Self-hosts three's Draco decoder at /draco/ (no third-party CDN) for compressed Blender .glb exports.
// Copied beside the bundle, never into it, so it is neither a JS chunk nor precached by the service worker;
// the worker caches it on first use like any same-origin GET.
import { copyFileSync, createReadStream, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const SOURCE = resolve(import.meta.dirname, '../node_modules/three/examples/jsm/libs/draco/gltf');
const FILES: Record<string, string> = {
  'draco_decoder.js': 'text/javascript',
  'draco_decoder.wasm': 'application/wasm',
  'draco_wasm_wrapper.js': 'text/javascript',
};

/** three's DRACOLoader defaults to `new URL('../libs/draco/…', import.meta.url)`, which Vite would emit as
 * hashed duplicates and the service worker would precache (1.3 MB). Point those defaults at /draco/ instead. */
const DEFAULT_URL = /new URL\(\s*'\.\.\/libs\/draco\/(?:gltf\/)?([\w.]+)',\s*import\.meta\.url\s*\)\.toString\(\)/g;

export function dracoAssets(): Plugin {
  let outDir = 'dist';
  return {
    name: 'draco-assets',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/three/examples/jsm/loaders/DRACOLoader.js')) return null;
      return { code: code.replace(DEFAULT_URL, (_match, file: string) => JSON.stringify(`/draco/${file}`)), map: null };
    },
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/^\/draco\//, '');
        if (!Object.hasOwn(FILES, name)) return next();
        res.setHeader('Content-Type', FILES[name]!);
        createReadStream(join(SOURCE, name)).pipe(res);
      });
    },
    closeBundle() {
      const target = join(outDir, 'draco');
      mkdirSync(target, { recursive: true });
      for (const name of Object.keys(FILES)) copyFileSync(join(SOURCE, name), join(target, name));
    },
  };
}
