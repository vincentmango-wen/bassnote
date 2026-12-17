# Phase 0 safety

## Purpose

Define the audio, approval and reporting boundaries for verifying BassNote's providers. This spec does not guarantee provider accuracy or YouTube synchronization.

## Requirements

### Requirement: Separate playback links from transcription audio

BassNote SHALL use YouTube and YouTube Music links only for song identification and supported playback. A transcription request SHALL require original or separately authorized audio. The Phase 0 live runner SHALL accept only the approved hash-pinned fixture for its transcription test.

#### Scenario: A YouTube URL is the only input

- **WHEN** a user supplies a YouTube or YouTube Music URL without a separately authorized file
- **THEN** no audio is extracted, downloaded or sent to a transcription provider

#### Scenario: The Phase 0 fixture does not match its approved hash

- **WHEN** the transcription test receives a different audio file
- **THEN** the run stops before an upload or transcription request

### Requirement: Separate offline checks from the owner-authorized live run

The workflow SHALL run pull request checks without provider credentials or network requests to providers. Live provider tests SHALL require explicit owner authorization and a manual, guarded dispatch on reviewed main. Planned project spending SHALL stay within NT$1,000/month, and the test SHALL stop rather than exceed the approved test budget or risk a duplicate call.

#### Scenario: A pull request is opened or updated

- **WHEN** the Phase 0 pull request workflow runs
- **THEN** it executes the offline path and makes no provider requests

#### Scenario: A live run is not authorized or is already attempted

- **WHEN** explicit confirmation is absent or a prior same-mode dispatch exists
- **THEN** the workflow stops before the live stage and does not retry the provider call

### Requirement: Store only sanitized Phase 0 cloud metrics

The cloud report SHALL give the owner aggregate outcomes in the private Actions Summary and retain only the allowlisted sanitized metrics JSON for three days. It SHALL NOT place credentials, signed URLs, raw provider responses or provider-generated score files in Git or in uploaded report artifacts. Generated reports are not source files; separately committed, original test fixtures and their answer scores are not cloud reports. Cloud artifacts SHALL NOT contain audio.

#### Scenario: A manual live run returns usable results

- **WHEN** a completed run produces provider metrics
- **THEN** the Summary shows fixed labels and numeric metrics, and the private artifact contains only the sanitized provider statistics file

#### Scenario: Score output has no explicit tempo

- **WHEN** the AudioClear result lacks an explicit initial score tempo
- **THEN** the strict 80 ms pitched-onset recall remains unmeasured rather than substituted by the 150 ms diagnostic
