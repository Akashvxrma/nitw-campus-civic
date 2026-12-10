// The event form's rules, kept free of the page so they can be tested: campus time, the
// server's limits, its error messages and the venue list it accepts.

import { CAMPUS_BOUNDS } from './geo.js';
import { isStall, nearestBuilding, shownFeatures } from './stalls.js';

export const API = 'https://map-api.sdcnitw.in';
export const CATEGORIES = [['music', 'Music'], ['talk', 'Talk'], ['sports', 'Sports'], ['culture', 'Culture'],
  ['workshop', 'Workshop'], ['other', 'Other']];
export const SHOW = [['start', 'When it starts', 0], ['1d', '1 day before', 1], ['3d', '3 days before', 3],
  ['1w', '1 week before', 7]];
export const LIMITS = { title: 80, organizer: 60, room: 40, description: 500 };
export const MAX_POSTER = 1_500_000;
const D = 24 * 3600e3;
const IST = 5.5 * 3600e3;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Campus time whatever the phone's zone: the string is built, never parsed through local time.
export function campusTime(date, time) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && /^\d{2}:\d{2}$/.test(time ?? '')
    ? `${date}T${time}:00+05:30` : null;
}

const istIso = ms => new Date(ms + IST).toISOString().slice(0, 19) + '+05:30';

export function campusParts(iso) {
  const s = istIso(Date.parse(iso));
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

export function showFromFor(choice, startsAt) {
  const days = SHOW.find(([value]) => value === choice)?.[2];
  const start = Date.parse(startsAt ?? '');
  return days && Number.isFinite(start) ? istIso(start - days * D) : null;
}

export function showChoiceOf(showFrom, startsAt) {
  const ahead = (Date.parse(startsAt) - Date.parse(showFrom ?? '')) / D;
  if (!Number.isFinite(ahead)) return 'start';
  return SHOW.reduce((best, s) => Math.abs(s[2] - ahead) < Math.abs(best[2] - ahead) ? s : best)[0];
}

// The exact spot is pasted as a map link (?from=, ?to=, ?at=), a Google Maps link or bare numbers, in either order:
// on campus the longitude is always near 79.5 and the latitude near 18, so the order can't be mistaken.
const [[WEST, SOUTH], [EAST, NORTH]] = CAMPUS_BOUNDS;
const SPOT_ERROR = 'Paste a map link or longitude, latitude of a spot on campus.';
export function parseSpot(text) {
  const value = (text ?? '').trim();
  if (!value) return { spot: null };
  let source = value;
  try {
    const params = new URL(value).searchParams;
    source = params.get('at') ?? params.get('from') ?? params.get('to') ?? params.get('q') ?? value;
  } catch { }
  const numbers = (source.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (numbers.length < 2) return { error: SPOT_ERROR };
  const [a, b] = numbers;
  const spot = a > b ? [a, b] : [b, a];
  if (spot[0] < WEST || spot[0] > EAST || spot[1] < SOUTH || spot[1] > NORTH) return { error: SPOT_ERROR };
  return { spot: spot.map(n => Math.round(n * 1e6) / 1e6) };
}

// 1100 px is sharp on any phone and keeps the upload small enough for the review service's CPU budget.
export function posterSize(width, height, longest = 1100) {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export const posterFits = bytes => bytes <= MAX_POSTER;

const squash = value => (value ?? '').split(/\s+/).filter(Boolean).join(' ');

export function payloadOf(f) {
  const body = { organizer: squash(f.organizer), title: squash(f.title), category: f.category, anchor: f.anchor };
  if (squash(f.room)) body.room = squash(f.room);
  body.startsAt = campusTime(f.date, f.start);
  body.endsAt = campusTime(f.endDate, f.end);
  const shown = showFromFor(f.show, body.startsAt);
  if (shown) body.showFrom = shown;
  if ((f.description ?? '').trim()) body.description = f.description.trim();
  const { spot } = parseSpot(f.spot);
  if (spot) body.at = spot;
  return body;
}

export function checkEvent(f, now = Date.now(), { email = true } = {}) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });
  if (email && !EMAIL.test((f.email ?? '').trim())) add('email', 'Enter a valid email address.');
  const named = [['organizer', 'Club name'], ['title', 'Title']];
  for (const [key, label] of named) {
    const value = squash(f[key]);
    if (!value) add(key, `${label} is required.`);
    else if (value.length > LIMITS[key]) add(key, `${label} must be at most ${LIMITS[key]} characters.`);
  }
  if (!CATEGORIES.some(([value]) => value === f.category)) add('category', 'Pick a category.');
  if (!f.anchor) add('anchor', 'Choose a building from the list.');
  if (squash(f.room).length > LIMITS.room) add('room', `Room must be at most ${LIMITS.room} characters.`);
  if ((f.description ?? '').trim().length > LIMITS.description) {
    add('description', `Description must be at most ${LIMITS.description} characters.`);
  }
  const { error: spotError } = parseSpot(f.spot);
  if (spotError) add('spot', spotError);
  const start = campusTime(f.date, f.start), end = campusTime(f.endDate, f.end);
  if (!f.date) add('date', 'Pick the day it starts.');
  else if (!start) add('start', 'Pick the time it starts.');
  if (!f.endDate) add('endDate', 'Pick the day it ends.');
  else if (!end) add('end', 'Pick the time it ends.');
  if (start && end) {
    const [s, e] = [Date.parse(start), Date.parse(end)];
    if (e <= s) add('end', 'The event must end after it starts.');
    else if (e - s > 14 * D) add('end', 'An event can last at most 14 days.');
    if (e <= now) add('end', 'This event has already ended.');
    if (s - now > 120 * D) add('date', 'Events can be added at most 120 days ahead.');
  }
  return errors;
}

