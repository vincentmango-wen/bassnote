import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


MIGRATION = Path(__file__).resolve().parents[1] / "sandbox/b1/migrations/0001_score_revisions.sql"
ORIGINAL = "<score>original</score>"
EDIT = "<score>edit</score>"


class D1SQLTests(unittest.TestCase):
    def setUp(self):
        from sandbox.b1 import d1_sql

        self.sql = d1_sql
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "score.sqlite"
        self.db = self.connect()
        self.addCleanup(self.db.close)
        self.db.executescript(MIGRATION.read_text())
        self.db.execute(self.sql.INSERT_SCORE, ("score", "fixture", ORIGINAL)).fetchall()

    def connect(self):
        db = sqlite3.connect(self.path, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        return db

    def head(self, branch):
        return self.db.execute(self.sql.GET_HEAD, ("score", branch)).fetchone()

    def edit(self, branch, expected, xml, reason="edit", target=None):
        return self.db.execute(
            self.sql.INSERT_REVISION, ("score", branch, expected, xml, reason, target)
        ).fetchone()

    def test_import_is_atomic_and_immutable(self):
        source = self.db.execute(self.sql.GET_SCORE, ("score",)).fetchone()
        self.assertEqual((source["xml_text"], source["provenance"]), (ORIGINAL, "fixture"))
        for branch in ("original", "four-string"):
            row = self.head(branch)
            self.assertEqual((row["revision"], row["xml_text"]), (0, ORIGINAL))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(self.sql.INSERT_SCORE, ("score", "changed", EDIT)).fetchall()
        self.assertEqual(self.db.execute(self.sql.GET_SCORE, ("score",)).fetchone()["xml_text"], ORIGINAL)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE scores SET xml_text = ?", (EDIT,))

    def test_undo_appends_exact_branch_snapshot_and_history_is_metadata_only(self):
        self.assertEqual(self.edit("four-string", 0, EDIT)["revision"], 1)
        self.assertEqual(self.head("original")["xml_text"], ORIGINAL)
        self.assertIsNone(self.edit("four-string", 1, EDIT, "undo", 0))
        self.assertEqual(self.edit("four-string", 1, ORIGINAL, "undo", 0)["revision"], 2)
        row = self.head("four-string")
        self.assertEqual((row["xml_text"], row["undo_target"]), (ORIGINAL, 0))
        prior = self.db.execute(self.sql.GET_REVISION, ("score", "four-string", 1)).fetchone()
        self.assertEqual(prior["xml_text"], EDIT)
        history = self.db.execute(self.sql.LIST_REVISIONS, ("score", "four-string")).fetchall()
        self.assertEqual({row["revision"] for row in history}, {0, 1, 2})
        self.assertNotIn("xml_text", history[0].keys())
        self.assertIsNone(self.edit("unrecognized", 2, EDIT))

    def test_two_writers_one_winner_no_orphan_after_restart(self):
        barrier = threading.Barrier(2, timeout=5)

        def save(xml):
            with closing(self.connect()) as db:
                barrier.wait()
                rows = db.execute(
                    self.sql.INSERT_REVISION, ("score", "original", 0, xml, "edit", None)
                ).fetchall()
                return rows[0] if rows else None

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(save, (EDIT, "<score>other</score>")))
        self.assertEqual(sum(result is not None for result in results), 1)
        self.db.close()
        self.db = self.connect()
        self.addCleanup(self.db.close)
        history = self.db.execute(self.sql.LIST_REVISIONS, ("score", "original")).fetchall()
        self.assertEqual({row["revision"] for row in history}, {0, 1})
        self.assertEqual(self.head("original")["revision"], 1)
        self.assertEqual(self.head("four-string")["revision"], 0)
