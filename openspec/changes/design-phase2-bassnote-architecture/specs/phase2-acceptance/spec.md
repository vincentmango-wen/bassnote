## ADDED Requirements

### Requirement: Private score revisions stay independent
BassNote SHALL preserve the imported score and keep original and four-string edit history independent. Score access and export SHALL require the authorized owner.

#### Scenario: A four-string edit is proposed
- **WHEN** the owner previews a change to a four-string revision
- **THEN** neither revision changes until confirmation, confirmation affects only the selected stream, and undo restores its previous content.

#### Scenario: A stale edit or unauthorized export is submitted
- **WHEN** another session has advanced the expected revision or the requester is not the owner
- **THEN** reject the stale edit or unauthorized request without overwriting or exposing a score.

### Requirement: Provider use is optional and bounded
BassNote SHALL retain no audio by default and SHALL NOT submit external paid work without verified source rights, a confirmed quote and a reserved budget. Manual import SHALL remain available independently.

#### Scenario: A link or uncertain job is encountered
- **WHEN** the input is a playback URL, a quote or permission is missing, the limit is reached, or a previous submission may already exist
- **THEN** do not send a provider request, show the reason and offer manual import or read-only job reconciliation as appropriate.

### Requirement: Standalone iPad loop acceptance
BassNote SHALL measure the approved joint loop target on an iPad without a Mac or a local service. It SHALL NOT promise seamless or perceptually synchronized audio based on player timestamps.

#### Scenario: Supported practice speed is verified
- **WHEN** standalone iPad Safari runs the authorized external-network test with at least 20 loops at each tested supported speed
- **THEN** report joint pass counts and maxima for that speed; at least 95% must confirm return within 500 ms and land within 150 ms absolute start offset, with misses reported and audible observations separate.

#### Scenario: An embedded player is denied or cannot meet the target
- **WHEN** the recording is not playable in the official embed or a timing run fails
- **THEN** show supported fallback controls such as score-only practice or opening playback at the source, without claiming synchronized controls or a timing pass.
