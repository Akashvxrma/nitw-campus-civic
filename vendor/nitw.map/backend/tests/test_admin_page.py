from conftest import ADMIN


def test_admin_page_is_served_with_strict_csp(client):
    r = client.get('/admin/')
    assert r.status_code == 200 and '<script src="admin.js"' in r.text
    csp = r.headers['content-security-policy']
    assert "script-src 'self' https://accounts.google.com/gsi/client;" in csp
    assert "frame-ancestors 'none'" in csp and 'unsafe-inline' not in csp
    # The survey preview frames the real map, and nothing else besides Google's sign-in.
    frames = next(d for d in csp.split('; ') if d.startswith('frame-src')).split()[1:]
    assert frames == ['https://accounts.google.com/gsi/', 'https://map.test']
    assert client.get('/admin/admin.js').headers['content-type'].startswith('text/javascript')
    assert client.get('/admin/admin.css').headers['content-type'].startswith('text/css')
    # The map's own wording and cluster floor plan, copied in by sync_shared.py.
    for name in ('cabins.js', 'survey-words.js'):
        assert client.get(f'/admin/{name}').headers['content-type'].startswith('text/javascript')
    assert client.get('/admin/floor-plan.css').headers['content-type'].startswith('text/css')


def test_page_is_public_but_its_data_is_not(client):
    assert client.get('/admin/api/submissions').status_code == 403
    assert client.get('/admin/api/submissions', headers=ADMIN).status_code == 200
    assert client.get('/admin/nope').status_code == 404
