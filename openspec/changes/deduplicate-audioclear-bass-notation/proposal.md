## Why

The Phase 0 scorer rejects a completed single-bass result when MusicXML represents the same performance twice, once in standard notation and once in TAB. This prevents scoring otherwise usable results.

## What Changes

- Count an exact standard-notation/TAB pair once, using the standard part's explicit initial tempo.
- Continue rejecting ambiguous or non-equivalent parts. Keep existing single-part behavior and strict versus diagnostic timing separation.
- Add small original MusicXML regression examples. No provider artifacts, live API calls, changes to dispatch or billing, dependencies, Secrets, deployment, or app UI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `phase-0-safety`: score provably duplicated notation once without weakening the live and reporting gates.

## Impact

Only the Phase 0 AudioClear comparison code and its offline tests change at runtime.
