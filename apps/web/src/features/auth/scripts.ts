// Third-party widgets load only on /auth, never on the map.
type GoogleId = {
  initialize(config: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup' }): void;
  renderButton(el: HTMLElement, options: Record<string, string | number>): void;
};
type Turnstile = {
  render(el: HTMLElement, options: { sitekey: string; callback: (token: string) => void; 'expired-callback'?: () => void; theme?: string }): string;
  reset(id: string): void;
  remove(id: string): void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
    turnstile?: Turnstile;
  }
}

export const GOOGLE_SRC = 'https://accounts.google.com/gsi/client';
export const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

const loaded = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  let promise = loaded.get(src);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => {
        loaded.delete(src);
        reject(new Error(`Could not load ${new URL(src).host}`));
      };
      document.head.append(el);
    });
    loaded.set(src, promise);
  }
  return promise;
}

const env = (key: string): string | undefined => {
  const value: unknown = import.meta.env[key];
  return typeof value === 'string' && value ? value : undefined;
};
export const GOOGLE_CLIENT_ID = env('VITE_GOOGLE_CLIENT_ID');
export const TURNSTILE_SITE_KEY = env('VITE_TURNSTILE_SITE_KEY');
