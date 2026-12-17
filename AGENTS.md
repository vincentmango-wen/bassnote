# BassNote agent guide

Before proposing or editing repository code, read [the development workflow](docs/development-workflow.md), [the project background](openspec/project.md), [OpenSpec configuration](openspec/config.yaml), and the relevant baseline specs and active changes under `openspec/`. Read [the Phase 0 safety spec](openspec/specs/phase-0-safety/spec.md) before touching the provider smoke tests or audio fixtures.

- Use OpenSpec to record the outcomes, boundaries and acceptance scenarios. Use Superpowers to plan, implement, test and review them. OpenSpec commands and merged specs are not permission to perform side effects.
- Obtain Vincent's explicit approval of the change scope and acceptance criteria before app implementation. UI changes need an approved mock; ask again for material scope, permissions, external data, cost or deployment changes.
- Never download, extract or transcribe audio from a YouTube or YouTube Music link. Use original or separately licensed audio with documented permission for the intended processing.
- Never commit keys, raw provider responses or temporary reports. Never deploy, dispatch a live test, add secrets, incur charges or merge a PR unless the owner explicitly authorizes that action.
