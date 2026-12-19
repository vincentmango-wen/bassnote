"""Local, dependency-free service tests; the real Worker runner is separate."""
import asyncio
import json
from pathlib import Path
import sqlite3
import unittest
from unittest.mock import patch

from sandbox.b1.service import SandboxService

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = (ROOT / "fixtures/night-road-01/answer.musicxml").read_text(encoding="utf-8")
MIGRATION = ROOT / "sandbox/b1/migrations/0001_score_revisions.sql"
BASE = "http://127.0.0.1:9777"
ADJUST = {"expected_revision": 0, "key": "m01-n01", "midi": 40, "string": 3, "fret": 7,
          "reason": "Test the original fixture in the local sandbox"}


class SqliteAdapter:
    def __init__(self):
        self.db = sqlite3.connect(":memory:", isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    async def one(self, query, *parameters):
        row = self.db.execute(query, parameters).fetchone()
        return dict(row) if row is not None else None

    async def all(self, query, *parameters):
        return [dict(row) for row in self.db.execute(query, parameters)]


class ServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.adapter = SqliteAdapter()
        self.service = SandboxService(self.adapter, enabled=True)
        self.addCleanup(self.adapter.db.close)

    async def send(self, verb, path, data=None):
        return await self.service.request(verb, BASE + path, json.dumps(data) if data is not None else "")

    async def create(self):
        status, _ = await self.send("POST", "/scores/demo", {"musicxml": FIXTURE})
        self.assertEqual(status, 201)

    async def test_local_gate_and_exact_fixture(self):
        self.assertEqual((await SandboxService(self.adapter, enabled=False).request("GET", BASE + "/health", ""))[0], 404)
        self.assertEqual((await self.service.request("GET", "https://example.org/health", ""))[0], 404)
        self.assertEqual((await self.send("POST", "/scores/demo", {"musicxml": FIXTURE + "\n"}))[0], 400)
        await self.create()
        self.assertEqual((await self.send("POST", "/scores/demo", {"musicxml": FIXTURE}))[0], 409)
        self.assertEqual((await self.send("GET", "/scores/demo/source"))[1]["musicxml"], FIXTURE)

    async def test_preview_cancel_commit_and_restore(self):
        await self.create()
        branch = "/scores/demo/four-string"
        status, preview = await self.send("POST", branch + "/preview", ADJUST)
        self.assertEqual(status, 200)
        self.assertEqual(preview["before_midi"], 28)
        self.assertEqual(preview["after_midi"], 40)
        self.assertEqual((await self.send("GET", branch))[1]["revision"], 0)
        status, committed = await self.send("POST", branch + "/commit", ADJUST)
        self.assertEqual((status, committed["revision"]), (201, 1))
        self.assertEqual((await self.send("GET", "/scores/demo/original"))[1]["musicxml"], FIXTURE)
        self.assertNotEqual((await self.send("GET", branch))[1]["musicxml"], FIXTURE)
        self.assertEqual((await self.send("POST", branch + "/commit", ADJUST))[0], 409)
        restored = await self.send("POST", branch + "/restore", {"expected_revision": 1})
        self.assertEqual((restored[0], restored[1]["revision"]), (201, 2))
        self.assertEqual((await self.send("GET", branch))[1]["musicxml"], FIXTURE)
        self.assertEqual([x["revision"] for x in (await self.send("GET", branch + "/history"))[1]["revisions"]], [0, 1, 2])

    async def test_d1_failure_is_not_acknowledged_as_a_save(self):
        class MissingDatabase:
            async def one(self, *_args):
                raise RuntimeError("simulated local D1 failure")
        service = SandboxService(MissingDatabase(), enabled=True)
        status, payload = await service.request("GET", BASE + "/scores/demo/original", "")
        self.assertEqual((status, payload), (503, {"error": "local D1 unavailable"}))

    async def test_conflicting_submit_and_strict_types(self):
        await self.create()
        branch = "/scores/demo/four-string"
        bad = dict(ADJUST, expected_revision=True)
        self.assertEqual((await self.send("POST", branch + "/commit", bad))[0], 400)
        b = dict(ADJUST, key="m01-n03", midi=35, string=4, fret=7, reason="A different edit")
        a_result, b_result = await asyncio.gather(self.send("POST", branch + "/commit", ADJUST),
                                                  self.send("POST", branch + "/commit", b))
        self.assertEqual(sorted((a_result[0], b_result[0])), [201, 409])
        history = (await self.send("GET", branch + "/history"))[1]["revisions"]
        self.assertEqual(len(history), 2)

    async def test_unavailable_local_process_clock_is_reported_without_blocking_import(self):
        with patch("sandbox.b1.service.time.process_time_ns", side_effect=RuntimeError("timer unavailable")):
            status, result = await self.send("POST", "/scores/demo", {"musicxml": FIXTURE})
        self.assertEqual(status, 201)
        self.assertIsNone(result["parse_process_clock_ns"])

    async def test_d1_adapter_accepts_native_python_rows_from_workers_sdk(self):
        from types import SimpleNamespace
        from sandbox.b1.service import LocalD1

        class Binding:
            def prepare(self, _sql):
                return self

            def bind(self, *_parameters):
                return self

            async def all(self):
                return SimpleNamespace(results=[{"revision": 1}])

        self.assertEqual(await LocalD1(Binding()).one("SELECT", 0), {"revision": 1})
