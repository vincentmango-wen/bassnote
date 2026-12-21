## 1. Import and view
- [x] Write and run red browser tests for import, malformed/canceled input, actual TAB and exact backup.
- [x] Implement approved localized mock states and test the short and long score.

## 2. Offline and simulated sync
- [x] Write and run red tests for offline readiness, missing assets, quota/eviction, and safe reopening.
- [x] Implement IndexedDB and cache, then prove the served app opens with network disabled.
- [x] Write and run red tests for conflict, replay and no upload; implement the local simulator.

## 3. Handoff
- [x] Run strict OpenSpec, static build, desktop browser and repository checks; self-review exact paths.
- [x] Document Mac LAN instructions and separate iPad/HTTPS acceptance. Do not deploy or merge.

Desktop verification and PR approval are separate from iPad acceptance.
Physical iPad Air 5, trusted HTTPS setup, actual sync and deployment are not
verified or authorized by these completed local implementation tasks.

## PR #9 MusicXML 3.1 compatibility
- [x] Add the standard MusicXML 3.1 Partwise public declaration regression, prove it fails before the change, and re-run it with networking disabled. Verify rendered TAB, byte-exact export, and rejection of an alternate DTD, an unknown version, an internal subset and an entity declaration.

## iPad Safari file-picker compatibility
- [x] Confirm the owner-approved scope in the December 21 iPad trial: remove the OS-level file-type filter, without loosening local validation or adding uploads.
- [x] Observe both picker and non-MusicXML guidance regressions fail before the fix. Verify the original filename renders 208 measures and exports the same bytes; unsupported files leave the existing score visible and unchanged.
- [x] Re-run the 13 sandbox tests, the static build, and the existing offline repository checks. Review that the parser, limits, workflows and deployment files are unchanged.
- [ ] Repeat selection, first TAB and byte comparison with the original .musicxml filename on physical iPad Safari over the approved Mac LAN trial. Desktop browser tests do not verify the iPadOS file chooser.
