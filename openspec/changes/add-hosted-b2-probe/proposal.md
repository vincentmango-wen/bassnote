## Why
B1 is intentionally local-only. A separately gated fixture probe is required to measure real Workers Free request CPU and validate an isolated D1 binding.
## What Changes
- Add a separate Python Worker and a manual main-only deployment workflow, closed to public traffic by default.
- Offer only fixed synthetic probes behind Cloudflare Access; no uploads, general score API, account data, audio, UI, or provider calls.
- Document separately authorized provisioning, credentials, deployment, and protected testing. No changes to B1 or Phase 0.
## Capabilities
### New Capabilities
- `hosted-worker-sandbox`: a closed-by-default, synthetic-only hosted probe.
### Modified Capabilities
None.
## Impact
Owner scope approval: December 19, 15:17 Taipei. No infrastructure provisioning, credential or deployment is authorized by this change. Hosted results remain unverified.
