// The Now tab of Campus: what is on and what the messes are serving, at this minute.
import { eventPhase } from './events.js';
import { stripStatus } from './event-list.js';
import { mealNow, range, dayKey } from './mess.js';

const SOON_MS = 3 * 3600e3;
const MEAL = { breakfast: 'Breakfast', lunch: 'Lunch', snacks: 'Snacks', dinner: 'Dinner' };
const minutes = text => { const [h, m] = String(text).split(':').map(Number); return h * 60 + (m || 0); };
const campusMinute = at => { const d = new Date(at.getTime() + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

export function nowSummary({ events = [], messes = [], at = new Date() }) {
  const byStart = (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt);
  const on = events.filter(event => eventPhase(event, at) === 'on').sort(byStart);
  const soon = events.filter(event => eventPhase(event, at) === 'upcoming'
    && Date.parse(event.startsAt) - at.getTime() <= SOON_MS).sort(byStart);
  const meals = messes.flatMap(mess => {
    const { live, next } = mealNow(mess.meals, at);
    const key = live ?? next;
    if (!key) return [];
    const meal = mess.meals[key];
    const tomorrow = !live && minutes(meal.from) <= campusMinute(at);
    return [{ mess, key, name: MEAL[key], live: Boolean(live), tomorrow, range: range(meal),
      items: tomorrow ? [] : (meal.days?.[dayKey(at)] ?? []).slice(0, 4) }];
  });
  return { on, soon, meals };
}

const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {},
  text === undefined ? {} : { textContent: text });

function section(title, rows) {
  const head = el('div', 'head');
  head.append(el('h2', '', title));
  const group = el('div', 'group');
  for (const { main, sub, badge, onClick } of rows) {
    const item = el(onClick ? 'button' : 'div', 'item');
    if (onClick) { item.type = 'button'; item.addEventListener('click', onClick); }
    const text = el('span', 'main');
    text.append(el('b', '', main), el('small', '', sub));
    item.append(text);
    if (badge) item.append(el('span', 'now-badge', badge));
    group.append(item);
  }
  return [head, group];
}

export function initNow({ events, messes, showEvent, showMess, clock = () => new Date() }) {
  const pane = document.getElementById('now-pane');
  let timer = null;

  function render() {
    const { on, soon, meals } = nowSummary({ events: events(), messes: messes(), at: clock() });
    const parts = [];
    const eventRow = live => event => ({ main: event.title, sub: `${stripStatus(event, clock()).text} · ${event.organizer ?? ''}`.replace(/ · $/, ''),
      badge: live ? 'LIVE' : null, onClick: () => showEvent(event) });
    if (on.length) parts.push(...section('Happening now', on.map(eventRow(true))));
    if (soon.length) parts.push(...section('Starting soon', soon.map(eventRow(false))));
    if (meals.length) parts.push(...section('Mess', meals.map(meal => ({
      main: `${meal.mess.name} · ${meal.name}`,
      sub: [meal.tomorrow ? `Tomorrow, ${meal.range}` : meal.range, meal.items.join(', ')].filter(Boolean).join(' · '),
      badge: meal.live ? 'SERVING' : null, onClick: () => showMess(meal.mess) }))));
    if (!parts.length) parts.push(el('p', 'campus-empty', 'Nothing to show right now.'));
    pane.replaceChildren(...parts);
  }

  // Only while it is on screen: draw when shown, then keep the minute current.
  new MutationObserver(() => {
    clearInterval(timer);
    if (pane.hidden) return;
    render();
    timer = setInterval(render, 60000);
  }).observe(pane, { attributes: true, attributeFilter: ['hidden'] });
  return { render };
}
