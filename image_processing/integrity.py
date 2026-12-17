"""Image integrity: making sure processing removes faults without inventing anything.

``guard_denoise`` acts *during* processing and puts back anything a denoiser should not
have touched. ``validate`` runs *after* processing and reports what changed.

None of this proves a picture is scientifically correct. It can show that no unexplained
sources appeared or disappeared relative to the original, within the detection limits.
"""
from __future__ import annotations

import cv2
import numpy as np
from skimage.metrics import structural_similarity

from .io import ImageError
from .noise import estimate_sigma, luminance, mad_sigma
from .stars import Stars, detect_stars, match, matched_filter
from .text import count

MAX_CHANGE_SIGMA = 3.0
NEW_SOURCE_SIGMA = 5.0     # a source must reach this in the output to count
KNOWN_SOURCE_SIGMA = 3.0   # and be below this in the original to count as new
MAX_LISTED = 40


def _patches(shape: tuple[int, int], xs, ys, radius: int = 4) -> np.ndarray:
    """Soft-edged discs (0..1) around the given positions."""
    m = np.zeros(shape, np.float32)
    for x, y in zip(xs, ys):
        cv2.circle(m, (int(round(float(x))), int(round(float(y)))), radius, 1.0, -1)
    return np.clip(cv2.GaussianBlur(m, (0, 0), 1.2) * 1.15, 0, 1)


def guard_denoise(before: np.ndarray, after: np.ndarray) -> tuple[np.ndarray, dict]:
    """Limit what a denoiser may do.

    1. No pixel may move further than 3 sigma of the measured noise.
    2. Any source that is new, or lost most of its light, is restored from the input.
    """
    lum0 = luminance(before)
    out = after.copy()
    limited = 0.0
    for c in range(before.shape[2]):
        cap = MAX_CHANGE_SIGMA * max(estimate_sigma(before[..., c]), 1e-6)
        d = after[..., c] - before[..., c]
        limited += float((np.abs(d) > cap).mean()) / before.shape[2]
        out[..., c] = before[..., c] + np.clip(d, -cap, cap)
    s0 = max(mad_sigma(matched_filter(lum0)), 1e-7)
    known = detect_stars(lum0, KNOWN_SOURCE_SIGMA, sigma=s0)
    new_total = faded_total = 0
    for _ in range(3):
        lum1 = luminance(out)
        now = detect_stars(lum1, NEW_SOURCE_SIGMA, sigma=s0)
        idx, _ = match(now, known)
        new = now.take(idx < 0)
        m1 = matched_filter(lum1)
        sure = known.take(known.snr >= NEW_SOURCE_SIGMA)
        if len(sure):
            yi, xi = np.round(sure.y).astype(int), np.round(sure.x).astype(int)
            faded = sure.take(m1[yi, xi] < 0.7 * sure.flux)
        else:
            faded = sure
        if len(new) + len(faded) == 0:
            break
        new_total += len(new)
        faded_total += len(faded)
        back = _patches(lum0.shape, np.r_[new.x, faded.x], np.r_[new.y, faded.y])[..., None]
        out = out * (1 - back) + before * back
    return out.astype(np.float32), {
        "pixels_limited_fraction": limited,
        "new_sources_reverted": int(new_total),
        "stars_restored": int(faded_total),
    }


def _in_mask(mask: np.ndarray | None, s: Stars, grow: int) -> np.ndarray:
    if mask is None or len(s) == 0 or not mask.any():
        return np.zeros(len(s), bool)
    m = mask if mask.ndim == 2 else mask.any(2)
    if grow:
        m = cv2.dilate(m.astype(np.uint8), np.ones((2 * grow + 1, 2 * grow + 1), np.uint8)) > 0
    y = np.clip(np.round(s.y).astype(int), 0, m.shape[0] - 1)
    x = np.clip(np.round(s.x).astype(int), 0, m.shape[1] - 1)
    return m[y, x]


