from __future__ import annotations

import re
from typing import Annotated, Literal

from fastapi import APIRouter, File, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response

from ..schemas import JobOut
from ..services import processing, reports, storage
from .common import DB, JobRow, ResultRow, job_out

router = APIRouter(prefix="/jobs", tags=["Results"])
MEDIA = {"png": "image/png", "jpeg": "image/jpeg", "tiff": "image/tiff", "fits": "application/fits"}


@router.get("/{job_id}", response_model=JobOut, summary="Progress, log and result of a run")
def get_job(job: JobRow):
    return job_out(job)


@router.get("/{job_id}/preview", summary="Screen-size pictures for the comparison views")
def preview(job: ResultRow, view: Literal["result", "original", "difference", "changes"] = "result",
            stretch: Literal["auto", "on", "off"] = "auto", size: Annotated[int, Query(ge=64, le=4096)] = 2000):
    return Response(processing.result_preview(job, view, stretch, size), media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=3600"})


@router.get("/{job_id}/comparison", summary="Numbers comparing the original and the result")
def comparison(job: ResultRow) -> dict:
    v = job.result.validation
    return {k: v[k] for k in ("stars", "pixels", "noise", "similarity_to_original", "reference")}


@router.get("/{job_id}/validation", summary="What changed and what needs a human look")
def validation(job: ResultRow) -> dict:
    return job.result.validation


@router.post("/{job_id}/reference", summary="Score the result against a trusted clean picture")
async def reference(job: ResultRow, db: DB, file: Annotated[UploadFile, File()]) -> dict:
    path, _ = await storage.save_upload(file, "uploads")
    try:
        return await run_in_threadpool(processing.add_reference, db, job, path)
    except Exception:
        storage.remove(path)
        raise


@router.get("/{job_id}/download", summary="Full-size processed picture")
def download(job: ResultRow, format: Literal["png", "jpeg", "tiff", "fits"] = "png", stretched: bool = False):
    path, name = processing.export(job, format, stretched)
    return FileResponse(path, filename=name, media_type=MEDIA[format])


@router.get("/{job_id}/report", summary="Processing report")
def report(job: ResultRow, format: Literal["html", "json"] = "html"):
    stem = re.sub(r"[^A-Za-z0-9._-]", "_", job.image.name.rsplit(".", 1)[0]) or "photo"
    headers = {"Content-Disposition": f'attachment; filename="{stem}_astrofix_report.{format}"'}
    if format == "json":
        return JSONResponse(reports.as_dict(job), headers=headers)
    return HTMLResponse(reports.as_html(job), headers=headers)
