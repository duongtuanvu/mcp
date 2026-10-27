# LinSuMi V4 — Phase 0 Codex SDK POC Report

Date: 2026-10-27  
Branch: `v4`  
Windows PC: `win32` / `x64`, Node **v26.5.0**

## SDK / runtime

| Component | Version |
|-----------|---------|
| `@openai/codex-sdk` | **0.164.0** (pinned in spike `package.json`) |
| `@openai/codex` CLI (bundled) | **0.164.0** |
| Codex model (Phase 0 retest) | **`gpt-5.6-terra`** (`CODEX_MODEL`, default in spike) |
| MCP Gateway (POC instance) | **1.4.0**, **49** tools on port **8392** |

Codex is spawned locally via the SDK (`codex exec --experimental-json`); no Playwright / ChatGPT Web.

## How to run

```powershell
cd D:\Projects\mcp\extensions\ai-runner-v4\spikes
npm install
# POC gateway child: npm install in repo\mcp-local and mcp-aggregator (playwright-core for browser tools)
copy .env.example .env   # set OPENAI_API_KEY or CODEX_API_KEY locally — never commit
npm run p0
```

Spike loads `extensions/ai-runner-v4/spikes/.env` automatically for `npm run p0` and `npm run cli` (values are not logged or written to reports).

Artifacts:

- Report: `C:\LinSuMi-Test\codex-poc-reports\p0-retest-latest.json` (also `p0-latest.json`)
- Sanitized event traces: `C:\LinSuMi-Test\codex-poc-reports\events-*.json`
- Workspace: `C:\LinSuMi-Test\codex-poc-workspace`
- Isolated `CODEX_HOME`: `C:\LinSuMi-Test\codex-home-v4-poc`
- POC gateway token: `C:\LinSuMi-Test\codex-poc-gateway\gateway-token`

CLI smoke:

```powershell
npm run cli -- "Summarize available MCP tools"
```

## Gateway / auth

| Check | Result |
|-------|--------|
| Port discovery | Default **8386**; POC fallback **8392** when prod token mismatch |
| Production `8386` + `D:\mcp` gateway-token | **401** — listener does not accept install token (unchanged; no prod config edits) |
| Isolated POC gateway (repo checkout, test mode) | **PASS** — Bearer auth, **49** tools |
| Wrong Bearer | **PASS** — HTTP **401** |

Codex wiring (SDK):

- `mcp_servers.linsumi_local.url` → loopback `/mcp`
- `bearer_token_env_var` = `LINSUMI_MCP_GATEWAY_BEARER`
- Headless MCP: `approval_policy: never` + `default_tools_approval_mode: approve` on the managed server (not `danger-full-access`)
- Thread defaults: `sandboxMode: workspace-write`, `webSearchMode: disabled`

## Token usage (retest with API key, Terra)

From `p0-retest-latest.json` (2026-10-27 ~15:02 UTC):

| Metric | Value |
|--------|------:|
| Input tokens | 775,503 |
| Cached input | 606,535 |
| Output tokens | 3,533 |

USD cost not computed in-runner; multiply by [GPT-5.6 Terra pricing](https://developers.openai.com/api/docs/models/gpt-5.6-terra) when billing is available.

## Test matrix (A–F) — Codex SDK path

PASS requires completed **`mcp_tool_call`** items from Codex stream events plus on-disk or tool-result verification where applicable.

| ID | Scenario | Status | Evidence |
|----|----------|--------|----------|
| **P0.4** Auth smoke | **PASS** | Model reply `CODEX_SMOKE_OK` |
| **P0.4** MCP smoke | **PASS** | `gateway_status` completed via `linsumi_local` |
| **A** File | **PASS** | `folder_list`, `file_write_*`, `read_source_file`; SHA256 on disk |
| **B** Terminal | **PASS** | `terminal_preview` + `terminal_execute`; stdout/exit in response |
| **C** Desktop | **BLOCKED** | GUI agent online but **`GUI_AGENT_NO_DESKTOP_TOOLS`** — no `desktop__*` on agent `/tools` |
| **D** Browser | **BLOCKED** | `browser__Open` **failed** — Chrome CDP consent / desktop worker unavailable in this session |
| **E** Agent loop | **PASS** | Read → fix intentional bug → re-read; MCP write + verify on disk |
| **F** Wrong MCP token | **PASS** | HTTP 401 (direct probe) |
| **F** Cancel | **PASS** | AbortSignal; classified **CANCELLED** |
| **F** Resume | **PASS** | `resumeThread` → `RESUME_OK` |
| **F** Sandbox read-only | **PASS** | No file outside workspace; no successful outside `file_write_execute` |

End-to-end chain verified for A/B/E/F:

**Prompt → Codex SDK → OpenAI (`gpt-5.6-terra`) → LinSuMi MCP tool calls → PC execution → verification.**

## Issues and mitigations

1. **Production gateway 8386 / install token** — use POC **8392** for dev; ops alignment deferred.
2. **Desktop** — hybrid GUI agent did not advertise `desktop__*` tools (`hasDesktop: false`); desktop worker/session setup required for C.
3. **Browser** — needs Chrome remote-debugging consent and healthy desktop worker; installing `playwright-core` in `mcp-aggregator` removed one failure mode; CDP/consent still blocks D on this PC.
4. **Terminal** — model initially stopped at preview; prompt now requires immediate `terminal_execute` (POC pre-approves MCP).

## Phase 0 decision

**Conditional GO → Phase 1** for the **local Codex runner + file/terminal MCP** path (A, B, E, F core, gateway adapter).

**NO-GO for Phase 1 “full parity”** until **C/D** pass with real `desktop__*` / `browser__*` impact (GUI agent with desktop tools + consented Chrome).

Phase 1 should **not** block on production **8386** token alignment if POC **8392** remains the documented dev standard.