const FIELD_RULES = [[/^enter a valid email/, 'email'], [/^(title|organizer|room|description|category) /, null],
  [/building|stall/, 'anchor'], [/^startsAt/, 'start'], [/^endsAt/, 'end'], [/^showFrom/, 'show'],
  [/end after|last at most|already ended/, 'end'], [/days ahead/, 'date'], [/poster/, 'poster'], [/exact spot/, 'spot']];

export function fieldOf(message) {
  for (const [rule, field] of FIELD_RULES) {
    const hit = rule.exec(message);
    if (hit) return field ?? hit[1];
  }
  return null;
}

const WORDS = { startsAt: 'the start', endsAt: 'the end', showFrom: '"Show on the map"', organizer: 'club name' };

export function tidy(message) {
  const text = String(message).trim().replace(/\b(startsAt|endsAt|showFrom|organizer)\b/g, w => WORDS[w]);
  return text ? text[0].toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? '' : '.') : '';
}

const said = body => Array.isArray(body?.errors) ? body.errors.filter(e => typeof e === 'string').map(tidy) : [];

export function explain(status, body) {
  const own = said(body);
  if (status === 0) return ["Couldn't reach the server. Check your connection and try again."];
  if (status === 403) return ['The spam check failed. Wait for it to finish, then send again.'];
  if (status === 413) return ['This is too large to send. Try a smaller poster.'];
  if (status === 429) return own.length ? own : ['Too many submissions from this network today. Try again tomorrow.'];
  if (status >= 500) return ['The server is having trouble right now. Please try again in a minute.'];
  return own.length ? own : ['Something went wrong. Please try again.'];
}

// A Python Worker's cold start can answer 503 or Cloudflare error 1102. Those pages carry no
// CORS header, so in a browser they usually surface as a failed fetch.
export const shouldRetry = r => r.error instanceof TypeError || r.status === 503
  || (r.status >= 500 && /\b1102\b/.test(r.text ?? ''));

async function attempt(fetch, url, init) {
  try {
    const response = await fetch(url, init);
    return { status: response.status, text: await response.text() };
  } catch (error) {
    return { error };
  }
}

export async function send(path, { method, body, token, fetch = globalThis.fetch, wait = 1000 } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const init = { method: method ?? (body === undefined ? 'GET' : 'POST'), headers, mode: 'cors', credentials: 'omit' };
  if (body !== undefined) init.body = JSON.stringify(body);
  let result = await attempt(fetch, API + path, init);
  if (shouldRetry(result)) {
    await new Promise(r => setTimeout(r, wait));
    result = await attempt(fetch, API + path, init);
  }
  if (result.error) return { status: 0, body: null };
  let parsed = null;
  try { parsed = JSON.parse(result.text); } catch { /* an error page */ }
  return { status: result.status, body: parsed };
}

export const editLink = (token, origin) => `${origin}/events/edit/#t=${encodeURIComponent(token)}`;

export function describeStatus({ status, live }) {
  if (live?.status === 'removed') {
    return { title: 'Taken down', detail: 'The reviewers took this event off the map.', editable: false };
  }
  if (status === 'withdrawn' || live?.status === 'cancelled') {
    return { title: 'Cancelled', detail: 'This event is cancelled. It can no longer be changed.', editable: false };
  }
  const text = {
    pending: ['Waiting for review', live
      ? 'Your latest changes are waiting for review. The earlier version stays on the map until they are approved.'
      : 'A reviewer will look at it soon. It shows on the map once approved.'],
    approved: ['On the map', 'Approved. It shows on the map from the time you chose until it ends.'],
    rejected: ['Not approved', live
      ? 'Your latest changes were not approved. The earlier version is still on the map.'
      : 'The reviewers did not approve this event. You can change it and send it again.'],
    superseded: ['Replaced by a newer edit', 'A newer version of this event was sent after this one.']
  }[status] ?? ['Unknown', 'This event is in a state the page does not know.'];
  return { title: text[0], detail: text[1], editable: true };
}

