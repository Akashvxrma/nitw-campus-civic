from app.turnstile import turnstile_checker
from conftest import run


def test_turnstile_checker_posts_and_reads_success():
    seen = []

    async def post_form(url, data):
        seen.append((url, data))
        return {'success': data['response'] == 'good'}

    check = turnstile_checker('s3cret', post_form)
    assert run(check('good', '1.2.3.4')) is True
    assert run(check('bad', '1.2.3.4')) is False
    assert run(check('', '1.2.3.4')) is False
    assert seen[0] == ('https://challenges.cloudflare.com/turnstile/v0/siteverify',
                       {'secret': 's3cret', 'response': 'good', 'remoteip': '1.2.3.4'})


def test_turnstile_network_failure_is_a_failed_check():
    async def post_form(url, data):
        raise OSError('down')

    assert run(turnstile_checker('s', post_form)('t', 'ip')) is False


def test_turnstile_odd_reply_is_a_failed_check():
    async def post_form(url, data):
        return ['not', 'a', 'dict']

    assert run(turnstile_checker('s', post_form)('t', 'ip')) is False
