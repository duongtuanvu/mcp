---
name: browser
description: Automate browser via MCP V2 browser tools/CDP with disposable profiles — never personal Chrome profile.
---

# LinSuMi skill: browser

## When to use
Use when the user task clearly involves browser workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: browser__* MCP, CDP helpers; consent flows intact.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Tab URL/title, snapshot before click; no credential exfiltration.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
User must approve debugging attachment; iframes may be inaccessible.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
