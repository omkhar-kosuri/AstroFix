"""Score denoisers on data that was not used for training.

    python -m training.evaluate

Reports PSNR/SSIM where a clean answer exists, and two checks aimed at invented detail:
  * empty sky:  pure noise goes in, and any "star" that comes out was invented
  * injection:  stars of known brightness are added, then we count how many survive
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch

from ai_models.inference import WEIGHTS, predict_plane
from ai_models.networks import build
from dataset.loader import ROOT, find_items, load_planes, split
from dataset.simulate import add_noise, clean_sky
from image_processing.integrity import guard_denoise, similarity
from image_processing.noise import denoise_plane, mad_sigma
from image_processing.stars import Stars, detect_stars, match, matched_filter


def real_sky() -> np.ndarray:
    """NASA/ESA Hubble Deep Field, a real photograph bundled with scikit-image."""
    from skimage import data
    return data.hubble_deep_field().astype(np.float32).mean(2) / 255


def _scores(pairs: list, methods: dict) -> dict:
    out = {}
    for name, fn in methods.items():
        rows = []
        for noisy, clean in pairs:
            res = fn(noisy)
            m = similarity(res[..., None], clean[..., None])
            rows.append((m["psnr_db"], m["ssim"]))
        out[name] = {"psnr_db": round(float(np.mean([r[0] for r in rows])), 2), "ssim": round(float(np.mean([r[1] for r in rows])), 4)}
    return out


def evaluate(mode: str = "simulated", data: Path = ROOT, weights: Path = WEIGHTS, seed: int = 7) -> dict:
    ckpt = torch.load(weights, map_location="cpu", weights_only=True)
    net = build(ckpt["arch"], **ckpt["options"])
    net.load_state_dict(ckpt["state"]); net.eval()

    def guarded(fn):
        return lambda p: guard_denoise(p[..., None], fn(p)[..., None])[0][..., 0]

    methods = {"noisy input": lambda p: p}
    methods |= {m: guarded(lambda p, m=m: denoise_plane(p, m)) for m in ("starlet", "nlm", "bilateral")}
    methods["neural network"] = guarded(lambda p: predict_plane(net, p))
    metrics: dict = {}

    sims = []
    for i, s in enumerate(range(9000, 9012)):
        r = np.random.default_rng(s)
        clean = clean_sky(384, 384, r, stars=int(r.integers(60, 400)), colour=False, fwhm=r.uniform(1.8, 4))[0]
        clean = np.clip(clean, 0, 1)
        sims.append((add_noise(clean, r, read=[0.004, 0.01, 0.025][i % 3], shot=0.01)[..., 0], clean[..., 0]))
    metrics["simulated_test"] = {"images": len(sims), "scores": _scores(sims, methods)}

    if mode == "paired":
        test = [load_planes(i) for i in split(find_items("paired", data), seed)["test"]]
        metrics["real_paired_test"] = {"images": len(test), "scores": _scores(test, methods)}

    hdf = real_sky()
    r = np.random.default_rng(11)
    pairs = [(hdf + r.normal(0, s, hdf.shape).astype(np.float32), hdf) for s in (0.02, 0.04, 0.08)]
    metrics["hubble_added_noise"] = {
        "images": len(pairs), "scores": _scores(pairs, methods),
        "note": "Real Hubble Deep Field photo with noise we added. Never used in training.",
    }

    # Invented detail: featureless noise contains no stars, so anything new is a false source.
    inv = {}
    for name in ("starlet", "nlm", "neural network"):
        new = 0
        for s in range(6):
            blank = 0.1 + np.random.default_rng(100 + s).normal(0, 0.01, (512, 512)).astype(np.float32)
            s0 = mad_sigma(matched_filter(blank))
            known = detect_stars(blank, 3, sigma=s0)
            got = detect_stars(methods[name](blank), 5, sigma=s0)
            new += int((match(got, known)[0] < 0).sum())
        inv[name] = new
    metrics["invented_on_empty_sky"] = {"fields": 6, "pixels": 6 * 512 * 512, "new_sources": inv}

    # Survival of injected stars, by how far they stand above the noise.
    rec = {n: {} for n in ("starlet", "nlm", "neural network")}
    sig, fw = 0.01, 2.6 / 2.355
    yy, xx = np.mgrid[-8:9, -8:9]
    psf = np.exp(-(xx**2 + yy**2) / (2 * fw**2)).astype(np.float32)
    for level in (3, 5, 10):  # peak height in units of pixel noise
        img = np.full((800, 800), 0.1, np.float32)
        gy, gx = np.mgrid[30:780:30, 30:780:30]
        for y, x in zip(gy.ravel(), gx.ravel()):
            img[y - 8:y + 9, x - 8:x + 9] += psf * level * sig
        noisy = img + np.random.default_rng(level).normal(0, sig, img.shape).astype(np.float32)
        s0 = mad_sigma(matched_filter(noisy))
        sky = Stars(gx.ravel().astype(float), gy.ravel().astype(float), np.ones(gx.size), np.ones(gx.size))
        seen = match(sky, detect_stars(noisy, 5, sigma=s0))[0] >= 0
        for n in rec:
            kept = match(sky, detect_stars(methods[n](noisy), 4, sigma=s0))[0] >= 0
            rec[n][f"{level}_sigma"] = round(100 * float(kept[seen].mean()), 1) if seen.any() else None
    metrics["injected_stars_kept_percent"] = rec

    card = weights.with_suffix(".json")
    info = json.loads(card.read_text()) if card.is_file() else {}
    info["metrics"] = metrics
    card.write_text(json.dumps(info, indent=1))
    print(json.dumps(metrics, indent=1))
    return metrics


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--mode", choices=["simulated", "paired", "noisy-only"], default="simulated")
    p.add_argument("--data", type=Path, default=ROOT)
    p.add_argument("--weights", type=Path, default=WEIGHTS)
    a = p.parse_args()
    evaluate(a.mode, a.data, a.weights)
