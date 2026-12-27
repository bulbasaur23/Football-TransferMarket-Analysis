"""Files shared by the backend tests: small models trained on made-up players."""

import shutil

import pytest

from backend.tests.test_train import made_up_table, small_models
from backend.train import main


@pytest.fixture(scope="session")
def trained_files(tmp_path_factory):
    folder = tmp_path_factory.mktemp("trained")
    made_up_table().to_csv(folder / "players_table.csv", index=False)
    with small_models():
        main(folder)
    return folder


@pytest.fixture
def files(trained_files, tmp_path):
    """A copy that a test may change."""
    return shutil.copytree(trained_files, tmp_path / "artifacts")
