## Scope and alternatives

Keep MusicXML as the editing substrate and treat a structured note view as an inspection API, not a general engraving or audio engine. Rebuilding XML from a reduced event list could silently discard articulations, rests, score directions and tie/slide metadata. Preserve the XML tree instead and patch only an explicitly selected pitched note's MIDI-equivalent pitch and fingering. Use the existing original Night Road Study fixture; no new provider inputs.

Accept an uncompressed UTF-8 MusicXML `score-partwise` with one matching part declaration, one monophonic staff/voice in concert pitch, explicit E–A–D–G tuning in staff-line order, and positive integral durations and divisions. Do not fetch DTDs or interpret entities. Reject ambiguous score structures, changing tuning, multiple voices, unsupported anchors or invalid note timing. Preserve untouched XML elements; this is not a schema validator, general MusicXML importer, notation renderer or advanced-performance model. Preserve existing techniques, including slide pairs, ties and mute/notehead elements. For this slice reject edits to connected notes (tie, slide, glissando, hammer-on or pull-off) rather than altering a relationship. Unpitched events stay unpitched. A four-string correction accepts same-pitch fingering or a deliberate octave adjustment; no automatic transposition. Require explicit reasons, reject impossible pitches/frets rather than clamping, and block four-string export if a note remains unplayable or has no verified fingering.

## Revision contract

A `ScoreProject` has exact immutable source bytes and a caller-supplied provenance label. Each branch starts with those bytes, with separate append-only snapshots and revision counters. Use a unique explicit note ID where available or a positional key based on measure and note order; this slice never changes event order. Preview takes one branch, its expected revision and immutable note edits; it changes no state. Cancel discards that proposal without creating a revision. Confirm validates the same project, current revision and proposal content, then commits only that branch. A stale/canceled/foreign preview is rejected. Restore appends a revision containing the previous snapshot and walks the edit history without decrementing the revision counter. Callers never edit the project source. Revision checks are for a local single-threaded core; cloud synchronization and persistence are out of scope.

## Verification

Compare fixture event timing against the committed reference and check exact XML event structure for untouched notes, including rests, paired slides, palm mute and dead note markers. Verify the self-authored low-E boundary, independent branches, cancellations, stale confirmations, and restore byte equality. Re-import both exports and inspect the emitted fixture with a separate local XML reader; this proves structure, not how another engraver displays every technique. Ordinary offline CI discovers Python tests without workflow edits. No claims about iPad playback, new formats, auth or live providers.

### Offline example

```python
from bassnote.score_core import NoteEdit, ScoreProject

project = ScoreProject(source_bytes, "Original Night Road Study 01")
preview = project.preview(
    "four-string",
    project.current("four-string").revision,
    (NoteEdit("m01-n01", 40, 3, 7, "Explicit practice octave adjustment"),),
)
project.confirm(preview)      # Call only after inspecting preview.changes.
original = project.export("original")
practice = project.export("four-string")
```

The snapshot API is deliberately local and in memory. It is not an on-device durable library.
