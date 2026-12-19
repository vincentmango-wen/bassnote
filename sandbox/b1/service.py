"""Fixture-only B1 service behind the real local Python Worker entry point."""
import hashlib
import json
import re
import time
from urllib.parse import urlsplit

from bassnote.score_core import NoteEdit, ScoreError, ScoreProject
from sandbox.b1.d1_sql import GET_HEAD, GET_REVISION, GET_SCORE, INSERT_REVISION, INSERT_SCORE, LIST_REVISIONS

FIXTURE_SHA256 = "f94be0c8a334b43e9c9c667140585d195551c692ed64886d829531f22de1bed1"
PROVENANCE = "Repository-owned Night Road Study 01 MusicXML"
MAX_BYTES = 256 * 1024
MAX_REVISION = 64
ROUTE = re.compile(r"/scores/(?P<score>[a-z0-9-]{1,32})(?:/(?P<branch>source|original|four-string)(?:/(?P<action>history|preview|commit|restore))?)?")


class RequestError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def is_loopback(url):
    try:
        parsed = urlsplit(url)
        return parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost", "::1")
    except ValueError:
        return False


def _bounded_bytes(xml):
    if not isinstance(xml, str):
        raise RequestError(400, "expected MusicXML text")
    try:
        data = xml.encode("utf-8")
    except UnicodeError as error:
        raise RequestError(400, "invalid Unicode") from error
    if len(data) > MAX_BYTES:
        raise RequestError(413, "score exceeds local sandbox limit")
    return data


def _clock():
    try:
        return time.process_time_ns()
    except (AttributeError, RuntimeError, OSError):
        return None


def _project(xml):
    body = _bounded_bytes(xml)
    start_wall = time.perf_counter_ns()
    start_cpu = _clock()
    project = ScoreProject(body, PROVENANCE)
    end_cpu = _clock()
    elapsed = time.perf_counter_ns() - start_wall
    return project, {
        "parse_wall_ns": elapsed if elapsed > 0 else None,
        "parse_process_clock_ns": end_cpu - start_cpu
        if start_cpu is not None and end_cpu is not None and end_cpu > start_cpu else None,
    }


class LocalD1:
    def __init__(self, binding):
        self.binding = binding

    async def all(self, sql, *args):
        query = self.binding.prepare(sql)
        if args:
            query = query.bind(*args)
        result = await query.all()
        rows = result["results"] if isinstance(result, dict) else result.results
        if hasattr(rows, "to_py"):
            rows = rows.to_py()
        return [row if isinstance(row, dict) else dict(row.to_py()) for row in rows]

    async def one(self, sql, *args):
        rows = await self.all(sql, *args)
        return rows[0] if rows else None


