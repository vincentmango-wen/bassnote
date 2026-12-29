## 1. Preflight and offline candidate

- [x] P1-0 Read-only preflight: reviewed exact GitHub main, repository visibility, name conflicts, region, quota, account-plan eligibility and available allowance data on December 28, 2026 (Asia/Taipei). Generic conclusion: eligible for a separate Flat-rate Free plan on the active paid account; confirm availability, exact globally unique name and plan compatibility again at authorized provisioning. No identifiers, inventory, or billing details in public notes. Actual combined invoice and S3 request costs remain unverified. No resource writes or cost-query charges.
- [x] P1-1 Confirm proposal/spec/mock and get separately scoped implementation approval. RED locale and release-manifest/rollback regression; minimal GREEN, original behavior preserved. Run npm ci --ignore-scripts --no-audit --no-fund, npm run build, npm test, pinned Chromium (install only in cloud if necessary), existing documented Python offline tests, OpenSpec 2.4.1 CLI version/validate --all --strict. Browser zh-only viewports/keyboard/offline and A/B/corrupt/rollback; verify exact allowed file manifest/ZIP hash. PR/merge separately authorized.

## 2. Separately approved provision and delivery

- [x] P1-2 Separately authorized owner MFA setup and readback completed: dedicated empty Taipei (`ap-east-2`) private S3 bucket, retained dedicated OAC, Deployed/Disabled CloudFront distribution, ACTIVE Flat-rate Free plan with included dedicated WAF; exact policy, region, config and plan verified. The original empty Tokyo bucket was removed after separate owner approval. No upload, enablement or unrelated resource changes. Tokyo CloudShell was an execution location only; regional operations explicitly targeted the respective approved bucket region.
- [ ] P1-3 Separately approve immutable upload, then enable; exact CDN HTTPS hash/MIME/root/S3 negative/unknown path checks after Deployed. Stop on anomalies, predefined rollback separately approved.

## 3. Physical acceptance and recovery

- [ ] P1-4 Owner-authorized actual iPad short+208, source hashes, 3/3 offline, cold/warm/jump measurements, storage failure, same-origin SW update and rollback. Record tested/unverified; no desktop substitution.
- [ ] P1-5 Cost and account-plan readback. Before approved cleanup export local backups, disable/Deployed, cancel plan where present, remove distribution/OAC/isolated ACL, clear exact app bucket objects and versions, delete and read back. P2 retains P1 origin if going forward. No B2/Cloudflare/Lab change. Baseline sync/archive separately reviewed.

P1-0 is read-only evidence, not completed implementation. P1-1 local implementation and P1-2 provisioning/readback have completed under separate approvals; P1-3 through P1-5 remain unchecked. P2 requires its own OpenSpec change and uses Taipei as the planned main resource region. P3 compute/model regional selection remains separately reviewed. The owner authorized only this two-file documentation update; PR merge, upload, enablement, deployment and subsequent runtime actions require separate approval.

### P1-1 local candidate review (2026-12-28)

Owner authorized local P1-1 implementation and verification only; PR, infrastructure and deployment remain separate. Scope: zh-Hant fixed copy, no selector, language-dependent UI messages or dangling label; parser, storage, worker/cache, sync simulation and source bytes unchanged. New Python-standard-library packer accepts the exact 17 distribution paths, validates generated shell digest/version, records path/MIME/bytes/SHA-256, and creates a deterministic ZIP without overwriting any prior candidate; 208-measure fixture is separate. No network-facing artifacts were uploaded.

RED: the locale regression failed on the existing selector; the release success regression failed because the packer did not exist. GREEN: both plus invalid path/missing/symlink/tampered shell checks and existing Node sync tests pass (5/5). Node 24.24.0 build passed; repository Python 58/58 and root Node 5/5. OpenSpec CLI 2.4.1 strict all 9/9. Full sandbox npm test attempted: 5 passed, 13 browser cases blocked at Chromium launch, 0 skipped. Pinned Chromium headless-shell download returned HTTP 403 and pre-existing binary wrapper lacked its executable; no browser results claimed. New browser locale, long offline and corrupt-update/A-B-A tests remain unvalidated, as do real iPad and CDN. P1-1 remains unchecked; stop before PR. When a browser is available, rerun all 18 cases, including original regressions. At separately authorized provisioning, prefer managed CachingDisabled if Free supports it; otherwise record effective TTL or completed authorized invalidation and verify ordinary CDN path hashes/MIME before Safari activation.

