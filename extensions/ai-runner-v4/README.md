# LinSuMi V4 — Local AI Runner (Codex SDK)

Branch `v4`: local job runner around **Codex SDK 0.164.0** and LinSuMi MCP Gateway. Codex is the only agent loop; the runner handles jobs, permissions, token usage, events, and recovery.

## Policy

Read **[docs/v4/AI-API-USAGE-POLICY.md](../../docs/v4/AI-API-USAGE-POLICY.md)**. Product Chat and Resume use **`gpt-5.6-terra` only** and start without a budget approval id. Developer spikes still require explicit approval JSON. API keys in `.env` are not spend authorization for scripts or coding agents.

## Layout

| Path | Role |
|------|------|
| `lib/mcp-tool-filter-proxy.mjs` | Loopback MCP allowlist proxy (auth + pre-call enforcement) |
| `lib/usage-tracker.mjs` | Product token totals from `turn.completed` |
| `lib/api-budget.mjs` | Spike-only approval, reservations, streaming turn budget hooks |
| `lib/codex-provider.mjs` | Production Codex thread/stream wrapper |
| `lib/mock-codex-provider.mjs` | Free job lifecycle tests |
| `lib/job-store.mjs` / `lib/job-runner.mjs` | Persistent jobs + state machine |
| `lib/gateway-resolver.mjs` | Discover gateway port/token (no hardcoded 8386/8392) |
| `cli/runner.mjs` | Local CLI (`run`, `jobs`, `cancel`, `resume`, …) |
| `client/pc-agent.mjs` / `pc-agent-core.mjs` | Signed Worker transport, cancellation heartbeat, durable event acknowledgement and crash recovery |
| `spikes/` | Phase 0 POC (`npm run p0`, `p0:ai`) |
| `skill-packs/` | LinSuMi Agent Skills (Excel, Word, PDF, …) |
| `runtime/` | Library manifest, venv bootstrap, skill installer, Capability Doctor |

See **[docs/v4/SKILLS-AND-LIBRARIES.md](../../docs/v4/SKILLS-AND-LIBRARIES.md)**.

## Commands

```powershell
cd extensions\ai-runner-v4
npm install
npm test                    # proxy + budget + job tests (no API)
npm run skills:validate     # SKILL.md packs
npm run capabilities:doctor # JSON readiness report
npm run runtime:smoke       # Excel/Word/PDF/PPTX/image/data/git library tests (no AI)
npm run runner -- status
npm run runner -- run "hello" --mock

cd ..\..\cloud-monitor
npm test                    # Worker/D1 + signed PC Agent + MockCodex integration
npm run test:ai-ui          # disposable headless Chrome; full local Dashboard E2E

cd ..\extensions\ai-runner-v4\spikes
npm install
npm run p0                  # free gateway/MCP tests
npm run p0:ai               # paid — requires LINSUMI_P0_AI_APPROVAL
```

## Runtime flow

```text
User prompt → LocalJobRunner → CodexProvider → OpenAI (gpt-5.6-terra)
            → MCP filter proxy (allowlist) → Gateway → tools → verification → events
```

## Usage note

Product Chat and Resume do not require a budget approval id, a token cap, or a USD cap. Resume reuses the saved thread and adds any new `turn.completed` counts to the stored totals. Counts the SDK omits stay absent. A project `.env` key alone cannot authorize a coding agent or `p0:ai` spike. Mock tests do not call OpenAI.

The Windows V4 package and its isolated acceptance command are described in [packaging/README-V4.md](../../packaging/README-V4.md). The local Worker/D1 emulator test is free; it does not establish staging or real Codex readiness.

Codex SDK **0.164.0** exposes usage on `turn.completed` only. Spike scripts still enforce their own approved limits at turn boundaries. Product Chat does not.

## Real Codex E2E

**PENDING USER APPROVAL** — do not run paid tests without explicit confirmation per policy.

## Claude Agent SDK (multi-provider integration)

LinSuMi supports two SDKs in parallel: Codex SDK (default for existing accounts and conversations) and Claude Agent SDK with `claude-sonnet-5-5`. Settings > Tùy chỉnh AI stores the preferred SDK per account in Monitor D1. Only **new** conversations inherit it; each conversation and job retains its provider and opaque SDK session ID. There is no automatic cross-provider fallback.

**Migration:** apply `cloud-monitor/migration-agent-providers.sql` to the Monitor D1 before deploying the new Worker. Fresh local test databases receive the same tables from `migration-chat-history.sql`. Do not apply the new migration against the provisioner D1.

**Build:** in `extensions/ai-runner-v4`, run `npm install` to resolve pinned `@anthropic-ai/claude-agent-sdk@0.3.312` and update `package-lock.json`. Commit the regenerated lockfile before release. The V4 stage now requires and bundles the native Windows Claude SDK runtime in addition to Codex. Packaging will stop if either runtime is missing.

**Credentials:** Admin configures an Anthropic API key on the PC, using `saveAnthropicApiKey(installRoot,key)` (DPAPI-protected store), or the `ANTHROPIC_API_KEY` environment variable in development. Never put keys in Git, Monitor D1, the browser, or the release ZIP. Claude does not require an OpenAI API key and Codex does not require an Anthropic API key.

**Acceptance:** run `npm test` in both the runner and cloud-monitor; then test a clean Windows ZIP, the existing Codex workflow, Claude MCP/Skill calls, browser CDP consent, cancel and session resume using an approved API key. Roll out the new PC Agent **before** allowing Claude jobs in the Cloud Worker. Do not deploy this change to production before the tests and provider-capability rollout check are complete.
