import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]


def config():
    text = (ROOT / 'wrangler.jsonc').read_text()
    return json.loads(re.sub(r'^\s*//.*$', '', text, flags=re.M))


def test_worker_bindings_and_cron():
    c = config()
    assert c['main'] == 'src/worker.py' and 'python_workers' in c['compatibility_flags']
    assert c['d1_databases'][0]['binding'] == 'DB' and c['d1_databases'][0]['migrations_dir'] == 'migrations'
    assert {b['binding'] for b in c['kv_namespaces']} == {'PUBLIC', 'PRIVATE'}
    assert c['triggers']['crons'] == ['30 21 * * *']


def test_secrets_are_not_in_config():
    vars_ = config().get('vars', {})
    assert not {'IP_SALT_KEY', 'TURNSTILE_SECRET', 'ADMIN_EMAILS', 'SESSION_KEY', 'SURVEYOR_EMAILS', 'GITHUB_TOKEN'} & set(vars_)
    assert set(vars_) == {'PUBLIC_BASE', 'ALLOWED_ORIGINS', 'ADMIN_ORIGIN', 'GOOGLE_CLIENT_ID', 'GITHUB_REPO', 'GITHUB_BRANCH'}


def test_production_talks_only_to_the_map():
    vars_ = config()['vars']
    assert vars_['ALLOWED_ORIGINS'] == 'https://map.sdcnitw.in'
    assert vars_['PUBLIC_BASE'] == 'https://map-api.sdcnitw.in/files'
    assert config().get('workers_dev') is False


def test_pinned_to_the_club_account():
    assert config()['account_id'] == 'f639a50faf0d90e199a55333b40930d7'


def test_served_on_the_api_domain():
    assert config()['routes'] == [{'pattern': 'map-api.sdcnitw.in', 'custom_domain': True}]


def test_surveys_commit_to_the_club_repo():
    vars_ = config()['vars']
    assert vars_['GITHUB_REPO'] == 'sdc-nitw/nitw.map' and vars_['GITHUB_BRANCH'] == 'main'


def test_google_client_is_a_web_client_id():
    assert config()['vars']['GOOGLE_CLIENT_ID'].endswith('.apps.googleusercontent.com')


def test_review_page_files_are_bundled():
    # Wrangler only bundles .py, .html and a few other types unless a rule says so.
    globs = [g for rule in config().get('rules', []) for g in rule['globs']]
    assert {'app/admin_static/*.js', 'app/admin_static/*.css'} <= set(globs)
