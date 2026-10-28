---
name: database
description: Explore PostgreSQL via LinSuMi MCP: schemas, tables, read-only queries, export when permitted. Never run destructive SQL without explicit approval.
---

# LinSuMi skill: database

## When to use
Use when the user task clearly involves database workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: postgres_* MCP tools; optional psycopg in venv for scripts.
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. EXPLAIN or LIMIT on probes; row counts; read-only connection role.
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
Write operations require user approval and configured credentials.

## References
LinSuMi library manifest and `npm run capabilities:doctor` on the PC.
