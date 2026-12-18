import pytest

from watchfaces.assets import make_assets
from watchfaces.preview import write_previews
from watchfaces.project import write_project


@pytest.fixture
def project(tmp_path):
    directory = tmp_path / "test face"
    make_assets(directory / "images")
    write_previews(directory / "images", directory / "previews")
    return write_project(directory)
