# LinSuMi Source-to-Output Excel Verification (incremental V1)

**Scope:** `.xlsx` source/edit jobs. Retain the current Codex, Claude, Pi SDK agent loops, job lifecycle and artifact upload logic. No paid model tests are required.

## Verification contract

Trusted caller defines `job.verify.sourceComparison` **before the SDK turn**. It must never be loaded from a generated file under `outputs/`, or from model assertions. Example:

```json
{
  "version": 1,
  "sourceFile": "Balance.xlsx",
  "outputFile": "Balance_updated.xlsx",
  "references": {"BOM": "BOM.xlsx"},
  "coverageAttested": true,
  "requireChanges": true,
  "expectations": [{
    "type": "lookup",
    "reference": "BOM",
    "referenceSheet": "BOM",
    "targetSheet": "Balance Sheet",
    "keys": {"Item": "Item", "Color": "Color", "Size": "Size"},
    "targetColumn": "NEED QTY",
    "referenceColumn": "NEED QTY",
    "requireAllReferenceRows": true
  }]
}
```

An `expectations` entry can alternatively be `cell_equals` with `sheet`, `cell`, `value`, or `formula_equals` with `sheet`, `cell`, `formula`. `allowRanges` permits an *unverified* change in those ranges; permitted changes without independent evidence still produce UNKNOWN.

`coverageAttested` means a trusted planner/user validated that all user requirements are represented. It is **not** inferred from an AI's claim. Without attestation the result stays `UNVERIFIED`. The initial implementation does **not** automatically build a complete contract from a free-form natural-language prompt. That is a separate requirement-coverage component to add and test before production enablement.

## Execution

1. After signed attachment staging and **before SDK execution**, copy immutable source `.xlsx` bytes into `JobStore/jobs/<jobId>/source-baseline/`. Never follow symlinks; record SHA-256 and verify the original attachment remains unchanged.
2. Codex/Pi/Claude execute normally and save output to `workspace/outputs/<jobId>/`.
3. The existing Excel verify gate switches to source-to-output verification when a source baseline exists.
4. The Python oracle reopens the source, reference(s) and generated output independently, checks ZIP integrity, actual cell values, row keys, expected values from references, sheet structure, formulas, styles and changes outside the covered scope.
5. `PASS` requires at least one independent expectation, full coverage attestation and no unverified or failed checks. `FAIL` means a proved mismatch; `UNKNOWN` in the existing runner corresponds to `UNVERIFIED` in the oracle.
6. The existing repair loop may pass concrete errors to the **same** SDK thread, then rerun independent verification; it never accepts the agent's `PASS` text as proof.

**Safety:** No Excel macros or model-generated code are executed. Source baseline is outside the agent workspace. Oracle errors, ambiguity and missing requirements must not PASS. No changes to cloud job status contract, WebSocket protocol, D1, UI, or artifact delivery.

## Deliberately unsupported / UNVERIFIED

- Formula recalc when any existing/formula cell may have stale cache after input edits. Excel COM or a trusted LibreOffice recalculation proof on a COPY is a follow-up; a matching formula string alone is not computational evidence.
- Changes affecting existing charts/images: separate chart data-source and rendering verification required.
- Row insert/delete/reorder and full worksheet restructuring: V1 strict sheet/cell preservation. A contract-aware structural transformation verifier is needed.
- Formula semantics for complex Excel formulas, pivots, macros, external links and Power Query; dynamic requirements not represented in the trusted contract.
- File delivery: still a separate `pc-agent-core.mjs` transport/retry lifecycle; `data PASS` does not mean `artifact delivered`.

## Local tests (no API tokens)

```
python extensions/ai-runner-v4/tests/source-output-verifier.test.py -v
node --test extensions/ai-runner-v4/tests/source-output-verification.test.mjs
```

`openpyxl` must be installed in the chosen Python environment. Verify packaging and Windows Excel COM on a dedicated machine before enabling this gate in production.
