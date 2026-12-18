"""Run AstroFix on the Cosmothon 2026 dataset: real one-shot-colour telescope frames and master calibration frames.

    python -m dataset.organisers unpack <zip> [--per-target 1]   # take a few frames per target from the zip
    python -m dataset.organisers run [--only M13 M51] [--method dncnn]

The data stays in dataset/raw/organisers/ (ignored by Git). `run` calibrates each light with the master dark,
flat and bias, analyses it, applies the recommended corrections, and writes before and after previews plus a
results table to dataset/organisers_results/. Real photos have no clean answer, so the table reports what
was found and the star check, not an accuracy score.
"""
from __future__ import annotations

import argparse
import json
import time
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
DATA = HERE / "raw" / "organisers"
OUT = HERE / "organisers_results"
SKIP = ("cache/", "drizztmp/")  # Siril working files left in the M33 folder


def unpack(zip_path: Path, per_target: int = 1, dest: Path = DATA) -> None:
    """Copy the calibration frames and the first ``per_target`` lights of every target out of the zip."""
    z = zipfile.ZipFile(zip_path)
    taken: dict[str, int] = {}
    for info in sorted(z.infolist(), key=lambda i: i.filename):
        name = info.filename
        if info.is_dir() or any(s in name for s in SKIP) or not name.lower().endswith((".fits", ".fit")):
            continue
        top = name.split("/")[0]
        if top != "Calibration_frames":
            if taken.get(top, 0) >= per_target:
                continue
            taken[top] = taken.get(top, 0) + 1
        target = (dest / name).resolve()
        if dest.resolve() not in target.parents:  # never write outside the data folder
            continue
        if target.exists() and target.stat().st_size == info.file_size:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with z.open(info) as src, open(target, "wb") as f:
            while block := src.read(1 << 22):
                f.write(block)
        print(f"  {name}")


def _preview(a: np.ndarray, path: Path, params: dict | None = None, side: int = 1400) -> dict:
    from image_processing.io import apply_stretch, stretch_params, to_uint8
    import cv2
    params = params or stretch_params(a)
    s = apply_stretch(a, params)
    h, w = s.shape[:2]
    f = side / max(h, w)
    if f < 1:
        s = cv2.resize(s, (round(w * f), round(h * f)), interpolation=cv2.INTER_AREA)
    Image.fromarray(to_uint8(s if s.shape[2] == 3 else s[..., 0])).save(path, quality=90)
    return params


def run(only: list[str] | None = None, method: str = "dncnn", data: Path = DATA, out: Path = OUT) -> list[dict]:
    from calibration.frames import calibrate, check_frame
    from image_processing.io import AstroImage
    from image_processing.analysis import analyse, recommend
    from image_processing.io import load_image
    from image_processing.pipeline import run as process, settings_from_recommendation

    cal = data / "Calibration_frames"
    masters = {k: load_image(cal / f"Master_{k.capitalize()}.fit") for k in ("dark", "flat", "bias") if (cal / f"Master_{k.capitalize()}.fit").exists()}
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for folder in sorted(p for p in data.iterdir() if p.is_dir() and p.name != "Calibration_frames"):
        if only and folder.name not in only:
            continue
        lights = sorted(folder.glob("*.fits")) + sorted(folder.glob("*.fit"))
        if not lights:
            continue
        t0 = time.perf_counter()
        img = load_image(lights[0])
        frames, problems = {}, []
        for kind, m in masters.items():
            issues = check_frame(img, m, kind)
            errors = [i.message for i in issues if i.level == "error"]
            problems += [f"{kind}: {i.message}" for i in issues]
            if not errors:
                frames[kind] = [m]
        # Measure the calibrated photo: before calibration the camera's offset would count as sky.
        cal = calibrate(img, frames.get("dark", []), frames.get("flat", []), frames.get("bias", []))
        measured = AstroImage(cal.data - np.float32(cal.offset), img.format, img.bit_depth, img.linear, img.black, img.white, img.metadata) if cal.applied else img
        report = analyse(measured, {k: len(v) for k, v in frames.items()})
        result = process(img, settings_from_recommendation(recommend(report), method), frames)
        seconds = time.perf_counter() - t0
        stretch = _preview(img.data, out / f"{folder.name}_before.jpg")
        _preview(result.image, out / f"{folder.name}_after.jpg", None)
        stars = result.validation["stars"]
        rows.append({
            "target": folder.name, "file": lights[0].name, "size": f"{img.width}x{img.height}",
            "calibrated": [s["operation"] for s in result.steps if s["status"] == "applied" and s["operation"] in ("dark", "flat", "bias")],
            "applied": [s["operation"] for s in result.steps if s["status"] == "applied"],
            "frame_notes": problems,
            "noise_relative": report.get("noise", {}).get("relative"),
            "trails": report["satellites"]["confident"], "hot_pixels": report["hot_pixels"]["count"],
            "stars_before": stars["original"], "stars_kept_percent": stars["matched_percent"],
            "new_unexplained": stars["new_unexplained"], "missing_unexplained": stars["missing_unexplained"],
            "verdict": result.validation["verdict"], "seconds": round(seconds, 1),
        })
        r = rows[-1]
        print(f"  {r['target']:15} cal {'+'.join(r['calibrated']) or 'none':14} trails {r['trails']}  hot {r['hot_pixels']:5}  "
              f"stars {r['stars_before']:5} kept {r['stars_kept_percent']}%  new {r['new_unexplained']}  lost {r['missing_unexplained']}  "
              f"{r['verdict']}  {r['seconds']} s")
        del stretch
    if not only:
        (out / "results.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
        lines = ["| Target | Calibrated with | Trails | Hot pixels | Stars | Kept | New, unexplained | Lost, unexplained | Verdict | Seconds |",
                 "|---|---|---|---|---|---|---|---|---|---|"]
        lines += [f"| {r['target']} | {', '.join(r['calibrated']) or 'none'} | {r['trails']} | {r['hot_pixels']} | {r['stars_before']} | "
                  f"{r['stars_kept_percent']}% | {r['new_unexplained']} | {r['missing_unexplained']} | {r['verdict']} | {r['seconds']} |" for r in rows]
        (out / "results.md").write_text("# Cosmothon 2026 dataset\n\nOne 60 s exposure per target, ZWO ASI533MC Pro on a GSO 6\" f/5. "
                                        f"Method: `{method}`.\n\n" + "\n".join(lines) + "\n", encoding="utf-8")
    return rows


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m dataset.organisers", description=__doc__.split("\n")[0])
    sub = p.add_subparsers(dest="action", required=True)
    u = sub.add_parser("unpack"); u.add_argument("zip", type=Path); u.add_argument("--per-target", type=int, default=1)
    r = sub.add_parser("run"); r.add_argument("--only", nargs="*"); r.add_argument("--method", default="dncnn", choices=["dncnn", "starlet", "nlm", "bilateral"])
    a = p.parse_args(argv)
    unpack(a.zip, a.per_target) if a.action == "unpack" else run(a.only, a.method)


if __name__ == "__main__":
    main()
