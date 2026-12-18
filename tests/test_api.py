import io
import json

import numpy as np
import pytest

from image_processing.io import load_image
from tests.conftest import fits_bytes, png_bytes, upload, wait


@pytest.fixture()
def photo(client, sky):
    r = upload(client, png_bytes(sky["faulty"]), "Orion night.png", "telescope")
    assert r.status_code == 201, r.text
    return r.json()


def test_health_formats_models_docs(client):
    assert client.get("/api/health").json()["status"] == "ok"
    f = client.get("/api/formats").json()
    assert {g["name"] for g in f["groups"]} == {"JPEG", "PNG", "TIFF", "FITS", "Camera RAW"}
    models = client.get("/api/models").json()
    assert {m["id"] for m in models} == {"starlet", "nlm", "bilateral", "dncnn"}
    assert client.get("/docs").status_code == 200


def test_upload_returns_details_but_no_paths(client, photo, sky):
    assert (photo["width"], photo["height"], photo["format"]) == (600, 400, "PNG")
    assert photo["name"] == "Orion night.png"
    text = json.dumps(photo)
    assert "storage" not in text and "uploads" not in text
    assert client.get(f"/api/images/{photo['id']}/original").content == png_bytes(sky["faulty"])


@pytest.mark.parametrize("name,data,words", [
    ("a.exe", b"MZ", "not supported"), ("a.png", b"fake", "do not match"), ("a.png", b"", "empty")])
def test_invalid_uploads(client, tmp_path, name, data, words):
    r = upload(client, data, name)
    assert r.status_code == 422 and words in r.json()["detail"]
    assert not list((tmp_path / "storage" / "uploads").glob("*"))  # nothing left behind


def test_too_large_upload(client):
    r = upload(client, b"0" * (21 * 1024 * 1024), "a.png")
    assert r.status_code in (413, 422) and "limit" in r.json()["detail"]


def test_bad_camera_type_and_unknown_ids(client, sky):
    assert upload(client, png_bytes(sky["faulty"]), camera="toaster").status_code == 422
    assert client.get("/api/images/" + "0" * 32).status_code == 404
    assert client.get("/api/images/..%2F..%2Fetc").status_code in (404, 422)
    assert client.get("/api/jobs/not-an-id").status_code == 422


def test_hostile_file_name_is_cleaned(client, sky):
    r = upload(client, png_bytes(sky["faulty"]), "..\\..\\<script>.png")
    assert r.json()["name"] == "_script_.png"


def test_analysis_matches_the_picture(client, photo):
    a = client.post(f"/api/images/{photo['id']}/analysis").json()
    assert a["satellites"]["confident"] == 1
    assert a["hot_pixels"]["count"] >= 70
    assert a["background"]["grade"] == "high"
    assert a["recommended"]["satellites"]["enabled"] and not a["recommended"]["dark"]["enabled"]
    assert client.post(f"/api/images/{photo['id']}/satellites/detect").json() == a["satellites"]


def test_auto_enhance_compare_download_report_history(client, photo, sky, tmp_path):
    r = client.post(f"/api/images/{photo['id']}/process", json={"auto": True})
    assert r.status_code == 202
    job = wait(client, r.json())
    assert job["status"] == "done", job["message"]
    done = {s["operation"] for s in job["result"]["steps"] if s["status"] == "applied"}
    assert {"noise", "background", "satellites", "hot_pixels"} <= done
    assert len(job["log"]) >= 5
    url = f"/api/jobs/{job['id']}"
    for view in ("result", "original", "difference", "changes"):
        p = client.get(f"{url}/preview", params={"view": view, "size": 300})
        assert p.status_code == 200 and p.content[:3] == b"\xff\xd8\xff"
    assert client.get(f"{url}/comparison").json()["reference"] is None
    for fmt, ext in (("png", "png"), ("jpeg", "jpg"), ("tiff", "tif"), ("fits", "fits")):
        d = client.get(f"{url}/download", params={"format": fmt})
        assert d.status_code == 200 and "attachment" in d.headers["content-disposition"]
        (tmp_path / f"d.{ext}").write_bytes(d.content)
        assert load_image(tmp_path / f"d.{ext}").data.shape == sky["faulty"].shape
    report = client.get(f"{url}/report", params={"format": "json"}).json()
    assert report["image"]["name"] == "Orion night.png" and report["validation"]["stars"]["original"] > 0
    assert "integrity check" in client.get(f"{url}/report").text.lower()

    item = client.get("/api/history").json()[0]
    assert item["id"] == job["id"] and item["status"] == "done"
    stats = client.get("/api/stats").json()
    assert (stats["images"], stats["completed"], stats["trails_removed"]) == (1, 1, 1)
    assert client.delete(f"/api/history/{job['id']}").status_code == 204
    assert client.get("/api/history").json() == []
    assert client.get(f"/api/images/{photo['id']}").status_code == 200  # the original is kept
    assert not list((tmp_path / "storage" / "results").glob("*"))


def test_reference_gives_quality_scores(client, photo, sky):
    job = wait(client, client.post(f"/api/images/{photo['id']}/process", json={"auto": True}).json())
    r = client.post(f"/api/jobs/{job['id']}/reference", files={"file": ("truth.png", png_bytes(sky["truth"]))})
    assert r.status_code == 200, r.text
    assert r.json()["after"]["psnr_db"] > r.json()["before"]["psnr_db"]
    bad = client.post(f"/api/jobs/{job['id']}/reference", files={"file": ("t.png", png_bytes(sky["truth"][:100]))})
    assert bad.status_code == 422 and "match exactly" in bad.json()["detail"]


