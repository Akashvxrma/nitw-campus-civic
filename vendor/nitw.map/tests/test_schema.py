from tools.schema import validate_shapes


def room(**overrides):
    return {'anchor': 'way/1', 'floor': 1, 'kind': 'cabin', **overrides}


def test_demos_cannot_be_published():
    assert any('demo' in e for e in validate_shapes({'rooms.json': [room(note='PLACEHOLDER - invented for a demo')]}, {}))


def test_unknown_categories_and_duplicate_anchors_are_reported():
    rows = [{'anchor': 'way/1', 'category': 'fiction'}, {'anchor': 'way/1'}]
    errors = validate_shapes({'places.json': rows}, {'academic': {}})
    assert any('unknown category' in e for e in errors)
    assert any('duplicate' in e for e in errors)


def test_coordinates_and_room_identifiers_are_validated():
    rows = [room(room='204', at=[181, 18]), room(room='204')]
    errors = validate_shapes({'rooms.json': rows}, {})
    assert any('coordinates' in e for e in errors)
    assert any('duplicate' in e for e in errors)


def test_partial_survey_is_valid_without_a_room_name():
    assert validate_shapes({'rooms.json': [room()]}, {}) == []


def test_bad_dates_and_collection_shapes_are_reported():
    errors = validate_shapes({'construction.json': [{'id': 'c1', 'anchor': 'way/1', 'since': 'yesterday'}], 'paths.json': []}, {})
    assert any('since date' in e for e in errors)
    assert any('FeatureCollection' in e for e in errors)


def test_curated_live_events_require_a_known_category_interval_and_venue():
    valid = {'id': 'event-1', 'title': 'Verified performance', 'category': 'music',
             'anchor': 'way/1', 'status': 'live',
             'startsAt': '2026-09-08T19:00:00+05:30',
             'endsAt': '2026-09-08T21:00:00+05:30'}
    assert validate_shapes({'events.json': [valid]}, {}) == []
    errors = validate_shapes({'events.json': [
        {**valid, 'id': 'bad-category', 'category': 'party'},
        {**valid, 'id': 'bad-time', 'endsAt': '2026-09-08T18:00:00+05:30'},
        {**valid, 'id': 'bad-venue', 'anchor': ''},
    ]}, {})
    assert any('event category' in error for error in errors)
    assert any('event interval' in error for error in errors)
    assert any('event venue' in error for error in errors)


CABINS = [{'room': 'C-11', 'teacher': 'Dr. A. Rao', 'wall': 'left'}, {'teacher': 'Dr. S. Reddy', 'wall': 'front'}]


def test_cluster_with_cabins_is_valid():
    assert validate_shapes({'rooms.json': [room(kind='cluster', name='Cluster B', cabins=CABINS),
                                           room(room='C-20', teacher='Prof. K. Varma')]}, {}) == []


def test_bad_clusters_are_reported():
    errors = validate_shapes({'rooms.json': [
        room(kind='cluster', cabins=CABINS),
        room(kind='cluster', name='A', cabins=[]),
        room(kind='cluster', name='B', cabins=[{'room': 'C-1', 'wall': 'up'}]),
        room(kind='cluster', name='D', cabins=[{'room': 5, 'wall': 'left'}]),
        room(teacher=['x']),
    ]}, {})
    assert len(errors) == 5


def test_cabins_can_wait_for_their_number_and_teacher():
    assert validate_shapes({'rooms.json': [room(kind='cluster', name='A', cabins=[{'wall': 'left'}, {'wall': 'front'}])]}, {}) == []


def test_cabin_numbers_are_unique_per_floor():
    rows = [room(kind='cluster', name='A', cabins=[{'room': 'C-1', 'wall': 'left'}]),
            room(kind='cluster', name='B', cabins=[{'room': 'C-1', 'wall': 'right'}]),
            room(room='C-1', teacher='Dr. X')]
    errors = validate_shapes({'rooms.json': rows}, {})
    assert sum('C-1' in e for e in errors) == 2
    assert validate_shapes({'rooms.json': [rows[0], room(floor=2, room='C-1')]}, {}) == []


def test_duplicate_cluster_names_on_a_floor_are_reported():
    rows = [room(kind='cluster', name='A', cabins=CABINS[:1]), room(kind='cluster', name='A', cabins=CABINS[1:])]
    assert any('duplicate' in e for e in validate_shapes({'rooms.json': rows}, {}))


def test_events_may_be_announced_up_to_two_weeks_early():
    base = {'id': 'e', 'title': 'Fest', 'category': 'culture', 'anchor': 'way/1', 'status': 'scheduled',
            'startsAt': '2026-11-20T18:00:00+05:30', 'endsAt': '2026-11-20T22:00:00+05:30'}
    assert validate_shapes({'events.json': [{**base, 'showFrom': '2026-11-17T18:00:00+05:30'}]}, {}) == []
    for bad in ('2026-11-20T19:00:00+05:30', '2026-11-05T18:00:00+05:30', '2026-11-17T18:00:00', 'soon'):
        errors = validate_shapes({'events.json': [{**base, 'showFrom': bad}]}, {})
        assert len(errors) == 1 and 'showFrom' in errors[0], (bad, errors)


def features(**props):
    square = [[[79.53, 17.98], [79.5301, 17.98], [79.5301, 17.9801], [79.53, 17.98]]]
    return {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': square},
                                                        'properties': {'id': 'poi-1', 'name': 'Stall 1', **props}}]}


def test_a_stall_needs_its_fest_dates():
    assert validate_shapes({'features.json': features(amenity='stall', since='2026-10-25', until='2026-10-26')}, {}) == []
    errors = validate_shapes({'features.json': features(amenity='stall')}, {})
    assert any('since date' in e for e in errors) and any('until date' in e for e in errors)
    assert validate_shapes({'features.json': features()}, {}) == []


def test_stall_dates_must_be_real_and_in_order():
    errors = validate_shapes({'features.json': features(amenity='stall', since='2026-10-32', until='2026-10-26')}, {})
    assert any('invalid since date' in e for e in errors)
    errors = validate_shapes({'features.json': features(amenity='stall', since='2026-10-26', until='2026-10-25')}, {})
    assert any('until is before since' in e for e in errors)
    errors = validate_shapes({'features.json': features(amenity='bench', until='soon')}, {})
    assert any('invalid until date' in e for e in errors)
