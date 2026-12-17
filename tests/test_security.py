"""Privacy, rate limits and security headers. The pictures here are SIMULATED."""
from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.app.security import RateLimiter
from tests.conftest import VISITOR, png_bytes, upload

OTHER = "b" * 32


def small_png() -> bytes:
    return png_bytes(np.random.default_rng(1).random((64, 96, 3)) * 0.2)


@pytest.fixture()
def app_with(tmp_path, monkeypatch):
    """Build the application with extra settings, as a fresh server would start."""
    made = []

    def build(**env):
        monkeypatch.setenv("ASTROFIX_STORAGE_DIR", str(tmp_path / "storage"))
        monkeypatch.setenv("ASTROFIX_FRONTEND_DIST", str(tmp_path / "none"))
        for k, v in env.items():
            monkeypatch.setenv(f"ASTROFIX_{k.upper()}", str(v))
        from backend.app.config import get_settings
        get_settings.cache_clear()
        from backend.app.main import create_app
        c = TestClient(create_app(), headers={"X-AstroFix-Client": VISITOR})
        c.__enter__()
        made.append(c)
        return c

    yield build
    for c in made:
        c.__exit__(None, None, None)
    from backend.app.config import get_settings
    get_settings.cache_clear()


def test_security_headers(client):
    r = client.get("/api/health")
    h = r.headers
    assert h["x-content-type-options"] == "nosniff"
    assert h["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in h["content-security-policy"]
    assert "camera=()" in h["permissions-policy"]
    assert h["cache-control"] == "no-store"
    assert "strict-transport-security" not in h  # plain http: HSTS would be ignored anyway
    assert "strict-transport-security" in client.get("/api/health", headers={"X-Forwarded-Proto": "https"}).headers


def test_cors_allows_the_visitor_header(app_with):
    c = app_with(allowed_origins="https://site.example")
    r = c.options("/api/images", headers={"Origin": "https://site.example", "Access-Control-Request-Method": "POST",
                                          "Access-Control-Request-Headers": "x-astrofix-client"})
    assert r.status_code == 200
    assert "x-astrofix-client" in r.headers["access-control-allow-headers"].lower()
    other = c.options("/api/images", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in other.headers


def test_visitors_only_see_their_own_photos(client):
    mine = upload(client, small_png()).json()
    assert [p["id"] for p in client.get("/api/images").json()] == [mine["id"]]

    stranger = {"X-AstroFix-Client": OTHER}
    assert client.get("/api/images", headers=stranger).json() == []
    assert client.get("/api/history", headers=stranger).json() == []
    assert client.get("/api/stats", headers=stranger).json()["images"] == 0
    # No key, or a malformed one, sees nothing at all.
    assert client.get("/api/images", headers={"X-AstroFix-Client": ""}).json() == []
    assert client.get("/api/images", headers={"X-AstroFix-Client": "not-a-key"}).json() == []
    # The random id still works as a link, like a private share.
    assert client.get(f"/api/images/{mine['id']}", headers=stranger).status_code == 200


def test_only_the_uploader_can_delete(client):
    mine = upload(client, small_png()).json()
    r = client.delete(f"/api/images/{mine['id']}", headers={"X-AstroFix-Client": OTHER})
    assert r.status_code == 403
    assert client.delete(f"/api/images/{mine['id']}", headers={"X-AstroFix-Client": ""}).status_code == 403
    assert client.delete(f"/api/images/{mine['id']}").status_code == 204


def test_delete_all_only_touches_your_own(client):
    upload(client, small_png())
    client.delete("/api/history", headers={"X-AstroFix-Client": OTHER})
    assert len(client.get("/api/images").json()) == 1


def test_heavy_requests_are_rate_limited(app_with):
    c = app_with(rate_limit_heavy=2)
    assert upload(c, small_png()).status_code == 201
    assert upload(c, small_png()).status_code == 201
    r = upload(c, small_png())
    assert r.status_code == 429
    assert int(r.headers["retry-after"]) >= 1
    assert "Too many requests" in r.json()["detail"]
    assert c.get("/api/health").status_code == 200  # reads have their own, larger allowance


def test_limits_count_each_client_through_a_trusted_proxy(app_with):
    c = app_with(rate_limit_heavy=1, trusted_proxy_header="cf-connecting-ip")
    assert upload(c, small_png()).status_code == 201
    other = c.post("/api/images", files={"file": ("p.png", small_png())}, headers={"cf-connecting-ip": "203.0.113.9"})
    assert other.status_code == 201
    assert upload(c, small_png()).status_code == 429


def test_api_docs_can_be_turned_off(app_with):
    c = app_with(api_docs="false")
    assert c.get("/docs").status_code == 404
    assert c.get("/openapi.json").status_code == 404


def test_rate_limiter_window_slides():
    limiter = RateLimiter()
    key = ("1.2.3.4", "heavy")
    assert limiter.check(key, 2, now=0) == 0
    assert limiter.check(key, 2, now=1) == 0
    assert limiter.check(key, 2, now=2) > 0
    assert limiter.check(key, 2, now=61) == 0  # the first hit has left the window
    assert limiter.check(key, 0, now=61) == 0  # 0 means no limit
