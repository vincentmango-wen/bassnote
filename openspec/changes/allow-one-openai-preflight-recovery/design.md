## Context

Workflow `457704771` on `vincentmango-wen/bassnote` recorded preflight failures for OpenAI runs `50238000317` (#10) and `50240132097` (#11), both attempt 1 at `790e6cf653fa4ba13f5973c2aedd3922230212da`. Both had completed/skipped checkout and OpenAI steps. The historical no-repeat policy remains the default.

## Decisions

- Keep the first-attempt, exact confirmation, repository owner and reviewed-main checks. The additional Python gate is read from checkout at the run's `github.sha`. Only the GitHub Actions read token is passed to it; provider credentials remain in the later existing provider steps.
- Read the entire paginated workflow run history, including pull requests. Require stable totals, unique descending run numbers, and a continuous sequence from the known #10 to the current execution. Require the exact pinned OpenAI failure pair and the current run to be the only OpenAI runs in the returned history. A newer queued OpenAI dispatch also blocks this gate because execution order is not guaranteed. A later dispatch consumes eligibility for any subsequent one, even if it failed before provider access; deleting an intervening run creates a blocking gap. API errors, hidden or missing records, order changes and partial responses close the gate.
- Re-fetch each pinned run, then its exact attempt-1 jobs. Check the pinned workflow, owner, main, SHA and completion details, unique jobs and the exact historical step identities and conclusions. Checkout and both provider steps were skipped. Read back full history again before allowing the existing OpenAI step.
- Preserve existing workflow concurrency and AudioClear gate and provider steps. Do not trim the confirmation or use a rerun. Live use still requires the owner to dispatch once after reviewed merge; work on this PR is not authorization to run.
- An unsafely broad exception based on failure alone could duplicate a billable call. A one-time secret or owner-supplied ignore ID would add operational and permissions scope, so neither is needed here.

## Verification

Use fabricated paginated API responses offline, including failures, wrong/missing metadata, skipped versus completed provider steps, additional prior runs, changed attempts and history gaps. Validate OpenSpec and run the existing dependency-free CI. No actual provider call is part of validation.
