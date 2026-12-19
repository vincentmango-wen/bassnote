# BassNote B1: local Python Workers and D1

This is a fixture-only compatibility harness, not a deployable app. Its sole input score is the original MusicXML in `fixtures/night-road-01`. No audio file, cloud account, credentials, remote bindings or third-party APIs are involved. Do not run account, login or deploy commands for this harness.

## Reproduce

Run from the repository root on Linux or macOS with Python 3.12+, Node 24/npm, uv and curl:

```sh
python3 -m unittest discover -s tests -p 'test_b1*.py' -v
python3 -m sandbox.b1.run_local
```

The first command is dependency-free and runs in the existing offline CI. The second installs pinned Wrangler (4.176.0) and workers-py (1.17.10) into a disposable staging directory, fetches and hash-checks the official public Pyodide bundle, and applies migrations with `--local` only. Package/bundle acquisition can need Internet access; the test traffic is all loopback with an anonymous local Miniflare D1 binding. There is no Cloudflare API use. To reuse a previously downloaded bundle, set `BASSNOTE_PYODIDE_BUNDLE_FILE` to the local file; the same length and SHA-256 checks still run. The runtime uses workerd's documented disk-cache flag so it does not need to resolve the bundle host during the test. Never put a credential or real score in the staging directory.

The launcher starts two separate workerd processes using the same temporary D1 store and removes the staging directory when done. It uses Miniflare directly so the sandbox need not enumerate host network interfaces for Wrangler's interactive dev server. The listener is explicitly fixed to loopback, and the bundle contains no audio or secrets. The existing CI job does not install or run this toolchain.

## Evidence and limits

Confirm the original fixture imports in Python Workers, both revision streams survive restart, simultaneous saves against revision 0 yield one commit and one conflict, and replay remains stale. Inspect the two exported XML trees with a separate XML reader, then verify restore produces the original bytes under a new revision. The core itself remains unchanged. No certificate is issued for real iPad behavior, general MusicXML or Workers Free production performance.

The result prints local wall-clock timing and, only if available, a nonzero process-clock sample from the local runtime. Neither is the metered Cloudflare Free 10 ms CPU budget. Separate approval is required for any hosted tests, accounts, credentials, migration, deployment or provider use.

Observed in the disposable Linux run: 13 parsing wall-clock samples in local workerd (median 10 ms, max 79 ms); the Workers process CPU clock reported unavailable. A separate host CPython-only parse reference (25 samples, median 5.744 ms, max 12.104 ms) does not measure Pyodide CPU. The hosted 10 ms CPU decision therefore remains **unverified**, not pass or fail.
