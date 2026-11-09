---
name: image
description: Resize, crop, convert, composite and read metadata for images; optional OCR. Do not treat Pillow/OpenCV as vision understanding — use model vision only with explicit approval.
---

# LinSuMi skill: image

## When to use
Use when the user task clearly involves image workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: Pillow, optional OpenCV/OCR; File MCP.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. Output dimensions, format, file size; metadata fields.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Semantic image understanding requires model vision + budget approval.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
