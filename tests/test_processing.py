import numpy as np
import pytest

from dataset import simulate as S
from image_processing.analysis import analyse
from image_processing.background import correct_background, model_background
from image_processing.hotpixels import correct_hot_pixels, detect_hot_pixels
from image_processing.integrity import compare_to_reference, guard_denoise, validate
from image_processing.io import AstroImage, ImageError
from image_processing.noise import METHODS, denoise_classical, estimate_sigma, luminance, mad_sigma
from image_processing.pipeline import Settings, run, settings_from_recommendation
from image_processing.satellites import detect_trails, remove_trails
from image_processing.stars import Stars, detect_stars, match, matched_filter


def rms(a, b):
    return float(np.sqrt(np.mean((a - b) ** 2)))


# ------------------------------------------------------------------ noise
@pytest.mark.parametrize("sigma", [0.002, 0.01, 0.05])
def test_noise_measurement_is_accurate(sigma):
    r = np.random.default_rng(0)
    a = np.linspace(0.1, 0.4, 500)[None] + r.normal(0, sigma, (400, 500))
    assert estimate_sigma(a) == pytest.approx(sigma, rel=0.05)


@pytest.mark.parametrize("method", METHODS)
def test_denoising_moves_closer_to_the_truth(sky, method):
    r = np.random.default_rng(1)
    noisy = S.add_noise(sky["truth"], r, 0.015)
    out, _ = guard_denoise(noisy, denoise_classical(noisy, method, 1.0))
    assert rms(out, sky["truth"]) < 0.6 * rms(noisy, sky["truth"])


def test_zero_strength_changes_nothing(sky):
    assert np.allclose(denoise_classical(sky["faulty"], "starlet", 0), sky["faulty"], atol=1e-6)


# ------------------------------------------------------------------ background
def test_glow_is_removed(sky):
    a = sky["truth"] + sky["glow"]
    out, _, info = correct_background(a)
    assert info["gradient_before"] > 0.5
    assert model_background(out).relative < 0.02


def test_nebula_survives_glow_removal(sky):
    clean, _ = S.clean_sky(400, 600, np.random.default_rng(3), stars=0, nebula=True)
    peak = np.unravel_index(luminance(clean).argmax(), clean.shape[:2])
    contrast = lambda a: luminance(a)[peak] - np.median(luminance(a))
    out, *_ = correct_background(clean + sky["glow"], neutralise=False)
    assert contrast(out) > 0.75 * contrast(clean)


# ------------------------------------------------------------------ hot pixels
def test_hot_pixels_found_and_stars_spared(sky):
    m = detect_hot_pixels(sky["faulty"])
    x, y, c = sky["hot"].T
    assert m[y, x, c].mean() > 0.95
    assert detect_hot_pixels(sky["noisy"]).sum() <= 5
    out, _ = correct_hot_pixels(sky["faulty"])
    assert np.abs(out[y, x, c] - sky["noisy"][y, x, c]).mean() < 0.05


# ------------------------------------------------------------------ satellites
def test_trail_is_detected_where_it_is(sky):
    trails = detect_trails(sky["faulty"])
    assert len(trails) == 1 and trails[0].status == "confident"
    t = trails[0]
    assert abs(min(t.y1, t.y2) - 90) < 4 and abs(max(t.y1, t.y2) - 310) < 4


def test_trail_removal_keeps_the_sky_beneath(sky):
    r = np.random.default_rng(8)
    base = S.add_noise(sky["truth"], r)
    trailed, _ = S.add_trail(base, r, 0.15, 2.5, ((0, 90), (599, 310)))
    out, mask, _ = remove_trails(trailed, detect_trails(trailed))
    assert 0.002 < mask.mean() < 0.05
    assert np.array_equal(out[~mask], trailed[~mask])  # nothing outside the trail is touched
    assert rms(out[mask], base[mask]) < 0.1 * rms(trailed[mask], base[mask])


@pytest.mark.parametrize("seed", range(6))
def test_no_false_trails_in_clean_skies(seed):
    r = np.random.default_rng(seed)
    a, _ = S.clean_sky(400, 600, r, stars=600)
    assert not [t for t in detect_trails(S.add_noise(a, r)) if t.status == "confident"]


