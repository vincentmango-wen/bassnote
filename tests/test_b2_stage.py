import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch

from sandbox.b2.stage import stage


class StageTests(unittest.TestCase):
    def test_local_bundle_has_no_route_or_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "stage"
            stage(path)
            cfg = tomllib.loads((path / "wrangler.toml").read_text())
            self.assertEqual(cfg["name"], "bassnote-sandbox")
            self.assertIs(cfg["workers_dev"], False)
            self.assertIs(cfg["preview_urls"], False)
            self.assertNotIn("vars", cfg)
            self.assertEqual(cfg["d1_databases"][0]["database_name"], "bassnote-sandbox-db")
            self.assertTrue((path / "sandbox/b2/fixture.py").is_file())
            self.assertFalse((path / "sandbox/b1/entry.py").exists())

    def test_target_is_refused_without_identity_or_real_database_value(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict("os.environ", {}, clear=True):
            with self.assertRaises(ValueError):
                stage(Path(tmp) / "stage", target=True)
