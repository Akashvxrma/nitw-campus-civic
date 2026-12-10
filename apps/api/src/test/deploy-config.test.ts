// Blocker 1: the deployable wrangler environments, resolved the way `wrangler deploy --env <name>` resolves them.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';
import { loadConfig } from '../shared/config';
import { testSecrets } from './env';

const configPath = fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url));
const resolve = (env?: string) => unstable_readConfig({ config: configPath, env }, {});
const bindings = { DB: { prepare: () => null }, ...testSecrets };

describe.each(['staging', 'production'])('wrangler env.%s', (name) => {
  const resolved = resolve(name);
  const vars = resolved.vars as Record<string, string>;

  it('pins the safe values and has its own D1 and R2 bindings', () => {
    expect(vars).toMatchObject({ ENVIRONMENT: name, DEV_AUTH_BYPASS: 'false', PUBLIC_READ_ENABLED: 'false', AI_PROVIDER: 'gemini' });
    expect(vars.ALLOWED_ORIGINS).not.toMatch(/localhost|127\.0\.0\.1/);
    expect(resolved.d1_databases.map((d) => d.binding)).toEqual(['DB']);
    expect(resolved.r2_buckets.map((b) => b.binding)).toEqual(['MEDIA_BUCKET']);
    expect(resolved.triggers.crons).toEqual(['*/15 * * * *']);
  });

  it('loads with DEV_AUTH_BYPASS=false and fails fast with true', () => {
    const config = loadConfig({ ...bindings, ...vars });
    expect(config).toMatchObject({ ENVIRONMENT: name, DEV_AUTH_BYPASS: false, PUBLIC_READ_ENABLED: false });
    expect(() => loadConfig({ ...bindings, ...vars, DEV_AUTH_BYPASS: 'true' })).toThrow(/DEV_AUTH_BYPASS/);
  });
});

describe('deploy guards', () => {
  it('keeps the top level local-only and unable to replace the production Worker', () => {
    const local = resolve();
    expect(local.name).not.toBe(resolve('production').name);
    expect(local.d1_databases[0]?.database_id).toBe('00000000-0000-0000-0000-000000000000');
    expect((local.vars as Record<string, string>).ENVIRONMENT).toBe('development');
  });

  it('refuses localhost or http origins in production', () => {
    const prod = { ...bindings, ...(resolve('production').vars as Record<string, string>) };
    expect(() => loadConfig({ ...prod, ALLOWED_ORIGINS: 'http://localhost:5173' })).toThrow(/ALLOWED_ORIGINS/);
    expect(() => loadConfig({ ...prod, ALLOWED_ORIGINS: 'http://civic.nitw.ac.in' })).toThrow(/ALLOWED_ORIGINS/);
  });

  it('needs RESEND_API_KEY and EMAIL_FROM together', () => {
    const dev = { ...bindings, ...(resolve().vars as Record<string, string>) };
    expect(() => loadConfig({ ...dev, RESEND_API_KEY: 're_test' })).toThrow(/EMAIL_FROM/);
    expect(loadConfig({ ...dev, RESEND_API_KEY: 're_test', EMAIL_FROM: 'civic@nitw.ac.in' }).EMAIL_FROM).toBe('civic@nitw.ac.in');
  });
});
