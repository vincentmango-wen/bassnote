# Design

## Context

See [proposal.md](proposal.md) for the motivation. AudioClear can return one requested electric-bass performance as two MusicXML parts: standard bass notation and tablature (TAB). Each representation has its own part ID and bass label. The existing selector counts matching MusicXML parts, not performed instruments, so it would reject this pair as `bass_part_not_unique`. Selecting the first part instead would make the timing and technique results depend on part order.

## Goals / Non-Goals

**Goals:** Recognize only a proven standard-staff/TAB duplicate, score it once against the reference, and preserve the existing handling of single-part scores.

**Non-goals:** Generalize to multi-instrument scores, multiple staves, cross-export notation conversion, or fuzzy event alignment; infer missing tempos or techniques; write or modify MusicXML; change scoring windows, workflow, provider calls, billing or reporting. Original test fixtures are sufficient; no provider artifact, signed result URL, or credential belongs in Git.

## Decisions

1. **Require independent evidence of one instrument.** Enable the fallback only with confirmed single-electric-bass provenance. The live caller derives it from provider output metadata containing exactly `["electric_bass"]`; matching part names or a single-instrument request alone are not proof. For this fallback the score must contain exactly two parts, both identified as bass, with distinct part IDs: one single-staff part with only F clef and one with only TAB clef. The TAB part must have a pitched note with string and fret coordinates. An additional part disqualifies the fallback. This is narrower than choosing the first bass part or filtering all but the labeled bass tracks.
2. **Compare an exact projection, not a guessed performance.** Compare measures in order and retain attributes, pitch, rhythm, rests, voices, timing moves, ties and technique notation. The projection ignores clef/staff setup, stems, and TAB string/fret coordinates, and drops empty notation containers after that filtering. Direction and harmony are not compared as pitch/rhythm events; TAB is separately rejected if it has a measure-level direction or any `sound` element. Unsupported measure elements or differing projected content do not qualify. Comparing raw XML would reject normal engraving differences; comparing only note counts or pitch sequences could mistake different rhythms, voices or techniques for duplicates.
3. **Score only the original standard part, using its explicit tempo at the start.** Select by clef, not file order. The unchanged scoring path reads the standard part's timing and technique notation and retains strict ±80 ms onset matching separately from diagnostic matching. The fallback does not assume a tempo for an otherwise untimed duplicate. If the evidence is missing or the parts disagree, do not estimate or proceed on one part: keep the existing ambiguity rejection (or parser error for malformed input). A missed duplicate is preferable to double-counted attacks, discarded technique evidence, or a misleading accuracy result.

## Risks / Trade-offs

- **Valid equivalents may be rejected.** Different divisions, voice encodings, or engraving details outside the narrow projection can describe the same music. Leave them unscored rather than broadening the rule without a reviewed offline example.
- **String and fret coordinates are not verified as fingering.** They identify a TAB representation, not proof of playability or technique. The scorer uses the shared pitched/rhythmic evidence and does not copy TAB-only annotations onto the standard part.
- **A successful comparison does not prove transcription quality.** The equivalence check only selects a part; reference matching and technique evidence remain separate. Duplicate detection cannot recover techniques absent from the score.

## Verification

Use the original offline regression score to confirm that either part order produces the same metrics as the standard part alone. Check rejection without confirmed provenance, with mismatched pitch, duration, clef or voice, without an explicit starting tempo, with independent TAB tempo or a TAB-only technique, and with an extra part. Run the existing offline suite; no live provider run is needed. The [spec delta](specs/phase-0-safety/spec.md) is the acceptance contract.

## Migration Plan

None. This is a read-only scoring decision with no persisted format or infrastructure change. If rolled back, duplicate-notation results return to the original ambiguity rejection; existing reports do not require migration.
