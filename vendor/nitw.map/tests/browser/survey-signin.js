// Google sign-in for the survey page, faked: the GSI script is swapped for a stub whose button hands
// over a made-up ID token, and the API's account check answers whatever the test sets.
import { SITE, TRIES } from './open-map.js';

export const API = 'https://map-api.sdcnitw.in/v1/survey';
const GSI = 'https://accounts.google.com/gsi/client';
export const CORS = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'content-type,authorization',
  'Access-Control-Allow-Methods': 'GET,POST' };

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
export const credential = (email, minutes = 60, extra = {}) =>
  `${b64({ alg: 'RS256' })}.${b64({ email, exp: Math.floor(Date.now() / 1000) + minutes * 60, ...extra })}.c2ln`;
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';

const stub = token => `window.google = { accounts: { id: {
  initialize(options) { window.__gsi = options; },
  renderButton(el) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'fake-gsi'; b.textContent = 'Sign in with Google'; b.style.minHeight = '44px';
    b.addEventListener('click', () => window.__gsi.callback({ credential: ${JSON.stringify(token)} }));
    el.replaceChildren(b);
  },
  prompt() {}, disableAutoSelect() {}
} } };`;

// state: { token, me: 200 | 401 | 403 | 404 }. Returns true when it answered the request.
export function answerGoogle(request, state) {
  if (request.url() === GSI) {
    request.respond({ status: 200, contentType: 'text/javascript', body: stub(state.token) });
    return true;
  }
  // The redirect sign-in: Google sends the browser back with a token for the nonce it was given.
  if (request.url().startsWith(AUTH)) {
    const params = new URL(request.url()).searchParams;
    state.auth = Object.fromEntries(params);
    const email = JSON.parse(Buffer.from(state.token.split('.')[1], 'base64url')).email;
    const token = credential(email, 60, { nonce: state.nonce ?? params.get('nonce') });
    state.token = token;
    request.respond({ status: 302, headers: { Location: `${params.get('redirect_uri')}#id_token=${token}` } });
    return true;
  }
  if (request.url() === `${API}/me`) {
    if (request.method() === 'OPTIONS') request.respond({ status: 204, headers: CORS });
    else {
      state.checks = (state.checks ?? 0) + 1;
      state.lastCheck = request.headers().authorization;
      const email = JSON.parse(Buffer.from(state.token.split('.')[1], 'base64url')).email;
      request.respond({ status: state.me, headers: CORS, contentType: 'application/json',
        body: JSON.stringify(state.me === 200 ? { email } : { errors: ['no'] }) });
    }
    return true;
  }
  return false;
}

export const surveyReady = () => window.map?.getSource?.('done') && map.querySourceFeatures('buildings').length > 0;

// Sign in past the gate and wait for the map; a stalled load is retried like openMap does.
export async function openSurvey(page, url = `${SITE}/survey/`) {
  for (let attempt = 1; ; attempt++) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gsi .fake-gsi');
    await page.click('#gsi .fake-gsi');
    // CI renders in software: give each load time before trying again.
    const started = await page.waitForFunction(surveyReady, { timeout: 45000 }).then(() => true, () => false);
    if (started) return;
    if (attempt === TRIES) throw new Error(`the survey did not start after ${TRIES} loads`);
  }
}
