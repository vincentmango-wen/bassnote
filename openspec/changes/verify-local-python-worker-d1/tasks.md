# Local Python Worker and D1 Sandbox Implementation Plan

## 1. Specify and test first

- [x] Record Vincent's B1-only approval on 2026-12-19 13:59 Asia/Taipei.
- [x] Write failing tests for independent revisions, conditional writes, stale writers and restoration. Implement the smallest D1-compatible migration and SQL queries.
- [x] Write failing integration tests before the runtime adapter; implement a loopback service around the unchanged score core and local D1.

## 2. Verify and review

- [x] Run the actual Python Worker twice against one isolated local D1 state. Check synthetic MusicXML fidelity, cancel/confirm, persistence, concurrency, stale rejection and restore.
- [x] Record timings with clock type and environment, or record why CPU timing is unavailable. Review the allowed scope and stop on any request for a remote service.
- [x] Run strict OpenSpec and the existing offline checks locally.
- [ ] Verify same-head offline CI on the English PR; keep owner merge separate.

Evidence: the local Worker loaded the unchanged score core and re-exported both histories after a process restart. Same-revision writers returned 201/409, and restore appended a revision with exactly the original bytes. Process CPU was unavailable in workerd; see the sandbox README for non-authoritative local timings.
