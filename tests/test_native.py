from xml.etree import ElementTree as ET

from watchfaces.assets import CENTER, NATIVE_HANDS, make_assets, read_png
from watchfaces.native import decode_indexed, encode_indexed
from watchfaces.preview import write_previews
from watchfaces.project import HAND_FIELDS, NATIVE_ID, write_project
from watchfaces.validate import validate_previews, validate_project


def test_native_project_uses_full_height_indexed_hands(tmp_path):
    images = tmp_path / "images"
    make_assets(images, native=True)
    write_previews(images, tmp_path / "previews", native=True)
    project = write_project(tmp_path, NATIVE_ID, native=True)
    assert validate_project(project) == NATIVE_ID
    validate_previews(tmp_path, native=True)

    analog = ET.parse(project).find("Screen/Widget[@Shape='27']")
    for hand, (image_field, pivot_field), width in zip(NATIVE_HANDS, HAND_FIELDS, (20, 20, 44), strict=True):
        assert analog.get(image_field) == hand.filename
        assert int(analog.get(f"{pivot_field}_rotate_xc")) == width // 2
        assert int(analog.get(f"{pivot_field}_rotate_yc")) == CENTER[1]
        source = read_png(images / hand.filename)
        assert source.size == (width, 502)
        encoded = encode_indexed(source)
        assert encoded[:4] == b"\x10\x00\x00\x00"
        assert decode_indexed(encoded).tobytes() == source.tobytes()
