// Serves vendor/nitw.map's static files at /nitw/ in dev and emits them (plus sw.js) on build,
// so no OSM file is ever copied into src/.
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const VENDOR = resolve(import.meta.dirname, '../../../vendor/nitw.map');
const SERVED = [
  'style.json',
  'data/categories.json',
  'data/raw',
  'data/curated',
  'font/OFL.txt',
  'font/Barlow Semi Condensed Regular',
  'font/Barlow Semi Condensed Medium',
  'font/webfont/BarlowSemiCondensed-Regular.ttf',
  'font/webfont/BarlowSemiCondensed-Medium.ttf',
  'font/webfont/BarlowSemiCondensed-SemiBold.ttf',
  'font/webfont/BarlowSemiCondensed-Bold.ttf',
];
const TYPES: Record<string, string> = {
  '.json': 'application/json',
  '.pbf': 'application/x-protobuf',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain',
};

const expand = (path: string): string[] =>
  statSync(join(VENDOR, path)).isDirectory()
    ? readdirSync(join(VENDOR, path)).flatMap((name) => expand(`${path}/${name}`))
    : [path];

export function nitwAssets(): Plugin {
  // An exact allow-list: a request can only ever name one of these files.
  const files = new Map(SERVED.flatMap(expand).map((path) => [encodeURI(`/nitw/${path}`), path]));
  return {
    name: 'nitw-assets',
    enforce: 'post',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = files.get(new URL(req.url ?? '/', 'http://localhost').pathname);
        if (!path) return next();
        res.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
        createReadStream(join(VENDOR, path)).pipe(res);
      });
    },
    generateBundle(_options, bundle) {
      const version = createHash('sha256');
      for (const path of files.values()) {
        const source = readFileSync(join(VENDOR, path));
        version.update(source);
        this.emitFile({ type: 'asset', fileName: `nitw/${path}`, source });
      }
      const built = Object.keys(bundle).filter((name) => !name.endsWith('.map') && name !== 'index.html');
      version.update(built.join());
      const precache = ['/', ...built.map((name) => `/${name}`), ...files.keys()];
      const worker = readFileSync(resolve(import.meta.dirname, '../src/pwa/sw.js'), 'utf8')
        .replace('__VERSION__', version.digest('hex').slice(0, 12))
        .replace("['__PRECACHE__']", JSON.stringify([...new Set(precache)]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
    },
  };
}
