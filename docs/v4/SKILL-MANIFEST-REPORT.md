# LinSuMi V4 — Master Skill Manifest Report

Date: 2026-10-28. Branch: `v4`. Baseline commit at start: `f9ce0b0` (local manifest work uncommitted at report time).

## Product rule

Built-in Skills are **Admin-managed**. Users run Setup and use LinSuMi only; no Skill marketplace or user-facing Skill UI.

## Manifest schema

File: `extensions/ai-runner-v4/skill-packs/manifest.json`

| Field | Purpose |
|---|---|
| `schemaVersion` | `1` — master manifest format |
| `packVersion` | Semantic version of the whole pack (independent from LinSuMi app version) |
| `managedBy` | Must be `linsumi-admin` |
| `manifestContentHash` | SHA-256 over canonical `{ schemaVersion, packVersion, skills }` JSON |
| `skills[]` | One entry per built-in skill |

Per skill:

| Field | Purpose |
|---|---|
| `id`, `name`, `version` | Unique ID + semver per skill |
| `enabled`, `path` | `path` must equal `id` |
| `requiredCapabilities` / `optionalCapabilities` | Must exist in `library-manifest.json` when required |
| `minCodexVersion` | Compared to pinned SDK `0.164.0` |
| `platforms` | `win32-x64` for current product |
| `files[]` | Every file under the skill directory with `path` + `sha256` |
| `contentHash` | SHA-256 over sorted `path:hash` lines |

`SKILL.md` frontmatter remains the Codex skill contract; the master manifest is LinSuMi integrity and provisioning metadata only.

## Tooling

From `extensions/ai-runner-v4`:

```powershell
npm run skills:manifest:build
npm run skills:manifest:validate
npm run skills:manifest:verify
```

Implementation: `runtime/skill-manifest.mjs`.

- **Build** scans all 10 skills, preserves versions from existing manifest, computes hashes, fails with `VERSION_BUMP_REQUIRED:{id}` if content changed without semver bump.
- **Validate** checks schema, semver, duplicate IDs, library capabilities, on-disk file set vs manifest, hashes, `SKILL.md` frontmatter, path traversal, symlinks (rejected at scan).
- **Verify** is validate + success summary for release gates.

Capability map (dependencies): `SKILL_CAPABILITY_MAP` in `skill-manifest.mjs`.

## Versioning

- Each skill has its own semver; bump one skill without bumping `packVersion` when only that skill changes (Admin bumps `packVersion` on pack releases).
- Release validation must fail if content hash changes but skill version does not (`VERSION_BUMP_REQUIRED`).

## Integrity & trust

- On disk, hashes cover **all** files in each skill folder (today each pack is `SKILL.md` only; builder includes any future scripts/assets).
- PCs must treat manifest hashes as authoritative **only** when delivered via signed Phase 7 release (`updateType: skills`) or a verified V4 ZIP built from the same tree.
- `verifyManifestWithPinnedKeys` rejects unknown keys / bad signatures (`tests/skill-manifest-extended.test.mjs`).

## Installation, repair, rollback

`runtime/skill-installer.mjs`:

- Reads master manifest, validates against library manifest.
- Installs only into LinSuMi `{workspace}/.agents/skills` and LinSuMi `{codexHome}/skills`.
- Marks Admin ownership via `.linsumi-skill-owner` = `linsumi-v4-pack`; skips `user_owned` dirs.
- Idempotent install; **repair** on MISSING/CORRUPT vs manifest hashes.
- Per-skill LKG under `{dataRoot}/skill-packs-lkg`; failed activation restores files from LKG.
- `allowMutate: false` defers mutation while jobs are active (API wired; runner should pass when jobs non-terminal).

State: `{dataRoot}/skills-install.json` (v3) with `packVersion`, `manifestContentHash`, per-skill `version` / `contentHash`.

## Phase 7 auto update

- Release manifest supports `updateType: skills` (`lib/release-protocol.mjs`).
- `extensions/hybrid/update-helper.mjs`: `patch-manifest.json` with `type: skills` backs up listed files to `runtime/skill-packs-pre-update`, records `last-skills-patch.json`, rollback restores file contents (`tests/skill-update-rollback.test.mjs`).
- `client/update-agent.mjs`: after apply, runs `provision-all.mjs` for skills releases, then Capability Doctor `--check`.

**Dependency:** Full skills E2E on production rollout still blocked if R2/staging Phase 7 deploy is NOT_TESTED; local patch rollback for skill **source files** in install tree is tested.

## Capability Doctor

`runtime/capability-doctor.mjs` reports `skillPack`:

- `manifestValid`, `manifestErrors`
- `integrity[]` per skill: READY / MISSING / CORRUPT / DISABLED (via `verifySkillInstallations`)

Required capability `skill.master_manifest` in `library-manifest.json` maps from `masterManifestValid` in dependency checks.

`evaluate-report.mjs` fails doctor if manifest invalid or any skill MISSING/CORRUPT.

## PC health reporting

`client/health-report.mjs` adds (no skill content):

- `skillPackVersion`, `installedSkillsCount`, `skillIntegrityStatus`, `lastSkillUpdateAt`, `lastSkillErrorCode`

## Windows packaging

- `packaging/stage-v4.mjs` and `packaging/test-v4.ps1` require `skill-packs/manifest.json`.
- `packaging/setup-v4.ps1` runs `skill-manifest.mjs validate` before provision.

Offline install: manifest + packs in ZIP; `provision-all.mjs` installs skills without Internet.

## Tests (free, no OpenAI API)

| # | Scenario | Test |
|---|---|---|
| 1 | Builder deterministic | `skill-manifest.test.mjs` |
| 2 | Duplicate skill ID | `skill-manifest.test.mjs` |
| 3–4 | Missing/extra/corrupt files | validate + repair in `skill-manifest.test.mjs` |
| 5–8 | Invalid dep, semver, Codex | `skill-manifest-extended.test.mjs` |
| 9–10 | Missing/modified → repair | `skill-manifest.test.mjs` |
| 11 | Single-skill content change requires version bump | `skill-manifest-extended.test.mjs` |
| 12 | Idempotent reinstall | `skill-install-safety.test.mjs` |
| 13–14 | Rollback restores file bytes | `skill-update-rollback.test.mjs` |
| 15 | Defer when `allowMutate: false` | `skill-manifest-extended.test.mjs` |
| 16 | Untrusted signed release | `skill-manifest-extended.test.mjs` |
| 17 | Path traversal in manifest | `skill-manifest-extended.test.mjs` |
| 18 | ZIP-independent tree + manifest validate | `setup-v4.ps1` + `test-v4.ps1` (manual/build pipeline) |

**NOT_TESTED / gaps:**

- Real Windows Inno/login/reboot matrix with skills-only Phase 7 download from Cloudflare.
- Concurrent Codex job pin end-to-end (API exists; runner wiring for `allowMutate` during active jobs is partial).
- Paid Codex skill discovery (`MODEL_SKILL_SELECTION_NOT_TESTED`).
- Crash mid-update recovery beyond LKG + helper rollback (no injected crash test).

## Evidence

```text
cd extensions/ai-runner-v4
npm run skills:manifest:validate  → ok
npm test                            → all suites pass (manifest, extended, rollback, safety, doctor-evaluate)
```

Commit SHA: apply after user commits manifest work on `v4`.
