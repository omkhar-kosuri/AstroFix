import numpy as np
import pytest

from calibration.frames import calibrate, check_frame, combine
from calibration.stack import stack_lights
from dataset import simulate as S
from image_processing.io import AstroImage


def frame(a, **meta):
    return AstroImage(np.asarray(a, np.float32), "FITS", 16, True, 0, 65535, meta)


@pytest.fixture(scope="module")
def session():
    c = S.camera_set(300, 450, np.random.default_rng(1), 8, 8, 8)
    meta = {"exposure_s": 120.0, "iso": 1600.0, "camera": "Sim"}
    return {"c": c, "light": frame(c["light"], **meta), "dark": [frame(d, **meta) for d in c["dark"]],
            "flat": [frame(f, iso=1600.0, camera="Sim") for f in c["flat"]],
            "bias": [frame(b, iso=1600.0, camera="Sim") for b in c["bias"]]}


def residual(image, truth):
    d = (image - truth).mean(2)
    return float(np.std(d - np.median(d)))


def test_full_calibration_beats_each_missing_step(session):
    truth = session["c"]["truth"] + 0  # glow is still present in all versions
    full = calibrate(session["light"], session["dark"], session["flat"], session["bias"])
    assert full.applied == ["dark", "flat"] or set(full.applied) == {"dark", "flat", "bias"}
    no_flat = calibrate(session["light"], session["dark"], [], session["bias"])
    assert residual(full.data, truth) < residual(no_flat.data, truth)
    assert residual(full.data, truth) < residual(session["light"].data, truth)
    x, y, c = session["c"]["hot"].T
    assert full.hot[y, x, c].mean() > 0.9  # the dark frames reveal the hot pixels


def test_flat_fixes_vignetting():
    v = S.vignette(200, 300, 0.5)
    out = calibrate(frame(0.2 * v), [], [frame(0.5 * v)], [])
    assert out.data.std() / out.data.mean() < 1e-3


def test_dark_is_scaled_only_with_bias():
    L, D, B = (np.full((50, 50, 1), v, np.float32) for v in (0.5, 0.2, 0.1))
    light, dark, bias = frame(L, exposure_s=60.0), frame(D, exposure_s=120.0), frame(B)
    scaled = calibrate(light, [dark], [], [bias])
    assert np.allclose(scaled.data, 0.5 - 0.1 - 0.05, atol=1e-5)
    unscaled = calibrate(light, [dark], [], [])
    assert unscaled.applied == [] and "bias" in unscaled.skipped[0]["reason"]
    assert np.allclose(unscaled.data, L)


def test_dead_flat_pixels_do_not_explode():
    f = np.full((50, 50, 1), 0.5, np.float32)
    f[10, 10] = 0
    out = calibrate(frame(np.full((50, 50, 1), 0.3)), [], [frame(f)], [])
    assert np.isfinite(out.data).all() and out.data.max() < 0.31
    assert out.invalid_flat_pixels == 1


@pytest.mark.parametrize("kind,bad,words", [
    ("dark", lambda s: frame(s["dark"][0].data[:200]), "does not match"),
    ("dark", lambda s: frame(s["dark"][0].data, iso=800.0), "ISO"),
    ("dark", lambda s: frame(s["dark"][0].data, camera="Other"), "different camera"),
    ("dark", lambda s: frame(s["light"].data * 2), "lens covered"),
    ("flat", lambda s: frame(np.zeros_like(s["light"].data)), "almost black"),
    ("flat", lambda s: frame(np.ones_like(s["light"].data)), "overexposed")])
def test_incompatible_frames_are_refused(session, kind, bad, words):
    issues = check_frame(session["light"], bad(session), kind)
    assert any(i.level == "error" and words in i.message for i in issues)


def test_exposure_mismatch_is_a_warning(session):
    issues = check_frame(session["light"], frame(session["dark"][0].data, exposure_s=30.0), "dark")
    assert [i.level for i in issues] == ["warning"]


def test_combining_ignores_a_cosmic_ray():
    r = np.random.default_rng(0)
    frames = [r.normal(0.1, 0.01, (40, 40, 1)).astype(np.float32) for _ in range(9)]
    frames[3][5, 5] = 1.0
    assert abs(combine(frames)[5, 5, 0] - 0.1) < 0.02


def test_stacking_aligns_and_reduces_noise():
    import cv2
    r = np.random.default_rng(3)
    truth, _ = S.clean_sky(400, 500, r, stars=200)
    shots = [S.add_noise(truth, r, 0.02)]
    for dx, dy, deg in ((7.3, -4.1, 0.2), (-12, 5, -0.3), (3, 9, 0.1)):
        M = cv2.getRotationMatrix2D((250, 200), deg, 1)
        M[:, 2] += dx, dy
        shots.append(S.add_noise(cv2.warpAffine(truth, M, (500, 400), flags=cv2.INTER_CUBIC, borderValue=(0.08,) * 3), r, 0.02))
    out, info = stack_lights(shots[0], shots[1:])
    assert info == {"used": 4, "rejected": []}
    inner = np.s_[40:-40, 40:-40]
    err = lambda a: np.sqrt(np.mean((a[inner] - truth[inner]) ** 2))
    assert err(out) < 0.65 * err(shots[0])


def test_unrelated_photo_is_left_out_of_the_stack():
    r = np.random.default_rng(3)
    a, b = (S.add_noise(S.clean_sky(300, 400, r, stars=120)[0], r) for _ in range(2))
    out, info = stack_lights(a, [b])
    assert info["rejected"] == [1] and np.array_equal(out, a)
