## Why

Hosted Python B2 measured 36/19 ms CPU in two successful fixture requests, above the 10 ms Workers Free gate. Let the iPad do score work before considering paid compute or remote storage.

## What Changes

- Add a standalone three-language browser prototype for existing uncompressed UTF-8 MusicXML: import, read TAB, jump to a measure, and export the exact source bytes.
- Add local-only score storage and offline reopening on a supported secure origin, with truthful readiness and independent backups.
- Demonstrate retry and revision conflict handling with a local fake transport only.

## Capabilities

### New Capabilities

- `ipad-musicxml-local`: score reading, offline recovery and simulated sync.

### Modified Capabilities

None.

## Impact

Only this OpenSpec change and `sandbox/ipad-musicxml/`. No backend, B2, provider, login, deployment, or workflow edits; no audio, automatic transcription or new editing controls. Local browser storage is not a backup. Hosting, trusted HTTPS setup, and all spending remain separate decisions.
