## 0. P2-0: design-only review

- [x] Re-read approved Notion design, repository guide, active specs and D baseline; isolate documentation draft.
- [x] Review v2 mock and produce standalone zh-Hant v3 mock with the five design decisions (not runtime).
- [x] Owner confirms D1–D5 and v3 mock; record actual choices. [Owner approval, 2026-12-29 21:24 Asia/Taipei](https://app.slack.com/archives/C0CTK0R7B9S/p1798550692377279): “v3 mock and all five decisions OK.”
- [x] Local OpenSpec 2.4.1 strict validation and four-artifact-only diff checked; v3 Chromium 20/20 viewport/state checks, no external requests.
- [x] Owner approved opening English spec-only PR #17.
- [x] CI and review passed; owner separately approved #17 merge. Result main c547e7f8cd36f197be02ce458e83c7e46f1b9347. No P2-1 authorization implied.

## 1. P2-1: independently authorized offline implementation

- [x] Use writing-plans/TDD after explicit approval; inventory source and actual accepted MusicXML parser limits, isolate D rollback baseline.
- [x] RED/GREEN owner/JWT/scope/state/nonce, allowlist-empty, expired and direct-endpoint denial; token/no-cache/log tests.
- [x] RED/GREEN exact POST policy, pinned staged version, checksum/length/parser/cap, conditional canonical put/reconcile and transactional metadata/receipt; crash/orphans/fence and retry window tests.
- [x] RED/GREEN duplicate/copy, original/four branches, undo, soft delete deadline/restore/delete race, quota reservations and limits.
- [x] RED/GREEN non-destructive v1 sidecar, crash and offline outbox, existing data and bytes, logout/relogin, explicit save/download, conflict UI; four branch absent stays absent.
- [x] Browser matrix Chromium/WebKit (local emulated viewport, not physical device): 320/390/820/1200 and iPad portrait/landscape; focus, touch targets, locale, loading/empty/expired/offline/error, D fixed pane and tap/23→24, 16/208/600, update/rollback, offline reopens and export hashes.
- [x] Run existing Python/Node/browser suites, strict OpenSpec, build, diff and artifact manifest; fixed candidate+ZIP SHA and actual results. Mark unavailable checks unverified and stop. Separate PR/merge approvals.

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

## P2-1 local execution plan (owner approved 2026-12-29)

Implementation remains local and secret-free. Baseline main c547e7f with exact reviewed tree; no release, cloud calls, PR, or merge. Owner separately approved P2-1 on 2026-12-29: https://app.slack.com/archives/C0CTK0R7B9S/p1798552982061239.

- [x] Backend RED: test MusicXML allowlist/byte identity, API gateway trusted-claim authorization, list/session, pinned upload/version/hash, race/receipt, conflict copy, cleanup and trash; inspect failing tests first. Implement domain service in `bassnote/private_library.py`, storage adapters in `bassnote/private_library_aws.py`, Lambda entrypoint in `bassnote/private_library_handler.py`. Inject clock and storage; never instantiate clients during tests.
- [x] Frontend RED: test PKCE/state/nonce/ephemeral session, authenticated API and no background write; implement `src/cloud-auth.js`, `src/cloud-api.js`, and `src/cloud-store.js` with independent IndexedDB, frozen local draft/op and conditional readback. Test separate legacy database remains v1, D rollback saves new row, pending payload unchanged across reload.
- [x] Frontend RED: real-browser tests for library, signed-out, conflict and trash; implement `src/library.html, cloud-library.js, library.css`, callback real asset and existing reader link/open by local record ID; retain D reader, measure navigation, local save/export, no auth/API cache. Local test server/doubles only. Do not add service credentials or enable cloud by default.
- [x] Build and run existing Python/Node/Chromium/WebKit suites plus P2 regressions. Validate actual CSS/focus/44px and fixed reader tests; preserve thresholds. Strict validation, exact artifact manifest and deterministic fixed ZIP; report only verified results and stop at any unresolved gate. PR remains separately approved.

P2-1 offline evidence (2026-12-29): Python 80/80, root Node 5/5, app tests 47/47 per Chromium and WPE WebKit (full suite plus targeted reruns of final localhost TLS provider fixture and focus), no skipped local cases, OpenSpec 10/10. Exact D → P2 → D → P2 same-origin rollback and reactivation preserved 3/3 byte hashes each, new D save and P2 frozen outbox. Signed-out and offline fixtures used local synthetic data, no real AWS or Google. Timing gates unchanged. Physical iPad/Safari heap, AWS/Google credentials/permissions/deployment and resource costs remain unverified and belong to P2-2–P2-4. Public cloud config is null. Separate PR approval outstanding.


## PR #18 review correction round 4 (owner approved 2026-12-30)

- [x] Authority: owner-approved narrow scope in https://app.slack.com/archives/C0CTK0R7B9S/p1798594906135009. Reproduce committing recovery rejection and deleted-parent copy failure; preserve prior three rounds.
- [x] Add status/confirmed stop/export to committing drafts with existing fence and receipt checks; independently create new original intent for received score-deleted conflicts, preserve frozen variants and previous draft. Extend real storage and local TLS UI regressions and in-memory server contract tests.
- [x] Complete offline acceptance: Python 89/89, root Node 5/5, Chromium 56/56, WPE WebKit 56/56, OpenSpec strict 10/10. Three store RED failures and the old UI missing the readback control were reproduced before GREEN. No skipped cases or loosened thresholds; no live actions.
- [ ] Verify immutable candidate, update only existing PR #18 and check CI/Codex; separately request owner merge approval. D stays live.

## PR #18 fifth review correction (owner approved 2026-12-30)

- [x] Owner approved only the missing-parent initiation response and its recovery (https://app.slack.com/archives/C0CTK0R7B9S/p1798597631331629). Reproduce pending retry and invisible conflict before fixing. Keep exact response/endpoint and state guards; preserve old draft and both frozen variants, reuse independent copy flow, no changes to service or existing thresholds.
- [x] Offline verification: Python 90/90, root Node 5/5, Chromium 58/58, WebKit 58/58, OpenSpec strict 10/10; no skipped local tests. RED reproduced repeated begin and missing UI controls; GREEN exact missing-parent, unrelated errors, concurrent claim and frozen copy tests passed. Existing performance and rollback gates passed unchanged.
- [ ] Verify exact fixed artifact, update only PR #18, check CI and review; no merge or deployment.

## PR #18 sixth review correction (owner approved 2026-12-30)

- [x] Owner approved only repeat-copy provenance (https://app.slack.com/archives/C0CTK0R7B9S/p1798598845808299). Reproduce stale-metadata without score detail; retain copyOf and frozen variants. If the source is missing, reuse the exact fifth-round initiation conflict, with a separately confirmed independent copy. No server changes.
- [x] Offline verification: Python 91/91, root Node 5/5, Chromium 59/59, WebKit 59/59, OpenSpec strict 10/10. RED demonstrated invalid-id and missing receipt; GREEN confirmed active/missing parent, provenance and preserved local bytes. All previous performance, rollback and safety checks unchanged.
- [ ] Deterministic artifact, same-head CI and review; no merge or deployment.
