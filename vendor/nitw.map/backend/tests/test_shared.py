import json
import pathlib

import pytest

import sync_shared

ROOT = pathlib.Path(__file__).resolve().parents[2]


@pytest.mark.parametrize('name', ['schema.py', 'validate.py', 'osmdiff.py'])
def test_rule_copies_match_tools(name):
    copy = ROOT / 'backend/src/shared' / name
    assert copy.read_text() == (ROOT / 'tools' / name).read_text(), 'run: python3 backend/sync_shared.py'


def test_venues_match_raw_data():
    from shared.venues import VENUES
    assert VENUES == sync_shared.venues(), 'run: python3 backend/sync_shared.py'
    assert all(k.startswith(('way/', 'node/', 'relation/')) and v for k, v in VENUES.items())


def test_categories_match_data():
    from shared.categories import CATEGORIES
    assert CATEGORIES == json.loads((ROOT / 'data/categories.json').read_text()), 'run: python3 backend/sync_shared.py'


def test_the_copied_validation_runs_inside_the_bundle():
    from shared.validate import validate_data
    assert validate_data({}, {'places.json': [{'anchor': 'way/1'}]}, {}) == [
        'places.json: anchor way/1 does not resolve in data/raw']


@pytest.mark.parametrize('name', ['cabins.js', 'survey-words.js', 'floor-plan.css'])
def test_review_page_copies_match_the_map(name):
    copy = ROOT / 'backend/src/app/admin_static' / name
    assert copy.read_text() == (ROOT / 'js' / name).read_text(), 'run: python3 backend/sync_shared.py'
