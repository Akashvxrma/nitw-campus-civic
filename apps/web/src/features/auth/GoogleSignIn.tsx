import { useEffect, useRef, useState } from 'react';
import { signInWithGoogle } from './api';
import { GOOGLE_CLIENT_ID, GOOGLE_SRC, loadScript, TURNSTILE_SITE_KEY, TURNSTILE_SRC } from './scripts';

type Props = { onSignedIn: () => void; onError: (message: string) => void };

/** Google Identity Services button, gated by a Turnstile token when a site key is configured. */
export function GoogleSignIn({ onSignedIn, onError }: Props) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const challengeRef = useRef<HTMLDivElement>(null);
  const turnstileToken = useRef<string | undefined>(undefined);
  const widgetId = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    const clientId = GOOGLE_CLIENT_ID;
    let live = true;
    const loads = [loadScript(GOOGLE_SRC), TURNSTILE_SITE_KEY ? loadScript(TURNSTILE_SRC) : Promise.resolve()];
    Promise.all(loads)
      .then(() => {
        if (!live || !buttonRef.current || !window.google) return;
        if (TURNSTILE_SITE_KEY && challengeRef.current && window.turnstile) {
          widgetId.current = window.turnstile.render(challengeRef.current, {
            sitekey: TURNSTILE_SITE_KEY,
            theme: 'auto',
            callback: (token) => (turnstileToken.current = token),
            'expired-callback': () => (turnstileToken.current = undefined),
          });
        }
        window.google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: 'popup',
          callback: ({ credential }) => {
            signInWithGoogle(credential, turnstileToken.current)
              .then(onSignedIn)
              .catch((err: unknown) => onError(err instanceof Error ? err.message : 'Sign-in failed.'))
              .finally(() => {
                // Turnstile tokens are single use.
                turnstileToken.current = undefined;
                if (widgetId.current) window.turnstile?.reset(widgetId.current);
              });
          },
        });
        window.google.accounts.id.renderButton(buttonRef.current, { theme: 'filled_black', size: 'large', text: 'signin_with', width: 280 });
        setReady(true);
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : 'Sign-in is unavailable.'));
    return () => {
      live = false;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [onSignedIn, onError]);

  if (!GOOGLE_CLIENT_ID) return <p className="auth-note">Google sign-in is not configured (VITE_GOOGLE_CLIENT_ID).</p>;
  return (
    <div className="auth-google" aria-busy={!ready}>
      <div ref={challengeRef} />
      <div ref={buttonRef} />
    </div>
  );
}
