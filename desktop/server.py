"""The site and the API in one process, for the desktop application."""

import getpass
import logging
import mimetypes
import secrets
import threading
import time
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.api.auth import set_cookie
from app.db.session import get_engine
from app.main import create_app
from app.models import DatasetVersion, PreprocessingConfig, TrainingRun, User
from app.services import auth
from app.workers import local, tasks, training

logger = logging.getLogger(__name__)

HOST = "127.0.0.1"
# The browser keeps settings such as seen hints per address, so the port should not change.
PORT = 47815

# Windows takes the types from its registry, where other programs sometimes spoil them.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")


def migrate(migrations: Path) -> None:
    config = Config()
    config.set_main_option("script_location", str(migrations).replace("%", "%%"))
    command.upgrade(config, "head")


def _sign_in(session: Session) -> auth.AuthSession:
    """There is one user, who does not need a password on their own computer."""
    user = session.scalar(select(User).order_by(User.created_at).limit(1))
    if user is not None:
        return auth.open_session(session, user)
    try:
        name = getpass.getuser()[:100]
    except (OSError, KeyError, ImportError):
        name = ""
    return auth.register(
        session, "local@neuroforge.app", name or "Пользователь", secrets.token_hex(32)
    )


def build(site: Path, key: str) -> FastAPI:
    """`key` is the secret in the address of the window. Without it other programs and web
    pages could sign in as the user."""
    app = create_app()

    @app.get("/open", include_in_schema=False)
    def open_window(request: Request) -> RedirectResponse:
        if not secrets.compare_digest(request.query_params.get("key", "").encode(), key.encode()):
            raise HTTPException(403)
        response = RedirectResponse("/", status_code=303)
        with Session(get_engine(), expire_on_commit=False) as session:
            set_cookie(response, _sign_in(session))
        return response

    root = site.resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def read_site(path: str) -> FileResponse:
        if path.startswith("api/"):
            raise HTTPException(404)
        file = (root / path).resolve()
        if file.is_file() and file.is_relative_to(root):
            return FileResponse(file)
        # Addresses of pages are known only to the interface.
        return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})

    return app


def resume_work() -> None:
    """Continue what was waiting when the program was closed."""
    with Session(get_engine()) as session:
        for model, task in (
            (DatasetVersion, tasks.analyse_dataset),
            (PreprocessingConfig, tasks.prepare_dataset),
        ):
            for item in session.scalars(select(model.id).where(model.status == "processing")):
                task.delay(str(item))
    training.queue_waiting()


def pause_work(timeout: float = 20) -> None:
    """Pause the running training, so that it can be continued after the next start."""
    local.shutdown()
    running = select(func.count()).select_from(TrainingRun).where(TrainingRun.status == "running")
    with Session(get_engine()) as session:
        session.execute(
            update(TrainingRun)
            .where(TrainingRun.status == "running", TrainingRun.command.is_(None))
            .values(command="pause")
        )
        session.commit()
        deadline = time.monotonic() + timeout
        while session.scalar(running) and time.monotonic() < deadline:
            time.sleep(0.1)


class Server:
    def __init__(self, site: Path, port: int = PORT):
        self.key = secrets.token_urlsafe(32)
        self._config = uvicorn.Config(
            build(site, self.key),
            host=HOST,
            port=port,
            lifespan="off",
            log_config=None,
            access_log=False,
        )
        try:
            self._socket = self._config.bind_socket()
        except SystemExit:
            # Another program has taken the port.
            self._config.port = 0
            self._socket = self._config.bind_socket()
        self._server = uvicorn.Server(self._config)
        self._thread = threading.Thread(
            target=self._server.run, kwargs={"sockets": [self._socket]}, daemon=True
        )

    @property
    def address(self) -> str:
        return f"http://{HOST}:{self._socket.getsockname()[1]}/open?key={self.key}"

    def start(self) -> None:
        self._thread.start()
        while not self._server.started:
            if not self._thread.is_alive():
                raise RuntimeError("The server did not start")
            time.sleep(0.05)

    def stop(self) -> None:
        self._server.should_exit = True
        # Do not wait for an open window.
        self._server.force_exit = True
        self._thread.join(5)
