from itertools import product
from math import hypot, radians, sin, cos

import pytest

from watchfaces.complications import BY_ID, CLASSIC, MODULES, read_modules, selection_from_xml, data_over_hands
from watchfaces.dial import edge_point
from watchfaces.editor import selection_for
from watchfaces.project import project_xml
from watchfaces.digital import digital_xml, DigitalGeometry


@pytest.mark.parametrize("mask", list(product((False, True), repeat=3)))
def test_legacy_combinations_round_trip(mask):
    positions = [dict(id=m.id, x=m.panel[0], y=m.panel[1]) for m, on in zip((BY_ID["date"], BY_ID["steps"], BY_ID["calories"]), mask) if on]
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


def test_split_date_weekday_only_and_mutual_exclusion():
    weekday_only = read_modules([dict(id="weekday", x=161, y=164)])
    assert weekday_only
    assert not weekday_only.numbers
    assert weekday_only.weekday is not None
    assert len(weekday_only.lists_for(False)) == 1
    assert weekday_only.lists_for(False)[0][1][0] == "weekday-0.png"
    root = project_xml("746999124", native=True, complications=weekday_only)
    assert selection_from_xml(root) == weekday_only

    with pytest.raises(ValueError, match="separados"):
        read_modules([dict(id="date", x=149, y=111), dict(id="weekday", x=161, y=164)])


def test_independent_module_styles_and_mixed_z_order():
    layout = read_modules([
        dict(id="battery", x=161, y=55, digitSize=[14, 24], listKey="", aboveHands=False),
        dict(id="steps", x=108, y=359, digitSize=[18, 30], listKey="s1", aboveHands=True),
    ])
    assert layout
    lists = layout.lists_for(False)
    assert len(lists) == 2
    assert lists[0][0] == (14, 24) and lists[0][1][0] == "data-0.png"
    assert lists[1][0] == (18, 30) and lists[1][1][0] == "s1-data-0.png"
    assert layout.has_mixed_order(False)
    root = project_xml("746999125", native=True, complications=layout)
    rebuilt = selection_from_xml(root)
    assert rebuilt == layout
    by_name = {n.name: n for n in rebuilt.numbers}
    assert by_name["DataBattery"].above_hands is False
    assert by_name["DataSteps"].above_hands is True

