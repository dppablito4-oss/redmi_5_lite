from itertools import product
from math import hypot, radians, sin, cos

import pytest

from watchfaces.complications import CLASSIC, MODULES, read_modules, selection_from_xml, data_over_hands
from watchfaces.dial import edge_point
from watchfaces.editor import selection_for
from watchfaces.project import project_xml
from watchfaces.digital import digital_xml, DigitalGeometry


@pytest.mark.parametrize("mask", list(product((False, True), repeat=3)))
def test_legacy_combinations_round_trip(mask):
    positions = [dict(id=m.id, x=m.panel[0], y=m.panel[1]) for m, on in zip(MODULES[:3], mask) if on]
    layout = read_modules(positions)
    assert bool(layout) == any(mask)
    if all(mask):
        assert layout == CLASSIC
    if layout:
        assert len(layout.lists) == 1 + int(mask[0])
    for above in ([False, True] if layout else [False]):
        root = project_xml("746999123", native=True, complications=layout, data_above_hands=above)
        assert selection_from_xml(root) == layout
        assert data_over_hands(root) == above
    digital = digital_xml("746999123", "Modules", DigitalGeometry(65, 190, 64, 110), layout)
    assert selection_from_xml(digital) == layout


def test_only_steps_anchor_and_stress_consent():
    steps = read_modules([dict(id="steps", x=128, y=319)])
    assert steps.numbers[0].position == (137, 342)
    assert steps.anchors == ((172, 342),)
    payload = dict(mode="bin", dataModules=[dict(id="stress", x=260, y=192)])
    with pytest.raises(ValueError, match="experimental"):
        selection_for(payload)
    assert selection_for({**payload, "experimentalStress": True}).sources == ("826",)
    for m in MODULES:
        item = dict(id=m.id, x=m.panel[0], y=m.panel[1])
        assert read_modules([item], preview=True)
        if m.preview_only:
            with pytest.raises(ValueError, match="vista previa"):
                read_modules([item])
        else:
            layout = read_modules([item])
            assert selection_from_xml(project_xml("746999123", native=True, complications=layout)) == layout


@pytest.mark.parametrize("item", [
    dict(id="xyz", x=100, y=100), dict(id="steps", x=0, y=0), dict(id="steps", x=320, y=456),
    dict(id="steps", x=True, y=100), dict(id="steps", x=100.1, y=100),
    dict(id="steps", x=100, y=100, source="999"), None,
])
def test_invalid_modules(item):
    with pytest.raises(ValueError):
        read_modules([item])
    with pytest.raises(ValueError):
        read_modules([dict(id="steps", x=100, y=100)] * 2)


def test_rounded_edge():
    for i in range(60):
        t = radians(6*i)
        x, y = edge_point(t)
        assert (x - 205)*cos(t) + (y - 251)*sin(t) == pytest.approx(0)
        assert hypot(max(abs(x-205)-95, 0), max(abs(y-251)-141, 0)) == pytest.approx(92)
    assert edge_point(radians(48)) == pytest.approx((388.70336, 85.59275))
