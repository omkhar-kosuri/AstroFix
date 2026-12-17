"""Star detection and matching, used for analysis and for integrity checks."""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np
from scipy.spatial import cKDTree

from .noise import mad_sigma


@dataclass
class Stars:
    x: np.ndarray
    y: np.ndarray
    flux: np.ndarray  # matched-filter peak, proportional to brightness
    snr: np.ndarray

    def __len__(self) -> int:
        return len(self.x)

    def take(self, idx) -> "Stars":
        return Stars(self.x[idx], self.y[idx], self.flux[idx], self.snr[idx])


def local_background(plane: np.ndarray) -> np.ndarray:
    """Everything much larger than a star. Medians of a shrunken copy, so it is quick."""
    h, w = plane.shape
    f = 8 if min(h, w) >= 600 else 4
    size = (max(5, w // f), max(5, h // f))
    small = cv2.resize(plane.astype(np.float32), size, interpolation=cv2.INTER_AREA)
    for _ in range(3):
        small = cv2.medianBlur(small, 5)
    small = cv2.GaussianBlur(small, (0, 0), 1.0)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def matched_filter(plane: np.ndarray, fwhm: float = 2.6) -> np.ndarray:
    """Response is highest where the image looks like a star and zero on flat sky or slopes."""
    s = fwhm / 2.355
    flat = plane.astype(np.float32)
    return cv2.GaussianBlur(flat, (0, 0), s) - cv2.GaussianBlur(flat, (0, 0), s * 3)


def detect_stars(
    plane: np.ndarray, threshold: float = 5.0, max_stars: int = 20000, sigma: float | None = None
) -> Stars:
    """Find compact sources brighter than ``threshold`` x the noise.

    Pass the ``sigma`` of the original when examining a processed image. Otherwise cleaner
    data would lower the threshold and old faint stars would be miscounted as new ones.
    """
    m = matched_filter(plane)
    s = max(sigma if sigma is not None else mad_sigma(m), 1e-7)
    none = np.empty(0, np.float32)
    peak = (m == cv2.dilate(m, np.ones((5, 5), np.uint8))) & (m > threshold * s)
    peak[:4] = peak[-4:] = peak[:, :4] = peak[:, -4:] = False
    y, x = np.nonzero(peak)
    if len(x) == 0:
        return Stars(none, none, none, none)
    v = m[y, x]
    # A star is round: reject ridges (trails, edges) by comparing curvature in both directions.
    dxx = m[y, x - 2] + m[y, x + 2] - 2 * v
    dyy = m[y - 2, x] + m[y + 2, x] - 2 * v
    dxy = (m[y + 2, x + 2] + m[y - 2, x - 2] - m[y + 2, x - 2] - m[y - 2, x + 2]) / 4
    tr, det = dxx + dyy, dxx * dyy - dxy**2
    ok = (det > 0) & (tr * tr / np.maximum(det, 1e-20) < 12)
    y, x, v = y[ok], x[ok], v[ok]
    if len(x) == 0:
        return Stars(none, none, none, none)
    order = np.argsort(-v)[:max_stars]
    y, x, v = y[order], x[order], v[order]
    # Sub-pixel centre of light in a 5x5 window.
    off = np.arange(-2, 3)
    oy, ox = np.meshgrid(off, off, indexing="ij")
    win = np.maximum(m[y[:, None, None] + oy, x[:, None, None] + ox], 0)
    total = win.sum((1, 2)) + 1e-12
    return Stars(x + (win * ox).sum((1, 2)) / total, y + (win * oy).sum((1, 2)) / total, v, v / s)


def match(a: Stars, b: Stars, radius: float = 2.5) -> tuple[np.ndarray, np.ndarray]:
    """Index of the nearest star in ``b`` for each in ``a`` (-1 = none) and its distance."""
    if len(a) == 0:
        return np.empty(0, int), np.empty(0)
    if len(b) == 0:
        return np.full(len(a), -1), np.full(len(a), np.inf)
    d, i = cKDTree(np.c_[b.x, b.y]).query(np.c_[a.x, a.y], distance_upper_bound=radius)
    return np.where(np.isfinite(d), i, -1), d
