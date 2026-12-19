# Phase 1 decision: practice workflow

Vincent approved the UI UX Designer (`uiuxdesigner`) wireframes on 2026-12-18 at 15:52 Asia/Taipei. These are static Traditional Chinese references with fabricated song, TAB and task data; this decision does not assert that a feature is implemented. The two approved images are unchanged. Future affected desktop, phone, iPad and locale or motion designs still follow the repository's mock-review rule.

1. [Song selection, source/import, and edit/undo](mock/song-import-edit.png): use YouTube/YouTube Music only to identify the recording and open supported playback; keep manual import available. A separately authorized audio file follows its own rights and price review. Label uncertain techniques and show a diff before apply. Cancel changes nothing; undo restores the selected score revision without touching the other version.
2. [iPad landscape/portrait, denied playback, and export](mock/practice-export.png): prioritize the score and native player controls; expose labeled measure seek, speed, and A–B controls in either orientation. Keep visible focus, adequate touch targets (at least 44 px), and non-color state cues. If playback is denied, offer original-site playback or score-only practice, without claiming external playback stays synchronized. Confirm which score version and which export format before export, and disclose any unresolved technique.

Phase 1 did not approve app code, hosted screens, production logins, real exports, use of recordings, spend, or deployment.
