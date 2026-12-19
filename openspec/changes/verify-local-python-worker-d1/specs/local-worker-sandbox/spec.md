## ADDED Requirements

### Requirement: The B1 Worker runs only in an offline local sandbox
The test harness SHALL run the unchanged MusicXML core in a local Python Worker with a local D1 binding, no cloud credentials, and only the repository-owned fixture.

#### Scenario: Run the original fixture through the worker
- **WHEN** the local runner imports, previews, confirms, restores and exports the repository-owned score
- **THEN** it preserves source bytes, branch independence and supported timing, fingering, and techniques; canceled edits create no revision.

### Requirement: Both score histories persist without lost updates
The local D1 migration and service SHALL preserve append-only revision histories for the original and four-string branches and commit changes only against the expected revision.

#### Scenario: Simultaneous edits and Worker restart
- **WHEN** two valid edits use the same expected revision and the Worker is restarted using the same D1 directory
- **THEN** exactly one update succeeds, the other leaves no revision, and both version heads, revision content and undo targets remain readable.
