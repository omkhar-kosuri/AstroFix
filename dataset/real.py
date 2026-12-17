"""REAL public test files: telescope FITS images and camera RAW photos from openly licensed sources.

    python -m dataset.real download     # fetch into dataset/benchmark/real/ (about 97 MB, ignored by Git)
    python -m dataset.real check        # open, analyse and process each file; writes real_results.md

There is no clean "correct answer" for a real photo, so the check only shows that each file opens,
that the analysis gives sensible numbers and that processing finishes without errors. Accuracy is
measured on the simulated benchmark instead (`python -m dataset.benchmark run`).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
import urllib.request
from pathlib import Path

from .benchmark import OUT

FOLDER = OUT / "real"
PIXLS = "raw.pixls.us, CC0 1.0 (public domain)"
ASTROPY = "Astropy tutorial data (Digitized Sky Survey and a public telescope frame)"

FILES = [
    {"name": "horsehead.fits", "kind": "telescope", "source": ASTROPY, "size": 1650240,
     "url": "http://data.astropy.org/tutorials/FITS-images/HorseHead.fits",
     "sha256": "c4bcc0bccbadf1488e4e361c0d8f04255dc344ff401fd4827139b3354eafe863"},
    {"name": "m13_blue.fits", "kind": "telescope", "source": ASTROPY, "size": 2900160,
     "url": "http://data.astropy.org/tutorials/FITS-images/M13_blue_0001.fits",
     "sha256": "431d16b0563597f5d669c45e7c5dcce7e25d068191f01e10350108d41916bfa8"},
    {"name": "canon_eos_6d.cr2", "kind": "dslr", "source": PIXLS, "size": 23207438,
     "url": "https://raw.pixls.us/data/Canon/EOS%206D/EOS_6D_RAW.CR2",
     "sha256": "360842779d08fe4805b4a2fe4979f06fdc6da982c85c3acb181f25bcf4c9f536"},
    {"name": "canon_eos_600d.cr2", "kind": "dslr", "source": PIXLS, "size": 23715742,
     "url": "https://raw.pixls.us/data/Canon/EOS%20600D/_MG_2587.CR2",
     "sha256": "1b0892df5ba5fa418e945f0519d490aeecaaf7e74860a08b5dc47e3e9976a288"},
    {"name": "nikon_d750.nef", "kind": "dslr", "source": PIXLS, "size": 20095707,
     "url": "https://raw.pixls.us/data/Nikon/D750/lossless_compressed_12_bit.NEF",
     "sha256": "baae8dfc05a81a4a4034831a49ed99d129e797858ad876d31173a46d33b7d3ea"},
    {"name": "sony_a7iii.arw", "kind": "dslr", "source": PIXLS, "size": 25639680,
     "url": "https://raw.pixls.us/data/Sony/ILCE-7M3/_DSC0009.ARW",
     "sha256": "250784580ea527442c09004417bb0eead484f2bf3ee8f9121a776ac65bb50d0f"},
]


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _verify(item: dict, path: Path) -> str | None:
    """Return a problem, or None when the file is the one listed."""
    if path.stat().st_size != item["size"]:
        return f"size is {path.stat().st_size:,} bytes, expected {item['size']:,}"
    if item["sha256"] and _sha256(path) != item["sha256"]:
        return "checksum does not match"
    return None


def download(folder: Path = FOLDER) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for item in FILES:
        path = folder / item["name"]
        if path.exists() and _verify(item, path) is None:
            print(f"  have      {item['name']}")
            continue
        print(f"  download  {item['name']}  ({item['size'] / 1e6:.1f} MB)  from {item['url']}")
        part = path.with_suffix(path.suffix + ".part")
        req = urllib.request.Request(item["url"], headers={"User-Agent": "astrofix-benchmark"})
        with urllib.request.urlopen(req, timeout=120) as r, open(part, "wb") as f:
            while block := r.read(1 << 20):
                f.write(block)
        problem = _verify(item, part)
        if problem:
            part.unlink()
            raise SystemExit(f"{item['name']}: {problem}. The file was deleted.")
        part.replace(path)
        print(f"            sha256 {_sha256(path)}")


def check(folder: Path = FOLDER) -> list[dict]:
    from image_processing.analysis import analyse, recommend
    from image_processing.io import load_image
    from image_processing.pipeline import run, settings_from_recommendation

    rows = []
    for item in FILES:
        path = folder / item["name"]
        row = {"file": item["name"], "kind": item["kind"], "source": item["source"]}
        if not path.exists():
            row["error"] = "not downloaded (run: python -m dataset.real download)"
            rows.append(row); print(f"  {item['name']:20} missing"); continue
        t0 = time.perf_counter()
        try:
            img = load_image(path)
            report = analyse(img)
            result = run(img, settings_from_recommendation(recommend(report), "starlet"))
        except Exception as e:  # report every failure, keep checking the rest
            row["error"] = f"{type(e).__name__}: {e}"
            rows.append(row); print(f"  {item['name']:20} FAILED  {row['error']}"); continue
        h, w = img.data.shape[:2]
        row |= {
            "format": img.format, "width": w, "height": h, "channels": img.channels,
            "trails": report["satellites"]["confident"], "hot_pixels": report["hot_pixels"]["count"],
            "stars_kept_percent": result.validation["stars"]["matched_percent"],
            "verdict": result.validation["verdict"],
            "applied": [s["operation"] for s in result.steps if s["status"] == "applied"],
            "seconds": round(time.perf_counter() - t0, 1),
        }
        rows.append(row)
        print(f"  {item['name']:20} {row['format']:5} {w}x{h}  trails {row['trails']}  hot {row['hot_pixels']}  "
              f"stars kept {row['stars_kept_percent']}%  {row['verdict']}  {row['seconds']} s")
    (folder.parent / "real_results.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    lines = ["| File | Format | Size | Trails | Hot pixels | Stars kept | Verdict | Seconds |", "|---|---|---|---|---|---|---|---|"]
    for r in rows:
        if "error" in r:
            lines.append(f"| {r['file']} | – | – | – | – | – | {r['error']} | – |")
        else:
            lines.append(f"| {r['file']} | {r['format']} | {r['width']}×{r['height']} | {r['trails']} | {r['hot_pixels']} | "
                         f"{r['stars_kept_percent']}% | {r['verdict']} | {r['seconds']} |")
    (folder.parent / "real_results.md").write_text(
        "# Real files\n\nReal photos have no correct answer, so this only checks that each opens and processes.\n\n"
        + "\n".join(lines) + "\n", encoding="utf-8")
    return rows


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m dataset.real", description=__doc__.split("\n")[0])
    p.add_argument("action", choices=["download", "check"])
    p.add_argument("--folder", type=Path, default=FOLDER)
    a = p.parse_args(argv)
    download(a.folder) if a.action == "download" else check(a.folder)


if __name__ == "__main__":
    main()
