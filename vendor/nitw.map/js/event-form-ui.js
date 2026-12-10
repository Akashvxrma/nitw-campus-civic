// The event form on the page: fields, building search, poster and errors. Shared by the
// new-event and edit pages. Everything an organiser typed goes in as text, never as markup.
import { CATEGORIES, SHOW, LIMITS, campusParts, showChoiceOf, posterSize, posterFits, venuesFrom, findVenues, stallVenues,
  fieldOf, tidy } from './event-form.js';

export function followTheme() {
  let stored = null;
  try { stored = localStorage.getItem('nitw-theme'); } catch { /* private mode */ }
  const light = stored ? stored === 'light' : window.matchMedia?.('(prefers-color-scheme: light)').matches;
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'text') el.textContent = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.filter(c => c != null && c !== false));
  return el;
}

const idOf = key => 'ev-' + key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const errorFor = key => h('p', { class: 'field-error', 'data-for': key, id: `${idOf(key)}-err`, hidden: true });

function text(key, label, { type = 'text', optional, help, area, autocomplete, placeholder, inputmode, quiet } = {}) {
  const limit = LIMITS[key];
  const control = h(area ? 'textarea' : 'input', { id: idOf(key), name: key, class: 'input', type: area ? null : type,
    maxlength: limit, autocomplete: autocomplete ?? 'off', placeholder, inputmode, spellcheck: type === 'email' ? 'false' : null,
    'aria-describedby': [help && `${idOf(key)}-help`, `${idOf(key)}-err`].filter(Boolean).join(' ') });
  const count = limit && area ? h('span', { class: 'count', 'aria-hidden': 'true' }) : null;
  if (count) {
    const update = () => { count.textContent = `${control.value.length}/${limit}`; };
    control.addEventListener('input', update);
    update();
  }
  return h('div', { class: 'row' },
    h('label', { for: control.id, class: quiet ? 'sr-only' : null }, label, optional ? h('span', { class: 'optional', text: ' (optional)' }) : null, count),
    control, help ? h('p', { class: 'help', id: `${idOf(key)}-help`, text: help }) : null, errorFor(key));
}

function chips(name, label, options, checked) {
  const group = h('div', { class: 'chips', role: 'radiogroup', 'aria-labelledby': `${idOf(name)}-label`,
    'aria-describedby': `${idOf(name)}-err`, id: idOf(name) });
  for (const [value, words] of options) {
    group.append(h('label', { class: 'chip' },
      h('input', { type: 'radio', name, value, checked: value === checked }), words));
  }
  return h('div', { class: 'row' }, h('span', { class: 'label', id: `${idOf(name)}-label`, text: label }), group,
    errorFor(name));
}

const SEARCH_ICON = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'combo-icon');
  svg.setAttribute('width', '17'); svg.setAttribute('height', '17'); svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(svg.namespaceURI, 'circle');
  c.setAttribute('cx', '8'); c.setAttribute('cy', '8'); c.setAttribute('r', '5.2');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d', 'M12 12 L16 16'); p.setAttribute('stroke-linecap', 'round');
  svg.append(c, p);
  return svg;
};

function when(prefix, label, dateKey, timeKey) {
  const date = h('input', { id: idOf(dateKey), name: dateKey, type: 'date', class: 'input', 'aria-label': `${label} date`,
    'aria-describedby': `${idOf(dateKey)}-err` });
  const time = h('input', { id: idOf(timeKey), name: timeKey, type: 'time', class: 'input', 'aria-label': `${label} time`,
    'aria-describedby': `${idOf(timeKey)}-err` });
  return h('div', { class: 'row' }, h('span', { class: 'label', text: label }),
    h('div', { class: 'pair' }, date, time), errorFor(dateKey), errorFor(timeKey));
}

async function loadVenues() {
  const get = path => fetch(new URL(path, import.meta.url)).then(r => r.ok ? r.json() : null).catch(() => null);
  const [places, features, ...raw] = await Promise.all(['../data/curated/places.json', '../data/curated/features.json',
    ...['amenities', 'boarder', 'buildings', 'indoor'].map(n => `../data/raw/${n}.json`)].map(get));
  return [...venuesFrom(raw.filter(Boolean), places ?? []), ...stallVenues(features, raw[2])];
}

