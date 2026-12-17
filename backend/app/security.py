"""Protections for a public server: who a visitor is, how fast they may call, and the headers every answer carries.

AstroFix has no accounts. Each browser makes up a random visitor key, keeps it in local storage and sends it in
the X-AstroFix-Client header. Lists only show the caller's own photos and only the uploader can delete them.
Every photo and result also has a random 128-bit id, so a link works like a private capability: it is not listed
anywhere, and it cannot be guessed.
"""
from __future__ import annotations

import re
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request
from starlette.responses import JSONResponse, Response

from .config import Settings

CLIENT_HEADER = "X-AstroFix-Client"
_KEY = re.compile(r"^[0-9a-f]{32}$")


def visitor(request: Request) -> str | None:
    """The caller's visitor key, or None when it is missing or malformed."""
    key = request.headers.get(CLIENT_HEADER, "").strip().lower()
    return key if _KEY.match(key) else None


def require_owner(owner: str | None, request: Request) -> None:
    """Only the browser that uploaded a photo may delete it or its results."""
    if owner is None or owner != visitor(request):
        raise HTTPException(403, "Only the browser that uploaded this photo can delete it.")


def client_address(request: Request, settings: Settings) -> str:
    """Who to count a request against. A proxy header is trusted only when the settings name it."""
    if settings.trusted_proxy_header and (value := request.headers.get(settings.trusted_proxy_header)):
        return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# Writes that start heavy work: uploads, samples, analysis and processing runs.
_HEAVY = re.compile(r"^/api/images(/samples/[^/]+|/[0-9a-f]{32}/(frames|analysis|process|noise-reduction|"
                    r"background-correction|satellites/(detect|remove)|calibration))?$|^/api/jobs/[0-9a-f]{32}/reference$")


class RateLimiter:
    """A sliding one-minute window per client and bucket, kept in memory. Enough for one server process."""

    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: tuple[str, str], limit: int, now: float | None = None) -> int:
        """Record a hit. Returns 0 when allowed, otherwise the seconds to wait."""
        if limit <= 0:
            return 0
        now = time.monotonic() if now is None else now
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - 60:
                hits.popleft()
            if len(hits) >= limit:
                return max(1, int(hits[0] + 60 - now) + 1)
            hits.append(now)
            if len(self._hits) > 50_000:  # forget idle clients so memory stays bounded
                for k in [k for k, v in self._hits.items() if not v or v[-1] <= now - 60]:
                    del self._hits[k]
            return 0


def bucket(request: Request, settings: Settings) -> tuple[str, int] | None:
    path, method = request.url.path, request.method
    if not path.startswith("/api/") or method == "OPTIONS":
        return None
    if method == "POST" and _HEAVY.match(path):
        return "heavy", settings.rate_limit_heavy
    if method in ("POST", "DELETE", "PUT", "PATCH"):
        return "write", settings.rate_limit_write
    return "read", settings.rate_limit_read


def too_many(wait: int) -> JSONResponse:
    return JSONResponse({"detail": f"Too many requests. Please wait {wait} seconds and try again."}, 429,
                        headers={"Retry-After": str(wait)})


# The website runs its own scripts and styles only. Inline style attributes are needed by the animation library.
PAGE_CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
            "font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
            "frame-ancestors 'none'; upgrade-insecure-requests")
# API answers are data, never pages. Reports open as files with their own inline styles and pictures.
API_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox"


def add_headers(request: Request, response: Response) -> None:
    h = response.headers
    h["X-Content-Type-Options"] = "nosniff"
    h["Referrer-Policy"] = "strict-origin-when-cross-origin"
    h["X-Frame-Options"] = "DENY"
    h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
    h["Cross-Origin-Opener-Policy"] = "same-origin"
    # The website on another address shows pictures straight from the API.
    h["Cross-Origin-Resource-Policy"] = "cross-origin" if request.url.path.startswith("/api/") else "same-origin"
    if request.url.path.startswith("/api/"):
        h.setdefault("Content-Security-Policy", API_CSP)
        h.setdefault("Cache-Control", "no-store")
    elif response.headers.get("content-type", "").startswith("text/html"):
        h["Content-Security-Policy"] = PAGE_CSP
    secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    if secure:
        h["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
