"""Build a temporary, closed-by-default Wrangler project from tracked sources."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tomllib
from uuid import UUID

from sandbox.b2.access import AccessPolicy
from sandbox.b1.service import FIXTURE_SHA256

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "sandbox/b2/wrangler.toml"
PLACEHOLDER = "00000000-0000-4000-8000-000000000001"
FIELDS = ("B2_ORIGIN", "B2_ACCESS_ISSUER", "B2_ACCESS_AUD", "B2_OWNER_EMAIL")


def stage(path, *, target=False):
    path.mkdir(mode=0o700, parents=False, exist_ok=False)
    config = TEMPLATE.read_text()
    spec = tomllib.loads(config)
    if (spec.get("name") != "bassnote-sandbox" or spec.get("main") != "entry.py"
            or spec.get("workers_dev") is not False or spec.get("preview_urls") is not False
            or set(spec) != {"name", "main", "compatibility_date", "compatibility_flags",
                             "workers_dev", "preview_urls", "send_metrics", "observability", "d1_databases"}
            or spec["d1_databases"] != [{"binding": "DB", "database_name": "bassnote-sandbox-db",
                                         "database_id": PLACEHOLDER}]):
        raise ValueError("unexpected sandbox Wrangler target")
    release = {}
    if target:
        d1 = os.environ.get("BASSNOTE_SANDBOX_D1_ID", "")
        if not re.fullmatch(r"[a-f0-9-]{36}", d1) or str(UUID(d1)) != d1 or d1 == PLACEHOLDER:
            raise ValueError("preset dedicated D1 UUID required")
        release = {name: os.environ.get(name, "") for name in FIELDS}
        AccessPolicy(*release.values())
        config = config.replace(PLACEHOLDER, d1)
    if release:
        config += "\n[vars]\n" + "".join(f"{key} = {json.dumps(value, ensure_ascii=False)}\n" for key, value in release.items())
    (path / "wrangler.toml").write_text(config)
    for rel in ("bassnote", "sandbox", "sandbox/b1", "sandbox/b2"):
        (path / rel).mkdir(parents=True, exist_ok=True)
        (path / rel / "__init__.py").touch()
    for rel in ("bassnote/score_core.py", "sandbox/b1/d1_sql.py", "sandbox/b1/service.py",
                "sandbox/b2/access.py", "sandbox/b2/probe.py"):
        shutil.copyfile(ROOT / rel, path / rel)
    shutil.copyfile(ROOT / "sandbox/b2/entry.py", path / "entry.py")
    shutil.copyfile(ROOT / "sandbox/b1/pyproject.toml", path / "pyproject.toml")
    fixture = (ROOT / "fixtures/night-road-01/answer.musicxml").read_bytes()
    if hashlib.sha256(fixture).hexdigest() != FIXTURE_SHA256:
        raise ValueError("bundled fixture does not match")
    (path / "sandbox/b2/fixture.py").write_text(f"FIXTURE = {fixture!r}\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path)
    parser.add_argument("--target", action="store_true")
    args = parser.parse_args()
    stage(args.path, target=args.target)
