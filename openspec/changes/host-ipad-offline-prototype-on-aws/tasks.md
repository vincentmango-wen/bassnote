## 1. Preflight and offline candidate

- [x] P1-0 Read-only preflight: reviewed exact GitHub main, repository visibility, name conflicts, region, quota, account-plan eligibility and available allowance data on December 28, 2026 (Asia/Taipei). Generic conclusion: eligible for a separate Flat-rate Free plan on the active paid account; confirm availability, exact globally unique name and plan compatibility again at authorized provisioning. No identifiers, inventory, or billing details in public notes. Actual combined invoice and S3 request costs remain unverified. No resource writes or cost-query charges.
- [x] P1-1 Confirm proposal/spec/mock and get separately scoped implementation approval. RED locale and release-manifest/rollback regression; minimal GREEN, original behavior preserved. Run npm ci --ignore-scripts --no-audit --no-fund, npm run build, npm test, pinned Chromium (install only in cloud if necessary), existing documented Python offline tests, OpenSpec 2.4.1 CLI version/validate --all --strict. Browser zh-only viewports/keyboard/offline and A/B/corrupt/rollback; verify exact allowed file manifest/ZIP hash. PR/merge separately authorized.

## 2. Separately approved provision and delivery

- [ ] P1-2 Separately authorized owner MFA Tokyo setup dedicated empty bucket/OAC/disabled distribution/only included Free ACL where applicable; policy, region, config, plan readback. No existing resources touched.
- [ ] P1-3 Separately approve immutable upload, then enable; exact CDN HTTPS hash/MIME/root/S3 negative/unknown path checks after Deployed. Stop on anomalies, predefined rollback separately approved.

## 3. Physical acceptance and recovery

- [ ] P1-4 Owner-authorized actual iPad short+208, source hashes, 3/3 offline, cold/warm/jump measurements, storage failure, same-origin SW update and rollback. Record tested/unverified; no desktop substitution.
- [ ] P1-5 Cost and account-plan readback. Before approved cleanup export local backups, disable/Deployed, cancel plan where present, remove distribution/OAC/isolated ACL, clear exact app bucket objects and versions, delete and read back. P2 retains P1 origin if going forward. No B2/Cloudflare/Lab change. Baseline sync/archive separately reviewed.

P1-0 is read-only evidence, not completed implementation. All other tasks remain unchecked. P2 requires its own OpenSpec change. The owner only authorized this four-artifact documentation PR; no merge or runtime actions.

### P1-1 local candidate review (2026-12-28)

Owner authorized local P1-1 implementation and verification only; PR, infrastructure and deployment remain separate. Scope: zh-Hant fixed copy, no selector, language-dependent UI messages or dangling label; parser, storage, worker/cache, sync simulation and source bytes unchanged. New Python-standard-library packer accepts the exact 17 distribution paths, validates generated shell digest/version, records path/MIME/bytes/SHA-256, and creates a deterministic ZIP without overwriting any prior candidate; 208-measure fixture is separate. No network-facing artifacts were uploaded.

RED: the locale regression failed on the existing selector; the release success regression failed because the packer did not exist. GREEN: both plus invalid path/missing/symlink/tampered shell checks and existing Node sync tests pass (5/5). Node 24.24.0 build passed; repository Python 58/58 and root Node 5/5. OpenSpec CLI 2.4.1 strict all 9/9. Full sandbox npm test attempted: 5 passed, 13 browser cases blocked at Chromium launch, 0 skipped. Pinned Chromium headless-shell download returned HTTP 403 and pre-existing binary wrapper lacked its executable; no browser results claimed. New browser locale, long offline and corrupt-update/A-B-A tests remain unvalidated, as do real iPad and CDN. P1-1 remains unchecked; stop before PR. When a browser is available, rerun all 18 cases, including original regressions. At separately authorized provisioning, prefer managed CachingDisabled if Free supports it; otherwise record effective TTL or completed authorized invalidation and verify ordinary CDN path hashes/MIME before Safari activation.

### P1-1 browser revalidation (2026-12-28)

Owner separately approved revalidation with an available Chromium executable. Used an isolated, pinned test-only Chromium 158.0.8127.0 (package @sparticuz/chromium@158.0.1, not the unavailable Playwright-pinned 161 build); no project dependency or lockfile changes. On the identical application and test bytes at local candidate 645c267, `CHROMIUM_PATH=/tmp/chromium npm test` completed: 18 PASS, 0 fail, 0 skip (13 real Chromium loopback tests, 5 Node). Browser checks include Chinese-only locale preferences and 5 viewports, visible keyboard focus, both score branches, 208-measure original offline reopen and exact backup, missing fonts/record, quota, corrupt update and A/B/A rollback on the same origin. Repacked dist ZIP and manifest compare byte-exact against the previously fixed candidate; physical Safari and AWS/CDN are not verified and remain separate gates. P1-1 local acceptance complete; PR, AWS resources, upload, deployment and other gates await separate authorization.
