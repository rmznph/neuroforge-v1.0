"""Check the desktop application without its window.

    python desktop/check.py                                 the source code
    python desktop/check.py build/dist/NEUROFORGE/NEUROFORGE.exe    the built program

It uses a temporary folder for the data. Needs only the standard library.
"""

import http.cookiejar
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import e2e  # noqa: E402

PROGRAM = [str(Path(sys.argv[1]).resolve())] if len(sys.argv) > 1 else None
COMMAND = PROGRAM or [sys.executable, str(ROOT / "desktop/main.py")]


def wait(condition, what, seconds=90):
    deadline = time.monotonic() + seconds
    while not (result := condition()):
        assert time.monotonic() < deadline, f"Timed out: {what}"
        time.sleep(0.1)
    return result


def status_of(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


class Program:
    started = []

    def __init__(self, folder):
        self.folder = folder
        env = {**os.environ, "NEUROFORGE_DATA": str(folder)}
        self.process = subprocess.Popen([*COMMAND, "--serve"], env=env, cwd=folder)
        self.started.append(self.process)
        file = folder / "address.json"

        def address():
            assert self.process.poll() is None, "The program has ended"
            try:
                return json.loads(file.read_text("utf-8"))["address"]
            except (OSError, ValueError):
                return None

        started = time.monotonic()
        self.address = wait(address, "start")
        print(f"started in {time.monotonic() - started:.1f} s")
        self.site = self.address.partition("/open?")[0]

    def sign_in(self):
        """Open the address like the window does, and return an access token."""
        jar = urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        opener = urllib.request.build_opener(jar)
        page = opener.open(self.address, timeout=30).read().decode()
        assert '<div id="root">' in page
        request = urllib.request.Request(f"{self.site}/api/v1/auth/refresh", method="POST")
        session = json.load(opener.open(request, timeout=30))
        assert session["is_local"]
        return session["access_token"]

    def close(self):
        (self.folder / "stop").touch()
        assert self.process.wait(40) == 0


def check(folder):
    program = Program(folder)
    assert status_of(f"{program.site}/open?key=wrong") == 403
    assert status_of(f"{program.site}/api/v1/projects") == 401
    assert status_of(f"{program.site}/api/v1/nothing") == 404
    assert status_of(f"{program.site}/projects/some-page") == 200
    script = next(line for line in _page(program.site).splitlines() if "module" in line)
    source = script.partition('src="')[2].partition('"')[0]
    with urllib.request.urlopen(program.site + source, timeout=10) as response:
        assert "javascript" in response.headers["Content-Type"]

    e2e.SITE = program.site
    model = e2e.main(program.sign_in(), engines=("numpy",))

    # Closing the program pauses the training, the next start allows to continue it.
    config = {"epochs": 10_000}
    body = {"model_id": model, "version_number": 1, "engine": "numpy", "config": config}
    first = e2e.ask("POST", "/training-runs", body)["id"]
    second = e2e.ask("POST", "/training-runs", body)["id"]
    wait(lambda: e2e.ask("GET", f"/training-runs/{first}")["epochs_done"] > 100, "training")
    try:
        extra = e2e.ask("POST", "/training-runs", {**body, "engine": "pytorch"})
        assert not PROGRAM, "PyTorch is not in the program"
        e2e.call("DELETE", f"/training-runs/{extra['id']}")
    except urllib.error.HTTPError as error:
        assert error.code == 409
    program.close()

    program = Program(folder)
    e2e.SITE = program.site
    e2e.headers["Authorization"] = f"Bearer {program.sign_in()}"
    paused = e2e.ask("GET", f"/training-runs/{first}")
    assert paused["status"] == "paused" and paused["epochs_done"] > 100, paused
    # The one that was waiting starts by itself.
    wait(lambda: e2e.ask("GET", f"/training-runs/{second}")["status"] == "running", "queue")
    e2e.ask("POST", f"/training-runs/{second}/stop")
    e2e.ask("POST", f"/training-runs/{first}/resume")
    wait(
        lambda: e2e.ask("GET", f"/training-runs/{first}")["epochs_done"] > paused["epochs_done"],
        "continued training",
    )

    # A second copy only shows the first one and ends.
    env = {**os.environ, "NEUROFORGE_DATA": str(folder), "BROWSER": "true"}
    assert subprocess.run([*COMMAND, "--serve"], env=env, timeout=60).returncode == 0

    # A killed program leaves the data whole.
    program.process.kill()
    program.process.wait()
    (folder / "address.json").unlink()
    program = Program(folder)
    e2e.SITE = program.site
    e2e.headers["Authorization"] = f"Bearer {program.sign_in()}"
    lost = e2e.ask("GET", f"/training-runs/{first}")
    assert lost["status"] == "failed" and lost["can_resume"], lost
    program.close()
    print("ok")


def _page(site):
    with urllib.request.urlopen(site, timeout=10) as response:
        return response.read().decode().replace("<script", "\n<script")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="neuroforge данные ") as name:
        folder = Path(name)
        try:
            check(folder)
        except BaseException:
            log = folder / "neuroforge.log"
            if log.exists():
                print(log.read_text("utf-8")[-6000:])
            raise
        finally:
            for process in Program.started:
                process.kill()
                process.wait()
