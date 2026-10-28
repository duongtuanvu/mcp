# LinSuMi V4 — Skills & Library Runtime

Date: 2026-10-28. Branch `v4`. Codex SDK/CLI **0.164.0**.

## Audit summary (Part 1)

| Area | Status | Notes |
|---|---|---|
| Codex SDK runner | **Available** | `extensions/ai-runner-v4`, MockCodex + real MCP |
| MCP Gateway/Aggregator/Local | **Available** | V2 stack; File, Terminal, Postgres, desktop/browser via profiles |
| Python office stack | **Was missing** | Now pinned venv under `{install}/runtime/library-runtime/python-venv` |
| LinSuMi Skill packs | **Was missing** | `extensions/ai-runner-v4/skill-packs/*` |
| Codex skill API in SDK types | **Not exposed** | Discovery via filesystem `.agents/skills` + legacy `$CODEX_HOME/skills` |
| Model skill selection | **NOT_TESTED** | Requires paid Codex E2E (`PENDING PAID E2E`) |
| Microsoft Office / LibreOffice | **Optional** | COM/LibreOffice not bundled |
| OpenCV / OCR | **Optional** | Not in core requirements |

## Skill catalog

| Skill | Folder |
|---|---|
| Excel | `skill-packs/excel/` |
| Word | `skill-packs/word/` |
| PDF | `skill-packs/pdf/` |
| PowerPoint | `skill-packs/powerpoint/` |
| Image | `skill-packs/image/` |
| Data analysis | `skill-packs/data-analysis/` |
| Coding | `skill-packs/coding/` |
| Database | `skill-packs/database/` |
| Desktop | `skill-packs/desktop/` |
| Browser | `skill-packs/browser/` |

Validate packs: `cd extensions/ai-runner-v4 && npm run skills:validate`

Master manifest (Admin): `skill-packs/manifest.json` — build/validate/verify via `npm run skills:manifest:build|validate|verify`. See [SKILL-MANIFEST-REPORT.md](SKILL-MANIFEST-REPORT.md).

## Codex discovery

Provisioner copies packs to:

1. `{workspace}/.agents/skills/{name}/` (primary for Codex 0.164.0)
2. `{codexHome}/skills/{name}/` (isolated legacy path under LinSuMi `CODEX_HOME`, not user profile)

Called from `buildCodexClient()` / `provision-all.mjs`. Installs from **master manifest** (file list + SHA-256). Repairs corrupt/missing built-ins automatically. Does **not** modify user `~/.agents/skills` outside LinSuMi workspace/CODEX_HOME.

## Library manifest

`extensions/ai-runner-v4/runtime/library-manifest.json` — capability IDs, licenses, health checks.

Python pins: `runtime/python/requirements.txt`

Bundled Python (Windows ZIP only): `runtime/bundled/python-win64/` (embed 3.12.7 + offline wheels). Built by `packaging/build-python-bundle.mjs` at package build time; not committed to Git.

Bootstrap (setup time only, requires `LINSUMI_ALLOW_RUNTIME_INSTALL=1`):

```powershell
$env:LINSUMI_MCP_ROOT='D:\path\to\LinSuMi-V4'
$env:LINSUMI_ALLOW_RUNTIME_INSTALL='1'
node extensions/ai-runner-v4/runtime/python/bootstrap-venv.mjs --install
```

Uses offline wheels; falls back to `virtualenv` when embed Python lacks stdlib `venv`. Data root defaults to `{installRoot}/runtime/library-runtime` (overrides dev-only `LINSUMI_V4_LIBRARY_DIR` when install root is set).

Runtime jobs must **not** pip install; offline venv is expected after setup.

Codex runs receive `LINSUMI_PYTHON` and venv `Scripts` on PATH via `runtime/python-env.mjs` only.

## Doctor & tests

```powershell
cd extensions/ai-runner-v4
npm run capabilities:doctor
npm run capabilities:list
npm run runtime:smoke
```

JSON doctor output is machine-readable for PC Client automation.

## Windows V4 packaging

`packaging/setup-v4.ps1` runs `runtime/provision-all.mjs` and doctor after Codex CLI check. ZIP must include `skill-packs/` and `runtime/library-manifest.json` (`packaging/test-v4.ps1`).

## Limits

- **Excel:** openpyxl ≠ full Excel calc engine; COM optional.
- **PDF:** scanned pages need OCR optional capability.
- **Image:** Pillow/OpenCV ≠ vision model understanding.
- **Security:** Skills do not expand MCP allowlists; runner tool profiles still apply.

## Adding a skill

1. Add `skill-packs/<name>/SKILL.md` (frontmatter `name` must match folder).
2. Run `npm run skills:validate`.
3. Re-run setup or `provision-all.mjs` on PC.
