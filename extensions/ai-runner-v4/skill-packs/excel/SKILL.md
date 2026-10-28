---
name: excel
description: Read, analyze, create and edit Excel workbooks (.xlsx) with formula and formatting preservation when required. Use for multi-sheet tasks, charts, and integrity checks — not for claiming openpyxl recalculates all Excel features.
---

# LinSuMi skill: excel

## When to use
Use when the user task clearly involves excel workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: File/Terminal MCP, python openpyxl/pandas/xlsxwriter in LinSuMi venv, desktop Excel COM only with user consent via MCP V2.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Re-open workbook; spot-check formulas, named ranges, sheet count; compare key cell values; never assume calc engine parity with Excel.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
openpyxl does not evaluate all formulas; macros/pivot/COM features may need Excel COM or manual review.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
