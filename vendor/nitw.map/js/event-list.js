import { metres } from './geo.js';
import { SPEED_MS } from './route.js';
import { campusDay } from './stalls.js';
import { eventPoint, eventVenue, onShownVenue, panelEvents } from './events.js';

export { campusDay };

// Campus clock read straight off the UTC getters, so labels never depend on the visitor's zone or locale.
const IST = 5.5 * 3600e3;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const campus = value => new Date(new Date(value).getTime() + IST);
const clock = value => {
  const d = campus(value), h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const weekday = value => DAYS[campus(value).getUTCDay()];
const date = value => `${campus(value).getUTCDate()} ${MONTHS[campus(value).getUTCMonth()]}`;
const dayAfter = day => new Date(Date.parse(`${day}T00:00:00Z`) + 86400e3).toISOString().slice(0, 10);
const time = at => (at instanceof Date ? at : new Date(at)).getTime();
const isLive = (event, at) => Date.parse(event.startsAt) <= time(at) && time(at) < Date.parse(event.endsAt);

// Without a set time, an event is listed from the start of its campus day, so "Later today" has something in it.
const dayStart = value => Date.parse(`${campusDay(value)}T00:00:00+05:30`);

export function shownEvents(records, data, at = new Date()) {
  return panelEvents(records, at).filter(event => onShownVenue(event, data, at)
    && time(at) >= (event.showFrom ? Date.parse(event.showFrom) : dayStart(event.startsAt)));
}

export function distanceTo(event, data, here) {
  const point = here && data && eventPoint(event, data);
  return point ? metres(here, point) : null;
}

const byStart = (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt);
const sorter = ({ here, data }) => here && data
  ? (a, b) => (distanceTo(a, data, here) ?? Infinity) - (distanceTo(b, data, here) ?? Infinity) || byStart(a, b)
  : byStart;

const GROUPS = [['live', 'Live now'], ['today', 'Later today'], ['tomorrow', 'Tomorrow'], ['later', 'Rest of the fest']];
const groupOf = (event, at) => {
  if (isLive(event, at)) return 'live';
  const day = campusDay(event.startsAt), today = campusDay(at);
  return day === today ? 'today' : day === dayAfter(today) ? 'tomorrow' : 'later';
};

export function groupEvents(events, at = new Date(), { here = null, data = null } = {}) {
  const order = sorter({ here, data });
  return GROUPS.map(([key, title]) => ({ key, title,
    events: events.filter(event => groupOf(event, at) === key).sort(order) })).filter(group => group.events.length);
}

export function stripEvents(events, at = new Date(), { here = null, data = null } = {}) {
  const live = events.filter(event => groupOf(event, at) === 'live').sort(sorter({ here, data }));
  const later = events.filter(event => groupOf(event, at) === 'today').sort(byStart);
  return [...live, ...later].slice(0, 12);
}

export const formatDistance = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
export const walkMinutes = m => Math.max(1, Math.ceil(m / SPEED_MS.walk / 60));

const startsWhen = (event, at) => {
  const day = campusDay(event.startsAt), today = campusDay(at);
  return day === today ? clock(event.startsAt)
    : day === dayAfter(today) ? `Tomorrow ${clock(event.startsAt)}`
      : `${weekday(event.startsAt)} ${date(event.startsAt)} · ${clock(event.startsAt)}`;
};

export function statusLine(event, at = new Date()) {
  if (isLive(event, at)) {
    const sameDay = campusDay(event.endsAt) === campusDay(at);
    return `LIVE · ENDS ${sameDay ? '' : `${weekday(event.endsAt)} `}${clock(event.endsAt)}`.toUpperCase();
  }
  const when = startsWhen(event, at);
  return (campusDay(event.startsAt) === campusDay(at) ? `STARTS ${when}` : when).toUpperCase();
}

export function stripStatus(event, at = new Date()) {
  if (isLive(event, at)) return { text: `Live · until ${clock(event.endsAt)}`, live: true };
  const day = campusDay(event.startsAt), today = campusDay(at);
  return { text: day === today ? clock(event.startsAt)
    : day === dayAfter(today) ? `Tomorrow ${clock(event.startsAt)}`
      : `${weekday(event.startsAt)} ${date(event.startsAt)}`, live: false };
}

export function whenBand(event) {
  const { startsAt: start, endsAt: end } = event;
  if (campusDay(start) === campusDay(end)) {
    return { big: date(start).toUpperCase(), sub: `${clock(start)} – ${clock(end)}` };
  }
  const sameMonth = campus(start).getUTCMonth() === campus(end).getUTCMonth();
  const big = sameMonth ? `${campus(start).getUTCDate()} – ${date(end)}` : `${date(start)} – ${date(end)}`;
  return { big: big.toUpperCase(), sub: `${weekday(start)} ${clock(start)} → ${weekday(end)} ${clock(end)}` };
}

export const shortVenue = name => /^([A-Z0-9]{2,6})\s*[-–]\s*\S/.exec(name ?? '')?.[1] ?? name;

const fold = s => (s ?? '').toString().normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function matchEvents(events, query, data) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return events;
  return events.filter(event => {
    const venue = eventVenue(event, data)?.feature.properties?.name;
    const text = fold([event.title, event.organizer, venue, event.room].join(' '));
    return words.every(word => text.includes(word));
  });
}

// The small line under a title in the Later list: the venue, and the day when it is not today.
export function laterDay(event, at = new Date()) {
  const day = campusDay(event.startsAt), today = campusDay(at);
  return day === today ? '' : day === dayAfter(today) ? 'tomorrow' : `${weekday(event.startsAt)} ${date(event.startsAt)}`;
}
