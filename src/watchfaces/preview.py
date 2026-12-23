from datetime import time
from pathlib import Path

from PIL import Image

from .assets import CANVAS, CENTER, face_geometry, read_png
from .complications import Selection, render_data
from .progress import ProgressWidget, render_progress

PREVIEW_TIMES = (time(0), time(3, 15, 30), time(6, 30, 45), time(10, 8, 35))


def angles(at: time) -> tuple[float, float, float]:
    h, m, s = at.hour, at.minute, at.second
    return (30 * (h % 12) + 0.5 * m + s / 120, 6 * m + 0.1 * s, 6 * s)


def render(directory: Path, at: time, *, native: bool = False, complications: Selection = False,
           data_above_hands: bool = False, wide_hands: bool = False,
           progress: tuple[ProgressWidget, ...] = (), include_second: bool = True) -> Image.Image:
    geometry = face_geometry(native, wide_hands)
    canvas = read_png(directory / "background.png")
    if complications:
        render_data(canvas, directory, complications, phase="below", default_above=data_above_hands)
    if progress:
        render_progress(canvas, directory, progress, phase="below")
    for hand, angle in zip(geometry.hands, angles(at), strict=True):
        if hand.name == "second" and not include_second:
            continue
        layer = Image.new("RGBA", CANVAS)
        layer.alpha_composite(
            read_png(directory / hand.filename),
            (CENTER[0] - hand.pivot[0], CENTER[1] - hand.pivot[1]),
        )
        canvas.alpha_composite(
            layer.rotate(-angle, Image.Resampling.BICUBIC, center=CENTER)
        )
    if complications:
        render_data(canvas, directory, complications, phase="above", default_above=data_above_hands)
    if progress:
        render_progress(canvas, directory, progress, phase="above")
    cap = read_png(directory / "center.png")
    cap_size = geometry.cap_size
    canvas.alpha_composite(cap, (CENTER[0] - cap_size[0] // 2, CENTER[1] - cap_size[1] // 2))
    return canvas


def write_previews(images: Path, directory: Path, *, native: bool = False, complications: Selection = False,
                   data_above_hands: bool = False, wide_hands: bool = False,
                   progress: tuple[ProgressWidget, ...] = (), include_second: bool = True) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for at in PREVIEW_TIMES:
        image = render(images, at, native=native, complications=complications,
                       data_above_hands=data_above_hands, wide_hands=wide_hands,
                       progress=progress, include_second=include_second)
        image.save(directory / f"{at:%H%M%S}.png")
