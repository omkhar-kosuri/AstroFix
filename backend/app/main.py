"""AstroFix AI backend. Interactive API documentation is served at /docs."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select

from image_processing.io import ImageError

from .config import get_settings
from .database import SessionLocal, init_db
from .models import CalibrationFrame, ProcessingJob, UploadedImage
from .routes import history, images, jobs, system
from .security import CLIENT_HEADER, RateLimiter, add_headers, bucket, client_address, too_many
from .services import processing, storage
from .services.catalog import sync_models

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("astrofix")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    with SessionLocal() as db:
        processing.recover_interrupted(db)
        sync_models(db)
        known = {f for pair in db.execute(select(UploadedImage.file, UploadedImage.reference_file)) for f in pair if f}
        known |= set(db.scalars(select(CalibrationFrame.file)))
        known |= {f"results/{i}" for i in db.scalars(select(ProcessingJob.id))}
    if n := storage.cleanup(known):
        log.info("removed %d leftover files", n)
    processing.start_pool()
    yield
    processing.stop_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    docs = settings.api_docs
    app = FastAPI(title="AstroFix AI", version="1.0.0", lifespan=lifespan,
                  docs_url="/docs" if docs else None, redoc_url="/redoc" if docs else None,
                  openapi_url="/openapi.json" if docs else None,
                  description="Cleans and calibrates night-sky photos, then checks that nothing was invented.")
    limiter = RateLimiter()

    @app.middleware("http")
    async def secure(request: Request, call_next):
        length = request.headers.get("content-length", "")
        files = settings.max_frames_per_kind if request.url.path.endswith("/frames") else 1
        if length.isdigit() and int(length) > (settings.max_upload_mb * files + 2) * 1024 * 1024:
            response = JSONResponse({"detail": f"The upload is too large. The limit is {settings.max_upload_mb} MB per file."}, 413)
        elif (b := bucket(request, settings)) and (wait := limiter.check((client_address(request, settings), b[0]), b[1])):
            response = too_many(wait)
        else:
            response = await call_next(request)
        add_headers(request, response)
        return response

    # Added last so it wraps everything, including early refusals.
    app.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_methods=["GET", "POST", "DELETE"],
                       allow_headers=["Content-Type", CLIENT_HEADER], expose_headers=["Content-Disposition", "Retry-After"],
                       max_age=600)

    @app.exception_handler(ImageError)
    async def image_error(_: Request, e: ImageError):
        return JSONResponse({"detail": str(e)}, 422)

    @app.exception_handler(RequestValidationError)
    async def bad_request(_: Request, e: RequestValidationError):
        first = e.errors()[0]
        where = ".".join(str(p) for p in first["loc"][1:])
        return JSONResponse({"detail": f"{where}: {first['msg']}" if where else first["msg"]}, 422)

    @app.exception_handler(Exception)
    async def unexpected(_: Request, e: Exception):
        log.error("unexpected error", exc_info=e)
        return JSONResponse({"detail": "Something went wrong on the server. Please try again."}, 500)

    for r in (system.router, images.router, jobs.router, history.router):
        app.include_router(r, prefix="/api")

    dist = settings.frontend_dist
    if (dist / "index.html").is_file():  # one-server mode, handy for demonstrations
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def website(path: str):
            if path.startswith("api/"):
                raise HTTPException(404, "Not found")
            file = (dist / path).resolve()
            inside = path and file.is_relative_to(dist.resolve()) and file.is_file()
            # Always check for a newer page, or an old one could ask for files that are gone.
            return FileResponse(file if inside else dist / "index.html", headers={"Cache-Control": "no-cache"})
    return app


app = create_app()
