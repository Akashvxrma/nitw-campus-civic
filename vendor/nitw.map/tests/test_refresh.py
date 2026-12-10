import io

import pytest

from tools.refresh import report


def test_clean_diff_says_so():
    empty = {"added": [], "deleted": [], "moved": [], "retagged": []}
    assert report(empty, {}) == ["no changes"]


def test_counts_appear_for_each_class():
    d = {"added": ["way/2"], "deleted": [], "moved": [("way/1", 4.6)], "retagged": []}
    lines = "\n".join(report(d, {}))
    assert "1 added" in lines
    assert "way/1 moved 4.6m" in lines


def test_deletion_names_the_curated_records_it_would_orphan():
    d = {"added": [], "deleted": ["way/9"], "moved": [], "retagged": []}
    curated = {"rooms.json": [{"anchor": "way/9", "name": "Dr X"},
                              {"anchor": "way/9", "name": "Dr Y"},
                              {"anchor": "way/1", "name": "Dr Z"}]}
    lines = "\n".join(report(d, curated))
    assert "way/9" in lines
    assert "rooms.json: 2" in lines


def test_deletion_with_no_curated_dependents_is_still_reported():
    d = {"added": [], "deleted": ["way/9"], "moved": [], "retagged": []}
    lines = "\n".join(report(d, {}))
    assert "way/9" in lines


def test_a_retag_you_override_is_called_out_with_both_values():
    d = {"added": [], "deleted": [], "moved": [],
         "retagged": [("way/1", ["name"])]}
    curated = {"tags.json": [{"anchor": "way/1", "tags": {"name": "Right Name"}}]}
    lines = "\n".join(report(d, curated,
                             {"way/1": {"name": "Wrng Naam"}},
                             {"way/1": {"name": "Other Wrong"}}))
    assert "you override name='Right Name'" in lines
    assert "'Wrng Naam' -> 'Other Wrong'" in lines


def test_a_retag_you_do_not_override_gets_no_extra_line():
    d = {"added": [], "deleted": [], "moved": [],
         "retagged": [("way/2", ["name"])]}
    curated = {"tags.json": [{"anchor": "way/1", "tags": {"name": "Right Name"}}]}
    lines = "\n".join(report(d, curated, {}, {}))
    assert "you override" not in lines


def test_a_504_moves_on_to_the_next_mirror(tmp_path, monkeypatch):
    import urllib.error
    from tools import refresh as R

    tried = []

    def fake_urlopen(request, timeout=None):
        tried.append(request.full_url)
        if len(tried) == 1:
            raise urllib.error.HTTPError(request.full_url, 504, "Gateway Timeout", {}, None)
        return io.BytesIO(b'{"elements": []}')

    monkeypatch.setattr(R.urllib.request, "urlopen", fake_urlopen)
    payload = R.fetch(tmp_path, mirrors=["https://a/i", "https://b/i"],
                      attempts=1, sleep=lambda _: None)
    assert payload == {"elements": []}
    assert len(tried) == 2, "did not fall through to the second mirror"


def test_every_mirror_failing_raises_something_readable(tmp_path, monkeypatch):
    import urllib.error
    from tools import refresh as R

    def always_504(request, timeout=None):
        raise urllib.error.HTTPError(request.full_url, 504, "Gateway Timeout", {}, None)

    monkeypatch.setattr(R.urllib.request, "urlopen", always_504)
    with pytest.raises(R.Unreachable) as caught:
        R.fetch(tmp_path, mirrors=["https://a/i"], attempts=2, sleep=lambda _: None)
    assert "HTTP 504" in str(caught.value)


def test_a_404_is_not_retried(tmp_path, monkeypatch):
    import urllib.error
    from tools import refresh as R

    calls = []

    def gone(request, timeout=None):
        calls.append(1)
        raise urllib.error.HTTPError(request.full_url, 404, "Not Found", {}, None)

    monkeypatch.setattr(R.urllib.request, "urlopen", gone)
    with pytest.raises(R.Unreachable):
        R.fetch(tmp_path, mirrors=["https://a/i"], attempts=3, sleep=lambda _: None)
    assert len(calls) == 1, "a 404 should not be retried"
