"""Runs the chosen corrections in the scientifically sensible order.

calibration -> stacking -> hot pixels -> satellite trails -> background -> noise -> checks

Calibration comes first because it needs untouched sensor values. Noise reduction comes last
because it changes noise statistics that every earlier step relies on.
"""
from __future__ import annotations

import time
from dataclasses import asdict, dataclass, field
from typing import Callable

import numpy as np

from calibration.frames import calibrate
from calibration.stack import stack_lights

from .background import correct_background, model_background
from .hotpixels import correct_hot_pixels
from .integrity import guard_denoise, validate
from .io import AstroImage
from .noise import METHODS, denoise_classical, estimate_sigma, luminance
from .satellites import detect_trails, remove_trails
from .text import count

Progress = Callable[[float, str], None]


@dataclass
class Settings:
    noise: bool = False
    noise_strength: float = 0.7
    noise_method: str = "starlet"  # starlet, nlm, bilateral or dncnn
    background: bool = False
    background_strength: float = 1.0
    background_darken: float = 0.0
    background_neutralise: bool = True
    satellites: bool = False
    satellite_ids: list[int] | None = None  # None = every confident trail
    satellite_method: str = "subtract"
    hot_pixels: bool = False
    hot_pixel_strength: float = 0.5
    dark: bool = False
    flat: bool = False
    bias: bool = False
    stack: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class Result:
    image: np.ndarray
    steps: list[dict]
    validation: dict
    trail_mask: np.ndarray | None = None
    hot_mask: np.ndarray | None = None
    glow: np.ndarray | None = None
    calibrated: bool = False
    seconds: float = 0.0
    trails: list[dict] = field(default_factory=list)


def settings_from_recommendation(rec: dict, method: str = "starlet") -> Settings:
    return Settings(
        noise=rec["noise"]["enabled"], noise_strength=rec["noise"]["strength"], noise_method=method,
        background=rec["background"]["enabled"], background_strength=rec["background"]["strength"],
        background_darken=rec["background"]["darken"], background_neutralise=rec["background"]["neutralise"],
        satellites=rec["satellites"]["enabled"], hot_pixels=rec["hot_pixels"]["enabled"],
        hot_pixel_strength=rec["hot_pixels"]["strength"], dark=rec["dark"]["enabled"],
        flat=rec["flat"]["enabled"], bias=rec["bias"]["enabled"], stack=rec["stack"]["enabled"],
    )


