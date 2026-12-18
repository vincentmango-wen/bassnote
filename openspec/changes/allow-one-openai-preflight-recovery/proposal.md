## Why

Two Phase 0 OpenAI dispatches stopped before checkout and OpenAI. The conservative historical guard correctly forbids any automatic retry, but that also prevents the one explicitly approved owner recovery after this evidence was checked.

## What Changes

- Keep the exact confirmation and give OpenAI dispatchers an actionable message without logging input values.
- Permit one new owner OpenAI dispatch after verifying only the two approved, skipped historical attempts and complete GitHub history. Fail closed for every other prior OpenAI run or ambiguous receipt.
- Do not change AudioClear, provider credentials, provider logic, caps, deployment, or reporting outputs. Do not initiate any live request as part of this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `phase-0-safety`: a narrow, evidence-bound OpenAI-only exception to the historical dispatch guard.

## Impact

The Phase 0 GitHub Actions preflight and dependency-free offline tests change. No provider code, permissions, models, secrets or fixtures change.
