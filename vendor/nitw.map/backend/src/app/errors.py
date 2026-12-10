from fastapi import Request
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status: int, *errors: str):
        self.status = status
        self.errors = list(errors)


async def handle_api_error(request: Request, exc: ApiError):
    return JSONResponse({'errors': exc.errors}, status_code=exc.status)
