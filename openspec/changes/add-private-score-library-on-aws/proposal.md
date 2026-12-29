## Why

BassNote D has passed the physical iPad local/offline and recovery exercise. The next goal is a private cross-device MusicXML library for one owner, without replacing the reliable local reader or turning the hobby project into an always-on service. The December 28 approved architecture A v2 and Notion “P1・P2 具體設計 v1” supersede the historical Cloudflare/D1 hosting preference for this AWS track; existing Cloudflare, B2 and AWS Lab remain untouched.

## What Changes

- Introduce a single enrolled Google identity via Cognito and a thin owner-authorized HTTP API on the existing HTTPS origin.
- Store bounded song, recording, score, branch, revision, upload and receipt metadata in one on-demand DynamoDB table and immutable MusicXML bytes in a separate private Taipei S3 library.
- Explicit manual upload/download, integrity verification, persistent outbox, conditional commits, conflict preservation, independent original/four-string histories and 30-day soft-deletion with reviewed recovery.
- Preserve D's fixed score pane, tap navigation, exact original export and local/offline behavior even without authentication. App-controlled interface remains Traditional Chinese only.
- Record the approved v3 mock and five binding design decisions: additive local storage, explicit conflict copy, recording/hash deduplication, manual expired-trash cleanup, and retained-byte usage review. [Owner approval, 2026-12-29 21:24 Asia/Taipei](https://app.slack.com/archives/C0CTK0R7B9S/p1798550692377279): “v3 mock and all five decisions OK.”

## Capabilities

### New Capabilities

- `private-score-library`: enrolled identity, metadata and immutable files, integrity-safe manual sync, conflict resolution, retention, backup, and reversible rollout.

### Modified Capabilities

None in this proposal. Existing local reader and Phase 0 safety contracts remain intact. Historical memory-only simulation stays explicitly a simulation until a separately approved real integration.

## Impact

P2-0 only: four English OpenSpec artifacts, standalone Traditional Chinese design mock and validation evidence outside the product tree. No runtime code, resource configuration, PR, merge, deployment, credentials, live requests, provider calls or purchases. No audio/AI, external streaming extraction, PDF generation, automatic four-string conversion, new custom domain, B2/D1 migration, or paid optional features. D remains online. P1-5 cost follow-up continues independently.

Future planning estimate US$0–3/month for P2 at one owner, 100 songs, 0.5 GB, 5 GB transfer and 10,000 API requests/month, not a quote or spend authorization. Entire basic system reserve US$5/month, US$1 warning, US$3 pause/review; total project ceiling NT$1,000/month. Actual Taipei pricing, shared allowances, CloudFront Free eligibility and Cognito federation terms require separate read-only P2-2 preflight. Opening the specification PR still requires separate owner approval; implementation, every external change, activation, release, destructive operation and owner enrollment also require their own later approval.
