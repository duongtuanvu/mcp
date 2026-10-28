---
name: pdf
description: Extract text/tables, create, merge and split PDFs; classify searchable vs scanned pages; use OCR only when optional engine is READY.
---

# LinSuMi skill: pdf

## When to use
Use when the user task clearly involves pdf workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: pymupdf, pypdf, pdfplumber, reportlab in venv; File MCP.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Page count, extracted text sample, table row counts; render page image when needed.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Scanned PDFs need OCR; layout-heavy PDFs may lose structure in extraction.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
