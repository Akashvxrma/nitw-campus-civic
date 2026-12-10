import test from 'node:test';
import assert from 'node:assert/strict';
import { liveEvents, panelEvents, eventsForVenue, fromService, loadEvents, stackKey, EVENTS_URL } from '../js/events.js';

const now = new Date('2026-09-08T19:30:00+05:30');
const base = {
  id: 'event-1', title: 'Verified performance', category: 'music',
  anchor: 'way/1', status: 'live',
  startsAt: '2026-09-08T19:00:00+05:30',
  endsAt: '2026-09-08T21:00:00+05:30'
};

test('only valid confirmed events inside their interval appear live', () => {
  const records = [
    base,
    { ...base, id: 'scheduled', status: 'scheduled' },
    { ...base, id: 'ended', endsAt: '2026-09-08T19:00:00+05:30' },
    { ...base, id: 'future', startsAt: '2026-09-08T20:00:00+05:30' },
    { ...base, id: 'bad-category', category: 'party' },
    { ...base, id: 'bad-time', startsAt: 'later' },
    { ...base, id: 'no-venue', anchor: undefined }
  ];
  assert.deepEqual(liveEvents(records, now).map(event => event.id), ['event-1']);
});

test('venue lookup keeps room events out of unrelated room panels', () => {
  const events = [base, { ...base, id: 'hall', room: 'Seminal Hall (E&TC)' }];
  assert.deepEqual(eventsForVenue(events, { anchor: 'way/1' }).map(e => e.id), ['event-1', 'hall']);
  assert.deepEqual(eventsForVenue(events, { anchor: 'way/1', room: 'Seminal Hall (E&TC)' }).map(e => e.id), ['event-1', 'hall']);
  assert.deepEqual(eventsForVenue(events, { anchor: 'way/1', room: 'Another room' }).map(e => e.id), ['event-1']);
});

test('live interval includes the start and excludes the end', () => {
  assert.equal(liveEvents([base], new Date(base.startsAt)).length, 1);
  assert.equal(liveEvents([base], new Date(base.endsAt)).length, 0);
});

test('venue panels include reviewed upcoming events but exclude ended records', () => {
  const scheduled = { ...base, id: 'soon', status: 'scheduled',
    startsAt: '2026-09-08T22:00:00+05:30', endsAt: '2026-09-08T23:00:00+05:30' };
  const ended = { ...base, id: 'done', status: 'ended' };
  assert.deepEqual(panelEvents([ended, scheduled, base], now).map(event => event.id),
    ['event-1', 'soon']);
});

test('the badge follows the clock but never invents a confirmation', async () => {
  const { eventBadge } = await import('../js/events.js');
  assert.deepEqual(eventBadge(base, now), { text: 'Live now', live: true });
  assert.deepEqual(eventBadge({ ...base, status: 'scheduled' }, now), { text: 'Scheduled now', live: false },
    'a scheduled event that has started is on its schedule, not confirmed live');
  assert.equal(eventBadge({ ...base, startsAt: '2026-09-09T19:00:00+05:30',
    endsAt: '2026-09-09T21:00:00+05:30' }, now).text, 'Upcoming', 'a live-status event that starts tomorrow is not live yet');
  assert.equal(eventBadge({ ...base, endsAt: '2026-09-08T19:10:00+05:30' }, now).text, 'Ended');
});

test('event times read in campus time and carry the date', async () => {
  const { eventWhen } = await import('../js/events.js');
  const oneEvening = eventWhen(base);
  assert.match(oneEvening, /8/, 'day of month');
  assert.match(oneEvening, /7:00/); assert.match(oneEvening, /9:00/);
  const month = eventWhen({ ...base, endsAt: '2026-10-10T11:00:00+05:30' });
  assert.match(month, /Oct/, 'a month-long event must show that it ends in October');
});