@pytest.mark.parametrize("path,body,operation", [
    ("noise-reduction", {"strength": 0.5, "method": "nlm"}, "noise"), ("background-correction", {}, "background"),
    ("satellites/remove", {"trail_ids": [1]}, "satellites")])
def test_single_corrections(client, photo, path, body, operation):
    job = wait(client, client.post(f"/api/images/{photo['id']}/{path}", json=body).json())
    assert job["status"] == "done"
    assert [s["operation"] for s in job["result"]["steps"]] == [operation, "validation"]


def test_request_validation(client, photo):
    url = f"/api/images/{photo['id']}/process"
    assert client.post(url, json={"noise": True, "noise_strength": 5}).status_code == 422
    assert client.post(url, json={"noise": True, "noise_method": "magic"}).status_code == 422
    r = client.post(url, json={})
    assert r.status_code == 422 and "at least one" in r.json()["detail"]


def test_calibration_through_the_api(client, sky):
    from dataset import simulate as S
    c = S.camera_set(200, 300, np.random.default_rng(1), 3, 3, 3)
    h = {"EXPTIME": 120.0, "ISOSPEED": 1600}
    img = upload(client, fits_bytes(c["light"], **h), "light.fits").json()
    for kind in ("dark", "flat", "bias"):
        files = [("files", (f"{kind}{i}.fits", fits_bytes(a, **(h if kind == "dark" else {"ISOSPEED": 1600})))) for i, a in enumerate(c[kind])]
        r = client.post(f"/api/images/{img['id']}/frames", data={"kind": kind}, files=files).json()
        assert len(r["added"]) == 3 and all(f["usable"] for f in r["added"]), r
    bad = client.post(f"/api/images/{img['id']}/frames", data={"kind": "dark"}, files=[
        ("files", ("wrong.fits", fits_bytes(c["dark"][0][:100], **h))), ("files", ("junk.fits", b"junk")), ]).json()
    assert not bad["added"][0]["usable"] and bad["rejected"][0]["name"] == "junk.fits"
    assert client.post(f"/api/images/{img['id']}/analysis").json()["frames"] == {"light": 0, "dark": 3, "flat": 3, "bias": 3}
    job = wait(client, client.post(f"/api/images/{img['id']}/calibration", json={}).json())
    assert job["status"] == "done" and job["result"]["calibrated"], job
    step = next(s for s in job["result"]["steps"] if s["operation"] == "flat")
    assert "median" in step["formula"]


def test_adding_calibration_frames_remeasures_the_calibrated_photo(client):
    """The camera's offset is not sky: once a dark is attached, noise and glow are measured without it."""
    from dataset import simulate as S
    c = S.camera_set(200, 300, np.random.default_rng(2), 3, 0, 0)
    h = {"EXPTIME": 120.0, "ISOSPEED": 1600}
    img = upload(client, fits_bytes(c["light"], **h), "light.fits").json()
    before = client.post(f"/api/images/{img['id']}/analysis").json()
    files = [("files", (f"dark{i}.fits", fits_bytes(a, **h))) for i, a in enumerate(c["dark"])]
    assert all(f["usable"] for f in client.post(f"/api/images/{img['id']}/frames", data={"kind": "dark"}, files=files).json()["added"])
    after = client.post(f"/api/images/{img['id']}/analysis").json()
    assert after["frames"]["dark"] == 3
    assert sum(after["background"]["level"]) < 0.7 * sum(before["background"]["level"])
    assert after["noise"]["relative"] > before["noise"]["relative"]


def test_calibration_without_frames_says_so(client, photo):
    job = wait(client, client.post(f"/api/images/{photo['id']}/calibration", json={}).json())
    assert not job["result"]["calibrated"]
    assert all(s["status"] == "skipped" for s in job["result"]["steps"] if s["operation"] != "validation")


def test_delete_photo_removes_everything(client, photo, tmp_path):
    wait(client, client.post(f"/api/images/{photo['id']}/noise-reduction", json={}).json())
    assert client.delete(f"/api/images/{photo['id']}").status_code == 204
    assert client.get("/api/history").json() == []
    assert not [p for d in ("uploads", "results") for p in (tmp_path / "storage" / d).glob("*")]


def test_cors_allows_only_the_website(client):
    ok = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert ok.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "access-control-allow-origin" not in client.get("/api/health", headers={"Origin": "http://evil.test"}).headers


def test_simultaneous_analysis_requests(client, photo):
    """A double click or a second tab must not break anything."""
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as pool:
        replies = list(pool.map(lambda _: client.post(f"/api/images/{photo['id']}/analysis"), range(4)))
    assert [r.status_code for r in replies] == [200] * 4
    assert len({json.dumps(r.json(), sort_keys=True) for r in replies}) == 1


def test_times_carry_their_time_zone(client, photo):
    from datetime import datetime
    stamp = datetime.fromisoformat(client.get(f"/api/images/{photo['id']}").json()["created_at"])
    assert stamp.tzinfo is not None
