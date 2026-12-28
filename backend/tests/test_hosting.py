"""The website from one address, and the package that goes to the host."""

import importlib
import inspect
import platform
import re
import sys
import threading
import time

import pytest
from fastapi.testclient import TestClient

from backend import make_package
from backend.api import main
from backend.api.main import create_app


@pytest.fixture
def pages(tmp_path):
    folder = tmp_path / "dist"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text("<title>FootStatsEval</title>", encoding="utf-8")
    (folder / "assets" / "page.js").write_text("start()", encoding="utf-8")
    return folder


@pytest.fixture
def site(files, pages):
    with TestClient(create_app(files, pages)) as client:
        yield client


def test_the_bare_address_opens_the_website(site):
    response = site.get("/", follow_redirects=False)
    assert response.status_code == 200 and "FootStatsEval" in response.text
    assert site.get("/assets/page.js").text == "start()"


def test_the_backend_still_answers_next_to_the_pages(site):
    assert site.get("/api/health").json() == {"status": "ok"}
    assert site.get("/api/players").json()
    assert site.post("/api/predict", json={}).json()["error"]["code"] == "validation_error"


@pytest.mark.parametrize("address", ["/api/nothing", "/nothing", "/..%2fartifacts/known_players.json", "/artifacts/known_players.json"])
def test_other_addresses_give_no_file(site, address):
    response = site.get(address)
    assert response.status_code == 404 and response.json()["error"]["code"] == "bad_request"


def test_missing_pages_say_what_to_run(files, tmp_path):
    with pytest.raises(RuntimeError, match="npm.cmd --prefix frontend run build"):
        create_app(files, tmp_path / "nothing")


def test_the_package_holds_only_what_the_site_needs(files, pages, tmp_path):
    package = tmp_path / "package"
    (package / "old").mkdir(parents=True)
    (package / ".git").mkdir()
    (package / "render.yaml").write_text("old", encoding="utf-8")
    make_package.main(package, files, pages)
    names = {path.relative_to(package).as_posix() for path in package.rglob("*") if path.is_file()}
    assert {"render.yaml", ".python-version", "requirements-lock.txt", "frontend/dist/index.html", "backend/api/site.py"} <= names
    assert {name for name in names if name.startswith("artifacts/")} == {
        "artifacts/known_players.json", "artifacts/metadata.json", "artifacts/value_model.joblib", "artifacts/clusters.joblib"}
    assert not [name for name in names if "tests" in name or "__pycache__" in name or name.endswith((".duckdb", ".md"))]
    assert (package / ".python-version").read_bytes() == f"{platform.python_version()}\n".encode()
    assert not (package / "old").exists() and (package / ".git").exists()  # rebuilt, but still the same repository


def test_a_folder_that_is_no_package_is_not_emptied(files, pages, tmp_path):
    (tmp_path / "mine.txt").write_text("keep", encoding="utf-8")
    with pytest.raises(RuntimeError, match="is not a package"):
        make_package.main(tmp_path, files, pages)
    assert (tmp_path / "mine.txt").exists()


def test_a_package_that_was_half_emptied_can_be_made_again(files, pages, tmp_path, monkeypatch):
    package = tmp_path / "package"
    make_package.main(package, files, pages)
    remove = make_package.Path.unlink

    def locked(path, *rest):
        if path.name == "requirements-lock.txt":
            raise PermissionError("in use")
        remove(path, *rest)

    with monkeypatch.context() as patch:
        patch.setattr(make_package.Path, "unlink", locked)
        with pytest.raises(PermissionError):
            make_package.main(package, files, pages)
    make_package.main(package, files, pages)


@pytest.mark.parametrize("missing", ["pages", "model"])
def test_nothing_is_packed_when_something_is_missing(files, pages, tmp_path, missing):
    (pages / "index.html" if missing == "pages" else files / "value_model.joblib").unlink()
    with pytest.raises(RuntimeError, match="Run this first"):
        make_package.main(tmp_path / "package", files, pages)
    assert not (tmp_path / "package").exists()


def test_the_host_starts_the_website_and_not_only_the_backend(pages, monkeypatch):
    settings = (make_package.PROJECT / "hosting" / "render.yaml").read_text(encoding="utf-8")
    module, name = re.search(r"uvicorn ([\w.]+):(\w+) ", settings).groups()
    monkeypatch.setattr(make_package, "PAGES", pages)
    monkeypatch.delitem(sys.modules, module, raising=False)
    app = getattr(importlib.import_module(module), name)
    monkeypatch.delitem(sys.modules, module)
    assert "FootStatsEval" in TestClient(app).get("/", follow_redirects=False).text


def test_a_huge_request_is_refused(site):
    answer = site.post("/api/predict", content=b"x" * 20_000)
    assert answer.status_code == 413 and answer.json()["error"]["message"] == "This request is too long."
    in_parts = site.post("/api/predict", content=(b"x" * 1_000 for _ in range(20)))  # sent without its length
    assert in_parts.status_code == 413


def test_predictions_are_made_one_at_a_time_and_health_never_waits(site, monkeypatch):
    running, most = 0, 0

    def slow(*asked):
        nonlocal running, most
        running += 1
        most = max(most, running)
        time.sleep(0.05)
        running -= 1
        return {}

    monkeypatch.setattr(site.app.state.service, "predict", slow)
    asked = main.PredictRequest.model_construct(player_id=None, player_name=None, inputs=main.PredictRequest.model_construct())
    request = type("Request", (), {"app": site.app})
    threads = [threading.Thread(target=main.predict, args=(asked, request)) for _ in range(5)]
    [thread.start() for thread in threads]
    [thread.join() for thread in threads]
    assert most == 1
    assert inspect.iscoroutinefunction(main.health)  # answered at once, without waiting for a free worker
