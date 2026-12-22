from math import cos, radians, sin

from PIL import Image

from .assets import CENTER, Hand, quantize_rgba


LONG_SECOND_REACH = 180
LONG_MINUTE_REACH = LONG_SECOND_REACH * 95 // 100
LONG_HOUR_REACH = 116


def dial_point(angle: float, width: float, height: float, *, rectangular: bool) -> tuple[float, float]:
    """Intersect a clock ray with a normalized ellipse or superellipse."""
    x, y = sin(angle), -cos(angle)
    factor = (x ** 4 + y ** 4) ** -0.25 if rectangular else 1
    return CENTER[0] + width * x * factor, CENTER[1] + height * y * factor


def dial_arc(width: float, height: float, start: int = 0, end: int = 360):
    return [dial_point(radians(angle), width, height, rectangular=True) for angle in range(start, end + 1)]


def shorten_hand(image: Image.Image, hand: Hand, reach: int) -> Image.Image:
    """Reduce the sweep toward the numerals while keeping the native pivot and tail."""
    _, pivot_y = hand.pivot
    _, top, _, _ = image.getchannel("A").getbbox()
    if pivot_y - top <= reach:
        return image
    width, height = image.size
    shaft = image.crop((0, top, width, pivot_y))
    tail = image.crop((0, pivot_y, width, height))
    result = Image.new("RGBA", image.size)
    result.paste(shaft.resize((width, reach), Image.Resampling.LANCZOS), (0, pivot_y - reach))
    result.paste(tail, (0, pivot_y))
    result = quantize_rgba(result, 112)
    result.putpixel(hand.pivot, image.getpixel(hand.pivot))
    return result


def edge_point(angle: float, inset: float = 18) -> tuple[float, float]:
    """3652 rounded screen, clockwise radians from twelve. Preserve legacy dial_point."""
    from math import inf, sqrt

    if not 8 <= inset <= 109:
        raise ValueError("El margen debe estar entre 8 y 109 px.")
    x, y = sin(angle), -cos(angle)
    r = 110 - inset
    distance = min((205 - inset) / abs(x) if x else inf, (251 - inset) / abs(y) if y else inf)
    if abs(x * distance) > 95 and abs(y * distance) > 141:
        q = 95 * abs(x) + 141 * abs(y)
        distance = q + sqrt(max(0, q*q - 95**2 - 141**2 + r*r))
    return CENTER[0] + x * distance, CENTER[1] + y * distance
