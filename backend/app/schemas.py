"""Request and response shapes. Responses never contain server paths."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

CameraType = Literal["mobile", "dslr", "telescope"]
FrameKind = Literal["light", "dark", "flat", "bias"]
Method = Literal["starlet", "nlm", "bilateral", "dncnn"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class FrameOut(ORM):
    id: str
    kind: FrameKind
    name: str
    usable: bool
    issues: list[dict]
    details: dict


class FrameUpload(BaseModel):
    added: list[FrameOut]
    rejected: list[dict]


class ImageOut(ORM):
    id: str
    name: str
    camera_type: CameraType
    sample: str | None
    size_bytes: int
    width: int
    height: int
    channels: int
    format: str
    bit_depth: int
    linear: bool
    details: dict
    created_at: datetime
    frames: list[FrameOut]
    has_reference: bool = False
    has_analysis: bool = False


class Unit(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProcessRequest(Unit):
    """Which corrections to run. With auto=true the analysis chooses and other fields are ignored."""
    auto: bool = False
    noise: bool = False
    noise_strength: float = Field(0.7, ge=0, le=1)
    noise_method: Method = "starlet"
    background: bool = False
    background_strength: float = Field(1.0, ge=0, le=1)
    background_darken: float = Field(0.0, ge=0, le=1)
    background_neutralise: bool = True
    satellites: bool = False
    satellite_ids: list[int] | None = Field(None, max_length=50)
    satellite_method: Literal["subtract", "inpaint"] = "subtract"
    hot_pixels: bool = False
    hot_pixel_strength: float = Field(0.5, ge=0, le=1)
    dark: bool = False
    flat: bool = False
    bias: bool = False
    stack: bool = False


class NoiseRequest(Unit):
    strength: float = Field(0.7, ge=0, le=1)
    method: Method = "starlet"


class BackgroundRequest(Unit):
    strength: float = Field(1.0, ge=0, le=1)
    darken: float = Field(0.0, ge=0, le=1)
    neutralise: bool = True


class TrailRequest(Unit):
    trail_ids: list[int] | None = Field(None, max_length=50)
    method: Literal["subtract", "inpaint"] = "subtract"


class CalibrationRequest(Unit):
    dark: bool = True
    flat: bool = True
    bias: bool = True


class ResultOut(BaseModel):
    width: int
    height: int
    seconds: float
    calibrated: bool
    steps: list[dict]
    trails: list[dict]
    validation: dict


class JobOut(BaseModel):
    id: str
    status: Literal["queued", "running", "done", "failed"]
    progress: float
    message: str
    log: list[dict]
    settings: dict[str, Any]
    auto: bool
    created_at: datetime
    finished_at: datetime | None
    image: ImageOut
    result: ResultOut | None


class HistoryItem(BaseModel):
    id: str
    image_id: str
    image_name: str
    sample: str | None
    status: str
    auto: bool
    operations: list[str]
    verdict: str | None
    seconds: float | None
    created_at: datetime


class StatsOut(BaseModel):
    images: int
    runs: int
    completed: int
    failed: int
    average_seconds: float | None
    operations: list[dict]
    by_day: list[dict]
    trails_removed: int
    hot_pixels_repaired: int
    needs_review: int


class ModelOut(ORM):
    id: str
    name: str
    kind: str
    status: str
    description: str
    card: dict
