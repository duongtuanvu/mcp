---
name: word
description: Create and edit Word DOCX with structure, tables, headers/footers and formatting preserved. Use for reports and document assembly.
---

# LinSuMi skill: word

## When to use
Use when the user task clearly involves word workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: python-docx in LinSuMi venv, File MCP, optional render check via LibreOffice if installed.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Save/reopen; validate paragraph/table counts and styles; confirm images embedded.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Complex Word features (content controls, tracked changes) may degrade; ask before mass replace.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
