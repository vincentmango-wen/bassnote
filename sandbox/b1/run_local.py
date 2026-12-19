"""Run the B1 evidence against real local workerd/Miniflare and a disposable D1."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import signal
import shutil
import socket
from statistics import median
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from xml.dom import minidom

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FIXTURE = ROOT / "fixtures/night-road-01/answer.musicxml"
WRANGLER_VERSION = "4.176.0"
PYWRANGLER_VERSION = "1.17.10"
PYODIDE_BUNDLE = "pyodide_314.0.6_2026-08-17_13.capnp.bin"
PYODIDE_BYTES = 13_717_384
PYODIDE_SHA256 = "be7045d1b63520c23a26c4e895b77d5eedc53736db7bb45063caa3f8c8dc6a71"
PROBE_A = {"expected_revision": 0, "key": "m01-n01", "midi": 40, "string": 3, "fret": 7,
           "reason": "Practice octave in owned fixture"}
PROBE_B = {"expected_revision": 0, "key": "m01-n03", "midi": 35, "string": 4, "fret": 7,
           "reason": "Alternate practice position in owned fixture"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def check(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def request(port, route, payload=None):
    req = Request(f"http://127.0.0.1:{port}{route}", data=
                  json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None,
                  headers={"Content-Type": "application/json"})
    opener = build_opener(ProxyHandler({}), NoRedirect)
    try:
        response = opener.open(req, timeout=12)
    except HTTPError as error:
        response = error
    with response:
        raw = response.read(1_000_000)
        try:
            return response.status, json.loads(raw)
        except (ValueError, UnicodeError) as error:
            raise RuntimeError(f"Non-JSON response (HTTP {response.status}) at {route}") from error


def tool_environment(work):
    # Do not pass through credentials or developer wrangler configuration.
    inherited = ("PATH", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy",
                 "no_proxy", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS",
                 "XDG_CACHE_HOME", "UV_CACHE_DIR", "UV_PYTHON_INSTALL_DIR", "UV_TOOL_DIR",
                 "UV_TOOL_BIN_DIR", "npm_config_cache", "NPM_CONFIG_CACHE", "TMPDIR")
    env = {name: os.environ[name] for name in inherited if name in os.environ}
    # Package caches can be reused; no secret or account configuration is consulted.
    for name in ("home", "config", "data"):
        (work / name).mkdir()
    env.update(HOME=str(work / "home"), XDG_CONFIG_HOME=str(work / "config"),
               XDG_DATA_HOME=str(work / "data"), NO_COLOR="1", CI="1",
               WRANGLER_SEND_METRICS="false", WRANGLER_HIDE_BANNER="true",
               npm_config_userconfig=str(work / "home" / ".npmrc"), UV_NO_PROGRESS="1")
    return env


def stage(work):
    for rel in ("sandbox/b1", "bassnote", "migrations"):
        (work / rel).mkdir(parents=True, exist_ok=True)
    for name in ("entry.py", "pyproject.toml", "wrangler.toml", "start_local.mjs"):
        shutil.copyfile(HERE / name, work / name)
    for name in ("d1_sql.py", "service.py"):
        shutil.copyfile(HERE / name, work / "sandbox/b1" / name)
    shutil.copyfile(ROOT / "bassnote/score_core.py", work / "bassnote/score_core.py")
    for name in ("sandbox/__init__.py", "sandbox/b1/__init__.py", "bassnote/__init__.py"):
        (work / name).touch()
    shutil.copyfile(HERE / "migrations/0001_score_revisions.sql", work / "migrations/0001_score_revisions.sql")


def local_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


@contextmanager
def worker(work, env, label):
    port = local_port()
    log_path = work / f"worker-{label}.log"
    command = ["node", "start_local.mjs", str(port)]
    with log_path.open("w+") as log:
        process = subprocess.Popen(command, cwd=work, env=env, stdout=log, stderr=subprocess.STDOUT,
                                   start_new_session=True)
        try:
            deadline = time.monotonic() + 180
            while time.monotonic() < deadline and process.poll() is None:
                try:
                    health = request(port, "/health")
                except (URLError, TimeoutError, ConnectionError, RuntimeError):
                    time.sleep(0.25)
                    continue
                check(health == (200, {"mode": "local-only"}), "unexpected worker identity")
                break
            else:
                raise RuntimeError("local Python Worker did not start")
            yield port
        except Exception:
            log.seek(0)
            print(log.read()[-6500:])
            raise
        finally:
            try:
                process.send_signal(signal.SIGTERM)
                process.wait(timeout=12)
            except ProcessLookupError:
                process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait(timeout=5)


def _structure(element):
    """Independent DOM reader: ignore indentation between elements only."""
    attrs = tuple(sorted(element.attributes.items())) if element.hasAttributes() else ()
    children = tuple(_structure(child) for child in element.childNodes if child.nodeType == child.ELEMENT_NODE)
    text = "".join(child.data for child in element.childNodes if child.nodeType in (child.TEXT_NODE, child.CDATA_SECTION_NODE))
    return element.tagName, attrs, text.strip(), children


def _verify_edit(original, exported, winning_edit):
    original_doc, edited_doc = (minidom.parseString(xml) for xml in (original, exported))
    before, after = ([n for n in d.getElementsByTagName("note") if n.getAttribute("id") == winning_edit["key"]][0]
                     for d in (original_doc, edited_doc))
    check(after.getElementsByTagName("string")[0].firstChild.data == str(winning_edit["string"]), "wrong edited string")
    check(after.getElementsByTagName("fret")[0].firstChild.data == str(winning_edit["fret"]), "wrong edited fret")
    if winning_edit is PROBE_A:
        check(after.getElementsByTagName("octave")[0].firstChild.data == "2", "wrong edited octave")
    for tag in ("octave", "string", "fret"):
        after.getElementsByTagName(tag)[0].firstChild.data = before.getElementsByTagName(tag)[0].firstChild.data
    check(_structure(original_doc.documentElement) == _structure(edited_doc.documentElement),
          "unrelated MusicXML changed")


def run_suite(work, env):
    original = FIXTURE.read_bytes().decode("utf-8")
    fixtures = {"musicxml": original}
    branch = "/scores/night-road/four-string"
    metrics = []
    with worker(work, env, "first") as port:
        status, summary = request(port, "/scores/night-road", fixtures)
        check(status == 201, f"fixture import failed with HTTP {status}")
        metrics.append(summary)
        status, preview = request(port, branch + "/preview", PROBE_A)
        check(status == 200 and (preview["before_midi"], preview["after_midi"]) == (28, 40), "preview differs")
        for _ in range(12):
            status, sample = request(port, branch + "/preview", PROBE_A)
            check(status == 200, "repeated parse/preview failed")
            metrics.append(sample)
        zero = request(port, branch + "/history")[1]["revisions"]
        check(len(zero) == 1 and zero[0]["revision"] == 0, "discarded preview wrote history")
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda p: request(port, branch + "/commit", p), (PROBE_A, PROBE_B)))
        check(sorted(status for status, _ in results) == [201, 409], f"expected one edit and one stale conflict: {results}")
        winning = PROBE_A if results[0][0] == 201 else PROBE_B

    with worker(work, env, "restarted") as port:
        start = request(port, "/scores/night-road/source")[1]["musicxml"]
        other = request(port, "/scores/night-road/original")[1]
        changed = request(port, branch)[1]
        history = request(port, branch + "/history")[1]["revisions"]
        check(start == original and other == {"revision": 0, "musicxml": original}, "source or original branch changed")
        check(changed["revision"] == 1 and len(history) == 2 and history[1]["reason"] == winning["reason"],
              "lost persisted history or unexpected orphan")
        check(history[1]["parent_revision"] == 0, "wrong revision parent")
        check(request(port, branch + "/commit", winning)[0] == 409, "stale edit succeeded after restart")
        _verify_edit(original, changed["musicxml"], winning)
        status, restored = request(port, branch + "/restore", {"expected_revision": 1})
        check((status, restored.get("revision")) == (201, 2), "restore did not append a revision")
        check(request(port, branch)[1]["musicxml"] == original, "restored score differs at byte level")
        after_restore = request(port, branch + "/history")[1]["revisions"]
        check(after_restore[-1]["undo_target"] == 0, "restore target missing")

    wall = [m["parse_wall_ns"] / 1e6 for m in metrics if m["parse_wall_ns"] is not None]
    cpu = [m["parse_process_clock_ns"] / 1e6 for m in metrics if m["parse_process_clock_ns"] is not None]
    print(json.dumps({"runtime": "local Python Worker / Miniflare D1", "fixture_sha256": hashlib.sha256(original.encode()).hexdigest(),
                      "checks": "import, preview/cancel, one competing commit, restart, both exports, exact restore",
                      "parse_wall_ms": {"samples": len(wall), "median": round(median(wall), 3), "max": round(max(wall), 3)} if wall else None,
                      "parse_process_clock_ms": {"samples": len(cpu), "median": round(median(cpu), 3),
                                                 "max": round(max(cpu), 3)} if cpu else None,
                      "hosted_cpu_limit_verified": False}, ensure_ascii=False))


def _configure_official_runtime(work, env):
    """Cache the pinned public bundle over HTTPS; workerd uses it without DNS."""
    cache = work / "pyodide-cache"
    cache.mkdir()
    bundle_path = cache / PYODIDE_BUNDLE
    override = os.environ.get("BASSNOTE_PYODIDE_BUNDLE_FILE")
    if override:
        with Path(override).open("rb") as source:
            data = source.read(PYODIDE_BYTES + 1)
    else:
        url = f"https://pyodide-capnp-bin.edgeworker.net/{PYODIDE_BUNDLE}"
        subprocess.run(["curl", "--disable", "--fail", "--silent", "--show-error",
                        "--proto", "=https", "--max-time", "45", "--max-filesize", str(PYODIDE_BYTES),
                        "--output", str(bundle_path), url], cwd=work, env=env, check=True, timeout=55)
        data = bundle_path.read_bytes()
    check(len(data) == PYODIDE_BYTES and hashlib.sha256(data).hexdigest() == PYODIDE_SHA256,
          "official runtime bundle bytes do not match pinned release")
    if override:
        bundle_path.write_bytes(data)
    binary = subprocess.check_output(["node", "-e", "process.stdout.write(require('workerd').default)"],
                                     cwd=work, env=env, text=True, timeout=15).strip()
    binary = Path(binary).resolve()
    check(binary.is_relative_to(work / "node_modules") and binary.is_file(), "unexpected local workerd binary")
    wrapper = work / "workerd-local"
    wrapper.write_text(
        '#!/bin/sh\nif [ "$1" = serve ]; then\n  shift\n'
        '  exec "$BASSNOTE_WORKERD_BIN" serve "--pyodide-bundle-disk-cache-dir=$BASSNOTE_PYODIDE_CACHE" "$@"\n'
        'fi\nexec "$BASSNOTE_WORKERD_BIN" "$@"\n', encoding="utf-8")
    wrapper.chmod(0o700)
    env.update(MINIFLARE_WORKERD_PATH=str(wrapper), BASSNOTE_WORKERD_BIN=str(binary),
               BASSNOTE_PYODIDE_CACHE=str(cache))


def main():
    with tempfile.TemporaryDirectory(prefix="bassnote-b1-") as work_dir:
        work = Path(work_dir)
        env = tool_environment(work)
        stage(work)
        npm = ["npm", "install", "--no-save", "--no-package-lock", "--no-audit", "--no-fund", f"wrangler@{WRANGLER_VERSION}"]
        subprocess.run(npm, cwd=work, env=env, check=True, timeout=120)
        subprocess.run(["uvx", "--from", f"workers-py=={PYWRANGLER_VERSION}", "pywrangler", "sync"],
                       cwd=work, env=env, check=True, timeout=180)
        _configure_official_runtime(work, env)
        wrangler = work / "node_modules/.bin/wrangler"
        subprocess.run([str(wrangler), "d1", "migrations", "apply", "DB", "--local",
                        "--persist-to", str(work / "state")], cwd=work, env=env, check=True, timeout=60)
        run_suite(work, env)


if __name__ == "__main__":
    main()
