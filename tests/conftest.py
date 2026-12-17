"""Shared fixtures. Every picture here is SIMULATED; none is a real observation."""
from __future__ import annotations

import io
import time

import numpy as np
import pytest
import tifffile
from astropy.io import fits
from PIL import Image

from dataset import simulate as S


@pytest.fixture(scope="session")
def sky():
    """A faulty simulated sky with a known clean version."""
    r = np.random.default_rng(5)
    truth, stars = S.clean_sky(400, 600, r, stars=150)
    glow = S.glow(truth.shape, r, 0.15)
    trailed, ends = S.add_trail(truth + glow, r, 0.06, 2.5, ((0, 90), (599, 310)))
    noisy = S.add_noise(trailed, r)
    faulty, hot = S.add_hot_pixels(noisy, r, 80)
    return {"truth": truth, "stars": stars, "glow": glow, "ends": ends, "hot": hot, "noisy": noisy,
            "faulty": np.clip(faulty, 0, 1).astype(np.float32)}


def png_bytes(a: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(buf, "PNG")
    return buf.getvalue()


def fits_bytes(a: np.ndarray, **header) -> bytes:
    buf = io.BytesIO()
    fits.PrimaryHDU(np.moveaxis((np.clip(a, 0, 1) * 65535).astype(np.uint16), -1, 0), fits.Header(header)).writeto(buf)
    return buf.getvalue()


def tiff_bytes(a: np.ndarray) -> bytes:
    buf = io.BytesIO()
    tifffile.imwrite(buf, (np.clip(a, 0, 1) * 65535).astype(np.uint16), photometric="rgb")
    return buf.getvalue()


VISITOR = "a" * 32


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """The real application with its own empty storage folder and database."""
    monkeypatch.setenv("ASTROFIX_STORAGE_DIR", str(tmp_path / "storage"))
    monkeypatch.setenv("ASTROFIX_MAX_UPLOAD_MB", "20")
    monkeypatch.setenv("ASTROFIX_FRONTEND_DIST", str(tmp_path / "none"))
    from backend.app.config import get_settings
    from backend.app.services import images
    get_settings.cache_clear()
    images._cached.cache_clear()
    from fastapi.testclient import TestClient

    from backend.app.main import create_app
    # Like a browser, the client sends its visitor key, so it sees and may delete its own photos.
    with TestClient(create_app(), headers={"X-AstroFix-Client": VISITOR}) as c:
        yield c
    get_settings.cache_clear()


def upload(client, data: bytes, name="photo.png", camera="dslr"):
    return client.post("/api/images", files={"file": (name, data)}, data={"camera_type": camera})


def wait(client, job: dict, timeout=90) -> dict:
    end = time.time() + timeout
    while time.time() < end:
        job = client.get(f"/api/jobs/{job['id']}").json()
        if job["status"] in ("done", "failed"):
            return job
        time.sleep(0.1)
    raise AssertionError("job did not finish")
