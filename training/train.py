"""Train the denoiser.

    python -m training.train --mode simulated          no data needed
    python -m training.train --mode paired             noisy + clean photo pairs
    python -m training.train --mode noisy-only         noisy photos only (Neighbor2Neighbor)

The best checkpoint on the validation set is saved, then scored once on the untouched test set.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from ai_models.inference import WEIGHTS, normalise
from ai_models.networks import build
from dataset.loader import ROOT, augment, find_items, load_planes, split
from dataset.simulate import add_noise, clean_sky
from image_processing.noise import estimate_sigma


def simulated_pool(seeds: range, size: int) -> list[np.ndarray]:
    pool = []
    for s in seeds:
        r = np.random.default_rng(s)
        img, _ = clean_sky(size, size, r, stars=int(size * size / r.uniform(350, 3000)), nebula=r.random() < 0.8,
                           sky=r.uniform(0.02, 0.2), colour=False, fwhm=r.uniform(1.8, 4.2))
        pool.append(img[..., 0])
    return pool


def random_noise(clean: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    # Sensor noise ranges from clean telescope frames to blotchy phone photos.
    blur = float(rng.uniform(0.3, 0.7)) if rng.random() < 0.35 else 0.0
    return add_noise(clean[..., None], rng, read=float(10 ** rng.uniform(-2.7, -1.5)),
                     shot=float(rng.uniform(0, 0.03)), blur=blur)[..., 0]


def patches(noisy: np.ndarray, clean: np.ndarray, rng, n: int, size: int) -> tuple[list, list]:
    """Input in noise units, and the noise to predict in the same units."""
    sigma, centre = max(estimate_sigma(noisy), 1e-6), float(np.median(noisy))
    xs, ys = [], []
    for _ in range(n):
        y, x = rng.integers(0, noisy.shape[0] - size + 1), rng.integers(0, noisy.shape[1] - size + 1)
        a, b = augment(rng, noisy[y:y + size, x:x + size], clean[y:y + size, x:x + size])
        xs.append(normalise(a, centre, sigma))
        ys.append(((a - b) / sigma).astype(np.float32))
    return xs, ys


def to_batches(xs: list, ys: list, batch: int, rng) -> list[tuple[torch.Tensor, torch.Tensor]]:
    order = rng.permutation(len(xs))
    X, Y = np.stack(xs)[order][:, None], np.stack(ys)[order][:, None]
    return [(torch.from_numpy(X[i:i + batch]), torch.from_numpy(Y[i:i + batch])) for i in range(0, len(X), batch)]


def neighbour_pair(z: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """Two half-size images of the same scene with independent noise, from one noisy image."""
    n, c, h, w = z.shape
    cells = F.pixel_unshuffle(z, 2)  # four pixels per 2x2 cell
    pairs = torch.tensor([[0, 1], [0, 2], [1, 3], [2, 3], [1, 0], [2, 0], [3, 1], [3, 2]], device=z.device)
    pick = pairs[torch.randint(8, (n, h // 2, w // 2), device=z.device)].permute(0, 3, 1, 2)
    return cells.gather(1, pick[:, :1]), cells.gather(1, pick[:, 1:])


def noise_free(x: torch.Tensor, noise: torch.Tensor) -> torch.Tensor:
    """Subtract predicted noise in linear units."""
    return 3 * torch.sinh(x) - noise


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--mode", choices=["simulated", "paired", "noisy-only"], default="simulated")
    p.add_argument("--arch", choices=["dncnn", "unet"], default="dncnn")
    p.add_argument("--epochs", type=int, default=30)
    p.add_argument("--batch", type=int, default=16)
    p.add_argument("--patch", type=int, default=64)
    p.add_argument("--images", type=int, default=64, help="simulated training skies")
    p.add_argument("--patches", type=int, default=40, help="patches per image per epoch")
    p.add_argument("--lr", type=float, default=1e-3)
    p.add_argument("--seed", type=int, default=7)
    p.add_argument("--data", type=Path, default=ROOT)
    p.add_argument("--out", type=Path, default=WEIGHTS)
    args = p.parse_args()
    torch.manual_seed(args.seed)
    rng = np.random.default_rng(args.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"

    # ---- data. Simulated sets use separate seed ranges, so no sky is shared between them.
    if args.mode == "simulated":
        train_clean, val_clean = simulated_pool(range(1000, 1000 + args.images), 384), simulated_pool(range(5000, 5012), 384)
        val = [(random_noise(c, np.random.default_rng(i)), c) for i, c in enumerate(val_clean)]
        counts = {"train": len(train_clean), "val": len(val), "test": 12}
    else:
        items = find_items("paired" if args.mode == "paired" else "noisy", args.data)
        if not items:
            raise SystemExit(f"No usable images found in {args.data}. See dataset/README.md for the folder layout.")
        parts = split(items, args.seed)
        counts = {k: len(v) for k, v in parts.items()}
        train_real, val = [load_planes(i) for i in parts["train"]], [load_planes(i) for i in parts["val"]]
    print(f"mode={args.mode} device={device} images={counts}")

    self_supervised = args.mode == "noisy-only"
    options = {"depth": 8, "width": 32} if args.arch == "dncnn" else {"width": 24}
    net = build(args.arch, **options).to(device)
    opt = torch.optim.Adam(net.parameters(), lr=args.lr)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, args.lr / 50)
    vr = np.random.default_rng(99)
    vx, vy = [], []
    for noisy, clean in val:
        a, b = patches(noisy, clean if clean is not None else noisy, vr, 16, args.patch)
        vx += a; vy += b
    val_batches = to_batches(vx, vy, args.batch, vr)

    def loss_fn(x: torch.Tensor, y: torch.Tensor, epoch: int) -> torch.Tensor:
        if not self_supervised:
            return F.smooth_l1_loss(net(x), y)
        g1, g2 = neighbour_pair(x)
        out = noise_free(g1, net(g1))
        target = 3 * torch.sinh(g2)
        # Bright star cores differ between neighbours; the robust loss stops them dominating.
        main_loss = F.smooth_l1_loss(out, target)
        with torch.no_grad():
            full = noise_free(x, net(x))
            f1, f2 = neighbour_pair(full)
        return main_loss + 0.5 * epoch / args.epochs * F.smooth_l1_loss(out - target, f1 - f2)

    best, history, started = float("inf"), [], time.time()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    for epoch in range(1, args.epochs + 1):
        net.train()
        xs, ys = [], []
        source = [(random_noise(c, rng), c) for c in train_clean] if args.mode == "simulated" else train_real
        for noisy, clean in source:
            a, b = patches(noisy, clean if clean is not None else noisy, rng, args.patches, args.patch)
            xs += a; ys += b
        total = 0.0
        batches = to_batches(xs, ys, args.batch, rng)
        for x, y in batches:
            loss = loss_fn(x.to(device), y.to(device), epoch)
            opt.zero_grad(); loss.backward(); opt.step()
            total += loss.item()
        sched.step()
        net.eval()
        with torch.no_grad():
            torch.manual_seed(1)
            v = float(np.mean([loss_fn(x.to(device), y.to(device), 0).item() for x, y in val_batches]))
            torch.manual_seed(args.seed + epoch)
        history.append({"epoch": epoch, "train_loss": round(total / len(batches), 5), "val_loss": round(v, 5)})
        if v < best:
            best = v
            torch.save({"arch": args.arch, "options": options,
                        "state": {k: t.cpu() for k, t in net.state_dict().items()}}, args.out)
        print(f"epoch {epoch:3d}  train {total / len(batches):.4f}  val {v:.4f}  {time.time() - started:.0f}s", flush=True)

    card = {
        "name": f"AstroFix {args.arch.upper() if args.arch == 'unet' else 'DnCNN'}", "architecture": args.arch, "options": options,
        "parameters": sum(t.numel() for t in net.parameters()), "training_data": args.mode,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "images": counts,
        "epochs": args.epochs, "best_val_loss": round(best, 5), "seed": args.seed, "history": history, "metrics": None,
    }
    args.out.with_suffix(".json").write_text(json.dumps(card, indent=1))
    print(f"Saved {args.out}. Now measuring on the test set.")
    from training.evaluate import evaluate
    evaluate(args.mode, args.data, args.out, args.seed)


if __name__ == "__main__":
    main()
