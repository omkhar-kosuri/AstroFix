"""Background processing jobs and the pictures made from them."""
from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from ai_models.inference import model_ready
from image_processing.integrity import alteration_map, compare_to_reference
from image_processing.io import ImageError, apply_stretch, encode_preview, load_image, save_image, stretch_params
from image_processing.pipeline import Settings, run, settings_from_recommendation

from ..config import get_settings
from ..database import SessionLocal
from ..models import ProcessedImage, ProcessingConfiguration, ProcessingJob, UploadedImage, now
from . import images, storage

log = logging.getLogger("astrofix")
_pool: ThreadPoolExecutor | None = None


def start_pool() -> None:
    global _pool
    _pool = ThreadPoolExecutor(get_settings().workers, thread_name_prefix="astrofix")


def stop_pool() -> None:
    if _pool:
        _pool.shutdown(wait=True, cancel_futures=True)


def recover_interrupted(db: Session) -> None:
    """A restart loses running jobs. Say so rather than leaving them 'running' for ever."""
    for job in db.scalars(select(ProcessingJob).where(ProcessingJob.status.in_(("queued", "running")))):
        job.status, job.message, job.finished_at = "failed", "The server restarted before this finished. Please run it again.", now()
    db.commit()


def submit(db: Session, image: UploadedImage, settings: Settings | None) -> ProcessingJob:
    """Queue a run. ``settings=None`` means Auto Enhance."""
    auto = settings is None
    if auto:
        rec = images.get_analysis(db, image).report["recommended"]
        settings = settings_from_recommendation(rec, "dncnn" if model_ready() else "starlet")
    if not any(getattr(settings, k) for k in ("noise", "background", "satellites", "hot_pixels", "dark", "flat", "bias", "stack")):
        raise ImageError("The photo already looks clean, so Auto Enhance found nothing to fix." if auto
                         else "Turn on at least one correction first.")
    job = ProcessingJob(image_id=image.id, configuration=ProcessingConfiguration(settings=settings.to_dict(), auto=auto))
    db.add(job)
    db.commit()
    assert _pool is not None
    _pool.submit(_execute, job.id)
    return job


def _execute(job_id: str) -> None:
    with SessionLocal() as db:
        job = db.get(ProcessingJob, job_id)
        if job is None:  # deleted while waiting
            return

        def progress(p: float, message: str) -> None:
            entry = {"time": now().isoformat(timespec="seconds"), "message": message}
            job.log = [*job.log, entry]
            job.message = message
            if p >= 0:
                job.progress = p
            db.commit()

        try:
            job.status = "running"
            progress(0.02, "Opening the photo")
            s = Settings(**job.configuration.settings)
            image = job.image
            calibrating = s.dark or s.flat or s.bias
            raw = image.format == "RAW" and calibrating
            src = images.load(image.file, raw)
            frames = {k: [load_image(storage.resolve(f.file), get_settings().max_pixels, raw)
                          for f in image.frames if f.kind == k and f.usable]
                      for k in ("light", "dark", "flat", "bias")
                      if getattr(s, "stack" if k == "light" else k)}
            trails = images.stored_trails(images.get_analysis(db, image)) if s.satellites else None
            res = run(src, s, frames, progress, trails)

            if image.reference_file:
                res.validation["reference"] = compare_to_reference(src.data, res.image, images.load(image.reference_file).data)
            rel = f"results/{job.id}"
            out = storage.folder(rel)
            np.save(out / "result.npy", res.image)
            if res.trail_mask is not None:
                cv2.imwrite(str(out / "trails.png"), res.trail_mask.astype(np.uint8) * 255)
            if res.glow is not None:
                (out / "glow.jpg").write_bytes(encode_preview(res.glow / max(float(res.glow.max()), 1e-6), 1200))
            job.result = ProcessedImage(
                file=f"{rel}/result.npy", width=res.image.shape[1], height=res.image.shape[0],
                seconds=round(res.seconds, 2), calibrated=res.calibrated, steps=res.steps,
                trails=res.trails, validation=res.validation)
            job.status, job.progress, job.finished_at = "done", 1.0, now()
            progress(1.0, f"Finished in {res.seconds:.1f} seconds")
        except Exception as e:
            db.rollback()
            job = db.get(ProcessingJob, job_id)
            if job is None:
                return
            log.exception("job %s failed", job_id)
            safe = isinstance(e, ImageError)
            if isinstance(e, MemoryError):
                job.message = "The server ran out of memory. Try a smaller photo."
            else:
                job.message = str(e) if safe else "Processing stopped because of an unexpected problem. Your original photo is safe."
            job.status, job.finished_at = "failed", now()
            db.commit()


