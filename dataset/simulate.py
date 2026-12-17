"""SIMULATED night skies with known ground truth. These are never real observations.

Used for tests, for measuring accuracy where the right answer is known, and for training
the denoiser when no real paired data is available.
"""
from __future__ import annotations

import cv2
import numpy as np


def clean_sky(h: int, w: int, rng: np.random.Generator, stars: int | None = None,
              nebula: bool = True, sky: float = 0.08, colour: bool = True, fwhm: float = 2.4):
    """Noise-free sky. Returns (image HxWxC, star table [x, y, peak])."""
    c = 3 if colour else 1
    img = np.full((h, w, c), sky, np.float32)
    if nebula:
        n = np.zeros((h, w), np.float32)
        for scale in (6, 12, 24):
            lo = rng.normal(size=(scale, max(2, round(scale * w / h)))).astype(np.float32)
            n += cv2.resize(lo, (w, h), interpolation=cv2.INTER_CUBIC) * 4 / scale
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        cx, cy = rng.uniform(0.3, 0.7) * w, rng.uniform(0.3, 0.7) * h
        blob = np.exp(-(((xx - cx) / (0.16 * w)) ** 2 + ((yy - cy) / (0.18 * h)) ** 2))
        n = np.clip(n * 0.35 + 0.6, 0, None) * blob
        tint = np.array([1.0, 0.45, 0.6] if rng.random() < 0.6 else [0.5, 0.7, 1.0], np.float32)[:c]
        img += n[..., None] * (tint if c == 3 else 1) * rng.uniform(0.05, 0.14)
    count = stars if stars is not None else int(h * w / 2500)
    x, y = rng.uniform(6, w - 6, count), rng.uniform(6, h - 6, count)
    peak = np.clip(0.02 * rng.pareto(1.1, count) + 0.012, 0, 2.5)
    temp = rng.normal(0, 0.18, count)
    s = fwhm / 2.355
    for xi, yi, p, t in zip(x, y, peak, temp):
        r = int(np.ceil(s * (6 if p > 0.5 else 4.5)))
        x0, y0 = int(round(xi)), int(round(yi))
        xs = np.arange(max(0, x0 - r), min(w, x0 + r + 1)); ys = np.arange(max(0, y0 - r), min(h, y0 + r + 1))
        d2 = (xs[None] - xi) ** 2 + (ys[:, None] - yi) ** 2
        psf = (0.92 * np.exp(-d2 / (2 * s * s)) + 0.08 * (1 + d2 / (2 * s) ** 2) ** -2.5) * p
        tint = np.array([1 + t, 1, 1 - t], np.float32)[:c] if c == 3 else np.ones(1, np.float32)
        img[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1] += psf[..., None].astype(np.float32) * tint
    return np.clip(img, 0, None), np.c_[x, y, peak]


def glow(shape, rng: np.random.Generator, amount: float = 0.12, tint=(1.0, 0.72, 0.42)) -> np.ndarray:
    """Light pollution rising from one side of the frame."""
    h, w, c = shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    a = rng.uniform(0, 2 * np.pi)
    d = (xx / w - 0.5) * np.cos(a) + (yy / h - 0.5) * np.sin(a) + 0.5
    g = amount * np.clip(d, 0, None) ** 1.5
    return (g[..., None] * np.array(tint if c == 3 else (1,), np.float32)).astype(np.float32)


def vignette(h: int, w: int, depth: float = 0.35, dust: int = 0, rng=None) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r2 = ((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2) * 2
    v = 1 - depth * r2
    for _ in range(dust):
        cx, cy, r = rng.uniform(0.1, 0.9) * w, rng.uniform(0.1, 0.9) * h, rng.uniform(0.015, 0.035) * w
        d = np.hypot(xx - cx, yy - cy)
        v *= 1 - 0.14 * np.exp(-(((d - r * 0.7) / (r * 0.3)) ** 2))
    return v[..., None].astype(np.float32)


def add_trail(img: np.ndarray, rng: np.random.Generator, brightness: float = 0.12, width: float = 2.0,
              ends=None) -> tuple[np.ndarray, tuple]:
    h, w = img.shape[:2]
    if ends is None:
        ends = ((0, rng.uniform(0.15, 0.85) * h), (w - 1, rng.uniform(0.15, 0.85) * h))
    (x1, y1), (x2, y2) = ends
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    L = np.hypot(x2 - x1, y2 - y1)
    across = ((xx - x1) * (y2 - y1) - (yy - y1) * (x2 - x1)) / L
    along = ((xx - x1) * (x2 - x1) + (yy - y1) * (y2 - y1)) / L
    t = brightness * np.exp(-across**2 / (2 * (width / 2) ** 2)) * ((along >= 0) & (along <= L))
    return img + t[..., None].astype(np.float32), ends


def add_noise(img: np.ndarray, rng: np.random.Generator, read: float = 0.008, shot: float = 0.01,
              blur: float = 0.0) -> np.ndarray:
    """Poisson-like shot noise plus read noise. ``blur`` makes it blotchy, like processed phone photos."""
    n = rng.normal(size=img.shape).astype(np.float32)
    if blur > 0:
        n = cv2.GaussianBlur(n, (0, 0), blur).reshape(img.shape)
        n /= n.std() + 1e-9
    return img + n * np.sqrt(read**2 + shot**2 * np.clip(img, 0, None))


def add_hot_pixels(img: np.ndarray, rng: np.random.Generator, count: int) -> tuple[np.ndarray, np.ndarray]:
    h, w, c = img.shape
    y, x, ch = rng.integers(2, h - 2, count), rng.integers(2, w - 2, count), rng.integers(0, c, count)
    out = img.copy()
    out[y, x, ch] += rng.uniform(0.25, 0.8, count).astype(np.float32)
    return out, np.c_[x, y, ch]


def camera_set(h: int, w: int, rng: np.random.Generator, darks: int = 5, flats: int = 5, biases: int = 5) -> dict:
    """A full simulated session: light, darks, flats and biases sharing the same sensor faults."""
    truth, table = clean_sky(h, w, rng, sky=0.06)
    vig = vignette(h, w, 0.5, dust=5, rng=rng)
    bias = 0.03 + 0.003 * rng.normal(size=(1, w, 1)).astype(np.float32)  # column pattern
    current = 0.006 + 0.004 * np.linspace(0, 1, h, dtype=np.float32)[:, None, None]  # amp glow
    warm = np.zeros((h, w, 3), np.float32)
    warm, hot = add_hot_pixels(warm, rng, int(h * w * 0.0006))
    read = 0.004
    noisy = lambda a: a + rng.normal(0, read, (h, w, 3)).astype(np.float32)
    sky = truth + glow(truth.shape, rng, 0.06)
    light = noisy(add_noise(sky, rng, 0, 0.012) * vig + bias + current + warm)
    return {
        "truth": truth, "stars": table, "hot": hot, "light": light,
        "dark": [noisy(bias + current + warm) for _ in range(darks)],
        "flat": [noisy(0.5 * vig + bias) for _ in range(flats)],
        "bias": [noisy(np.broadcast_to(bias, (h, w, 3))) for _ in range(biases)],
    }
