"""Processing report as JSON or a self-contained HTML page."""
from __future__ import annotations

from html import escape

from dataset.samples import SAMPLES

from ..models import ProcessingJob

NAMES = {
    "dark": "Dark frames", "flat": "Flat frames", "bias": "Bias frames", "stack": "Stacking",
    "hot_pixels": "Hot pixel repair", "satellites": "Satellite trail removal", "background": "Background glow",
    "noise": "Noise reduction", "validation": "Integrity check",
}
STATUS = {"applied": "Done", "skipped": "Skipped", "nothing_found": "Nothing to fix"}
STYLE = """body{font:16px/1.55 system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#171527}
h1{margin-bottom:0}h2{margin-top:34px}table{border-collapse:collapse;width:100%;margin:10px 0}
th,td{text-align:left;vertical-align:top;padding:7px 12px 7px 0;border-bottom:1px solid #dcd9ea}
.verdict{padding:14px 18px;border-radius:8px}.clear{background:#e5f5ee}.review{background:#fdf1dc}
.note{background:#eeebfa;padding:10px 14px;border-radius:8px}code{font-size:14px}"""


def as_dict(job: ProcessingJob) -> dict:
    img, res = job.image, job.result
    return {
        "application": "AstroFix AI", "run_id": job.id, "created_at": job.created_at.isoformat(),
        "image": {
            "name": img.name, "camera_type": img.camera_type, "format": img.format, "width": img.width,
            "height": img.height, "bit_depth": img.bit_depth, "metadata": img.details,
            "sample_note": SAMPLES[img.sample]["description"] if img.sample else None,
        },
        "output": {"width": res.width, "height": res.height}, "seconds": res.seconds,
        "auto_enhance": job.configuration.auto, "settings": job.configuration.settings,
        "steps": res.steps, "trails_removed": res.trails, "validation": res.validation,
    }


def _e(x) -> str:
    return escape(str(x))


def _table(rows, head=()) -> str:
    top = "<tr>" + "".join(f"<th>{_e(h)}</th>" for h in head) + "</tr>" if head else ""
    body = "".join(f"<tr><th>{_e(r[0])}</th>" + "".join(f"<td>{_e(c)}</td>" for c in r[1:]) + "</tr>"
                   for r in rows if r[1] is not None)
    return f"<table>{top}{body}</table>"


def _quality(ref: dict | None) -> str:
    if not ref:
        return "<p>No reference picture was supplied, so PSNR and SSIM quality scores cannot be calculated.</p>"
    b, a = ref["before"], ref["after"]
    db = lambda m: "identical" if m["psnr_db"] is None else f"{m['psnr_db']:.2f}"
    rows = [("PSNR (dB)", db(b), db(a)), ("SSIM", f"{b['ssim']:.4f}", f"{a['ssim']:.4f}"),
            ("MSE", f"{b['mse']:.3e}", f"{a['mse']:.3e}")]
    return _table(rows, ("", "Before", "After")) + f"<p>{_e(ref['note'])}</p>"


def as_html(job: ProcessingJob) -> str:
    d = as_dict(job)
    img, v = d["image"], d["validation"]
    st, px = v["stars"], v["pixels"]
    steps = _table([(NAMES.get(s["operation"], s["operation"]), STATUS.get(s["status"], s["status"]),
                     s["detail"] + (f" Formula: {s['formula']}" if s.get("formula") else ""), f"{s['seconds']:.2f} s")
                    for s in d["steps"]], ("Step", "Status", "Details", "Time"))
    concerns = "<ul>" + "".join(f"<li>{_e(c)}</li>" for c in v["concerns"]) + "</ul>" if v["concerns"] else ""
    sample = f"<p class=note>Sample data: {_e(img['sample_note'])}</p>" if img["sample_note"] else ""
    photo = _table([
        ("Format", f"{img['format']}, {img['bit_depth']}-bit"), ("Original size", f"{img['width']} x {img['height']}"),
        ("Output size", f"{d['output']['width']} x {d['output']['height']}"), ("Processing time", f"{d['seconds']:.1f} s")])
    stars = _table([
        ("Sources in the original", st["original"]),
        ("Still present", f"{st['matched']} ({st['matched_percent']}%)" if st["original"] else 0),
        ("Missing without explanation", st["missing_unexplained"]), ("New without explanation", st["new_unexplained"]),
        ("Typical position shift", None if st["median_shift_px"] is None else f"{st['median_shift_px']} px"),
        ("Hot pixels not counted as stars", st["hot_pixels_excluded"]),
        ("Under a removed trail, not compared", st["on_trail_excluded"])])
    pixels = _table([
        ("Strongly changed", f"{px['heavily_altered_percent']}%"), ("Hot pixels repaired", px["hot_pixels_repaired"]),
        ("Covered by removed trails", f"{px['trail_percent']}%"), ("No recoverable data", px["no_data_pixels"])])
    review = _table([(f"{r['x']:.0f}, {r['y']:.0f}", r["kind"].replace("_", " "), r["detail"]) for r in v["review"][:60]],
                    ("Position (x, y)", "Type", "Why")) if v["review"] else "<p>None.</p>"
    limits = "".join(f"<li>{_e(x)}</li>" for x in v["limits"])
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>AstroFix AI report</title><style>{STYLE}</style></head><body>
<h1>AstroFix AI processing report</h1>
<p>{_e(img['name'])}, {_e(d['created_at'][:16].replace('T', ' '))} UTC</p>{sample}
<div class="verdict {_e(v['verdict'])}"><strong>{_e(v['summary'])}</strong>{concerns}</div>
<h2>Photo</h2>{photo}<h2>What was done</h2>{steps}<h2>Star check</h2>{stars}<h2>Pixels</h2>{pixels}
<h2>Image quality against a reference</h2>{_quality(v.get('reference'))}
<h2>Places to check by eye</h2>{review}<h2>Limits of this check</h2><ul>{limits}</ul></body></html>"""
