## ADDED Requirements

### Requirement: Publish only a verified public static shell from a private origin

The P1 endpoint SHALL use trusted AWS-issued HTTPS and a private regular S3 origin restricted to its dedicated CloudFront distribution. Only reviewed immutable app assets and original synthetic test fixture data MAY be available through the CDN. User score data, provider output and credentials SHALL NOT be published or transmitted.

#### Scenario: Serve an approved immutable build

- **WHEN** a hash-pinned release is reviewed, uploaded, verified and separately enabled
- **THEN** the exact root and all manifest assets SHALL respond via trusted HTTPS with expected MIME and SHA-256; direct unsigned S3 access is denied and unknown paths are rejected without false HTTP 200 fallback.

#### Scenario: Forbidden file or incomplete release

- **WHEN** a path, asset digest, MIME or privacy allowlist fails
- **THEN** the candidate SHALL not become active or offline-ready and the previous verified release SHALL remain intact.

### Requirement: Traditional Chinese UI only

The prototype SHALL expose zh-Hant without language switch or locale-dependent app messages. Imported filename, score title, music data and file bytes SHALL remain unchanged. Existing score behavior SHALL remain local.

#### Scenario: Browser locale preferences differ

- **WHEN** an English- or Japanese-preferring browser loads supported desktop, iPad or phone viewports
- **THEN** application labels remain Traditional Chinese, no language control or dangling label exists, navigation remains accessible with no horizontal overflow, and simulation is visibly marked 模擬：未上傳.

#### Scenario: Read/import/reject a score

- **WHEN** a user opens supported MusicXML, the sample pair or an unsupported, cancelled or corrupt file
- **THEN** the existing local import/TAB/backup contract and original file limits are preserved; unsuccessful read does not overwrite the existing score; Traditional Chinese recovery guidance identifies .musicxml/.xml; no upload occurs.

### Requirement: Reopen on a standalone iPad

Offline-ready SHALL require a complete controlling shell and exact local saved score bytes. Actual acceptance SHALL use the same trusted HTTPS origin on iPad Air 5 ordinary Safari, independent of Mac or FUMI and all networking disabled.

#### Scenario: Save short and long synthetic scores and reopen offline

- **WHEN** the owner saves the synthetic short and locally imported 208-measure test scores, verifies readiness, closes Safari fully, turns airplane mode on and all connectivity off, and reopens the same URL
- **THEN** 3/3 repetitions reopen short and long scores with visible TAB, the short original/four-string are independent, 208 original file name, bar 208 and SHA-256 export equality hold; there is no invented four-string revision. Missing assets/record/quota/eviction report not-ready with reimport/backup instructions.

#### Scenario: Physical Safari performance

- **WHEN** the owner measures five cold opens and five warm imports each and ten long-score jumps
- **THEN** short median/max≤1/2s, long≤3/5s, no blank/reload; ≥9/10 jumps≤250ms and all≤500ms; TAB visibly changes. Heap≤150MiB only if trustworthy measurement available; otherwise unverified. Record actual results including failures, do not substitute desktop timing.

### Requirement: Recover without data loss or weakened access

Rollback SHALL preserve exact local score bytes and the prior immutable release, and SHALL verify recovery of the same origin without reducing origin access controls.

#### Scenario: Incomplete update or separately approved rollback

- **WHEN** a release cannot install or an approved rollback points distribution to a previous verified prefix
- **THEN** no immutable objects or existing IndexedDB are overwritten/deleted; verify old online bytes and normal same-origin Safari activation; after reconnection, prove saved exact source exports and offline reopening. A device not yet reconnected is not rollback-complete.

### Requirement: Separate planning, implementation, external actions and expense

Owner approval SHALL be scoped to one gate. The project SHALL NOT incur unapproved costs or perform external actions merely because a specification was approved.

#### Scenario: Infrastructure, deployment, enablement, cost or cleanup not approved

- **WHEN** a gate lacks separate owner authorization
- **THEN** only authorized planning/read-only/local candidate work occurs, no external mutation/PR, merge, provisioning, deployment, charge or data upload. Warn at $1 and pause/review at $3, $5 baseline reserve is not authority to spend. Cloudflare and B2/Lab stay unchanged.
