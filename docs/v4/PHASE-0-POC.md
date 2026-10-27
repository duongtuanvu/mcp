# LinSuMi V4 — Phase 0 Codex SDK POC Report

Date: 2026-10-27  
Branch: `v4`  
Commit: `83b602bba58e06f1a753fec8212cbb0be55695fb`  
Windows PC: `win32` / `x64`, Node **v26.5.0**

## SDK / runtime

| Component | Version |
|-----------|---------|
| `@openai/codex-sdk` | **0.164.0** (pinned in spike `package.json`) |
| `@openai/codex` CLI (bundled) | **0.164.0** (`codex-cli 0.164.0`) |
| MCP Gateway (aggregator) | **1.4.0** (health on POC instance) |

Codex is spawned locally via the SDK (`codex exec --experimental-json`); no Playwright / ChatGPT Web.

## How to run

```powershell
cd D:\Projects\mcp\extensions\ai-runner-v4\spikes
npm install
# Optional: npm install in ..\..\..\mcp-local if POC gateway needs local MCP child
set CODEX_API_KEY=...   # or OPENAI_API_KEY — never commit
npm run p0
```

Artifacts:

- Report: `C:\LinSuMi-Test\codex-poc-reports\p0-latest.json`
- Workspace: `C:\LinSuMi-Test\codex-poc-workspace`
- Isolated `CODEX_HOME`: `C:\LinSuMi-Test\codex-home-v4-poc`
- POC gateway token (isolated): `C:\LinSuMi-Test\codex-poc-gateway\gateway-token`

CLI smoke:

```powershell
npm run cli -- "Summarize available MCP tools"
```

## Gateway / auth

| Check | Result |
|-------|--------|
| Port discovery | Default **8386**; POC fallback **8392** when prod token mismatch |
| Production `8386` + `D:\mcp` gateway-token | **FAIL** — HTTP **401** (listener on 8386 does not accept install token; likely different runtime instance) |
| Isolated POC gateway (repo checkout, test mode) | **PASS** — Bearer auth, `tools/list` **41** tools |
| Wrong Bearer | **PASS** — HTTP **401** |

MCP URL shape: `http://127.0.0.1:{port}/mcp` with `Authorization: Bearer …` and Streamable HTTP session.

Codex wiring (SDK):

- `mcp_servers.linsumi_local.url` → loopback `/mcp`
- `bearer_token_env_var` = `LINSUMI_MCP_GATEWAY_BEARER` (secret in env only)

## MCP tools visible (direct `tools/list`, POC gateway)

41 tools including prefixes: `folder_`, `file_`, `read_source_file`, `list_source_files`, `search_source`, `terminal_`, `git_`, `db_`, `postgres_`, `desktop__*`, `browser__*`, `remote__*`, `gateway_*`, `workspace_manage_*`.

Full name list: `C:\LinSuMi-Test\codex-poc-reports\tool-names.json` (generated during doc run).

## Test matrix (A–F)

| ID | Scenario | Status | Evidence |
|----|----------|--------|----------|
| **A** File (list / create / read) | **PASS** (direct MCP) | SHA256 `e8b7e56c…` for `DIRECT_MCP_MARKER_v4`; folder_list shows file | 
| **B** Terminal (Python) | **PASS** (direct MCP) | `exitCode: 0`, stdout `4` |
| **C** Desktop | **BLOCKED** | `GUI_AGENT_OFFLINE: no user session agent` on `desktop__Health` |
| **D** Browser | **BLOCKED** | Same GUI agent offline on `browser__Tabs` |
| **E** Agent loop (plan → tools → fix bug) | **BLOCKED** | Requires `CODEX_API_KEY` + Codex-driven turns |
| **F** Wrong MCP token | **PASS** | HTTP 401 |
| **F** Cancel / resume / sandbox | **BLOCKED** | Requires Codex API key and live agent turns |

**Codex SDK agent path (thread, stream, MCP tool events):** **BLOCKED** on this PC — `CODEX_API_KEY` / `OPENAI_API_KEY` not set in the test session. Infrastructure (SDK import, CLI binary, MCP config shape) is implemented in `extensions/ai-runner-v4/spikes/` but not end-to-end verified with the model.

## Tool-call evidence (direct MCP, not model-claimed)

From `p0-latest.json` (2026-10-27):

- `folder_list` → listed `agent-tests` including created file
- `file_write_preview` / `file_write_execute` → created file with marker
- `read_source_file` → verified content hash
- `terminal_preview` / `terminal_execute` → Python exit 0, stdout `4`

## Issues and mitigations

1. **Production gateway token mismatch (8386 vs `D:\mcp` token)** — POC uses isolated gateway on **8392**; production alignment needs ops verification (same install root / token file as listening process). No production gateway config changed.
2. **GUI desktop/browser tools** — require interactive GUI Agent; correctly fail closed when offline.
3. **Codex auth** — user must supply API key or complete Codex login into isolated `CODEX_HOME`; spike does not embed credentials.
4. **Repo dev checkout** — aggregator needs `mcp-local` `npm install` for POC gateway child process.

## Sandbox / permission (design)

Codex threads default to `sandboxMode: workspace-write`, `approvalPolicy: on-request`, web search disabled. MCP terminal tools remain **explicitly unsandboxed** at the LinSuMi layer (documented in gateway instructions); Phase 1 must add OS-level policy. Read-only sandbox behavior was **not** verified (Codex turns blocked).

## Can Codex SDK replace V3 AI Web Runner?

| Aspect | Assessment |
|--------|------------|
| Local MCP tool execution | **Promising** — Streamable HTTP + Bearer matches gateway; direct MCP A/B PASS |
| Streaming / thread / cancel | **Implemented in spike, unverified** without API key |
| Desktop / browser | **Same dependency as V2** — GUI Agent session; not Codex-specific |
| vs hidden Chrome / ChatGPT Web | **Architectural win** if auth + sandbox gates are acceptable |

## Phase 0 decision

**NO-GO for Phase 1** until:

1. `CODEX_API_KEY` (or supported Codex login) enables a **recorded** Codex turn with **`mcp_tool_call`** events against LinSuMi MCP (not direct HTTP only).
2. Production gateway token/port alignment **or** documented standard for POC vs prod.
3. GUI Agent online retest for **C/D** (desktop/browser via Codex or direct).

**Conditional GO** for continuing Phase 0.1 hardening: SDK pin, gateway adapter, and direct MCP regression suite are in place.
