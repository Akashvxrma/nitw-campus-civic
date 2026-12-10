from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import admin, events, public_files, survey, survey_review
from app.errors import ApiError, handle_api_error


def create_app(deps) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.state.deps = deps
    app.add_exception_handler(ApiError, handle_api_error)
    app.add_middleware(
        CORSMiddleware, allow_origins=list(deps.settings.allowed_origins),
        allow_methods=['GET', 'POST', 'PATCH', 'DELETE'],
        allow_headers=['Content-Type', 'Authorization'], max_age=600)

    @app.middleware('http')
    async def nosniff(request, call_next):
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    @app.get('/health')
    async def health():
        return {'ok': True}

    app.include_router(events.router)
    app.include_router(survey.router)
    # Before admin: its catch-all serves the review page under /admin/.
    app.include_router(survey_review.router)
    app.include_router(admin.router)
    app.include_router(public_files.router)
    return app
