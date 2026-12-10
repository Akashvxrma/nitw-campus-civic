import pytest

from tools.osmdiff import centroid, diff, metres


def feat(fid, coords, **tags):
    return {"type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [coords]},
            "properties": {"@id": fid, **tags}}


SQUARE = [[79.530, 17.983], [79.531, 17.983], [79.531, 17.984], [79.530, 17.984]]


def test_centroid_of_a_square_is_its_middle():
    x, y = centroid(feat("way/1", SQUARE))
    assert x == pytest.approx(79.5305, abs=1e-6)
    assert y == pytest.approx(17.9835, abs=1e-6)


def test_metres_between_known_points():
    assert metres((79.53, 17.983), (79.53, 17.984)) == pytest.approx(111, abs=2)


def test_unchanged_extract_reports_nothing():
    a = [feat("way/1", SQUARE, building="yes")]
    d = diff(a, list(a))
    assert d == {"added": [], "deleted": [], "moved": [], "retagged": []}


def test_added_and_deleted_are_detected():
    old = [feat("way/1", SQUARE)]
    new = [feat("way/2", SQUARE)]
    d = diff(old, new)
    assert d["added"] == ["way/2"]
    assert d["deleted"] == ["way/1"]


def test_movement_below_threshold_is_ignored():
    shifted = [[x + 0.000001, y] for x, y in SQUARE]
    d = diff([feat("way/1", SQUARE)], [feat("way/1", shifted)])
    assert d["moved"] == []


def test_movement_above_threshold_is_reported_with_distance():
    shifted = [[x, y + 0.00005] for x, y in SQUARE]
    d = diff([feat("way/1", SQUARE)], [feat("way/1", shifted)])
    assert len(d["moved"]) == 1
    fid, dist = d["moved"][0]
    assert fid == "way/1"
    assert dist == pytest.approx(5.5, abs=1.0)


def test_retagging_reports_only_the_changed_keys():
    old = [feat("way/1", SQUARE, building="yes", name="Old")]
    new = [feat("way/1", SQUARE, building="yes", name="New", levels="3")]
    d = diff(old, new)
    assert d["retagged"] == [("way/1", ["levels", "name"])]


def test_features_without_an_id_are_ignored_not_crashed_on():
    nameless = {"type": "Feature",
                "geometry": {"type": "Point", "coordinates": [79.53, 17.98]},
                "properties": {}}
    d = diff([nameless], [nameless])
    assert d == {"added": [], "deleted": [], "moved": [], "retagged": []}
