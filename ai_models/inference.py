"""Loads the trained denoiser and applies it to full-size images."""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path

import numpy as np

from image_processing.noise import denoise_with, estimate_sigma

WEIGHTS = Path(os.environ.get("ASTROFIX_WEIGHTS", Path(__file__).parent / "weights" / "denoiser.pt"))
TILE, OVERLAP = 512, 24
_lock = threading.Lock()
_cache: dict = {}


def card_path() -> Path:
    return WEIGHTS.with_suffix(".json")


def model_ready() -> bool:
    return WEIGHTS.is_file()


def model_card() -> dict:
    """Training details and measured scores, or an honest 'not trained' entry."""
    if not model_ready():
        return {"status": "not_trained"}
    card = json.loads(card_path().read_text()) if card_path().is_file() else {}
    return {"status": "ready", **card}


def _load():
    import torch

    from .networks import build

    with _lock:
        stamp = WEIGHTS.stat().st_mtime
        if _cache.get("stamp") != stamp:
            # weights_only refuses pickled code, so a swapped file cannot run anything.
            ckpt = torch.load(WEIGHTS, map_location="cpu", weights_only=True)
            net = build(ckpt["arch"], **ckpt["options"])
            net.load_state_dict(ckpt["state"])
            net.eval()
            _cache.update(stamp=stamp, net=net)
        return _cache["net"]


def normalise(plane: np.ndarray, centre: float, sigma: float) -> np.ndarray:
    """Express the image in units of its own noise and compress bright stars.

    This is what lets one model handle an 8-bit phone photo and a 16-bit telescope frame.
    """
    return np.arcsinh((plane - centre) / sigma / 3.0).astype(np.float32)


def predict_plane(net, plane: np.ndarray) -> np.ndarray:
    """Denoise one brightness plane in overlapping tiles."""
    import torch

    sigma = estimate_sigma(plane)
    if sigma <= 1e-7:
        return plane.copy()
    z = normalise(plane, float(np.median(plane)), sigma)
    h, w = z.shape
    padded = np.pad(z, ((0, -h % 4), (0, -w % 4)), mode="reflect")
    H, W = padded.shape
    noise = np.zeros((H, W), np.float32)
    step = TILE - 2 * OVERLAP
    with torch.inference_mode():
        for y in range(0, H, step):
            for x in range(0, W, step):
                y0, x0 = max(0, y - OVERLAP), max(0, x - OVERLAP)
                y1, x1 = min(H, y + step + OVERLAP), min(W, x + step + OVERLAP)
                tile = torch.from_numpy(padded[y0:y1, x0:x1].copy())[None, None]
                out = net(tile)[0, 0].numpy()
                ye, xe = min(H, y + step), min(W, x + step)
                noise[y:ye, x:xe] = out[y - y0:ye - y0, x - x0:xe - x0]
    return plane - noise[:h, :w] * sigma


def denoise_dncnn(a: np.ndarray, strength: float = 0.7) -> np.ndarray:
    net = _load()
    return denoise_with(a, lambda p: predict_plane(net, p.astype(np.float32)), strength)