def run(
    img: AstroImage, settings: Settings, frames: dict[str, list[AstroImage]] | None = None,
    progress: Progress | None = None, trails=None,
) -> Result:
    """Process one image. The input array is never modified."""
    say = progress or (lambda p, m: None)
    frames = frames or {}
    started = time.perf_counter()
    steps: list[dict] = []
    original = img.data
    x = original.astype(np.float32).copy()
    s = settings
    known_hot = None
    hot = trail_mask = lost = glow = None
    guard = None
    calibrated = False
    used_trails: list[dict] = []

    def record(op: str, status: str, detail: str, t0: float, **extra) -> None:
        steps.append({"operation": op, "status": status, "detail": detail,
                      "seconds": round(time.perf_counter() - t0, 3), **extra})
        say(-1, detail)

    if s.dark or s.flat or s.bias:
        say(0.05, "Applying calibration frames")
        t0 = time.perf_counter()
        use = {k: frames.get(k, []) if getattr(s, k) else [] for k in ("dark", "flat", "bias")}
        for k in ("dark", "flat", "bias"):
            if getattr(s, k) and not use[k]:
                record(k, "skipped", f"No usable {k} frames were added, so {k} calibration was not done.", t0)
        if any(use.values()):
            cal = calibrate(img, use["dark"], use["flat"], use["bias"])
            x, known_hot = cal.data, cal.hot
            calibrated = bool(cal.applied)
            for item in cal.skipped:
                record(item["kind"], "skipped", item["reason"], t0)
            for k in cal.applied:
                record(k, "applied", f"{k.capitalize()} calibration used {count(len(use[k]), 'frame')}.", t0,
                       formula=cal.formula, notes=cal.notes)
            for k in ("dark", "flat", "bias"):
                if use[k] and k not in cal.applied and not any(i["kind"] == k for i in cal.skipped):
                    record(k, "skipped", f"{k.capitalize()} frames were not needed: " + " ".join(cal.notes), t0)

    if s.stack:
        t0 = time.perf_counter()
        extra = frames.get("light", [])
        if not extra:
            record("stack", "skipped", "No extra light frames were added, so nothing was stacked.", t0)
        else:
            say(0.2, "Aligning and averaging light frames")
            others = []
            for f in extra:
                if calibrated:
                    c = calibrate(f, *(frames.get(k, []) if getattr(s, k) else [] for k in ("dark", "flat", "bias")))
                    others.append(c.data)
                else:
                    others.append(f.data)
            x, info = stack_lights(x, others)
            msg = f"Averaged {count(info['used'], 'aligned photo')}."
            if info["rejected"]:
                msg += f" {len(info['rejected'])} could not be aligned and were left out."
            record("stack", "applied" if info["used"] > 1 else "skipped", msg, t0)

    if s.hot_pixels:
        say(0.3, "Finding hot pixels")
        t0 = time.perf_counter()
        # Slider 0..1 maps to a cut of 14 down to 5 sigma.
        x, hot = correct_hot_pixels(x, 14 - 9 * float(np.clip(s.hot_pixel_strength, 0, 1)), known_hot)
        n = int(hot.any(2).sum())
        record("hot_pixels", "applied" if n else "nothing_found", f"Repaired {count(n, 'hot pixel')}."
               + (" The dark frames were used to locate them." if known_hot is not None else ""), t0, count=n)

    if s.satellites:
        say(0.4, "Looking for satellite trails")
        t0 = time.perf_counter()
        if s.satellite_ids is None:
            # Search again after calibration, which removes sensor patterns that mimic trails.
            found = detect_trails(x) if calibrated or trails is None else trails
            chosen = [t for t in found if t.status == "confident"]
        else:
            found = trails if trails is not None else detect_trails(original)
            chosen = [t for t in found if t.id in set(s.satellite_ids)]
        if chosen:
            x, trail_mask, lost = remove_trails(x, chosen, s.satellite_method)
            used_trails = [t.to_dict() for t in chosen]
            how = ("The trail's light was subtracted, keeping the stars beneath it."
                   if s.satellite_method == "subtract" else "Trail pixels were filled in from their surroundings.")
            record("satellites", "applied", f"Removed {count(len(chosen), 'trail')}. {how}", t0,
                   count=len(chosen), left_alone=len(found) - len(chosen))
        else:
            left = f" Left {count(len(found), 'line')} alone." if found else ""
            record("satellites", "nothing_found", "No trails were removed." + left, t0, left_alone=len(found))

    if s.background:
        say(0.55, "Modelling the background glow")
        t0 = time.perf_counter()
        x, model, info = correct_background(x, s.background_strength, 2, s.background_neutralise, s.background_darken)
        info["gradient_after"] = model_background(x).amplitude / max(float(model.level.mean()), 1e-5)
        glow = model.surface
        msg = (f"Reduced sky variation from {info['gradient_before'] * 100:.1f}% "
               f"to {info['gradient_after'] * 100:.1f}% of the original sky level.")
        if info["protected_fraction"] > 0.02:
            msg += f" {info['protected_fraction'] * 100:.0f}% of the sky was bright enough to be real structure and was kept out of the model."
        record("background", "applied", msg, t0, **info)

    if s.noise and s.noise_strength > 0:
        say(0.65, "Reducing noise")
        t0 = time.perf_counter()
        method, fallback = s.noise_method, ""
        if method == "dncnn":
            from ai_models.inference import denoise_dncnn, model_ready
            if model_ready():
                y = denoise_dncnn(x, s.noise_strength)
            else:
                method, fallback = "starlet", " The AI model is not installed, so the starlet method was used instead."
        if method in METHODS:
            y = denoise_classical(x, method, s.noise_strength)
        elif method != "dncnn":
            raise ValueError("Unknown noise reduction method.")
        before = estimate_sigma(luminance(x))
        x, guard = guard_denoise(x, y)
        after = estimate_sigma(luminance(x))
        record("noise", "applied", f"Pixel noise reduced by {100 * (1 - after / max(before, 1e-9)):.0f}% "
               f"({'DnCNN neural network' if method == 'dncnn' else method}).{fallback}", t0, method=method, guard=guard)

    say(0.85, "Checking stars and changes against the original")
    t0 = time.perf_counter()
    report = validate(original, x, hot, trail_mask, lost, guard, calibrated)
    record("validation", "applied", report["summary"], t0)
    return Result(x, steps, report, trail_mask, hot, glow, calibrated, time.perf_counter() - started, used_trails)
