import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { campusTime, campusParts, showFromFor, showChoiceOf, posterSize, posterFits, checkEvent,
  explain, fieldOf, tidy, shouldRetry, send, payloadOf, venuesFrom, findVenues, editLink, describeStatus, stallVenues }
  from '../js/event-form.js';

const NOW = Date.parse('2026-11-02T12:00:00+05:30');
const fields = (overrides = {}) => ({ email: 'a@b.in', organizer: 'Music Club', title: 'DJ Night', category: 'music',
  anchor: 'way/1', date: '2026-11-05', start: '18:00', endDate: '2026-11-05', end: '21:00', show: 'start',
  room: '', description: '', ...overrides });

test('campus time is always IST, whatever the device zone', () => {
  assert.equal(campusTime('2026-11-05', '18:30'), '2026-11-05T18:30:00+05:30');
  assert.equal(campusTime('2026-11-05', ''), null);
  assert.equal(campusTime('5/11/2026', '18:30'), null);
  assert.deepEqual(campusParts('2026-11-05T13:00:00Z'), { date: '2026-11-05', time: '18:30' });
  assert.deepEqual(campusParts('2026-11-05T20:00:00+00:00'), { date: '2026-11-06', time: '01:30' });
  assert.deepEqual(campusParts('2026-11-05T18:30:00+05:30'), { date: '2026-11-05', time: '18:30' });
});

test('show on the map: at the start, or so many days before', () => {
  const start = '2026-11-10T18:00:00+05:30';
  assert.equal(showFromFor('start', start), null);
  assert.equal(showFromFor('1d', start), '2026-11-09T18:00:00+05:30');
  assert.equal(showFromFor('3d', start), '2026-11-07T18:00:00+05:30');
  assert.equal(showFromFor('1w', start), '2026-11-03T18:00:00+05:30');
  assert.equal(showFromFor('1d', null), null);
  assert.equal(showChoiceOf(undefined, start), 'start');
  assert.equal(showChoiceOf('2026-11-07T12:30:00Z', start), '3d');
  assert.equal(showChoiceOf('2026-11-03T18:00:00+05:30', start), '1w');
});

