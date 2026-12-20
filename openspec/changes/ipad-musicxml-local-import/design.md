## Context

Vincent approved the UI UX Designer three-language iPad mock and proposal at [20:05 Taipei](https://fumi-ai-company.slack.com/archives/C0CTK0R7B9S/p1797768327095219), then approved implementation at [22:48 Taipei](https://fumi-ai-company.slack.com/archives/C0CTK0R7B9S/p1797778106329569). The reviewed landscape file picker/library, portrait score with backup, and simulated conflict panel are linked in the [research memo](https://app.notion.com/p/439b8b3f286081379dceda8540800f8b?pvs=204).

## Decisions

- Browser alphaTab for parsing and TAB display. Keep the selected bytes apart from parser and presentation objects. Export the selected snapshot as bytes without reserializing XML. Only the bundled synthetic score includes a separate, known four-string revision; no silent conversion of imported files.
- Validate uncompressed UTF-8 score-partwise first. Reject malformed XML, XML entity declarations, empty/oversize files, and scores without explicit TAB data rather than inventing fingering. Bound file size and displayed bars. Keep player/audio and render workers off in this prototype. Package visual dependencies and sample fixtures locally.
- IndexedDB keeps score snapshots together. The readiness test requires a readable byte-for-byte local snapshot, an active controlling service worker, and every required shell asset in its cache. If storage or assets go missing, show recovery rather than guessing. HTTP on a Mac LAN IP can smoke-test import, but does not qualify for offline readiness.
- Fake sync has deterministic revision conflict and duplicate/retry behavior and never uses network. Conflict cannot write either the kept local snapshot or the destination. Not an actual upload, cloud API, or synchronization promise.

## Acceptance limits

Run reproducible offline browser and repository checks before review. On the actual iPad Air 5, test short and 200+ measure scores (five cold/five warm opens each) and compare exact original exports. Target short median/max <=1/2 s, long <=3/5 s, at least 9/10 jumps <=250 ms and no jump >500 ms. Five long opens must not crash/reload; reliable incremental heap target <=150 MiB, otherwise unverified. Offline reopening after closing and restarting Safari (Mac server stopped) requires three successful cases on a separately authorized trusted HTTPS origin. The LAN HTTP and desktop localhost results are not iPad offline proof.
