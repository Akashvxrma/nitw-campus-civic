import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, FEED } from '../functions/event/[id].js';

const soon = hours => new Date(Date.now() + hours * 3600e3).toISOString();
const event = {
  id: '01M6TJMQ6BKQC29N2BGX4PRTZX', title: 'WiFi <hacking> workshop', anchor: 'way/1', category: 'workshop',
  status: 'scheduled', startsAt: soon(2), endsAt: soon(3), organizer: 'SDC',
  poster: 'https://map-api.sdcnitw.in/files/posters/01M6TJMQ6BKQC29N2BGX4PRTZX-96259cc3.webp'
};

async function get(id, feed) {
  const real = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(url, FEED);
    return new Response(JSON.stringify(feed));
  };
  try {
    return await onRequestGet({ params: { id }, request: new Request(`https://map.sdcnitw.in/event/${id}`) });
  } finally {
    globalThis.fetch = real;
  }
}

test('a published event gets a preview with its poster and opens on the map', async () => {
  const res = await get(event.id, [event]);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<meta property="og:title" content="WiFi &lt;hacking&gt; workshop">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/map-api\.sdcnitw\.in\/files\/posters\/01M6TJMQ6BKQC29N2BGX4PRTZX-96259cc3\.webp">/);
  assert.match(html, /url=https:\/\/map\.sdcnitw\.in\/\?event=01M6TJMQ6BKQC29N2BGX4PRTZX/);
  assert.doesNotMatch(html, /<hacking>/);
});

test('without a poster the preview uses the site picture', async () => {
  const { poster, ...plain } = event;
  const html = await (await get(event.id, [plain])).text();
  assert.match(html, /og:image" content="https:\/\/map\.sdcnitw\.in\/images\/sdc-art\.jpg"/);
});

test('ended, taken down, unknown and malformed ids have no page', async () => {
  assert.equal((await get(event.id, [{ ...event, startsAt: soon(-3), endsAt: soon(-1) }])).status, 404);
  assert.equal((await get(event.id, [{ ...event, status: 'removed' }])).status, 404);
  assert.equal((await get(event.id, [{ ...event, status: 'cancelled' }])).status, 404);
  assert.equal((await get('01OTHER', [event])).status, 404);
  assert.equal((await get('../x', [event])).status, 404);
});