class SandboxService:
    def __init__(self, db, *, enabled=False):
        self.db = db
        self.enabled = enabled

    async def _one(self, query, *args):
        try:
            return await self.db.one(query, *args)
        except Exception as error:
            raise RequestError(503, "local D1 unavailable") from error

    async def _all(self, query, *args):
        try:
            return await self.db.all(query, *args)
        except Exception as error:
            raise RequestError(503, "local D1 unavailable") from error

    async def request(self, method, url, body):
        if not self.enabled or not is_loopback(url):
            return 404, {"error": "local sandbox only"}
        path = urlsplit(url).path
        if method == "GET" and path == "/health":
            return 200, {"mode": "local-only"}
        match = ROUTE.fullmatch(path)
        if not match:
            return 404, {"error": "unknown sandbox route"}
        try:
            return await self._route(method, match["score"], match["branch"], match["action"], body)
        except RequestError as error:
            return error.status, {"error": str(error)}
        except ScoreError as error:
            return 400, {"error": str(error)}

    async def _route(self, method, score, branch, action, body):
        if method == "GET":
            if branch == "source" and action is None:
                record = await self._one(GET_SCORE, score)
                if record is None:
                    raise RequestError(404, "score not found")
                return 200, {"musicxml": record["xml_text"], "provenance": record["provenance"]}
            if branch in ("original", "four-string"):
                head = await self._one(GET_HEAD, score, branch)
                if head is None:
                    raise RequestError(404, "score not found")
                if action is None:
                    project, _ = _project(head["xml_text"])
                    return 200, {"revision": head["revision"], "musicxml": project.export(branch).decode("utf-8")}
                if action == "history":
                    rows = await self._all(LIST_REVISIONS, score, branch)
                    return 200, {"revisions": sorted(rows, key=lambda row: row["revision"])}
            raise RequestError(404, "unknown sandbox route")

        if method != "POST":
            raise RequestError(405, "unsupported sandbox method")
        if not isinstance(body, str) or len(body) > 2 * MAX_BYTES:
            raise RequestError(413, "request exceeds local sandbox limit")
        try:
            payload = json.loads(body)
        except (ValueError, RecursionError) as error:
            raise RequestError(400, "expected JSON") from error
        if not isinstance(payload, dict):
            raise RequestError(400, "expected JSON object")
        if branch is None:
            if set(payload) != {"musicxml"}:
                raise RequestError(400, "expected MusicXML field only")
            xml = payload["musicxml"]
            if hashlib.sha256(_bounded_bytes(xml)).hexdigest() != FIXTURE_SHA256:
                raise RequestError(400, "only the bundled original fixture is accepted")
            project, metrics = _project(xml)
            project.export("four-string")
            if await self._one(GET_SCORE, score) is not None:
                raise RequestError(409, "score already exists")
            try:
                saved = await self._one(INSERT_SCORE, score, PROVENANCE, xml)
            except RequestError:
                if await self._one(GET_SCORE, score) is not None:
                    raise RequestError(409, "score already exists") from None
                raise
            if saved is None or saved.get("score_id") != score:
                raise RequestError(503, "local D1 did not confirm the import")
            return 201, {"revision": 0, **metrics}

        if branch not in ("original", "four-string") or action not in ("preview", "commit", "restore"):
            raise RequestError(404, "unknown sandbox route")
        expected = payload.get("expected_revision")
        if type(expected) is not int or not 0 <= expected <= MAX_REVISION:
            raise RequestError(400, "expected a bounded integer revision")
        head = await self._one(GET_HEAD, score, branch)
        if head is None:
            raise RequestError(404, "score not found")
        if head["revision"] != expected:
            raise RequestError(409, "stale score revision")
        restore_target = None
        if action == "restore":
            if set(payload) != {"expected_revision"}:
                raise RequestError(400, "unexpected restore fields")
            # A restore row points to the content it reinstated, not to another
            # edit. Follow previous restore markers before selecting a parent.
            previous = head
            while previous["undo_target"] is not None:
                previous = await self._one(GET_REVISION, score, branch, previous["undo_target"])
                if previous is None:
                    raise RequestError(503, "local D1 history unavailable")
            restore_target = previous["parent_revision"]
            if restore_target is None:
                raise RequestError(409, "no earlier score to restore")
            target = await self._one(GET_REVISION, score, branch, restore_target)
            if target is None:
                raise RequestError(503, "local D1 history unavailable")
            project, _ = _project(target["xml_text"])
            xml, reason = project.export(branch).decode("utf-8"), "restore prior snapshot"
        else:
            if set(payload) != {"expected_revision", "key", "midi", "string", "fret", "reason"}:
                raise RequestError(400, "expected a single structured note edit")
            edit = NoteEdit(*(payload[key] for key in ("key", "midi", "string", "fret", "reason")))
            project, metrics = _project(head["xml_text"])
            preview = project.preview(branch, 0, (edit,))
            if action == "preview":
                project.cancel(preview)
                result = preview.changes[0]
                return 200, {"revision": expected, "before_midi": result.before.midi,
                             "after_midi": result.after.midi, **metrics}
            project.confirm(preview)
            xml, reason = project.export(branch).decode("utf-8"), edit.reason.strip()
        if expected >= MAX_REVISION:
            raise RequestError(409, "local history cap reached")
        _bounded_bytes(xml)
        saved = await self._one(INSERT_REVISION, score, branch, expected, xml, reason, restore_target)
        if saved is None:
            raise RequestError(409, "stale score revision")
        return 201, {"revision": saved["revision"]}
