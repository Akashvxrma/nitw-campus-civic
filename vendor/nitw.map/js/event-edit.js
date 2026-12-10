import { checkEvent, payloadOf, send, explain, describeStatus } from './event-form.js';
import { posterOf } from './events.js';
import { followTheme, mountForm, setErrors, serverErrors, showSummary, h } from './event-form-ui.js';

followTheme();

const $ = id => document.getElementById(id);
const form = $('ev-form'), summary = $('ev-summary'), submit = $('ev-submit');
const message = $('ev-message'), statusBox = $('ev-status'), manage = $('ev-manage');
// Only ever sent in the Authorization header; the fragment never reaches a server.
const token = new URLSearchParams(location.hash.slice(1)).get('t');
let state = null, ui = null;

function say(...lines) {
  message.replaceChildren(...lines.map(line => typeof line === 'string' ? h('p', { text: line }) : line));
  message.hidden = false;
}

function render() {
  const view = describeStatus(state);
  statusBox.dataset.state = !view.editable ? 'closed' : state.status === 'approved' ? 'approved' : 'open';
  $('ev-status-title').textContent = view.title;
  $('ev-status-detail').textContent = view.detail;
  $('ev-status-event').textContent = state.event?.title ?? '';
  statusBox.hidden = false;
  form.hidden = !view.editable;
  manage.hidden = !view.editable;
}

async function load() {
  if (!token) {
    return say('This page needs your private edit link.',
      'Open the link you saved when you sent your event. It ends in #t= followed by a long code.',
      h('a', { href: '../new/', text: 'Add a new event instead' }));
  }
  say('Loading your event…');
  const { status, body } = await send('/v1/events/manage', { token });
  if (status !== 200 || !body) {
    const retry = h('button', { type: 'button', class: 'btn', text: 'Try again' });
    retry.addEventListener('click', load);
    return status === 404
      ? say(...explain(404, body), 'Check that you copied the whole link you got when you sent the event.')
      : say(...explain(status, body), retry);
  }
  message.hidden = true;
  state = body;
  ui ??= mountForm(form, { email: false, posterLabel: 'Poster' });
  await ui.fill(state.event ?? {});
  const current = state.live && posterOf(state.live);
  const now = $('ev-current-poster');
  if (current) {
    now.replaceChildren(h('img', { src: current, alt: 'The poster on the map now' }),
      h('div', { class: 'preview-meta' }, h('span', { text: 'On the map now. Choose a picture to replace it.' })));
    now.hidden = false;
    $('ev-poster-preview').before(now);
  }
  render();
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (submit.disabled) return;
  const fields = ui.read();
  const errors = checkEvent(fields, Date.now(), { email: false });
  setErrors(form, errors);
  if (errors.length) return showSummary(summary, errors.map(x => x.message));
  showSummary(summary, []);
  submit.disabled = true;
  submit.textContent = 'Sending…';
  try {
    const poster = await ui.poster();
    const body = payloadOf(fields);
    if (poster) body.poster = poster;
    const { status, body: answer } = await send('/v1/events/manage', { method: 'PATCH', body, token });
    if (status === 201) {
      state = { ...state, status: 'pending', event: body };
      render();
      $('ev-saved').hidden = false;
      statusBox.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (status === 409) {
      state = { ...state, status: 'withdrawn' };
      render();
      return say(...explain(409, answer));
    }
    if (status === 422 && Array.isArray(answer?.errors)) {
      const found = serverErrors(answer.errors);
      setErrors(form, found);
      return showSummary(summary, found.map(x => x.message));
    }
    showSummary(summary, explain(status, answer));
  } finally {
    submit.disabled = false;
    submit.textContent = 'Send changes for review';
  }
});

$('ev-cancel').addEventListener('click', () => {
  $('ev-cancel-what').textContent = state.live && state.live.status === 'scheduled'
    ? 'It stays on the map marked Cancelled until its end time, so people know not to come.'
    : 'It will not be shown on the map.';
  $('ev-confirm').hidden = false;
  $('ev-cancel').hidden = true;
  $('ev-cancel-yes').focus();
});
$('ev-cancel-no').addEventListener('click', () => {
  $('ev-confirm').hidden = true;
  $('ev-cancel').hidden = false;
  $('ev-cancel').focus();
});
$('ev-cancel-yes').addEventListener('click', async () => {
  const button = $('ev-cancel-yes');
  button.disabled = true;
  const { status, body } = await send('/v1/events/manage', { method: 'DELETE', token });
  button.disabled = false;
  if (status !== 200) return $('ev-cancel-error').textContent = explain(status, body)[0];
  const result = body?.status;
  state = result === 'withdrawn' ? { ...state, status: 'withdrawn' }
    : { ...state, live: { ...(state.live ?? {}), status: result === 'removed' ? 'removed' : 'cancelled' } };
  $('ev-saved').hidden = true;
  render();
  window.scrollTo(0, 0);
});

window.addEventListener('hashchange', () => location.reload());
load();
