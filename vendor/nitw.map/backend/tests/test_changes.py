import pytest

from app.changes import apply, dump, empty


def point(fid, **props):
    return {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [79.53, 17.98]},
            'properties': {'id': fid, **props}}


CASES = {
    'places.json': ({'anchor': 'way/1', 'popular': 2}, {'anchor': 'way/1', 'category': 'blocks'},
                    {'anchor': 'way/2'}),
    'tags.json': ({'anchor': 'way/1', 'tags': {'name': 'A'}}, {'anchor': 'way/1', 'tags': {'name': 'B'}},
                  {'anchor': 'way/2', 'tags': {}}),
    'rooms.json': ({'anchor': 'way/1', 'floor': 1, 'kind': 'lab', 'room': '101'},
                   {'anchor': 'way/1', 'floor': 1, 'kind': 'lab', 'room': '101', 'name': 'Lab'},
                   {'anchor': 'way/1', 'floor': 2, 'kind': 'lab', 'room': '101'}),
    'construction.json': ({'id': 'con-1', 'anchor': 'way/1', 'since': '2026-01-01'},
                          {'id': 'con-1', 'anchor': 'way/1', 'since': '2026-01-01', 'until': '2026-12-01'},
                          {'id': 'con-2', 'anchor': 'way/1', 'since': '2026-02-01'}),
    'features.json': (point('bp-1', amenity='bench'), point('bp-1', capacity=4), point('bp-2')),
    'paths.json': (point('path-1', highway='footway'), point('path-1', access='daytime'), point('path-2')),
}


@pytest.mark.parametrize('file', CASES)
def test_same_identity_is_an_edit_and_keeps_old_fields(file):
    old, edit, new = CASES[file]
    blob = empty(file)
    (blob['features'] if isinstance(blob, dict) else blob).append(old)
    curated = {file: blob}
    assert apply(curated, [{'file': file, 'record': edit}, {'file': file, 'record': new}]) == ['edit', 'add']
    rows = curated[file]['features'] if isinstance(blob, dict) else curated[file]
    assert len(rows) == 2 and rows[1] == new
    merged = rows[0]['properties'] if isinstance(blob, dict) else rows[0]
    before = old['properties'] if isinstance(blob, dict) else old
    after = edit['properties'] if isinstance(blob, dict) else edit
    assert merged == {**before, **after}


def test_rooms_without_a_number_are_always_added():
    washroom = {'anchor': 'way/1', 'floor': 0, 'kind': 'washroom'}
    curated = {'rooms.json': [dict(washroom)]}
    assert apply(curated, [{'file': 'rooms.json', 'record': washroom}]) == ['add']
    assert len(curated['rooms.json']) == 2


def test_clusters_match_by_name_on_a_floor():
    cluster = {'anchor': 'way/1', 'floor': 1, 'kind': 'cluster', 'name': 'B', 'cabins': [{'wall': 'left'}]}
    curated = {'rooms.json': [cluster]}
    moved = {**cluster, 'cabins': [{'wall': 'front'}]}
    other = {**cluster, 'floor': 2}
    assert apply(curated, [{'file': 'rooms.json', 'record': moved}, {'file': 'rooms.json', 'record': other}]) == [
        'edit', 'add']
    assert curated['rooms.json'][0]['cabins'] == [{'wall': 'front'}]


def test_a_missing_file_starts_empty():
    curated = {}
    assert apply(curated, [{'file': 'paths.json', 'record': point('path-1')}]) == ['add']
    assert curated['paths.json']['type'] == 'FeatureCollection'


def test_dump_keeps_the_file_ending():
    assert dump([1], '[]\n') == '[\n 1\n]\n'
    assert dump([1], '[]') == '[\n 1\n]'
    assert dump(['é']) == '[\n "é"\n]\n'
