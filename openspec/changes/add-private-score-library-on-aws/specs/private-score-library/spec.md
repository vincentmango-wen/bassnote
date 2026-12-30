## ADDED Requirements

### Requirement: Enroll exactly one owner without impeding local practice
The private library SHALL authorize protected reads, writes and signing only for the explicitly pinned verified Cognito subject using valid access tokens and SHALL preserve unauthenticated local practice.

#### Scenario: Owner enrollment and rejection
- **WHEN** the allowlist is empty, the token is expired, invalid, an ID token, missing scope, wrong issuer/client, or belongs to another subject
- **THEN** the API refuses access, including direct Gateway requests; no upload or download URL or private metadata is returned.

#### Scenario: Session ends
- **WHEN** the user logs out or the access token expires
- **THEN** credentials and cloud-only display state are cleared, saved local bytes and drafts remain readable and exportable, and no automatic re-upload occurs.

### Requirement: Keep original bytes and independent revision streams
The library SHALL keep the source and immutable committed object versions in private S3, with owner-scoped metadata and distinct recording, score and original/four-string branch identities.

#### Scenario: Duplicate and distinct recording
- **WHEN** the same recording and source hash are selected
- **THEN** show the existing score rather than silently duplicate; an explicit confirmed copy may use a distinct score ID and provenance, without changing the original; different recording IDs remain distinct.

#### Scenario: Restore earlier revision
- **WHEN** an authorized expected-head restore succeeds
- **THEN** append a new revision containing the earlier exact bytes and parent/undo target, with other branch and immutable source unchanged; absent variants are not invented.

### Requirement: Stage exact bytes and publish only an authorized conditional commit
The service SHALL issue bounded short-lived upload policies, validate pinned staged object version, length, SHA-256 and supported TAB MusicXML server-side, use immutable canonical object writes and atomically publish DB metadata, head, receipt and usage using conditional transactions.

#### Scenario: Invalid upload and stale revision
- **WHEN** bytes, format, checksum, owner, pinned version or size fail validation, or expected head is stale
- **THEN** do not advance a branch or expose the upload; a stale head returns conflict and current revision while the local draft remains intact.

#### Scenario: Validate a standard MusicXML DOCTYPE without external resolution
- **WHEN** a supported score contains the D parser's allowlisted Recordare external MusicXML Partwise PUBLIC declaration
- **THEN** cloud validation strips only that declaration from a temporary parser copy without fetching or resolving external resources, accepts otherwise valid XML, and preserves the source SHA-256, size and exported bytes.

#### Scenario: Reject a disallowed XML declaration
- **WHEN** an XML document contains an internal subset, an entity declaration, or a non-allowlisted or remaining DOCTYPE
- **THEN** reject it before commit without external resolution, metadata/head advancement or mutation of the previous readable score.

#### Scenario: Concurrent commits and lost response
- **WHEN** two operations target the same base or the first response is lost
- **THEN** only one same-branch head can advance; identical opId/fingerprint returns the original receipt after reconciliation; differing intent returns conflict, and expiration never silently creates a duplicate.

#### Scenario: Canonical write without DB success
- **WHEN** the immutable S3 object is written but the metadata transaction fails
- **THEN** no list/download exposes it; cleanup requires terminal fencing, grace and exact-reference checks before removing only the orphan version, with uncertain cases retained.

### Requirement: Signed download and cache isolation
The API SHALL authorize exact committed active revision downloads with short-lived version-scoped signed URLs, never stage/orphan URLs, and exclude auth, API and private responses from SW caches and diagnostic logs.

#### Scenario: Download integrity
- **WHEN** a downloaded object fails length/hash/format validation or local storage fails
- **THEN** retain prior usable score and draft, report failure, and never claim offline readiness or completed sync.

### Requirement: Explicit sync and recoverable local storage
The app SHALL recover a lost begin response through authenticated status using the original pending opId, fence only a confirmed matching reservation after explicit confirmation, and preserve the same intent when no operation is found. The app SHALL preserve D-readable v1 rows and use additive sidecar storage for cloud version mapping and durable pending intent, stage verified downloads, and only upload on an explicit owner action.

