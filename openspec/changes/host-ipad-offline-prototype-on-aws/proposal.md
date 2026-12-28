## Why

The Cloudflare G4 custom-domain attachment failed; local HTTP has validated import but cannot prove trusted HTTPS offline reopening. Host the existing browser-only iPad prototype behind independent AWS HTTPS without touching the existing Cloudflare Worker/B2 or AWS Lab resources. The owner approved A v2's public static shell with no private data and Traditional Chinese only.

## What Changes

- Deliver only the reviewed static sandbox/ipad-musicxml/dist build through dedicated CloudFront and a private regular S3 REST origin secured by OAC.
- Remove the language selector and locale switching. Fix document language to zh-Hant and app-controlled text to Traditional Chinese. Preserve the user's original filename, score title, standard terminology and file bytes. No parser/storage/score/simulator behavior rewrite.
- Pin an immutable release prefix and per-file size/hash/MIME manifest; verify SW update/rollback on the same origin and record actual iPad offline acceptance.
- P1 no account, API, audio, upload, AI, paid provider, remote parsing, real sync, Cloudflare configuration, DNS or custom certificate. P2 Google-dependent private library is a separate change.

## Capabilities

### New Capabilities

- `aws-ipad-offline-hosting`: verified public static delivery from a private origin and standalone offline iPad acceptance.

### Modified Capabilities

None. Existing active `ipad-musicxml-local-import` contract and Phase 0 safety remain unchanged.

## Impact

Proposed affected app files limited to locale selector/locale-only wiring: sandbox/ipad-musicxml/src/index.html, app.js, i18n.js, optional obsolete selector CSS, browser.test.mjs. Narrow build/release allowlist verification tests and documentation may be proposed; preserve src/musicxml.js, storage.js, sw.js, sync.js, Python ScoreProject/core, dependency lockfile, workflows, existing B2/Worker unless separately reviewed and justified by specific regression. This documentation-only PR has no application modifications. The owner approved only this four-artifact specification PR on December 28, 2026 (Asia/Taipei). Implementation, merge, AWS actions, deployment, and paid operations require separate owner approval. Budget P1 preliminary US$0–1/month, entire baseline reserve US$5, warn $1 and pause/review $3; NT$1,000 total project budget is not permission to incur charges.