def result_array(job: ProcessingJob) -> np.ndarray:
    return np.load(storage.resolve(job.result.file), allow_pickle=False)


def result_preview(job: ProcessingJob, view: str, stretch: str, size: int) -> bytes:
    """view: result, original, difference or changes."""
    src = images.load(job.image.file)
    use = stretch == "on" or (stretch == "auto" and src.linear)
    if view == "original":
        return images.preview(job.image, stretch, size)
    out = result_array(job)
    if view == "result":
        if use:
            # Calibration changes the levels, so those results get their own display curve.
            curve = stretch_params(out) if job.result.calibrated else _shifted(src.data, out)
            out = apply_stretch(out, curve)
        return encode_preview(out, size)
    diff, change = alteration_map(src.data, out)
    if view == "difference":
        # Grey = unchanged, darker = light removed, brighter = light added.
        d = diff - np.median(diff)
        span = max(float(np.quantile(np.abs(d[::4, ::4]), 0.995)), 1e-5)
        return encode_preview(0.5 + 0.5 * np.clip(d / span, -1, 1)[..., None], size)
    heat = cv2.applyColorMap((np.clip(change / 12, 0, 1) * 255).astype(np.uint8), cv2.COLORMAP_INFERNO)
    return encode_preview(heat[..., ::-1].astype(np.float32) / 255, size)


def _shifted(original: np.ndarray, out: np.ndarray) -> dict:
    """The original's display curve moved to the result's sky level, so brightness is comparable."""
    p = stretch_params(original)
    shift = float(np.median(out[::4, ::4]) - np.median(original[::4, ::4]))
    return {**p, "black": p["black"] + shift, "white": p["white"] + shift}


def export(job: ProcessingJob, fmt: str, stretched: bool) -> tuple[str, str]:
    """Create (or reuse) a download. Returns (path, download name)."""
    ext = {"png": ".png", "jpeg": ".jpg", "tiff": ".tif", "fits": ".fits"}[fmt]
    path = storage.resolve(f"results/{job.id}") / f"export{'_stretched' if stretched else ''}{ext}"
    if not path.exists():
        src = images.load(job.image.file)
        out = result_array(job)
        note = "Processed with AstroFix AI\n" + "\n".join(
            f"{s['operation']}: {s['detail']}" for s in job.result.steps if s["status"] == "applied")
        if stretched and fmt != "fits":
            out = apply_stretch(out, stretch_params(out))
            note += "\nDisplay stretch applied: brightness is no longer proportional to light"
        save_image(path, out, src, fmt, note)
    stem = job.image.name.rsplit(".", 1)[0]
    return str(path), f"{stem}_astrofix{ext}"


def add_reference(db: Session, job: ProcessingJob, file: str) -> dict:
    ref = load_image(storage.resolve(file), get_settings().max_pixels)
    metrics = compare_to_reference(images.load(job.image.file).data, result_array(job), ref.data)
    old, job.image.reference_file = job.image.reference_file, file
    job.result.validation = {**job.result.validation, "reference": metrics}
    db.commit()
    storage.remove(old)
    return metrics
