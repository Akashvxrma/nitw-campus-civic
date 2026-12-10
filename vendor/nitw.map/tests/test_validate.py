from tools.validate import (orphan_anchors, settled_overrides, stale_construction,
                            upstream_duplicates, validate, validate_data)


def point(fid, lon, lat, **tags):
    return {"type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"@id": fid, **tags}}


def curated_point(cid, lon, lat, **tags):
    return {"type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"id": cid, **tags}}


def test_resolving_anchors_are_not_reported():
    curated = {"places.json": [{"anchor": "way/1", "category": "blocks"}]}
    assert orphan_anchors(curated, {"way/1"}) == []


def test_missing_anchor_is_reported_with_its_source_file():
    curated = {"rooms.json": [{"anchor": "way/99", "floor": 2, "name": "Dr X"}]}
    assert orphan_anchors(curated, {"way/1"}) == [("rooms.json", "way/99")]


def test_records_without_an_anchor_are_allowed():
    curated = {"features.json": [{"id": "bp-01", "category": "parking"}]}
    assert orphan_anchors(curated, set()) == []


def test_curated_feature_near_matching_raw_feature_is_flagged():
    raw = [point("node/5", 79.5300, 17.9830, amenity="bicycle_parking")]
    mine = [curated_point("bp-01", 79.53005, 17.98302, amenity="bicycle_parking")]
    assert upstream_duplicates(mine, raw) == [("bp-01", "node/5")]


def test_same_place_different_amenity_is_not_a_duplicate():
    raw = [point("node/5", 79.5300, 17.9830, amenity="atm")]
    mine = [curated_point("bp-01", 79.5300, 17.9830, amenity="bicycle_parking")]
    assert upstream_duplicates(mine, raw) == []


def test_matching_amenity_far_away_is_not_a_duplicate():
    raw = [point("node/5", 79.5300, 17.9830, amenity="bicycle_parking")]
    mine = [curated_point("bp-01", 79.5400, 17.9900, amenity="bicycle_parking")]
    assert upstream_duplicates(mine, raw) == []


def test_current_construction_is_not_stale():
    records = [{"id": "con-01", "since": "2026-09-01", "until": "2026-12-01"}]
    assert stale_construction(records, today="2026-09-05") == []


def test_construction_past_its_until_date_is_reported_with_days_overdue():
    records = [{"id": "con-01", "since": "2026-01-01", "until": "2026-08-01"}]
    out = stale_construction(records, today="2026-09-05")
    assert out == [("con-01", "35 days past until date")]


def test_open_ended_construction_older_than_180_days_is_reported():
    records = [{"id": "con-02", "since": "2026-01-01"}]
    out = stale_construction(records, today="2026-09-05")
    assert out and "no until date" in out[0][1]


def test_recent_open_ended_construction_is_left_alone():
    records = [{"id": "con-03", "since": "2026-08-01"}]
    assert stale_construction(records, today="2026-09-05") == []


def test_override_matching_upstream_is_reported_as_settled():
    raw = {"way/1": {"properties": {"@id": "way/1", "name": "Right Name"}}}
    records = [{"anchor": "way/1", "tags": {"name": "Right Name"}}]
    assert settled_overrides(records, raw) == [("way/1", ["name"])]


def test_override_still_disagreeing_is_left_alone():
    raw = {"way/1": {"properties": {"@id": "way/1", "name": "Wrng Naam"}}}
    records = [{"anchor": "way/1", "tags": {"name": "Right Name"}}]
    assert settled_overrides(records, raw) == []


def test_a_deletion_override_settles_once_the_tag_is_gone():
    raw = {"way/1": {"properties": {"@id": "way/1", "name": "Hall"}}}
    records = [{"anchor": "way/1", "tags": {"department": None}}]
    assert settled_overrides(records, raw) == [("way/1", ["department"])]


def test_an_override_on_a_missing_anchor_is_left_to_the_orphan_check():
    records = [{"anchor": "way/404", "tags": {"name": "Gone"}}]
    assert settled_overrides(records, {}) == []


def test_a_file_that_is_not_json_is_reported_not_raised(tmp_path):
    (tmp_path / "raw").mkdir()
    (tmp_path / "curated").mkdir()
    (tmp_path / "raw" / "buildings.json").write_text(
        '{"type":"FeatureCollection","features":[]}')
    (tmp_path / "curated" / "places.json").write_text(
        '[{"anchor":"way/1"}]\n[{"anchor":"way/2"}]\n')
    found = validate(tmp_path)
    assert any("not valid JSON" in p for p in found)
    assert any("places.json" in p for p in found)


def test_two_pasted_arrays_get_the_paste_hint(tmp_path):
    (tmp_path / "raw").mkdir()
    (tmp_path / "curated").mkdir()
    (tmp_path / "curated" / "paths.json").write_text('[]\n[]\n')
    assert any("pasted after the existing array" in p for p in validate(tmp_path))


RAW = {"buildings.json": {"type": "FeatureCollection", "features": [point("way/1", 79.53, 17.98)]}}


def test_validate_data_checks_parsed_files_in_memory():
    categories = {"blocks": {"label": "Blocks"}}
    assert validate_data(RAW, {"places.json": [{"anchor": "way/1", "category": "blocks"}]}, categories) == []
    assert validate_data(RAW, {"places.json": [{"anchor": "way/2"}]}, categories) == [
        "places.json: anchor way/2 does not resolve in data/raw"]
    assert validate_data(RAW, {"places.json": [{"anchor": "way/1", "category": "nope"}]}, categories)


def test_validate_data_takes_today_for_construction():
    works = {"construction.json": [{"id": "con-1", "anchor": "way/1", "since": "2026-01-01"}]}
    assert validate_data(RAW, works, {}, today="2026-02-01") == []
    assert validate_data(RAW, works, {}, today="2026-12-01")
