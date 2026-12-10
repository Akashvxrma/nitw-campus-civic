import json
import pathlib

import dev
from shared.venues import VENUES

ROOT = pathlib.Path(__file__).resolve().parents[2]


def buildings():
    found = {}
    for path in (ROOT / 'data/raw').glob('*.json'):
        for feature in json.loads(path.read_text()).get('features', []):
            found.setdefault((feature.get('properties') or {}).get('@id'), feature.get('geometry'))
    return found


def inside(point, geometry):
    def in_ring(ring):
        x, y, hit = point[0], point[1], False
        for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                hit = not hit
        return hit
    polygons = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
    return any(in_ring(p[0]) and not any(in_ring(h) for h in p[1:]) for p in polygons)


def test_seeded_rooms_sit_inside_their_buildings():
    shapes = buildings()
    changes = dev.seed_survey(VENUES)
    placed = [c['record'] for c in changes if c['file'] == 'rooms.json' and 'at' in c['record']]
    assert placed, 'the seed should place at least one room'
    for record in placed:
        assert inside(record['at'], shapes[record['anchor']]), f'{record.get("name")} is outside {VENUES[record["anchor"]]}'


def test_the_check_notices_a_point_outside():
    hall = next(a for a, n in VENUES.items() if n == 'Seminar Hall Complex')
    assert not inside([79.52985, 17.98372], buildings()[hall])
    assert inside([79.5297101, 17.9836162], buildings()[hall])


def test_the_dev_server_reads_stalls_from_this_checkout_and_seeds_one():
    from fastapi.testclient import TestClient
    venues = TestClient(dev.build(8799, True)).get('/admin/api/venues').json()['venues']
    assert any(v['name'] == 'Dev fest stall' for v in venues)
    venues = TestClient(dev.build(8799, False)).get('/admin/api/venues').json()['venues']
    assert not any(v['name'] == 'Dev fest stall' for v in venues)
