# BassNote project context

BassNote is a private cloud-first bass TAB transcription and practice project. The owner is Vincent; the product requirements are maintained in the private Notion BassNote project, v1.1. This file is human-readable background; OpenSpec loads the operational context and artifact rules from [config.yaml](config.yaml). Agents should read this background explicitly.

## Product approach and boundaries

- YouTube and YouTube Music URLs identify songs and may be used for playback via supported interfaces. They do not authorize audio extraction, downloads or transcription.
- Transcription starts with original audio or a separately licensed file with documented rights for this use. AudioClear is the selected provider for a first-pass test, not a verified quality guarantee.
- For the first practice editor, the AI proposes structured edits from a natural-language instruction. Users review the difference before applying, and undo restores the prior score. Inferring slides, palm mutes or dead notes from source audio is deferred; no unverified technique is presented as certain.
- Cloud-hosted development and a private repository are preferred. The intended cloud app uses a single allowlisted Google account and should support iPad practice without requiring a Mac on the same Wi-Fi. This is a target, not a deployed feature.
- Total planned project spending must remain at or below NT$1,000/month, including hosting and provider use. A ceiling and a successful PR do not authorize a purchase or a live call. Keys never belong in Git or chat.

## Phase 0 decision log

| Area | Decision or evidence | Status |
| --- | --- | --- |
| Fixture | Original synthetic Night Road Study 01, 48 seconds, with a reference score. | Hash-pinned fixture and offline checks merged in PR #1. |
| AudioClear | One owner-authorized transcription job on the fixed fixture; diagnostic and acceptance onset metrics are reported separately. | Live provider accuracy and repair time unverified. |
| OpenAI | Bounded text-only test of structured edits and confirmation/undo semantics. | Offline behavior exercised; live provider results unverified. |
| Embedded playback | Keep YouTube playback separate from transcription; the Aimer/iOS embedded playback test hit a playback restriction. | Real iPad synchronization, looping, tempo changes and timing accuracy are not established. |
| Results | Prefer the private Actions run summary and short-lived metrics artifacts over raw provider reports or Git history. | Reporting code merged in PR #1; no live report claimed. |

See the [baseline safety spec](specs/phase-0-safety/spec.md) and [operator runbook](../docs/phase-0-smoke.md). The owner must explicitly authorize any future paid or externally state-changing test.