test('event times do not shift with the viewer time zone', async () => {
  const { execFileSync } = await import('node:child_process');
  const run = tz => execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { eventWhen } from ${JSON.stringify(new URL('../js/events.js', import.meta.url).href)};
     console.log(eventWhen(${JSON.stringify(base)}))`],
    { env: { ...process.env, TZ: tz } }).toString().trim();
  assert.equal(run('America/Los_Angeles'), run('Asia/Kolkata'));
});

test('a room with both a number and a name still matches its events', async () => {
  const { matchesRoom } = await import('../js/events.js');
  const room = { anchor: 'way/1', room: '101', name: 'Seminar Hall', floor: 1 };
  assert.ok(matchesRoom(room, 'Seminar Hall'));
  assert.ok(matchesRoom(room, '101'));
  assert.ok(matchesRoom(room, '101 · Seminar Hall'));
  assert.ok(!matchesRoom(room, 'Another room'));
  const events = [{ ...base, id: 'hall', room: 'Seminar Hall' }];
  assert.deepEqual(eventsForVenue(events, { anchor: 'way/1', room }).map(e => e.id), ['hall']);
});

test('approved events that are on now count as live, others keep their status', () => {
  const at = new Date('2026-09-08T19:30:00+05:30');
  const [on, later, off] = fromService([
    { ...base, status: 'scheduled' },
    { ...base, id: 'later', status: 'scheduled', startsAt: '2026-09-08T20:00:00+05:30' },
    { ...base, id: 'off', status: 'cancelled' }], at);
  assert.equal(on.status, 'live');
  assert.equal(later.status, 'scheduled');
  assert.equal(off.status, 'cancelled');
  assert.deepEqual(liveEvents(fromService([{ ...base, status: 'scheduled' }], at), at).map(e => e.id), ['event-1']);
});

test('posters are only taken from the review service', () => {
  const ok = 'https://map-api.sdcnitw.in/files/posters/01A-aaaaaaaa.webp';
  assert.equal(fromService([{ ...base, poster: ok }])[0].poster, ok);
  for (const bad of ['https://evil.test/x.png', 'javascript:alert(1)', 'images/x.png', 'data:image/png;base64,AA']) {
    assert.equal('poster' in fromService([{ ...base, poster: bad }])[0], false, bad);
  }
});

function memory(initial = {}) {
  const items = { ...initial };
  return { getItem: k => items[k] ?? null, setItem: (k, v) => { items[k] = String(v); } };
}

test('loading keeps the last good copy and never throws', async () => {
  const storage = memory();
  const reply = (body, ok = true) => async url => { assert.equal(url, EVENTS_URL); return { ok, json: async () => body }; };
  assert.deepEqual(await loadEvents({ fetch: reply([base]), storage }), [base]);
  assert.deepEqual(await loadEvents({ fetch: async () => { throw new Error('offline'); }, storage }), [base]);
  assert.deepEqual(await loadEvents({ fetch: reply({ not: 'a list' }), storage }), [base]);
  assert.deepEqual(await loadEvents({ fetch: () => new Promise(() => {}), storage, timeout: 50 }), [base]);
  assert.deepEqual(await loadEvents({ fetch: async () => { throw new Error('x'); }, storage: memory() }), []);
});

test('stackKey groups by building and room', () => {
  assert.equal(stackKey({ anchor: 'way/1', room: 'Hall 2' }), stackKey({ anchor: 'way/1', room: 'hall 2' }));
  assert.notEqual(stackKey({ anchor: 'way/1', room: 'Hall 2' }), stackKey({ anchor: 'way/1', room: 'Hall 3' }));
  assert.equal(stackKey({ anchor: 'way/1' }), stackKey({ anchor: 'way/1' }));
  assert.notEqual(stackKey({ anchor: 'way/1' }), stackKey({ anchor: 'way/1', room: 'Hall 2' }));
});

test('posters stand on the map from their show time until they end', async () => {
  const { mapEvents } = await import('../js/events.js');
  const upcoming = { ...base, id: 'shown-early', status: 'scheduled', startsAt: '2026-09-08T22:00:00+05:30',
    endsAt: '2026-09-08T23:30:00+05:30', showFrom: '2026-09-08T09:00:00+05:30' };
  const waiting = { ...upcoming, id: 'not-yet', showFrom: undefined };
  const ids = at => mapEvents([base, upcoming, waiting, { ...base, id: 'removed', status: 'removed' }], new Date(at)).map(e => e.id);
  assert.deepEqual(ids('2026-09-08T08:00:00+05:30'), []);
  assert.deepEqual(ids('2026-09-08T19:30:00+05:30'), ['event-1', 'shown-early']);
  assert.deepEqual(ids('2026-09-08T22:30:00+05:30'), ['shown-early', 'not-yet']);
  assert.deepEqual(ids('2026-09-08T23:30:00+05:30'), []);
});

test('an exact spot on campus wins over the building centre', async () => {
  const { eventPoint, eventHeight } = await import('../js/events.js');
  const square = [[79.53, 17.98], [79.531, 17.98], [79.531, 17.981], [79.53, 17.981], [79.53, 17.98]];
  const data = { features: { features: [] }, rooms: [],
    buildings: { features: [{ properties: { '@id': 'way/1' }, geometry: { type: 'Polygon', coordinates: [square] } }] } };
  assert.deepEqual(eventPoint({ ...base, at: [79.534086, 17.985912] }, data, now), [79.534086, 17.985912]);
  assert.equal(eventHeight({ ...base, at: [79.534086, 17.985912] }, data, now), 0);
  assert.notDeepEqual(eventPoint({ ...base, at: [80, 17] }, data, now), [80, 17]);
});
