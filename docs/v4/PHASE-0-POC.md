# LinSuMi V4 — Phase 0 Codex SDK POC Report

Date: 2026-10-27 (updated after token/cost policy hardening)  
Branch: `v4`  
Windows PC (primary): `win32` / `x64`, Node **v26.5.0**

## SDK / runtime

| Component | Version |
|-----------|---------|
| `@openai/codex-sdk` | **0.164.0** (pinned in spike `package.json`) |
| `@openai/codex` CLI (bundled) | **0.164.0** |
| Codex model (paid tests only) | **`gpt-5.6-terra`** (`CODEX_MODEL`, enforced in runner) |
| MCP Gateway (POC instance) | **1.4.0**, full catalog ~**49** tools; **per-test allowlist** via filter proxy |

Codex is spawned locally via the SDK (`codex exec --experimental-json`); no Playwright / ChatGPT Web.

## How to run

```powershell
cd D:\Projects\mcp\extensions\ai-runner-v4\spikes
npm install
# POC gateway child: npm install in repo\mcp-local and mcp-aggregator (playwright-core for browser tools)
copy .env.example .env   # optional; never commit secrets
npm run p0                 # FREE — no OpenAI API
npm run test:budget        # budget module unit tests (no API)
```

Paid Codex path (requires user approval + verified pricing — see [AI-API-USAGE-POLICY.md](./AI-API-USAGE-POLICY.md)):

```powershell
$env:LINSUMI_API_PRICING_VERIFIED="1"
$env:LINSUMI_P0_AI_APPROVAL='{"purpose":"p0-ai-retest","model":"gpt-5.6-terra","budget":{"maxInputTokens":120000,"maxOutputTokens":8000,"maxUsd":2,"maxApiCalls":12,"maxDurationMs":900000}}'
# set CODEX_API_KEY or OPENAI_API_KEY
npm run p0:ai
```

Artifacts:

- Free report: `C:\LinSuMi-Test\codex-poc-reports\p0-free-latest.json`
- Paid report: `C:\LinSuMi-Test\codex-poc-reports\p0-ai-latest.json`
- Historical retest: `C:\LinSuMi-Test\codex-poc-reports\p0-retest-latest.json` (~776k input tokens — **pre-optimization baseline**)
- Sanitized event traces: `C:\LinSuMi-Test\codex-poc-reports\events-*.json`

## Gateway / auth

| Check | Result |
|-------|--------|
| Port discovery | Default **8386**; POC fallback **8392** when prod token mismatch |
| Production `8386` + install `gateway-token` | **401** when token does not match running listener (see `P0.3-gateway-auth-diagnostics` in free report) |
| Isolated POC gateway (repo checkout, test mode) | **PASS** on Windows dev when dependencies installed |
| Wrong Bearer | **PASS** — HTTP **401** (direct probe, free suite) |

**Root cause (8386 / 401):** the process listening on production port holds a different bearer secret than the on-disk `mcp-gateway/secrets/gateway-token` for the install root being probed (stale file, wrong `LINSUMI_MCP_ROOT`, or service re-keyed). Free suite records per-port HTTP/MCP probes without calling OpenAI. **Do not** reset production credentials without ops approval; use POC **8392** for dev.

## Token usage — baseline vs optimization

| Metric | Pre-fix retest (`p0-retest-latest.json`) | Expected after fix (paid `p0:ai`) |
|--------|------------------------------------------|-----------------------------------|
| Input tokens | **775,503** (~606k cached) | **Much lower** — ~4–12 tools/turn via filter proxy + fresh threads per test (measure on next approved `p0:ai`) |
| Output tokens | 3,533 | Similar order per scenario |
| Root cause | Full **49-tool** MCP schema on every Codex turn | **Tool allowlists** per profile (`lib/tool-profiles.mjs` + `lib/mcp-tool-filter-proxy.mjs`) |

USD estimates require completed `api-pricing.json` and `LINSUMI_API_PRICING_VERIFIED=1`; runner refuses paid tests otherwise.

## Test matrix — free vs paid

**FREE (`npm run p0`)** — no OpenAI API:

| Area | Tests |
|------|--------|
| SDK import / version | P0.1 |
| Gateway token, diagnostics, tools/list, wrong Bearer | P0.2–P0.3, F-wrong-mcp-token |
| Direct MCP file/terminal | A/B direct |
| Direct MCP desktop/browser | C/D direct (BLOCKED if GUI/CDP not ready) |
| Sandbox (MCP + terminal deny outside workspace) | F-sandbox-mcp-write-outside, F-sandbox-terminal-write-outside |
| GUI agent + browser readiness probes | P0-gui-agent-probe, P0-browser-readiness-probe, P0-desktop-tool-discovery |

**PAID (`npm run p0:ai`)** — only after approval:

| ID | Scenario |
|----|----------|
| P0.4 | Codex auth + MCP smoke |
| A–E | Codex → MCP file, terminal, desktop, browser, agent loop |
| F | Cancel, resume, Codex read-only sandbox probe |

Do **not** mark Codex E2E PASS from mock or free tests alone.

## Known issues (C / D)

1. **Desktop (`GUI_AGENT_NO_DESKTOP_TOOLS`)** — GUI agent online but `/tools` lacks `desktop__*`: hybrid GUI aggregator desktop child not initialized in user session, or gateway vs GUI tool mismatch (free suite logs `P0-desktop-tool-discovery`).
2. **Browser** — `browser__Open` requires Chrome CDP consent + healthy GUI path; free suite probes `browser__Tabs` via direct MCP when possible.

## Phase 0 decision (unchanged intent)

**Conditional GO → Phase 1** for Codex runner + file/terminal MCP when paid tests PASS on Windows with approval.

**NO-GO for full desktop/browser parity** until C/D pass with real `desktop__*` / consented Chrome.
