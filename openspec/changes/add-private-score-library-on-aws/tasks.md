## 0. P2-0: design-only review

- [x] Re-read approved Notion design, repository guide, active specs and D baseline; isolate documentation draft.
- [x] Review v2 mock and produce standalone zh-Hant v3 mock with the five design decisions (not runtime).
- [x] Owner confirms D1–D5 and v3 mock; record actual choices. [Owner approval, 2026-12-29 21:24 Asia/Taipei](https://app.slack.com/archives/C0CTK0R7B9S/p1798550692377279): “v3 mock and all five decisions OK.”
- [x] Local OpenSpec 2.4.1 strict validation and four-artifact-only diff checked; v3 Chromium 20/20 viewport/state checks, no external requests.
- [ ] Owner approves opening English spec-only PR.
- [ ] CI and review; owner separately approves merge. No P2-1 authorization implied.

## 1. P2-1: independently authorized offline implementation

- [ ] Use writing-plans/TDD after explicit approval; inventory source and actual accepted MusicXML parser limits, isolate D rollback baseline.
- [ ] RED/GREEN owner/JWT/scope/state/nonce, allowlist-empty, expired and direct-endpoint denial; token/no-cache/log tests.
- [ ] RED/GREEN exact POST policy, pinned staged version, checksum/length/parser/cap, conditional canonical put/reconcile and transactional metadata/receipt; crash/orphans/fence and retry window tests.
- [ ] RED/GREEN duplicate/copy, original/four branches, undo, soft delete deadline/restore/delete race, quota reservations and limits.
- [ ] RED/GREEN non-destructive v1 sidecar, crash and offline outbox, existing data and bytes, logout/relogin, explicit save/download, conflict UI; four branch absent stays absent.
- [ ] Browser matrix Chromium/WebKit: 320/390/820/1200 and iPad portrait/landscape; focus, touch targets, locale, loading/empty/expired/offline/error, D fixed pane and tap/23→24, 16/208/600, update/rollback, offline reopens and export hashes.
- [ ] Run existing Python/Node/browser suites, strict OpenSpec, build, diff and artifact manifest; fixed candidate+ZIP SHA and actual results. Mark unavailable checks unverified and stop. Separate PR/merge approvals.

## 2. P2-2: preflight and resources, each separately approved

- [ ] Free plan/API behavior and Taipei service/pricing/allowance/quota checks; cost attribution review and owner cost decisions; STOP on unsupported/paid additions.
- [ ] Owner OAuth credential/MFA instructions with exact callback/redirect and no secret sharing; create only approved P2 resources, read back roles and policy, versions, limits, no-cache/CORS, tag/plan costs.
- [ ] Empty owner allowlist, own Google sign-in and separate exact sub pin; verify invalid/non-owner denied; no production data.
- [ ] Review rollback/teardown procedure and independent approval for any switch or write activation.

## 3. P2-3: owner-authorized synthetic canary

- [ ] Stage exact approved assets; only separately authorized switch. Verify CloudFront, direct API, direct S3 deny and scoped signed URL, no cache, no unexpected charges.
- [ ] Fault and replay canary on synthetic data, exact revision/receipt counts and SHA; any actual write beyond canary separately approved.
- [ ] Stop on drift, privilege or integrity anomaly; no auto-upgrade, no provider call, no deletion of valid data.

## 4. P2-4: physical acceptance

- [ ] iPad & second device: A upload/B download, short/208 and original/four SHA/export; same base one commit/409, response loss same receipt; copy and restore expiry behavior.
- [ ] Safari offline reopen 3/3, restored network manual sync, session expiry/logout retains bytes; preserve fixed reader and latency/heap criteria; verify actual costs/logs and backup restoration.
- [ ] Record results and owner approval before real personal library use.

## 5. P2-5: recovery / teardown (separate approvals)

- [ ] Verify write-disable / API rollback, same origin D reader with cached local scores; restore only after authorization.
- [ ] Read back cost and resource attribution. If teardown requested export manifest+exact hashes and independently verify restoration first; owner approves each irreversible deletion; no P1, Cloudflare, B2 or Lab changes.