def alteration_map(original: np.ndarray, output: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(signed difference without the smooth glow change, local change in units of noise)."""
    a, b = luminance(original), luminance(output)
    d = (b - a).astype(np.float32)
    f = max(1, min(d.shape) // 128)
    small = cv2.resize(d, (max(8, d.shape[1] // f), max(8, d.shape[0] // f)), interpolation=cv2.INTER_AREA)
    small = cv2.medianBlur(cv2.medianBlur(small, 5), 5)
    smooth = cv2.resize(cv2.GaussianBlur(small, (0, 0), 3), d.shape[::-1], interpolation=cv2.INTER_CUBIC)
    local = d - smooth
    sigma = max(estimate_sigma(a), 1e-5)
    return d, cv2.GaussianBlur(np.abs(local), (0, 0), 2.0) / sigma


def similarity(a: np.ndarray, b: np.ndarray) -> dict:
    a, b = np.clip(a, 0, 1), np.clip(b, 0, 1)
    mse = float(np.mean((a.astype(np.float64) - b) ** 2))
    la, lb = luminance(a), luminance(b)
    # SSIM is memory-hungry: measure at up to ~4 MP.
    f = max(1, int(np.ceil(max(la.shape) / 2400)))
    if f > 1:
        size = (la.shape[1] // f, la.shape[0] // f)
        la, lb = (cv2.resize(p, size, interpolation=cv2.INTER_AREA) for p in (la, lb))
    return {
        "mse": mse,
        "psnr_db": None if mse == 0 else float(10 * np.log10(1 / mse)),
        "ssim": float(structural_similarity(la, lb, data_range=1.0)),
    }


def compare_to_reference(original: np.ndarray, output: np.ndarray, reference: np.ndarray) -> dict:
    """Image quality against a trusted clean picture of the same field.

    The sky level is matched first (one offset per channel), so the score reflects noise, glow
    and trails rather than a different overall brightness.
    """
    if reference.shape[:2] != output.shape[:2]:
        raise ImageError(
            f"The reference is {reference.shape[1]} x {reference.shape[0]} but this picture is "
            f"{output.shape[1]} x {output.shape[0]}. They must match exactly."
        )
    if reference.shape[2] != output.shape[2]:
        reference = np.repeat(luminance(reference)[..., None], output.shape[2], 2)

    def aligned(img):
        # Match the sky level only. Matching contrast too would flatter a noisy image.
        return img + (np.median(reference, (0, 1)) - np.median(img, (0, 1))).astype(np.float32)

    return {
        "before": similarity(aligned(original), reference),
        "after": similarity(aligned(output), reference),
        "note": "Measured against the reference you supplied, after matching the overall sky level.",
    }


def validate(
    original: np.ndarray, output: np.ndarray, hot: np.ndarray | None = None,
    trail: np.ndarray | None = None, lost: np.ndarray | None = None, denoise: dict | None = None,
    calibrated: bool = False,
) -> dict:
    """Compare input and output, explain every source that changed, and list what to check."""
    lum0, lum1 = luminance(original), luminance(output)
    s0 = max(mad_sigma(matched_filter(lum0)), 1e-7)
    before = detect_stars(lum0, NEW_SOURCE_SIGMA, sigma=s0)
    before_deep = detect_stars(lum0, KNOWN_SOURCE_SIGMA, sigma=s0)
    after = detect_stars(lum1, NEW_SOURCE_SIGMA, sigma=s0)
    after_deep = detect_stars(lum1, KNOWN_SOURCE_SIGMA, sigma=s0)

    # A hot pixel looks like a source to the detector, so it is not counted as a star.
    was_hot = _in_mask(hot, before, 1)
    # Bumps along a bright trail also look like sources, so they are counted separately.
    was_trail = _in_mask(trail, before, 0) & ~was_hot
    stars = before.take(~was_hot & ~was_trail)
    to_after, dist = match(stars, after_deep)
    missing = stars.take(to_after < 0)
    back, _ = match(after, before_deep)
    appeared = after.take(back < 0)

    kept = to_after >= 0
    shifts = dist[kept]
    bright = kept & (stars.snr > 15)
    ratio = (after_deep.flux[to_after[bright]] / stars.flux[bright]) if bright.any() else np.array([])

    review = []

    def list_up(s: Stars, kind: str, explain: str, on_trail: np.ndarray) -> int:
        order = np.argsort(-s.snr)
        for i in order[:MAX_LISTED]:
            review.append({
                "kind": kind + ("_on_trail" if on_trail[i] else ""),
                "x": round(float(s.x[i]), 1), "y": round(float(s.y[i]), 1), "radius": 8,
                "detail": "Sits where a trail was removed." if on_trail[i] else explain,
            })
        return int((~on_trail).sum())

    unexplained_missing = list_up(missing, "missing", "Detected in the original but not in the result.",
                                  _in_mask(trail, missing, 3))
    unexplained_new = list_up(appeared, "new", "Detected in the result but not in the original.",
                              _in_mask(trail, appeared, 3) | _in_mask(hot, appeared, 2))

    _, change = alteration_map(original, output)
    heavy = change > 4.0
    num, labels, stats, _ = cv2.connectedComponentsWithStats(
        cv2.dilate(heavy.astype(np.uint8), np.ones((9, 9), np.uint8)))
    regions = []
    hot2 = hot.any(2) if hot is not None else None
    for i in sorted(range(1, num), key=lambda i: -stats[i, cv2.CC_STAT_AREA])[:12]:
        x, y, w, h, area = (int(v) for v in stats[i])
        part = labels[y:y + h, x:x + w] == i
        cause = "other"
        if trail is not None and (trail[y:y + h, x:x + w] & part).any():
            cause = "trail removal"
        elif hot2 is not None and (hot2[y:y + h, x:x + w] & part).any():
            cause = "hot pixel repair"
        elif calibrated:
            cause = "calibration"
        regions.append({"x": x, "y": y, "width": w, "height": h, "area": area, "cause": cause})

    lost_px = int(lost.sum()) if lost is not None else 0
    concerns = []
    if unexplained_new:
        concerns.append(f"{count(unexplained_new, 'source')} in the result not detected in the original.")
    if unexplained_missing:
        concerns.append(f"{count(unexplained_missing, 'star')} from the original not detected in the result.")
    if len(shifts) and float(np.median(shifts)) > 0.5:
        concerns.append("Stars have shifted by more than half a pixel.")
    if len(ratio) and not 0.8 < float(np.median(ratio)) < 1.25 and not calibrated:
        concerns.append("Star brightness changed by more than 20%.")
    if lost_px:
        concerns.append(f"{lost_px:,} pixels had no recoverable data and now show the surrounding sky level.")
    on_trail = [r for r in review if r["kind"].endswith("_on_trail")]
    if on_trail:
        concerns.append(f"{count(len(on_trail), 'source')} on or beside a removed trail to check.")

    n = len(stars)
    return {
        "verdict": "review" if concerns else "clear",
        "summary": "Some changes need a person to check them." if concerns
        else "No unexplained changes were found at this detection limit.",
        "concerns": concerns,
        "stars": {
            "original": n,
            "result": int(kept.sum()) + len(appeared),
            "matched": int(kept.sum()),
            "matched_percent": round(100 * float(kept.mean()), 2) if n else None,
            "missing": len(missing),
            "missing_unexplained": unexplained_missing,
            "new": len(appeared),
            "new_unexplained": unexplained_new,
            "hot_pixels_excluded": int(was_hot.sum()),
            "on_trail_excluded": int(was_trail.sum()),
            "median_shift_px": round(float(np.median(shifts)), 3) if len(shifts) else None,
            "p95_shift_px": round(float(np.quantile(shifts, 0.95)), 3) if len(shifts) else None,
            "median_brightness_ratio": round(float(np.median(ratio)), 3) if len(ratio) else None,
        },
        "pixels": {
            "heavily_altered_percent": round(100 * float(heavy.mean()), 3),
            "hot_pixels_repaired": int(hot.any(2).sum()) if hot is not None else 0,
            "trail_percent": round(100 * float(trail.mean()), 3) if trail is not None else 0.0,
            "no_data_pixels": lost_px,
        },
        "denoise_guard": denoise,
        "noise": {"before": estimate_sigma(lum0), "after": estimate_sigma(lum1)},
        "similarity_to_original": similarity(original, output),
        "reference": None,
        "review": review,
        "regions": regions,
        "limits": [
            f"Sources fainter than about {NEW_SOURCE_SIGMA:.0f}x the noise are below the detection limit and are not checked.",
            "Anything under a removed trail cannot be compared reliably, so it is excluded from the star match.",
            "Similarity to the original measures how much changed, not how good or correct the result is.",
            "This is an automatic consistency check. It is not proof of scientific accuracy.",
        ],
    }
