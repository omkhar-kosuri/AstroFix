"""A SIMULATED test dataset where the correct answer is known, and a scorer that runs AstroFix on it.

    python -m dataset.benchmark build            # write the cases to dataset/benchmark/
    python -m dataset.benchmark run              # process every case and score it
    python -m dataset.benchmark run --only trail_faint --method starlet

Every case is generated from a fixed seed, so the files are identical on every machine and need not be
committed. Each case folder holds the input in a realistic file format, any calibration frames, the
noise-free truth as `truth.fits`, and `case.json` with the faults that were added and where.

The Hubble case starts from a real NASA/ESA photo. Everything else is computer generated: never present
these files as real observations.
"""
from __future__ import annotations

import argparse
import json
import shutil
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import tifffile
from astropy.io import fits
from PIL import Image

from . import simulate as S

HERE = Path(__file__).resolve().parent
OUT = HERE / "benchmark"
VERSION = 1


@dataclass
class Case:
    name: str
    title: str
    camera_type: str
    fmt: str  # png, jpeg, tiff or fits
    tests: str  # what this case is meant to catch
    make: Callable[[np.random.Generator], dict]
    seed: int


# ---------------------------------------------------------------- scenes

def _scene(r, h=512, w=768, *, stars=None, nebula=True, colour=True, sky=0.08, fwhm=2.4,
           glow=0.0, trails=(), hot=0, read=0.01, shot=0.012, blur=0.0) -> dict:
    """A sky with the listed faults. ``trails`` holds (brightness, width, ends or None) per trail."""
    truth, table = S.clean_sky(h, w, r, stars=stars, nebula=nebula, colour=colour, sky=sky, fwhm=fwhm)
    x = truth.copy()
    if glow:
        x = x + S.glow(x.shape, r, glow)
    lines = []
    for brightness, width, ends in trails:
        x, e = S.add_trail(x, r, brightness, width, ends)
        lines.append({"x1": round(float(e[0][0]), 1), "y1": round(float(e[0][1]), 1),
                      "x2": round(float(e[1][0]), 1), "y2": round(float(e[1][1]), 1),
                      "brightness": brightness, "width": width})
    x = S.add_noise(x, r, read, shot, blur)
    hot_at = np.zeros((0, 3), int)
    if hot:
        x, hot_at = S.add_hot_pixels(x, r, hot)
    return {"light": x, "truth": truth, "stars": table, "trails": lines, "hot": hot_at,
            "faults": {"glow": glow, "read_noise": read, "shot_noise": shot, "blotchy_noise": blur, "hot_pixels": hot}}


def _hubble(r) -> dict:
    from .samples import hubble_truth
    truth = hubble_truth()
    h, w, _ = truth.shape
    x = truth + S.glow(truth.shape, r, 0.18)
    x, _ = S.add_trail(x, r, 0.14, 2.4, ((0, 0.62 * h), (w - 1, 0.30 * h)))
    x = S.add_noise(x, r, 0.03, 0.02)
    x, hot = S.add_hot_pixels(x, r, 400)
    return {"light": x, "truth": truth, "stars": np.zeros((0, 3)), "hot": hot,
            "trails": [{"x1": 0.0, "y1": round(0.62 * h, 1), "x2": float(w - 1), "y2": round(0.30 * h, 1),
                        "brightness": 0.14, "width": 2.4}],
            "faults": {"glow": 0.18, "read_noise": 0.03, "shot_noise": 0.02, "hot_pixels": 400},
            "real": "Hubble Extreme Deep Field, NASA/ESA, as bundled with scikit-image"}


def _session(r) -> dict:
    c = S.camera_set(480, 720, r, darks=5, flats=5, biases=5)
    return {"light": c["light"], "truth": c["truth"], "stars": c["stars"], "hot": c["hot"], "trails": [],
            "frames": {k: c[k] for k in ("dark", "flat", "bias")},
            "faults": {"vignetting": 0.5, "dust_motes": 5, "amp_glow": True, "column_pattern": True,
                       "hot_pixels": len(c["hot"])}}


