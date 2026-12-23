"""NumPy Core must stay a standalone implementation (spec 7.6)."""

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# The core relies on neural_spec, so that one must not bring a framework in either.
PACKAGES = [ROOT / "neural_core", ROOT / "neural_spec"]
FORBIDDEN = {"torch", "pytorch_engine", "tensorflow", "jax", "autograd"}


def imported_modules(path: Path) -> set[str]:
    modules: set[str] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            modules.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            modules.add(node.module.split(".")[0])
    return modules


def test_core_does_not_import_ml_frameworks():
    sources = [
        path
        for package in PACKAGES
        for path in package.rglob("*.py")
        if not {"tests", "build"} & set(path.relative_to(package).parts)
    ]
    assert sources
    offenders = {str(p): found for p in sources if (found := imported_modules(p) & FORBIDDEN)}
    assert not offenders
