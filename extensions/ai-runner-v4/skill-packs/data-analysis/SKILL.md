---
name: data-analysis
description: Analyze CSV/JSON/tabular data: filtering, aggregation, statistics, quality checks, charts and reports.
---

# LinSuMi skill: data-analysis

## When to use
Use when the user task clearly involves data analysis workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: pandas, numpy, matplotlib in venv; File/Terminal MCP.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Row/column counts, dtype checks, aggregate sanity bounds, chart file exists.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Large files: sample or chunk; confirm encoding and null handling.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
