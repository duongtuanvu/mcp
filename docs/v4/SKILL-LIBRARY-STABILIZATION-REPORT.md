# LinSuMi V4 — Skill & Library Stabilization Report

Date: 2026-10-28. Branch: `v4`. Baseline commit: `ddaa97e` (stabilization fixes **local, uncommitted** at report time).

## Summary

| Step | Exit gate | Status |
|------|-----------|--------|
| STEP 1 — Windows packaging | `build-v4.ps1` + ZIP content checks | **PASS** |
| STEP 2 — Offline Python + wheels | Offline venv + imports/smoke | **PASS** |
| STEP 3 — Codex ↔ library paths | Deterministic env + smoke | **PASS** |
| STEP 4 — Doctor & setup gates | Negative logic + setup fail-closed | **PASS** (partial dashboard) |
| STEP 5 — Skill quality + installer | Regression tests + Excel/Browser depth | **PASS** (partial content) |
| STEP 6 — Extracted ZIP E2E | `test-v4.ps1` + doctor after setup | **PASS** |

**Not production-ready:** Real Codex E2E, clean-PC installer acceptance, and per-PC Dashboard doctor API remain open.

---

## Root causes fixed

### Packaging excluded `runtime/` source
- **Cause:** `stage-builder.mjs` treated any `runtime/` directory as private; `test-v4.ps1` rejected `/runtime/` paths globally.
- **Fix:** Allowlist `extensions/ai-runner-v4/runtime/**` and `runtime/bundled/**`; still block venv, secrets, logs, profiles.
- **Tests:** `test-v4.ps1` required-file list (10 skills + bundled Python + runtime modules).

### Doctor / provision false PASS
- **Cause:** `LINSUMI_V4_LIBRARY_DIR` pointed at dev machine venv; embed CPython lacks `venv` stdlib module; provision could report `ok: true` while install-local library dir was empty.
- **Fix:** Prefer `{installRoot}/runtime/library-runtime` when install root is known; bootstrap falls back to offline `virtualenv` wheel; `evaluate-report.mjs` marks unevaluated required caps as `MISSING`; `setup-v4.ps1` fails on `capability-doctor.mjs --check`.
- **Tests:** `doctor-evaluate.test.mjs`; `test-v4.ps1` doctor JSON after extracted setup.

### Skill installer overwrote user skills
- **Cause:** Original installer used `force` wipe semantics.
- **Fix:** `.linsumi-skill-owner`, skip `user_owned` / `unknown_modified`, manifest v2 with `skipped` metadata.
- **Tests:** `skill-install-safety.test.mjs`.

---

## Python runtime

| Item | Value |
|------|--------|
| Distribution | CPython **3.12.7** Windows embeddable x64 (PSF) |
| Venv strategy | `virtualenv` from offline wheels when `python -m venv` unavailable |
| Build script | `packaging/build-python-bundle.mjs` |
| Wheels (pinned) | **39** files in `wheels.lock.json` (includes `virtualenv`) |
| Offline install | `bootstrap-venv.mjs` — `--no-index --find-links` only (unless `LINSUMI_ALLOW_ONLINE_PIP=1`) |

### Required libraries (manifest + smoke)
openpyxl, pandas, numpy, xlsxwriter, python-docx, python-pptx, pymupdf (AGPL-3.0), pypdf, pdfplumber, reportlab, Pillow, matplotlib, psycopg — verified via `smoke_runner.py` after offline bootstrap.

**Licensing note:** PyMuPDF is **AGPL-3.0**; commercial redistribution requires separate legal review. Core setup does not omit the wheel; operators must confirm license fit.

---

## Windows ZIP artifact

| Field | Value |
|-------|--------|
| File | `packaging/dist/LinSuMi-V4-Standalone-Windows-x64.zip` |
| Size | **281,541,553** bytes (~268.5 MiB) |
| SHA-256 | `283add8d84e726019000e0d6cc80408eb9d0355bd0e4e07d5e6cf8c04be1bd93` |

### Offline installation evidence
- `test-v4.ps1`: extract → `setup-v4.ps1 -SkipBaseSetup -Mock` → provision-all → doctor `--check` → supervisor smoke → uninstall.
- Manual: `bootstrap-venv.mjs --install` with `LINSUMI_MCP_ROOT=packaging/stage-v4` → **created:true, offline:true** (~67s).
- `codex-python-env.test.mjs`: `LINSUMI_PYTHON` + library smoke **PASS** on staged tree.

---

## Codex environment

- `python-env.mjs` sets `LINSUMI_PYTHON`, `LINSUMI_V4_LIBRARY_DIR`, prepends venv `Scripts` to Codex env **only** (no machine PATH mutation).
- `codex-runtime.mjs` passes `installRoot` into skill provision + env builder.
- **NOT_TESTED:** Model-driven skill discovery (`codex.skill_discovery` filesystem-only).

---

## Capability Doctor (representative JSON fields)

After extracted ZIP setup (mock, no gateway):

- `ok`: true when venv + skills + bundled embed + library smoke ready.
- `requiredMissing`: `[]` in PASS run.
- `mcp.gateway` / `mcp.file_terminal`: **NOT_TESTED** without live gateway port (does not fail core evaluate; not claimed READY).
- `media.opencv` / optional Office: **MISSING** or **NOT_TESTED** — non-blocking.

Command:

```powershell
$env:LINSUMI_MCP_ROOT='<installRoot>'
$env:LINSUMI_CODEX_HOME='<installRoot>\runtime\codex-home'
$env:LINSUMI_CODEX_WORKSPACE='<installRoot>\runtime\codex-workspace'
node extensions\ai-runner-v4\runtime\capability-doctor.mjs --check --json
```

---

## Skill coverage

| Skill pack | Files in ZIP | Content depth |
|------------|--------------|---------------|
| excel | PASS | **Enhanced** (formulas, charts, backup, LINSUMI_PYTHON) |
| browser | PASS | **Enhanced** (personal Chrome + consent) |
| word, pdf, powerpoint, image, data-analysis, coding, database, desktop | PASS | Baseline generator text (acceptable for free E2E; deepen before Real Codex) |

---

## Tests executed (free)

| Test | Result |
|------|--------|
| `packaging/build-v4.ps1` | PASS |
| `packaging/test-v4.ps1` | PASS |
| `tests/doctor-evaluate.test.mjs` | PASS |
| `tests/skill-install-safety.test.mjs` | PASS |
| `tests/codex-python-env.test.mjs` | PASS (with staged bundle) |
| `npm run test:ai-staging` | **NOT_RE_RUN** (no staging change this pass) |

---

## Open items

| Item | Status |
|------|--------|
| Dashboard per-PC capability readiness (signed API) | **BLOCKED** — still static `capabilities-catalog.json` |
| Real Codex E2E / model skill selection | **NOT_TESTED** |
| Full skill prose for 8 packs | **PARTIAL** |
| Inno / clean Windows full installer acceptance | **NOT_TESTED** |
| Strict doctor fail on required `NOT_TESTED` MCP when gateway expected | **NOT_IMPLEMENTED** (by design for SkipBaseSetup path) |

---

## Readiness for Real Codex E2E

**Ready:** Portable ZIP, offline libraries, Codex env paths, skill filesystem provision, MockCodex staging harness.

**Required before paid turn:** Gateway running on target PC, `mcp.gateway`/`mcp.file_terminal` probes wired to test mode, budget approval, AGPL review for PyMuPDF if shipping commercially.

---

## Commit reference

- Feature baseline: `ddaa97e654e2e72455fc2ce2a69c83401e1a8e31`
- Stabilization delta: local working tree (this report); push when reviewed.
