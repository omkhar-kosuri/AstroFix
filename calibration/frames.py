"""Calibration frames: checking them, combining them and applying them.

With  L = light, D = dark, B = bias, F = flat  and t = exposure time:

    dark matches exposure   cal = (L - D) / flat
    dark differs, bias given cal = (L - B - (D - B) * tL/tD) / flat
    bias only               cal = (L - B) / flat
    flat                    flat = (F - B) / median(F - B), per colour channel

Missing frames are skipped and reported. Nothing is ever substituted for them.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from image_processing.io import AstroImage
from image_processing.noise import luminance, mad_sigma

KINDS = ("light", "dark", "flat", "bias")
MIN_FLAT = 0.1  # below 10% of the typical flat value, dividing would only amplify noise


@dataclass
class Issue:
    level: str  # "error": the frame cannot be used. "warning": usable, with care.
    message: str

    def to_dict(self) -> dict:
        return {"level": self.level, "message": self.message}


def check_frame(light: AstroImage, frame: AstroImage, kind: str) -> list[Issue]:
    """Compare a calibration frame with the light frame it would be used on."""
    out: list[Issue] = []
    err = lambda m: out.append(Issue("error", m))
    warn = lambda m: out.append(Issue("warning", m))
    lm, fm = light.metadata, frame.metadata

    if (frame.width, frame.height) != (light.width, light.height):
        err(f"Size {frame.width} x {frame.height} does not match the photo ({light.width} x {light.height}).")
    if frame.channels != light.channels:
        err("One file is colour and the other is monochrome.")
    if (frame.format == "RAW") != (light.format == "RAW"):
        err("RAW photos need RAW calibration frames, and other formats need non-RAW ones.")
    if lm.get("camera") and fm.get("camera") and lm["camera"] != fm["camera"]:
        err(f"Taken with a different camera ({fm['camera']}, photo: {lm['camera']}).")
    if lm.get("binning") and fm.get("binning") and lm["binning"] != fm["binning"]:
        err("The binning setting is different.")
    if any(i.level == "error" for i in out):
        return out

    if kind in ("dark", "bias", "light"):
        for key, name in (("iso", "ISO"), ("gain", "gain"), ("offset", "offset")):
            if lm.get(key) is not None and fm.get(key) is not None and lm[key] != fm[key]:
                err(f"The {name} is {fm[key]:g} but the photo used {lm[key]:g}.")
    if kind == "dark":
        te, fe = lm.get("exposure_s"), fm.get("exposure_s")
        if te is None or fe is None:
            warn("Exposure time is not recorded, so it could not be checked. Darks must match the photo's exposure.")
        elif abs(te - fe) > 0.05 * te:
            warn(f"Exposure is {fe:g} s but the photo is {te:g} s. Bias frames are needed to scale it.")
        tt, ft = lm.get("temperature_c"), fm.get("temperature_c")
        if tt is not None and ft is not None and abs(tt - ft) > 3:
            warn(f"Sensor temperature differs by {abs(tt - ft):.1f} °C, so dark current will not match well.")
    if kind in ("dark", "bias"):
        if np.median(frame.data) > np.median(light.data) * 1.02 + 1e-4:
            err(f"This {kind} frame is brighter than the photo, so it was probably not taken with the lens covered.")
    if kind == "bias" and fm.get("exposure_s") and fm["exposure_s"] > 0.1:
        warn("Bias frames should use the shortest exposure the camera allows.")
    if kind == "flat":
        med = float(np.median(frame.data))
        if med < 0.02:
            err("This flat frame is almost black, so it cannot show uneven lighting.")
        elif float((frame.data >= 0.995).mean()) > 0.01:
            err("This flat frame is overexposed. Aim for a brightness near the middle of the range.")
        elif med < 0.1:
            warn("This flat frame is dark, which adds noise. Aim for mid-range brightness.")
        if lm.get("filter") and fm.get("filter") and lm["filter"] != fm["filter"]:
            warn("The flat was taken through a different filter.")
        if lm.get("focal_length_mm") and fm.get("focal_length_mm") and abs(lm["focal_length_mm"] - fm["focal_length_mm"]) > 1:
            warn("The flat was taken at a different focal length, so its shading pattern will not match.")
    if light.format == "JPEG" or (not light.linear and light.bit_depth == 8):
        warn("Phone and JPEG photos are already tone-adjusted, so calibration is approximate. RAW or FITS is better.")
    return out


def combine(frames: list[np.ndarray]) -> np.ndarray:
    """Average frames, ignoring outliers such as cosmic rays. Works in rows to limit memory."""
    if len(frames) == 1:
        return frames[0].copy()
    if len(frames) == 2:
        return (frames[0] + frames[1]) / 2
    out = np.empty_like(frames[0])
    for y in range(0, out.shape[0], 64):
        cube = np.stack([f[y:y + 64] for f in frames])
        med = np.median(cube, 0)
        s = 1.4826 * np.median(np.abs(cube - med), 0) + 1e-6
        good = np.abs(cube - med) <= 3 * s
        out[y:y + 64] = (cube * good).sum(0) / good.sum(0)
    return out


@dataclass
class Calibration:
    data: np.ndarray
    applied: list[str] = field(default_factory=list)
    skipped: list[dict] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    offset: float = 0.0  # constant added after subtraction; take it off to measure the real sky
    formula: str = ""
    hot: np.ndarray | None = None
    invalid_flat_pixels: int = 0


def calibrate(
    light: AstroImage, darks: list[AstroImage], flats: list[AstroImage], biases: list[AstroImage]
) -> Calibration:
    """Apply already-checked calibration frames to a light frame."""
    res = Calibration(light.data.astype(np.float32))
    L = res.data
    B = combine([b.data for b in biases]) if biases else None
    D = combine([d.data for d in darks]) if darks else None
    pedestal = None

    if D is not None:
        te = light.metadata.get("exposure_s")
        exposures = [d.metadata.get("exposure_s") for d in darks]
        te_dark = float(np.median([e for e in exposures if e])) if any(exposures) else None
        matched = te is None or te_dark is None or abs(te - te_dark) <= 0.05 * te
        if matched:
            pedestal = D
            res.applied.append("dark")
            res.formula = "L - D"
            if B is not None:
                res.notes.append("The dark frames already contain the bias signal, so bias was not subtracted twice.")
        elif B is not None:
            k = te / te_dark
            pedestal = B + (D - B) * k
            res.applied += ["dark", "bias"]
            res.formula = f"L - B - (D - B) x {k:.2f}"
            res.notes.append(f"Darks were scaled from {te_dark:g} s to {te:g} s using the bias frames.")
        else:
            res.skipped.append({"kind": "dark", "reason": (
                f"Dark exposure ({te_dark:g} s) does not match the photo ({te:g} s), "
                "and scaling it needs bias frames.")})
        if pedestal is not None:
            # The dark shows which pixels are hot, with no risk of mistaking a star for one.
            hot = np.zeros(D.shape, bool)
            for c in range(D.shape[2]):
                p = D[..., c]
                hot[..., c] = p - cv2.medianBlur(p, 5) > 12 * max(mad_sigma(p), 1e-4)
            res.hot = hot
    if pedestal is None and B is not None:
        pedestal = B
        res.applied.append("bias")
        res.formula = "L - B"
    if pedestal is not None:
        L = L - pedestal

    if flats:
        F = combine([f.data for f in flats])
        if B is not None:
            F = F - B
            if "bias" not in res.applied:
                res.applied.append("bias")
                res.notes.append("Bias was used to correct the flat frames.")
            flat_term = "(F - B) / median(F - B)"
        else:
            flat_term = "F / median(F)"
            res.notes.append("No bias frames, so the flat still includes the sensor's small fixed offset.")
        F = F / np.maximum(np.median(F, axis=(0, 1), keepdims=True), 1e-6)
        bad = ~np.isfinite(F) | (F < MIN_FLAT)
        res.invalid_flat_pixels = int(bad.any(2).sum())
        if res.invalid_flat_pixels:
            res.notes.append(f"{res.invalid_flat_pixels:,} pixels were too dark in the flat and were left uncorrected.")
        L = L / np.where(bad, 1.0, F)
        res.applied.append("flat")
        res.formula = f"({res.formula or 'L'}) / [{flat_term}]"

    if pedestal is not None:
        # Subtraction centres the darkest noise on zero. A small constant keeps it from being cut off.
        low = float(np.quantile(luminance(L)[::4, ::4], 0.001))
        offset = max(0.0, 0.01 - low)
        L = L + offset
        res.offset = offset
        res.notes.append(f"Added a constant {offset:.4f} so no faint signal is clipped at black.")
    res.data = L.astype(np.float32)
    return res
