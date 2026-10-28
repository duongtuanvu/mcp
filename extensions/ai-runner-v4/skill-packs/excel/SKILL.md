---
name: excel
description: Read, analyze, create and edit Excel workbooks (.xlsx) with formula and formatting preservation when required. Use for multi-sheet tasks, charts, and integrity checks — not for claiming openpyxl recalculates all Excel features.
---

# LinSuMi skill: excel

## When to use
- User asks to read, summarize, transform, or produce `.xlsx` / `.xlsm`-compatible workbooks (prefer `.xlsx` for automation).
- Tasks involving tables, formulas (as stored strings), charts, named ranges, styles, or multi-sheet integrity checks.
- Do **not** use for macro/VBA authoring, full pivot recreation, or guaranteed Excel calc parity without verification.

## Python interpreter (required)
Use LinSuMi bundled venv only — **never** assume global `python` on PATH:

- Windows: `%LINSUMI_PYTHON%` or `{installRoot}/runtime/library-runtime/python-venv/Scripts/python.exe`
- Env vars set for Codex runs: `LINSUMI_PYTHON`, `LINSUMI_V4_LIBRARY_DIR`

Libraries: `openpyxl` (structure/formulas/styles/charts), `pandas` (analysis/export), `xlsxwriter` (performance writes, charts).

## Inputs and outputs
- **Inputs:** user goal, paths under workspace/allowed roots, read-only vs mutating, whether to preserve formulas vs values-only export.
- **Outputs:** new or updated files (prefer **copy-on-write**), verification summary, explicit **UNKNOWN** for unsupported features.

## Workflow
1. **Scope:** sheet names, key ranges, formula preservation requirement, chart/pivot/macros expectations.
2. **Backup:** for mutating tasks, copy source to `*.bak.xlsx` or write to a new filename; never overwrite originals without user confirmation.
3. **Tool choice:**
   - File MCP read/write for small scripts and path checks.
   - Terminal MCP + LinSuMi Python for openpyxl/pandas/xlsxwriter.
   - Desktop Excel COM via MCP V2 **only** with user consent when COM/pivot/recalc is required.
4. **Edit:** minimal diffs; keep `data_only=False` when reading formulas; set `number_format` explicitly when writing dates/currency.
5. **Verify:**
   - Sheet count and names unchanged unless requested.
   - Sample formula cells still start with `=` and reference expected sheets.
   - Named ranges: list via `wb.defined_names` when relevant.
   - Charts: confirm chart objects exist on expected sheet (openpyxl); do not assume render match to Excel UI.
   - Optional: reload workbook and compare SHA-256 of normalized exports for critical ranges (pandas read of values).
6. **Report:** list limitations (calc engine, pivot, macros, embedded objects).

## Formulas and cached values
- openpyxl stores formula **strings**; it does **not** recalculate the full Excel calc graph.
- Reading with `data_only=True` returns **last cached values** from Excel; may be `None` if never opened in Excel.
- For new workbooks, prefer writing formulas plus static values in a parallel column when verification matters.

## Charts, formatting, named ranges
- Charts: use openpyxl chart API or xlsxwriter; verify object presence, not pixel-perfect layout.
- Styles: copy `Font`, `Fill`, `Border`, `Alignment` when preserving appearance; merging cells affects insert/delete behavior.
- Named ranges: update `DefinedName` attributes carefully; broken refs surface only in Excel.

## Pivot / macros / embedded objects
- Treat as **UNSUPPORTED** in pure openpyxl unless user accepts Excel COM or manual steps.
- Do not strip VBA; avoid resaving `.xlsm` as `.xlsx` without explicit approval.

## Failure handling
- On corrupt file: stop, keep backup, report openpyxl exception text (redact paths if logging externally).
- On partial write: delete incomplete output, restore from backup path in report.
- If task requires recalc: state `DEGRADED` and offer COM Excel path with consent.

## User confirmation
Ask before: overwriting originals, deleting sheets, COM automation, or exporting values that drop formulas.

## References
- `runtime/library-manifest.json` capability ids `lib.openpyxl`, `lib.pandas`, `lib.xlsxwriter`
- PC health: `node extensions/ai-runner-v4/runtime/capability-doctor.mjs --check --json` with `LINSUMI_MCP_ROOT` set to install root
