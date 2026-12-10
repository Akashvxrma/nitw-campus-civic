// /event/<id>: a page that link previews (WhatsApp, Telegram, Slack) can read, which then opens the event on the map.
// Only events published and not yet over have one.
export const FEED = 'https://map-api.sdcnitw.in/files/events.json';
const FALLBACK_IMAGE = '/images/sdc-art.jpg';
const ID = /^[0-9A-Za-z_-]{1,64}$/;

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WHEN = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short',
  hour: 'numeric', minute: '2-digit' });

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; img-src 'self' https://map-api.sdcnitw.in; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

const page = (head, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#111;color:#eee;text-align:center;padding:16px}a{color:#9cc4ff}</style>
</head><body>${body}</body></html>`;

export function eventPage(event, origin) {
  const target = `${origin}/?event=${encodeURIComponent(event.id)}`;
  const when = WHEN.formatRange(new Date(event.startsAt), new Date(event.endsAt));
  const about = [when, event.organizer].filter(Boolean).join(' · ');
  const description = event.description ? `${about}. ${event.description}` : about;
  const image = typeof event.poster === 'string' && event.poster.startsWith('https://map-api.sdcnitw.in/')
    ? event.poster : origin + FALLBACK_IMAGE;
  const title = escape(event.title);
  return page(`<title>${title} · NIT Warangal campus map</title>
<meta name="description" content="${escape(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="NIT Warangal campus map">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${escape(`${origin}/event/${event.id}`)}">
<meta property="og:image" content="${escape(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=${escape(target)}">
<link rel="canonical" href="${escape(`${origin}/event/${event.id}`)}">`,
  `<p><a href="${escape(target)}">Open ${title} on the campus map</a></p>`);
}

const missing = origin => new Response(page('<title>Event not found · NIT Warangal campus map</title><meta name="robots" content="noindex">',
  `<p>This event isn't on the map: it may have ended or been taken down.</p><p><a href="${escape(origin)}/">Open the campus map</a></p>`),
{ status: 404, headers: HEADERS });

export async function onRequestGet({ params, request }) {
  const origin = new URL(request.url).origin;
  const id = String(params.id ?? '');
  if (!ID.test(id)) return missing(origin);
  let list = [];
  try {
    const res = await fetch(FEED, { cf: { cacheTtl: 60, cacheEverything: true } });
    if (res.ok) list = await res.json();
  } catch { }
  const event = Array.isArray(list) && list.find(e => e?.id === id
    && (e.status === 'scheduled' || e.status === 'live') && Date.parse(e.endsAt) > Date.now());
  if (!event) return missing(origin);
  return new Response(eventPage(event, origin), { headers: { ...HEADERS, 'Cache-Control': 'public, max-age=60' } });
}
