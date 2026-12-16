"""App Building Dashboard — FastAPI backend with persistent Neon Postgres storage."""

import logging
import json
import os
import re
import socket
import subprocess
import sys
import ipaddress
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx

import api_monitor

from fastapi import FastAPI, HTTPException, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import (
    DateTime,
    ForeignKey,
    String,
    Text,
    create_engine,
    func,
    select,
    text,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    relationship,
    sessionmaker,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("dashboard")

STATUSES = ["Idea", "Building", "MVP", "Testing", "Launched", "Shelved"]

SEED_PROJECT = {
    "name": "Walking Tour Guide",
    "pitch": (
        "Two-sided marketplace — creators record narrated GPS walking tours "
        "(audio + photo stops), buyers purchase and take them with "
        "location-triggered playback. Owner takes a commission."
    ),
    "status": "MVP",
    "github_url": "https://github.com/PirateAK/walking-tour-guide",
    "preview_url": "",
    "note": (
        "Creator tool, marketplace with map, and tour player all working. "
        "Mock payments (no real money yet). Next: test on real walks, then "
        "add real payments."
    ),
}


def _database_file_url() -> Optional[str]:
    """Optional database.txt next to the exe (or in the working folder):
    first line = a database connection string. Lets the desktop exe
    point at the cloud database instead of a local file."""
    candidates = []
    if getattr(sys, "frozen", False):
        candidates.append(os.path.join(os.path.dirname(sys.executable), "database.txt"))
    candidates.append(os.path.join(os.getcwd(), "database.txt"))
    for path in candidates:
        try:
            if os.path.isfile(path):
                with open(path, "r", encoding="utf-8") as f:
                    value = f.read().strip()
                    if value:
                        return value
        except Exception:
            pass
    return None


def database_url() -> str:
    file_url = _database_file_url()
    if file_url:
        logger.info("Using database URL from database.txt")
        return file_url
    url = os.environ.get("DB8A54B0DC_DATABASE_URL")
    if url:
        return url
    for key, value in os.environ.items():
        if key.endswith("_DATABASE_URL"):
            logger.info("Using database URL from %s", key)
            return value
    logger.warning("No *_DATABASE_URL found; falling back to local SQLite")
    return "sqlite:///./dashboard.db"


class Base(DeclarativeBase):
    pass


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    pitch: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="Idea")
    github_url: Mapped[str] = mapped_column(Text, default="")
    preview_url: Mapped[str] = mapped_column(Text, default="")
    build_url: Mapped[str] = mapped_column(Text, default="")
    logins_text: Mapped[str] = mapped_column(Text, default="")
    credits_left: Mapped[Optional[int]] = mapped_column(nullable=True)
    refill_url: Mapped[str] = mapped_column(Text, default="")
    launch_cmd: Mapped[str] = mapped_column(Text, default="")
    preview_newtab: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    notes: Mapped[list["Note"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="Note.created_at.desc(), Note.id.desc()",
    )
    api_connections: Mapped[list["ApiConnection"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
    )


class Note(Base):
    __tablename__ = "notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE")
    )
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    project: Mapped[Project] = relationship(back_populates="notes")


class ApiConnection(Base):
    __tablename__ = "api_connections"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE")
    )
    provider: Mapped[str] = mapped_column(String(40))
    label: Mapped[str] = mapped_column(String(120), default="")
    config_json: Mapped[str] = mapped_column(Text, default="{}")
    secret_encrypted: Mapped[str] = mapped_column(Text, default="")
    enabled: Mapped[int] = mapped_column(default=1)
    last_checked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_ok: Mapped[int] = mapped_column(default=0)
    last_error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    project: Mapped["Project"] = relationship(back_populates="api_connections")
    snapshots: Mapped[list["ApiUsageSnapshot"]] = relationship(
        back_populates="connection",
        cascade="all, delete-orphan",
    )


class ApiUsageSnapshot(Base):
    __tablename__ = "api_usage_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    connection_id: Mapped[int] = mapped_column(
        ForeignKey("api_connections.id", ondelete="CASCADE")
    )
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    data_json: Mapped[str] = mapped_column(Text, default="{}")

    connection: Mapped[ApiConnection] = relationship(back_populates="snapshots")


