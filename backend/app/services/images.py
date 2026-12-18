"""Uploads, calibration frames, samples and analysis."""
from __future__ import annotations

import shutil
import tempfile
import threading
import time
from functools import lru_cache
from pathlib import Path

import numpy as np
from sqlalchemy.orm import Session

from calibration.frames import check_frame
from dataset.samples import SAMPLES, build
from image_processing.analysis import analyse, recommend
from image_processing.io import AstroImage, ImageError, apply_stretch, encode_preview, load_image, stretch_params
from image_processing.satellites import Trail, detect_trails

from ..config import get_settings
from ..models import AnalysisResult, CalibrationFrame, UploadedImage, new_id
from . import storage


_analysing = threading.Lock()


@lru_cache(maxsize=2)
def _cached(path: str, stamp: float, pedestal: bool) -> AstroImage:
    img = load_image(path, get_settings().max_pixels, pedestal)
    img.data.flags.writeable = False  # the original can never be altered by accident
    return img


def load(relative: str, pedestal: bool = False) -> AstroImage:
    p = storage.resolve(relative)
    return _cached(str(p), p.stat().st_mtime, pedestal)


def register(db: Session, file: str, size: int, name: str, camera_type: str, sample: str | None = None) -> UploadedImage:
    """Decode fully before recording, so a broken file is refused straight away."""
    try:
        img = load(file)
    except ImageError:
        storage.remove(file)
        raise
    row = UploadedImage(
        name=storage.display_name(name), camera_type=camera_type, sample=sample, file=file, size_bytes=size,
        width=img.width, height=img.height, channels=img.channels, format=img.format,
        bit_depth=img.bit_depth, linear=img.linear, details=img.metadata,
    )
    db.add(row)
    db.commit()
    return row


def add_frame(db: Session, image: UploadedImage, kind: str, file: str, name: str) -> CalibrationFrame:
    try:
        frame = load_image(storage.resolve(file), get_settings().max_pixels, image.format == "RAW")
    except ImageError:
        storage.remove(file)
        raise
    issues = check_frame(load(image.file, image.format == "RAW"), frame, kind)
    row = CalibrationFrame(
        image_id=image.id, kind=kind, name=storage.display_name(name), file=file,
        usable=not any(i.level == "error" for i in issues), issues=[i.to_dict() for i in issues],
        details={**frame.metadata, "width": frame.width, "height": frame.height, "format": frame.format},
    )
    db.add(row)
    db.commit()
    return row


def frame_counts(image: UploadedImage) -> dict[str, int]:
    return {k: sum(f.kind == k and f.usable for f in image.frames) for k in ("light", "dark", "flat", "bias")}


def get_analysis(db: Session, image: UploadedImage, refresh: bool = False) -> AnalysisResult:
    """Measure the photo once; later calls reuse it but always reflect the current frames."""
    row = image.analysis
    if row is None or refresh:
        with _analysing:  # two tabs may ask at the same moment; the second reuses the first one's answer
            db.commit()
            db.refresh(image)
            row = image.analysis
            if row is None or refresh:
                row = _measure(db, image, row)
    counts = frame_counts(image)
    if row.report["frames"] != counts:
        calibration = lambda c: tuple(c.get(k, 0) for k in ("dark", "flat", "bias"))
        if calibration(row.report["frames"]) != calibration(counts):
            # Calibration frames change the measurements themselves, not just the advice.
            with _analysing:
                row = _measure(db, image, image.analysis)
        else:
            report = {**row.report, "frames": counts}
            report["recommended"] = recommend(report)
            row.report = report
            db.commit()
    return row


def _calibrated(image: UploadedImage) -> AstroImage:
    """The photo as it will be after its calibration frames are applied.

    A camera adds a fixed offset to every pixel. Measured before calibration, that offset counts as
    sky, which makes the noise and glow look many times smaller than they are.
    """
    from calibration.frames import calibrate
    usable = {k: [f for f in image.frames if f.kind == k and f.usable] for k in ("dark", "flat", "bias")}
    raw = image.format == "RAW" and any(usable.values())
    img = load(image.file, raw)
    if not any(usable.values()):
        return img
    frames = {k: [load_image(storage.resolve(f.file), get_settings().max_pixels, raw) for f in v] for k, v in usable.items()}
    cal = calibrate(img, frames["dark"], frames["flat"], frames["bias"])
    if not cal.applied:
        return img
    return AstroImage(cal.data - np.float32(cal.offset), img.format, img.bit_depth, img.linear, img.black, img.white, img.metadata,
                      img.exif, img.icc, img.fits_header)


def _measure(db: Session, image: UploadedImage, old: AnalysisResult | None) -> AnalysisResult:
    t0 = time.perf_counter()
    img = _calibrated(image)
    found = detect_trails(img.data)
    report = analyse(img, frame_counts(image), found)
    trails = [{**t.to_dict(), "bend": [float(v) for v in t.bend]} for t in found]
    if old:
        db.delete(old)
        db.flush()
    row = AnalysisResult(image_id=image.id, report=report, trails=trails, seconds=round(time.perf_counter() - t0, 2))
    db.add(row)
    db.commit()
    db.refresh(image)
    return row


def stored_trails(row: AnalysisResult) -> list[Trail]:
    keys = ("id", "x1", "y1", "x2", "y2", "width", "length", "snr", "continuity", "evenness", "confidence", "note")
    return [Trail(**{k: t[k] for k in keys}, bend=np.array(t["bend"])) for t in row.trails]


def preview(image: UploadedImage, stretch: str, size: int) -> bytes:
    img = load(image.file)
    a = img.data
    if stretch == "on" or (stretch == "auto" and img.linear):
        a = apply_stretch(a, stretch_params(a))
    return encode_preview(a, size)


def create_sample(db: Session, name: str) -> UploadedImage:
    info = SAMPLES[name]
    up = storage.folder("uploads")
    with tempfile.TemporaryDirectory() as tmp:
        files = build(name, Path(tmp))

        def keep(p: Path) -> tuple[str, int]:
            target = up / f"{new_id()}{p.suffix}"
            shutil.copyfile(p, target)
            return f"uploads/{target.name}", target.stat().st_size

        file, size = keep(files["light"])
        row = register(db, file, size, files["light"].name, info["camera_type"], name)
        row.reference_file = keep(files["reference"])[0]
        db.commit()
        for kind in ("dark", "flat", "bias"):
            for p in files[kind]:
                add_frame(db, row, kind, keep(p)[0], p.name)
    db.refresh(row)
    return row


def delete_image(db: Session, image: UploadedImage) -> None:
    files = [image.file, image.reference_file, *(f.file for f in image.frames)]
    jobs = [j.id for j in image.jobs]
    db.delete(image)
    db.commit()
    _cached.cache_clear()
    storage.remove(*files)
    for j in jobs:
        storage.remove_folder(f"results/{j}")
