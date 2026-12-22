import base64
import io
import json
import zipfile

from PIL import Image
import pytest

from watchfaces.asset_pack import destination, import_pack
from watchfaces.assets import CANVAS, CENTER
from watchfaces.editor import png_bytes
from watchfaces.editor_assets import example_images


def bundle(files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, raw in files.items():
            archive.writestr(name, raw)
    return out.getvalue()


def mark():
    img = Image.new("RGBA", (10, 16))
    img.putpixel((5, 3), (0, 0, 0, 255))
    return png_bytes(img)


def test_skill_12_preserves_registration_and_accepts_new_slots():
    original = example_images()
    files = {}
    for layer, name in zip(("background", "hour", "minute", "second", "center"),
                           ("background", "hour_hand", "minute_hand", "second_hand", "pivot_cap"), strict=True):
        image = Image.new("RGBA", CANVAS)
        art = original[layer]
        image.alpha_composite(art, (CENTER[0] - art.width // 2, CENTER[1] - art.height // 2))
        files[name + ".png"] = png_bytes(image)
    assert not import_pack(bundle(files))["warnings"]
    files.update({f"{i}_auto.png": mark() for i in range(1, 13)})
    files.update({"marca_gruesa_auto.png": mark(), "marca_fina.png": mark()})
    modules = [dict(id="battery", x=161, y=55)]
    files["esfera.json"] = json.dumps(dict(version=1, modules=modules, name="Auto"))
    pack = import_pack(bundle(files))
    assert pack["manifest"]["modules"] == modules
    assert not pack["warnings"]
    slots = {(a["layer"], a["slot"]): a for a in pack["assets"]}
    assert len(slots) == 19 and slots["numbers", "hour-0"]["name"] == "12_auto.png"
    assert slots["ticks", "major"]["name"] == "marca_gruesa_auto.png"
    for key in ("background", "hour", "minute", "second", "center"):
        with Image.open(io.BytesIO(base64.b64decode(slots[key, "main"]["png"]))) as art:
            assert art.size == original[key].size
            assert art.tobytes() == original[key].tobytes()


def test_partial_and_aliases():
    assert destination("segundero_auto_rojo.png") == ("second", "main")
    assert destination("01_Luna.PNG") == ("numbers", "hour-1")
    assert import_pack(bundle({"1.png": mark()}))["warnings"]
    hand = Image.new("RGBA", CANVAS)
    hand.putpixel((5, 10), (255, 255, 255, 255))
    pack = import_pack(bundle({"horario.png": png_bytes(hand)}))
    assert "ancho" in pack["warnings"][0]
    assert Image.open(io.BytesIO(base64.b64decode(pack["assets"][0]["png"]))).size == CANVAS


@pytest.mark.parametrize("files", [
    {"1.png": mark(), "01_sol.png": mark()},
    {"../1.png": mark()}, {"a\\1.png": mark()}, {"fondo.png": mark()},
    {"hour_hand.png": mark()}, {"0.png": mark()}, {"13.png": mark()}, {"1.png": b"fake"},
    {"1.png": png_bytes(Image.new("RGBA", (1, 1), "black"))},
    {"esfera.json": '{"version":1,"version":2}', "1.png": mark()},
    {"esfera.json": '{"version":1,"modules":[{"id":"fake","x":0,"y":0}]}', "1.png": mark()},
    {"esfera.json": '{"version":1,"insetPx":111}', "1.png": mark()},
    {"esfera.json": '{"version":1,"a":42}', "1.png": mark()},
    {"1.png": mark(), "2.png": b"a" * (5 * 1024**2 + 1)},
    {f"{i}.png": mark() for i in range(21)},
])
def test_reject_whole_bundle(files):
    with pytest.raises(ValueError):
        import_pack(bundle(files))


def test_symlink_and_corrupt_zip():
    link = zipfile.ZipInfo("1.png")
    link.external_attr = 0o120777 << 16
    for data in (bundle({link: mark()}), b"PK", bundle({"1.png": mark()})[:-30]):
        with pytest.raises(ValueError):
            import_pack(data)


def test_pack_accepts_valid_fonts_and_rejects_bad_or_missing():
    fake_ttf = b"\x00\x01\x00\x00" + b"\x00" * 32
    fake_woff2 = b"wOF2" + b"\x00" * 32
    manifest = json.dumps({
        "version": 1,
        "name": "ConFuente",
        "numbers": "roman",
        "fonts": {"numbers": "Display.ttf", "data": "mono.woff2"},
    })
    pack = import_pack(bundle({
        "1.png": mark(),
        "Display.ttf": fake_ttf,
        "mono.woff2": fake_woff2,
        "esfera.json": manifest,
    }))
    assert [f["name"] for f in pack["fonts"]] == ["Display.ttf", "mono.woff2"]
    assert pack["manifest"]["fonts"] == {"numbers": "Display.ttf", "data": "mono.woff2"}

    # Missing referenced font
    with pytest.raises(ValueError, match="ausente"):
        import_pack(bundle({
            "1.png": mark(),
            "esfera.json": json.dumps({"version": 1, "fonts": {"data": "missing.ttf"}}),
        }))
    # Corrupt font magic bytes
    with pytest.raises(ValueError, match="inválido"):
        import_pack(bundle({"1.png": mark(), "bad.woff2": b"NOTAFONT123456"}))
    # Duplicate font name (case-insensitive)
    with pytest.raises(ValueError, match="duplicada"):
        import_pack(bundle({"1.png": mark(), "a.ttf": fake_ttf, "A.ttf": fake_ttf}))
    # Too many fonts (>4)
    with pytest.raises(ValueError, match="Máximo 4"):
        import_pack(bundle({"1.png": mark(), **{f"f{i}.ttf": fake_ttf for i in range(5)}}))
    # Oversized font (>2 MiB)
    with pytest.raises(ValueError, match="excesivo"):
        import_pack(bundle({"1.png": mark(), "big.ttf": b"\x00\x01\x00\x00" + b"\x00" * (2 * 1024**2)}))