# --- Pydantic schemas -------------------------------------------------------


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    pitch: str = ""
    status: str = "Idea"
    github_url: str = ""
    preview_url: str = ""
    build_url: str = ""
    logins_text: str = ""
    credits_left: Optional[int] = Field(default=None, ge=0)
    refill_url: str = ""
    launch_cmd: str = ""
    preview_newtab: bool = False


class NoteIn(BaseModel):
    body: str = Field(min_length=1)


class ApiConnectionIn(BaseModel):
    provider: str
    label: str = ""
    config: dict = Field(default_factory=dict)
    secret: Optional[str] = None
    enabled: bool = True


# --- Helpers ----------------------------------------------------------------


def normalize_url(value: str) -> str:
    value = (value or "").strip()
    if value and not value.startswith(("http://", "https://")):
        value = "https://" + value
    return value


def looks_like_windows_path(value: str) -> bool:
    return bool(re.match(r"^[A-Za-z]:[\\/]", value)) or value.startswith("\\\\")


def _redirect_local_paths(build: str, preview: str, refill: str, launch: str):
    """If a local file path was typed into a URL field, turn it into the
    project's launch command (if none is set) and clear the URL field."""
    values = {"build_url": build, "preview_url": preview, "refill_url": refill}
    for field, value in values.items():
        if value and looks_like_windows_path(value):
            if field != "refill_url" and not launch:
                launch = value
            values[field] = ""
    return values["build_url"], values["preview_url"], values["refill_url"], launch


def as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def iso(dt: Optional[datetime]) -> Optional[str]:
    dt = as_utc(dt)
    return dt.astimezone(timezone.utc).isoformat() if dt else None


def note_dict(note: Note) -> dict:
    return {
        "id": note.id,
        "body": note.body,
        "created_at": iso(note.created_at),
        "updated_at": iso(note.updated_at),
    }


def project_dict(project: Project) -> dict:
    epoch = datetime.min.replace(tzinfo=timezone.utc)
    notes = sorted(
        project.notes,
        key=lambda n: (as_utc(n.created_at) or epoch, n.id),
        reverse=True,
    )
    last_note_at = notes[0].created_at if notes else None
    data = {
        "id": project.id,
        "name": project.name,
        "pitch": project.pitch,
        "status": project.status,
        "github_url": project.github_url,
        "preview_url": project.preview_url,
        "build_url": project.build_url,
        "credits_left": project.credits_left,
        "refill_url": project.refill_url,
        "launch_cmd": project.launch_cmd,
        "preview_newtab": bool(project.preview_newtab),
        "created_at": iso(project.created_at),
        "last_note_at": iso(last_note_at),
        "note_count": len(notes),
        "notes": [note_dict(n) for n in notes],
    }
    # Logins are plaintext: only ever sent to a local copy, never the hosted site.
    if _is_local_copy():
        data["logins_text"] = project.logins_text
    return data


def validate_status(status: str) -> str:
    if status not in STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Status must be one of: {', '.join(STATUSES)}",
        )
    return status


def latest_snapshot(connection: ApiConnection) -> Optional[ApiUsageSnapshot]:
    if not connection.snapshots:
        return None
    epoch = datetime.min.replace(tzinfo=timezone.utc)
    return max(
        connection.snapshots,
        key=lambda snap: (as_utc(snap.captured_at) or epoch, snap.id),
    )


def connection_dict(connection: ApiConnection) -> dict:
    try:
        config = json.loads(connection.config_json or "{}")
    except Exception:
        config = {}
    snapshot = latest_snapshot(connection)
    latest = None
    if snapshot:
        try:
            latest = json.loads(snapshot.data_json or "{}")
        except Exception:
            latest = None
    info = api_monitor.provider_info(connection.provider)
    return {
        "id": connection.id,
        "project_id": connection.project_id,
        "provider": connection.provider,
        "provider_name": info.get("name", connection.provider),
        "provider_short": info.get("short", connection.provider),
        "label": connection.label or info.get("name", connection.provider),
        "config": config,
        "has_secret": bool(connection.secret_encrypted),
        "enabled": bool(connection.enabled),
        "last_checked_at": iso(connection.last_checked_at),
        "last_ok": bool(connection.last_ok),
        "last_error": connection.last_error or "",
        "latest": latest,
        "latest_at": iso(snapshot.captured_at) if snapshot else None,
    }


