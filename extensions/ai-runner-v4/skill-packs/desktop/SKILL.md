---
name: desktop
description: Automate Windows desktop apps via MCP V2 desktop tools and GUI Agent with user consent and lease rules.
---

# LinSuMi skill: desktop

## When to use
Use when the user task clearly involves desktop workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: desktop__* MCP, GUI bridge; no new desktop engine.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Observe before act; confirm window identity; respect consent overlays.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
No bypass of UAC/consent; one GUI lease per PC policy.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