#### Scenario: Upgrade, rollback and offline retry
- **WHEN** P2 is installed over D, goes offline during an operation, or the site rolls back to D and later returns to P2
- **THEN** existing local bytes/export remain intact, complete shell and bytes govern readiness, pending intent is preserved and reconciled, and only a manual authenticated retry can send the same op.

#### Scenario: Recover a failed or uncertain staging upload
- **WHEN** a staging POST is definitively rejected by the exact signed endpoint
- **THEN** preserve the frozen draft and permit only an explicit retry of the same operation; lost responses, timeouts and other ambiguous outcomes shall not resend.
- **WHEN** the staging outcome remains uncertain
- **THEN** offer authenticated status readback and a separately confirmed stop action that conditionally fences the exact upload, preserves any committed receipt, and retains local bytes and reserved usage until safe cleanup. Only a confirmed terminal status permits an explicit new local draft from the frozen bytes; creating it alone never uploads.

#### Scenario: Recover a lost commit after the commit window
- **WHEN** staging succeeded but the commit request did not arrive, and the pending operation can no longer commit
- **THEN** the committing draft offers authenticated read-only reconciliation and a separately confirmed stop of its exact reservation. A winning receipt is preserved; only a confirmed terminal stop permits a new local draft from the frozen bytes, with no automatic or repeated upload.

#### Scenario: Detect a missing parent at initiation
- **WHEN** the initial upload request for an existing revision or copy parent returns the exact `404 score-not-found` before any reservation is known
- **THEN** preserve the frozen draft as a recoverable conflict, do not resend or attempt to stop a nonexistent reservation, and offer an explicitly confirmed independent new original score. Other 404s and already claimed operations retain their existing recovery semantics.

#### Scenario: Repeat a conflicted copy without losing provenance
- **WHEN** an existing copy is rejected with stale metadata and the rejection omits a score identifier
- **THEN** an explicitly confirmed copy keeps its frozen `copyOf` parent, original and optional four-string bytes and previous draft. If the parent is unavailable at initiation, the missing-parent conflict requires a new explicit independent-copy confirmation; no automatic restoration, overwrite or upload retry.

#### Scenario: Create an independent copy when the source was deleted
- **WHEN** a revision is rejected because another device deleted its source score and the owner explicitly confirms a copy
- **THEN** create a new independent song, recording and original score intent, with no deleted parent reference or old revision, preserving the original local draft and both frozen variants. Never restore or overwrite the deleted score; the four-string version remains local until its own explicit synchronization.

#### Scenario: Confront a version conflict
- **WHEN** the server returns a stale expected revision
- **THEN** the local draft stays intact, cloud metadata may be compared read-only, export remains available and any copy is explicit and distinct; no automatic merge, discard or forced overwrite.

### Requirement: Reversible trash and reviewed retention
Cloud deletion SHALL be conditional soft deletion with a server-calculated 30-day restoration window, with no automatic hard deletion of committed library content.

#### Scenario: Restore before or after the deadline
- **WHEN** a restore is requested
- **THEN** a matching live trash entry before its deadline can return to the active library with unchanged bytes; after expiry restoration is rejected, data is retained for separately approved cleanup, and local independent copies are not removed.

### Requirement: Bounded usage and independent rollout
The system SHALL reject oversized single scores, track retained and staged usage and review thresholds, keep cloud and local controls separable, and require separate approval for live provisioning/activation and irreversible changes.

#### Scenario: Review threshold and operational failure
- **WHEN** the approved 100-active-song or 0.5 GB retained-byte threshold would be reached or crossed or an unexpected cost or authorization failure is detected
- **THEN** pause new cloud writes for owner review, preserve existing downloads/local practice/export and do not auto-upgrade, delete or enable any paid option.

### Requirement: Traditional Chinese accessible library controls
The user interface SHALL be Traditional Chinese only, preserve the D fixed-pane reader, distinguish local/cloud/pending/conflict/error/readiness in text, and offer explicitly confirmed cloud actions with accessible focus and touch targets.

#### Scenario: Responsive states and safe navigation
- **WHEN** the user switches between library, signed-out, conflict and trash on phone, iPad or desktop using keyboard or touch
- **THEN** controls are reachable without horizontal overflow, at least 44 px touch targets, visible focus and announced status; signed-out view shows local content only and the reader retains the last valid score.