### P1-1 browser revalidation (2026-12-28)

Owner separately approved revalidation with an available Chromium executable. Used an isolated, pinned test-only Chromium 158.0.8127.0 (package @sparticuz/chromium@158.0.1, not the unavailable Playwright-pinned 161 build); no project dependency or lockfile changes. On the identical application and test bytes at local candidate 645c267, `CHROMIUM_PATH=/tmp/chromium npm test` completed: 18 PASS, 0 fail, 0 skip (13 real Chromium loopback tests, 5 Node). Browser checks include Chinese-only locale preferences and 5 viewports, visible keyboard focus, both score branches, 208-measure original offline reopen and exact backup, missing fonts/record, quota, corrupt update and A/B/A rollback on the same origin. Repacked dist ZIP and manifest compare byte-exact against the previously fixed candidate; physical Safari and AWS/CDN are not verified and remain separate gates. P1-1 local acceptance complete; PR, AWS resources, upload, deployment and other gates await separate authorization.

### P1-2 Taipei region and provisioning readback (2026-12-28)

After the original Tokyo provisioning (initial empty private bucket and dedicated, disabled CloudFront/OAC/Free subscription with included WAF), the owner approved Taipei (`ap-east-2`) as the main resource region. The approved sequence was executed manually by the owner with MFA: create a new empty private Taipei bucket, change only the existing distribution's S3 origin domain to its Taipei REST endpoint under an ETag condition, set the narrow bucket policy, and verify before cleanup. CloudShell in Tokyo was an execution location; regional requests explicitly targeted the appropriate approved bucket region. The owner separately authorized deletion of only the original empty Tokyo bucket after read-only checks showed no objects, versions, delete markers, multipart uploads, policy or CloudFront origin references. Final readback confirmed its absence, leaving the Taipei bucket retained; no unrelated resource was changed.

Independent readback confirmed the following P1-2 acceptance evidence:

- Taipei bucket: empty (zero objects), all four Block Public Access settings ON, SSE-S3 (AES256), BucketOwnerEnforced, intended project/phase tags. Exact nonpublic bucket policy allows only the CloudFront service principal `s3:GetObject` on `releases/*` with the dedicated distribution's exact `AWS:SourceArn`.
- CloudFront: retained existing distribution and OAC with always-sign SigV4; one regular regional S3 REST origin in Taipei, unchanged immutable release prefix, HTTPS-only, GET/HEAD, default root `index.html`, managed CachingDisabled (minimum/default/maximum TTL 0), no custom error fallback, aliases or access logging. Default CloudFront certificate reports MinimumProtocolVersion TLSv1 (known restriction of the AWS-issued hostname). Distribution is Deployed and Disabled.
- Plan: the second of three Flat-rate Free-plan slots is ACTIVE with the exact retained distribution and included dedicated WAF, not an unrelated or shared ACL. No paid upgrade, new certificate, DNS change or other resource change was authorized.

P1-2 provisioning/readback is complete. No ZIP or user data was uploaded; the endpoint was never enabled or deployed for delivery. Actual invoice, served HTTPS bytes/MIME, negative direct access, unknown-path response, physical Safari and service-worker online/offline acceptance have not yet been verified. P1-3 immutable upload and enablement and the remaining acceptance/cleanup gates still require separate owner approval. No private infrastructure identifiers or account details are recorded here. Cloudflare, B2, and AWS Lab remain unchanged.

### P1-4 local correction candidate (owner approved December 28, 2026)

P1-4 remains unchecked. The prior physical iPad run passed offline reopening and byte-exact exports but failed a tie-boundary jump and the measure-208 timing threshold. The owner separately approved local correction and regression verification only. On exact base d142158, TDD RED reproduced missing range metadata and failed transactional fault handling. The independently observed original renderer failure occurred at all 13 tie destinations in both browser engines. The local correction adds bounded dependency-aware windows, transactional render commits, stale/error handling and loopback-only bounded timing diagnostics; no parser, storage, SW, source fixture, synchronization or lockfile changes.

