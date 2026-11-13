# LinSuMi Desktop Python Plan (opt-in)

Status: feature-branch implementation. Do not merge or deploy before the gateway and Windows UI integration tests pass.

## Execution path

Codex SDK calls `desktop__Observe` to get the current foreground PID/HWND, then sends `desktop__Plan` containing a structured JSON plan. The authenticated MCP gateway already owns the desktop lease and serializes desktop operations; its GUI aggregator starts `desktop-mcp/plan_executor.py` in the installed Windows-MCP Python interpreter. Python has **no desktop tool or shell access** through this protocol. It requests `observe` and `act` operations from the Node parent over private stdio. Node runs the existing foreground-guarded `performGuardedDesktopAction`, which uses the same one-use observation, worker-generation and PID/HWND checks as `desktop__Act`.

The plan is bound to a single PID/HWND, with 1-20 actions and a 65-second outer timeout. Only `Click`, `Type`, `Shortcut`, `Move` and `Scroll` are allowed. App launches, new dialogs, cross-window workflows, CDP consent, permissions and arbitrary Python are **not batch actions**. If a step fails or the foreground changes, execution stops and does **not retry**. A report of `completed` confirms only GUI dispatch, not data or document correctness.

## Example plan

```json
{
  "version": 1,
  "target": { "pid": 1234, "hwnd": 5678 },
  "steps": [
    { "id": "first", "tool": "Click", "arguments": { "loc": [100, 100], "button": "left", "clicks": 1 } },
    { "id": "second", "tool": "Type", "arguments": { "text": "Hello" } }
  ]
}
```

The PID/HWND above are placeholders. They must come from a fresh `desktop__Observe` response, not be guessed. The second action must still run on the same foreground window. If a window changes, the plan stops; Codex must observe afresh and explicitly reason about the remaining work.

## Validation commands

- `python desktop-mcp/test_plan_executor.py`
- `node --test mcp-aggregator/test/desktop-plan.test.mjs`
- `node --test mcp-aggregator/test/observation.test.mjs mcp-aggregator/test/aggregator.test.mjs mcp-aggregator/test/tool-policy.test.mjs`

Tests using a real Windows app, cancellation while executing a tool and multi-client concurrency are required before production rollout.

## Regression coverage and measured limitations (2026-11-13)

- Python validation tests: 9/9 pass on the user's Windows computer.
- Node test suite: 15/15 pass on GitHub Actions Ubuntu and Windows.
- Actual Windows Notepad: open temporary file, click editor, type marker, save, independently read marker, close: PASS through the authenticated existing gateway. The test did not install or restart the production Agent.
- Stop during the first action, desktop worker restart, timeout, and foreground changes: unit/integration fixture tests PASS. These cases have **not** been exercised using the real user's Stop button mid-Notepad-batch.
- Exclusive desktop lease during an in-flight plan and serialized same-client calls: isolated multi-client gateway integration PASS. No second production gateway was launched.
- Synthetic transport benchmark: 5 trials, same 3 observed/guarded actions. Windows runner: normal 6 MCP calls / 6.67 ms average vs Python plan 2 MCP calls / 58 ms average. Ubuntu runner: 6 calls / 4.58 ms vs 2 calls / 32.31 ms. Plan launch/IPC overhead makes the synthetic local tool path slower; do NOT use these measurements as an end-user speedup claim.
- Model inference calls, model tokens and Codex SDK end-to-end benchmark remain **unmeasured**. A real Codex A/B test is necessary to establish token savings and end-to-end wall-clock improvement.
- The feature remains isolated in the draft pull request. Do not merge to develop/product or deploy until the remaining real-world controls and SDK comparison are explicitly accepted.

## Two final opt-in tests

**Actual Stop button (free).** On a signed-in Windows desktop, from the isolated feature worktree, set `LINSUMI_DESKTOP_TEST_PYTHON` to the installed Windows-MCP Python and run `node mcp-aggregator/test/desktop-plan-stop-live.mjs`. This spawns only its own fake desktop worker/overlay. It delays action #1, clicks the *actual Stop button belonging to the test overlay*, verifies later actions did not execute, then cleans up. It never uses the production gateway or user documents. CI syntax-checks but does NOT execute this interactive test.

**Codex SDK A/B (paid).** The explicit-approval-only script is `node mcp-aggregator/test/desktop-plan-codex-ab-paid.mjs`. It refuses to start without a one-run `LINSUMI_P0_AI_APPROVAL` with purpose `desktop-plan-codex-ab`, model `gpt-5.6-terra`, limits at most 160,000 input tokens, 12,000 output tokens, $1.00, 4 turns and 360,000 ms, plus `LINSUMI_API_PRICING_VERIFIED=1`, absolute `LINSUMI_DESKTOP_TEST_PYTHON`, and absolute `LINSUMI_AUTH_INSTALL_ROOT`. It requires dependencies under the **test worktree**. Never set approval automatically or run in CI. Each variant uses an isolated fake desktop gateway, a fresh SDK thread and the same three actions; only the allowlisted desktop tool is different. It records reported SDK token usage, tool names and total time. SDK limits are enforced at turn boundaries; intra-turn spending cannot be hard-capped.
