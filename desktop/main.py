"""NEUROFORGE as an ordinary program: a window with the site, without Docker and a browser.

python desktop/main.py              open the window
python desktop/main.py --serve      only the server, for desktop/check.py: it finds the
                                    address in address.json and ends with the file "stop"
"""

import json
import logging
import os
import secrets
import sys
import time
import webbrowser
from logging.handlers import RotatingFileHandler
from pathlib import Path

NAME = "NEUROFORGE"
FROZEN = getattr(sys, "frozen", False)
# PyInstaller puts the files that are not code into this folder.
ROOT = Path(getattr(sys, "_MEIPASS", "")) if FROZEN else Path(__file__).resolve().parents[1]
SITE = ROOT / ("site" if FROZEN else "frontend/dist")
MIGRATIONS = ROOT / ("migrations" if FROZEN else "backend/alembic")

logger = logging.getLogger("desktop")


def data_folder() -> Path:
    if chosen := os.environ.get("NEUROFORGE_DATA"):
        folder = Path(chosen)
    elif sys.platform == "win32":
        folder = Path(os.environ["LOCALAPPDATA"]) / NAME
    else:
        folder = Path.home() / ".local/share/neuroforge"
    folder.mkdir(parents=True, exist_ok=True)
    return folder.resolve()


def start_log(folder: Path) -> None:
    # A program with a window has no console.
    handler = RotatingFileHandler(
        folder / "neuroforge.log", maxBytes=1_000_000, backupCount=2, encoding="utf-8"
    )
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[handler])


def lock(folder: Path):
    """An open file that only one running copy can lock, or None if there is one already."""
    file = open(folder / "neuroforge.lock", "a+b")  # noqa: SIM115  open until the exit
    try:
        if sys.platform == "win32":
            import msvcrt

            file.seek(0)
            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        file.close()
        return None
    return file


def tell(text: str) -> None:
    """A message that waits for OK."""
    logger.info(text)
    if sys.platform == "win32":
        import ctypes

        ctypes.windll.user32.MessageBoxW(None, text, NAME, 0x40)
    elif sys.stdin and sys.stdin.isatty():
        input(f"{text}\n")


def show(address: str, folder: Path) -> None:
    """Show the site and return when the user closes it."""
    try:
        import webview

        # The only modern engine on Windows. The old one cannot show the site.
        engine = "edgechromium" if sys.platform == "win32" else None
        webview.settings["ALLOW_DOWNLOADS"] = True
        # Only for desktop/check_window.py.
        if port := os.environ.get("NEUROFORGE_DEBUG_PORT"):
            webview.settings["REMOTE_DEBUGGING_PORT"] = int(port)
        window = webview.create_window(
            NAME, address, width=1360, height=860, min_size=(900, 600), background_color="#090b14"
        )
        suits = []

        def check() -> None:
            suits.append(engine is None or webview.renderer == engine)
            if not suits[0]:
                window.destroy()

        webview.start(check, private_mode=False, storage_path=str(folder / "window"))
        if suits and suits[0]:
            return
        logger.warning("Microsoft Edge WebView2 is not installed")
    except Exception:
        logger.exception("The window could not be opened")
    webbrowser.open(address)
    tell("NEUROFORGE открыт в браузере.\n\nНажмите ОК, когда закончите: программа закроется.")


def main() -> None:
    folder = data_folder()
    start_log(folder)
    address_file = folder / "address.json"
    guard = lock(folder)
    if guard is None:
        try:
            webbrowser.open(json.loads(address_file.read_text("utf-8"))["address"])
        except (OSError, ValueError):
            tell("NEUROFORGE уже запускается. Подождите немного.")
        return

    # The settings of the server version must not get in the way, so these come first.
    os.environ["DATA_DIR"] = str(folder)
    os.environ["COOKIE_SECURE"] = "false"
    os.environ["JWT_SECRET"] = secrets.token_hex(32)
    if not FROZEN:
        sys.path[:0] = [str(ROOT / "backend"), str(Path(__file__).parent)]
    import server

    server.migrate(MIGRATIONS)
    site = server.Server(SITE)
    site.start()
    server.resume_work()
    address_file.write_text(json.dumps({"address": site.address}), "utf-8")
    logger.info("Started")
    try:
        if "--serve" in sys.argv:
            stop = folder / "stop"
            while not stop.exists():
                time.sleep(0.2)
            stop.unlink()
        else:
            show(site.address, folder)
    finally:
        address_file.unlink(missing_ok=True)
        server.pause_work()
        site.stop()
        logger.info("Finished")
    logging.shutdown()
    # Threads with unfinished work must not keep the process.
    os._exit(0)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        logger.exception("The program failed")
        tell(f"NEUROFORGE не смог запуститься.\n\n{type(error).__name__}: {error}")
        raise SystemExit(1) from error