GREEN: Node 24.24.0 full sandbox suite in real Chromium 158.0.8127.0 (24/24: 19 browser, 5 Node; zero failures/skips) and official Playwright Linux WPE WebKit 27.2 (24/24, zero failures/skips). Both include 13 tie destinations and 26 adjacent controls, actual window bounds, target stride, last measure 208, recursive ties and invalid dependency bounds, failed render retention and recovery, stale callbacks and resize-at-completion, unchanged offline import/save/export, corrupt update and A/B/A. Root Python 58/58, root Node 5/5. The fixed local 17-path ZIP and manifest were deterministically repacked and compared byte-for-byte; only app.js, i18n.js, style.css and generated shell.js differ from the original release, including the same original fixture bytes.

The physical 1064 ms jump is not reproduced or resolved by these tests. iPad Safari performance (including 24 and 208 repeated), heap where measurable, same-origin actual release activation and rollback, offline reopen 3/3 and exact exports must be reverified on device without relaxing the original acceptance. No new release has been uploaded or enabled; PR/merge/deploy and the later gates remain separately authorized.


## P1-4 v2 continuous reader implementation plan (approved December 29)

**Goal:** One viewport-sized score pane; score length changes its scroll extent, never the document.

**Architecture:** alphaTab Page layout plus lazy chunks on a measurable independently scrollable candidate. Locate via full-score bar bounds, require painted target before success, keep old renderer transactional. Version query remains local-only.

**Spec:** the fixed pane requirement and v2 design in this change. **Constraints:** Node 24, alphaTab 1.9, 17-path release, 4MiB/600 measures, zh-Hant; existing source/DB/cache integrity and performance/physical gates; no external actions.

- [x] RED: fixed pane rectangle unchanged 16/208/600; document stays still; jump 1→208 exact target paint, full range/ties at all previous boundaries, stable renderer/layout counts, rapid 1→208→24, invalid target and EOF. Existing navigation tests explicitly replaced by equivalent full-range/target checks.
- [x] GREEN: implement full-range layout and target-aware lazy readiness, independent candidate pane, viewport responsive layout, visible-bar state, transactional branch/resize and failure recovery in app/index/style/i18n. Preserve export, storage, and sync.
- [x] RED/GREEN: active/waiting service-worker version feedback; no storage deletion/skipWaiting. Same-origin exact saved bytes during corrupt candidate and B→candidate→B. Preserve existing root and sandbox regression coverage.
- [x] Verify real Chromium and Linux WPE WebKit at phone/iPad/desktop, 16/208/600 actual render, timing thresholds, source SHA, error recovery, offline tests and unchanged existing security constraints. Root Python/Node, strict OpenSpec, build, code review and deterministic 17-path ZIP/manifest twice. Physical iPad and AWS untouched.
- [ ] Report fixed local candidate SHA and reviewer evidence. PR, merge, upload, activation, physical retest and P1-5 require separate owner approval.


### P1-4 v2 local candidate evidence (December 29, 2026)

Owner authorization: original private project thread at 13:36 Taipei; local design, development and verification only. Exact main source tree 4e0c1716d493cab18a11735f4b5711f7d9517ba3 at merged B commit 72709a5156f6e8f4a513bf1e4da4017c19b8800b. Isolated cloud checkout from the byte-identical source tree, pinned Node 24.24.0/alphaTab 1.9.0/Playwright 1.66.1. No private audio or score was used.

TDD RED observed missing dedicated pane, missing worker-version feedback, failed lazy manual scroll recovery, missing fixed large-screen backup controls, and stale viewport width after jump during pending resize. GREEN: 31/31 each (26 real browser cases + 5 Node) on Chromium 158.0.8127.0 and Linux WPE WebKit 27.2; zero failures/skips, including exact deployed B → candidate → B loopback offline with all three byte-exact exports in both restored versions. All 13 tie destinations and adjacent controls, actual 23→24 curve, untouched 208 first-mount and warm return, 10 jumps with no new renderer or full layout, superseded 208→24, 16/208/600 identical geometry, 320/390/820/1180/1200 and 844×390 responsive controls, manual/keyboard scroll, orientation and branch preservation, failed replacement/lazy paint recovery, invalid target and EOF, corrupt cache candidate, safe version update, original storage and conflict/retry checks. Root Python 58/58 and Node 5/5, build twice, exact 17-path packaging and git diff check PASS; strict OpenSpec 9/9. Actual iPad on-screen keyboard, heap, latency, restored origin and 3/3 physical reopening remain unverified.

