"""Reading and writing night-sky images.

Everything inside AstroFix works on ``float32`` arrays shaped (height, width, channels)
where channels is 1 or 3 (RGB). Values are scaled so the file's full range maps to 0..1.
The scale is remembered so FITS output can be written back in the original units.
"""
from __future__ import annotations

import io
import math
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np
import tifffile
from astropy.io import fits
from PIL import ExifTags, Image, ImageOps

JPEG = {".jpg", ".jpeg"}
PNG = {".png"}
TIFF = {".tif", ".tiff"}
FITS = {".fits", ".fit", ".fts"}
RAW = {".cr2", ".cr3", ".nef", ".arw", ".dng", ".orf", ".rw2", ".raf", ".pef", ".srw"}
SUPPORTED = JPEG | PNG | TIFF | FITS | RAW
DEFAULT_MAX_PIXELS = 60_000_000


class ImageError(ValueError):
    """A problem with the user's file. The message is safe to show to the user."""


@dataclass
class AstroImage:
    data: np.ndarray
    format: str
    bit_depth: int
    linear: bool  # True when pixel values are still proportional to light
    black: float = 0.0
    white: float = 1.0
    metadata: dict = field(default_factory=dict)
    exif: bytes | None = None
    icc: bytes | None = None
    fits_header: fits.Header | None = None

    @property
    def height(self) -> int:
        return self.data.shape[0]

    @property
    def width(self) -> int:
        return self.data.shape[1]

    @property
    def channels(self) -> int:
        return self.data.shape[2]


def sniff(head: bytes, suffix: str) -> str:
    """Identify the format from the file's own bytes; the extension alone is not trusted."""
    suffix = suffix.lower()
    if suffix not in SUPPORTED:
        raise ImageError(
            f"'{suffix or 'no extension'}' files are not supported. "
            "Use JPEG, PNG, TIFF, FITS or a camera RAW file."
        )
    if suffix in RAW:
        # Most RAW formats are TIFF containers; the rest have their own signatures.
        magics = (b"II*\0", b"MM\0*", b"IIRO", b"IIRS", b"IIU\0", b"FUJIFILM")
        if not head.startswith(magics) and head[4:8] != b"ftyp":
            raise ImageError("This file does not look like a camera RAW file.")
        return "RAW"
    actual = None
    if head.startswith(b"\xff\xd8\xff"):
        actual = "JPEG"
    elif head.startswith(b"\x89PNG\r\n\x1a\n"):
        actual = "PNG"
    elif head[:4] in (b"II*\0", b"MM\0*", b"II+\0", b"MM\0+"):
        actual = "TIFF"
    elif head.startswith(b"SIMPLE  ="):
        actual = "FITS"
    if actual is None:
        raise ImageError("The file's contents do not match any supported image format.")
    expected = {"JPEG": JPEG, "PNG": PNG, "TIFF": TIFF, "FITS": FITS}[actual]
    if suffix not in expected:
        raise ImageError(f"This file is named '{suffix}' but actually contains {actual} data.")
    return actual


def _check_size(width: int, height: int, max_pixels: int) -> None:
    if width < 32 or height < 32:
        raise ImageError("The image is too small. It needs to be at least 32 x 32 pixels.")
    if width * height > max_pixels:
        raise ImageError(
            f"The image is {width} x {height} ({width * height / 1e6:.0f} MP). "
            f"The limit is {max_pixels / 1e6:.0f} MP."
        )


def _as_hwc(a: np.ndarray) -> np.ndarray:
    if a.ndim == 2:
        a = a[..., None]
    if a.ndim != 3:
        raise ImageError("Only single images are supported, not image stacks or data cubes.")
    if a.shape[2] == 2:
        a = a[..., :1]
    elif a.shape[2] >= 4:
        a = a[..., :3]
    return a


def _range_of(a: np.ndarray) -> tuple[float, float, int]:
    if a.dtype == np.uint8:
        return 0.0, 255.0, 8
    if a.dtype == np.uint16:
        return 0.0, 65535.0, 16
    lo, hi = float(min(0.0, a.min())), float(a.max())
    if 0 <= lo and hi <= 1.0:
        hi = 1.0
    if hi <= lo:
        hi = lo + 1.0
    return lo, hi, int(a.dtype.itemsize * 8)


