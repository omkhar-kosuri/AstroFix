"""The simulated benchmark builds the same files every time and its scorer works end to end."""
import json

from dataset import benchmark as B
from dataset.real import FILES


def test_build_is_repeatable_and_records_the_faults(tmp_path):
    B.build(tmp_path / "a", only=["trail_bright"])
    B.build(tmp_path / "b", only=["trail_bright"])
    a, b = (tmp_path / x / "trail_bright" for x in "ab")
    assert (a / "light.png").read_bytes() == (b / "light.png").read_bytes()
    info = json.loads((a / "case.json").read_text())
    assert info["simulated"] is True
    assert len(info["trails"]) == 1 and info["width"] == 768
    assert (a / "truth.fits").exists()


def test_scoring_finds_the_faults_and_improves_the_picture(tmp_path):
    B.build(tmp_path, only=["trail_bright", "mono_telescope"])
    for name in ("trail_bright", "mono_telescope"):
        r = B.score(tmp_path / name, method="starlet")
        assert r["psnr_after_db"] > r["psnr_before_db"] + 3
        assert r["trails_confident_found"] == r["trails_true"] == 1
        assert r["false_confident_trails"] == 0


def test_every_case_has_a_unique_name_and_seed():
    assert len({c.name for c in B.CASES}) == len({c.seed for c in B.CASES}) == len(B.CASES)


def test_real_files_list_their_source_and_size():
    for item in FILES:
        assert item["url"].startswith(("http://data.astropy.org/", "https://raw.pixls.us/"))
        assert item["size"] > 0 and item["source"]
