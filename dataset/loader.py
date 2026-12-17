"""Finds, splits and serves training images.

Folder layout (see dataset/README.md):
    dataset/raw/paired/noisy/*, dataset/raw/paired/clean/*   same file names in both
    dataset/raw/noisy/*                                      noisy photos only
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from image_processing.io import SUPPORTED, load_image
from image_processing.noise import luminance

ROOT = Path(__file__).parent / "raw"


@dataclass(frozen=True)
class Item:
    noisy: Path
    clean: Path | None
    group: str


def group_of(path: Path, root: Path) -> str:
    """Frames from one session share a group, so they never straddle the train/test split.

    Photos in a sub-folder belong together. Otherwise trailing frame numbers are ignored:
    'orion_001.fits' and 'orion_002.fits' are one group.
    """
    parent = path.parent.relative_to(root)
    if str(parent) != ".":
        return str(parent)
    return re.sub(r"[\s_\-()]*\d+$", "", path.stem).lower() or path.stem.lower()


def find_items(mode: str, root: Path = ROOT) -> list[Item]:
    base = root / "paired" / "noisy" if mode == "paired" else root / "noisy"
    if not base.is_dir():
        return []
    items, seen = [], {}
    for p in sorted(base.rglob("*")):
        if p.suffix.lower() not in SUPPORTED:
            continue
        digest = hashlib.sha256(p.read_bytes()).hexdigest()
        if digest in seen:  # an exact copy could otherwise land in both train and test
            continue
        seen[digest] = p
        clean = None
        if mode == "paired":
            stem = root / "paired" / "clean" / p.relative_to(base)
            matches = [q for q in stem.parent.glob(stem.stem + ".*") if q.suffix.lower() in SUPPORTED] if stem.parent.is_dir() else []
            if not matches:
                continue
            clean = matches[0]
        items.append(Item(p, clean, group_of(p, base)))
    return items


def split(items: list[Item], seed: int = 7, val: float = 0.15, test: float = 0.15) -> dict[str, list[Item]]:
    """Split by group, never by image, to prevent leakage."""
    groups = sorted({i.group for i in items})
    if len(groups) < 3:
        raise ValueError(
            f"Found {len(groups)} separate groups of photos, but at least 3 are needed for independent "
            "training, validation and test sets. Put each target or session in its own sub-folder."
        )
    np.random.default_rng(seed).shuffle(groups)
    n_val, n_test = max(1, round(len(groups) * val)), max(1, round(len(groups) * test))
    part = {g: "test" if i < n_test else "val" if i < n_test + n_val else "train" for i, g in enumerate(groups)}
    out: dict[str, list[Item]] = {"train": [], "val": [], "test": []}
    for i in items:
        out[part[i.group]].append(i)
    return out


def load_planes(item: Item, max_side: int = 2048) -> tuple[np.ndarray, np.ndarray | None]:
    """Brightness planes for an item. Cropped, never resized: resizing would change the noise."""
    noisy = luminance(load_image(item.noisy).data)
    clean = luminance(load_image(item.clean).data) if item.clean else None
    if clean is not None and clean.shape != noisy.shape:
        raise ValueError(f"{item.noisy.name}: the noisy and clean versions have different sizes.")
    h, w = noisy.shape
    y, x = max(0, (h - max_side) // 2), max(0, (w - max_side) // 2)
    crop = np.s_[y:y + max_side, x:x + max_side]
    return noisy[crop], clean[crop] if clean is not None else None


def augment(rng: np.random.Generator, *planes: np.ndarray) -> list[np.ndarray]:
    """Flips and quarter turns only. These are physically valid skies; colour or warp changes are not."""
    k, flip = int(rng.integers(4)), bool(rng.integers(2))
    out = [np.rot90(p, k) for p in planes]
    return [np.ascontiguousarray(p[:, ::-1] if flip else p) for p in out]
