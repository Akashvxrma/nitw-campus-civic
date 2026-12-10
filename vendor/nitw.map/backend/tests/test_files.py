import pytest

from conftest import run

ORIGIN = {'Origin': 'https://map.test'}


def test_public_file_is_served_with_its_type_and_cache(client, deps):
    run(deps.public.put('events.json', b'[]', 'application/json', 'public, max-age=60'))
    r = client.get('/files/events.json', headers=ORIGIN)
    assert r.status_code == 200 and r.content == b'[]'
    assert r.headers['content-type'] == 'application/json'
    assert r.headers['cache-control'] == 'public, max-age=60'
    assert r.headers['x-content-type-options'] == 'nosniff'
    assert r.headers['content-security-policy'] == "default-src 'none'; sandbox"
    assert r.headers['access-control-allow-origin'] == 'https://map.test'


def test_poster_path_is_served(client, deps):
    run(deps.public.put('posters/01M6AWSXJ0JCYCH6CB89GP2GW7-0123abcd.webp', b'RIFF', 'image/webp', 'public, max-age=31536000, immutable'))
    r = client.get('/files/posters/01M6AWSXJ0JCYCH6CB89GP2GW7-0123abcd.webp')
    assert r.status_code == 200 and r.headers['content-type'] == 'image/webp'


def test_poster_of_a_short_event_id_is_served(client, deps):
    run(deps.public.put('posters/k7m2q-0123abcd.webp', b'RIFF', 'image/webp', 'public, max-age=31536000, immutable'))
    assert client.get('/files/posters/k7m2q-0123abcd.webp').status_code == 200


def test_missing_file_is_404_and_not_cached_long(client):
    r = client.get('/files/nope.json')
    assert r.status_code == 404 and r.headers['cache-control'] == 'no-store'


def test_private_files_are_never_served(client, deps):
    run(deps.private.put('pending/S1.webp', b'RIFF', 'image/webp'))
    assert client.get('/files/pending/S1.webp').status_code == 404


def test_every_response_says_nosniff(client):
    assert client.get('/health').headers['x-content-type-options'] == 'nosniff'
    assert client.post('/v1/events', json=[]).headers['x-content-type-options'] == 'nosniff'


@pytest.mark.parametrize('key', ['../events.json', 'pending/S1.webp', 'posters/../events.json', 'posters/a/b.webp',
                                 'other.txt', 'posters/x.svg'])
def test_only_feed_and_poster_names_are_served(client, deps, key):
    run(deps.public.put(key, b'x', 'text/html'))
    assert client.get(f'/files/{key}').status_code == 404