def _number(value) -> float | None:
    try:
        v = float(value)
        return v if math.isfinite(v) else None
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _exif_metadata(exif: Image.Exif) -> dict:
    merged = dict(exif)
    try:
        merged.update(exif.get_ifd(ExifTags.IFD.Exif))
    except Exception:  # damaged EXIF must never block opening the picture
        pass
    t = ExifTags.Base
    iso = merged.get(t.ISOSpeedRatings.value)
    if isinstance(iso, (tuple, list)):
        iso = iso[0] if iso else None
    camera = " ".join(
        str(merged[k]).strip("\0 ") for k in (t.Make.value, t.Model.value) if merged.get(k)
    )
    captured = merged.get(t.DateTimeOriginal.value)
    out = {
        "exposure_s": _number(merged.get(t.ExposureTime.value)),
        "iso": _number(iso),
        "camera": camera or None,
        "focal_length_mm": _number(merged.get(t.FocalLength.value)),
        "f_number": _number(merged.get(t.FNumber.value)),
        "captured_at": str(captured) if captured else None,
    }
    return {k: v for k, v in out.items() if v is not None}


def _fits_metadata(h: fits.Header) -> dict:
    def first(*keys):
        return next((h[k] for k in keys if h.get(k) not in (None, "")), None)

    out = {
        "exposure_s": _number(first("EXPTIME", "EXPOSURE")),
        "iso": _number(first("ISOSPEED", "ISO")),
        "gain": _number(first("GAIN")),
        "offset": _number(first("OFFSET", "BLKLEVEL")),
        "temperature_c": _number(first("CCD-TEMP", "CCD_TEMP", "SENSTEMP")),
        "camera": first("INSTRUME", "CAMERA"),
        "filter": first("FILTER"),
        "binning": _number(first("XBINNING")),
        "frame_type": first("IMAGETYP", "FRAME"),
        "captured_at": first("DATE-OBS"),
    }
    return {k: v if isinstance(v, float) else str(v) for k, v in out.items() if v is not None}


def _load_pillow(path: Path, fmt: str, max_pixels: int) -> AstroImage:
    with Image.open(path) as im:
        _check_size(*im.size, max_pixels)
        exif = im.getexif()
        meta = _exif_metadata(exif)
        icc = im.info.get("icc_profile")
        deep_png = False
        if fmt == "PNG":
            # Pillow silently reduces 16-bit RGB PNGs to 8 bits, so read the depth ourselves.
            with open(path, "rb") as f:
                deep_png = f.read(26)[24] == 16
        if deep_png:
            raw = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_UNCHANGED)
            if raw is None:
                raise ImageError("The PNG file is damaged and could not be decoded.")
            a = raw if raw.ndim == 2 else raw[..., 2::-1]
        else:
            im = ImageOps.exif_transpose(im)
            a = np.asarray(im.convert("L" if im.mode in ("L", "1", "LA") else "RGB"))
        if ExifTags.Base.Orientation.value in exif:
            exif[ExifTags.Base.Orientation.value] = 1  # pixels are already upright
        exif_bytes = exif.tobytes() if len(exif) else None
    a = _as_hwc(a)
    lo, hi, bits = _range_of(a)
    data = (a.astype(np.float32) - lo) / (hi - lo)
    return AstroImage(data, fmt, bits, False, lo, hi, meta, exif_bytes, icc)


def _load_tiff(path: Path, max_pixels: int) -> AstroImage:
    with tifffile.TiffFile(path) as tf:
        page = tf.pages[0]
        _check_size(page.imagewidth, page.imagelength, max_pixels)
        a = page.asarray()
        if page.planarconfig == 2 and a.ndim == 3:
            a = np.moveaxis(a, 0, -1)
        if page.photometric == 3 and page.colormap is not None:
            a = np.moveaxis(page.colormap[:, a], 0, -1)
        icc_tag = page.tags.get("InterColorProfile")
        icc = bytes(icc_tag.value) if icc_tag else None
    try:
        with Image.open(path) as im:
            meta = _exif_metadata(im.getexif())
    except Exception:  # Pillow cannot open every scientific TIFF
        meta = {}
    a = _as_hwc(a)
    if a.dtype.kind not in "uif":
        raise ImageError("This TIFF stores an unsupported kind of pixel data.")
    if a.dtype.kind == "f":
        a = np.nan_to_num(a, nan=0.0, posinf=0.0, neginf=0.0)
    lo, hi, bits = _range_of(a)
    data = ((a.astype(np.float64) - lo) / (hi - lo)).astype(np.float32)
    # Deep TIFFs may be linear or already stretched. A very dark median means linear.
    linear = bits > 8 and float(np.median(data)) < 0.06
    return AstroImage(data, "TIFF", bits, linear, lo, hi, meta, icc=icc)


_PATTERNS = ("RGGB", "BGGR", "GRBG", "GBRG")
_GREEN = np.array([[0, 1, 0], [1, 4, 1], [0, 1, 0]], np.float32) / 4
_RED_BLUE = np.array([[1, 2, 1], [2, 4, 2], [1, 2, 1]], np.float32) / 4


