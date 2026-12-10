import { posterOf, ICONS } from './events.js';
import { distanceTo, formatDistance, statusLine, walkMinutes, whenBand } from './event-list.js';

const $ = id => document.getElementById(id);
const WALK = '<svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="3" r="1.6"/><path d="m7 16 2-5 2.5 2V17M6.5 9.5 8 6h3l2 3.5M9 11l-.8-3.5"/></svg>';
const name = category => category[0].toUpperCase() + category.slice(1);

// Everything an organiser typed goes in as text; only our own icons are markup.
export function renderEventPanel(event, { data, at = new Date(), here = null, place }) {
  const poster = posterOf(event);
  const backdrop = document.querySelector('#event-sheet .event-backdrop');
  backdrop.style.backgroundImage = poster ? `url("${poster.replaceAll('"', '%22')}")` : '';
  backdrop.classList.toggle('no-poster', !poster);

  const art = $('event-poster');
  art.replaceChildren();
  art.disabled = !poster;
  if (poster) {
    const img = document.createElement('img');
    img.alt = `Poster for ${event.title}`;
    img.src = poster;
    art.append(img);
    $('event-poster-view').querySelector('img').src = poster;
  } else {
    art.innerHTML = `<svg width="40" height="40" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[event.category] ?? ICONS.other}</svg>`;
  }
  art.classList.toggle('no-poster', !poster);

  const status = $('event-status');
  status.textContent = statusLine(event, at);
  status.classList.toggle('live', status.textContent.startsWith('LIVE'));
  $('event-title').textContent = event.title;
  $('event-club').textContent = [event.organizer, name(event.category)].filter(Boolean).join(' · ');

  const when = whenBand(event);
  $('event-when-big').textContent = when.big;
  $('event-when-sub').textContent = when.sub;
  const far = distanceTo(event, data, here);
  $('event-where-big').textContent = place.big;
  $('event-where-sub').textContent = [place.sub, far === null ? null : formatDistance(far)].filter(Boolean).join(' · ');

  $('event-about').textContent = event.description ?? '';
  $('event-about').hidden = !event.description;

  $('event-walk').innerHTML = WALK;
  $('event-walk').append(far === null ? 'Directions' : `${walkMinutes(far)} min walk`);
}
