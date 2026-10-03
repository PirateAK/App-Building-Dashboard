"""App Building Dashboard — FastAPI backend with persistent Neon Postgres storage."""

import logging
import os
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException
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


def database_url() -> str:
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
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    notes: Mapped[list["Note"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="Note.created_at.desc(), Note.id.desc()",
    )

    logins: Mapped[list["Login"]] = relationship(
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


class Login(Base):
    """Encrypted credential entry. `ciphertext` is an opaque AES-GCM blob produced
    in the browser with a passphrase-derived key; the server never sees plaintext."""

    __tablename__ = "logins"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE")
    )
    ciphertext: Mapped[str] = mapped_column(Text)
    iv: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    project: Mapped[Project] = relationship(back_populates="logins")


class Vault(Base):
    """Singleton row (id=1) holding the PBKDF2 salt + optional passphrase hint."""

    __tablename__ = "vault"

    id: Mapped[int] = mapped_column(primary_key=True)
    salt: Mapped[str] = mapped_column(String(64))
    hint: Mapped[str] = mapped_column(Text, default="")


# --- Pydantic schemas -------------------------------------------------------


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    pitch: str = ""
    status: str = "Idea"
    github_url: str = ""
    preview_url: str = ""


class NoteIn(BaseModel):
    body: str = Field(min_length=1)


class VaultIn(BaseModel):
    salt: str = Field(min_length=1, max_length=64)
    hint: str = ""


class LoginIn(BaseModel):
    ciphertext: str = Field(min_length=1)
    iv: str = Field(min_length=1, max_length=32)


# --- Helpers ----------------------------------------------------------------


def normalize_url(value: str) -> str:
    value = (value or "").strip()
    if value and not value.startswith(("http://", "https://")):
        value = "https://" + value
    return value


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


def login_dict(login: Login) -> dict:
    return {
        "id": login.id,
        "project_id": login.project_id,
        "ciphertext": login.ciphertext,
        "iv": login.iv,
        "created_at": iso(login.created_at),
        "updated_at": iso(login.updated_at),
    }


def project_dict(project: Project) -> dict:
    epoch = datetime.min.replace(tzinfo=timezone.utc)
    notes = sorted(
        project.notes,
        key=lambda n: (as_utc(n.created_at) or epoch, n.id),
        reverse=True,
    )
    last_note_at = notes[0].created_at if notes else None
    return {
        "id": project.id,
        "name": project.name,
        "pitch": project.pitch,
        "status": project.status,
        "github_url": project.github_url,
        "preview_url": project.preview_url,
        "created_at": iso(project.created_at),
        "last_note_at": iso(last_note_at),
        "note_count": len(notes),
        "login_count": len(project.logins),
        "notes": [note_dict(n) for n in notes],
    }


def validate_status(status: str) -> str:
    if status not in STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Status must be one of: {', '.join(STATUSES)}",
        )
    return status


# --- App factory ------------------------------------------------------------


def create_app(static_dir: str) -> FastAPI:
    url = database_url()
    engine_kwargs = {"pool_pre_ping": True} if url.startswith("postgresql") else {}
    engine = create_engine(url, **engine_kwargs)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    Base.metadata.create_all(engine)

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
        with Session() as session:
            project = Project(
                name=data.name.strip(),
                pitch=data.pitch.strip(),
                status=status,
                github_url=normalize_url(data.github_url),
                preview_url=normalize_url(data.preview_url),
            )
            session.add(project)
            session.commit()
            session.refresh(project)
            return project_dict(project)

    @app.put("/api/projects/{project_id}")
    def update_project(project_id: int, data: ProjectIn):
        status = validate_status(data.status)
        with Session() as session:
            project = session.get(Project, project_id)
            if not project:
                raise HTTPException(404, "Project not found")
            project.name = data.name.strip()
            project.pitch = data.pitch.strip()
            project.status = status
            project.github_url = normalize_url(data.github_url)
            project.preview_url = normalize_url(data.preview_url)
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

    # --- Encrypted logins vault (server stores opaque blobs only) -------------

    @app.get("/api/vault")
    def get_vault():
        with Session() as session:
            v = session.get(Vault, 1)
            return {"salt": v.salt if v else None, "hint": (v.hint if v else "") or ""}

    @app.put("/api/vault")
    def set_vault(data: VaultIn):
        with Session() as session:
            v = session.get(Vault, 1)
            if not v:
                v = Vault(id=1, salt=data.salt, hint=data.hint)
                session.add(v)
            else:
                v.salt = data.salt
                v.hint = data.hint
            session.commit()
            return {"salt": v.salt, "hint": v.hint}

    @app.get("/api/logins")
    def list_all_logins():
        """All encrypted entries (used for passphrase change / re-encryption)."""
        with Session() as session:
            rows = session.scalars(select(Login)).all()
            return [login_dict(l) for l in rows]

    @app.get("/api/projects/{project_id}/logins")
    def list_logins(project_id: int):
        with Session() as session:
            if not session.get(Project, project_id):
                raise HTTPException(404, "Project not found")
            epoch = datetime.min.replace(tzinfo=timezone.utc)
            rows = session.scalars(
                select(Login).where(Login.project_id == project_id)
            ).all()
            rows.sort(
                key=lambda l: (as_utc(l.created_at) or epoch, l.id), reverse=True
            )
            return [login_dict(l) for l in rows]

    @app.post("/api/projects/{project_id}/logins", status_code=201)
    def create_login(project_id: int, data: LoginIn):
        with Session() as session:
            if not session.get(Project, project_id):
                raise HTTPException(404, "Project not found")
            login = Login(project_id=project_id, ciphertext=data.ciphertext, iv=data.iv)
            session.add(login)
            session.commit()
            session.refresh(login)
            return login_dict(login)

    @app.put("/api/logins/{login_id}")
    def update_login(login_id: int, data: LoginIn):
        with Session() as session:
            login = session.get(Login, login_id)
            if not login:
                raise HTTPException(404, "Login not found")
            login.ciphertext = data.ciphertext
            login.iv = data.iv
            login.updated_at = datetime.now(timezone.utc)
            session.commit()
            session.refresh(login)
            return login_dict(login)

    @app.delete("/api/logins/{login_id}", status_code=204)
    def delete_login(login_id: int):
        with Session() as session:
            login = session.get(Login, login_id)
            if not login:
                raise HTTPException(404, "Login not found")
            session.delete(login)
            session.commit()

    app.mount("/static", StaticFiles(directory=static_dir), name="static")

    @app.get("/")
    def index():
        return FileResponse(os.path.join(static_dir, "index.html"))

    return app


STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
app = create_app(STATIC_DIR)
