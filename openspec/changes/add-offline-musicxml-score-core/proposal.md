## Why

The first implementation slice must prove that BassNote can import a score, isolate practice edits, and export both versions without damaging the source. It must work offline before the UI or cloud is involved.

## What Changes

- Add an offline, standard-library score core for the repository's original, single-bass, four-string MusicXML fixture and shape-compatible synthetic cases.
- Preserve the imported bytes. Track independent original and E–A–D–G revision histories with explicit preview, cancel, confirm, and restore.
- Export the selected version and verify timing, string/fret and technique data after import. Fail explicitly on unsupported input or unsafe edits; do not silently simplify the score.

## Capabilities

### New Capabilities

- `offline-score-core`: bounded MusicXML import, independent revisions and offline round-trip export.

### Modified Capabilities

None. The approved Phase 2 architecture and Phase 0 provider checks remain unchanged.

## Impact

Python core and unit tests only, with no new dependencies or changes to UI, accounts, hosting, provider paths, workflows or deployment. No external calls or costs. Owner approved the offline slice on 2026-12-19 at 13:36 Asia/Taipei. PR merge and later features require separate review.
