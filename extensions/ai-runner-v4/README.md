# LinSuMi V4 — AI Runner (Codex SDK)

Branch `v4` adds a local Codex SDK runner and Phase 0 spike under `extensions/ai-runner-v4/spikes/`.

## AI API Usage & Cost Control Policy

All agents and developers must follow **[docs/v4/AI-API-USAGE-POLICY.md](../../docs/v4/AI-API-USAGE-POLICY.md)**:

- Default tests use **no OpenAI API** (`npm run p0` / `npm run p0:free`).
- Paid Codex runs require **explicit approval**, **budget**, model **`gpt-5.6-terra` only**, and verified pricing (`npm run p0:ai`).
- MCP tools are exposed via **per-job allowlists** (filter proxy), not the full gateway catalog on every turn.

## Layout

| Path | Role |
|------|------|
| `lib/api-budget.mjs` | Reusable budget / approval enforcement for runner and tests |
| `lib/api-pricing.json` | Model pricing (must be verified before paid runs) |
| `spikes/` | Phase 0 Codex + MCP POC |

## Phase 0 commands

```powershell
cd extensions\ai-runner-v4\spikes
npm install
npm run p0          # free tests only
npm run p0:ai       # paid tests — requires LINSUMI_P0_AI_APPROVAL
npm run test:budget # unit tests for budget module (no API)
```

See `spikes/README.md` for environment variables and gateway notes.