def _stack(r) -> dict:
    """Five exposures of the same field, shifted a few pixels, for stacking."""
    h, w = 480, 720
    truth, table = S.clean_sky(h, w, r, sky=0.07)
    lights = []
    for i in range(5):
        dx, dy = (0, 0) if i == 0 else r.uniform(-4, 4, 2)
        m = np.float32([[1, 0, dx], [0, 1, dy]])
        shifted = cv2.warpAffine(truth, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        lights.append(S.add_noise(shifted.reshape(h, w, 3), r, 0.02, 0.02))
    return {"light": lights[0], "truth": truth, "stars": table, "hot": np.zeros((0, 3), int), "trails": [],
            "frames": {"light": lights[1:]}, "faults": {"read_noise": 0.02, "shot_noise": 0.02, "extra_lights": 4}}


CASES = [
    Case("control_clean", "Mild noise only, no faults", "dslr", "tiff",
         "Nothing should be invented or removed when there is little to fix", lambda r: _scene(r, read=0.004, shot=0.006), 101),
    Case("empty_sky", "Pure noise, no stars at all", "telescope", "fits",
         "Any star in the result was invented", lambda r: _scene(r, stars=0, nebula=False, colour=False, read=0.02), 102),
    Case("noise_heavy", "Very noisy exposure", "dslr", "png",
         "Noise reduction strength without erasing faint stars", lambda r: _scene(r, read=0.04, shot=0.03), 103),
    Case("phone_city", "Phone photo under strong city glow", "mobile", "jpeg",
         "Glow removal and blotchy JPEG noise", lambda r: _scene(r, glow=0.30, sky=0.10, fwhm=3.0, read=0.016, shot=0.02, blur=0.6), 104),
    Case("trail_bright", "One bright satellite trail", "dslr", "png",
         "Trail found, removed, stars beneath kept", lambda r: _scene(r, trails=[(0.18, 2.5, None)]), 105),
    Case("trail_faint", "One faint trail near the detection limit", "dslr", "tiff",
         "Detection sensitivity: should be found or marked uncertain", lambda r: _scene(r, trails=[(0.035, 2.0, None)], read=0.008), 106),
    Case("trails_crossing", "Three crossing trails", "telescope", "fits",
         "Several trails at once, including where they cross", lambda r: _scene(r, trails=[
             (0.12, 2.2, ((0, 80), (767, 430))), (0.09, 2.0, ((0, 470), (767, 60))), (0.07, 3.0, ((120, 0), (560, 511)))]), 107),
    Case("hot_pixels_many", "1,500 hot pixels", "dslr", "tiff",
         "Hot pixel recall without eating small stars", lambda r: _scene(r, hot=1500, stars=900), 108),
    Case("dense_starfield", "Crowded star field, no nebula", "telescope", "fits",
         "Stars must survive noise reduction in a crowded field", lambda r: _scene(r, stars=2500, nebula=False, read=0.015), 109),
    Case("nebula_large", "Bright nebula filling the frame, plus glow", "dslr", "tiff",
         "Background removal must not dim a real nebula (a known weak spot)", lambda r: _scene(r, glow=0.12, sky=0.06), 110),
    Case("mono_telescope", "Monochrome telescope frame with a trail", "telescope", "fits",
         "Single-channel files through the whole pipeline", lambda r: _scene(r, colour=False, trails=[(0.10, 2.0, None)], hot=200), 111),
    Case("everything", "Glow, two trails, hot pixels and heavy noise", "dslr", "tiff",
         "All corrections together, in the right order", lambda r: _scene(
             r, glow=0.2, trails=[(0.12, 2.4, None), (0.08, 2.0, None)], hot=600, read=0.025, shot=0.02), 112),
    Case("calibration_session", "DSLR session with dark, flat and bias frames", "dslr", "fits",
         "Calibration: vignetting, dust, amp glow, column pattern, hot pixels", _session, 113),
    Case("stack_five", "Five shifted exposures to stack", "telescope", "fits",
         "Alignment and averaging should cut noise by about 2.2 times", _stack, 114),
    Case("hubble_real", "Real Hubble photo with added faults", "telescope", "png",
         "Real sky structure, simulated glow, trail, noise and hot pixels", _hubble, 115),
]


# ---------------------------------------------------------------- writing

def _u8(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def _u16(a):
    return (np.clip(a, 0, 1) * 65535 + 0.5).astype(np.uint16)


def _write(path: Path, a: np.ndarray, fmt: str, kind: str = "Light") -> Path:
    mono = a.shape[2] == 1
    if fmt == "png":
        path = path.with_suffix(".png")
        Image.fromarray(_u8(a[..., 0] if mono else a)).save(path)
    elif fmt == "jpeg":
        path = path.with_suffix(".jpg")
        Image.fromarray(_u8(a[..., 0] if mono else a)).save(path, quality=92)
    elif fmt == "tiff":
        path = path.with_suffix(".tif")
        tifffile.imwrite(path, _u16(a[..., 0] if mono else a), photometric="minisblack" if mono else "rgb")
    elif fmt == "fits":
        path = path.with_suffix(".fits")
        data = _u16(a[..., 0]) if mono else np.moveaxis(_u16(a), -1, 0)
        hdr = fits.Header({"IMAGETYP": kind, "INSTRUME": "AstroFix simulator"})
        hdr["COMMENT"] = "SIMULATED DATA - not a real observation"
        fits.PrimaryHDU(data, hdr).writeto(path, overwrite=True)
    else:
        raise ValueError(fmt)
    return path


def build(out: Path = OUT, only: list[str] | None = None) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    made = []
    for case in CASES:
        if only and case.name not in only:
            continue
        d = out / case.name
        shutil.rmtree(d, ignore_errors=True)
        d.mkdir(parents=True)
        s = case.make(np.random.default_rng(case.seed))
        light = _write(d / "light", s["light"], case.fmt)
        frames = {}
        for kind, arrays in s.get("frames", {}).items():
            frames[kind] = [_write(d / f"{kind}_{i + 1}", a, "fits", kind.capitalize()).name for i, a in enumerate(arrays)]
        hdr = fits.Header({"COMMENT": "Noise-free truth for the AstroFix benchmark. SIMULATED unless case.json says real."})
        fits.PrimaryHDU(np.moveaxis(s["truth"].astype(np.float32), -1, 0), hdr).writeto(d / "truth.fits", overwrite=True)
        info = {
            "name": case.name, "title": case.title, "tests": case.tests, "camera_type": case.camera_type,
            "format": case.fmt, "file": light.name, "frames": frames, "seed": case.seed, "benchmark_version": VERSION,
            "simulated": "real" not in s, "real_source": s.get("real"),
            "width": int(s["light"].shape[1]), "height": int(s["light"].shape[0]), "channels": int(s["light"].shape[2]),
            "faults": s["faults"], "trails": s["trails"],
            "hot_pixels": [[int(v) for v in p] for p in s["hot"]],
            "stars": len(s["stars"]),
        }
        (d / "case.json").write_text(json.dumps(info, indent=1), encoding="utf-8")
        made.append(d)
        print(f"  {case.name:22} {light.name:12} {info['width']}x{info['height']}x{info['channels']}"
              f"  trails {len(s['trails'])}  hot {len(s['hot'])}  frames {sum(len(v) for v in frames.values())}")
    (out / "README.md").write_text(
        "# AstroFix benchmark\n\nGenerated by `python -m dataset.benchmark build`. SIMULATED data, except `hubble_real`, "
        "which adds simulated faults to a real NASA/ESA photo. Do not present these files as real observations.\n",
        encoding="utf-8")
    return made


# ---------------------------------------------------------------- scoring

def _line_match(true: dict, found: dict, tol: float = 8.0) -> bool:
    """Same line if both true end points lie within ``tol`` pixels of the found line and the angle agrees."""
    p, q = np.array([found["x1"], found["y1"]]), np.array([found["x2"], found["y2"]])
    u = (q - p) / max(np.linalg.norm(q - p), 1e-9)
    dist = lambda pt: abs(u[0] * (pt[1] - p[1]) - u[1] * (pt[0] - p[0]))  # distance from the found line
    a1 = np.arctan2(true["y2"] - true["y1"], true["x2"] - true["x1"])
    a2 = np.arctan2(u[1], u[0])
    angle = abs((a1 - a2 + np.pi / 2) % np.pi - np.pi / 2)
    return dist((true["x1"], true["y1"])) < tol and dist((true["x2"], true["y2"])) < tol and angle < np.radians(2)


def score(case_dir: Path, method: str = "dncnn") -> dict:
    from image_processing.analysis import analyse, recommend
    from image_processing.hotpixels import detect_hot_pixels
    from image_processing.integrity import compare_to_reference
    from image_processing.io import load_image
    from image_processing.pipeline import run, settings_from_recommendation

    info = json.loads((case_dir / "case.json").read_text(encoding="utf-8"))
    img = load_image(case_dir / info["file"])
    frames = {k: [load_image(case_dir / f) for f in files] for k, files in info["frames"].items()}
    truth = np.moveaxis(fits.getdata(case_dir / "truth.fits").astype(np.float32), 0, -1)
    if truth.ndim == 2:
        truth = truth[..., None]

    t0 = time.perf_counter()
    report = analyse(img, {k: len(v) for k, v in frames.items()})
    settings = settings_from_recommendation(recommend(report), method)
    result = run(img, settings, frames)
    seconds = time.perf_counter() - t0

    quality = compare_to_reference(img.data, result.image, truth)
    found = [t for t in report["satellites"]["trails"]]
    confident = [t for t in found if t["status"] == "confident"]
    trails_hit = sum(any(_line_match(t, f) for f in confident) for t in info["trails"])
    trails_any = sum(any(_line_match(t, f) for f in found) for t in info["trails"])
    false_trails = sum(not any(_line_match(t, f) for t in info["trails"]) for f in confident)

    hot_true = np.array(info["hot_pixels"], int).reshape(-1, 3)
    hot_found = detect_hot_pixels(img.data)
    if len(hot_true):
        ch = np.minimum(hot_true[:, 2], img.channels - 1)
        hot_recall = float(hot_found[hot_true[:, 1], hot_true[:, 0], ch].mean())
    else:
        hot_recall = None
    flagged = int(hot_found.any(2).sum())

    stars = result.validation["stars"]
    before, after = quality["before"], quality["after"]
    return {
        "case": info["name"], "title": info["title"], "simulated": info["simulated"], "method": method,
        "seconds": round(seconds, 2),
        "psnr_before_db": round(before["psnr_db"], 2), "psnr_after_db": round(after["psnr_db"], 2),
        "psnr_gain_db": round(after["psnr_db"] - before["psnr_db"], 2),
        "ssim_before": round(before["ssim"], 4), "ssim_after": round(after["ssim"], 4),
        "trails_true": len(info["trails"]), "trails_confident_found": trails_hit, "trails_found_any": trails_any,
        "false_confident_trails": false_trails,
        "hot_true": len(hot_true), "hot_recall": None if hot_recall is None else round(hot_recall, 3), "hot_flagged": flagged,
        "stars_new_unexplained": stars["new_unexplained"], "stars_missing_unexplained": stars["missing_unexplained"],
        "stars_matched_percent": stars["matched_percent"], "verdict": result.validation["verdict"],
        "applied": [s["operation"] for s in result.steps if s["status"] == "applied"],
    }


def _table(rows: list[dict]) -> str:
    head = ("| Case | PSNR before → after (dB) | SSIM after | Trails found | False trails | Hot pixel recall "
            "| New stars | Lost stars | Verdict | Seconds |\n|---|---|---|---|---|---|---|---|---|---|\n")
    lines = []
    for r in rows:
        trails = f"{r['trails_confident_found']}/{r['trails_true']}" + (
            f" (+{r['trails_found_any'] - r['trails_confident_found']} uncertain)" if r["trails_found_any"] > r["trails_confident_found"] else "")
        hot = "–" if r["hot_recall"] is None else f"{100 * r['hot_recall']:.0f}%"
        lines.append(f"| {r['case']} | {r['psnr_before_db']} → {r['psnr_after_db']} | {r['ssim_after']} | {trails} | "
                     f"{r['false_confident_trails']} | {hot} | {r['stars_new_unexplained']} | {r['stars_missing_unexplained']} | "
                     f"{r['verdict']} | {r['seconds']} |")
    return head + "\n".join(lines) + "\n"


def run_all(out: Path = OUT, method: str = "dncnn", only: list[str] | None = None) -> list[dict]:
    if not out.exists() or not any(out.glob("*/case.json")):
        print("No benchmark files yet, building them first.")
        build(out)
    rows = []
    for d in sorted(p.parent for p in out.glob("*/case.json")):
        if only and d.name not in only:
            continue
        r = score(d, method)
        rows.append(r)
        print(f"  {r['case']:22} PSNR {r['psnr_before_db']:6.2f} -> {r['psnr_after_db']:6.2f} dB   "
              f"trails {r['trails_confident_found']}/{r['trails_true']}   new {r['stars_new_unexplained']}   "
              f"lost {r['stars_missing_unexplained']}   {r['seconds']} s")
    if not only:
        (out / "results.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
        (out / "results.md").write_text(
            f"# Benchmark results\n\nMethod: `{method}`. SIMULATED data except `hubble_real`. PSNR and SSIM are measured "
            "against the noise-free truth after matching the sky level.\n\n" + _table(rows), encoding="utf-8")
        print(f"\nWrote {out / 'results.md'}")
    return rows


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m dataset.benchmark", description=__doc__.split("\n")[0])
    p.add_argument("action", choices=["build", "run"])
    p.add_argument("--out", type=Path, default=OUT, help="folder for the cases (default dataset/benchmark)")
    p.add_argument("--only", nargs="*", help="case names to include")
    p.add_argument("--method", default="dncnn", choices=["dncnn", "starlet", "nlm", "bilateral"])
    a = p.parse_args(argv)
    if a.action == "build":
        build(a.out, a.only)
    else:
        run_all(a.out, a.method, a.only)


if __name__ == "__main__":
    main()
