// Google sign-in for the survey. The ID token lives in this module only: never in storage, and in the
// address only for the moment a redirect sign-in hands it over.
export const API = 'https://map-api.sdcnitw.in/v1/survey';
const CLIENT_ID = '216628717341-7kavfvs48p7o8aj5r1vkd85m41b28r4q.apps.googleusercontent.com';

export const session = { token: null, email: null, expires: 0 };
const listeners = new Set();
export const onSignIn = fn => listeners.add(fn);

function claims(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
  } catch { return {}; }
}

// Google's tokens last an hour; one about to run out would fail on the way to the server.
export const fresh = () => Boolean(session.token) && session.expires - 60e3 > Date.now();

export function forget() {
  Object.assign(session, { token: null, email: null, expires: 0 });
  window.google?.accounts.id.disableAutoSelect();
}

let loading = null;
function loadGoogle() {
  loading ??= new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client' });
    script.onload = () => {
      // FedCM and ITP support let phones sign in without a popup, which mobile browsers often lose.
      google.accounts.id.initialize({ client_id: CLIENT_ID, auto_select: false, use_fedcm_for_button: true,
        itp_support: true, callback: ({ credential }) => signedIn(credential) });
      resolve();
    };
    script.onerror = () => { loading = null; reject(new Error('Google sign-in did not load')); };
    document.head.append(script);
  });
  return loading;
}

function signedIn(credential) {
  const { email, exp } = claims(credential);
  Object.assign(session, { token: credential, email: email ?? null, expires: (exp ?? 0) * 1000 });
  for (const fn of listeners) fn();
}

// Some phone browsers (Firefox on Android) open Google's popup as a tab that never reports back,
// so the page can also go to Google and back, with the token in the fragment the server never sees.
const NONCE = 'nitw-survey-nonce';
const store = () => { try { return sessionStorage; } catch { return null; } };

export function redirectSignIn() {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  store()?.setItem(NONCE, nonce);
  const params = new URLSearchParams({ client_id: CLIENT_ID, response_type: 'id_token', scope: 'openid email',
    redirect_uri: `${location.origin}${location.pathname}`, nonce, prompt: 'select_account' });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

// Returns false when the address carried a sign-in that has to be refused.
export function takeRedirect() {
  const back = new URLSearchParams(location.hash.slice(1));
  if (!back.has('id_token') && !back.has('error')) return true;
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  const nonce = store()?.getItem(NONCE);
  store()?.removeItem(NONCE);
  const token = back.get('id_token');
  if (!token || !nonce || claims(token).nonce !== nonce) return false;
  signedIn(token);
  return true;
}

const redirectButton = () => Object.assign(document.createElement('button'),
  { type: 'button', className: 'redirect-signin primary', textContent: 'Sign in with Google', onclick: redirectSignIn });
const firefox = /Firefox|FxiOS/.test(navigator.userAgent);

export async function signInButton(el) {
  // Firefox on a phone gets only the redirect; elsewhere it waits under the button in case the popup sticks.
  if (firefox && matchMedia('(pointer: coarse)').matches) return el.replaceChildren(redirectButton());
  await loadGoogle();
  google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', text: 'signin_with', shape: 'pill' });
  const fallback = redirectButton();
  fallback.textContent = 'Stuck after picking your account? Sign in this way';
  fallback.className = 'redirect-signin link';
  el.append(fallback);
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// A Python Worker that has been asleep can fail its first request (503, Cloudflare error 1102),
// often without CORS headers, so the browser only sees a network error. One retry.
export async function call(path, options = {}) {
  for (let attempt = 1; ; attempt++) {
    if (!fresh()) return { status: 401, errors: [] };
    try {
      const res = await fetch(`${API}${path}`, { ...options,
        headers: { ...options.headers, Authorization: `Bearer ${session.token}` } });
      const text = await res.text();
      if (attempt === 1 && (res.status === 503 || (res.status >= 500 && text.includes('1102')))) {
        await wait(1500);
        continue;
      }
      let data = null;
      try { data = JSON.parse(text); } catch {}
      return { status: res.status, data, errors: Array.isArray(data?.errors) ? data.errors.map(String) : [] };
    } catch (err) {
      if (attempt > 1) throw err;
      await wait(1500);
    }
  }
}
