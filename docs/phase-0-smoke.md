# Phase 0 provider smoke tests

This is a fixed-fixture experiment in a private repository, not a deployment. The live checks are independent and do not test YouTube playback, timing or sign-in. Never submit YouTube audio or any other recording with this workflow.

## Review and run offline

1. Inspect the original 48-second Night Road Study 01 mix (procedural bass/drums; no imported samples) in `fixtures/night-road-01/`, alongside its 69-event JSON, TAB and MusicXML answer score. The Python generator is included for provenance and creates a local isolated bass track as well. Processing the isolated track is not authorized by this test.
2. Review `.github/workflows/phase-0-smoke.yml`. A pull request runs only the offline job; it never receives provider keys. The live workflow is manually dispatched only by the repository owner on `main`, with an explicit confirmation value and no repeat attempts.
3. On GitHub, after the PR has been reviewed and merged by the owner, select **Actions → Phase 0 API smoke → Run workflow** on `main`, pick `dry-run`, and leave confirmation blank. Both scripts should report zero requests. Alternatively run locally from the repository root:

```sh
python3 -m unittest discover -s tests -p 'test_*.py' -v
node --test tests/*.test.mjs
python3 scripts/audioclear-smoke.py --wav fixtures/night-road-01/night-road-01.mix.wav --reference fixtures/night-road-01/answer.events.json
node scripts/openai-smoke.mjs fixtures/night-road-01/answer.events.json
```

## Owner setup and authorized live run

- In this private repository, open **Settings → Secrets and variables → Actions → Secrets → New repository secret**. Add `AUDIOCLEAR_API_KEY` and `OPENAI_API_KEY` as repository secrets only after review. Do not put them in a variable, terminal transcript, commit, issue or chat. Repository writers who can change trusted workflows can affect access; do not broaden write access for this test.
- AudioClear: check **Developer Console → Billing & Tiers** for available credit and disable Auto-Reload. Restrict the key to the required upload/transcription/readback permissions and set its monthly USD cap to $1 if the console accepts it. Do not buy credit for this run; if the balance or permissions are insufficient, stop.
- OpenAI: in the separate BassNote API project, restrict the key to Responses, allow GPT-6 Luna only in **Limits**, and use a $1 enforced monthly spend limit if available. An alert alone does not stop usage, and enforced limits can lag. Turn off automatic reload. The API can require a separate $5 minimum prepaid purchase when no existing API credits are available; do not make that purchase as part of this run.
- GitHub: check remaining Free Actions compute/storage and configure metered Actions spending to stop at the selected budget. A standard GitHub-hosted Linux runner is covered only while included usage remains; no larger runner or durable hosting is required.
- Dispatch a single mode at a time from the reviewed `main` with `RUN_NIGHT_ROAD_01` in confirmation. Do not use **Re-run jobs**, or start another run if status/payment is unknown. The workflow checks earlier runs and rejects re-runs; the AudioClear script also checks existing jobs and uses a fixed idempotency key. A rejection before any provider call must be reviewed rather than bypassed. A narrowly reviewed OpenAI recovery can proceed only when the live guard checks the two approved historical preflight failures and their explicitly skipped checkout and provider steps. Any other OpenAI dispatch, including a newer queued run, closes the exception. After the recovery is dispatched, a failed or cancelled status does not restore eligibility. A missing run number, unavailable history or incomplete evidence blocks it. If the gate blocks, stop and reconcile rather than retrying. Remove both test secrets after reviewing the results.

## Find the cloud report

In the private repository, open **Actions → Phase 0 API smoke → the completed manual run → Summary**. The summary shows only fixed labels and numeric metrics. A run that did not complete measurement is not marked as a passing measurement. Under **Artifacts** on the same run, download `phase-0-audioclear` or `phase-0-openai` within three days for the detailed results.

The live workflow creates `phase0-report/` and captures the scripts' own reports, not the original provider responses. `audioclear.json` contains cost, duration, pitched-onset and notation-marker statistics. Cloud runs read the score in memory to compute metrics and do not upload its MusicXML, which could contain vendor text or metadata. `openai.json` contains fixed test-case outcomes and aggregate token/cost counts, not the model response or prompts. The workflow only uploads these named files; no audio, API keys, raw provider responses, signed transfer URLs, or job IDs are included in the reports. The folder stays ignored because it is temporary run output, not source. Nothing is automatically committed. If a durable record is needed, review a manually prepared summary under `reports/phase0/` in a separate PR; use aggregate metrics only and link to the run.

## Acceptance and cost

| Mode | Calls and API cost guard | Review |
| --- | --- | --- |
| `audioclear` | One audio-to-sheet-music job, 48 seconds, electric bass only; US$0.032 at US$0.04/min, with a US$0.04 test budget. No instrument previews or second submission. | Parse a nonempty MusicXML bass part and report matched, missing and extra pitched onsets, with timing error and separate technique-tag counts. Use the separate ±80 ms pitched-onset recall (target at least 80% with explicit score tempo); ±150 ms is diagnostic only. Record actual billed cost. Manual repair time and technique-by-technique accuracy remain unmeasured by the cloud report. Missing technique marks are not silently inferred. |
| `openai` | Five bounded, text-only Requests at the Standard rate. At 2,500 input and 600 output tokens per request, US$0.00055 per request and US$0.00275 for five; stop on the first failed case or unconfirmed usage. | Fret change, slide, palm mute, dead note and ambiguous/out-of-scope command all produce the expected result. A valid proposal changes nothing until confirmed; cancellation and undo restore the original score. This verifies structured edits, not automatic identification from audio. |

Total API-use budget for the two modes: US$0.05, excluding any separate credit purchase and GitHub overages. These are test budgets, not provider-wide instant cutoffs. If pricing changed or a charge is uncertain, stop and reconcile the provider console. Record source/model, runner duration, provider usage/cost, pitch/onset results and manual repair time. Keep only sanitized metrics in the private artifact; no score, keys, signed URLs, or raw provider envelopes. Remove test Secrets once done.

Sources: [AudioClear API](https://www.audioclear.app/developers/docs), [OpenAI model pricing](https://developers.openai.com/api/docs/pricing), [OpenAI project limits](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform), [GitHub Secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets), [GitHub included usage](https://docs.github.com/en/billing/reference/product-usage-included).
