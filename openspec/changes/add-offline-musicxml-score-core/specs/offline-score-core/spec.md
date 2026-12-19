## ADDED Requirements

### Requirement: Preserve the source and separate revision histories
The offline core SHALL retain the imported MusicXML bytes and source label unchanged, and SHALL keep original and four-string snapshots and revision counters independent.

#### Scenario: Preview or cancel a four-string edit
- **WHEN** a caller previews a playable fingering or octave adjustment against the current four-string revision and cancels it
- **THEN** source bytes and both branch revisions are unchanged, and the canceled proposal cannot be confirmed.

#### Scenario: Confirm and restore an edit
- **WHEN** the caller confirms a valid preview and later restores the previous four-string content
- **THEN** only the chosen branch advances, the original score and original revision do not change, and restore produces the prior bytes under a new revision. A stale proposal is rejected.

### Requirement: Export the selected score without losing supported notation
The offline core SHALL export the selected version as MusicXML and preserve rhythm, string/fret, and existing technique markup outside explicitly changed pitch and position.

#### Scenario: Re-import both versions
- **WHEN** each version of the original test score is exported and independently read back
- **THEN** both retain timing, rests and paired technique markers; the only permitted note differences are confirmed pitch or fingering changes in the selected branch.

#### Scenario: Ambiguity or an unsafe edit is detected
- **WHEN** unsupported XML, an unsafe connected-note edit, or an unplayable four-string position is encountered
- **THEN** reject the affected operation explicitly and do not silently change or discard score contents.
