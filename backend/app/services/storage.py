"""Safe file storage. Names on disk are random; the user's file name is only ever display text."""
from __future__ import annotations

import re
import shutil
import time
from pathlib import Path

from fastapi import UploadFile

from image_processing.io import SUPPORTED, ImageError

from ..config import get_settings
from ..models import new_id

CHUNK = 1024 * 1024


def folder(name: str) -> Path:
    p = get_settings().storage_dir / name
    p.mkdir(parents=True, exist_ok=True)
    return p


def resolve(relative: str) -> Path:
    """Turn a stored relative name into a path, refusing anything outside the storage folder."""
    root = get_settings().storage_dir.resolve()
    p = (root / relative).resolve()
    if not p.is_relative_to(root):
        raise FileNotFoundError(relative)
    return p


def display_name(raw: str | None) -> str:
    name = re.split(r"[\\/]", raw or "")[-1]
    name = re.sub(r"[^\w .()\-+]", "_", name, flags=re.UNICODE).strip(" .")
    return name[-150:] or "image"


async def save_upload(upload: UploadFile, where: str) -> tuple[str, int]:
    """Stream an upload to disk with a size limit. Returns (relative name, bytes)."""
    limit = get_settings().max_upload_mb
    suffix = Path(display_name(upload.filename)).suffix.lower()
    if suffix not in SUPPORTED:
        raise ImageError(f"'{suffix or 'no extension'}' files are not supported. Use JPEG, PNG, TIFF, FITS or a camera RAW file.")
    path = folder(where) / f"{new_id()}{suffix}"
    size = 0
    try:
        with open(path, "wb") as f:
            while chunk := await upload.read(CHUNK):
                size += len(chunk)
                if size > limit * CHUNK:
                    raise ImageError(f"The file is larger than the {limit} MB limit.")
                f.write(chunk)
        if size == 0:
            raise ImageError("The file is empty.")
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return f"{where}/{path.name}", size


def remove(*relative: str | None) -> None:
    for r in relative:
        if r:
            try:
                resolve(r).unlink(missing_ok=True)
            except (FileNotFoundError, PermissionError):
                pass  # cleanup() picks up anything still in use


def remove_folder(relative: str) -> None:
    shutil.rmtree(resolve(relative), ignore_errors=True)


def cleanup(known: set[str], max_age_s: int = 3600) -> int:
    """Delete stored files no database record refers to, such as uploads cut off half way."""
    removed, cutoff = 0, time.time() - max_age_s
    for p in folder("uploads").iterdir():
        if p.is_file() and f"uploads/{p.name}" not in known and p.stat().st_mtime < cutoff:
            p.unlink(missing_ok=True)
            removed += 1
    results = folder("results")
    for p in results.iterdir():
        if p.is_dir() and f"results/{p.name}" not in known and p.stat().st_mtime < cutoff:
            shutil.rmtree(p, ignore_errors=True)
            removed += 1
    return removed
