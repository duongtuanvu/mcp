# LinSuMi V4 — Codex SDK + Claude Agent SDK

Production jobs route OpenAI to Codex SDK 0.164.0 and Anthropic to Claude Agent SDK 0.3.316. Google runtime remains unsupported.

See [implementation report](../../docs/v4/DUAL-RUNTIME-IMPLEMENTATION.md) for authentication, session safety, permissions, packaging, test results and limitations.

## Policy

Read **[docs/v4/AI-API-USAGE-POLICY.md](../../docs/v4/AI-API-USAGE-POLICY.md)**. Product Chat uses the active server-confirmed user model or Admin default; Resume uses the saved Job snapshot and start without a budget approval id. Developer spikes still require explicit approval JSON. API keys in `.env` are not spend authorization for scripts or coding agents.

## Layout

| Path | Role |
|------|------|
| `lib/mcp-tool-filter-proxy.mjs` | Loopback MCP allowlist proxy (auth + pre-call enforcement) |
| `lib/usage-tracker.mjs` | Product token totals from `turn.completed` |
| `lib/api-budget.mjs` | Spike-only approval, reservations, streaming turn budget hooks |
| `lib/codex-provider.mjs` | Production Codex thread/stream wrapper |
| `lib/claude-provider.mjs` | Production Agent SDK query/session/cancellation adapter |
| `lib/provider-router.mjs` | Resolve runtime from the immutable Job snapshot |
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
npm test                    # existing suites; baseline budget failures documented
npm run test:claude         # injected Agent SDK tests, no API
npm run test:regression     # complete runner regression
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
User prompt → LocalJobRunner → ProviderRouter → CodexProvider / ClaudeProvider
            → selected SDK → existing Gateway → tools → verification → events
```

## Usage note

Product Chat and Resume do not require a budget approval id, a token cap, or a USD cap. Resume reuses the saved thread and adds any new `turn.completed` counts to the stored totals. Counts the SDK omits stay absent. A project `.env` key alone cannot authorize a coding agent or `p0:ai` spike. Mock tests do not call AI APIs. Claude execution in --mock mode requires an injected SDK; otherwise it fails closed.

The Windows V4 package and its isolated acceptance command are described in [packaging/README-V4.md](../../packaging/README-V4.md). The local Worker/D1 emulator test is free; it does not establish staging or real Codex readiness.

Codex SDK **0.164.0** exposes usage on `turn.completed` only. Spike scripts still enforce their own approved limits at turn boundaries. Product Chat does not.

## Real Codex E2E

**PENDING USER APPROVAL** — do not run paid tests without explicit confirmation per policy.
