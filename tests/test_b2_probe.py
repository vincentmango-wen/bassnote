import asyncio
import sqlite3
import unittest
from pathlib import Path

from sandbox.b2.probe import Probe


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = (ROOT / "fixtures/night-road-01/answer.musicxml").read_bytes()
ORIGIN = "https://bassnote-sandbox.example.workers.dev"


class D1:
    def __init__(self):
        self.connection = sqlite3.connect(":memory:")
        self.connection.row_factory = sqlite3.Row
        self.connection.executescript((ROOT / "sandbox/b1/migrations/0001_score_revisions.sql").read_text())

    async def one(self, sql, *args):
        row = self.connection.execute(sql, args).fetchone()
        return dict(row) if row else None


class ProbeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.db = D1()
        self.calls = []

        async def authorize(token):
            self.calls.append(token)
            return token == "fixture-authorized"

        self.probe = Probe(ORIGIN, authorize, self.db, FIXTURE)

    async def request(self, path, *, method="POST", token="fixture-authorized", body=False, origin=ORIGIN):
        return await self.probe.request(method, origin + path, token, body)

    async def test_bad_origin_method_body_query_or_unknown_route_never_authenticates(self):
        for path, options in [
            ("/b2/parse", {"origin": ORIGIN.replace("https", "http")}),
            ("/b2/parse", {"origin": ORIGIN + ".invalid"}),
            ("/b2/parse", {"body": True}),
            ("/b2/parse?xml=x", {}),
            ("/b2/parse", {"method": "GET"}),
            ("/scores/anything", {}),
        ]:
            with self.subTest(path=path, options=options):
                self.assertEqual((await self.request(path, **options))[0], 404)
        self.assertEqual(self.calls, [])

    async def test_bad_assertion_rejects_before_use_of_invalid_fixture_or_database(self):
        self.probe.fixture = b"not XML"
        self.probe.db = None
        self.assertEqual((await self.request("/b2/parse", token="missing"))[0], 404)
        self.assertEqual((await self.request("/b2/d1", token=""))[0], 404)

    async def test_parse_returns_only_bounded_evidence(self):
        status, body = await self.request("/b2/parse")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"probe": "parse", "fixture": "night-road-01", "both_exports": True})

    async def test_d1_seed_is_one_time_and_readback_checks_both_branches(self):
        self.assertEqual((await self.request("/b2/check"))[0], 404)
        first, second = await asyncio.gather(self.request("/b2/d1"), self.request("/b2/d1"))
        self.assertEqual(sorted([first[0], second[0]]), [201, 409])
        status, p = await self.request("/b2/check")
        self.assertEqual((status, p["original_revision"], p["four_string_revision"]), (200, 0, 1))
        self.assertTrue(p["original_unchanged"])
        self.assertTrue(p["four_string_edited"])
