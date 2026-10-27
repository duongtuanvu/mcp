# LinSuMi V4 — Codex SDK Phase 0 spike

Isolated Node 20+ POC: `@openai/codex-sdk@0.164.0` + loopback MCP Gateway (Bearer auth, Streamable HTTP).

## Layout

- `lib/` — gateway discovery, Codex client wiring, direct MCP helpers, optional POC gateway on port **8392**
- `cli/prompt.mjs` — one-shot Codex prompt with streamed MCP event summary
- `tests/run-p0.mjs` — automated Phase 0 suite; writes `C:\LinSuMi-Test\codex-poc-reports\p0-latest.json`

## Environment

| Variable | Purpose |
|----------|---------|
| `CODEX_API_KEY` or `OPENAI_API_KEY` | Codex model auth (never logged) |
| `CODEX_MODEL` | Model id (default **`gpt-5.6-terra`**) |
| `LINSUMI_MCP_ROOT` | Install root for production gateway token (default probes `D:\mcp`) |
| `LINSUMI_CODEX_HOME` | Isolated Codex home (default `C:\LinSuMi-Test\codex-home-v4-poc`) |
| `LINSUMI_CODEX_WORKSPACE` | Agent workspace (default `C:\LinSuMi-Test\codex-poc-workspace`) |

Copy `.env.example` to `.env` locally; `npm run p0` / `npm run cli` load it automatically. Do not commit secrets.

## Commands

```powershell
cd extensions\ai-runner-v4\spikes
npm install
npm run p0
npm run cli -- "List MCP tools and read one file under the workspace"
```

**Note:** If production gateway on `8386` rejects the on-disk install token, the POC starts or reuses an **isolated** gateway on **8392** from this repo checkout (`MCP_GATEWAY_TEST_MODE=1`). Requires `npm install` in `mcp-local/` and `mcp-aggregator/` (browser tools need `playwright-core`).

## Sandbox defaults (Codex threads)

- `model`: `gpt-5.6-terra` unless `CODEX_MODEL` is set
- `sandboxMode`: `workspace-write`
- `approvalPolicy`: `never` (MCP pre-approved via `default_tools_approval_mode: approve` on `linsumi_local`)
- `webSearchMode`: `disabled`
- MCP token via `LINSUMI_MCP_GATEWAY_BEARER` env (not inline in config)
