# LinSuMi V4 — Local AI Runner (Codex SDK)

Branch `v4`: local job runner around **Codex SDK 0.164.0** and LinSuMi MCP Gateway. Codex is the only agent loop; the runner handles jobs, permissions, budget, events, and recovery.

## Policy

Read **[docs/v4/AI-API-USAGE-POLICY.md](../../docs/v4/AI-API-USAGE-POLICY.md)**. Paid model calls require explicit approval JSON, model **`gpt-5.6-terra` only**, and verified pricing. API keys in `.env` are not spend authorization.

## Layout

| Path | Role |
|------|------|
| `lib/mcp-tool-filter-proxy.mjs` | Loopback MCP allowlist proxy (auth + pre-call enforcement) |
| `lib/api-budget.mjs` | Approval, reservations, streaming turn budget hooks |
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

## Budget enforcement note

The real runner requires a paid approval whose `approvalId` equals the job UUID. Resume reuses the saved thread and cumulative usage/API call count. A project `.env` key alone cannot authorize execution. Mock tests do not call OpenAI.

The Windows V4 package and its isolated acceptance command are described in [packaging/README-V4.md](../../packaging/README-V4.md). The local Worker/D1 emulator test is free; it does not establish staging or real Codex readiness.

Codex SDK **0.164.0** exposes usage on `turn.completed` only. The runner enforces limits at **turn boundaries**, with **preflight reservations** and **AbortSignal** — not hard caps on internal model hops inside one turn.

## Real Codex E2E

**PENDING USER APPROVAL** — do not run paid tests without explicit confirmation per policy.