Cloud operation-to-visible-target milliseconds (median/max, five cold then five warm):

| Engine | 16 cold | 16 warm | 208 cold | 208 warm | 600 cold | 208 10 jumps max |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium | 203/316 | 52/67 | 541/621 | 198/235 | 519 | 49 |
| WPE WebKit | 554/732 | 90/248 | 552/570 | 155/179 | 379 | 49 |

No thresholds weakened. 600 is a stress check, not a physical-device inference. Candidate shell version 32a8c43e362fdc3e79ec55e5. Deterministic ZIP 2,708,903 bytes SHA-256 3424520627dc62d3973bca05386303a3ae86310a3255ca773d21f90d4fde92fd; manifest 3,256 bytes SHA-256 70fd013afc4474484cb7480b8c4f7b341de8a40879f707e259bffa54be13e648. Independent rebuild/repack is byte-identical. 208 fixture remains separate, SHA-256 699a39e932086082c0be3f868f2ea3e8d317314dfecbb520c77b37b21ad7e69b. Only app.js, i18n.js, index.html, generated shell.js, style.css and sw.js differ in the ZIP from B. No PR, upload, deployment, AWS or P1-5/P2 changes; physical acceptance stays pending.

## D measure selection implementation plan (approved December 29)

**Goal:** Select any visible painted measure with an intentional tap, without disrupting scrolling or the fixed reader.

**Architecture:** whole-measure bounds and primary pointer gesture discrimination, then reuse navigate(). No new dependencies or rendering path.

**Spec:** D measure selection requirement/design above. **Constraints:** unchanged C thresholds, 17 path ZIP, zh-Hant, 4MiB/600 measures; no provider, upload, PR, deployment, P1-5.

- [x] RED: browser click/tap selects target and marker/input, layout counts stable; reject movement, multi-touch, long press, cancellation, scroll and out-of-bounds; include empty/rest, 24/208, branch and rotation.
- [x] GREEN: app.js committed pane gesture controller, reuse navigate, small zh-Hant hint if needed; preserve source, native scrolling and existing input.
- [x] Verify actual C→D→C→D on loopback exact C release, offline all three byte-equal saved exports, exact active shell and no network reads.
- [x] Run full Chromium/real WebKit, root Python/Node, strict OpenSpec and fixed repeated pack checks; report candidate, physical unverified; no external changes.

### D fixed candidate evidence (December 29)

Owner approved the D design in the original BassNote Slack thread; the three reviewed mock PNGs were delivered there. Exact main 06903920484871f824db79efc3bbaf163725a79b, source tree 11bf7010680b9c2896ba5b4ed025ca08f30fcf81. RED: actual measure click on C failed waiting for target completion. GREEN: real Chromium and Linux WPE WebKit full 35/35 each (30 browser + 5 Node); five targeted direct-measure scenarios on each, including two additional tests (37 unique checks per engine total, no failed or skipped final checks). Real pointer click/tap, rest-only and empty measure, 23/24 and last 208, no new renderer/layout, drag/long press/multiple pointers/cancel/scroll/outside, rapid selection, offline saved score/exact export, branch and rotation. Both engines verified exact C→D→C→D and B→D→B with three byte-identical exports per restored version, no offline network reads. No physical iPad claims: include native flick-scroll and first touch stopping momentum versus deliberate tap in real-device acceptance.

Chromium 16 cold 201/257 ms, warm 51/76; 208 cold 416/500, warm 179/191; 600 cold 426; 10 navigation jumps max 35 ms. WPE WebKit 16 cold 610/682, warm 221/585; 208 cold 679/908, warm 391/607; 600 cold 512; 10 jumps max 61 ms. All unchanged thresholds passed. Python 58/58, root Node 5/5, OpenSpec strict 9/9 (pinned 2.4.1 CLI), build and independent deterministic 17-path ZIP/manifest byte comparison passed. Only app.js and generated shell.js changed in dist. D release version e03b8bbf80488112c4b3a555, ZIP 2710967 bytes SHA-256 9c6b34f014223e28ae592ceb676c40a027df7e1b78dd184565c3e8f6e45a5532; manifest 3256 bytes SHA-256 fe16a1c65aa5b5c742899a327f05384c492b8d140b56044a81c01343428f4b3a. No PR, upload, deployment, AWS or P1-5/P2 changes. Wait for separate PR authorization.
