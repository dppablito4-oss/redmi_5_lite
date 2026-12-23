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


def test_v3_destinations_and_full_bundle():
    assert destination("icono_pulso_neon.png") == ("data", "icon-heart")
    assert destination("icon_battery.png") == ("data", "icon-battery")
    assert destination("icon_heartZone.png") == ("data", "icon-heartZone")
    assert destination("marco_fecha.png") == ("data", "panel-date")
    assert destination("panel_module.png") == ("data", "panel-default")
    assert destination("capsula_calorias_oro.png") == ("data", "panel-calories")
    assert destination("progreso_bateria.png") == ("progress", "progress-bateria")
    assert destination("fondo_aod.png") == ("aod_background", "main")
    assert destination("background_aod_dark.png") == ("aod_background", "main")

    bg = png_bytes(Image.new("RGBA", CANVAS, (0, 0, 0, 255)))
    aod_bg = png_bytes(Image.new("RGBA", CANVAS, (5, 5, 10, 255)))
    prog_tex = png_bytes(Image.new("RGBA", (92, 92), (0, 212, 255, 255)))
    manifest = json.dumps({
        "version": 1,
        "name": "Dragon Neon",
        "aod": True,
        "dataStyle": {"valueColor": "#eaf6f2", "labelColor": "#ff5566", "halo": 2, "strokePx": 1},
        "modules": [
            {"id": "date", "x": 149, "y": 111, "style": {"label": "/", "panelScale": 1.1, "panelDx": 2, "panelDy": -1}},
            {"id": "heart", "x": 270, "y": 122, "style": {"label": "BPM", "iconPosition": "top-left", "iconSize": 20, "iconDx": -2, "iconDy": 1}},
        ],
        "progress": [
            {"id": "bateria", "kind": "arc", "source": "battery", "x": 50, "y": 106, "width": 92, "height": 92, "color": "#00d4ff"},
            {"id": "pulso", "kind": "bar", "source": "heart", "x": 115, "y": 356, "width": 180, "height": 20},
        ],
    })
    pack = import_pack(bundle({
        "background.png": bg,
        "fondo_aod.png": aod_bg,
        "icono_pulso_neon.png": mark(),
        "marco_fecha.png": mark(),
        "panel_module.png": mark(),
        "progreso_bateria.png": prog_tex,
        "esfera.json": manifest,
    }))
    slots = {(a["layer"], a["slot"]) for a in pack["assets"]}
    assert ("data", "icon-heart") in slots
    assert ("data", "panel-date") in slots
    assert ("data", "panel-default") in slots
    assert ("progress", "progress-bateria") in slots
    assert ("aod_background", "main") in slots
    assert [p["source"] for p in pack["manifest"]["progress"]] == ["0841", "0822"]
    assert pack["manifest"]["dataStyle"]["valueColor"] == "#eaf6f2"
    assert pack["manifest"]["modules"][1]["style"]["iconPosition"] == "top-left"


@pytest.mark.parametrize("files", [
    {"icon_heart.png": mark(), "icono_pulso.png": mark()},
    {"marco_fecha.png": mark(), "capsula_date.png": mark()},
    {"icono_pulso.png": png_bytes(Image.new("RGBA", (16, 16), (255, 0, 0, 255)))},
    {"marco_fecha.png": png_bytes(Image.new("RGBA", (16, 16), (255, 0, 0, 255)))},
    {"fondo_aod.png": png_bytes(Image.new("RGBA", CANVAS, (0, 0, 0, 0)))},
    {"1.png": mark(), "esfera.json": json.dumps({"version": 1, "dataStyle": {"valueColor": "red"}})},
    {"1.png": mark(), "esfera.json": json.dumps({"version": 1, "modules": [{"id": "heart", "x": 48, "y": 185, "style": {"iconPosition": "bottom"}}]})},
    {"1.png": mark(), "esfera.json": json.dumps({"version": 1, "modules": [{"id": "heart", "x": 48, "y": 185, "style": {"iconSize": 99}}]})},
    {"1.png": mark(), "esfera.json": json.dumps({"version": 1, "modules": [{"id": "heart", "x": 48, "y": 185, "style": {"panelScale": 3.0}}]})},
    {"1.png": mark(), "esfera.json": json.dumps({"version": 1, "progress": [{"id": "p1", "source": "invalid", "x": 10, "y": 10, "width": 50, "height": 50}]})},
    {"1.png": mark(), "esfera.json": json.dumps({"version": 1, "aod": "yes"})},
])
def test_v3_rejects_invalid_assets_and_manifest(files):
    with pytest.raises(ValueError):
        import_pack(bundle(files))


