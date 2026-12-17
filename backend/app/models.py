"""Database tables. Pictures live on disk; only relative file names are stored here."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, TypeDecorator
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def new_id() -> str:
    return uuid.uuid4().hex


def now() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """SQLite forgets the time zone, so put it back on reading; otherwise browsers show the wrong hour."""
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_result_value(self, value, dialect):
        return value.replace(tzinfo=timezone.utc) if value and value.tzinfo is None else value


class UploadedImage(Base):
    __tablename__ = "uploaded_images"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(160))
    camera_type: Mapped[str] = mapped_column(String(16))
    sample: Mapped[str | None] = mapped_column(String(32))  # set for built-in samples
    owner: Mapped[str | None] = mapped_column(String(32), index=True)  # the uploading browser's visitor key
    file: Mapped[str] = mapped_column(String(200))
    reference_file: Mapped[str | None] = mapped_column(String(200))
    size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    channels: Mapped[int] = mapped_column(Integer)
    format: Mapped[str] = mapped_column(String(8))
    bit_depth: Mapped[int] = mapped_column(Integer)
    linear: Mapped[bool] = mapped_column(Boolean)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)

    frames: Mapped[list["CalibrationFrame"]] = relationship(cascade="all, delete-orphan", back_populates="image")
    analysis: Mapped["AnalysisResult | None"] = relationship(cascade="all, delete-orphan", uselist=False)
    jobs: Mapped[list["ProcessingJob"]] = relationship(cascade="all, delete-orphan", back_populates="image")


class CalibrationFrame(Base):
    __tablename__ = "calibration_frames"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    image_id: Mapped[str] = mapped_column(ForeignKey("uploaded_images.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(8))
    name: Mapped[str] = mapped_column(String(160))
    file: Mapped[str] = mapped_column(String(200))
    usable: Mapped[bool] = mapped_column(Boolean)
    issues: Mapped[list] = mapped_column(JSON, default=list)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    image: Mapped[UploadedImage] = relationship(back_populates="frames")


class AnalysisResult(Base):
    __tablename__ = "analysis_results"
    id: Mapped[int] = mapped_column(primary_key=True)
    image_id: Mapped[str] = mapped_column(ForeignKey("uploaded_images.id", ondelete="CASCADE"), unique=True)
    report: Mapped[dict] = mapped_column(JSON)
    trails: Mapped[list] = mapped_column(JSON, default=list)  # full geometry, including curvature
    seconds: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)


class ProcessingConfiguration(Base):
    __tablename__ = "processing_configurations"
    id: Mapped[int] = mapped_column(primary_key=True)
    settings: Mapped[dict] = mapped_column(JSON)
    auto: Mapped[bool] = mapped_column(Boolean, default=False)


class ProcessingJob(Base):
    """One processing run: the processing history."""
    __tablename__ = "processing_history"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    image_id: Mapped[str] = mapped_column(ForeignKey("uploaded_images.id", ondelete="CASCADE"), index=True)
    configuration_id: Mapped[int] = mapped_column(ForeignKey("processing_configurations.id"))
    status: Mapped[str] = mapped_column(String(12), default="queued")  # queued, running, done, failed
    progress: Mapped[float] = mapped_column(Float, default=0)
    message: Mapped[str] = mapped_column(Text, default="Waiting to start")
    log: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    image: Mapped[UploadedImage] = relationship(back_populates="jobs")
    configuration: Mapped[ProcessingConfiguration] = relationship(cascade="all, delete", single_parent=True)
    result: Mapped["ProcessedImage | None"] = relationship(cascade="all, delete-orphan", uselist=False)


class ProcessedImage(Base):
    __tablename__ = "processed_images"
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("processing_history.id", ondelete="CASCADE"), unique=True)
    file: Mapped[str] = mapped_column(String(200))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    seconds: Mapped[float] = mapped_column(Float)
    calibrated: Mapped[bool] = mapped_column(Boolean, default=False)
    steps: Mapped[list] = mapped_column(JSON)
    trails: Mapped[list] = mapped_column(JSON, default=list)
    validation: Mapped[dict] = mapped_column(JSON)


class ModelInfo(Base):
    __tablename__ = "model_information"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(16))  # classical or neural
    status: Mapped[str] = mapped_column(String(16))
    description: Mapped[str] = mapped_column(Text)
    card: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=now, onupdate=now)
