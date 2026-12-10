// Every value from a submission goes in with textContent, never innerHTML:
// organisers type these strings, and some will try HTML.
import { describe, ROOM_KINDS, WALL_NAMES } from './survey-words.js';
import { floorPlan, WALLS } from './cabins.js';

const $ = id => document.getElementById(id);
const WHEN = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric',
  month: 'short', hour: 'numeric', minute: '2-digit' });
let current = null;
let detail = null;
let venues = null;
// Reviewers think in campus time whatever their laptop's zone is.
const toCampus = iso => new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 16);
const fromCampus = value => `${value}:00+05:30`;
const shownWindow = e => `${WHEN.formatRange(new Date(e.showFrom ?? e.startsAt), new Date(e.endsAt))}${e.showFrom ? '' : ' (from the start)'}`;

// A map link (?from=, ?to=, ?at=), a Google Maps link or bare numbers in either order: on campus the longitude is the larger.
function parseSpot(text) {
  const value = text.trim();
  if (!value) return null;
  let source = value;
  try {
    const params = new URL(value).searchParams;
    source = params.get('at') ?? params.get('from') ?? params.get('to') ?? params.get('q') ?? value;
  } catch { }
  const [a, b] = (source.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (b === undefined) throw new Error('Exact spot: paste a map link or longitude, latitude');
  return (a > b ? [a, b] : [b, a]).map(n => Math.round(n * 1e6) / 1e6);
}
const DAY = 86400e3;

async function api(path, options = {}) {
  const res = await fetch(`/admin/api/${path}`, { ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : {} });
  const body = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw Object.assign(new Error(body?.errors?.join('; ') || `request failed (${res.status})`), { status: res.status, body });
  return body;
}

const say = text => { $('status').textContent = text; };

// Marks are a reviewer's own note to come back to an event, so they stay in this browser.
const MARKS_KEY = 'review-marks';
const readMarks = () => { try { return new Set(JSON.parse(localStorage.getItem(MARKS_KEY)) ?? []); } catch { return new Set(); } };
const marks = readMarks();
const saveMarks = () => { try { localStorage.setItem(MARKS_KEY, JSON.stringify([...marks])); } catch {} };
let order = [];

async function loadList() {
  const { items } = await api('submissions?status=pending&kind=event');
  order = items.map(i => i.id);
  for (const id of marks) if (!order.includes(id)) marks.delete(id);
  saveMarks();
  const list = $('list');
  list.replaceChildren(...items.map(item => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.id = item.id;
    button.classList.toggle('marked', marks.has(item.id));
    const title = document.createElement('strong');
    title.textContent = item.title;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${marks.has(item.id) ? 'Marked · ' : ''}${item.organizer} · ${item.venue} · ${WHEN.format(new Date(item.startsAt))}${item.isEdit ? ' · edit' : ''}`;
    button.append(title, meta);
    button.addEventListener('click', () => show(item.id));
    li.append(button);
    return li;
  }));
  const marked = items.filter(i => marks.has(i.id)).length;
  say(items.length ? `${items.length} waiting for review${marked ? `, ${marked} marked` : ''}` : 'Nothing to review');
  if (!items.some(i => i.id === current)) { current = null; $('detail').hidden = true; }
}

// The one after this in the list, wrapping round, skipping marked ones while unmarked are left.
function nextAfter(id, before, now) {
  const from = before.indexOf(id);
  const rest = [...before.slice(from + 1), ...before.slice(0, Math.max(from, 0))].filter(i => i !== id && now.includes(i));
  return rest.find(i => !marks.has(i)) ?? rest[0] ?? null;
}

async function goNext(id) {
  const before = order;
  await loadList();
  const next = nextAfter(id, before, order);
  if (next) await show(next);
}

function updateMarkButton() {
  $('mark').textContent = marks.has(current) ? 'Unmark' : 'Mark to check';
}

async function mark() {
  if (!current) return;
  const id = current;
  if (marks.has(id)) { marks.delete(id); saveMarks(); await loadList(); updateMarkButton(); return say('Unmarked'); }
  marks.add(id);
  saveMarks();
  await goNext(id);
  if (current === id) updateMarkButton();
  say('Marked to check later');
}

async function show(id) {
  const d = await api(`submissions/${encodeURIComponent(id)}`);
  current = id;
  detail = d;
  $('edit-form').hidden = true;
  for (const b of $('list').querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.id === id));
  const e = d.event;
  $('d-title').textContent = e.title;
  $('d-edit').hidden = !d.isEdit;
  $('d-when').textContent = WHEN.formatRange(new Date(e.startsAt), new Date(e.endsAt));
  $('d-venue').textContent = d.venue;
  $('d-room').textContent = [e.room && `· ${e.room}`, Array.isArray(e.at) && `· exact spot ${e.at.join(', ')}`].filter(Boolean).join(' ');
  $('d-shown').textContent = shownWindow(e);
  $('d-map').href = d.mapUrl;
  $('d-category').textContent = e.category;
  $('d-organizer').textContent = e.organizer;
  $('d-email').textContent = d.email || '';
  $('d-description').textContent = e.description || '—';
  $('d-warnings').replaceChildren(...d.warnings.map(w => { const li = document.createElement('li'); li.textContent = w; return li; }));
  const poster = $('d-poster');
  poster.hidden = !d.hasPoster;
  poster.src = d.hasPoster ? `/admin/api/submissions/${encodeURIComponent(id)}/poster` : '';
  updateMarkButton();
  $('detail').hidden = false;
}

async function act(kind) {
  if (!current) return;
  const body = {};
  if (kind === 'reject') {
    const note = prompt('Reason (optional, shown to nobody but reviewers):');
    if (note === null) return;
    if (note.trim()) body.note = note.trim();
  }
  const id = current;
  try {
    await api(`submissions/${encodeURIComponent(id)}/${kind}`, { method: 'POST', body: JSON.stringify(body) });
    await goNext(id);
    say(`${kind === 'approve' ? 'Approved: live on the map within a minute' : 'Rejected'}${current ? '. Next one is open.' : ''}`);
  } catch (err) { say(err.message); }
}

async function openEdit() {
  if (!detail) return;
  if (!venues) {
    venues = (await api('venues')).venues;
    $('venue-list').replaceChildren(...venues.map(v => Object.assign(document.createElement('option'), { value: v.name })));
  }
  const e = detail.event;
  $('e-title').value = e.title;
  $('e-category').value = e.category;
  $('e-venue').value = venues.find(v => v.anchor === e.anchor)?.name ?? '';
  $('e-room').value = e.room ?? '';
  $('e-at').value = Array.isArray(e.at) ? e.at.join(', ') : '';
  $('e-start').value = toCampus(e.startsAt);
  $('e-end').value = toCampus(e.endsAt);
  const early = e.showFrom ? (Date.parse(e.startsAt) - Date.parse(e.showFrom)) / DAY : 0;
  $('e-show').value = !e.showFrom ? 'start' : [1, 3, 7].includes(early) ? String(early) : 'custom';
  $('e-show-at').value = e.showFrom ? toCampus(e.showFrom) : '';
  $('e-show-at-label').hidden = $('e-show').value !== 'custom';
  $('e-organizer').value = e.organizer;
  $('e-description').value = e.description ?? '';
  $('e-poster').value = '';
  $('e-poster-remove').checked = false;
  $('edit-form').hidden = false;
  $('e-title').focus();
}

const readPoster = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = () => reject(new Error('could not read the poster file'));
  reader.readAsDataURL(file);
});

async function saveEdit(submit) {
  submit.preventDefault();
  const startsAt = fromCampus($('e-start').value);
  const body = {
    title: $('e-title').value, category: $('e-category').value, room: $('e-room').value,
    anchor: venues.find(v => v.name === $('e-venue').value)?.anchor ?? '',
    startsAt, endsAt: fromCampus($('e-end').value),
    organizer: $('e-organizer').value, description: $('e-description').value
  };
  const early = $('e-show').value;
  if (early === 'custom' && $('e-show-at').value) body.showFrom = fromCampus($('e-show-at').value);
  else if (early !== 'start' && early !== 'custom') {
    body.showFrom = fromCampus(toCampus(new Date(Date.parse(startsAt) - early * DAY).toISOString()));
  }
  try {
    const spot = parseSpot($('e-at').value);
    if (spot) body.at = spot;
    if ($('e-poster-remove').checked) body.poster = null;
    else if ($('e-poster').files[0]) body.poster = await readPoster($('e-poster').files[0]);
    await api(`submissions/${encodeURIComponent(current)}`, { method: 'PATCH', body: JSON.stringify(body) });
    await show(current);
    await loadList();
    say('Saved. Check it, then approve.');
  } catch (err) { say(err.message); }
}

async function loadPublished() {
  const { items } = await api('events');
  $('pub-list').replaceChildren(...items.map(item => {
    const li = document.createElement('li');
    li.className = 'pub-row';
    const copy = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = `${item.venue} · ${WHEN.formatRange(new Date(item.startsAt), new Date(item.endsAt))}`
      + (item.status === 'cancelled' ? ' · cancelled by the club' : ` · on the map ${shownWindow(item)}`);
    const link = Object.assign(document.createElement('a'), { href: item.link, target: '_blank', rel: 'noopener',
      className: 'pub-link', textContent: item.link.replace(/^https:\/\//, '') });
    copy.append(title, meta, ...(item.status === 'cancelled' ? [] : [link]));
    const down = Object.assign(document.createElement('button'), { type: 'button', className: 'takedown', textContent: 'Take down' });
    down.addEventListener('click', async () => {
      if (!confirm(`Take down "${item.title}"? It disappears from the map.`)) return;
      try {
        await api(`events/${encodeURIComponent(item.id)}/takedown`, { method: 'POST', body: '{}' });
        await loadPublished();
        say('Taken down');
      } catch (err) { say(err.message); }
    });
    const edit = Object.assign(document.createElement('button'), { type: 'button', className: 'pub-edit', textContent: 'Edit' });
    edit.disabled = item.status === 'cancelled';
    edit.addEventListener('click', async () => {
      try {
        const { id } = await api(`events/${encodeURIComponent(item.id)}/edit`, { method: 'POST', body: '{}' });
        showTab('review', false);
        await loadList();
        await show(id);
        await openEdit();
        say('Change it, save, then approve: the live event updates. Until then the map keeps the old one.');
      } catch (err) { say(err.message); }
    });
    const tools = Object.assign(document.createElement('div'), { className: 'pub-tools' });
    tools.append(edit, down);
    li.append(copy, tools);
    return li;
  }));
  say(items.length ? `${items.length} on the map or coming up` : 'Nothing published right now');
}

const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {},
  text ? { textContent: text } : {});

// One survey at a time, over the real map: an iframe of the map in preview mode, reused for every survey.
const reviewing = { items: [], at: 0, previewUrl: null, frame: null, ready: false, busy: false, categories: {} };
const mapOrigin = () => new URL(reviewing.previewUrl).origin;
const shownSurvey = () => reviewing.items[reviewing.at];

function tell(message) {
  if (reviewing.ready) reviewing.frame.contentWindow.postMessage(message, mapOrigin());
}

function sendPreview() {
  const item = shownSurvey();
  if (item) tell({ type: 'survey-preview', changes: item.changes.map(c => ({ file: c.file, op: c.op, record: c.record })) });
}

// Created the first time there is a survey to show, so the map only loads for reviewers who look.
function ensureFrame() {
  if (reviewing.frame) return;
  reviewing.frame = Object.assign(el('iframe'), { title: 'Map preview of this survey', src: reviewing.previewUrl });
  $('survey-map').append(reviewing.frame);
}

addEventListener('message', event => {
  if (!reviewing.frame || event.source !== reviewing.frame.contentWindow || event.origin !== mapOrigin()) return;
  const message = event.data;
  if (message?.type === 'survey-preview-ready') {
    reviewing.ready = true;
    sendPreview();
  } else if (message?.type === 'survey-preview-picked' || message?.type === 'survey-preview-pick-cancelled') {
    const form = $('survey-changes').querySelector(`.change-form[data-index="${Number(message.index)}"]`);
    form?.querySelector('.change-move')?.removeAttribute('aria-pressed');
    const at = message.at;
    if (!form || message.type !== 'survey-preview-picked') return say('Move cancelled');
    if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite)) return;
    form.dataset.at = JSON.stringify(at);
    form.querySelector('.change-spot').textContent = `Spot: ${at.join(', ')} (moved, not saved yet)`;
    say('Moved. Save to keep the new spot.');
  }
});

const GEO = new Set(['paths.json', 'features.json']);
const propsOf = (file, record) => (GEO.has(file) ? record.properties : record);
const HIGHWAYS = ['footway', 'path', 'steps', 'service'];
const ACCESS = ['open', 'daytime', 'restricted'];

// What each form edits. Location and shape stay as the surveyor drew them.
function formFields(c) {
  const p = propsOf(c.file, c.record);
  const note = { name: 'note', label: 'Note', type: 'textarea' };
  if (c.file === 'rooms.json' && p.kind === 'cluster') {
    return [{ name: 'name', label: 'Cluster name' }, { name: 'floor', label: 'Floor (0 is the ground floor)', type: 'number' },
      { name: 'cabins', type: 'cabins' }, note];
  }
  if (c.file === 'rooms.json') {
    return [{ name: 'floor', label: 'Floor (0 is the ground floor)', type: 'number' }, { name: 'room', label: 'Room number' },
      { name: 'name', label: 'Name' }, { name: 'kind', label: 'Kind', options: Object.entries(ROOM_KINDS) },
      { name: 'teacher', label: 'Teacher' }, note];
  }
  if (c.file === 'places.json') {
    return [{ name: 'category', label: 'Category', options: [['', 'Not set'], ...Object.entries(reviewing.categories)] },
      { name: 'levels', label: 'Floors', type: 'number' }, { name: 'short_name', label: 'Short name' }, note];
  }
  if (c.file === 'paths.json') {
    return [{ name: 'highway', label: 'Kind', options: HIGHWAYS.map(v => [v, v]) },
      { name: 'access', label: 'Access', options: ACCESS.map(v => [v, v]) }, note];
  }
  if (c.file === 'features.json') {
    const dates = p.amenity === 'stall' || p.since || p.until
      ? [{ name: 'since', label: 'From', type: 'date' }, { name: 'until', label: 'Until', type: 'date' }] : [];
    return [{ name: 'amenity', label: 'What it is (OSM tag)' }, { name: 'capacity', label: 'Capacity', type: 'number' },
      { name: 'covered', label: 'Covered', type: 'check' }, { name: 'name', label: 'Name' }, ...dates, note];
  }
  if (c.file === 'construction.json') {
    return [{ name: 'since', label: 'Since', type: 'date' }, { name: 'until', label: 'Until', type: 'date' }, note];
  }
  return null;
}

function cabinRow(cabin = { wall: 'left' }) {
  const row = el('div', 'cabin-row');
  const number = Object.assign(el('input'), { name: 'room', value: cabin.room ?? '', placeholder: 'C-20' });
  const teacher = Object.assign(el('input'), { name: 'teacher', value: cabin.teacher ?? '', placeholder: 'Teacher' });
  const wall = Object.assign(el('select'), { name: 'wall' });
  wall.append(...WALLS.map(w => Object.assign(el('option', '', WALL_NAMES[w]), { value: w })));
  wall.value = WALLS.includes(cabin.wall) ? cabin.wall : 'left';
  const drop = Object.assign(el('button', 'cabin-drop', '×'), { type: 'button', title: 'Remove this cabin' });
  drop.setAttribute('aria-label', 'Remove this cabin');
  drop.addEventListener('click', () => row.remove());
  for (const [input, label] of [[number, 'Cabin number'], [teacher, 'Teacher']]) input.setAttribute('aria-label', label);
  wall.setAttribute('aria-label', 'Wall');
  row.append(number, teacher, wall, drop);
  return row;
}

function fieldInput(field, value) {
  if (field.type === 'cabins') {
    const box = el('fieldset', 'cabins-edit');
    const rows = el('div', 'cabin-rows');
    rows.append(...(Array.isArray(value) ? value : []).map(cabinRow));
    const more = Object.assign(el('button', 'cabin-add', 'Add a cabin'), { type: 'button' });
    more.addEventListener('click', () => rows.append(cabinRow()));
    box.append(el('legend', '', 'Cabins: number, teacher, wall as seen walking in'), rows, more);
    return box;
  }
  const label = el('label', field.type === 'check' ? 'check' : '');
  let input;
  if (field.options) {
    input = el('select');
    const options = [...field.options];
    if (value !== undefined && value !== null && !options.some(([v]) => v === String(value))) options.push([String(value), String(value)]);
    input.append(...options.map(([v, text]) => Object.assign(el('option', '', text), { value: v })));
    input.value = value ?? '';
  } else if (field.type === 'textarea') {
    input = Object.assign(el('textarea'), { rows: 2, value: value ?? '' });
  } else if (field.type === 'check') {
    input = Object.assign(el('input'), { type: 'checkbox', checked: Boolean(value) });
  } else {
    input = Object.assign(el('input'), { type: field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text',
      value: value ?? '' });
  }
  input.name = field.name;
  if (field.type === 'check') label.append(input, ` ${field.label}`);
  else label.append(field.label, input);
  return label;
}

// A copy of the record with the form's values; cleared fields are left out, not sent empty.
function readForm(form, c) {
  const record = structuredClone(c.record);
  const p = propsOf(c.file, record);
  for (const field of formFields(c)) {
    if (field.type === 'cabins') {
      p.cabins = [...form.querySelectorAll('.cabin-row')].map(row => {
        const cabin = {};
        for (const key of ['room', 'teacher']) {
          const value = row.querySelector(`[name=${key}]`).value.trim();
          if (value) cabin[key] = value;
        }
        cabin.wall = row.querySelector('[name=wall]').value;
        return cabin;
      });
      continue;
    }
    const input = form.querySelector(`[name=${field.name}]`);
    const value = field.type === 'check' ? input.checked : input.value.trim();
    if (value === '' || value === false) delete p[field.name];
    else p[field.name] = field.type === 'number' ? Number(value) : value;
  }
  if (form.dataset.at) {
    const at = JSON.parse(form.dataset.at);
    if (c.file === 'rooms.json') record.at = at;
    else record.geometry = { type: 'Point', coordinates: at };
  }
  return record;
}

// Rooms and clusters keep a spot inside their building; a point feature can go anywhere.
const movable = c => c.file === 'rooms.json' || (c.file === 'features.json' && c.record.geometry?.type === 'Point');
const spotOf = c => (c.file === 'rooms.json' ? c.record.at : c.record.geometry?.coordinates);

async function saveChanges(item, changes) {
  reviewing.busy = true;
  try {
    const next = await api(`survey/${encodeURIComponent(item.id)}`, { method: 'PATCH', body: JSON.stringify({ changes }) });
    const at = reviewing.items.findIndex(i => i.id === item.id);
    if (at >= 0) reviewing.items[at] = next;
    showSurvey();
  } finally {
    reviewing.busy = false;
  }
}

function editForm(c, index, item) {
  const fields = formFields(c);
  const form = Object.assign(el('form', 'change-form'), { hidden: true, noValidate: true });
  form.dataset.index = String(index);
  const p = propsOf(c.file, c.record);
  if (movable(c)) {
    const spot = spotOf(c);
    const where = el('div', 'change-where');
    const move = Object.assign(el('button', 'change-move', 'Move on map'), { type: 'button' });
    move.addEventListener('click', () => {
      move.setAttribute('aria-pressed', 'true');
      tell({ type: 'survey-preview-pick', index });
      say(c.file === 'rooms.json' ? `Tap the new spot on the map, inside ${c.building ?? 'the building'}` : 'Tap the new spot on the map');
    });
    where.append(el('span', 'meta change-spot', Array.isArray(spot) ? `Spot: ${spot.join(', ')}` : 'No spot yet: the map uses the building'), move);
    form.append(where);
  } else {
    form.append(el('p', 'meta', "Location and shape can't be changed here yet; fix those in the survey tool."));
  }
  form.append(...fields.map(f => fieldInput(f, p[f.name])));
  const errors = el('ul', 'warnings change-errors');
  const save = Object.assign(el('button', 'change-save', 'Save'), { type: 'submit' });
  const cancel = Object.assign(el('button', 'change-cancel secondary', 'Cancel'), { type: 'button' });
  cancel.addEventListener('click', () => {
    form.hidden = true;
    errors.replaceChildren();
    if (form.dataset.at) {
      delete form.dataset.at;
      const spot = spotOf(c);
      form.querySelector('.change-spot').textContent = Array.isArray(spot) ? `Spot: ${spot.join(', ')}` : 'No spot yet: the map uses the building';
    }
    tell({ type: 'survey-preview-pick-cancel' });
  });
  const actions = el('div', 'actions');
  actions.append(save, cancel);
  form.append(errors, actions);
  form.addEventListener('submit', async submit => {
    submit.preventDefault();
    if (reviewing.busy) return;
    errors.replaceChildren();
    const changes = item.changes.map((other, i) => ({ file: other.file, op: other.op,
      record: i === index ? readForm(form, c) : other.record }));
    say('Saving…');
    try {
      await saveChanges(item, changes);
      say('Saved. Check it on the map, then approve.');
    } catch (err) {
      const own = `change ${index + 1} (${c.file}): `;
      const problems = err.body?.errors ?? [err.message];
      errors.replaceChildren(...problems.map(text => el('li', '', text.startsWith(own) ? text.slice(own.length) : text)));
      say('Not saved: fix the form');
    }
  });
  return form;
}

function fieldList(fields) {
  const list = el('dl', 'change-fields');
  list.append(...fields.map(f => {
    const row = el('div');
    const after = el('dd');
    after.append(el('span', 'was', f.before), el('span', 'arrow', '→'), el('span', '', f.after));
    row.append(el('dt', '', f.label), after);
    return row;
  }));
  return list;
}

function changeLine(c, index, item) {
  const words = describe(c, reviewing.categories);
  const li = el('li', 'change');
  const line = [words.heading, words.what, ...words.details].filter(Boolean).join(' · ');
  const focus = Object.assign(el('button', 'change-focus'), { type: 'button' });
  focus.setAttribute('aria-label', line);
  focus.append(el('span', `tag op-${words.opNote ? 'unknown' : c.op}`, words.heading));
  if (words.what) focus.append(' ', el('strong', '', words.what));
  if (words.details.length) focus.append(' ', el('span', 'meta', `· ${words.details.join(' · ')}`));
  focus.addEventListener('click', () => {
    for (const b of $('survey-changes').querySelectorAll('.change-focus')) b.setAttribute('aria-current', String(b === focus));
    tell({ type: 'survey-preview-focus', index });
  });
  const body = el('div', 'change-more');
  if (words.opNote) body.append(el('p', 'meta', words.opNote));
  if (words.fields?.length) body.append(fieldList(words.fields));
  else if (words.fields) body.append(el('p', 'meta', 'Same as the map has now'));
  if (words.note && !words.fields?.some(f => f.label === 'Note')) body.append(el('p', 'change-note', `Note: ${words.note}`));
  if (words.cabins) {
    const cabins = el('ol', 'cabin-list');
    cabins.append(...words.cabins.map(cabin => el('li', '',
      [cabin.room || 'No number', cabin.teacher, WALL_NAMES[cabin.wall] ?? cabin.wall].filter(Boolean).join(' · '))));
    body.append(cabins, floorPlan({ cabins: words.cabins.filter(cabin => WALLS.includes(cabin.wall)) }));
  }
  const tools = el('div', 'change-tools');
  const form = formFields(c) ? editForm(c, index, item) : null;
  if (form) {
    const edit = Object.assign(el('button', 'change-edit', 'Edit'), { type: 'button' });
    edit.addEventListener('click', () => {
      for (const other of $('survey-changes').querySelectorAll('.change-form')) if (other !== form) other.hidden = true;
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector('input, select, textarea')?.focus();
    });
    tools.append(edit);
  }
  const remove = Object.assign(el('button', 'change-remove', 'Remove'), { type: 'button' });
  remove.addEventListener('click', async () => {
    if (reviewing.busy || !confirm(`Remove "${line}" from this survey? It won't be committed.`)) return;
    say('Removing…');
    try {
      await saveChanges(item, item.changes.filter((_, i) => i !== index).map(o => ({ file: o.file, op: o.op, record: o.record })));
      say(item.changes.length === 1 ? 'Removed. Nothing is left, so reject this survey.' : 'Removed from this survey');
    } catch (err) { say(err.message); }
  });
  tools.append(remove);
  if (c.mapUrl) tools.append(Object.assign(el('a', '', 'Open the live map here'), { href: c.mapUrl, target: '_blank', rel: 'noopener' }));
  const raw = el('details', 'tech');
  raw.append(el('summary', 'meta', 'Technical details'), el('p', 'meta', `${c.op} in data/curated/${c.file}`),
    el('pre', '', JSON.stringify(c.record, null, 1)));
  li.append(focus, body, tools);
  if (form) li.append(form);
  li.append(raw);
  return li;
}

function showSurvey() {
  const item = shownSurvey();
  const total = reviewing.items.length;
  $('survey-empty').hidden = Boolean(total);
  $('survey-review').hidden = !total;
  if (!item) return;
  ensureFrame();
  $('survey-count').textContent = `${reviewing.at + 1} of ${total}`;
  $('survey-prev').disabled = reviewing.at === 0;
  $('survey-next').disabled = reviewing.at === total - 1;
  $('survey-email').textContent = item.email;
  const n = item.changes.length;
  $('survey-when').textContent = `${WHEN.format(new Date(item.createdAt))} · ${n ? `${n} change${n === 1 ? '' : 's'}`
    : 'no changes left, so it can only be rejected'}`;
  $('survey-changes').replaceChildren(...item.changes.map((c, i) => changeLine(c, i, item)));
  $('survey-errors').replaceChildren();
  $('survey-approve').disabled = !n;
  sendPreview();
}

async function loadSurveys() {
  const { items, ready, previewUrl, categories } = await api('survey');
  $('survey-setup').hidden = ready;
  Object.assign(reviewing, { items, previewUrl, categories: categories ?? {}, at: Math.min(reviewing.at, Math.max(items.length - 1, 0)) });
  showSurvey();
  say(items.length ? `${items.length} survey${items.length === 1 ? '' : 's'} waiting` : 'No surveys to review');
}

function step(by) {
  const next = reviewing.at + by;
  if (reviewing.busy || next < 0 || next >= reviewing.items.length) return;
  reviewing.at = next;
  showSurvey();
}

function enableNav() {
  $('survey-reject').disabled = false;
  $('survey-approve').disabled = !shownSurvey()?.changes.length;
  $('survey-prev').disabled = reviewing.at === 0;
  $('survey-next').disabled = reviewing.at >= reviewing.items.length - 1;
}

async function actOnSurvey(kind) {
  const item = shownSurvey();
  if (!item || reviewing.busy) return;
  const body = { ids: [item.id] };
  const n = item.changes.length;
  if (kind === 'approve' && !confirm(`Commit ${n} change${n === 1 ? '' : 's'} from ${item.email} to the map's data on main?`)) return;
  if (kind === 'reject') {
    const note = prompt('Reason (optional, shown to nobody but reviewers):');
    if (note === null) return;
    if (note.trim()) body.note = note.trim();
  }
  $('survey-errors').replaceChildren();
  say(kind === 'approve' ? 'Committing…' : 'Rejecting…');
  // A commit takes a few seconds; a second click would apply the same survey twice.
  reviewing.busy = true;
  for (const id of ['survey-approve', 'survey-reject', 'survey-prev', 'survey-next']) $(id).disabled = true;
  let done;
  try {
    done = await api(`survey/${kind}`, { method: 'POST', body: JSON.stringify(body) });
  } catch (err) {
    reviewing.busy = false;
    enableNav();
    const problems = err.body?.submissions?.[item.id] ?? err.body?.errors ?? [err.message];
    $('survey-errors').replaceChildren(...problems.map(p => el('li', '', p)));
    return say('Nothing was committed: fix or reject this survey');
  }
  reviewing.busy = false;
  // The list closes up, so the same position now holds the next survey.
  await loadSurveys().catch(err => say(err.message));
  enableNav();
  say(kind === 'approve' ? `Committed ${done.commit.slice(0, 7)}: ${done.message}. The map updates after the site rebuilds.`
    : 'Rejected');
}

document.addEventListener('keydown', event => {
  if ($('survey').hidden || $('survey-review').hidden || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  if (event.key === 'ArrowLeft') step(-1);
  else if (event.key === 'ArrowRight') step(1);
});

// An events file is a list of event records, each with its poster as base64. They go one at a time so a bad one
// only stops itself.
let importing = [];
async function readImport() {
  const file = $('import-file').files[0];
  importing = [];
  $('import-go').disabled = true;
  $('import-log').replaceChildren();
  if (!file) { $('import-count').textContent = ''; return; }
  try {
    const list = JSON.parse(await file.text());
    importing = Array.isArray(list) ? list.filter(e => e && typeof e === 'object') : [];
  } catch { importing = []; }
  $('import-count').textContent = importing.length ? `${importing.length} events ready` : 'That file is not a list of events.';
  $('import-go').disabled = !importing.length;
}

async function runImport() {
  $('import-go').disabled = true;
  $('import-bar').hidden = false;
  $('import-bar').max = importing.length;
  const log = $('import-log');
  let queued = 0;
  for (const [i, event] of importing.entries()) {
    const line = document.createElement('li');
    // The server sometimes drops a request when its tiny CPU budget runs out; the next try lands on a fresh
    // instance, so a failed server error is tried again after a short wait. A refusal (422) is not.
    let failure = null;
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        await api('import-event', { method: 'POST', body: JSON.stringify(event) });
        queued += 1;
        line.textContent = `Queued: ${event.title}`;
        failure = null;
        break;
      } catch (err) {
        failure = err;
        if (err.status && err.status < 500) break;
        await new Promise(resolve => setTimeout(resolve, 1500 * attempt));
      }
    }
    if (failure) {
      line.textContent = `Not queued: ${event.title ?? `event ${i + 1}`}: ${failure.message}`;
      line.className = 'warnings';
    }
    await new Promise(resolve => setTimeout(resolve, 400));
    log.append(line);
    $('import-bar').value = i + 1;
  }
  say(`${queued} of ${importing.length} queued. Review them on the To review tab.`);
}

