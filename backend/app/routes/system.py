from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import select, text

from dataset.samples import SAMPLES
from image_processing import io

from ..config import get_settings
from ..models import ModelInfo
from ..schemas import ModelOut
from ..services.catalog import sync_models
from .common import DB

router = APIRouter(tags=["System"])


@router.get("/health", summary="Is the service running?")
def health(db: DB) -> dict:
    db.execute(text("select 1"))
    return {"status": "ok", "version": "1.0.0"}


@router.get("/formats", summary="Accepted files, limits and samples")
def formats() -> dict:
    s = get_settings()
    groups = (("JPEG", io.JPEG), ("PNG", io.PNG), ("TIFF", io.TIFF), ("FITS", io.FITS), ("Camera RAW", io.RAW))
    return {
        "groups": [{"name": n, "extensions": sorted(e)} for n, e in groups],
        "max_upload_mb": s.max_upload_mb, "max_megapixels": s.max_megapixels,
        "max_frames_per_kind": s.max_frames_per_kind, "samples": [{"id": k, **v} for k, v in SAMPLES.items()],
    }


@router.get("/models", response_model=list[ModelOut], summary="Noise reduction methods and their true status")
def models(db: DB):
    sync_models(db)
    return list(db.scalars(select(ModelInfo).order_by(ModelInfo.kind.desc(), ModelInfo.name)))
