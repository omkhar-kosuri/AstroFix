"""Ready-made sample photos for demonstrations. Each one states exactly what is real in it."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import tifffile
from astropy.io import fits
from PIL import Image

from . import simulate as S

SAMPLES = {
    "hubble": {
        "title": "Hubble Deep Field with added faults",
        "description": "A real NASA/ESA Hubble photo. The noise, glow, satellite trail and hot pixels were added by us, so the correct answer is known.",
        "kind": "Real photo, simulated faults", "camera_type": "telescope",
    },
    "camera": {
        "title": "Simulated DSLR session with calibration frames",
        "description": "A computer-generated sky with dark, flat and bias frames. Not a real observation.",
        "kind": "Fully simulated", "camera_type": "dslr",
    },
    "phone": {
        "title": "Simulated phone photo under city lights",
        "description": "A computer-generated JPEG with strong light pollution, blotchy noise and a faint trail. Not a real observation.",
        "kind": "Fully simulated", "camera_type": "mobile",
    },
}


def hubble_truth() -> np.ndarray:
    from skimage import data
    return data.hubble_deep_field().astype(np.float32) / 255


def _u16(a: np.ndarray) -> np.ndarray:
    return (np.clip(a, 0, 1) * 65535 + 0.5).astype(np.uint16)


def build(name: str, folder: Path) -> dict:
    """Write a sample's files. Returns {"light": path, "dark": [...], ..., "reference": path}."""
    folder.mkdir(parents=True, exist_ok=True)
    r = np.random.default_rng(2026)
    out: dict = {"dark": [], "flat": [], "bias": []}
    if name == "hubble":
        truth = hubble_truth()
        h, w, _ = truth.shape
        x = truth + S.glow(truth.shape, np.random.default_rng(4), 0.22)
        x, _ = S.add_trail(x, r, 0.16, 2.6, ((0, 0.70 * h), (w - 1, 0.24 * h)))
        x = S.add_noise(x, r, 0.035, 0.02)
        x, _ = S.add_hot_pixels(x, r, 500)
        out["light"] = folder / "hubble_deep_field_with_added_faults.png"
        Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out["light"])
        out["reference"] = folder / "hubble_reference.png"
        Image.fromarray((truth * 255).astype(np.uint8)).save(out["reference"])
    elif name == "camera":
        c = S.camera_set(600, 900, r, 5, 5, 5)

        def write(path: Path, a: np.ndarray, exposure: float, kind: str) -> Path:
            hdr = fits.Header({"EXPTIME": exposure, "ISOSPEED": 1600, "INSTRUME": "Simulated DSLR",
                               "IMAGETYP": kind, "CCD-TEMP": 15.0})
            hdr["COMMENT"] = "SIMULATED DATA - not a real observation"
            fits.PrimaryHDU(np.moveaxis(_u16(a), -1, 0), hdr).writeto(path, overwrite=True)
            return path

        out["light"] = write(folder / "simulated_light_120s.fits", c["light"], 120, "Light")
        for k, t in (("dark", 120), ("flat", 0.5), ("bias", 0.001)):
            out[k] = [write(folder / f"simulated_{k}_{i + 1}.fits", a, t, k.capitalize()) for i, a in enumerate(c[k])]
        out["reference"] = folder / "simulated_truth.tif"
        tifffile.imwrite(out["reference"], _u16(c["truth"]), photometric="rgb")
    elif name == "phone":
        truth, _ = S.clean_sky(1080, 1440, r, stars=700, sky=0.10, fwhm=3.0)
        x = truth + S.glow(truth.shape, r, 0.28)
        x, _ = S.add_trail(x, r, 0.05, 3.0)
        x = S.add_noise(x, r, 0.016, 0.02, blur=0.6)
        out["light"] = folder / "simulated_phone_photo.jpg"
        Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out["light"], quality=95)
        out["reference"] = folder / "simulated_phone_truth.png"
        Image.fromarray((np.clip(truth, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out["reference"])
    else:
        raise KeyError(name)
    return out