// The poster is drawn again at most 1100 px on its long side and re-encoded, which drops EXIF and GPS.
const toBlob = (canvas, type, quality) => new Promise(r => canvas.toBlob(r, type, quality));
const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

export async function preparePoster(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This picture could not be opened. Use a JPEG, PNG or WebP image.');
  }
  const size = posterSize(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement('canvas'), size);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size.width, size.height);
  g.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close?.();
  let blob = await toBlob(canvas, 'image/webp', 0.8);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', 0.8);
  if (!blob) throw new Error('This picture could not be prepared. Try another image.');
  if (!posterFits(blob.size)) throw new Error('This poster is still over 1.5 MB after shrinking. Try a simpler image.');
  return { blob, base64: await toBase64(blob), ...size };
}

export function mountForm(form, { email = true, posterLabel = 'Poster' } = {}) {
  const fields = h('div', { id: 'ev-fields' });
  // The page reads like the event's own page: the poster first, then the name, then When, Where and About.
  const head = h('fieldset', { class: 'sect head' }, h('legend', { class: 'sr-only', text: 'The event' }),
    text('title', 'Event title', { placeholder: 'Event name', quiet: true }),
    text('organizer', 'Club name', { autocomplete: 'organization', placeholder: 'Club or organiser', quiet: true }),
    chips('category', 'Category', CATEGORIES, null));
  const about = h('fieldset', { class: 'sect' }, h('legend', { text: 'About' }),
    text('description', 'Description', { area: true, optional: true, quiet: true, placeholder: 'What to expect, who can come, what to bring',
      help: null }));
  const who = email ? h('fieldset', { class: 'sect' }, h('legend', { text: 'Your email' }),
    text('email', 'Your email', { type: 'email', autocomplete: 'email', inputmode: 'email', quiet: true,
      placeholder: 'you@student.nitw.ac.in', help: 'Only the reviewers see this, in case they have a question.' })) : null;

  const search = h('input', { id: 'ev-building', class: 'input', type: 'text', role: 'combobox', autocomplete: 'off',
    'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'ev-building-list',
    'aria-describedby': 'ev-building-chosen ev-anchor-err', placeholder: 'Search buildings', spellcheck: 'false' });
  const list = h('ul', { id: 'ev-building-list', class: 'options', role: 'listbox', 'aria-label': 'Buildings', hidden: true });
  const chosen = h('p', { class: 'chosen', id: 'ev-building-chosen', hidden: true });
  const where = h('fieldset', { class: 'sect' }, h('legend', { text: 'Where' }),
    h('div', { class: 'row' }, h('label', { for: 'ev-building', class: 'sr-only', text: 'Building' }),
      h('div', { class: 'combo' }, SEARCH_ICON(), search, list), chosen, errorFor('anchor')),
    text('room', 'Room or spot', { optional: true, quiet: true, placeholder: 'Room or spot (optional), e.g. Seminar hall 2' }),
    text('spot', 'Exact spot on the map', { optional: true, inputmode: 'url', placeholder: 'Paste a map link',
      help: 'To put the poster on an exact spot, like a lawn or a gate: on the campus map, long-press the spot, tap Start, then copy the page link and paste it here.' }));

  const timing = h('fieldset', { class: 'sect' }, h('legend', { text: 'When' }),
    h('p', { class: 'zone', text: 'Campus time (IST), whatever your phone is set to' }),
    when('start', 'Starts', 'date', 'start'), when('end', 'Ends', 'endDate', 'end'),
    chips('show', 'Appears on the map', SHOW, 'start'));

  const file = h('input', { id: 'ev-poster', type: 'file', accept: 'image/jpeg,image/png,image/webp',
    'aria-describedby': 'ev-poster-help ev-poster-err' });
  const art = h('span', { class: 'pick-art', 'aria-hidden': 'true' });
  art.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 3.5 3L15 13l5 4.5"/></svg>';
  const pickWords = h('span', { class: 'pick-words', text: 'Add your poster' });
  const preview = h('div', { id: 'ev-poster-preview', class: 'preview', hidden: true });
  const poster = h('fieldset', { class: 'sect poster' }, h('legend', { class: 'sr-only', text: posterLabel }),
    h('div', { class: 'row' }, preview, h('label', { class: 'poster-pick' }, file,
      art, pickWords),
      h('p', { class: 'help', id: 'ev-poster-help',
        text: 'Optional. JPEG, PNG or WebP. It is resized and the photo\'s location data is removed before sending.' }),
      errorFor('poster')));

  fields.append(poster, head, timing, where, about, ...(who ? [who] : []));
  form.prepend(fields);

  const state = { anchor: null, venues: [], poster: null, posterBusy: null, active: -1, shown: [] };
  const venuesReady = loadVenues().then(v => { state.venues = v; return v; });
  const control = name => form.querySelector('#' + idOf(name));
  const pick = poster.querySelector('.poster-pick');

  const choose = venue => {
    state.anchor = venue?.id ?? null;
    if (venue) search.value = venue.name;
    chosen.hidden = !venue;
    chosen.textContent = venue ? venue.hint : '';
    if (venue) setErrors(form, [], { only: 'anchor' });
    closeList();
  };
  const closeList = () => { list.hidden = true; search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant'); state.active = -1; };
  const highlight = i => {
    state.active = i;
    [...list.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
    const li = list.children[i];
    if (li?.id) { search.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
  };
  const showList = () => {
    state.shown = findVenues(state.venues, search.value);
    list.replaceChildren(...state.shown.map((v, i) => h('li', { role: 'option', id: `ev-venue-${i}`, 'aria-selected': 'false',
      'data-id': v.id }, h('span', { text: v.name }), h('span', { class: 'opt-hint', text: v.hint }))));
    if (!state.shown.length && search.value.trim()) {
      list.append(h('li', { class: 'none', 'aria-disabled': 'true', text: 'No building by that name. Try another word.' }));
    }
    const open = Boolean(search.value.trim());
    list.hidden = !open;
    search.setAttribute('aria-expanded', String(open));
    if (open) list.scrollIntoView({ block: 'nearest' });
  };
  search.addEventListener('input', () => {
    if (state.anchor) { state.anchor = null; chosen.hidden = true; }
    venuesReady.then(showList);
  });
  search.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); highlight(Math.min(state.active + 1, state.shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(Math.max(state.active - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = state.shown[state.active] ?? (state.shown.length === 1 ? state.shown[0] : null);
      if (pick) choose(pick);
    } else if (e.key === 'Escape') closeList();
  });
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => {
    const li = e.target.closest('li[data-id]');
    if (li) choose(state.shown.find(v => v.id === li.dataset.id));
  });
  search.addEventListener('blur', () => setTimeout(closeList, 0));

  // Fixing a field clears its own complaint, and the list of them goes until the next send.
  const settle = e => {
    if (e.target.name && e.target.type !== 'file') setErrors(form, [], { only: e.target.name });
    const summary = form.querySelector('.summary');
    if (summary) summary.hidden = true;
  };
  form.addEventListener('input', settle);
  form.addEventListener('change', settle);

  // The end day follows the start day until someone sets it apart.
  const startDay = control('date'), endDay = control('endDate');
  startDay.addEventListener('change', () => {
    if (!endDay.value || endDay.value < startDay.value) {
      endDay.value = startDay.value;
      setErrors(form, [], { only: 'endDate' });
    }
  });

  const clearPoster = () => {
    if (state.poster?.url) URL.revokeObjectURL(state.poster.url);
    state.poster = null;
    file.value = '';
    preview.replaceChildren();
    preview.hidden = true;
    pickWords.textContent = 'Add your poster';
    pick.hidden = false;
  };
  file.addEventListener('change', () => {
    const picked = file.files?.[0];
    setErrors(form, [{ field: 'poster', message: '' }], { only: 'poster' });
    if (!picked) return;
    state.posterBusy = preparePoster(picked).then(result => {
      clearPoster();
      const url = URL.createObjectURL(result.blob);
      state.poster = { ...result, url };
      const remove = h('button', { type: 'button', class: 'btn btn-quiet', id: 'ev-poster-remove', text: 'Remove' });
      remove.addEventListener('click', clearPoster);
      preview.replaceChildren(h('img', { src: url, alt: 'Poster preview' }),
        h('div', { class: 'preview-meta' },
          h('span', { text: `${result.width} × ${result.height} · ${Math.round(result.blob.size / 1024)} KB` }), remove));
      preview.hidden = false;
      pick.hidden = true;
    }, error => {
      clearPoster();
      setErrors(form, [{ field: 'poster', message: error.message }], { only: 'poster' });
    }).finally(() => { state.posterBusy = null; });
  });

  return {
    venuesReady,
    read() {
      const value = name => control(name)?.value ?? '';
      return { email: email ? value('email') : undefined, organizer: value('organizer'), title: value('title'),
        category: form.querySelector('input[name="category"]:checked')?.value ?? '',
        anchor: state.anchor ?? '', room: value('room'), spot: value('spot'), description: value('description'),
        date: value('date'), start: value('start'), endDate: value('endDate'), end: value('end'),
        show: form.querySelector('input[name="show"]:checked')?.value ?? 'start' };
    },
    async poster() {
      await state.posterBusy;
      return state.poster?.base64 ?? null;
    },
    async fill(event) {
      const set = (name, value) => { const el = control(name); if (el) { el.value = value ?? ''; el.dispatchEvent(new Event('input')); } };
      set('organizer', event.organizer);
      set('title', event.title);
      set('room', event.room);
      set('spot', Array.isArray(event.at) ? event.at.join(', ') : '');
      set('description', event.description);
      const check = (name, value) => {
        const input = [...form.querySelectorAll(`input[name="${name}"]`)].find(i => i.value === value);
        if (input) input.checked = true;
      };
      check('category', event.category);
      if (event.startsAt) {
        const s = campusParts(event.startsAt);
        set('date', s.date); set('start', s.time);
        check('show', showChoiceOf(event.showFrom, event.startsAt));
      }
      if (event.endsAt) { const e = campusParts(event.endsAt); set('endDate', e.date); set('end', e.time); }
      const venues = await venuesReady;
      const venue = venues.find(v => v.id === event.anchor);
      if (venue) choose(venue);
      else if (event.anchor) {
        state.anchor = event.anchor;
        chosen.hidden = false;
        chosen.textContent = 'The building you chose before';
      }
    },
    clearPoster
  };
}

const ERROR_KEYS = ['email', 'organizer', 'title', 'category', 'anchor', 'room', 'spot', 'description', 'date', 'start', 'endDate',
  'end', 'show', 'poster'];
const CONTROL = { anchor: 'building' };

export function setErrors(form, errors, { only } = {}) {
  for (const key of only ? [only] : ERROR_KEYS) {
    const mine = errors.filter(e => e.field === key && e.message).map(e => e.message);
    const el = form.querySelector(`.field-error[data-for="${key}"]`);
    if (el) { el.textContent = mine.join(' '); el.hidden = !mine.length; }
    const control = form.querySelector('#' + idOf(CONTROL[key] ?? key));
    if (control) {
      if (mine.length) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    }
  }
}

// Server messages are matched to a field where one fits; all of them also go in the summary.
export function serverErrors(messages) {
  return messages.map(m => ({ field: fieldOf(m), message: tidy(m) }));
}

export function showSummary(summary, messages, heading = 'Please check these and send again:') {
  if (!messages.length) { summary.hidden = true; summary.replaceChildren(); return; }
  summary.replaceChildren(h('p', { text: messages.length === 1 ? messages[0] : heading }),
    messages.length > 1 ? h('ul', {}, ...messages.map(m => h('li', { text: m }))) : null);
  summary.hidden = false;
  summary.focus({ preventScroll: true });
  summary.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
