# Development workflow: OpenSpec and Superpowers

[OpenSpec](https://github.com/Fission-AI/OpenSpec) records approved outcomes and how they change. [Superpowers](https://github.com/obra/superpowers) supplies implementation practices. Neither grants permission or substitutes for Vincent's review.

## Repository layout

- `openspec/config.yaml`: active schema, context and artifact rules.
- `openspec/project.md`: human-readable background and decisions, referenced from [AGENTS.md](../AGENTS.md); not a legacy tool configuration.
- `openspec/specs/<capability>/spec.md`: accepted baseline requirements.
- `openspec/changes/<change-id>/`: one proposal, design (when warranted), task plan and capability spec deltas under `specs/`.
- `openspec/changes/archive/`: completed change history once the implementation and baseline synchronization are accepted. No archived changes are created by the setup PR.

## Change lifecycle and approval gates

1. Read the Notion requirements, repository guidance, baseline specs and active changes. Create an OpenSpec proposal and shape alternatives with Superpowers brainstorming. Include scope, non-goals, observable acceptance, data permissions, spend and any UI mock.
2. For frontend UI design, select the **UI UX Designer** plugin (`uiuxdesigner`) in the design workspace and use it to create and verify a mock. Cover only the affected locales and relevant desktop, iPad and phone layouts. Supply a preview or screenshots and a short clip or GIF if motion matters. Link the mock in the OpenSpec design and note the plugin used. If the plugin is unavailable, stop at the design stage, disclose the limitation and get Vincent's approval before choosing an alternative. This is a design-workspace requirement, not a dependency installed into the repository or the CI runner. Ask Vincent to approve the proposal and mock before app implementation. Draft specs and designs do not authorize external actions. If user-facing behavior, data handling, budget or deployment scope changes materially, pause and seek separate approval.
3. After approval, use Superpowers writing-plans to fill the OpenSpec `tasks.md` checklist; do not keep a competing task plan. Use TDD for behavior changes, with an offline failing regression test before implementation and a passing check after. Document-only changes use a focused document and link review.
4. Verify actual results and request code review before opening or finalizing the implementation PR. Link the change, acceptance evidence, run IDs and unverified items. Owner review and merge are separate from scope approval. Keep live-provider calls, Secrets and deployment behind their own explicit approval gates.
5. After the accepted change ships to main, synchronize the baseline spec as part of the reviewed change if not already included, then archive the completed OpenSpec change in an approved change to the repository. Never mark speculative results verified.

## Cloud validation

Use the [pinned OpenSpec v2.4.1 release](https://github.com/Fission-AI/OpenSpec/releases/tag/v2.4.1) in a disposable cloud workspace with Node.js 22.20 or newer. Run from the repository root:

```sh
npm exec --yes --package=@fission-ai/openspec@2.4.1 -- openspec --version
npm exec --yes --package=@fission-ai/openspec@2.4.1 -- openspec validate --all --strict
```

This uses the npm package temporarily; Vincent does not have to install it locally. Do not run OpenSpec initialization or update against agent-tool directories for this setup: the repository tracks the portable project documents, not generated integration files. Do not install from an unpinned tag or add a CI workflow as part of the setup PR. Record the exact CLI result; if the cloud runner cannot download the package, mark CLI validation unverified rather than assuming a pass. See the [official CLI reference](https://github.com/Fission-AI/OpenSpec/blob/v2.4.1/docs/cli.md).
