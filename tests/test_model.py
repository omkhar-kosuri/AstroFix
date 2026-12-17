import numpy as np
import pytest
import torch

from ai_models import inference
from ai_models.networks import build
from dataset.loader import Item, find_items, group_of, split
from dataset.simulate import add_noise
from image_processing.integrity import guard_denoise


@pytest.mark.parametrize("arch", ["dncnn", "unet"])
def test_networks_keep_the_image_size(arch):
    assert build(arch)(torch.zeros(1, 1, 64, 48)).shape == (1, 1, 64, 48)


def test_missing_weights_are_reported(monkeypatch, tmp_path):
    monkeypatch.setattr(inference, "WEIGHTS", tmp_path / "none.pt")
    assert not inference.model_ready()
    assert inference.model_card() == {"status": "not_trained"}


def test_missing_model_falls_back_openly(monkeypatch, tmp_path, sky):
    from image_processing.io import AstroImage
    from image_processing.pipeline import Settings, run
    monkeypatch.setattr(inference, "WEIGHTS", tmp_path / "none.pt")
    res = run(AstroImage(sky["faulty"], "PNG", 8, False), Settings(noise=True, noise_method="dncnn"))
    assert "not installed" in res.steps[0]["detail"] and res.steps[0]["method"] == "starlet"


@pytest.mark.skipif(not inference.model_ready(), reason="no trained weights")
def test_trained_network_reduces_error_at_any_brightness_scale(sky):
    noisy = add_noise(sky["truth"], np.random.default_rng(6), 0.02)
    for scale in (1.0, 0.01):  # a phone photo, and the same sky as a very dark linear frame
        a, t = noisy * scale, sky["truth"] * scale
        out, _ = guard_denoise(a, inference.denoise_dncnn(a, 1.0))
        assert np.mean((out - t) ** 2) < 0.35 * np.mean((a - t) ** 2)


@pytest.mark.skipif(not inference.model_ready(), reason="no trained weights")
def test_tiles_leave_no_seams(monkeypatch):
    a = add_noise(np.full((700, 700, 1), 0.1, np.float32), np.random.default_rng(0))[..., 0]
    net = inference._load()
    tiled = inference.predict_plane(net, a)
    monkeypatch.setattr(inference, "TILE", 4096)
    assert np.abs(tiled - inference.predict_plane(net, a)).max() < 1e-4


def test_split_never_separates_a_session(tmp_path):
    items = [Item(tmp_path / f"{g}_{i}.fits", None, g) for g in "abcdefgh" for i in range(4)]
    parts = split(items)
    groups = [{i.group for i in v} for v in parts.values()]
    assert all(groups) and not (groups[0] & groups[1] | groups[0] & groups[2] | groups[1] & groups[2])
    with pytest.raises(ValueError, match="at least 3"):
        split(items[:8])


def test_loader_groups_and_skips_copies(tmp_path):
    from PIL import Image
    d = tmp_path / "noisy"
    d.mkdir()
    for i in range(3):
        Image.new("L", (64, 64), i).save(d / f"orion_{i}.png")
    (d / "copy.png").write_bytes((d / "orion_0.png").read_bytes())
    items = find_items("noisy", tmp_path)
    assert len(items) == 3
    assert group_of(d / "orion_001.png", d) == group_of(d / "orion_002.png", d) == "orion"