test('posters scale so the long side is at most 1100 px', () => {
  assert.deepEqual(posterSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(posterSize(4000, 3000), { width: 1100, height: 825 });
  assert.deepEqual(posterSize(1080, 4320), { width: 275, height: 1100 });
  assert.equal(posterFits(1_500_000), true);
  assert.equal(posterFits(1_500_001), false);
});

test('the form checks the same limits as the server', () => {
  assert.deepEqual(checkEvent(fields(), NOW), []);
  const errs = checkEvent(fields({ email: 'nope', title: 'x'.repeat(81), organizer: '', category: '',
    anchor: '', room: 'r'.repeat(41), description: 'd'.repeat(501) }), NOW);
  assert.deepEqual(errs.map(e => e.field), ['email', 'organizer', 'title', 'category', 'anchor', 'room', 'description']);
  const when = f => checkEvent(fields(f), NOW).map(e => e.field + ': ' + e.message);
  assert.match(when({ end: '17:00' })[0], /^end: .*after/);
  assert.match(when({ date: '2026-10-01', endDate: '2026-10-01' })[0], /^end: .*already ended/);
  assert.match(when({ endDate: '2026-11-20' })[0], /^end: .*14 days/);
  assert.match(when({ date: '2027-04-01', endDate: '2027-04-01' })[0], /^date: .*120 days/);
  assert.match(when({ start: '' })[0], /^start: /);
  // no email on an edit
  assert.deepEqual(checkEvent(fields({ email: undefined }), NOW, { email: false }), []);
});

test('the payload is what the server expects, in campus time', () => {
  assert.deepEqual(payloadOf(fields({ show: '1d', room: '  LH 101 ', description: ' Bring ID ' })), {
    organizer: 'Music Club', title: 'DJ Night', category: 'music', anchor: 'way/1', room: 'LH 101',
    startsAt: '2026-11-05T18:00:00+05:30', endsAt: '2026-11-05T21:00:00+05:30',
    showFrom: '2026-11-04T18:00:00+05:30', description: 'Bring ID' });
  assert.equal('room' in payloadOf(fields()), false);
  assert.equal('showFrom' in payloadOf(fields()), false);
});

test('server errors land next to their field and read like sentences', () => {
  assert.equal(fieldOf('title must be at most 80 characters'), 'title');
  assert.equal(fieldOf('choose a building from the list'), 'anchor');
  assert.equal(fieldOf('the stall list could not be checked just now, try again in a minute'), 'anchor');
  assert.equal(fieldOf('enter a valid email address'), 'email');
  assert.equal(fieldOf('showFrom must be between 14 days before the start and the start'), 'show');
  assert.equal(fieldOf('the event must end after it starts'), 'end');
  assert.equal(fieldOf('the poster must be at most 1.5 MB'), 'poster');
  assert.equal(fieldOf('something else'), null);
  assert.equal(tidy('startsAt must be a date and time with a timezone'), 'The start must be a date and time with a timezone.');
});

test('every failure gets a message a club can act on', () => {
  assert.deepEqual(explain(422, { errors: ['title is required', 'choose a building from the list'] }),
    ['Title is required.', 'Choose a building from the list.']);
  assert.match(explain(403, { errors: ['x'] })[0], /spam check/i);
  assert.match(explain(429, {})[0], /tomorrow/i);
  assert.match(explain(413, {})[0], /too large/i);
  assert.match(explain(404, { errors: ['this edit link is not valid'] })[0], /not valid/i);
  assert.match(explain(409, { errors: ['this event was cancelled and can no longer be edited'] })[0], /cancelled/i);
  assert.match(explain(503, null)[0], /try again/i);
  assert.match(explain(0, null)[0], /connection/i);
});

test('a cold start is retried once, nothing else is', () => {
  assert.equal(shouldRetry({ status: 503, text: '' }), true);
  assert.equal(shouldRetry({ status: 500, text: 'error code: 1102' }), true);
  assert.equal(shouldRetry({ error: new TypeError('Failed to fetch') }), true);
  assert.equal(shouldRetry({ status: 500, text: 'boom' }), false);
  assert.equal(shouldRetry({ status: 422, text: '{}' }), false);
});

const reply = (status, body) => ({ status, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });

test('send retries a 503 once, then gives the answer', async () => {
  const calls = [];
  const replies = [reply(503, 'busy'), reply(201, { id: 'x', token: 't' })];
  const fetch = async (url, init) => { calls.push([url, init]); return replies.shift(); };
  const got = await send('/v1/events', { method: 'POST', body: { a: 1 }, fetch, wait: 0 });
  assert.deepEqual(got, { status: 201, body: { id: 'x', token: 't' } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], 'https://map-api.sdcnitw.in/v1/events');
  assert.equal(calls[0][1].headers['Content-Type'], 'application/json');
  assert.equal(calls[0][1].body, '{"a":1}');
});

test('send stops after one retry and reports network failure as status 0', async () => {
  let n = 0;
  const fetch = async () => { n++; throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await send('/v1/events', { method: 'POST', body: {}, fetch, wait: 0 }), { status: 0, body: null });
  assert.equal(n, 2);
  const twice = [reply(503, 'x'), reply(503, 'x')];
  assert.equal((await send('/x', { fetch: async () => twice.shift(), wait: 0 })).status, 503);
});

test('the edit token only ever travels in the Authorization header', async () => {
  let seen;
  const fetch = async (url, init) => { seen = [url, init]; return reply(200, { status: 'pending' }); };
  await send('/v1/events/manage', { token: 'secret', fetch });
  assert.equal(seen[0], 'https://map-api.sdcnitw.in/v1/events/manage');
  assert.equal(seen[1].headers.Authorization, 'Bearer secret');
  assert.equal(seen[1].method, 'GET');
});

test('the private link carries the token in the fragment only', () => {
  assert.equal(editLink('abc_-1', 'https://map.sdcnitw.in'), 'https://map.sdcnitw.in/events/edit/#t=abc_-1');
});

test('statuses read in plain words', () => {
  const live = { status: 'scheduled' };
  assert.equal(describeStatus({ status: 'pending', live: null }).title, 'Waiting for review');
  assert.match(describeStatus({ status: 'pending', live }).detail, /stays on the map/);
  assert.equal(describeStatus({ status: 'approved', live }).title, 'On the map');
  assert.equal(describeStatus({ status: 'rejected', live: null }).title, 'Not approved');
  assert.match(describeStatus({ status: 'rejected', live }).detail, /still on the map/);
  assert.equal(describeStatus({ status: 'withdrawn', live: null }).title, 'Cancelled');
  assert.equal(describeStatus({ status: 'approved', live: { status: 'cancelled' } }).title, 'Cancelled');
  assert.equal(describeStatus({ status: 'superseded', live: null }).title, 'Replaced by a newer edit');
  assert.equal(describeStatus({ status: 'approved', live: { status: 'removed' } }).editable, false);
  assert.equal(describeStatus({ status: 'approved', live: { status: 'cancelled' } }).editable, false);
  assert.equal(describeStatus({ status: 'pending', live }).editable, true);
});

const raw = name => JSON.parse(readFileSync(`data/raw/${name}.json`, 'utf8'));
const files = ['amenities', 'boarder', 'buildings', 'entrances', 'indoor', 'roads'].map(raw);
const places = JSON.parse(readFileSync('data/curated/places.json', 'utf8'));
const backendVenues = new Set(readFileSync('backend/src/shared/venues.py', 'utf8')
  .match(/"((?:node|way|relation)\/\d+)"/g).map(s => s.slice(1, -1)));

test('every building the form offers is one the server accepts', () => {
  const list = venuesFrom(files, places);
  assert.ok(list.length > 50);
  for (const v of list) assert.ok(backendVenues.has(v.id), v.id);
  assert.ok(!list.some(v => /^Route to/.test(v.name)), 'roads are not venues');
  assert.equal(new Set(list.map(v => v.id)).size, list.length);
});

test('building search finds names, aliases and tells twins apart', () => {
  const list = venuesFrom(files, places);
  assert.equal(findVenues(list, 'crif')[0].id, 'way/360991757');
  assert.ok(findVenues(list, 'library').some(v => v.id === 'relation/3546876'));
  const sbi = findVenues(list, 'state bank');
  assert.ok(sbi.length >= 2);
  assert.notEqual(sbi[0].hint, sbi[1].hint);
  assert.deepEqual(findVenues(list, ''), []);
});

test('visible fest stalls are offered as venues, expired ones are not', () => {
  const square = (x, y) => ({ type: 'Polygon', coordinates: [[[x, y], [x + 1e-4, y], [x + 1e-4, y + 1e-4], [x, y]]] });
  const features = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: square(79.53, 17.98), properties: { id: 'stall-a', amenity: 'stall', name: 'Robotics stall',
      since: '2026-10-25', until: '2026-10-26' } },
    { type: 'Feature', geometry: square(79.531, 17.98), properties: { id: 'stall-b', amenity: 'stall', name: 'Old stall',
      since: '2026-10-01', until: '2026-10-02' } },
    { type: 'Feature', geometry: square(79.532, 17.98), properties: { id: 'bench-1', amenity: 'bench', name: 'Bench' } }] };
  const buildings = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: square(79.5301, 17.9801), properties: { '@id': 'way/1', name: 'ALC', building: 'yes' } }] };
  const list = stallVenues(features, buildings, new Date('2026-10-25T09:00:00+05:30'));
  assert.deepEqual(list.map(v => [v.id, v.name, v.hint]), [['stall-a', 'Robotics stall', 'Stall · near ALC']]);
  assert.deepEqual(findVenues(list, 'robotics').map(v => v.id), ['stall-a']);
  assert.deepEqual(stallVenues(null, buildings), []);
});

test('an exact spot is read from a map link, a Google link or bare numbers', async () => {
  const { parseSpot } = await import('../js/event-form.js');
  const want = [79.534086, 17.985912];
  assert.deepEqual(parseSpot('https://map.sdcnitw.in/?from=79.534086%2C17.985912').spot, want);
  assert.deepEqual(parseSpot('https://map.sdcnitw.in/?from=79.534086,17.985912&to=Library').spot, want);
  assert.deepEqual(parseSpot('17.985912, 79.534086').spot, want);
  assert.deepEqual(parseSpot('https://www.google.com/maps?q=17.985912,79.534086').spot, want);
  assert.deepEqual(parseSpot('  '), { spot: null });
  assert.ok(parseSpot('https://map.sdcnitw.in/?from=Library').error);
  assert.ok(parseSpot('78.1, 17.3').error);
});
