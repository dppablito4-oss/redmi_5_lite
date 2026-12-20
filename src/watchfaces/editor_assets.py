from dataclasses import dataclass
from math import cos, radians, sin

from PIL import Image, ImageDraw, ImageFont

from .assets import BLACK, CANVAS, CENTER, NATIVE_GEOMETRY


@dataclass(frozen=True)
class Layer:
    key: str
    label: str
    size: tuple[int, int]
    origin: tuple[int, int] = (0, 0)


CAP = NATIVE_GEOMETRY.cap_size
LAYERS = (
    Layer("background", "Fondo", CANVAS),
    Layer("ticks", "Marcas", CANVAS),
    Layer("numbers", "Números", CANVAS),
    Layer("letters", "Letras", CANVAS),
    *(Layer(hand.name, label, hand.size, (CENTER[0] - hand.pivot[0], CENTER[1] - hand.pivot[1]))
      for hand, label in zip(NATIVE_GEOMETRY.hands, ("Horario", "Minutero", "Segundero"), strict=True)),
    Layer("center", "Tapa del eje", CAP, (CENTER[0] - CAP[0] // 2, CENTER[1] - CAP[1] // 2)),
)


def dial_point(angle: float, x_radius: int, y_radius: int) -> tuple[float, float]:
    theta = radians(angle)
    return CENTER[0] + sin(theta) * x_radius, CENTER[1] - cos(theta) * y_radius


def example_images() -> dict[str, Image.Image]:
    images = {
        layer.key: Image.new("RGBA", layer.size, BLACK if layer.key == "background" else (0, 0, 0, 0))
        for layer in LAYERS
    }
    background = images["background"]
    draw = ImageDraw.Draw(background)
    for x in range(0, CANVAS[0], 2):
        for y in range(0, CANVAS[1], 2):
            radius = ((x - CENTER[0]) / 205) ** 2 + ((y - CENTER[1]) / 230) ** 2
            if radius < 1:
                glow = int((1 - radius) * 14)
                draw.rectangle((x, y, x + 1, y + 1), fill=(5 + glow // 2, 11 + glow, 14 + glow, 255))
    draw.rounded_rectangle((16, 19, 393, 482), radius=57, outline="#294148", width=2)
    draw.rounded_rectangle((24, 27, 385, 474), radius=50, outline="#18292e")
    draw.ellipse((59, 105, 351, 397), outline="#2a4448")
    draw.ellipse((70, 116, 340, 386), outline="#15282a")
    draw.arc((29, 38, 381, 464), 207, 323, fill="#3c7773", width=2)
    draw.arc((29, 38, 381, 464), 28, 152, fill="#2a4e4f", width=2)
    draw.line((205, 132, 205, 369), fill="#1e3538")
    draw.line((88, 251, 322, 251), fill="#1e3538")
    ticks = ImageDraw.Draw(images["ticks"])
    for step in range(60):
        major = step % 5 == 0
        angle = step * 6
        ticks.line(
            (dial_point(angle, 164 if major else 171, 195 if major else 205),
             dial_point(angle, 177, 212)),
            fill="#91ccc3" if step % 15 == 0 else "#627a7a" if major else "#354e50",
            width=3 if major else 1,
        )
    numbers = ImageDraw.Draw(images["numbers"])
    for index, number in enumerate(("12", "03", "06", "09")):
        numbers.text(dial_point(index * 90, 138, 165), number, fill="#ebf3ea",
                     font=ImageFont.load_default(size=37), anchor="mm")
    letters = ImageDraw.Draw(images["letters"])
    letters.text((205, 161), "O R B I T A", fill="#c1dbd5", font=ImageFont.load_default(size=16), anchor="mm")
    letters.text((205, 313), "A U T O M A T I C", fill="#8ea9a6",
                 font=ImageFont.load_default(size=9), anchor="mm")
    letters.line((183, 326, 226, 326), fill="#49716e", width=1)
    letters.text((205, 440), "R E D M I", fill="#607f7e", font=ImageFont.load_default(size=10), anchor="mm")

    for name, reach, half_width, tail, color in (
        ("hour", 98, 9, 21, "#e5f0e5"),
        ("minute", 155, 6, 26, "#a2e3d1"),
        ("second", 181, 2, 32, "#f3a871"),
    ):
        image = images[name]
        x, y = image.width // 2, CENTER[1]
        hand = ImageDraw.Draw(image)
        hand.polygon(((x, y - reach), (x + half_width, y - reach + 17),
                      (x + half_width, y + tail), (x - half_width, y + tail),
                      (x - half_width, y - reach + 17)), fill=color)
        if name != "second":
            hand.line((x, y - reach + 22, x, y - 16), fill="#36504e", width=2)
        else:
            hand.ellipse((x - 6, y + 23, x + 6, y + 35), outline=color, width=2)

    cap = ImageDraw.Draw(images["center"])
    cap.ellipse((0, 0, CAP[0] - 1, CAP[1] - 1), fill="#111e20", outline="#7daca5", width=2)
    cap.ellipse((6, 6, 13, 13), fill="#e2e9db")
    return images
