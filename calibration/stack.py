"""Aligning and averaging extra light frames of the same field.

This is the one step that adds real signal: averaging N photos cuts noise by about sqrt(N),
and anything present in only one photo, such as a satellite, is rejected.
"""
from __future__ import annotations

import cv2
import numpy as np

from image_processing.noise import luminance
from image_processing.stars import Stars, detect_stars, match

from .frames import combine


def find_transform(ref: np.ndarray, img: np.ndarray, ref_stars: Stars) -> np.ndarray | None:
    """2x3 matrix mapping reference coordinates to ``img`` coordinates, or None if unsure."""
    stars = detect_stars(img, 8, max_stars=1500)
    if len(stars) < 8 or len(ref_stars) < 8:
        return None

    # Coarse shift from star maps: brightness differences and glow have no effect on it.
    f = max(1, max(ref.shape) // 1000)
    shape = (ref.shape[0] // f + 1, ref.shape[1] // f + 1)

    def star_map(s: Stars) -> np.ndarray:
        m = np.zeros(shape, np.float32)
        top = s.take(slice(0, 300))
        m[(top.y / f).astype(int), (top.x / f).astype(int)] = 1
        return cv2.GaussianBlur(m, (0, 0), 2.0)

    (dx, dy), _ = cv2.phaseCorrelate(star_map(ref_stars), star_map(stars))
    M = np.array([[1, 0, dx * f], [0, 1, dy * f]], float)
    for radius in (6.0 * f, 3.0, 1.5):
        guess = np.c_[ref_stars.x, ref_stars.y] @ M[:, :2].T + M[:, 2]
        idx, _ = match(Stars(guess[:, 0], guess[:, 1], ref_stars.flux, ref_stars.snr), stars, radius)
        ok = idx >= 0
        if ok.sum() < 8:
            return None
        src = np.c_[ref_stars.x, ref_stars.y][ok].astype(np.float32)
        dst = np.c_[stars.x, stars.y][idx[ok]].astype(np.float32)
        fit, inliers = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=1.5)
        if fit is None or inliers.sum() < max(6, 0.3 * ok.sum()):
            return None
        M = fit
    scale = float(np.hypot(M[0, 0], M[1, 0]))
    return M if 0.98 < scale < 1.02 else None


def stack_lights(reference: np.ndarray, others: list[np.ndarray]) -> tuple[np.ndarray, dict]:
    """Align each frame to the reference and average. Frames that cannot be aligned are left out."""
    ref_lum = luminance(reference)
    ref_stars = detect_stars(ref_lum, 8, max_stars=1500)
    h, w = ref_lum.shape
    frames, rejected = [reference], []
    for i, img in enumerate(others, 1):
        M = find_transform(ref_lum, luminance(img), ref_stars)
        if M is None:
            rejected.append(i)
            continue
        flags = cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP
        moved = cv2.warpAffine(img, M, (w, h), flags=flags, borderMode=cv2.BORDER_CONSTANT, borderValue=(np.nan,) * 4)
        moved = moved.reshape(reference.shape)
        # Match sky level and, where a frame does not cover the field, fall back to the reference.
        shift = np.nanmedian(moved[::8, ::8], (0, 1)) - np.median(reference[::8, ::8], (0, 1))
        moved = moved - shift.astype(np.float32)
        frames.append(np.where(np.isfinite(moved), moved, reference).astype(np.float32))
    out = combine(frames) if len(frames) > 1 else reference
    return out, {"used": len(frames), "rejected": rejected}