// The same venues the server accepts (backend/sync_shared.py), minus roads and doors.
const KIND = { bank: 'Bank', atm: 'ATM', pitch: 'Sports pitch', grass: 'Lawn', stadium: 'Stadium',
  sports_centre: 'Sports centre', restaurant: 'Restaurant', cafe: 'Cafe', fast_food: 'Food',
  post_office: 'Post office', hospital: 'Hospital', library: 'Library', parking: 'Parking' };
const SPORT = { tennis: 'Tennis court', basketball: 'Basketball court', volleyball: 'Volleyball court',
  cricket: 'Cricket ground', football: 'Football ground', badminton: 'Badminton court' };

function kindOf(p) {
  if (p.sport && SPORT[p.sport.split(';')[0]]) return SPORT[p.sport.split(';')[0]];
  const key = p.amenity ?? p.leisure ?? p.landuse;
  if (key) return KIND[key] ?? key.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  if (p.barrier === 'gate' || /gate/i.test(p.name)) return 'Gate';
  return p.building ? 'Building' : 'Campus place';
}

function middle(geometry) {
  const flat = [];
  const walk = c => (typeof c[0] === 'number' ? flat.push(c) : c.forEach(walk));
  if (geometry?.coordinates) walk(geometry.coordinates);
  if (!flat.length) return null;
  return [flat.reduce((s, c) => s + c[0], 0) / flat.length, flat.reduce((s, c) => s + c[1], 0) / flat.length];
}

const COMPASS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];

export function venuesFrom(collections, places = []) {
  const extra = new Map(places.map(p => [p.anchor, p]));
  const found = new Map();
  for (const collection of collections) {
    for (const f of collection?.features ?? []) {
      const p = f.properties ?? {};
      if (!p['@id'] || !p.name) continue;
      if (p.highway || p.entrance) { found.delete(p['@id']); continue; }
      const place = extra.get(p['@id']);
      found.set(p['@id'], { id: p['@id'], name: p.name, hint: kindOf(p), at: middle(f.geometry),
        aliases: [p.short_name, p.alt_name, ...(place?.aliases ?? [])].filter(Boolean),
        popular: place?.popular ?? Infinity });
    }
  }
  const list = [...found.values()];
  // Two places with one name and one kind are told apart by where they sit.
  const twins = new Map();
  for (const v of list) {
    const key = `${v.name}|${v.hint}`;
    twins.set(key, [...(twins.get(key) ?? []), v]);
  }
  for (const group of twins.values()) {
    const placed = group.filter(v => v.at);
    if (group.length < 2 || placed.length < group.length) continue;
    const mid = middle({ coordinates: placed.map(v => v.at) });
    for (const v of group) {
      const angle = Math.atan2(v.at[1] - mid[1], v.at[0] - mid[0]);
      v.hint += ` · ${COMPASS[(Math.round(angle / (Math.PI / 4)) + 8) % 8]}`;
    }
  }
  return list.map(({ at, ...v }) => v).sort((a, b) => a.name.localeCompare(b.name));
}

// Fest stalls are venues while their dates last; a club picks them like a building.
export const stallVenues = (features, buildings, at = new Date()) => shownFeatures(features, at)
  .filter(f => isStall(f.properties) && f.properties.id && f.properties.name)
  .map(f => {
    const near = nearestBuilding(f.geometry, buildings);
    return { id: f.properties.id, name: f.properties.name, hint: near ? `Stall · near ${near}` : 'Stall',
      aliases: ['stall'], popular: Infinity };
  });

const clean = s => (s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = s => clean(s).match(/[\p{L}\p{N}]+/gu) ?? [];

export function findVenues(list, query, limit = 8) {
  const want = words(query);
  if (!want.length) return [];
  const score = v => {
    const names = [v.name, ...v.aliases];
    const all = names.flatMap(words);
    if (!want.every(w => all.some(x => x.startsWith(w)))) return null;
    const q = clean(query).trim();
    return names.some(n => clean(n).startsWith(q)) ? 0 : 1;
  };
  return list.map(v => [score(v), v]).filter(([s]) => s !== null)
    .sort((a, b) => a[0] - b[0] || a[1].popular - b[1].popular || a[1].name.localeCompare(b[1].name))
    .slice(0, limit).map(([, v]) => v);
}
