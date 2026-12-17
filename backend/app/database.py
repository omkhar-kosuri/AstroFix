from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings


class Base(DeclarativeBase):
    pass


SessionLocal = sessionmaker(expire_on_commit=False)


def init_db() -> None:
    """Connect and create any missing tables."""
    from . import models  # noqa: F401  registers the tables

    settings = get_settings()
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    sqlite = settings.db_url.startswith("sqlite")
    engine = create_engine(settings.db_url, connect_args={"check_same_thread": False} if sqlite else {})
    if sqlite:
        @event.listens_for(engine, "connect")
        def _pragmas(conn, _):
            conn.execute("PRAGMA foreign_keys=ON")  # SQLite ignores cascades without this
            conn.execute("PRAGMA journal_mode=WAL")
    SessionLocal.configure(bind=engine)
    Base.metadata.create_all(engine)
    _add_missing_columns(engine)


def _add_missing_columns(engine) -> None:
    """Databases made before photos had owners get the column. Their old photos stay unlisted."""
    from sqlalchemy import inspect, text

    if "owner" not in {c["name"] for c in inspect(engine).get_columns("uploaded_images")}:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE uploaded_images ADD COLUMN owner VARCHAR(32)"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_uploaded_images_owner ON uploaded_images (owner)"))


def get_db() -> Iterator[Session]:
    with SessionLocal() as db:
        yield db
