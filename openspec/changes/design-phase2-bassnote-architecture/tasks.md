## 1. Decisions and review artifacts

- [x] Record the owner-approved Phase 1 interaction direction (2026-12-18 15:52 Asia/Taipei) and preserve both reviewed images.
- [x] Record the owner's three Phase 2/documentation decisions (2026-12-19 13:19 Asia/Taipei).
- [ ] Review this English documentation change with strict OpenSpec validation and the existing pull-request offline CI; the owner controls merge.

## 2. Future work (not authorized by this change)

- [ ] Review acceptance, asset rights, transient audio lifecycle, owner auth, cost limits and rollout separately before implementation.
- [ ] With approval, model immutable source/recording identity and two independent revision streams; verify cancellation, undo, conflicting saves and selected-version exports offline.
- [ ] With approval, test owner-only endpoints and fail-closed charge reservation using fake invoices, timeouts and duplicate/cross-device submission; prove no provider call is sent on refusal.
- [ ] With separate authorization for environment, materials and any cost, verify standalone iPad Safari in both orientations, rights-safe playback and denied-embed fallbacks. Capture per-speed counts, maxima and audible observations separately.
- [ ] Revisit release, any paid provider run, account creation and deployment only under explicit owner authorization.
