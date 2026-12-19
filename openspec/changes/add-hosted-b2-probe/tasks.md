## 1. Build
- [x] Test denied traffic, allowed fixed requests, and one-winner D1 behavior offline before implementation.
- [x] Add closed Wrangler configuration and owner-only deployment workflow without touching B1 or live tests.
## 2. Verify
- [x] Run strict OpenSpec validation, offline CI and secret-free bundle verification.
- [x] Self-review failures, data exposure, deployment scope and operator runbook; open an English PR without merging.

Hosted Cloudflare Access, deployment and CPU are intentionally not exercised by this change. Local workerd verification used a locally signed test assertion and a mocked JWKS response; fixture parsing, body rejection and one-shot local D1 with stale-save/readback checks passed. Existing offline CI command suite uses provider dry runs only.
