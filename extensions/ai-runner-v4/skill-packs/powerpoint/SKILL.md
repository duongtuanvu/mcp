---
name: powerpoint
description: Build and edit PPTX slides with text, shapes, tables, images and charts; validate structure after save.
---

# LinSuMi skill: powerpoint

## When to use
Use when the user task clearly involves powerpoint workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: python-pptx in venv; File MCP.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Slide count, shape/text presence after reopen; chart data source unchanged unless requested.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Advanced animations and some chart types may not round-trip.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
