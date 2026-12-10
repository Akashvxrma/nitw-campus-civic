import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shownEvents, groupEvents, stripEvents, distanceTo, formatDistance, walkMinutes,
  statusLine, stripStatus, whenBand, shortVenue, matchEvents
} from '../js/event-list.js';

const at = new Date('2026-11-02T19:30:00+05:30');
const square = ([x, y], d = 0.0005) => ({ type: 'Polygon',
  coordinates: [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]] });
const data = {
  buildings: { features: [
    { type: 'Feature', properties: { '@id': 'way/1', name: 'ALC-Ambedkar Learning Center' }, geometry: square([79.53, 17.98]) },
    { type: 'Feature', properties: { '@id': 'way/2', name: 'Central Library, NITW' }, geometry: square([79.535, 17.985]) }
  ] },
  rooms: [],
  features: { features: [] }
};
const ev = (id, start, end, extra = {}) => ({ id, title: id, category: 'talk', anchor: 'way/1', status: 'scheduled',
  organizer: 'Music Club', startsAt: start, endsAt: end, ...extra });
const live = (id, extra) => ev(id, '2026-11-02T18:00:00+05:30', '2026-11-02T21:00:00+05:30', { status: 'live', ...extra });

test('shown events honour show-from, list the rest of today, and drop cancelled ones', () => {
  const records = [
    live('on'),
    ev('quiet-later', '2026-11-02T20:30:00+05:30', '2026-11-02T22:00:00+05:30'),
    ev('announced', '2026-11-02T22:30:00+05:30', '2026-11-02T23:00:00+05:30', { showFrom: '2026-11-02T18:30:00+05:30' }),
    ev('quiet-tomorrow', '2026-11-03T10:00:00+05:30', '2026-11-03T12:00:00+05:30'),
    ev('not-yet', '2026-11-04T10:00:00+05:30', '2026-11-04T12:00:00+05:30', { showFrom: '2026-11-03T10:00:00+05:30' }),
    live('called-off', { status: 'cancelled' })
  ];
  assert.deepEqual(shownEvents(records, data, at).map(e => e.id), ['on', 'quiet-later', 'announced']);
});

test('groups follow the campus day', () => {
  const events = [
    live('now'),
    ev('tonight', '2026-11-02T22:00:00+05:30', '2026-11-02T23:00:00+05:30'),
    ev('after-midnight', '2026-11-03T00:30:00+05:30', '2026-11-03T01:00:00+05:30'),
    ev('tomorrow', '2026-11-03T10:00:00+05:30', '2026-11-03T11:00:00+05:30'),
    ev('fest', '2026-11-05T10:00:00+05:30', '2026-11-05T11:00:00+05:30')
  ];
  const groups = groupEvents(events, at);
  assert.deepEqual(groups.map(g => g.key), ['live', 'today', 'tomorrow', 'later']);
  assert.deepEqual(groups.map(g => g.title), ['Live now', 'Later today', 'Tomorrow', 'Rest of the fest']);
  assert.deepEqual(groups[2].events.map(e => e.id), ['after-midnight', 'tomorrow']);
  assert.deepEqual(groupEvents([live('only')], at).map(g => g.key), ['live']);
});

test('the strip holds live and later-today events, nearest live first', () => {
  const many = Array.from({ length: 15 }, (_, i) => live(`l${i}`));
  assert.equal(stripEvents(many, at).length, 12);
  const far = live('far', { anchor: 'way/2', startsAt: '2026-11-02T17:00:00+05:30' });
  const near = live('near');
  const events = [far, near, ev('tomorrow', '2026-11-03T10:00:00+05:30', '2026-11-03T11:00:00+05:30'),
    ev('tonight', '2026-11-02T22:00:00+05:30', '2026-11-02T23:00:00+05:30')];
  assert.deepEqual(stripEvents(events, at).map(e => e.id), ['far', 'near', 'tonight']);
  assert.deepEqual(stripEvents(events, at, { here: [79.53, 17.98], data }).map(e => e.id), ['near', 'far', 'tonight']);
});

test('distances read like a person would say them', () => {
  assert.equal(formatDistance(347), '350 m');
  assert.equal(formatDistance(1234), '1.2 km');
  assert.equal(walkMinutes(30), 1);
  assert.equal(walkMinutes(400), 5);
  assert.equal(distanceTo(live('x'), data, null), null);
  assert.ok(distanceTo(live('x'), data, [79.531, 17.98]) > 90);
});

test('status lines say when it ends or starts', () => {
  assert.equal(statusLine(live('x'), at), 'LIVE · ENDS 9:00 PM');
  assert.equal(statusLine(live('x', { endsAt: '2026-11-04T16:45:00+05:30' }), at), 'LIVE · ENDS WED 4:45 PM');
  assert.equal(statusLine(ev('x', '2026-11-02T22:00:00+05:30', '2026-11-02T23:00:00+05:30'), at), 'STARTS 10:00 PM');
  assert.equal(statusLine(ev('x', '2026-11-03T10:00:00+05:30', '2026-11-03T11:00:00+05:30'), at), 'TOMORROW 10:00 AM');
  assert.equal(statusLine(ev('x', '2026-11-07T10:00:00+05:30', '2026-11-07T11:00:00+05:30'), at), 'SAT 7 NOV · 10:00 AM');
  assert.deepEqual(stripStatus(live('x'), at), { text: 'Live · until 9:00 pm', live: true });
  assert.deepEqual(stripStatus(ev('x', '2026-11-02T22:00:00+05:30', '2026-11-02T23:00:00+05:30'), at), { text: '10:00 pm', live: false });
  assert.deepEqual(stripStatus(ev('x', '2026-11-03T10:00:00+05:30', '2026-11-03T11:00:00+05:30'), at), { text: 'Tomorrow 10:00 am', live: false });
});

test('the when band names the days and the times', () => {
  assert.deepEqual(whenBand(ev('x', '2026-10-25T07:45:00+05:30', '2026-10-25T16:45:00+05:30')),
    { big: '25 OCT', sub: '7:45 am – 4:45 pm' });
  assert.deepEqual(whenBand(ev('x', '2026-10-25T07:45:00+05:30', '2026-10-28T16:45:00+05:30')),
    { big: '25 – 28 OCT', sub: 'Sun 7:45 am → Wed 4:45 pm' });
  assert.equal(whenBand(ev('x', '2026-10-31T10:00:00+05:30', '2026-11-02T16:00:00+05:30')).big, '31 OCT – 2 NOV');
});

test('venue names shorten to their initials when they have them', () => {
  assert.equal(shortVenue('ALC-Ambedkar Learning Center'), 'ALC');
  assert.equal(shortVenue('SAC - Student Activity Centre'), 'SAC');
  assert.equal(shortVenue('Central Library, NITW'), 'Central Library, NITW');
});

test('searching events matches title, club, venue and room, ignoring accents', () => {
  const events = [live('Robo race', { title: 'Robo race', organizer: 'Robotics Club' }),
    live('Open mic', { title: 'Open mic', room: 'Seminar hall 2', anchor: 'way/2' })];
  const ids = q => matchEvents(events, q, data).map(e => e.id);
  assert.deepEqual(ids('robo'), ['Robo race']);
  assert.deepEqual(ids('music club'), ['Open mic']);
  assert.deepEqual(ids('alc'), ['Robo race']);
  assert.deepEqual(ids('ámbedkar'), ['Robo race']);
  assert.deepEqual(ids('seminar'), ['Open mic']);
  assert.deepEqual(ids(''), ['Robo race', 'Open mic']);
});
