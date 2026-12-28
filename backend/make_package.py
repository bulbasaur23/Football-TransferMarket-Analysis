"""Command 3: put everything the host needs into the folder "package", and nothing else.

Run from the project folder, after backend.train and building the pages:  python -m backend.make_package
The package holds player data and trained models, so it belongs in a private place only.
"""

import platform
import shutil
from pathlib import Path

from backend.build_data import ARTIFACTS

PROJECT = Path(__file__).resolve().parents[1]
PAGES = PROJECT / "frontend" / "dist"
PACKAGE = PROJECT / "package"
SETTINGS = "render.yaml"


def main(package=PACKAGE, artifacts=ARTIFACTS, pages=PAGES):
    from backend.api.service import FILES, Service

    Service(artifacts)  # stops here if a file is missing or does not fit the installed scikit-learn
    if not (pages / "index.html").exists():
        raise RuntimeError(f"{pages} has no pages. Run this first: npm.cmd --prefix frontend run build")
    empty_package(package)

    shutil.copy(PROJECT / "hosting" / SETTINGS, package)
    shutil.copy(PROJECT / "requirements-lock.txt", package)
    (package / ".python-version").write_bytes(f"{platform.python_version()}\n".encode())
    shutil.copytree(PROJECT / "backend", package / "backend", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    shutil.copytree(pages, package / "frontend" / "dist")
    (package / "artifacts").mkdir()
    for name in FILES:
        shutil.copy(artifacts / name, package / "artifacts")
    print(f"The package is ready in {package}")


def empty_package(package):
    """Remove the last package, but keep its .git. Any other folder with files in it is left alone."""
    package.mkdir(parents=True, exist_ok=True)
    old = [path for path in package.iterdir() if path.name != ".git"]
    if old and not (package / SETTINGS).exists():
        raise RuntimeError(f"{package} is not a package, so it was not emptied.")
    old.sort(key=lambda path: path.name == SETTINGS)  # last, because it marks the folder as a package
    for path in old:
        shutil.rmtree(path) if path.is_dir() else path.unlink()


if __name__ == "__main__":
    main()
