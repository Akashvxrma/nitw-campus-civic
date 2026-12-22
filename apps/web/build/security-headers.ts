// Writes dist/_headers (Cloudflare Pages / Workers static assets format) and applies the same set in `vite preview`.
// Built rather than kept in public/ because the CSP has to name the API origin. Written beside the bundle, never
// into it: hosts do not serve _headers, so precaching it would make the service worker install fail.
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const GOOGLE = 'https://accounts.google.com/gsi/';
const TURNSTILE = 'https://challenges.cloudflare.com';

export function securityHeaders(apiUrl: string | undefined): Record<string, string> {
  const api = apiUrl && URL.canParse(apiUrl) ? [new URL(apiUrl).origin] : [];
  const csp: Record<string, string[]> = {
    'default-src': ["'self'"],
    // wasm-unsafe-eval: MediaPipe face detection and the Draco decoder. It does not allow eval().
    'script-src': ["'self'", "'wasm-unsafe-eval'", `${GOOGLE}client`, TURNSTILE],
    // Inline styles: React style props, MapLibre markers and Google's button.
    'style-src': ["'self'", "'unsafe-inline'", `${GOOGLE}style`],
    'img-src': ["'self'", 'data:', 'blob:', ...api],
    'media-src': ["'self'", 'blob:', ...api],
    'connect-src': ["'self'", 'data:', 'blob:', GOOGLE, ...api],
    'worker-src': ["'self'", 'blob:'], // Draco starts its worker from a blob
    'frame-src': [GOOGLE, TURNSTILE],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return {
    'Content-Security-Policy': Object.entries(csp).map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
  };
}

export const headersFile = (headers: Record<string, string>) =>
  ['/*', ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ''].join('\n');

export function securityHeadersPlugin(): Plugin {
  let outDir = 'dist';
  let headers: Record<string, string> = {};
  return {
    name: 'security-headers',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      headers = securityHeaders(config.env.VITE_API_URL as string | undefined);
    },
    configurePreviewServer(server) {
      server.middlewares.use((_req, res, next) => {
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
        next();
      });
    },
    closeBundle() {
      writeFileSync(join(outDir, '_headers'), headersFile(headers));
    },
  };
}
