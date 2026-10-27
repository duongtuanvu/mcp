# LinSuMi V4 — Status and Decision Log

Date: 2026-10-27. Status: **Phase 0 POC implemented (partial verification)**.

## Git baseline

- Repository: `duongtuanvu/mcp`.
- Branch: `v4` (from `main@08b1196db430bcda7c78aa99ee7e67a062032b3a`).
- Phase 0 spike commit: `83b602bba58e06f1a753fec8212cbb0be55695fb`.

## Phase 0 evidence (2026-10-27, Windows test PC)

| Item | Result |
|------|--------|
| Spike path | `extensions/ai-runner-v4/spikes/` |
| `@openai/codex-sdk` | **0.164.0** — import + CLI launch **PASS** |
| Isolated `CODEX_HOME` | `C:\LinSuMi-Test\codex-home-v4-poc` |
| MCP gateway (POC) | **8392** isolated instance, **41** tools, wrong Bearer **401 PASS** |
| Production gateway **8386** + `D:\mcp` token | **401** — token/listener mismatch observed |
| Direct MCP A File | **PASS** |
| Direct MCP B Terminal | **PASS** |
| Direct MCP C Desktop | **BLOCKED** — `GUI_AGENT_OFFLINE` |
| Direct MCP D Browser | **BLOCKED** — `GUI_AGENT_OFFLINE` |
| Codex agent turns (stream / MCP via model) | **BLOCKED** — no `CODEX_API_KEY` / `OPENAI_API_KEY` in session |
| Report file | `C:\LinSuMi-Test\codex-poc-reports\p0-latest.json` |
| Full write-up | `docs/v4/PHASE-0-POC.md` |

Command:

```powershell
cd D:\Projects\mcp\extensions\ai-runner-v4\spikes
npm run p0
```

Regression (unchanged core): `node --test mcp-gateway/test/port-config.test.mjs` — **5/5 PASS**.

## Decision

- **Phase 0: NO-GO → Phase 1** until Codex API auth enables verified `mcp_tool_call` events and GUI Agent is available for desktop/browser retests.
- **Continue on `v4`**: gateway adapter + automated direct MCP suite are mergeable; no changes to `main`, `v3`, or `D:\mcp` production config.

## Next actions

1. User sets `CODEX_API_KEY` (or Codex login into isolated `CODEX_HOME`) and re-run `npm run p0` + `npm run cli`.
2. Align production gateway listener with install `gateway-token` **or** standardize POC port 8392 for dev.
3. Start GUI Agent (hybrid user session) and re-run C/D.