def refresh_connection(connection: ApiConnection, session) -> bool:
    now = datetime.now(timezone.utc)
    try:
        try:
            config = json.loads(connection.config_json or "{}")
        except Exception:
            config = {}
        secret = (
            api_monitor.decrypt_secret(connection.secret_encrypted)
            if connection.secret_encrypted
            else ""
        )
        payload = api_monitor.fetch_usage(connection.provider, config, secret)
    except api_monitor.ProviderError as exc:
        connection.last_checked_at = now
        connection.last_ok = 0
        connection.last_error = str(exc)[:600]
        session.commit()
        return False
    except Exception:
        logger.exception(
            "API usage check failed for connection %s", connection.id
        )
        connection.last_checked_at = now
        connection.last_ok = 0
        connection.last_error = "Unexpected error while checking usage."
        session.commit()
        return False

    snapshot = ApiUsageSnapshot(
        connection_id=connection.id, data_json=json.dumps(payload)
    )
    session.add(snapshot)
    connection.last_checked_at = now
    connection.last_ok = 1
    connection.last_error = ""
    session.flush()
    snapshots = session.scalars(
        select(ApiUsageSnapshot)
        .where(ApiUsageSnapshot.connection_id == connection.id)
        .order_by(ApiUsageSnapshot.id.desc())
    ).all()
    for old in snapshots[30:]:
        session.delete(old)
    session.commit()
    return True


# --- App factory ------------------------------------------------------------


def _is_local_copy() -> bool:
    """True only on a local copy (DASHBOARD_LOCAL=1 or the packaged exe)."""
    return os.environ.get("DASHBOARD_LOCAL") == "1" or getattr(sys, "frozen", False)


def _require_local_monitor() -> None:
    """API keys live only on a local copy. The hosted site must never store,
    show, or use provider keys."""
    if not _is_local_copy():
        raise HTTPException(403, "API monitor is only available on the local copy.")


