# LinSuMi V4 — Status and Decision Log

Date: 2026-10-27. Status: **DESIGN DOCUMENTS ONLY — no Codex SDK code integrated, no runtime tests, no cloud deployment**.

## Git baseline

- Repository: `duongtuanvu/mcp` (private).
- Source: `main@08b1196db430bcda7c78aa99ee7e67a062032b3a` ("feat: redesign Monitor and add mobile live controls").
- New independent branch: `v4` created from that exact SHA.
- `v3` experiment is NOT part of the V4 branch base.

## Review of main

Examined repository tree and current files:
`README.md`, `ARCHITECTURE-V2.md`, `cloud-monitor/src/{worker,device-api,screen-api,screen-hub,monitor-security}.mjs`, `cloud-monitor/client/screen-agent.mjs`, `cloud-monitor/public/app.js`, `cloud-monitor/README.md`, `cloud-monitor/LIVE-STATUS.md`, `extensions/hybrid/{service-host,user-startup,gui-agent}.mjs`, `mcp-gateway/{server,gui-bridge}.mjs`, `mcp-aggregator/{server,browser}.mjs`, `desktop-mcp/provider.py`, `mcp-local/src/server.ts`, `installer/{setup,cli,launcher}.mjs`, `packaging/{stage-builder.mjs,build-v2.ps1}`.

Observed: Monitor is owner-authenticated but its AI tab is NOT a ChatGPT/Codex prompt executor; Monitor device signatures and short-lived screen leases exist; the screen pipeline is consent-based read-only. Core MCP and GUI bridge exist, but GUI tools depend on interactive session. Installer's stage builder omits SDK node_modules/binaries, so adding an npm dependency does not create a usable end-user installer.

## Architecture decisions

- Adopt local Codex SDK/runtime + local authenticated MCP for V4 AI tasks.
- Keep Cloudflare Worker/D1 for Dashboard and account/device/job services; **no per-device MCP tunnel in the V4 AI path**.
- Outbound signed PC polling; owner- and device-bound job lease, deduplication and approvals.
- Do not share one ChatGPT account among customers; start with isolated BYOK test.
- Keep V2 MCP/Tunnel and PC paths unchanged. Do not bring V3 hidden-browser code into V4.
- Excel accounting accuracy depends on external deterministic workbook/finance validation, not SDK alone.

## Open issues / risks to test

1. Native Windows Codex SDK/runtime and sandbox behavior against local Gateway; API-auth and user licensing.
2. Job Runner start/stop behavior under existing interactive-user startup; no GUI under Session 0.
3. Tool-call approvals through SDK vs richer Codex App Server; mobile approval requires dedicated application protocol.
4. Unrestricted shell may bypass MCP restrictions; needs stronger OS sandbox/ACL.
5. Cloud job payload protection, controlled retention, and cross-account/cross-device race protection.
6. Real Excel recalculation and accounting accuracy benchmark.

## Test evidence

No SDK POC, Windows runtime, E2E, installer or Cloud Worker tests have run for V4 at this point. Existing V2 reports are historical baseline only, not V4 PASS evidence.

## Next action

Implement **Phase 0 isolated spike** on a nonproduction Windows test directory, verify SDK + real MCP tool call and correct device identity, then update this file and checklist with actual results before beginning Cloud schema work.
