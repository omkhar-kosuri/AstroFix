"""Process the sample photos and save the before/after pictures and scores used in the
presentation, README and landing page.

    python -m scripts.make_demo
"""
from __future__ import annotations

import json
import shutil
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

from ai_models.inference import denoise_dncnn, model_ready
from dataset.samples import SAMPLES, build
from image_processing.analysis import analyse
from image_processing.integrity import compare_to_reference
from image_processing.io import apply_stretch, load_image, stretch_params, to_uint8
from image_processing.pipeline import run, settings_from_recommendation

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "documentation" / "demo"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    summary = {}
    if model_ready():  # load the network first, so timings measure processing only
        denoise_dncnn(np.random.default_rng(0).normal(0.1, 0.01, (64, 64, 1)).astype(np.float32))
    for name, info in SAMPLES.items():
        with tempfile.TemporaryDirectory() as tmp:
            files = build(name, Path(tmp))
            img = load_image(files["light"])
            frames = {k: [load_image(p) for p in files[k]] for k in ("dark", "flat", "bias")}
            ref = load_image(files["reference"]).data
        report = analyse(img, {k: len(v) for k, v in frames.items()})
        entry = {"sample": info, "analysis": {
            "noise_percent_of_sky": round(report["noise"]["relative"] * 100, 2),
            "sky_variation_percent": round(report["background"]["gradient"] * 100, 1),
            "hot_pixels": report["hot_pixels"]["count"], "trails": report["satellites"]["trails"],
            "stars": report["stars"]["count"]}, "methods": {}}
        for method in ["starlet"] + (["dncnn"] if model_ready() else []):
            res = run(img, settings_from_recommendation(report["recommended"], method), frames)
            q = compare_to_reference(img.data, res.image, ref)
            entry["methods"][method] = {
                "seconds": round(res.seconds, 2), "before": q["before"], "after": q["after"],
                "stars": res.validation["stars"], "noise": res.validation["noise"],
                "guard": res.validation["denoise_guard"], "concerns": res.validation["concerns"],
                "steps": [{k: s[k] for k in ("operation", "status", "detail", "seconds")} for s in res.steps]}
            print(name, method, f"{q['before']['psnr_db']:.2f} -> {q['after']['psnr_db']:.2f} dB",
                  f"SSIM {q['before']['ssim']:.3f} -> {q['after']['ssim']:.3f}", res.validation["stars"])
        before, after, truth = img.data, res.image, ref
        if img.linear:
            # The truth gets the same display curve as the result, shifted to its own sky level.
            p = stretch_params(after)
            shift = float(np.median(truth) - np.median(after))
            truth = apply_stretch(truth, {**p, "black": p["black"] + shift, "white": p["white"] + shift})
            before, after = apply_stretch(before, stretch_params(before)), apply_stretch(after, p)
        for label, a in (("before", before), ("after", after), ("truth", truth)):
            Image.fromarray(to_uint8(a)).save(OUT / f"{name}_{label}.jpg", quality=93, subsampling=0)
        if name == "camera":
            for k in ("dark", "flat", "bias"):
                f = frames[k][0].data
                lo, hi = np.quantile(f, (0.001, 0.998))
                Image.fromarray(to_uint8((f - lo) / (hi - lo))).save(OUT / f"camera_{k}.jpg", quality=90)
        summary[name] = entry
    (OUT / "results.json").write_text(json.dumps(summary, indent=1))
    web = ROOT / "frontend" / "public" / "demo"  # the landing page shows the same files
    web.mkdir(parents=True, exist_ok=True)
    for name in SAMPLES:
        for label in ("before", "after"):
            shutil.copyfile(OUT / f"{name}_{label}.jpg", web / f"{name}_{label}.jpg")
    shutil.copyfile(OUT / "results.json", web / "results.json")


if __name__ == "__main__":
    main()
