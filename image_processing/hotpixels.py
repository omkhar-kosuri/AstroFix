"""Hot pixel detection and repair.

A star is blurred by the lens and the air, so its light always spills onto its neighbours.
A hot pixel is a sensor fault: one bright pixel whose neighbours are ordinary sky.
"""
from __future__ import annotations

import cv2
import numpy as np

from .noise import estimate_sigma

_OFFSETS = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx]
MAX_SPILL = 0.16  # even a very sharp star (FWHM 1.6 px) puts over 30% of its peak next door


def detect_hot_pixels(a: np.ndarray, k: float = 8.0) -> np.ndarray:
    """Boolean mask (H, W, C). ``k`` is how many sigma a pixel must stand above its surroundings."""
    mask = np.zeros(a.shape, bool)
    for c in range(a.shape[2]):
        p = a[..., c].astype(np.float32)
        s = max(estimate_sigma(p), 1e-5)
        cand = np.argwhere(p - cv2.medianBlur(p, 3) > k * s)
        if len(cand) == 0:
            continue
        q = np.pad(p, 1, mode="reflect")
        y, x = cand[:, 0] + 1, cand[:, 1] + 1
        n = np.sort(np.stack([q[y + dy, x + dx] for dy, dx in _OFFSETS], 1), axis=1)
        sky = n[:, 1:5].mean(1)
        excess = q[y, x] - sky
        # The second-brightest neighbour must be ordinary. Using the second allows for two hot
        # pixels touching; a real star always lights up at least two neighbours.
        hot = n[:, 6] - sky < MAX_SPILL * excess + 1.5 * s
        mask[cand[hot, 0], cand[hot, 1], c] = True
    return mask


def correct_hot_pixels(
    a: np.ndarray, k: float = 8.0, known: np.ndarray | None = None
) -> tuple[np.ndarray, np.ndarray]:
    """Replace flagged pixels with the median of their good neighbours.

    ``known`` is an optional mask measured from dark frames, which is more certain than
    anything that can be worked out from the picture itself.
    """
    mask = detect_hot_pixels(a, k)
    if known is not None:
        mask |= known
    out = a.copy()
    for c in range(a.shape[2]):
        ys, xs = np.nonzero(mask[..., c])
        if len(ys) == 0:
            continue
        q = np.pad(np.where(mask[..., c], np.nan, a[..., c]), 1, mode="reflect")
        n = np.stack([q[ys + 1 + dy, xs + 1 + dx] for dy, dx in _OFFSETS])
        good = ~np.all(np.isnan(n), 0)
        if good.any():
            out[ys[good], xs[good], c] = np.nanmedian(n[:, good], 0)
    return out, mask