def create_app(static_dir: str) -> FastAPI:
    url = database_url()
    engine_kwargs = {"pool_pre_ping": True} if url.startswith("postgresql") else {}
    engine = create_engine(url, **engine_kwargs)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    Base.metadata.create_all(engine)

    # Lightweight migrations for databases created before logins_text existed.
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            cols = {
                row[0]
                for row in conn.execute(
                    text(
                        "SELECT column_name FROM information_schema.columns "
                        "WHERE table_name = 'projects'"
                    )
                ).fetchall()
            }
            if "logins_text" not in cols:
                conn.execute(
                    text("ALTER TABLE projects ADD COLUMN logins_text TEXT DEFAULT ''")
                )
                logger.info("Added projects.logins_text column")
            if "build_url" not in cols:
                conn.execute(
                    text("ALTER TABLE projects ADD COLUMN build_url TEXT DEFAULT ''")
                )
                logger.info("Added projects.build_url column")
            if "credits_left" not in cols:
                conn.execute(
                    text("ALTER TABLE projects ADD COLUMN credits_left INTEGER")
                )
                logger.info("Added projects.credits_left column")
            if "refill_url" not in cols:
                conn.execute(
                    text("ALTER TABLE projects ADD COLUMN refill_url TEXT DEFAULT ''")
                )
                logger.info("Added projects.refill_url column")
            if "launch_cmd" not in cols:
                conn.execute(
                    text("ALTER TABLE projects ADD COLUMN launch_cmd TEXT DEFAULT ''")
                )
                logger.info("Added projects.launch_cmd column")
            if "preview_newtab" not in cols:
                conn.execute(
                    text("ALTER TABLE projects ADD COLUMN preview_newtab INTEGER DEFAULT 0")
                )
                logger.info("Added projects.preview_newtab column")
            # Remove the abandoned encrypted-vault tables (were unused).
            conn.execute(text("DROP TABLE IF EXISTS logins"))
            conn.execute(text("DROP TABLE IF EXISTS vault"))

    # Heal entries where a local file path was typed into a URL field.
    with Session() as session:
        healed = 0
        for p in session.scalars(select(Project)).all():
            fixed = False
            for field in ("build_url", "preview_url", "refill_url"):
                value = (getattr(p, field) or "").strip()
                raw = None
                if value.lower().startswith("https://") and looks_like_windows_path(value[8:]):
                    raw = value[8:]
                elif looks_like_windows_path(value):
                    raw = value
                if raw is not None:
                    if field != "refill_url" and not (p.launch_cmd or "").strip():
                        p.launch_cmd = raw
                    setattr(p, field, "")
                    fixed = True
            if fixed:
                healed += 1
        if healed:
            session.commit()
            logger.info("Moved %d local path(s) out of URL fields", healed)

    # Seed on first run only.
    with Session() as session:
        count = session.scalar(select(func.count(Project.id)))
        if count == 0:
            seed = Project(
                name=SEED_PROJECT["name"],
                pitch=SEED_PROJECT["pitch"],
                status=SEED_PROJECT["status"],
                github_url=SEED_PROJECT["github_url"],
                preview_url=SEED_PROJECT["preview_url"],
            )
            session.add(seed)
            session.flush()
            session.add(Note(project_id=seed.id, body=SEED_PROJECT["note"]))
            session.commit()
            logger.info("Seeded database with %r", SEED_PROJECT["name"])

    app = FastAPI(title="App Building Dashboard")

    @app.middleware("http")
    async def no_cache_html_static(request, call_next):
        """Always revalidate the page and assets so UI updates reach the browser
        (Cloudflare/browser caching served stale CSS/JS before)."""
        response = await call_next(request)
        path = request.url.path
        if path == "/" or path.startswith("/static"):
            response.headers["Cache-Control"] = "no-cache"
        return response

    @app.get("/api/health")
    def health():
        with Session() as session:
            projects = session.scalar(select(func.count(Project.id)))
        return {"ok": True, "projects": projects}

    @app.get("/api/projects")
    def list_projects():
        with Session() as session:
            projects = session.scalars(select(Project)).all()
            return [project_dict(p) for p in projects]

    @app.post("/api/projects", status_code=201)
    def create_project(data: ProjectIn):
        status = validate_status(data.status)
        build, preview, refill, launch = _redirect_local_paths(
            (data.build_url or "").strip(),
            (data.preview_url or "").strip(),
            (data.refill_url or "").strip(),
            (data.launch_cmd or "").strip(),
        )
        with Session() as session:
            project = Project(
                name=data.name.strip(),
                pitch=data.pitch.strip(),
                status=status,
                github_url=normalize_url(data.github_url),
                preview_url=normalize_url(preview),
                build_url=normalize_url(build),
                logins_text=data.logins_text.strip() if _is_local_copy() else "",
                credits_left=data.credits_left,
                refill_url=normalize_url(refill),
                launch_cmd=launch,
                preview_newtab=1 if data.preview_newtab else 0,
            )
            session.add(project)
            session.commit()
            session.refresh(project)
            return project_dict(project)

    @app.put("/api/projects/{project_id}")
    def update_project(project_id: int, data: ProjectIn):
        status = validate_status(data.status)
        build, preview, refill, launch = _redirect_local_paths(
            (data.build_url or "").strip(),
            (data.preview_url or "").strip(),
            (data.refill_url or "").strip(),
            (data.launch_cmd or "").strip(),
        )
        with Session() as session:
            project = session.get(Project, project_id)
            if not project:
                raise HTTPException(404, "Project not found")
            project.name = data.name.strip()
            project.pitch = data.pitch.strip()
            project.status = status
            project.github_url = normalize_url(data.github_url)
            project.preview_url = normalize_url(preview)
            project.build_url = normalize_url(build)
            project.logins_text = (
                data.logins_text.strip() if _is_local_copy() else project.logins_text
            )
            project.credits_left = data.credits_left
            project.refill_url = normalize_url(refill)
            project.launch_cmd = launch
            project.preview_newtab = 1 if data.preview_newtab else 0
            session.commit()
            session.refresh(project)
            return project_dict(project)

    @app.delete("/api/projects/{project_id}", status_code=204)
    def delete_project(project_id: int):
        with Session() as session:
            project = session.get(Project, project_id)
            if not project:
                raise HTTPException(404, "Project not found")
            session.delete(project)
            session.commit()

    @app.post("/api/projects/{project_id}/notes", status_code=201)
    def add_note(project_id: int, data: NoteIn):
        body = data.body.strip()
        if not body:
            raise HTTPException(400, "Note body cannot be empty")
        with Session() as session:
            project = session.get(Project, project_id)
            if not project:
                raise HTTPException(404, "Project not found")
            note = Note(project_id=project_id, body=body)
            session.add(note)
            session.commit()
            session.refresh(note)
            return note_dict(note)

    @app.put("/api/notes/{note_id}")
    def update_note(note_id: int, data: NoteIn):
        body = data.body.strip()
        if not body:
            raise HTTPException(400, "Note body cannot be empty")
        with Session() as session:
            note = session.get(Note, note_id)
            if not note:
                raise HTTPException(404, "Note not found")
            note.body = body
            note.updated_at = datetime.now(timezone.utc)
            session.commit()
            session.refresh(note)
            return note_dict(note)

    @app.delete("/api/notes/{note_id}", status_code=204)
    def delete_note(note_id: int):
        with Session() as session:
            note = session.get(Note, note_id)
            if not note:
                raise HTTPException(404, "Note not found")
            session.delete(note)
            session.commit()

    # --- API usage monitor ---------------------------------------------------

    @app.get("/api/providers")
    def list_providers():
        _require_local_monitor()
        return api_monitor.provider_metadata()

    @app.get("/api/connections")
    def list_connections():
        _require_local_monitor()
        with Session() as session:
            connections = session.scalars(
                select(ApiConnection).order_by(
                    ApiConnection.project_id, ApiConnection.id
                )
            ).all()
            return [connection_dict(c) for c in connections]

    @app.post("/api/projects/{project_id}/connections", status_code=201)
    def create_connection(project_id: int, data: ApiConnectionIn):
        _require_local_monitor()
        with Session() as session:
            project = session.get(Project, project_id)
            if not project:
                raise HTTPException(404, "Project not found")
            try:
                config, secret = api_monitor.validate_connection(
                    data.provider, data.config or {}, data.secret
                )
            except ValueError as exc:
                raise HTTPException(400, str(exc))
            info = api_monitor.provider_info(data.provider)
            label = (data.label or "").strip()[:120] or info.get(
                "name", data.provider
            )
            try:
                encrypted = (
                    api_monitor.encrypt_secret(secret) if secret else ""
                )
            except RuntimeError as exc:
                raise HTTPException(500, str(exc))
            connection = ApiConnection(
                project_id=project_id,
                provider=data.provider,
                label=label,
                config_json=json.dumps(config),
                secret_encrypted=encrypted,
                enabled=1 if data.enabled else 0,
            )
            session.add(connection)
            session.commit()
            session.refresh(connection)
            refresh_connection(connection, session)
            return connection_dict(connection)

    @app.put("/api/connections/{connection_id}")
    def update_connection(connection_id: int, data: ApiConnectionIn):
        _require_local_monitor()
        with Session() as session:
            connection = session.get(ApiConnection, connection_id)
            if not connection:
                raise HTTPException(404, "API connection not found")
            same_provider = data.provider == connection.provider
            existing_secret_ok = (
                bool(connection.secret_encrypted) and same_provider
            )
            try:
                config, secret = api_monitor.validate_connection(
                    data.provider,
                    data.config or {},
                    data.secret,
                    existing_secret_ok=existing_secret_ok,
                )
            except ValueError as exc:
                raise HTTPException(400, str(exc))
            info = api_monitor.provider_info(data.provider)
            connection.provider = data.provider
            connection.label = (data.label or "").strip()[:120] or info.get(
                "name", data.provider
            )
            connection.config_json = json.dumps(config)
            connection.enabled = 1 if data.enabled else 0
            if secret:
                try:
                    connection.secret_encrypted = api_monitor.encrypt_secret(
                        secret
                    )
                except RuntimeError as exc:
                    raise HTTPException(500, str(exc))
            elif not same_provider or not info.get("secret_required"):
                connection.secret_encrypted = ""
            session.commit()
            session.refresh(connection)
            refresh_connection(connection, session)
            return connection_dict(connection)

    @app.delete("/api/connections/{connection_id}", status_code=204)
    def delete_connection(connection_id: int):
        _require_local_monitor()
        with Session() as session:
            connection = session.get(ApiConnection, connection_id)
            if not connection:
                raise HTTPException(404, "API connection not found")
            session.delete(connection)
            session.commit()

    @app.post("/api/connections/{connection_id}/refresh")
    def refresh_one_connection(connection_id: int):
        _require_local_monitor()
        with Session() as session:
            connection = session.get(ApiConnection, connection_id)
            if not connection:
                raise HTTPException(404, "API connection not found")
            refresh_connection(connection, session)
            return connection_dict(connection)

    @app.post("/api/projects/{project_id}/connections/refresh")
    def refresh_project_connections(project_id: int):
        _require_local_monitor()
        with Session() as session:
            project = session.get(Project, project_id)
            if not project:
                raise HTTPException(404, "Project not found")
            connections = session.scalars(
                select(ApiConnection)
                .where(ApiConnection.project_id == project_id)
                .order_by(ApiConnection.id)
            ).all()
            for connection in connections:
                refresh_connection(connection, session)
            return [connection_dict(c) for c in connections]

    @app.post("/api/connections/refresh-stale")
    def refresh_stale_connections():
        _require_local_monitor()
        cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
        with Session() as session:
            connections = session.scalars(
                select(ApiConnection).where(ApiConnection.enabled == 1)
            ).all()
            for connection in connections:
                if connection.provider == "manual":
                    continue
                checked = as_utc(connection.last_checked_at)
                if checked is None or checked < cutoff:
                    refresh_connection(connection, session)
            all_connections = session.scalars(
                select(ApiConnection).order_by(
                    ApiConnection.project_id, ApiConnection.id
                )
            ).all()
            return [connection_dict(c) for c in all_connections]

    # --- Local launcher (only active on a local copy of the dashboard) --------
    # Always enabled for the packaged desktop exe; flag-gated for web copies.

    LOCAL_LAUNCH = os.environ.get("DASHBOARD_LOCAL") == "1" or getattr(sys, "frozen", False)

    # --- Embedded-page proxy ---------------------------------------------------
    # Fetches a page, strips the "don't embed me" headers, rewrites relative
    # links to absolute, and serves it so the panel iframe can display sites
    # that would otherwise refuse to be framed.

    PROXY_UA = (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    )
    PROXY_MAX_BYTES = 8 * 1024 * 1024

    def _host_allows_proxy(hostname: str, allow_private: bool) -> bool:
        """SSRF guard for the PUBLIC site: private/local addresses are blocked.
        The desktop exe (runs on the owner's machine only) allows them, since
        previewing local apps is the whole point there."""
        if allow_private:
            return True
        try:
            infos = socket.getaddrinfo(hostname, None)
        except Exception:
            return False
        for info in infos:
            try:
                ip = ipaddress.ip_address(info[4][0])
            except ValueError:
                return False
            if (
                ip.is_private
                or ip.is_loopback
                or ip.is_link_local
                or ip.is_reserved
                or ip.is_multicast
                or ip.is_unspecified
            ):
                return False
        return True

    def _rewrite_html(html: str, base_url: str) -> str:
        """Best-effort: make relative links absolute so the framed page loads
        its assets from the original site."""

        def fix(match: "re.Match[str]") -> str:
            attr, quote, value = match.group(1), match.group(2), match.group(3)
            lowered = value.strip().lower()
            if lowered.startswith(("#", "data:", "mailto:", "javascript:", "about:")):
                return match.group(0)
            absolute = urllib.parse.urljoin(base_url, value.strip())
            return f'{attr.lower()}={quote}{absolute}{quote}'

        html = re.sub(
            r'\b(src|href|action)\s*=\s*(["\'])(.*?)\2',
            fix,
            html,
            flags=re.I,
        )
        # CSP can also be declared inside the page itself.
        html = re.sub(
            r"<meta[^>]+http-equiv\s*=\s*[\"']content-security-policy[\"'][^>]*>",
            "",
            html,
            flags=re.I,
        )
        return html

    @app.get("/proxy")
    def proxy_page(url: str):
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in ("http", "https"):
            raise HTTPException(400, "Only http(s) pages can be proxied")
        if parsed.username or parsed.password:
            raise HTTPException(400, " URLs with credentials cannot be proxied")
        hostname = parsed.hostname or ""
        if not hostname:
            raise HTTPException(400, "No address to fetch")
        # A "hostname" without a dot is a machine name, not a website
        # (e.g. a Windows drive letter from a pasted file path).
        if "." not in hostname and not (hostname == "localhost" and LOCAL_LAUNCH):
            raise HTTPException(400, "That doesn't look like a web address")
        if not _host_allows_proxy(hostname, LOCAL_LAUNCH):
            # localhost / private addresses only exist on someone's own
            # computer — explain instead of a cryptic refusal.
            html = """<!doctype html><html><head><meta charset="utf-8">
<style>body{background:#15110d;color:#f1e9dc;font-family:system-ui,sans-serif;
display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
.box{text-align:center;max-width:540px;padding:30px}
h1{font-size:20px;font-weight:600} p{color:#a2947f;line-height:1.6;font-size:15px}
code{background:#272019;padding:2px 7px;border-radius:5px;color:#ffc163}</style></head>
<body><div class="box"><h1>This page lives on a private computer</h1>
<p>The address <b>"""
            html += urllib.parse.quote(url)
            html += """</b> points at someone&rsquo;s own machine (like <code>localhost</code>),<br>
so it only opens in the <b>desktop dashboard app</b> on that computer &mdash;<br>
not on this public website.</p>
<p style="font-size:13px;color:#6f6454">If that computer is yours: open the dashboard exe there and click Preview.</p>
</div></body></html>"""
            return Response(content=html, media_type="text/html")
        headers = {
            "User-Agent": PROXY_UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        }
        try:
            resp = httpx.get(
                url, headers=headers, follow_redirects=True, timeout=15.0
            )
        except httpx.ConnectError as exc:
            # App on this machine isn't running — friendly waiting page
            # that reloads itself every few seconds until it's up.
            safe_url = urllib.parse.quote(url)
            html = f"""<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="refresh" content="5">
<style>body{{background:#15110d;color:#f1e9dc;font-family:system-ui,sans-serif;
display:flex;align-items:center;justify-content:center;height:100vh;margin:0}}
.box{{text-align:center;max-width:520px;padding:30px}}
.dot{{width:14px;height:14px;border-radius:50%;background:#f5a62b;display:inline-block;
animation:pulse 1.2s ease-in-out infinite}} @keyframes pulse{{0%,100%{{opacity:.3}}50%{{opacity:1}}}}
h1{{font-size:20px;font-weight:600}} p{{color:#a2947f;line-height:1.6;font-size:15px}}
code{{background:#272019;padding:2px 7px;border-radius:5px;color:#ffc163}}</style></head>
<body><div class="box"><span class="dot"></span>
<h1>This app isn&rsquo;t running yet</h1>
<p>Click <b>&#9654; Run</b> on its card in the dashboard, then give it a few seconds.<br>
This panel will connect automatically.</p>
<p style="font-size:12px;color:#6f6454">{safe_url}</p></div></body></html>"""
            return Response(content=html, media_type="text/html")
        except Exception as exc:
            raise HTTPException(502, f"Could not fetch the page: {exc}")
        if len(resp.content) > PROXY_MAX_BYTES:
            raise HTTPException(502, "Page too large to display here")
        ctype = resp.headers.get("content-type", "text/html")
        if "text/html" not in ctype.lower():
            return Response(content=resp.content, media_type=ctype)
        final_url = str(resp.url)
        html = _rewrite_html(resp.text, final_url)
        return Response(content=html, media_type="text/html")

    @app.get("/api/config")
    def get_config():
        return {"local_launch": LOCAL_LAUNCH}

    @app.post("/api/launch/{project_id}")
    def launch_project(project_id: int):
        if not LOCAL_LAUNCH:
            raise HTTPException(
                403, "Launching only works on a local copy of the dashboard"
            )
        with Session() as session:
            project = session.get(Project, project_id)
            if not project or not (project.launch_cmd or "").strip():
                raise HTTPException(404, "No local launch command set for this project")
            path = project.launch_cmd.strip()
        if not os.path.isfile(path):
            raise HTTPException(400, f"File not found on this computer: {path}")
        if not path.lower().endswith((".bat", ".cmd", ".exe", ".sh", ".command")):
            raise HTTPException(400, "Only .bat, .cmd or .exe files can be launched")
        cwd = os.path.dirname(path) or None
        try:
            if os.name == "nt":
                # New console window, detached from the dashboard server.
                subprocess.Popen(
                    ["cmd", "/c", "start", "", path],
                    cwd=cwd,
                    creationflags=subprocess.CREATE_NEW_CONSOLE,
                )
            else:
                subprocess.Popen([path], cwd=cwd)
        except Exception as exc:
            raise HTTPException(500, f"Could not launch: {exc}")
        return {"ok": True, "launched": os.path.basename(path)}

    app.mount("/static", StaticFiles(directory=static_dir), name="static")

    @app.api_route("/", methods=["GET", "HEAD"])
    def index():
        return FileResponse(os.path.join(static_dir, "index.html"))

    @app.api_route("/favicon.ico", methods=["GET", "HEAD"])
    def favicon():
        return FileResponse(
            os.path.join(static_dir, "favicon.svg"), media_type="image/svg+xml"
        )

    return app


STATIC_DIR = os.path.join(getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__))), "static")
app = create_app(STATIC_DIR)
