from __future__ import annotations

from collections import Counter
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request
from sqlalchemy import false, func, select

from ..models import ProcessedImage, ProcessingJob, UploadedImage
from ..schemas import HistoryItem, StatsOut
from ..security import require_owner, visitor
from ..services import storage
from .common import DB, JobRow

router = APIRouter(tags=["History"])
OPERATIONS = ("dark", "flat", "bias", "stack", "hot_pixels", "satellites", "background", "noise")


def _operations(job: ProcessingJob) -> list[str]:
    if job.result:
        return [s["operation"] for s in job.result.steps if s["status"] == "applied" and s["operation"] in OPERATIONS]
    return [k for k in OPERATIONS if job.configuration.settings.get(k)]


def _mine(query, request: Request):
    """Limit a query over processing runs to the caller's photos. Without a visitor key nothing matches."""
    me = visitor(request)
    return query.join(UploadedImage, ProcessingJob.image_id == UploadedImage.id).where(UploadedImage.owner == me if me else false())


@router.get("/history", response_model=list[HistoryItem])
def history(request: Request, db: DB, limit: Annotated[int, Query(ge=1, le=200)] = 50, offset: Annotated[int, Query(ge=0)] = 0):
    """Only the caller's own results."""
    rows = db.scalars(_mine(select(ProcessingJob), request).order_by(ProcessingJob.created_at.desc()).limit(limit).offset(offset))
    return [HistoryItem(
        id=j.id, image_id=j.image_id, image_name=j.image.name, sample=j.image.sample, status=j.status,
        auto=j.configuration.auto, operations=_operations(j), created_at=j.created_at,
        verdict=j.result.validation["verdict"] if j.result else None,
        seconds=j.result.seconds if j.result else None) for j in rows]


@router.delete("/history/{job_id}", status_code=204, summary="Delete one result (the original photo is kept)")
def delete_one(job: JobRow, request: Request, db: DB):
    require_owner(job.image.owner, request)
    if job.status in ("queued", "running"):
        raise HTTPException(409, "This is still being processed. Wait for it to finish, then delete it.")
    db.delete(job)
    db.commit()
    storage.remove_folder(f"results/{job.id}")


@router.delete("/history", status_code=204, summary="Delete all finished results (original photos are kept)")
def delete_all(request: Request, db: DB):
    jobs = list(db.scalars(_mine(select(ProcessingJob), request).where(ProcessingJob.status.in_(("done", "failed")))))
    for j in jobs:
        db.delete(j)
    db.commit()
    for j in jobs:
        storage.remove_folder(f"results/{j.id}")


@router.get("/stats", response_model=StatsOut)
def stats(request: Request, db: DB):
    """Totals for the caller's own photos."""
    me = visitor(request)
    done = list(db.scalars(_mine(select(ProcessedImage).join(ProcessingJob, ProcessedImage.job_id == ProcessingJob.id), request)))
    ops = Counter(s["operation"] for r in done for s in r.steps if s["status"] == "applied" and s["operation"] in OPERATIONS)
    by_status = dict(db.execute(_mine(select(ProcessingJob.status, func.count()), request).group_by(ProcessingJob.status)).all())
    day = func.date(ProcessingJob.created_at)
    days = db.execute(_mine(select(day, func.count()), request).group_by(day).order_by(day.desc()).limit(14)).all()
    return StatsOut(
        images=(db.scalar(select(func.count()).select_from(UploadedImage).where(UploadedImage.owner == me)) or 0) if me else 0,
        runs=sum(by_status.values()),
        completed=by_status.get("done", 0), failed=by_status.get("failed", 0),
        average_seconds=round(sum(r.seconds for r in done) / len(done), 1) if done else None,
        operations=[{"operation": k, "count": n} for k, n in ops.most_common()],
        by_day=[{"day": str(d), "count": n} for d, n in reversed(days)],
        trails_removed=sum(len(r.trails) for r in done),
        hot_pixels_repaired=sum(r.validation["pixels"]["hot_pixels_repaired"] for r in done),
        needs_review=sum(r.validation["verdict"] == "review" for r in done))
