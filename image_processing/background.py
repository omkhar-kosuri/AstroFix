"""Background glow: modelling and removal.

The sky is measured on a coarse grid of tiles and fitted with a low-order surface. Such a
surface can follow light pollution or moonlight but cannot bend around a nebula or galaxy,
so those stay in the picture. Tiles much brighter than the fit are treated as possible
real structure and ignored.
"""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .noise import estimate_sigma, luminance


@dataclass
class BackgroundModel:
    surface: np.ndarray        # same shape as the image
    level: np.ndarray          # typical sky level per channel
    amplitude: float           # bright-to-dark difference across the frame
    relative: float            # amplitude / sky level
    protected_fraction: float  # tiles ignored as possible real structure
    vignetting: float          # corner darkening relative to the centre


def _tiles(plane: np.ndarray, n: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Star-free sky level of each tile, with its position scaled to -1..1."""
    h, w = plane.shape
    ny = int(np.clip(n, 6, max(6, h // 12)))
    nx = int(np.clip(round(n * w / h), 6, max(6, min(w // 12, 3 * n))))
    ys, xs = np.linspace(0, h, ny + 1).astype(int), np.linspace(0, w, nx + 1).astype(int)
    vals, cx, cy = [], [], []
    for i in range(ny):
        for j in range(nx):
            t = plane[ys[i]:ys[i + 1], xs[j]:xs[j + 1]]
            t = t[:: max(1, t.shape[0] // 48), :: max(1, t.shape[1] // 48)].ravel()
            med = np.median(t)
            s = 1.4826 * np.median(np.abs(t - med)) + 1e-9
            keep = t[np.abs(t - med) < 2.5 * s]
            vals.append(keep.mean() if keep.size else med)
            cx.append((xs[j] + xs[j + 1]) / w - 1)
            cy.append((ys[i] + ys[i + 1]) / h - 1)
    return np.array(vals), np.array(cx), np.array(cy)


def _design(x: np.ndarray, y: np.ndarray, degree: int) -> np.ndarray:
    return np.stack([x**i * y**j for i in range(degree + 1) for j in range(degree + 1 - i)], -1)


def _robust_fit(v: np.ndarray, A: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Iteratively reweighted least squares. Returns coefficients and a mask of ignored tiles."""
    w, coef, r, s = np.ones(len(v)), np.zeros(A.shape[1]), v, 1.0
    for _ in range(15):
        coef = np.linalg.lstsq(A * w[:, None], v * w, rcond=None)[0]
        r = v - A @ coef
        s = 1.4826 * np.median(np.abs(r - np.median(r))) + 1e-7
        # Tighter on the bright side: bright residuals may be nebulosity.
        w = 1 / (1 + (r / np.where(r > 0, 2.0 * s, 4.0 * s)) ** 2)
        w[r > 6 * s] = 0
        if (w > 0.1).sum() < 2 * A.shape[1]:
            break
    return coef, r > max(6 * s, 0.02 * abs(float(np.median(v))))


def model_background(a: np.ndarray, degree: int = 2, grid: int = 16) -> BackgroundModel:
    h, w, c = a.shape
    n = 65
    gy, gx = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n), indexing="ij")
    design = _design(gx, gy, degree)
    mx, my = np.meshgrid(
        np.linspace(0, n - 1, w, dtype=np.float32), np.linspace(0, n - 1, h, dtype=np.float32)
    )
    surface, level, protected = np.empty_like(a), np.empty(c), []
    lum = np.zeros((n, n))
    for ch in range(c):
        v, x, y = _tiles(a[..., ch], grid)
        coef, bright = _robust_fit(v, _design(x, y, degree))
        small = design @ coef
        surface[..., ch] = cv2.remap(small.astype(np.float32), mx, my, cv2.INTER_LINEAR)
        level[ch] = np.median(small)
        protected.append(bright.mean())
        lum += small / c
    amp = float(np.quantile(lum, 0.98) - np.quantile(lum, 0.02))
    lev = max(float(level.mean()), 1e-5)
    corners = np.mean([lum[0, 0], lum[0, -1], lum[-1, 0], lum[-1, -1]])
    centre = lum[28:37, 28:37].mean()
    return BackgroundModel(
        surface, level, amp, amp / lev, float(np.mean(protected)),
        float((centre - corners) / max(centre, 1e-5)),
    )


def correct_background(
    a: np.ndarray, strength: float = 1.0, degree: int = 2, neutralise: bool = True, darken: float = 0.0
) -> tuple[np.ndarray, BackgroundModel, dict]:
    """Subtract the uneven part of the glow.

    ``neutralise`` gives every colour channel the same sky level, removing an orange cast.
    ``darken`` (0..1) also lowers the flat sky level. Both only subtract constants, so the
    brightness difference between an object and its nearby sky does not change.
    """
    model = model_background(a, degree)
    strength = float(np.clip(strength, 0, 1))
    levels = model.level.copy()
    out = a - strength * (model.surface - levels.astype(np.float32))
    target = levels.copy()
    if neutralise and a.shape[2] == 3:
        target = levels + strength * (levels.min() - levels)
    if darken > 0:
        # Keep the noise clear of black so nothing faint is clipped away.
        floor = np.minimum(max(0.03, 5 * estimate_sigma(luminance(a))), target)
        target = target + float(np.clip(darken, 0, 1)) * (floor - target)
    out = out + (target - levels).astype(np.float32)
    info = {
        "gradient_before": model.relative,
        "sky_level_before": [float(v) for v in levels],
        "sky_level_after": [float(v) for v in target],
        "protected_fraction": model.protected_fraction,
    }
    return out.astype(np.float32), model, info
