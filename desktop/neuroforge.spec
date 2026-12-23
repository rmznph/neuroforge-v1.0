# Builds the folder with the program: pyinstaller desktop/neuroforge.spec
# The interface must be built first: npm run build in frontend/.
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

ROOT = Path(SPECPATH).parent
BACKEND = ROOT / "backend"
PACKAGE = "app/services/export/package"

# These files are read or copied as they are, not imported.
datas = [
    (str(ROOT / "frontend/dist"), "site"),
    (str(BACKEND / "alembic/env.py"), "migrations"),
    *((str(path), "migrations/versions") for path in (BACKEND / "alembic/versions").glob("*.py")),
    *((str(path), PACKAGE) for path in (BACKEND / PACKAGE).glob("*.py")),
]

analysis = Analysis(
    ["main.py"],
    pathex=[str(BACKEND), str(ROOT / "desktop")],
    datas=datas,
    # Libraries import these by name. The migrations use alembic and logging.
    hiddenimports=[
        *collect_submodules("app"),
        *collect_submodules("celery", filter=lambda name: ".contrib." not in name),
        "sqlalchemy.dialects.sqlite",
        "openpyxl",
    ],
    # Needed only by the server version.
    excludes=["boto3", "botocore", "redis", "psycopg", "torch", "pytorch_engine", "tkinter",
              "matplotlib", "IPython", "pytest"],
)
exe = EXE(
    PYZ(analysis.pure),
    analysis.scripts,
    exclude_binaries=True,
    name="NEUROFORGE",
    icon=str(ROOT / "desktop/icon.ico"),
    console=False,
    upx=False,
)
COLLECT(exe, analysis.binaries, analysis.datas, name="NEUROFORGE", upx=False)
