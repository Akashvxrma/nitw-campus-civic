from app.limits import allow
from conftest import run


def test_allows_up_to_the_limit_then_refuses(deps):
    results = [run(allow(deps.db, 'event', 'h', '2026-11-01', 3)) for _ in range(4)]
    assert results == [True, True, True, False]


def test_new_day_and_other_scope_start_fresh(deps):
    for _ in range(3):
        run(allow(deps.db, 'event', 'h', '2026-11-01', 3))
    assert run(allow(deps.db, 'event', 'h', '2026-11-02', 3))
    assert run(allow(deps.db, 'edit', 'h', '2026-11-01', 3))