def _bayer_pattern(header: fits.Header) -> str | None:
    """The colour filter layout of a one-shot-colour camera, shifted by XBAYROFF/YBAYROFF if present."""
    p = str(header.get("BAYERPAT", "")).strip().upper()
    if p not in _PATTERNS:
        return None
    if int(header.get("XBAYROFF", 0) or 0) % 2:
        p = p[1] + p[0] + p[3] + p[2]
    if int(header.get("YBAYROFF", 0) or 0) % 2:
        p = p[2:] + p[:2]
    return p


def demosaic(mosaic: np.ndarray, pattern: str) -> np.ndarray:
    """Turn a raw colour-camera mosaic (H, W) into RGB (H, W, 3) by bilinear interpolation.

    Done in floating point and linear throughout: subtracting bias and dark frames gives the same
    result before or after this step, and the light stays proportional to the signal.
    """
    m = mosaic.astype(np.float32)
    out = np.empty((*m.shape, 3), np.float32)
    for c, colour in enumerate("RGB"):
        mask = np.zeros(m.shape, np.float32)
        for k, ch in enumerate(pattern):
            if ch == colour:
                mask[k // 2::2, k % 2::2] = 1
        kernel = _GREEN if colour == "G" else _RED_BLUE
        out[..., c] = cv2.filter2D(m * mask, -1, kernel, borderType=cv2.BORDER_REFLECT_101) / np.maximum(
            cv2.filter2D(mask, -1, kernel, borderType=cv2.BORDER_REFLECT_101), 1e-6)
    return out


def _load_fits(path: Path, max_pixels: int) -> AstroImage:
    with fits.open(path, memmap=False) as hdus:
        hdu = next((h for h in hdus if h.is_image and h.header.get("NAXIS", 0) >= 2), None)
        if hdu is None:
            raise ImageError("This FITS file does not contain an image.")
        _check_size(hdu.header["NAXIS1"], hdu.header["NAXIS2"], max_pixels)
        bitpix = int(hdu.header.get("BITPIX", 16))
        a = np.squeeze(np.asarray(hdu.data))
        header = hdu.header.copy()
    if a.ndim == 3 and a.shape[0] in (1, 3, 4):  # FITS colour is stored plane by plane
        a = np.moveaxis(a, 0, -1)
    if a.ndim == 3 and a.shape[2] not in (1, 3, 4):
        raise ImageError("This FITS file is a data cube. Only mono or RGB images are supported.")
    a = _as_hwc(a).astype(np.float64)
    if not np.isfinite(a).all():
        fill = float(np.nanmedian(np.where(np.isfinite(a), a, np.nan)))
        a = np.where(np.isfinite(a), a, fill)
    if a.min() >= 0 and 1.0 < a.max() <= 65535:
        lo, hi = 0.0, 65535.0
    else:
        lo, hi, _ = _range_of(a)
    meta = _fits_metadata(header)
    data = ((a - lo) / (hi - lo)).astype(np.float32)
    pattern = _bayer_pattern(header)
    if pattern and data.shape[2] == 1:
        data = demosaic(data[..., 0], pattern)
        meta["bayer_pattern"] = pattern
        meta["debayered"] = True
    elif header.get("BAYERPAT"):
        meta["bayer_pattern"] = str(header["BAYERPAT"]).strip()
    return AstroImage(data, "FITS", abs(bitpix), True, lo, hi, meta, fits_header=header)


def _load_raw(path: Path, max_pixels: int, keep_pedestal: bool) -> AstroImage:
    import rawpy

    try:
        with rawpy.imread(str(path)) as raw:
            _check_size(raw.sizes.width, raw.sizes.height, max_pixels)
            # Fixed daylight balance: it depends only on the camera model, so light, dark and
            # flat frames get identical multipliers and can be combined afterwards.
            wb = [float(v) for v in raw.daylight_whitebalance]
            wb = [v if v > 0 else (wb[1] or 1.0) for v in wb]
            algorithm = rawpy.DemosaicAlgorithm
            rgb = raw.postprocess(
                gamma=(1, 1), no_auto_bright=True, output_bps=16, user_wb=wb,
                demosaic_algorithm=algorithm.LINEAR if keep_pedestal else algorithm.AHD,
                user_black=0 if keep_pedestal else None,
            )
    except ImageError:
        raise
    except Exception as e:
        raise ImageError("This RAW file could not be decoded. The camera model may be unsupported.") from e
    try:
        with Image.open(path) as im:
            meta = _exif_metadata(im.getexif())
    except Exception:
        meta = {}
    return AstroImage(rgb.astype(np.float32) / 65535.0, "RAW", 16, True, 0, 65535, meta)


def load_image(
    path: str | Path, max_pixels: int = DEFAULT_MAX_PIXELS, keep_pedestal: bool = False
) -> AstroImage:
    """Open a file. ``keep_pedestal`` keeps a RAW sensor's black level (needed for calibration)."""
    path = Path(path)
    with open(path, "rb") as f:
        fmt = sniff(f.read(32), path.suffix)
    try:
        if fmt in ("JPEG", "PNG"):
            return _load_pillow(path, fmt, max_pixels)
        if fmt == "TIFF":
            return _load_tiff(path, max_pixels)
        if fmt == "FITS":
            return _load_fits(path, max_pixels)
        return _load_raw(path, max_pixels, keep_pedestal)
    except ImageError:
        raise
    except Exception as e:
        raise ImageError(f"The {fmt} file is damaged or incomplete and could not be opened.") from e


# ---------------------------------------------------------------- display and output


def stretch_params(a: np.ndarray) -> dict:
    """Screen stretch for dark linear data: sets black and lifts the sky to about 18% grey."""
    step = max(1, max(a.shape[:2]) // 1000)
    sample = a[::step, ::step]
    med = float(np.median(sample))
    mad = 1.4826 * float(np.median(np.abs(sample - med))) + 1e-7
    black = max(float(sample.min()), med - 4.0 * mad)
    white = max(float(np.quantile(sample, 0.9998)), black + 1e-5)
    m = float(np.clip((med - black) / (white - black), 1e-6, 0.9))
    target = 0.18
    midtone = m * (target - 1) / ((2 * target - 1) * m - target)
    return {"black": black, "white": white, "midtone": float(np.clip(midtone, 1e-6, 0.999))}


def apply_stretch(a: np.ndarray, p: dict) -> np.ndarray:
    """Midtone transfer function, the same curve used by standard astronomy software."""
    x = np.clip((a - p["black"]) / (p["white"] - p["black"]), 0, 1)
    m = p["midtone"]
    return ((m - 1) * x / ((2 * m - 1) * x - m)).astype(np.float32)


def to_uint8(a: np.ndarray) -> np.ndarray:
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def encode_preview(a: np.ndarray, max_side: int = 2000, quality: int = 92) -> bytes:
    h, w = a.shape[:2]
    scale = max_side / max(h, w)
    if scale < 1:
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        a = cv2.resize(a, size, interpolation=cv2.INTER_AREA)
    a = to_uint8(a)
    if a.ndim == 3 and a.shape[2] == 1:
        a = a[..., 0]
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, "JPEG", quality=quality, subsampling=0)
    return buf.getvalue()


def save_image(path: str | Path, a: np.ndarray, like: AstroImage, fmt: str, note: str = "") -> None:
    """Write full-resolution output, carrying over the metadata each format can hold."""
    path, fmt = Path(path), fmt.lower()
    flat = a[..., 0] if a.shape[2] == 1 else a
    profile = {k: v for k, v in (("exif", like.exif), ("icc_profile", like.icc)) if v}
    if fmt == "jpeg":
        Image.fromarray(to_uint8(flat)).save(path, "JPEG", quality=96, subsampling=0, **profile)
    elif fmt == "png":
        Image.fromarray(to_uint8(flat)).save(path, "PNG", **profile)
    elif fmt == "tiff":
        u16 = (np.clip(flat, 0, 1) * 65535 + 0.5).astype(np.uint16)
        extra = [(34675, 7, len(like.icc), like.icc, True)] if like.icc else []
        tifffile.imwrite(
            path, u16, photometric="rgb" if u16.ndim == 3 else "minisblack", compression="zlib",
            description=note.encode("ascii", "replace").decode() or None, extratags=extra,
        )
    elif fmt == "fits":
        header = fits.Header()
        if like.fits_header is not None:
            header = like.fits_header.copy()
            for k in ("BZERO", "BSCALE", "BLANK", "CHECKSUM", "DATASUM"):
                header.remove(k, ignore_missing=True)
        elif like.metadata.get("exposure_s"):
            header["EXPTIME"] = like.metadata["exposure_s"]
        for line in filter(None, note.splitlines()):
            header.add_history(line.encode("ascii", "replace").decode())
        units = (a * (like.white - like.black) + like.black).astype(np.float32)
        units = units[..., 0] if a.shape[2] == 1 else np.moveaxis(units, -1, 0)
        fits.PrimaryHDU(units, header).writeto(path, overwrite=True, output_verify="silentfix")
    else:
        raise ImageError("Choose PNG, JPEG, TIFF or FITS as the output format.")