def test_sensor_banding_is_not_treated_as_a_trail():
    r = np.random.default_rng(2)
    a = np.full((400, 600, 1), 0.1, np.float32)
    a[:, 200:202] += 0.04
    assert all(t.status == "uncertain" for t in detect_trails(S.add_noise(a, r)))


def test_saturated_trail_is_reported_as_lost_data(sky):
    a, _ = S.add_trail(sky["truth"], np.random.default_rng(0), 3.0, 3, ((0, 90), (599, 310)))
    a = np.clip(a, 0, 1)
    _, _, lost = remove_trails(a, detect_trails(a))
    assert lost.sum() > 300


# ------------------------------------------------------------------ integrity
def test_guard_removes_an_invented_star(sky):
    before = S.add_noise(sky["truth"], np.random.default_rng(4))
    after = before.copy()
    yy, xx = np.mgrid[-6:7, -6:7]
    clear = next((y, x) for y in range(40, 360, 7) for x in range(40, 560, 7)
                 if np.hypot(sky["stars"][:, 0] - x, sky["stars"][:, 1] - y).min() > 25)
    y, x = clear
    after[y - 6:y + 7, x - 6:x + 7] += (0.2 * np.exp(-(xx**2 + yy**2) / 3))[..., None].astype(np.float32)
    out, info = guard_denoise(before, after)
    s0 = mad_sigma(matched_filter(luminance(before)))
    there = Stars(np.array([x]), np.array([y]), np.ones(1), np.ones(1))
    assert match(there, detect_stars(luminance(after), sigma=s0), 4)[0][0] >= 0
    assert match(there, detect_stars(luminance(out), sigma=s0), 4)[0][0] < 0
    assert info["new_sources_reverted"] >= 1


def test_validation_flags_new_and_missing_stars(sky):
    a = S.add_noise(sky["truth"], np.random.default_rng(4))
    assert validate(a, a)["verdict"] == "clear"
    stars = detect_stars(luminance(a), 20)
    x, y = int(round(float(stars.x[0]))), int(round(float(stars.y[0])))
    erased = a.copy()
    erased[y - 8:y + 9, x - 8:x + 9] = np.median(a, (0, 1))
    v = validate(a, erased)
    assert v["verdict"] == "review" and v["stars"]["missing_unexplained"] >= 1
    v = validate(erased, a)
    assert v["stars"]["new_unexplained"] >= 1


def test_quality_scores_need_a_matching_reference(sky):
    v = validate(sky["faulty"], sky["faulty"])
    assert v["reference"] is None
    with pytest.raises(ImageError, match="match exactly"):
        compare_to_reference(sky["faulty"], sky["faulty"], sky["truth"][:100])


# ------------------------------------------------------------------ whole pipeline
def test_auto_enhance_end_to_end(sky):
    img = AstroImage(sky["faulty"], "PNG", 8, False)
    original = sky["faulty"].copy()
    report = analyse(img)
    assert report["satellites"]["confident"] == 1 and report["hot_pixels"]["count"] >= 70
    res = run(img, settings_from_recommendation(report["recommended"]))
    assert np.array_equal(img.data, original)  # the original is untouched
    assert res.image.shape == original.shape
    q = compare_to_reference(original, res.image, sky["truth"])
    assert q["after"]["psnr_db"] > q["before"]["psnr_db"] + 6
    assert res.validation["stars"]["matched_percent"] > 97
    assert res.validation["stars"]["new_unexplained"] <= 1


def test_missing_calibration_frames_are_reported_not_faked(sky):
    res = run(AstroImage(sky["faulty"], "PNG", 8, False), Settings(dark=True, flat=True, bias=True))
    assert {s["operation"]: s["status"] for s in res.steps if s["operation"] != "validation"} == {
        "dark": "skipped", "flat": "skipped", "bias": "skipped"}
    assert not res.calibrated and np.array_equal(res.image, sky["faulty"])


def test_mono_images_work(sky):
    img = AstroImage(sky["faulty"][..., :1], "FITS", 16, True)
    res = run(img, Settings(noise=True, background=True, satellites=True, hot_pixels=True))
    assert res.image.shape == img.data.shape
