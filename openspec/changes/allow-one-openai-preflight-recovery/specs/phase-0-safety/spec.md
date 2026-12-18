## MODIFIED Requirements

### Requirement: Separate offline checks from the owner-authorized live run

The workflow SHALL run pull request checks without provider credentials or network requests to providers. Live provider tests SHALL require explicit owner authorization and a manual, guarded dispatch on reviewed main. Planned project spending SHALL stay within NT$1,000/month, and the test SHALL stop rather than exceed the approved test budget or risk a duplicate call.

#### Scenario: A pull request is opened or updated

- **WHEN** the Phase 0 pull request workflow runs
- **THEN** it executes the offline path and makes no provider requests

#### Scenario: A live run is not authorized or is already attempted

- **WHEN** explicit confirmation is absent or a prior same-mode dispatch exists and is not covered by the sole approved OpenAI recovery exception
- **THEN** the workflow stops before the live stage and does not retry the provider call

## ADDED Requirements

### Requirement: Verify the one-time OpenAI preflight recovery

The guard SHALL allow only a fresh first-attempt owner OpenAI dispatch on reviewed main with the exact confirmation and evidence that only the two pinned dispatches failed before checkout and provider access. Incomplete GitHub history, missing run numbers, or a different OpenAI dispatch SHALL close the exception. The AudioClear path SHALL remain unchanged.

#### Scenario: The two pinned OpenAI preflight failures are fully verified

- **WHEN** a new first-attempt owner OpenAI dispatch on reviewed main supplies the exact confirmation and complete GitHub evidence proves only the two approved no-provider historical attempts
- **THEN** the gate allows the existing bounded OpenAI step without modifying its credentials, model, cap, payload, or reports

#### Scenario: The recovery has already been used or history is uncertain

- **WHEN** another prior OpenAI dispatch exists, a workflow run number is missing, or pinned run, attempt, checkout, or provider evidence does not match exactly
- **THEN** the gate stops before the provider step and does not automatically retry
