from xml.etree import ElementTree as ET

import pytest

from watchfaces.assets import CENTER, NATIVE_HANDS, make_assets, read_png
from watchfaces.native import decode_indexed, encode_indexed
from watchfaces.preview import write_previews
from watchfaces.project import HAND_FIELDS, NATIVE_ID, NATIVE_TITLE, write_project
from watchfaces.validate import validate_previews, validate_project


@pytest.mark.parametrize(("title", "thumbnail_colors"), [(None, 256), ("Royal Flush", 96)])
def test_native_project_uses_full_height_indexed_hands(tmp_path, title, thumbnail_colors):
    images = tmp_path / "images"
    make_assets(images, native=True)
    write_previews(images, tmp_path / "previews", native=True)
    project = write_project(tmp_path, NATIVE_ID, native=True, title=title, thumbnail_colors=thumbnail_colors)
    assert validate_project(project) == NATIVE_ID
    validate_previews(tmp_path, native=True)
    assert read_png(images / "thumbnail.png").getcolors(maxcolors=thumbnail_colors) is not None

    screen = ET.parse(project).find("Screen")
    assert screen.get("Title") == (NATIVE_TITLE if title is None else title)
    analog = screen.find("Widget[@Shape='27']")
    for hand, (image_field, pivot_field), width in zip(NATIVE_HANDS, HAND_FIELDS, (20, 20, 44), strict=True):
        assert analog.get(image_field) == hand.filename
        assert int(analog.get(f"{pivot_field}_rotate_xc")) == width // 2
        assert int(analog.get(f"{pivot_field}_rotate_yc")) == CENTER[1]
        source = read_png(images / hand.filename)
        assert source.size == (width, 502)
        encoded = encode_indexed(source)
        assert encoded[:4] == b"\x10\x00\x00\x00"
        assert decode_indexed(encoded).tobytes() == source.tobytes()
