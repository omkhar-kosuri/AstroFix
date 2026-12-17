from __future__ import annotations

from typing import Annotated

from fastapi import Depends, HTTPException, Path
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ProcessingJob, UploadedImage
from ..schemas import ImageOut, JobOut, ResultOut

DB = Annotated[Session, Depends(get_db)]
Id = Annotated[str, Path(pattern="^[0-9a-f]{32}$")]


def find_image(image_id: Id, db: DB) -> UploadedImage:
    row = db.get(UploadedImage, image_id)
    if row is None:
        raise HTTPException(404, "This photo no longer exists.")
    return row


def find_job(job_id: Id, db: DB) -> ProcessingJob:
    row = db.get(ProcessingJob, job_id)
    if row is None:
        raise HTTPException(404, "This result no longer exists.")
    return row


def find_result(job: Annotated[ProcessingJob, Depends(find_job)]) -> ProcessingJob:
    if job.result is None:
        raise HTTPException(409, "Processing has not finished successfully, so there is no result.")
    return job


ImageRow = Annotated[UploadedImage, Depends(find_image)]
JobRow = Annotated[ProcessingJob, Depends(find_job)]
ResultRow = Annotated[ProcessingJob, Depends(find_result)]


def image_out(row: UploadedImage) -> ImageOut:
    out = ImageOut.model_validate(row)
    out.has_reference, out.has_analysis = bool(row.reference_file), row.analysis is not None
    return out


def job_out(job: ProcessingJob) -> JobOut:
    r = job.result
    result = ResultOut(width=r.width, height=r.height, seconds=r.seconds, calibrated=r.calibrated,
                       steps=r.steps, trails=r.trails, validation=r.validation) if r else None
    return JobOut(id=job.id, status=job.status, progress=job.progress, message=job.message, log=job.log,
                  settings=job.configuration.settings, auto=job.configuration.auto, created_at=job.created_at,
                  finished_at=job.finished_at, image=image_out(job.image), result=result)
