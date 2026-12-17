"""Satellite and aircraft trail detection and removal.

Detection: oriented line filters make faint streaks stand out, a Hough transform proposes
straight lines, and each proposal is then measured on the full-size image. Only long,
continuous, even streaks score as confident. Anything else is reported but left alone
unless the user selects it.

Removal: a trail is light *added on top of* the sky. Its brightness profile is measured
along its length and subtracted, so stars underneath survive. Only fully saturated pixels,
where the camera recorded nothing else, are replaced by the neighbouring sky level.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np
from scipy.ndimage import map_coordinates, median_filter, uniform_filter1d

from .noise import estimate_sigma, luminance, mad_sigma
from .stars import local_background

CONFIDENT = 0.65
POSSIBLE = 0.35
SATURATED = 0.985


@dataclass
class Trail:
    id: int
    x1: float
    y1: float
    x2: float
    y2: float
    width: float
    length: float
    snr: float
    continuity: float
    evenness: float
    confidence: float
    note: str
    bend: np.ndarray = field(default_factory=lambda: np.zeros(3), repr=False)

    @property
    def status(self) -> str:
        return "confident" if self.confidence >= CONFIDENT else "uncertain"

    def to_dict(self) -> dict:
        d = {k: round(float(getattr(self, k)), 3) for k in (
            "x1", "y1", "x2", "y2", "width", "length", "snr", "continuity", "evenness", "confidence")}
        return {"id": self.id, **d, "status": self.status, "note": self.note}


def _oriented_response(flat: np.ndarray, s: float, length: int = 61) -> np.ndarray:
    """Average along a short line at 36 angles and keep the strongest, in units of sigma."""
    clipped = np.clip(flat / s, -3, 4).astype(np.float32)  # no single star can fake a line
    best = np.full(flat.shape, -9, np.float32)
    half = length // 2
    for angle in np.arange(0, 180, 5):
        k = np.zeros((length, length), np.float32)
        dx, dy = np.cos(np.radians(angle)) * half, np.sin(np.radians(angle)) * half
        p, q = (round(half - dx), round(half - dy)), (round(half + dx), round(half + dy))
        cv2.line(k, p, q, 1.0, 1)
        along = cv2.filter2D(clipped, cv2.CV_32F, k / k.sum(), borderType=cv2.BORDER_CONSTANT)
        # Subtract the average just beside the line, so broad glows give no response.
        nx, ny = -np.sin(np.radians(angle)) * 12, np.cos(np.radians(angle)) * 12
        m1, m2 = np.float32([[1, 0, nx], [0, 1, ny]]), np.float32([[1, 0, -nx], [0, 1, -ny]])
        size = flat.shape[::-1]
        side = np.maximum(cv2.warpAffine(along, m1, size, borderMode=cv2.BORDER_REPLICATE),
                          cv2.warpAffine(along, m2, size, borderMode=cv2.BORDER_REPLICATE))
        best = np.maximum(best, along - side)
    return best


def _clip_to_frame(p: np.ndarray, u: np.ndarray, w: int, h: int) -> tuple[float, float]:
    """Parameter range over which the line p + t*u stays inside the image."""
    lo, hi = -1e9, 1e9
    for c, d, size in ((p[0], u[0], w - 1), (p[1], u[1], h - 1)):
        if abs(d) > 1e-9:
            a, b = sorted(((0 - c) / d, (size - c) / d))
            lo, hi = max(lo, a), min(hi, b)
    return lo, hi


def _strip(plane: np.ndarray, p: np.ndarray, u: np.ndarray, t: np.ndarray, s: np.ndarray,
           bend: np.ndarray, span: float) -> np.ndarray:
    """Resample a band of the image so the trail runs straight down the array (t by s)."""
    n = np.array([-u[1], u[0]])
    centre = np.polyval(bend, t / span)
    off = s[None, :] + centre[:, None]
    x = p[0] + t[:, None] * u[0] + off * n[0]
    y = p[1] + t[:, None] * u[1] + off * n[1]
    return cv2.remap(plane.astype(np.float32), x.astype(np.float32), y.astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def _measure(lum: np.ndarray, sigma: float, seg: np.ndarray, reach: int) -> Trail | None:
    """Measure one proposed line on the full-size image and score it."""
    h, w = lum.shape
    a, b = seg[:2].astype(float), seg[2:].astype(float)
    u = (b - a) / np.linalg.norm(b - a)
    lo, hi = _clip_to_frame(a, u, w, h)
    if hi - lo < 40:
        return None
    t = np.arange(lo, hi)
    s = np.arange(-reach, reach + 1, dtype=float)
    span = float(max(w, h))
    bend = np.zeros(3)
    win = int(np.clip(len(t) / 10, 31, 160))
    inner0, inner1 = np.searchsorted(t, [0, np.linalg.norm(b - a)])

    # Follow the ridge and fit a gentle curve, refining the Hough estimate.
    for _ in range(3):
        st = _strip(lum, a, u, t, s, bend, span)
        st = st - np.median(st[:, np.abs(s) > reach * 0.6], axis=1, keepdims=True)
        run = uniform_filter1d(np.clip(st, -4 * sigma, 8 * sigma), win, axis=0)
        run = uniform_filter1d(run, 3, axis=1)
        idx = np.arange(inner0, max(inner1, inner0 + 1), max(1, win // 4))
        idx = idx[idx < len(t)]
        peak, pos = run[idx].max(1), s[run[idx].argmax(1)]
        good = peak > 1.5 * sigma / np.sqrt(win / 3)
        if good.sum() < 3:
            return None
        deg = 2 if good.sum() >= 8 else 1
        tt, pp = t[idx][good] / span, pos[good]
        for _ in range(3):
            fit = np.polyfit(tt, pp, deg)
            keep = np.abs(np.polyval(fit, tt) - pp) < 2.5
            if keep.all() or keep.sum() < deg + 3:
                break
            tt, pp = tt[keep], pp[keep]
        bend = bend + np.pad(fit, (3 - len(fit), 0))

    st = _strip(lum, a, u, t, s, bend, span)
    side_l = np.median(st[:, s < -reach * 0.6], axis=1)
    side_r = np.median(st[:, s > reach * 0.6], axis=1)
    raw = st
    st = st - ((side_l + side_r) / 2)[:, None]

    # Where along the line is the trail actually present?
    core = np.median(st[:, np.abs(s) <= 1], axis=1)
    level = median_filter(core, size=min(win | 1, 61), mode="nearest")
    ref = float(np.median(level[inner0:max(inner1, inner0 + 1)]))
    noise = sigma * 1.25 / np.sqrt(3 * min(win, 61)) + 1e-9
    present = level > max(0.35 * ref, 3 * noise)
    if not present[inner0:max(inner1, inner0 + 1)].any():
        return None
    # Extend both ways from the middle of the segment, tolerating short gaps.
    edge, gap = max(40, win), 0
    mid = int(np.clip((inner0 + inner1) // 2, 0, len(t) - 1))
    start = end = mid
    for i in range(mid, len(t)):
        gap = 0 if present[i] else gap + 1
        if gap > edge:
            break
        if present[i]:
            end = i
    gap = 0
    for i in range(mid, -1, -1):
        gap = 0 if present[i] else gap + 1
        if gap > edge:
            break
        if present[i]:
            start = i
    length = float(t[end] - t[start])
    if length < 40:
        return None

    profile = np.median(st[start:end + 1], axis=0)
    peak = float(profile[np.abs(s) <= 2].max())
    # A trail is a ridge: dark on both sides. A horizon or building edge is a step. Fitting a
    # slope and a jump together stops a smooth glow across the band being mistaken for an edge.
    above = np.abs(s[profile > peak / 2])
    width = float((profile > peak / 2).sum())
    if peak <= 0 or len(above) == 0 or width > 0.4 * reach:
        return None  # too wide for this band; the caller retries with a wider one
    outer = np.abs(s) > max(0.3 * reach, above.max() * 1.6 + 2)
    cross = np.median(raw[start:end + 1], axis=0)[outer]
    fit = np.linalg.lstsq(np.stack([np.ones(outer.sum()), s[outer], s[outer] > 0], 1), cross, rcond=None)[0]
    step = abs(float(fit[2]))
    continuity = float(present[start:end + 1].mean())
    seg_level = level[start:end + 1]
    evenness = float(np.clip(1 - 1.4826 * np.median(np.abs(seg_level - np.median(seg_level)))
                             / max(np.median(seg_level), 1e-9), 0, 1))
    snr = peak / sigma
    reach_edge = (t[start] - lo < 25) + (hi - t[end] < 25)

    diag = float(np.hypot(w, h))
    total_snr = snr * np.sqrt(length * max(width, 1)) / 10
    score = (
        0.36 * np.clip((length / diag - 0.08) / 0.30, 0, 1)
        + 0.24 * np.clip((continuity - 0.5) / 0.4, 0, 1)
        + 0.16 * np.clip((evenness - 0.3) / 0.4, 0, 1)
        + 0.14 * np.clip(total_snr / 2.5, 0, 1)
        + 0.10 * (reach_edge / 2)
    )
    notes = []
    if step > 0.5 * peak:
        score *= 0.4
        notes.append("looks like the edge of an object rather than a streak")
    if evenness < 0.45:
        score *= 0.75
        notes.append("brightness varies along its length, as with star spikes or galaxies")
    if length < 0.15 * diag:
        score *= 0.8
        notes.append("short for a satellite trail")
    if width > 0.02 * diag and width > 12:
        score *= 0.6
        notes.append("wider than a typical trail")
    final = a + (t[[start, end], None] * u + np.polyval(bend, t[[start, end]] / span)[:, None] * np.array([-u[1], u[0]]))
    drift = np.abs(final[1] - final[0])
    if drift.min() < 0.007 * drift.max():  # within 0.4 degrees of a pixel row or column
        # Sensor banding follows pixel rows and columns exactly; a satellite almost never does.
        score = min(score, CONFIDENT - 0.05)
        notes.append("lies exactly along the sensor grid, so it may be sensor banding")
    if snr < 1.0:
        notes.append("very faint")

    n = np.array([-u[1], u[0]])
    ends = [a + t[i] * u + np.polyval(bend, t[i] / span) * n for i in (start, end)]
    note = "; ".join(notes).capitalize() if notes else "Long, continuous and even"
    tr = Trail(0, *ends[0], *ends[1], width, length, snr, continuity, evenness, float(score), note)
    # Store the curve relative to the new end points so that removal can rebuild it.
    tt = np.linspace(t[start], t[end], 50)
    pts = a + tt[:, None] * u + np.polyval(bend, tt / span)[:, None] * n
    u2 = (ends[1] - ends[0]) / np.linalg.norm(ends[1] - ends[0])
    rel = pts - ends[0]
    tr.bend = np.polyfit(rel @ u2 / span, rel @ np.array([-u2[1], u2[0]]), 2)
    return tr


def _same_line(a: Trail, b: Trail) -> bool:
    ua = np.array([a.x2 - a.x1, a.y2 - a.y1]) / max(a.length, 1)
    ub = np.array([b.x2 - b.x1, b.y2 - b.y1]) / max(b.length, 1)
    if abs(ua @ ub) < np.cos(np.radians(3)):
        return False
    mid = np.array([(b.x1 + b.x2) / 2 - a.x1, (b.y1 + b.y2) / 2 - a.y1])
    along = mid @ ua
    return abs(mid @ np.array([-ua[1], ua[0]])) < 6 + 2 * a.width and -0.1 * a.length < along < 1.1 * a.length


def detect_trails(a: np.ndarray, max_trails: int = 12) -> list[Trail]:
    lum = luminance(a).astype(np.float32)
    h, w = lum.shape
    sigma = max(estimate_sigma(lum), 1e-5)
    scale = min(1.0, 1000 / max(h, w))
    small = cv2.resize(lum, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA) if scale < 1 else lum
    flat = cv2.GaussianBlur(small - local_background(small), (0, 0), 0.8)
    length = int(np.clip(min(small.shape) // 6, 21, 61)) | 1
    resp = _oriented_response(flat, max(mad_sigma(flat), 1e-6), length)
    threshold = max(0.55, 6 * mad_sigma(resp) + float(np.median(resp)))
    binary = ((resp > threshold) * 255).astype(np.uint8)
    min_len = 0.12 * max(small.shape)
    lines = cv2.HoughLinesP(binary, 1, np.pi / 360, int(min_len * 0.6), minLineLength=min_len, maxLineGap=12)
    if lines is None:
        return []
    lines = lines.reshape(-1, 4).astype(float)
    lines = lines[np.argsort(-np.hypot(lines[:, 2] - lines[:, 0], lines[:, 3] - lines[:, 1]))][:400]
    reach = int(np.clip(round(14 / scale), 14, 60))
    found: list[Trail] = []
    tried: list[Trail] = []
    for seg in lines:
        seg = seg / scale
        length_px = float(np.hypot(seg[2] - seg[0], seg[3] - seg[1]))
        probe = Trail(0, *seg, 4 / scale, length_px, 0, 0, 0, 0, "")
        if any(_same_line(t, probe) for t in tried):
            continue
        tried.append(probe)
        if len(tried) > 40:
            break
        # Widen the band for thick trails that do not fit in the first one.
        t = next((m for k in (1, 2, 4) if (m := _measure(lum, sigma, seg, reach * k))), None)
        if t and t.confidence >= POSSIBLE and not any(_same_line(f, t) or _same_line(t, f) for f in found):
            found.append(t)
    found.sort(key=lambda t: -t.confidence)
    for i, t in enumerate(found[:max_trails], 1):
        t.id = i
    return found[:max_trails]


def _band_pixels(t: Trail, half: float, shape: tuple[int, int], span: float):
    """Pixels within ``half`` of the trail, with their along/across coordinates."""
    p = np.array([t.x1, t.y1])
    u = np.array([t.x2 - t.x1, t.y2 - t.y1]); u = u / np.linalg.norm(u)
    n = np.array([-u[1], u[0]])
    sag = float(np.abs(np.polyval(t.bend, np.linspace(0, t.length, 20) / span)).max())
    r, e = half + sag + 2, half
    box = np.array([p - u * e + n * r, p - u * e - n * r, p + u * (t.length + e) - n * r, p + u * (t.length + e) + n * r])
    m = np.zeros(shape, np.uint8)
    cv2.fillConvexPoly(m, np.round(box).astype(np.int32), 1)
    y, x = np.nonzero(m)
    d = np.stack([x, y], 1) - p
    along = d @ u
    across = d @ n - np.polyval(t.bend, along / span)
    ok = np.abs(across) <= half
    return y[ok], x[ok], along[ok], across[ok], p, u


def remove_trails(a: np.ndarray, trails: list[Trail], method: str = "subtract"):
    """Return (image, trail mask, mask of pixels with no recoverable data)."""
    out = a.copy()
    h, w, c = a.shape
    span = float(max(h, w))
    mask, lost = np.zeros((h, w), bool), np.zeros((h, w), bool)
    sigma = max(estimate_sigma(luminance(a)), 1e-6)
    for tr in trails:
        reach = int(np.clip(tr.width * 3 + 8, 14, 90))
        s = np.arange(-reach, reach + 1, dtype=float)
        p = np.array([tr.x1, tr.y1])
        u = np.array([tr.x2 - tr.x1, tr.y2 - tr.y1]); u = u / np.linalg.norm(u)
        pad = 12
        t = np.arange(-pad, tr.length + pad)
        lum = luminance(out)
        st = _strip(lum, p, u, t, s, tr.bend, span)
        st = st - np.median(st[:, np.abs(s) > reach - 6], axis=1, keepdims=True)
        prof = np.median(st[pad:-pad], axis=0)
        limit = max(0.02 * prof.max(), 2.5 * sigma * 1.25 / np.sqrt(max(tr.length, 1)))
        wide = np.abs(s[prof > limit])
        wide = wide[wide < reach - 6]
        half = float(np.clip((wide.max() if len(wide) else tr.width) + 1.5, 2, reach - 6))
        y, x, along, across, *_ = _band_pixels(tr, half, (h, w), span)
        if len(y) == 0:
            continue
        mask[y, x] = True
        if method == "inpaint":
            continue
        burnt = (a[y, x] >= SATURATED).all(axis=1)
        window = int(np.clip(tr.length / 6, 21, 81)) | 1
        where = np.stack([along - t[0], across + reach])
        for ch in range(c):
            # Resampling blurs a narrow trail slightly, so what is left over is measured and
            # subtracted again. Three passes bring the remainder below the noise.
            for step in range(3):
                st = _strip(out[..., ch], p, u, t, s, tr.bend, span)
                sky = np.median(st[:, np.abs(s) > reach - 6], axis=1)
                sky = median_filter(sky, size=window, mode="nearest")
                # A running median along the trail ignores stars, which cover only a few steps.
                model = median_filter(st - sky[:, None], size=(window, 1), mode="nearest")
                if step == 0:
                    model = np.maximum(model, 0)
                model = uniform_filter1d(model, 9, axis=0, mode="nearest").astype(np.float32)
                out[y, x, ch] -= map_coordinates(model, where, order=1, mode="nearest")
            out[y[burnt], x[burnt], ch] = np.interp(along[burnt], t, sky)
        lost[y[burnt], x[burnt]] = True
    if method == "inpaint" and mask.any():
        m8 = mask.astype(np.uint8)
        for ch in range(c):
            out[..., ch] = cv2.inpaint(out[..., ch].astype(np.float32), m8, 5, cv2.INPAINT_TELEA)
        lost = mask.copy()
    return out, mask, lost
