## Why

BassNote's Phase 1 mock review established how the private practice workflow should feel. Phase 2 records an architecture and observable gates before any app work begins. The earlier LAN player demo and isolated provider tests do not establish outside-network iPad use, seamless looping, or reliable technique detection.

## What Changes

- Record the approved Phase 1 UX and the two original synthetic-data wireframes.
- Adopt Cloudflare Workers Free and D1 as the first option; retain no audio by default. Keep manual MusicXML or Guitar Pro import usable independently of any provider.
- Record the approved loop target and propose data, identity, budget and acceptance design. Leave implementation, live acceptance and provisioning for separate approval.
- Keep scope documentary: no source code, secrets, provider execution, account creation, workflow changes, paid-task changes, deployment or merge.

## Capabilities

### New Capabilities

- `phase2-acceptance`: proposed architecture and test gates for private score handling, capped provider usage, and independent iPad practice.

### Modified Capabilities

None. Phase 0 safety and its existing test policies are unchanged.

## Impact

The PR only adds an active OpenSpec change. It makes no calls to hosting or transcription services and commits only synthetic screenshots, not user recordings, real scores, account information, or raw results. Design-only incremental cost is NT$0. For planning only, the earlier 20 four-minute transcriptions and 200 short text edits estimate was about NT$116/month within free hosting limits; confirm pricing and quotas before any live work. The total ceiling is NT$1,000/month, not spend authority. Reconfirm the data model, credentials, authorized fixture, exact retention policy, and rollout before implementation.
