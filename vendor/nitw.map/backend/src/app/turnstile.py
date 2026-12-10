import httpx

VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'


async def post_form(url, data):
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(url, data=data)
        return response.json()


def turnstile_checker(secret, post_form=post_form):
    async def check(token, ip):
        if not token or len(token) > 2048:
            return False
        try:
            result = await post_form(VERIFY_URL, {'secret': secret, 'response': token, 'remoteip': ip})
            return result.get('success') is True
        except Exception:
            return False
    return check
