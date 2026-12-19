## Context
B1 cannot be repurposed as an HTTPS endpoint. Worker CPU measurement must follow a real parse, not an early rejection.
## Goals / Non-Goals
Use the existing owned MusicXML and score core, independent of the local bridge; compare the deployed request's CPU and wall time separately. No real user inputs or provider work.
## Decisions
- An isolated Worker has no Routes, custom domains, workers.dev or Preview URL in its default configuration. On separate approval the owner can provision a protected, exact workers.dev hostname. Require a verified Cloudflare Access assertion (issuer, audience, expiry, signature and allowlisted owner identity) even if the hostname is reachable.
- Limit requests to known POST operations without a request body or query. Parse the bundled fixture; exercise one isolated D1 seed and two competing revisions using existing conditional SQL. Return bounded metrics and never return raw scores or auth details.
- A manual owner-only workflow on main deploys only the existing sandbox target. It does not provision D1, run migrations, open routes, generate credentials or call providers.
## Risks / Trade-offs
Access misconfiguration, missing keys or D1 schema fail closed. Logs round CPU down; stop on any displayed 10 ms, 1102 or exceededCpu. No increase to a paid plan. This change does not establish hosted CPU, Access, or migrations.
