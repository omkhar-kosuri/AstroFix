"""Measures what is wrong with a photo and recommends which corrections to use."""
from __future__ import annotations

import cv2
import numpy as np

from .background import _design, _robust_fit, _tiles, model_background
from .hotpixels import detect_hot_pixels
from .io import AstroImage
from .noise import estimate_sigma, luminance
from .satellites import Trail, detect_trails
from .stars import detect_stars
from .text import count


def _grade(value: float, low: float, high: float) -> str:
    return "low" if value < low else "moderate" if value < high else "high"


def _profile(lum: np.ndarray, axis: int, n: int = 48) -> list[float]:
    """Median sky brightness along one direction (stars are ignored by the median)."""
    step = max(1, max(lum.shape) // 1600)
    small = lum[::step, ::step]
    return [round(float(np.median(b)), 5) for b in np.array_split(small, min(n, small.shape[axis]), axis=axis)]


def _unevenness(lum: np.ndarray) -> float:
    """Patchiness left after a smooth glow is removed: dust shadows, but also real nebulosity."""
    v, x, y = _tiles(lum, 16)
    A = _design(x, y, 2)
    coef, bright = _robust_fit(v, A)
    r = (v - A @ coef)[~bright]
    return float(np.quantile(np.abs(r), 0.9) / max(float(np.median(v)), 0.02)) if r.size else 0.0


def analyse(img: AstroImage, frames: dict[str, int] | None = None, trails: list[Trail] | None = None) -> dict:
    a = img.data
    frames = frames or {}
    lum = luminance(a)
    model = model_background(a)
    # Calibrated linear data has a genuinely dark sky; an ordinary photo's floor stops tiny levels inflating the ratios.
    sky = max(float(model.level.mean()), 0.002 if img.linear else 0.02)
    sigma = estimate_sigma(lum)
    rel_noise = sigma / sky
    hot = detect_hot_pixels(a)
    hot_any = hot.any(2)
    hot_count = int(hot_any.sum())
    trails = detect_trails(a) if trails is None else trails
    stars = detect_stars(lum)
    uneven = _unevenness(lum)
    cast = float((model.level.max() - model.level.min()) / sky) if img.channels == 3 else 0.0
    confident = [t for t in trails if t.status == "confident"]
    vignette = max(0.0, model.vignetting)

    names = ["red", "green", "blue"] if img.channels == 3 else ["mono"]
    top = float(max(np.quantile(a[::4, ::4], 0.9995), 0.02))
    edges = np.linspace(0, min(1.0, top * 1.1), 65)
    histogram = []
    counts = [np.histogram(a[::2, ::2, c], edges)[0] for c in range(img.channels)]
    for i in range(64):
        histogram.append({"level": round(float((edges[i] + edges[i + 1]) / 2), 5),
                          **{n: int(counts[c][i]) for c, n in enumerate(names)}})

    hot_ppm = 1e6 * hot_count / lum.size
    hy, hx = np.nonzero(hot_any)
    pick = np.linspace(0, len(hx) - 1, min(len(hx), 300)).astype(int) if len(hx) else []

    noise_grade = _grade(rel_noise, 0.03, 0.08)
    glow_grade = _grade(model.relative, 0.08, 0.25)
    if glow_grade == "low" and cast > 0.25:
        glow_grade = "moderate"
    result = {
        "image": {
            "width": img.width, "height": img.height, "megapixels": round(img.width * img.height / 1e6, 2),
            "channels": img.channels, "format": img.format, "bit_depth": img.bit_depth,
            "linear": img.linear, "metadata": img.metadata,
        },
        "noise": {
            "sigma": sigma, "relative": rel_noise, "grade": noise_grade,
            "per_channel": [{"channel": n, "sigma": estimate_sigma(a[..., c])} for c, n in enumerate(names)],
        },
        "background": {
            "level": [float(v) for v in model.level], "gradient": model.relative, "grade": glow_grade,
            "colour_cast": cast, "possible_structure_fraction": model.protected_fraction,
            "horizontal": _profile(lum, 1), "vertical": _profile(lum, 0),
        },
        "vignetting": {"corner_darkening": vignette, "grade": _grade(vignette, 0.05, 0.2)},
        "illumination": {"unevenness": uneven, "grade": _grade(uneven, 0.04, 0.12)},
        "hot_pixels": {
            "count": hot_count, "per_million": round(hot_ppm, 2), "grade": _grade(hot_ppm, 5, 100),
            "positions": [[int(hx[i]), int(hy[i])] for i in pick],
        },
        "satellites": {
            "trails": [t.to_dict() for t in trails], "confident": len(confident),
            "uncertain": len(trails) - len(confident),
        },
        "stars": {"count": len(stars)},
        "clipping": {
            "white_percent": round(100 * float((a >= 0.995).all(2).mean()), 4),
            "black_percent": round(100 * float((a <= 0).all(2).mean()), 4),
        },
        "histogram": histogram,
        "channels": names,
        "frames": {k: int(frames.get(k, 0)) for k in ("light", "dark", "flat", "bias")},
    }
    result["recommended"] = recommend(result)
    return result


def recommend(r: dict) -> dict:
    """Turn measurements into settings, with a plain reason for each."""
    noise, bg, frames = r["noise"], r["background"], r["frames"]
    strength = {"low": 0.4, "moderate": 0.65, "high": 0.85}[noise["grade"]]
    glow = bg["grade"] != "low"
    hot = r["hot_pixels"]["count"] > 0
    sats = r["satellites"]
    out = {
        "noise": {
            "enabled": noise["relative"] > 0.01, "strength": strength,
            "reason": f"Noise is {noise['relative'] * 100:.1f}% of the sky level ({noise['grade']}).",
        },
        "background": {
            # A clear colour cast is worth fixing even when the sky is evenly lit.
            "enabled": glow or (r["image"]["channels"] == 3 and bg["colour_cast"] > 0.15), "strength": 1.0, "darken": 0.0 if r["image"]["linear"] else 0.5,
            "neutralise": bg["colour_cast"] > 0.08,
            "reason": f"Sky brightness varies by {bg['gradient'] * 100:.0f}% across the photo"
            + (f", with a {bg['colour_cast'] * 100:.0f}% colour cast." if bg["colour_cast"] > 0.08 else "."),
        },
        "satellites": {
            "enabled": sats["confident"] > 0,
            "reason": (f"{count(sats['confident'], 'clear trail')} found." if sats["confident"] else "No clear trails found.")
            + (f" {count(sats['uncertain'], 'uncertain line')} left for you to check." if sats["uncertain"] else ""),
        },
        "hot_pixels": {
            "enabled": hot, "strength": 0.5,
            "reason": f"{count(r['hot_pixels']['count'], 'isolated bright pixel')} found.",
        },
    }
    for k in ("dark", "flat", "bias"):
        out[k] = {"enabled": frames[k] > 0,
                  "reason": f"{count(frames[k], f'usable {k} frame')} added." if frames[k] else f"No usable {k} frames added."}
    out["stack"] = {"enabled": frames["light"] > 0,
                    "reason": f"{count(frames['light'], 'extra light frame')} added." if frames["light"] else "No extra light frames added."}
    if r["vignetting"]["grade"] != "low" and not frames["flat"]:
        out["background"]["reason"] += " Corners are dark; flat frames would fix that more accurately."
    return out
