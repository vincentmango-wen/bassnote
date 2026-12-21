## ADDED Requirements

### Requirement: Open and back up a local score
The prototype SHALL accept supported MusicXML from the device, display provided TAB, and export the original bytes without alteration.

#### Scenario: Valid original score and bundled revision
- **WHEN** the user opens supported MusicXML, or selects the bundled original or four-string sample
- **THEN** the app displays the selected score locally and can export its exact bytes without modifying the other version.

#### Scenario: Select the original filename on iPad
- **WHEN** the user browses device files on iPad Safari
- **THEN** the file picker does not apply a file-type filter that can hide an original .musicxml filename, and the same local size, filename, content and XML checks run before rendering.

#### Scenario: Bad file or cancellation
- **WHEN** a file is unsupported, corrupt, oversized, or canceled
- **THEN** the app does not replace the previous score or suggest that anything was uploaded. If a file is rejected, the existing error state gives .musicxml and .xml as the supported choices.

### Requirement: Report actual local offline readiness
The prototype SHALL only claim that a score is available offline after it verifies both saved score bytes and a controlling complete offline app shell.

#### Scenario: Saved score reopens offline
- **WHEN** the shell is controlled and complete, the local snapshot is readable, and the network disappears
- **THEN** the user can reopen the saved version, view TAB and export an independent backup.

#### Scenario: Storage or the offline shell is unavailable
- **WHEN** browser data is removed, quota is insufficient, or a required asset is missing
- **THEN** the app does not claim offline readiness and gives a re-import or backup path.

### Requirement: Simulate revision safety without sending data
Sync exercises SHALL run in memory and SHALL be identified as simulations.

#### Scenario: Retry or conflicting revision
- **WHEN** an operation is replayed or its expected destination revision is stale
- **THEN** a retry does not repeat the commit, a conflict does not overwrite either version, and no network request uploads data.
