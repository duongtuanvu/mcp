---
name: coding
description: Use Codex native coding: read/edit code, git, tests, builds. No separate code agent — follow repo conventions.
---

# LinSuMi skill: coding

## When to use
Use when the user task clearly involves coding workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: File, Terminal, git, Gateway MCP as allowed by job profile.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Tests/build exit codes, git diff scope, no secrets in commits.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Respect sandbox and tool allowlists; no destructive git without confirmation.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
