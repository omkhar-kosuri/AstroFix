"""Noise measurement and classical noise reduction."""
from __future__ import annotations

import cv2
import numpy as np

METHODS = ("starlet", "nlm", "bilateral")

# Noise left in each starlet plane when the input is pure unit-variance white noise.
_STARLET_SIGMA = (0.8907, 0.2007, 0.0856, 0.0413, 0.0205)
_B3 = np.array([1, 4, 6, 4, 1], np.float32) / 16


def mad_sigma(a: np.ndarray) -> float:
    """Standard deviation estimated from the median, so stars do not inflate it."""
    med = np.median(a)
    return float(1.4826 * np.median(np.abs(a - med)))


def luminance(a: np.ndarray) -> np.ndarray:
    return a[..., 0] if a.shape[2] == 1 else a.mean(axis=2)


def estimate_sigma(plane: np.ndarray) -> float:
    """Noise level (1 sigma), ignoring smooth glow and stars.

    Two measurements are combined. The second-difference kernel is the most precise for
    ordinary sensor noise. Phone and JPEG photos have blotchy noise that it under-reports, so
    the spread around a lightly blurred copy is used when that is clearly larger.
    """
    plane = plane.astype(np.float32)
    k = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32) / 6
    r = cv2.filter2D(plane, cv2.CV_32F, k, borderType=cv2.BORDER_REFLECT)[2:-2, 2:-2]
    fine = mad_sigma(r)
    if fine == 0:
        # Heavily quantised 8-bit skies can have a MAD of zero: use a clipped deviation instead.
        r = np.abs(r)
        fine = float(np.sqrt(np.mean(r[r <= np.quantile(r, 0.95)] ** 2)))
    # Measured on the fainter half of the picture, where nebulae and galaxies add least texture.
    smooth = cv2.GaussianBlur(plane, (0, 0), 2.0)
    d = (plane - smooth)[::2, ::2]
    broad = mad_sigma(d[smooth[::2, ::2] <= np.median(smooth[::2, ::2])]) / 0.981
    return broad if fine > 0 and 1.15 * fine < broad < 8 * fine else fine


def starlet_planes(plane: np.ndarray, levels: int) -> tuple[list[np.ndarray], np.ndarray]:
    """Split an image into detail layers of doubling size plus a smooth remainder."""
    c, details = plane.astype(np.float32), []
    for j in range(levels):
        kernel = np.zeros(4 * 2**j + 1, np.float32)
        kernel[:: 2**j] = _B3
        smooth = cv2.sepFilter2D(c, cv2.CV_32F, kernel, kernel, borderType=cv2.BORDER_REFLECT)
        details.append(c - smooth)
        c = smooth
    return details, c


def _starlet(plane: np.ndarray, sigma: float, k: float = 3.0) -> np.ndarray:
    """Remove only detail that is statistically indistinguishable from noise."""
    details, out = starlet_planes(plane, 4 if min(plane.shape) >= 160 else 3)
    for j, w in enumerate(details):
        expected = sigma * _STARLET_SIGMA[j]
        # Measuring each layer adapts to blotchy noise; the cap stops texture counting as noise.
        s = min(max(expected, mad_sigma(w)), 4 * expected) + 1e-12
        # Below 2 sigma is removed, above k sigma is untouched, with a smooth ramp between.
        # Neighbouring significance is included so star edges are kept along with their cores.
        near = np.sqrt(cv2.GaussianBlur(w * w, (0, 0), 1.0 * 2**j)) / s
        significance = np.maximum(np.abs(w) / s, near * 1.4)
        out = out + w * np.clip((significance - 2.0) / (k - 2.0), 0, 1)
    return out


def _nlm(plane: np.ndarray, sigma: float) -> np.ndarray:
    # OpenCV's 16-bit non-local means. The 16 bits cover only the range around the sky, so
    # faint linear images keep their precision. Brighter pixels pass through unchanged.
    lo, span = float(np.median(plane)) - 12 * sigma, 120 * sigma
    u16 = (np.clip((plane - lo) / span, 0, 1) * 65535).astype(np.uint16)
    h = 0.9 * sigma / span * 65535
    den = cv2.fastNlMeansDenoising(
        u16, h=[float(h)], templateWindowSize=5, searchWindowSize=15, normType=cv2.NORM_L1)
    den = den.astype(np.float32) / 65535 * span + lo
    return np.where((plane > lo) & (plane < lo + span), den, plane)


def _bilateral(plane: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.bilateralFilter(plane, 7, 2.5 * sigma, 2.0)


def denoise_plane(plane: np.ndarray, method: str = "starlet") -> np.ndarray:
    plane = plane.astype(np.float32)
    sigma = estimate_sigma(plane)
    if sigma <= 1e-7:
        return plane.copy()
    fn = {"starlet": _starlet, "nlm": _nlm, "bilateral": _bilateral}[method]
    return fn(plane, sigma).astype(np.float32)


def denoise_with(a: np.ndarray, lum_fn, strength: float) -> np.ndarray:
    """Denoise brightness with ``lum_fn`` and colour with starlets, blended by ``strength``."""
    if a.shape[2] == 1:
        out = lum_fn(a[..., 0])[..., None]
    else:
        lum = luminance(a)
        lum_d = lum_fn(lum)
        out = np.stack([lum_d + denoise_plane(a[..., c] - lum) for c in range(3)], -1)
    return (a + float(np.clip(strength, 0, 1)) * (out - a)).astype(np.float32)


def denoise_classical(a: np.ndarray, method: str = "starlet", strength: float = 0.7) -> np.ndarray:
    if method not in METHODS:
        raise ValueError(f"unknown method {method}")
    return denoise_with(a, lambda p: denoise_plane(p, method), strength)
