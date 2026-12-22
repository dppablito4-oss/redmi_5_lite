"""Check the published catalog without requiring a compiler or a watch."""

import hashlib
import json
from pathlib import Path

import pytest


BINS = Path(__file__).resolve().parents[1] / "bins"
MANIFESTS = sorted(BINS.rglob("manifiesto.json"))


def test_every_bin_has_one_manifest_and_a_distinct_watchface_id():
    assert MANIFESTS
    artifacts = set()
    ids = set()
    for path in MANIFESTS:
        data = json.loads(path.read_bytes())
        artifacts.add(path.parent / data["artifact"])
        assert data["watchface_id"] not in ids, path
        ids.add(data["watchface_id"])
    assert artifacts == set(BINS.rglob("*.bin"))


@pytest.mark.parametrize("path", MANIFESTS, ids=lambda path: path.parent.name)
def test_catalog_artifact_matches_manifest(path):
    data = json.loads(path.read_bytes())
    raw = (path.parent / data["artifact"]).read_bytes()
    assert data["model"] == "Redmi Watch 5 Lite"
    assert data["device_type"] == 3652
    assert data["size_bytes"] == len(raw)
    assert data["sha256"] == hashlib.sha256(raw).hexdigest()
    assert data["desktop_validation"]["status"] == "VALIDATION_OK"
    device = data["device_validation"]
    if "candidatos" in path.relative_to(BINS).parts:
        assert device["status"] == "PENDING"
        assert device["confirmed_by_owner"] is False
    else:
        assert device["status"] == "DEVICE_TESTED"
        assert device.get("confirmed_by_owner") is True or device.get("face_visible_confirmed_by_owner") is True
