"""Independent, fixed-fixture B2 operations; never call the B1 HTTP service."""
import asyncio
import hashlib
from urllib.parse import urlsplit

from bassnote.score_core import NoteEdit, ScoreProject
from sandbox.b1.d1_sql import GET_HEAD, GET_SCORE, INSERT_REVISION, INSERT_SCORE
from sandbox.b1.service import FIXTURE_SHA256, PROVENANCE

SCORE = "b2-night-road"
EDIT = NoteEdit("m01-n01", 40, 3, 7, "B2 synthetic edit")
PROBES = ("/b2/parse", "/b2/d1", "/b2/check")


class Probe:
    def __init__(self, origin, authorize, db, fixture):
        self.origin, self.authorize, self.db, self.fixture = origin, authorize, db, fixture

    def _project(self):
        if hashlib.sha256(self.fixture).hexdigest() != FIXTURE_SHA256:
            raise ValueError("wrong bundled fixture")
        return ScoreProject(self.fixture, PROVENANCE)

    async def request(self, method, url, token, has_body):
        try:
            target = urlsplit(url)
        except ValueError:
            return 404, {"error": "not found"}
        if (not self.origin or not url.startswith(self.origin + "/") or method != "POST"
                or target.path not in PROBES or "?" in url or "#" in url or has_body is True
                or not isinstance(token, str) or not 1 <= len(token) <= 8192
                or not await self.authorize(token) or (callable(has_body) and await has_body())):
            return 404, {"error": "not found"}
        try:
            project = self._project()
            original = project.export("original")
            four = project.export("four-string")
            if original != self.fixture or four != self.fixture:
                raise ValueError("initial exports differ")
            if target.path == "/b2/parse":
                return 200, {"probe": "parse", "fixture": "night-road-01", "both_exports": True}
            preview = project.preview("four-string", 0, (EDIT,))
            project.confirm(preview)
            edited = project.export("four-string").decode()
            if target.path == "/b2/check":
                return await self._check(edited)
            if await self.db.one(GET_SCORE, SCORE):
                return 409, {"error": "probe already seeded; check before retry"}
            try:
                result = await self.db.one(INSERT_SCORE, SCORE, PROVENANCE, self.fixture.decode())
            except Exception:
                if await self.db.one(GET_SCORE, SCORE):
                    return 409, {"error": "probe already seeded; check before retry"}
                raise
            if result != {"score_id": SCORE}:
                raise ValueError("initial write not verified")
            winners = await asyncio.gather(*(self.db.one(
                INSERT_REVISION, SCORE, "four-string", 0, edited, EDIT.reason, None
            ) for _ in range(2)))
            if winners.count({"revision": 1}) != 1 or winners.count(None) != 1:
                raise ValueError("expected one winner and one stale save")
            status, outcome = await self._check(edited)
            if status != 200:
                raise ValueError("post-write readback failed")
            return 201, {**outcome, "stale_save_rejected": True}
        except Exception:
            return 503, {"error": "probe unverified; stop and reconcile"}

    async def _check(self, edited):
        source = await self.db.one(GET_SCORE, SCORE)
        if source is None:
            return 404, {"error": "probe not seeded"}
        a, b = await asyncio.gather(*(self.db.one(GET_HEAD, SCORE, branch)
                                      for branch in ("original", "four-string")))
        if (source["xml_text"].encode() != self.fixture or a["revision"] != 0 or b["revision"] != 1
                or a["xml_text"].encode() != self.fixture or b["xml_text"] != edited
                or b["parent_revision"] != 0):
            return 503, {"error": "probe unverified; stop and reconcile"}
        return 200, {"probe": "d1", "original_revision": 0, "four_string_revision": 1,
                     "original_unchanged": True, "four_string_edited": True}
