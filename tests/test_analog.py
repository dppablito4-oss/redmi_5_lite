from datetime import time
from pathlib import Path
from xml.etree import ElementTree as ET

import pytest

from watchfaces.assets import CANVAS, CENTER, HANDS, THUMBNAIL, make_assets, read_png
from watchfaces.preview import PREVIEW_TIMES, angles, render, write_previews
from watchfaces.project import HAND_FIELDS, write_project
from watchfaces.validate import validate_assets, validate_previews, validate_project


def test_project_uses_three_pivoted_pngs(project):
    assert validate_project(project) == "745600203"
    screen = ET.parse(project).getroot().find("Screen")
    background, analog, cover = list(screen)
    assert [w.get("Shape") for w in screen] == ["30", "27", "30"]
    assert background.get("Bitmap") == "background.png"
    assert cover.get("Bitmap") == "center.png"
    for hand, (field, pivot) in zip(HANDS, HAND_FIELDS, strict=True):
        assert analog.get(field) == hand.filename
        assert (int(analog.get(f"{pivot}_rotate_xc")), int(analog.get(f"{pivot}_rotate_yc"))) == hand.pivot


def test_assets_and_previews(project):
    directory = project.parent
    validate_previews(directory)
    thumbnail = read_png(directory / "images/thumbnail.png")
    assert thumbnail.size == THUMBNAIL
    assert len(thumbnail.getcolors(maxcolors=256)) <= 256
    bitmaps = set()
    for at in PREVIEW_TIMES:
        path = directory / "previews" / f"{at:%H%M%S}.png"
        image = read_png(path)
        assert image.size == CANVAS
        bitmaps.add(image.tobytes())
    assert len(bitmaps) == len(PREVIEW_TIMES)


@pytest.mark.parametrize(("at", "expected"), [
    (time(0), (0, 0, 0)),
    (time(3, 15, 30), (97.75, 93, 180)),
    (time(6, 30, 45), (195.375, 184.5, 270)),
    (time(10, 8, 35), (304 + 35 / 120, 51.5, 210)),
])
def test_preview_angles(at, expected):
    assert angles(at) == pytest.approx(expected)


def test_second_hand_rotates_clockwise_about_center(project):
    images = project.parent / "images"
    color = (255, 101, 85, 255)
    x, y = CENTER
    assert render(images, time(0)).getpixel((x, y - 95)) == color
    assert render(images, time(0, 0, 15)).getpixel((x + 95, y)) == color
    assert render(images, time(0, 0, 30)).getpixel((x, y + 95)) == color
    assert render(images, time(0, 0, 45)).getpixel((x - 95, y)) == color


def test_missing_resource_is_rejected(project):
    (project.parent / "images/second.png").unlink()
    with pytest.raises(FileNotFoundError, match="second.png"):
        validate_project(project)


def test_wrong_pivot_is_rejected(project):
    project.write_text(project.read_text().replace('HourImage_rotate_xc="10"', 'HourImage_rotate_xc="9"'))
    with pytest.raises(ValueError, match="FPRJ"):
        validate_project(project)


def test_hollow_ring_pivot_is_accepted(project):
    images = project.parent / "images"
    hour = read_png(images / "hour.png")
    px, py = HANDS[0].pivot
    for dy in range(-1, 2):
        for dx in range(-1, 2):
            hour.putpixel((px + dx, py + dy), (0, 0, 0, 0))
    hour.save(images / "hour.png")
    validate_assets(images)


def test_curved_or_detached_hand_with_logical_pivot_is_accepted(project):
    from PIL import Image

    images = project.parent / "images"
    hour = read_png(images / "hour.png")
    detached = Image.new("RGBA", hour.size, (0, 0, 0, 0))
    for y in range(5, 60):
        detached.putpixel((HANDS[0].pivot[0], y), (255, 255, 255, 255))
    detached.save(images / "hour.png")
    validate_assets(images)


def test_hand_exceeding_rotation_radius_is_rejected(project):
    from PIL import Image

    images = project.parent / "images"
    second = read_png(images / "second.png")
    # Place an opaque pixel 205 px above pivot (251 - 46 = 205 >= max_radius).
    make_assets(images, native=True)
    native_second = read_png(images / "second.png")
    native_second.putpixel((22, 46), (255, 0, 0, 255))
    native_second.save(images / "second.png")
    with pytest.raises(ValueError, match="recorte"):
        validate_assets(images, native=True)

    empty = Image.new("RGBA", native_second.size, (0, 0, 0, 0))
    empty.save(images / "second.png")
    with pytest.raises(ValueError, match="canal alfa"):
        validate_assets(images, native=True)


def test_out_of_canvas_pivot_is_rejected(project, monkeypatch):
    from dataclasses import replace
    from watchfaces import validate as validate_module
    from watchfaces.assets import Geometry

    images = project.parent / "images"
    bad_hand = replace(HANDS[0], pivot=(HANDS[0].size[0], HANDS[0].pivot[1]))
    bad_geometry = Geometry((bad_hand, *HANDS[1:]), (14, 132))
    monkeypatch.setattr(validate_module, "face_geometry", lambda *_a, **_kw: bad_geometry)
    with pytest.raises(ValueError, match="pivote fuera del lienzo"):
        validate_assets(images)


def test_generation_is_reproducible(project, tmp_path):
    other = tmp_path / "second generation"
    make_assets(other / "images")
    write_previews(other / "images", other / "previews")
    write_project(other)
    for path in (p for p in project.parent.rglob("*") if p.is_file()):
        assert path.read_bytes() == (other / path.relative_to(project.parent)).read_bytes()


@pytest.mark.parametrize("value", ["1234", "１２３４５６７８９", "xyz123456"])
def test_invalid_id(project: Path, value: str):
    with pytest.raises(ValueError, match="ID"):
        write_project(project.parent, value)


@pytest.mark.parametrize("point", [(0, 0), (409, 0), (0, 501), (409, 501), (205, 251)])
def test_non_black_background_pixels_are_accepted(project: Path, point: tuple[int, int]):
    images = project.parent / "images"
    background = read_png(images / "background.png")
    background.putpixel(point, (255, 0, 0, 255))
    background.save(images / "background.png")
    validate_assets(images)


def test_translucent_background_is_rejected(project: Path):
    images = project.parent / "images"
    background = read_png(images / "background.png")
    background.putpixel((0, 0), (255, 0, 0, 128))
    background.save(images / "background.png")
    with pytest.raises(ValueError, match="canal alfa"):
        validate_assets(images)


@pytest.mark.parametrize("filename", ["background.png", "hour.png"])
def test_native_assets_reject_over_256_colors(tmp_path: Path, filename: str):
    images = tmp_path / "images"
    make_assets(images, native=True)
    image = read_png(images / filename)
    for i in range(260):
        image.putpixel((1 + (i % (image.width - 2)), 1 + (i // (image.width - 2))),
                       (i % 256, (i * 7) % 256, 128, 255))
    image.save(images / filename)
    with pytest.raises(ValueError, match="256 colores"):
        validate_assets(images, native=True)


def test_cli_generate_invalid_id_leaves_no_directory(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    import sys
    from watchfaces import cli

    target = tmp_path / "should_not_exist"
    monkeypatch.setattr(sys, "argv", ["watchfaces", "generate", str(target), "--id", "bad"])
    with pytest.raises(SystemExit) as exc:
        cli.main()
    assert exc.value.code == 1
    assert not target.exists()
