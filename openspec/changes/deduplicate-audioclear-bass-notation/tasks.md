## 1. Validate the duplicate-notation case

- [x] Owner approved the narrow scorer fix on 2026-12-17 (Asia/Taipei); no authorization for live calls.
- [x] Reproduce the failure with a small original two-part score and add rejection cases.

## 2. Implement and verify

- [x] Require the confirmed single-bass response, a unique standard/TAB pair, equivalent timing and pitches, and explicit initial tempo on the standard part.
- [x] Verified: 20 Python tests and 5 Node tests passed. Both dry-run commands reported zero provider requests. The recovered result was replayed privately; only original regression examples are in Git.
- [ ] Request review in an English PR to main; do not merge or dispatch a workflow.