const SECTIONS = { review: () => loadList(), published: () => loadPublished(), survey: () => loadSurveys(), import: async () => {} };

function showTab(name, load = true) {
  for (const key of Object.keys(SECTIONS)) $(`tab-${key}`).setAttribute('aria-pressed', String(key === name));
  document.querySelector('main').hidden = name !== 'review';
  $('published').hidden = name !== 'published';
  $('survey').hidden = name !== 'survey';
  $('import').hidden = name !== 'import';
  if (load) SECTIONS[name]().catch(err => say(err.message));
}

$('import-file').addEventListener('change', readImport);
$('import-go').addEventListener('click', () => runImport().catch(err => say(err.message)));
for (const key of Object.keys(SECTIONS)) $(`tab-${key}`).addEventListener('click', () => showTab(key));
$('survey-approve').addEventListener('click', () => actOnSurvey('approve'));
$('survey-reject').addEventListener('click', () => actOnSurvey('reject'));
$('survey-prev').addEventListener('click', () => step(-1));
$('survey-next').addEventListener('click', () => step(1));
$('edit').addEventListener('click', () => openEdit().catch(err => say(err.message)));
$('e-cancel').addEventListener('click', () => { $('edit-form').hidden = true; });
$('e-show').addEventListener('change', () => { $('e-show-at-label').hidden = $('e-show').value !== 'custom'; });
$('edit-form').addEventListener('submit', saveEdit);
$('approve').addEventListener('click', () => act('approve'));
$('reject').addEventListener('click', () => act('reject'));
$('mark').addEventListener('click', () => mark().catch(err => say(err.message)));
$('signout').addEventListener('click', async () => {
  await api('signout', { method: 'POST', body: '{}' }).catch(() => {});
  location.reload();
});

// Google's script is only fetched when someone needs to sign in.
async function showSignIn() {
  $('signin').hidden = false;
  const { clientId } = await api('signin');
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => {
    google.accounts.id.initialize({ client_id: clientId, callback: async ({ credential }) => {
      try {
        await api('session', { method: 'POST', body: JSON.stringify({ credential }) });
        location.reload();
      } catch (err) { say(err.message); }
    } });
    google.accounts.id.renderButton($('google'), { theme: 'outline', size: 'large', text: 'signin_with' });
  };
  script.onerror = () => say('Could not load Google sign-in');
  document.head.append(script);
}

api('me').then(({ email }) => {
  $('who').textContent = email;
  $('signout').hidden = false;
  $('tabs').hidden = false;
  document.querySelector('main').hidden = false;
  return loadList();
}).catch(err => {
  if (err.status !== 403) return say(err.message);
  showSignIn().catch(e => say(e.message));
});
