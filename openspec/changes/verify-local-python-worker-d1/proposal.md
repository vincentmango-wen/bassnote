## Why

The offline MusicXML core passed on CPython. BassNote needs evidence from the actual local Python Workers runtime and a local D1 binding before asking the owner for any Cloudflare resources.

## What Changes

- Add a strictly local, fixture-only Python Worker and D1 migration, plus an isolated integration runner.
- Verify the unchanged score core can import, preview, cancel, edit, restore and export safely in that runtime.
- Verify independent score versions, revision continuity across restart, and exactly one winner for competing writes at the same expected revision. Report local timing only when the runtime exposes a usable clock.

## Capabilities

### New Capabilities

- `local-worker-sandbox`: B1 compatibility and local persistence evidence.

### Modified Capabilities

None.

## Impact

This adds only local code, migrations, tests and documentation. It uses no real user media, audio, accounts, cloud resources, credentials, provider APIs, deploy workflows or UI. Separate approval is required for cloud provisioning, credentials, deployment or production acceptance. Vincent approved B1 at 2026-12-19 13:59 Asia/Taipei.
