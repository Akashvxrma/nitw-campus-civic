"""Turn a fest's event sheet into the file the review page's Import tab takes.

    python3 -m tools.events_import events.csv schedule.csv out.json [images-folder [features.json]]

events.csv is the fest's own list (title, desc, type of event, club/society, imgsrc, and contact columns that are
never copied). schedule.csv says where and when, one row per showing: title, venue, start, end[, room][, source].
Venue is a building name from the map; start and end are campus time like 2026-10-30 10:00; source is the title
in events.csv when the schedule spells it differently. A scheduled item with no row in events.csv is still loaded,
with only what the schedule says. The posters come from the images folder when a file
is named like the event (event-name.png), else from the fest site; each is shrunk under the 1.5 MB limit and embedded. Run it on your own machine, then upload out.json to the Import tab.
"""
import base64
import csv
import io
import json
import re
import sys
import urllib.request


POSTER_HOST = 'https://technozion.nitw.ac.in'
LIMIT = {'title': 80, 'organizer': 60, 'room': 40, 'description': 500}
CATEGORY = {'competition': 'other', 'game': 'other', 'demonstration': 'workshop', 'exhibition': 'culture'}
MAX_BYTES = 1_500_000


def trim(text, limit=500):
    """Whole sentences up to the limit, never cut mid-word."""
    text = re.sub(r'\s+', ' ', text or '').strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    stop = max(cut.rfind('. '), cut.rfind('! '), cut.rfind('? '))
    if stop > limit * 0.4:
        return cut[:stop + 1]
    return cut[:cut.rfind(' ')].rstrip(' ,;:-') + '…'


def category_of(kind):
    return CATEGORY.get((kind or '').strip().lower(), 'other')


def shrink(data):
    """A WebP small enough for the free Cloudflare plan's tiny CPU budget: about 900 px wide and under ~90 KB.
    The picture is drawn again, which also drops metadata. A poster on a phone is ~390 px wide, so nothing shows."""
    from PIL import Image  # only needed when a poster is actually resized
    image = Image.open(io.BytesIO(data)).convert('RGB')
    image.thumbnail((900, 900))
    best = None
    for quality in (72, 62, 52, 42, 34):
        out = io.BytesIO()
        image.save(out, 'WEBP', quality=quality)
        best = out.getvalue()
        if len(best) <= 90_000:
            break
    return best


def fetch_poster(path):
    import os
    if os.path.isfile(path):
        with open(path, 'rb') as file:
            return shrink(file.read())
    url = POSTER_HOST + path if path.startswith('/') else path
    if not url.startswith(POSTER_HOST + '/'):
        raise ValueError(f'poster not on the fest site: {path}')
    with urllib.request.urlopen(url, timeout=30) as response:
        return shrink(response.read())


def plain(text):
    return re.sub(r'[^a-z0-9]', '', (text or '').lower())


def folder(path):
    """Poster files in a folder by their plain name, so 'meta-magic.jpg' answers to 'Meta Magic'."""
    import os
    return {plain(os.path.splitext(name)[0]): os.path.join(path, name) for name in sorted(os.listdir(path))
            if name.lower().endswith(('.png', '.jpg', '.jpeg', '.webp'))}


def anchors(venues):
    by_name = {}
    for key, name in venues.items():
        by_name.setdefault(name.strip().lower(), key)
    return by_name


def campus_time(text):
    return text.strip().replace(' ', 'T') + ':00+05:30'


def stalls_of(features):
    """Fest stalls by name, so a schedule row can say 'Stall 4' as its venue."""
    found = {}
    for f in (features or {}).get('features', []):
        p = f.get('properties') or {}
        if p.get('amenity') == 'stall' and p.get('id') and p.get('name'):
            found.setdefault(p['name'].strip().lower(), p['id'])
    return found


def build(events, schedule, venues, poster=fetch_poster, fest='Technozion\'26', local=None, stalls=None):
    """Returns (records, problems). A showing without a known building or a time is a problem, not a guess.
    Every row of the schedule becomes one event; the sheet only adds the description, club and poster."""
    sheet = {row['title'].strip().lower(): row for row in events}
    by_name, records, problems = {**anchors(venues), **(stalls or {})}, [], []
    posters = {}
    for slot in schedule:
        title = slot['title'].strip()
        if not slot.get('venue') or not slot.get('start') or not slot.get('end'):
            problems.append(f'{title}: no venue or time in the schedule')
            continue
        anchor = by_name.get(slot['venue'].strip().lower())
        if not anchor:
            problems.append(f'{title}: no building called "{slot["venue"]}"')
            continue
        row = sheet.get((slot.get('source') or title).strip().lower(), {})
        record = {'title': title[:LIMIT['title']], 'organizer': ((row.get('club/society') or '').strip() or fest)[:LIMIT['organizer']],
                  'category': category_of(row.get('type of event')), 'anchor': anchor,
                  'startsAt': campus_time(slot['start']), 'endsAt': campus_time(slot['end'])}
        words = trim(row.get('desc'))
        if words:
            record['description'] = words
        if (slot.get('room') or '').strip():
            record['room'] = slot['room'].strip()[:LIMIT['room']]
        path = (row.get('imgsrc') or '').strip()
        mine = next((local[k] for k in map(plain, (slot.get('source'), title, row.get('title'))) if k in (local or {})), None)
        path = mine or path
        if path:
            try:
                if path not in posters:
                    posters[path] = base64.b64encode(poster(path)).decode()
                record['poster'] = posters[path]
            except (OSError, ValueError) as error:
                problems.append(f'{title}: poster skipped ({error})')
        records.append(record)
    return records, problems


def main(argv):
    if len(argv) not in (4, 5, 6):
        sys.exit(__doc__)
    sys.path.insert(0, 'backend/src')
    from shared.venues import VENUES
    features = json.load(open(argv[5] if len(argv) > 5 else 'data/curated/features.json', encoding='utf-8'))
    stalls = stalls_of(features)
    with open(argv[1], encoding='utf-8', newline='') as a, open(argv[2], encoding='utf-8', newline='') as b:
        records, problems = build(list(csv.DictReader(a)), list(csv.DictReader(b)), VENUES,
                                  local=folder(argv[4]) if len(argv) > 4 else None, stalls=stalls)
    with open(argv[3], 'w', encoding='utf-8') as out:
        json.dump(records, out, ensure_ascii=False)
    print(f'{len(records)} events written to {argv[3]}')
    for line in problems:
        print('  skipped:', line)


if __name__ == '__main__':
    main(sys.argv)
