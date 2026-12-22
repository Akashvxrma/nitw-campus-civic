import { describe, expect, it } from 'vitest';
import { headersFile, securityHeaders } from './security-headers.ts';

const directive = (apiUrl: string | undefined, name: string) =>
  securityHeaders(apiUrl)['Content-Security-Policy']!.split('; ').find((d) => d.startsWith(`${name} `))!.split(' ').slice(1);

describe('static host security headers', () => {
  it('allows the API origin, without its path, only where the app loads data and evidence', () => {
    const origin = 'https://api.civic.example';
    for (const name of ['connect-src', 'img-src', 'media-src']) expect(directive(`${origin}/v1/`, name)).toContain(origin);
    for (const name of ['script-src', 'frame-src', 'default-src']) expect(directive(`${origin}/v1/`, name)).not.toContain(origin);
  });

  it('never allows inline script, eval, wildcards or framing', () => {
    const script = directive(undefined, 'script-src');
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(securityHeaders(undefined)['Content-Security-Policy']).not.toContain('*');
    expect(directive(undefined, 'frame-ancestors')).toEqual(["'none'"]);
  });

  it('writes one rule for every path, one header per line', () => {
    const lines = headersFile(securityHeaders('https://api.civic.example')).trimEnd().split('\n');
    expect(lines[0]).toBe('/*');
    expect(lines.slice(1).every((line) => /^ {2}[A-Z][\w-]+: \S/.test(line))).toBe(true);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(2000); // Cloudflare's per-line limit
  });
});
