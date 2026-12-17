from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response
from sqlalchemy import select

from dataset.samples import SAMPLES
from image_processing.io import ImageError
from image_processing.pipeline import Settings

from ..config import get_settings
from ..models import CalibrationFrame, UploadedImage
from ..schemas import (BackgroundRequest, CalibrationRequest, CameraType, FrameKind, FrameOut, FrameUpload, ImageOut,
                       JobOut, NoiseRequest, ProcessRequest, TrailRequest)
from ..security import require_owner, visitor
from ..services import images, processing, storage
from .common import DB, Id, ImageRow, image_out, job_out

router = APIRouter(prefix="/images")
Stretch = Literal["auto", "on", "off"]
PHOTOS, FIXES = ["Photos"], ["Corrections"]


@router.post("", response_model=ImageOut, status_code=201, tags=PHOTOS, summary="Upload a photo")
async def upload(request: Request, db: DB, file: Annotated[UploadFile, File()], camera_type: Annotated[CameraType, Form()] = "dslr"):
    path, size = await storage.save_upload(file, "uploads")
    row = await run_in_threadpool(images.register, db, path, size, file.filename, camera_type)
    return image_out(_own(db, row, request))


def _own(db, row: UploadedImage, request: Request) -> UploadedImage:
    row.owner = visitor(request)
    db.commit()
    return row


@router.get("", response_model=list[ImageOut], tags=PHOTOS, summary="List uploaded photos")
def list_images(request: Request, db: DB, limit: Annotated[int, Query(ge=1, le=100)] = 20):
    """Only the caller's own photos. Without a visitor key the list is empty."""
    if (me := visitor(request)) is None:
        return []
    rows = db.scalars(select(UploadedImage).where(UploadedImage.owner == me).order_by(UploadedImage.created_at.desc()).limit(limit))
    return [image_out(r) for r in rows]


@router.post("/samples/{name}", response_model=ImageOut, status_code=201, tags=PHOTOS, summary="Load a built-in sample")
def load_sample(name: str, request: Request, db: DB):
    if name not in SAMPLES:
        raise HTTPException(404, "There is no sample with that name.")
    return image_out(_own(db, images.create_sample(db, name), request))


@router.get("/{image_id}", response_model=ImageOut, tags=PHOTOS)
def get_image(image: ImageRow):
    return image_out(image)


@router.delete("/{image_id}", status_code=204, tags=PHOTOS, summary="Delete a photo, its frames and all its results")
def delete_image(image: ImageRow, request: Request, db: DB):
    require_owner(image.owner, request)
    if any(j.status in ("queued", "running") for j in image.jobs):
        raise HTTPException(409, "This photo is being processed. Wait for it to finish, then delete it.")
    images.delete_image(db, image)


@router.get("/{image_id}/preview", tags=PHOTOS, summary="Screen-size JPEG of the original")
def preview(image: ImageRow, stretch: Stretch = "auto", size: Annotated[int, Query(ge=64, le=4096)] = 2000):
    return Response(images.preview(image, stretch, size), media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=3600"})


@router.get("/{image_id}/original", tags=PHOTOS, summary="Download the untouched original file")
def original(image: ImageRow):
    return FileResponse(storage.resolve(image.file), filename=image.name, media_type="application/octet-stream")


@router.post("/{image_id}/frames", response_model=FrameUpload, status_code=201, tags=PHOTOS,
             summary="Add calibration frames or extra light frames")
async def add_frames(image: ImageRow, db: DB, kind: Annotated[FrameKind, Form()], files: Annotated[list[UploadFile], File()]):
    limit = get_settings().max_frames_per_kind
    if sum(f.kind == kind for f in image.frames) + len(files) > limit:
        raise HTTPException(400, f"You can add up to {limit} {kind} frames per photo.")
    added, rejected = [], []
    for f in files:
        try:
            path, _ = await storage.save_upload(f, "uploads")
            row = await run_in_threadpool(images.add_frame, db, image, kind, path, f.filename)
            added.append(FrameOut.model_validate(row))
        except ImageError as e:  # one bad file must not lose the others
            rejected.append({"name": storage.display_name(f.filename), "reason": str(e)})
    return FrameUpload(added=added, rejected=rejected)


@router.delete("/{image_id}/frames/{frame_id}", status_code=204, tags=PHOTOS)
def delete_frame(image: ImageRow, frame_id: Id, request: Request, db: DB):
    require_owner(image.owner, request)
    row = db.get(CalibrationFrame, frame_id)
    if row is None or row.image_id != image.id:
        raise HTTPException(404, "This frame no longer exists.")
    file = row.file
    db.delete(row)
    db.commit()
    storage.remove(file)


@router.post("/{image_id}/analysis", tags=["Analysis"], summary="Measure noise, glow, trails, hot pixels and lighting")
def analysis(image: ImageRow, db: DB, refresh: bool = False) -> dict:
    row = images.get_analysis(db, image, refresh)
    return {**row.report, "seconds": row.seconds}


@router.post("/{image_id}/satellites/detect", tags=["Analysis"], summary="Find satellite trails without changing anything")
def detect(image: ImageRow, db: DB) -> dict:
    return images.get_analysis(db, image).report["satellites"]


# Corrections. Each one starts a background job; poll GET /api/jobs/{id} for progress.

def _start(db, image, **settings) -> JobOut:
    return job_out(processing.submit(db, image, Settings(**settings)))


@router.post("/{image_id}/process", response_model=JobOut, status_code=202, tags=FIXES, summary="Run any mix of corrections")
def process(image: ImageRow, body: ProcessRequest, db: DB):
    settings = None if body.auto else Settings(**body.model_dump(exclude={"auto"}))
    return job_out(processing.submit(db, image, settings))


@router.post("/{image_id}/noise-reduction", response_model=JobOut, status_code=202, tags=FIXES)
def noise(image: ImageRow, body: NoiseRequest, db: DB):
    return _start(db, image, noise=True, noise_strength=body.strength, noise_method=body.method)


@router.post("/{image_id}/background-correction", response_model=JobOut, status_code=202, tags=FIXES)
def background(image: ImageRow, body: BackgroundRequest, db: DB):
    return _start(db, image, background=True, background_strength=body.strength,
                  background_darken=body.darken, background_neutralise=body.neutralise)


@router.post("/{image_id}/satellites/remove", response_model=JobOut, status_code=202, tags=FIXES)
def satellites(image: ImageRow, body: TrailRequest, db: DB):
    return _start(db, image, satellites=True, satellite_ids=body.trail_ids, satellite_method=body.method)


@router.post("/{image_id}/calibration", response_model=JobOut, status_code=202, tags=FIXES)
def calibration(image: ImageRow, body: CalibrationRequest, db: DB):
    return _start(db, image, dark=body.dark, flat=body.flat, bias=body.bias)
