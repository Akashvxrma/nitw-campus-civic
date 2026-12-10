import json

from fastapi import Request

from app.errors import ApiError

MAX_BODY = 2_200_000


def client_ip(request: Request):
    return request.headers.get('cf-connecting-ip') or (request.client.host if request.client else 'unknown')


async def read_json(request: Request, limit=MAX_BODY):
    declared = request.headers.get('content-length')
    if declared and declared.isdigit() and int(declared) > limit:
        raise ApiError(413, 'the upload is too large')
    raw = await request.body()
    if len(raw) > limit:
        raise ApiError(413, 'the upload is too large')
    try:
        body = json.loads(raw)
    except ValueError:
        raise ApiError(400, 'the request must be JSON') from None
    if not isinstance(body, dict):
        raise ApiError(400, 'the request must be a JSON object')
    return body
