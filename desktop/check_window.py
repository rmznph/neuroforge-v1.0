"""Check the window of the installed program on Windows, from the example to an answer.

    python desktop/check_window.py path\\to\\NEUROFORGE.exe folder-for-pictures

Needs `pip install playwright`, without its browsers: it connects to the real window.
"""

import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

PROGRAM = Path(sys.argv[1]).resolve()
PICTURES = Path(sys.argv[2]).resolve()
PORT = 9333


def connect(playwright, process):
    """The page of the window. It appears a little later than the window itself."""
    deadline = time.monotonic() + 90
    while True:
        assert process.poll() is None, "The program has ended"
        found = "nothing"
        try:
            browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{PORT}")
            pages = [page for context in browser.contexts for page in context.pages]
            for page in pages:
                if page.url.startswith("http://127.0.0.1:"):
                    return page
            found = [page.url for page in pages]
            browser.close()
        except Error as error:
            found = error.message.splitlines()[0]
        assert time.monotonic() < deadline, f"The window did not open: {found}"
        time.sleep(1)


def walk(page):
    def shot(name):
        page.screenshot(path=PICTURES / f"{name}.png")

    def click(name, role="button"):
        page.get_by_role(role, name=name).first.click()

    page.set_default_timeout(30_000)
    page.get_by_role("button", name="Начать с примера").wait_for()
    assert page.get_by_role("button", name="Выйти").count() == 0
    shot("1-start")
    click("Начать с примера")
    click("Перейти к подготовке", "link")
    click("Подготовить данные")
    click("Собрать сеть", "link")
    page.get_by_label("Название").fill("Определитель ирисов")
    click("Создать модель")
    page.get_by_text("Сеть готова к обучению").wait_for()
    shot("2-network")
    click("К обучению", "link")
    page.get_by_role("button", name="Начать обучение").wait_for()
    assert page.get_by_text("PyTorch").count() == 0
    click("Начать обучение")
    page.get_by_text("Завершено").first.wait_for()
    shot("3-trained")
    click("Сохранить модель")
    page.get_by_role("dialog").get_by_role("button", name="Сохранить").click()
    page.get_by_text("Уверенность").first.wait_for()
    shot("4-answer")


def main():
    PICTURES.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as name:
        folder = Path(name)
        env = {
            **os.environ,
            "NEUROFORGE_DATA": name,
            "NEUROFORGE_DEBUG_PORT": str(PORT),
        }
        process = subprocess.Popen([str(PROGRAM)], env=env)
        try:
            with sync_playwright() as playwright:
                page = connect(playwright, process)
                try:
                    walk(page)
                except BaseException:
                    page.screenshot(path=PICTURES / "error.png")
                    raise
            # Like the cross in the corner of the window.
            subprocess.run(["taskkill", "/pid", str(process.pid)], check=True)
            assert process.wait(40) == 0
            assert not (folder / "address.json").exists()
        except BaseException:
            print((folder / "neuroforge.log").read_text("utf-8")[-6000:])
            raise
        finally:
            subprocess.run(["taskkill", "/f", "/t", "/pid", str(process.pid)], check=False)
    print("ok")


if __name__ == "__main__":
    main()
