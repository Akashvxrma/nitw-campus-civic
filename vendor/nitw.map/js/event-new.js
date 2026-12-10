import { checkEvent, payloadOf, send, explain, editLink } from './event-form.js';
import { followTheme, mountForm, setErrors, serverErrors, showSummary } from './event-form-ui.js';

followTheme();

const SITE_KEY = location.hostname === 'map.sdcnitw.in' ? '0x4AAAAAAFcaKGST58-Ap6Ql' : '1x00000000000000000000AA';
const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

const form = document.getElementById('ev-form');
const summary = document.getElementById('ev-summary');
const submit = document.getElementById('ev-submit');
const ui = mountForm(form);

let token = null, widget = null;
const check = { failed: false };

function startTurnstile() {
  const box = document.getElementById('ev-turnstile');
  const script = document.createElement('script');
  script.src = TURNSTILE;
  script.async = true;
  script.onload = () => {
    widget = window.turnstile.render(box, {
      sitekey: SITE_KEY, size: 'flexible', theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      callback: t => { token = t; check.failed = false; },
      'expired-callback': () => { token = null; },
      'error-callback': () => { token = null; check.failed = true; }
    });
  };
  script.onerror = () => { check.failed = true; };
  document.head.append(script);
}

// A spam-check token works once: the server spends it on every answer, good or bad.
function freshCheck() {
  token = null;
  if (widget != null) window.turnstile?.reset(widget);
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (submit.disabled) return;
  const fields = ui.read();
  const errors = checkEvent(fields, Date.now());
  setErrors(form, errors);
  if (errors.length) return showSummary(summary, errors.map(x => x.message));
  if (!token) {
    return showSummary(summary, [check.failed
      ? 'The spam check could not load. Check your connection and reload the page.'
      : 'The spam check is still running. Wait a moment, then send again.']);
  }
  submit.disabled = true;
  submit.textContent = 'Sending…';
  try {
    const poster = await ui.poster();
    const body = { email: fields.email.trim(), ...payloadOf(fields), turnstile: token };
    if (poster) body.poster = poster;
    const { status, body: answer } = await send('/v1/events', { method: 'POST', body });
    freshCheck();
    if (status === 201 && answer?.token) return done(answer.token, body.title);
    if (status === 422 && Array.isArray(answer?.errors)) {
      const found = serverErrors(answer.errors);
      setErrors(form, found);
      return showSummary(summary, found.map(x => x.message));
    }
    showSummary(summary, explain(status, answer));
  } finally {
    submit.disabled = false;
    submit.textContent = 'Send for review';
  }
});

function done(secret, title) {
  const link = editLink(secret, location.origin);
  document.getElementById('ev-done-title').textContent = title;
  document.getElementById('ev-link').value = link;
  document.getElementById('ev-open').href = link;
  form.hidden = true;
  document.getElementById('ev-intro').hidden = true;
  const panel = document.getElementById('ev-done');
  panel.hidden = false;
  panel.focus();
  window.scrollTo(0, 0);
}

document.getElementById('ev-copy').addEventListener('click', async () => {
  const input = document.getElementById('ev-link');
  const said = document.getElementById('ev-copied');
  try {
    await navigator.clipboard.writeText(input.value);
    said.textContent = 'Copied. Paste it somewhere you will find it again.';
  } catch {
    input.select();
    said.textContent = 'Select the link above and copy it.';
  }
});

document.getElementById('ev-another').addEventListener('click', () => location.assign(location.pathname));

startTurnstile();
