# BassNote · iPad MusicXML prototype

Import an existing UTF-8 `.musicxml` or `.xml` score with fretted TAB. It runs entirely in the browser. No account, audio, AI, uploaded scores, live sync or remote processing. The bundled Night Road exercise includes a separate synthetic four-string version. Your own imports are not converted to a new version. Backups export the exact selected bytes, not a reconstruction. Wrapped archives (`.mxl`), score-timewise, untrusted markup and very large files are outside this prototype. The current caps are 4 MiB, 600 measures, 16 parts and 24,000 notes; these are safety bounds, not performance promises. Examining alternate engravings and all MusicXML technique variants is outside the tests.

The first track with usable TAB is displayed in 12-measure windows. The bundled exercise verifies duration, rests, fingering, two slides, four palm mutes and three visible dead notes. For the fixture’s explicitly unpitched, muted X heads without frets, the viewer adapts a copy for alphaTab to avoid silently showing them as percussion. Original and revision source bytes are never rewritten for export. No player, synth, SoundFont, CDN or worker render path is used.

## Build and try on iPad

From the PR branch on the Mac, with Node 24 and Python 3:

```bash
cd sandbox/ipad-musicxml
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node tools/long-fixture.mjs > "$HOME/Downloads/bassnote-long-208.musicxml"
python3 -m http.server 4173 --bind "<Mac LAN IP>" --directory dist
```

Replace the placeholder with the Mac Wi-Fi IP from **System Settings → Wi‑Fi → Details**. Use a trusted shared Wi-Fi; do not disable the firewall or forward ports. In portrait and landscape, open `http://<Mac LAN IP>:4173/` in ordinary iPad Safari. Try the bundled sample, switch Original/4-string, then AirDrop the 208-measure file to **On My iPad** and import it. Jump to measure 208, and export the original back to Files under a different name or location. Transfer the export to the Mac and compare it with `cmp -s "<input>" "<export>"` (exit code 0 is a byte-for-byte match). For a short Files import use `dist/assets/night-road-01.musicxml`. Ctrl-C stops the Mac server. Use only synthetic/test scores on this HTTP URL.

### Physical acceptance (not covered by desktop browser tests)

- iPad Air 5, Safari non-private: record device/OS, viewport, first visible TAB and sample/long score. Five cold opens (close/reopen Safari tab first) and five warm imports each. Record median and maximum for each group. Short ≤1/2 s, long ≤3/5 s; no blank screen or unexpected tab reload in five long opens. The in-app timing is operation-to-render elapsed time, not CPU and not a guaranteed painted-frame timestamp.
- Ten measure jumps on the long score, including the last measure: at least 9/10 ≤250 ms, no jump >500 ms. Verify the displayed TAB actually changes. Report incremental peak heap ≤150 MiB only if trustworthy Safari instrumentation is available; otherwise mark memory unverified.
- Check bad file, cancel, both sample versions, and original export equality. Run conflict and retry on the page: **模擬：未上傳**, keep local, no duplicate simulated commit. Reloading resets the simulation.
- Plain HTTP on a LAN IP is for import and viewing only. It cannot pass offline acceptance. Separately authorize trusted HTTPS before setup; use the final exact origin and re-import from On My iPad (HTTP storage does not transfer). Save a short score and the long score. After the app says 離線可開啟, close Safari, turn off the Mac server and network, reopen the same URL, reopen Original and 4-string, verify visible TAB and a later measure, and export both. Pass three repetitions. If the shell or its fonts are missing, or site data was removed, mark offline unverified and recover from Files. Browser storage can be evicted; keep independent backups.

## P1 candidate packaging (cloud, local only)

The approved P1 UI is Traditional Chinese only; original filenames, titles and score bytes stay untouched. No publishing or provisioning occurs in these commands.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run build
python3 tools/package-release.py dist /path/to/new-candidate-directory
node tools/long-fixture.mjs > /path/to/bassnote-long-208.musicxml
```

The new directory contains a deterministic ZIP with only the 17 allowlisted distribution paths and a separate manifest recording MIME, byte length and SHA-256 for each path, plus the ZIP digest. An unknown/missing path, symlink or stale shell hash fails closed; never overwrite an existing candidate. The 208-measure synthetic original is outside the ZIP. Do not upload this candidate without separate authorization.

## Automated checks

`npm test` runs local Chromium and Node tests without providers, cloud or deploy. Install the version pinned by Playwright with `node node_modules/playwright-core/cli.js install chromium --only-shell` (test dependency only), or set `CHROMIUM_PATH` to an available Chromium. Tests use an ephemeral loopback port, not a public server. The existing GitHub **Phase 0 smoke** PR workflow only runs existing offline repository suites and is unchanged; run this sandbox's tests separately. A desktop localhost service-worker run is useful evidence but does not certify Safari on the iPad.

References: [alphaTab byte loading](https://docs.alphatab.net/docs/features/import-load/load-from-bytes), [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/).
