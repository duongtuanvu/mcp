# LinSuMi V4 — Status and Decision Log

Date: 2026-10-27. Status: **Phase 0 retest complete (conditional GO)**.

## Git baseline

- Repository: `duongtuanvu/mcp`.
- Branch: `v4` (from `main@08b1196db430bcda7c78aa99ee7e67a062032b3a`).

## Phase 0 retest (2026-10-27, Windows, OpenAI API key in spike `.env`)

| Item | Result |
|------|--------|
| Spike | `extensions/ai-runner-v4/spikes/` |
| Model | **`gpt-5.6-terra`** (`CODEX_MODEL` default) |
| `@openai/codex-sdk` | **0.164.0** |
| POC gateway | **8392**, **49** tools, wrong Bearer **401 PASS** |
| Production **8386** + `D:\mcp` token | **401** (documented, unchanged) |
| Codex auth + MCP smoke | **PASS** (`CODEX_SMOKE_OK`, `gateway_status` MCP) |
| A File / B Terminal / E Agent loop (Codex MCP) | **PASS** |
| C Desktop / D Browser (Codex MCP) | **BLOCKED** (no desktop tools on GUI agent; browser CDP/worker) |
| F cancel / resume / sandbox | **PASS** |
| Usage (retest run) | ~776k input / ~3.5k output tokens (Terra) |
| Report | `C:\LinSuMi-Test\codex-poc-reports\p0-retest-latest.json` |
| Write-up | `docs/v4/PHASE-0-POC.md` |

```powershell
cd D:\Projects\mcp\extensions\ai-runner-v4\spikes
npm run p0
```

## Decision

- **Phase 0 → Phase 1: conditional GO** for Codex SDK runner, streaming, file/terminal MCP integration, and F-class lifecycle tests evidenced on Windows.
- **Hold Phase 1 acceptance for desktop/browser** until hybrid GUI exposes `desktop__*` and Chrome consent path succeeds (P4 / C–D retest).

## Next actions

1. Hybrid GUI agent: enable desktop worker + `desktop__*` on `/tools`; re-run C.
2. Chrome CDP consent workflow for `browser__Open`; re-run D.
3. Ops: align production gateway token with listener **8386** or standardize dev on **8392**.
