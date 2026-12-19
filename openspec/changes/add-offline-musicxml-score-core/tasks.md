# Offline MusicXML Score Core Implementation Plan

> **For agentic workers:** Use the approved OpenSpec acceptance and take each test from red to green before moving on. This list is the only implementation checklist.

**Goal:** Prove source and branch isolation plus faithful MusicXML round trips on repository-owned fixtures.

## 1. Test and implement

- [x] Record owner approval for this slice only (2026-12-19 13:36 Asia/Taipei).
- [x] Add `tests/test_score_core.py` first: original fixture signatures, two branches, no-op cancel, confirm, exact restore, stale edit, impossible/unsupported edits and both export round trips. Run and observe missing core.
- [x] Add `bassnote/score_core.py` with a bounded XML parser, immutable source, inspectable notes and revision API. Run the focused tests.
- [x] Add adverse-path regressions where needed; keep source and branch snapshots unchanged on refusal. Review the diff for scope, loss of score data and accidental network work.

## 2. Prove and report

- [x] Verify both exported versions against the fixture and independently parse the MusicXML with a second local reader; document any limit rather than claiming renderer interoperability.
- [x] Verify OpenSpec v2.4.1 strict validation and run the existing offline CI commands locally.
- [ ] Owner review and merge are separate. Verify the GitHub offline job on the PR head; never dispatch a live test.

Local verification: 10 focused regression tests, 40 Python and 5 Node overall, zero external calls in both dry runs. The independent libxml2 readback matched all 16 measures (96 note/rest elements), two slide pairs, four palm-mute markers and three dead notes; only the selected pitch octave, string and fret changed. Restore returned exact source bytes. Rendering in a separate engraver, arbitrary MusicXML compatibility, iPad behavior, and hardware or provider acceptance were not tested.
