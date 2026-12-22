"""Separate editor servers can share a projects directory on different ports."""

from concurrent.futures import ProcessPoolExecutor
import json
import multiprocessing
from threading import BrokenBarrierError
from unittest.mock import patch

import pytest

from watchfaces import editor_workspace as storage


def _save(projects, target, name, revision, start, commit):
    def simultaneous_commit(path, raw):
        # Without a process lock both writers reach the replace with the same
        # revision. With the lock only the winner can reach this point.
        try:
            commit.wait(timeout=1)
        except BrokenBarrierError:
            pass
        write(path, raw)

    write = storage._write_atomic
    with patch.object(storage, "_write_atomic", simultaneous_commit):
        start.wait(timeout=15)
        try:
            if target == "index":
                storage.save_workspace(projects, {"tabs": [{"id": "a", "name": name}]}, revision)
            else:
                raw = json.dumps({"version": 1, "layers": [], "name": name}).encode()
                storage.write_saved_project(projects, "a", raw, revision)
        except storage.RevisionConflict:
            return None
        return name


@pytest.mark.parametrize("target", ["create", "update", "index"])
def test_only_one_process_can_commit_a_revision(tmp_path, target):
    revision = None
    if target != "create":
        _, revision = storage.write_saved_project(tmp_path, "a", b'{"version":1,"layers":[]}', None)
    if target == "index":
        _, revision = storage.list_workspace(tmp_path)

    context = multiprocessing.get_context("spawn")
    with context.Manager() as manager, ProcessPoolExecutor(2, mp_context=context) as pool:
        start, commit = manager.Barrier(2), manager.Barrier(2)
        futures = [pool.submit(_save, tmp_path, target, name, revision, start, commit) for name in ("A", "B")]
        winners = [result for future in futures if (result := future.result(timeout=25))]
    assert len(winners) == 1
    listing, _ = storage.list_workspace(tmp_path)
    assert listing["tabs"] == [{"id": "a", "name": winners[0]}]
