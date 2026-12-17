## ADDED Requirements

### Requirement: Count equivalent standard and TAB notation once

For provider-confirmed single-electric-bass results with exactly two matching bass score parts, the AudioClear scorer SHALL count them once only if one is standard bass notation with explicit initial tempo and the other is TAB with an equivalent pitch and rhythm sequence and no independent tempo or conflicting notation. It SHALL use the standard part for scoring, independent of part order, and SHALL leave genuine ambiguity rejected.

#### Scenario: The two notation parts encode one performance

- **WHEN** a provider-confirmed single-electric-bass result has a standard bass part and a TAB part with equivalent pitch, duration, rests and ties, and only the standard part supplies the initial tempo
- **THEN** the scorer uses the standard part once and calculates strict timing against its explicit tempo

#### Scenario: Equivalence is not proven

- **WHEN** the single-instrument condition is absent, the pair differs in pitch, rhythm or playback metadata, or the standard part lacks explicit initial tempo
- **THEN** the multi-part ambiguity is rejected rather than resolved by order
