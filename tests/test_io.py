import numpy as np
import pytest
import tifffile
from PIL import Image

from image_processing.io import AstroImage, ImageError, load_image, save_image
from tests.conftest import fits_bytes, png_bytes, tiff_bytes


@pytest.mark.parametrize("name,make,tolerance", [
    ("a.png", png_bytes, 1 / 255), ("a.tif", tiff_bytes, 1 / 65535), ("a.fits", fits_bytes, 1 / 65535)])
def test_formats_decode_to_the_same_picture(tmp_path, sky, name, make, tolerance):
    p = tmp_path / name
    p.write_bytes(make(sky["faulty"]))
    img = load_image(p)
    assert img.data.shape == sky["faulty"].shape
    assert np.abs(img.data - sky["faulty"]).max() <= tolerance + 1e-5


def test_sixteen_bit_png_keeps_its_precision(tmp_path):
    import cv2
    a = np.linspace(1000, 1100, 64 * 64).reshape(64, 64).astype(np.uint16)
    rgb = np.dstack([a, a + 10, a + 20])
    (tmp_path / "x.png").write_bytes(cv2.imencode(".png", rgb[..., ::-1])[1].tobytes())
    img = load_image(tmp_path / "x.png")
    assert img.bit_depth == 16
    assert np.allclose(img.data * 65535, rgb, atol=0.1)


def test_phone_rotation_is_applied(tmp_path):
    im = Image.new("RGB", (80, 40))
    exif = im.getexif()
    exif[274] = 6  # rotate 90 degrees
    im.save(tmp_path / "x.jpg", exif=exif)
    img = load_image(tmp_path / "x.jpg")
    assert (img.width, img.height) == (40, 80)


def test_fits_metadata_and_missing_values(tmp_path, sky):
    p = tmp_path / "x.fits"
    p.write_bytes(fits_bytes(sky["truth"], EXPTIME=120.0, GAIN=100))
    assert load_image(p).metadata["exposure_s"] == 120
    from astropy.io import fits
    a = np.full((64, 64), 5.0, np.float32)
    a[3, 3] = np.nan
    fits.PrimaryHDU(a).writeto(tmp_path / "n.fits")
    assert np.isfinite(load_image(tmp_path / "n.fits").data).all()


@pytest.mark.parametrize("name,data,words", [
    ("x.txt", b"hello", "not supported"), ("x.png", b"not a picture at all, really", "do not match"),
    ("x.jpg", b"\x89PNG\r\n\x1a\n" + b"0" * 40, "actually contains PNG"),
    ("x.png", b"\x89PNG\r\n\x1a\n" + b"0" * 40, "damaged"), ("x.fits", b"SIMPLE  = garbage" * 9, "damaged"),
    ("x.nef", b"II*\0" + b"0" * 400, "RAW file could not be decoded")])
def test_bad_files_give_clear_errors(tmp_path, name, data, words):
    (tmp_path / name).write_bytes(data)
    with pytest.raises(ImageError, match=words):
        load_image(tmp_path / name)


def test_size_limits(tmp_path):
    Image.new("L", (10, 10)).save(tmp_path / "s.png")
    with pytest.raises(ImageError, match="too small"):
        load_image(tmp_path / "s.png")
    Image.new("L", (200, 200)).save(tmp_path / "b.png")
    with pytest.raises(ImageError, match="limit"):
        load_image(tmp_path / "b.png", max_pixels=10_000)


def test_camera_raw_decoding(tmp_path):
    """A minimal simulated DNG (Bayer mosaic), to exercise the RAW path without a camera."""
    h, w = 400, 600
    mosaic = np.full((h, w), 2000, np.uint16)
    mosaic[200, 300] = 12000
    tags = [(50706, "B", 4, (1, 4, 0, 0), True), (33421, "H", 2, (2, 2), True), (33422, "B", 4, (0, 1, 1, 2), True),
            (50708, "s", 0, "Simulated Camera", True), (50717, "I", 1, 16383, True), (50714, "H", 1, 512, True),
            (50721, "2i", 9, (1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1), True),
            (50728, "2I", 3, (1, 1, 1, 1, 1, 1), True), (50778, "H", 1, 21, True)]
    p = tmp_path / "x.dng"
    tifffile.imwrite(p, mosaic, photometric=32803, extratags=tags)
    img = load_image(p)
    assert (img.width, img.height, img.format, img.linear) == (w, h, "RAW", True)
    kept = load_image(p, keep_pedestal=True)
    assert np.median(kept.data[..., 1]) > np.median(img.data[..., 1])  # black level still present


@pytest.mark.parametrize("fmt,ext", [("png", ".png"), ("jpeg", ".jpg"), ("tiff", ".tif"), ("fits", ".fits")])
@pytest.mark.parametrize("channels", [1, 3])
def test_saving_keeps_size_and_values(tmp_path, sky, fmt, ext, channels):
    a = np.clip(sky["truth"][..., :channels], 0, 1)
    src = AstroImage(a, "FITS", 16, True, 0, 65535)
    save_image(tmp_path / f"o{ext}", a, src, fmt, "note")
    back = load_image(tmp_path / f"o{ext}")
    assert back.data.shape == a.shape
    assert np.abs(back.data - np.clip(a, 0, 1)).mean() < 0.01


def _mosaic_fits(path, pattern="RGGB", dtype=np.uint16, scale=65535, **extra):
    from astropy.io import fits
    rgb = {"R": 0.6, "G": 0.3, "B": 0.1}
    m = np.zeros((40, 40), np.float64)
    for k, ch in enumerate(pattern):
        m[k // 2::2, k % 2::2] = rgb[ch]
    hdr = fits.Header({"BAYERPAT": pattern, "EXPTIME": 60.0, **extra})
    fits.PrimaryHDU((m * scale).astype(dtype), hdr).writeto(path)
    return rgb


@pytest.mark.parametrize("pattern", ["RGGB", "BGGR", "GRBG", "GBRG"])
def test_colour_camera_mosaics_become_rgb(tmp_path, pattern):
    rgb = _mosaic_fits(tmp_path / "a.fits", pattern)
    img = load_image(tmp_path / "a.fits")
    assert img.data.shape == (40, 40, 3) and img.metadata["debayered"]
    assert np.allclose(img.data[4:36, 4:36].mean((0, 1)), [rgb["R"], rgb["G"], rgb["B"]], atol=2e-4)


def test_bayer_offset_shifts_the_pattern(tmp_path):
    _mosaic_fits(tmp_path / "a.fits", "GRBG", XBAYROFF=1)  # GRBG shifted one column is RGGB
    img = load_image(tmp_path / "a.fits")
    assert img.metadata["bayer_pattern"] == "RGGB"
    assert img.data[..., 0].mean() < img.data[..., 1].mean()  # what was stored as G now reads as R


def test_float_master_frames_keep_the_same_scale_as_16_bit_lights(tmp_path):
    _mosaic_fits(tmp_path / "light.fits")
    _mosaic_fits(tmp_path / "master.fits", dtype=np.float32, scale=1.0)
    light, master = load_image(tmp_path / "light.fits"), load_image(tmp_path / "master.fits")
    assert np.abs(light.data - master.data).max() < 1e-4
