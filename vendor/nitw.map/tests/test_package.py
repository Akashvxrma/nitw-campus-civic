import json
import re
import shutil
from pathlib import Path

import pytest

from tools import package
from tools.package import HEADERS, SHIP

ROOT = Path(__file__).resolve().parent.parent
TURNSTILE = 'https://challenges.cloudflare.com'
GSI = 'https://accounts.google.com/gsi/'


def blocks():
    found, path = {}, None
    for line in HEADERS.splitlines():
        if line and not line.startswith(' '):
            path = line.strip()
            found[path] = []
        elif line.strip():
            found[path].append(line.strip())
    return found


def policy(path='/*'):
    line = next(l for l in blocks()[path] if l.startswith('Content-Security-Policy:'))
    parts = line.split(':', 1)[1].split(';')
    return {p.split()[0]: p.split()[1:] for p in (part.strip() for part in parts) if p}


def origin(name):
    url = re.search(rf"{name} = '([^']+)'", (ROOT / 'js' / 'events.js').read_text()).group(1)
    return re.match(r'https://[^/]+', url).group(0)


def test_the_map_may_read_events_and_show_posters_from_the_api():
    csp = policy('/*')
    assert origin('EVENTS_URL') in csp['connect-src']
    assert origin('POSTER_BASE') in csp['img-src']


def test_nothing_else_is_opened_up():
    csp = policy('/*')
    assert csp['connect-src'] == ["'self'", 'https://map-api.sdcnitw.in']
    assert csp['script-src'] == ["'self'"]
    assert csp['default-src'] == ["'self'"]
    assert 'frame-src' not in csp
    assert 'google' not in policy().__repr__()


def test_only_the_survey_page_may_use_google_sign_in():
    rules = blocks()['/survey/*']
    # Cloudflare joins every matching rule's headers, so the site-wide policy is detached first.
    assert rules.index('! Content-Security-Policy') < next(
        i for i, l in enumerate(rules) if l.startswith('Content-Security-Policy:'))
    csp, site = policy('/survey/*'), policy('/*')
    assert csp['script-src'] == ["'self'", f'{GSI}client']
    assert csp['frame-src'] == [GSI]
    assert csp['connect-src'] == [*site['connect-src'], GSI]
    assert csp['style-src'] == [*site['style-src'], f'{GSI}style']
    for kept in ('default-src', 'img-src', 'font-src', 'worker-src', 'object-src', 'base-uri', 'form-action',
                 'frame-ancestors'):
        assert csp[kept] == site[kept], kept
    assert 'Cache-Control: no-cache' in rules
    assert 'X-Robots-Tag: noindex' in rules


def test_the_event_pages_swap_in_their_own_policy_for_the_spam_check():
    rules = blocks()['/events/*']
    # Cloudflare joins every matching rule's headers, so the site-wide policy is detached first.
    assert rules.index('! Content-Security-Policy') < next(
        i for i, l in enumerate(rules) if l.startswith('Content-Security-Policy:'))
    csp, site = policy('/events/*'), policy('/*')
    assert csp['script-src'] == ["'self'", TURNSTILE]
    assert csp['frame-src'] == [TURNSTILE]
    assert csp['connect-src'] == site['connect-src']
    for kept in ('default-src', 'style-src', 'img-src', 'font-src', 'object-src', 'base-uri', 'form-action',
                 'frame-ancestors'):
        assert csp[kept] == site[kept], kept


@pytest.mark.parametrize('path', ['/', '/index.html'])
def test_only_the_map_page_may_be_framed_by_the_review_page(path):
    rules = blocks()[path]
    assert rules.index('! Content-Security-Policy') < next(
        i for i, l in enumerate(rules) if l.startswith('Content-Security-Policy:'))
    csp, site = policy(path), policy('/*')
    assert csp['frame-ancestors'] == ["'self'", 'https://map-api.sdcnitw.in']
    for kept in set(site) - {'frame-ancestors'}:
        assert csp[kept] == site[kept], kept
    assert set(csp) == set(site)
    assert 'Cache-Control: no-cache' in rules
    for other in ('/*', '/events/*', '/survey/*'):
        assert policy(other)['frame-ancestors'] == ["'self'"], other


def test_the_event_pages_are_published():
    assert 'events' in SHIP
    assert (ROOT / 'events' / 'new' / 'index.html').exists()
    assert (ROOT / 'events' / 'edit' / 'index.html').exists()

def test_the_build_stops_on_invalid_data(tmp_path):
    data = tmp_path / 'data'
    shutil.copytree(ROOT / 'data', data)
    places = json.loads((data / 'curated' / 'places.json').read_text())
    (data / 'curated' / 'places.json').write_text(json.dumps([*places, {'anchor': 'way/0'}]))
    with pytest.raises(SystemExit) as stopped:
        package.build(data=data, dist=tmp_path / 'dist')
    assert stopped.value.code not in (0, None)
    assert 'way/0' in str(stopped.value.code)
    assert not (tmp_path / 'dist').exists()


def test_the_survey_page_ships_and_the_private_tool_does_not(tmp_path):
    dist = tmp_path / 'dist'
    package.build(dist=dist)
    assert 'survey' in package.SHIP
    assert (dist / 'survey' / 'index.html').exists() and (dist / 'survey' / 'survey.js').exists()
    assert not (dist / 'survey.html').exists()


def test_scripts_and_styles_are_checked_on_every_visit():
    # An update has to reach everyone at once: an old cached script with a new page breaks the map.
    for path in ('/js/*', '/events/*'):
        assert 'Cache-Control: no-cache' in blocks()[path], path


def test_the_service_worker_is_stamped_with_the_files_to_keep(tmp_path):
    dist = tmp_path / 'dist'
    package.build(dist=dist)
    worker = (dist / 'sw.js').read_text()
    assert "'dev'" not in worker and 'SHELL = []' not in worker
    shell = json.loads(re.search(r'const SHELL = (\[.*?\]);', worker).group(1))
    assert './' in shell and 'js/main.js' in shell and 'js/sw-routes.js' in shell and 'data/raw/buildings.json' in shell
    assert not [f for f in shell if f.startswith(('events/', 'survey/')) or f in ('sw.js', '_headers')]
    assert all((dist / f).exists() for f in shell if f != './')
    assert 'Cache-Control: no-cache' in blocks()['/sw.js']
    assert json.loads((dist / 'manifest.webmanifest').read_text())['display'] == 'standalone'
