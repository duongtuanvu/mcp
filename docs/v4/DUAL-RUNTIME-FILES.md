# Changed files

Compared with `41aec7e868902686f42e26ee271c6c68606f19d5`. Generated frontend build output, node_modules, native dependency fixtures and test logs are not committed.

| Git status | File |
|---|---|
| M | `.github/workflows/v4-ai-models.yml` |
| M | `README.md` |
| M | `cloud-monitor/frontend/src/ChatModelPicker.jsx` |
| M | `cloud-monitor/package.json` |
| M | `cloud-monitor/src/ai-jobs-api.mjs` |
| M | `cloud-monitor/src/ai-models-api.mjs` |
| M | `cloud-monitor/test/ai-browser-e2e.mjs` |
| M | `cloud-monitor/test/ai-models.test.mjs` |
| M | `cloud-monitor/test/ai-staging-e2e.mjs` |
| A | `cloud-monitor/test/dual-runtime-e2e.test.mjs` |
| M | `cloud-monitor/test/react-frontend.test.mjs` |
| M | `docs/v4/AI-API-USAGE-POLICY.md` |
| A | `docs/v4/DUAL-RUNTIME-FILES.md` |
| A | `docs/v4/DUAL-RUNTIME-IMPLEMENTATION.md` |
| A | `docs/v4/DUAL-RUNTIME-TEST-RESULTS.md` |
| M | `extensions/ai-runner-v4/README.md` |
| M | `extensions/ai-runner-v4/client/mock-mcp-smoke.mjs` |
| M | `extensions/ai-runner-v4/client/pc-agent-core.mjs` |
| M | `extensions/ai-runner-v4/lib/browser-retry-guard.mjs` |
| M | `extensions/ai-runner-v4/lib/cdp-recovery.mjs` |
| A | `extensions/ai-runner-v4/lib/claude-errors.mjs` |
| A | `extensions/ai-runner-v4/lib/claude-events.mjs` |
| A | `extensions/ai-runner-v4/lib/claude-provider.mjs` |
| M | `extensions/ai-runner-v4/lib/codex-provider.mjs` |
| R095 | `extensions/ai-runner-v4/spikes/lib/codex-runtime.mjs` → `extensions/ai-runner-v4/lib/codex-runtime.mjs` |
| A | `extensions/ai-runner-v4/lib/execution-prompt.mjs` |
| M | `extensions/ai-runner-v4/lib/gateway-resolver.mjs` |
| R094 | `extensions/ai-runner-v4/spikes/lib/gateway.mjs` → `extensions/ai-runner-v4/lib/gateway.mjs` |
| M | `extensions/ai-runner-v4/lib/job-runner.mjs` |
| R100 | `extensions/ai-runner-v4/spikes/lib/mcp-direct.mjs` → `extensions/ai-runner-v4/lib/mcp-direct.mjs` |
| A | `extensions/ai-runner-v4/lib/provider-router.mjs` |
| A | `extensions/ai-runner-v4/lib/runtime-paths.mjs` |
| M | `extensions/ai-runner-v4/lib/sanitize.mjs` |
| M | `extensions/ai-runner-v4/lib/sdk-input-snapshot.mjs` |
| M | `extensions/ai-runner-v4/lib/tool-profiles.mjs` |
| M | `extensions/ai-runner-v4/lib/tool-trace.mjs` |
| M | `extensions/ai-runner-v4/package-lock.json` |
| M | `extensions/ai-runner-v4/package.json` |
| M | `extensions/ai-runner-v4/spikes/cli/prompt.mjs` |
| M | `extensions/ai-runner-v4/spikes/lib/gateway-diagnostics.mjs` |
| D | `extensions/ai-runner-v4/spikes/lib/mcp-tool-filter-proxy.mjs` |
| M | `extensions/ai-runner-v4/spikes/lib/p0-common.mjs` |
| M | `extensions/ai-runner-v4/spikes/lib/paths.mjs` |
| M | `extensions/ai-runner-v4/spikes/lib/poc-gateway.mjs` |
| M | `extensions/ai-runner-v4/spikes/lib/sandbox-direct.mjs` |
| D | `extensions/ai-runner-v4/spikes/lib/tool-profiles.mjs` |
| M | `extensions/ai-runner-v4/spikes/tests/run-p0-ai.mjs` |
| M | `extensions/ai-runner-v4/spikes/tests/run-p0-free.mjs` |
| A | `extensions/ai-runner-v4/tests/claude-fixture.mjs` |
| A | `extensions/ai-runner-v4/tests/claude-provider.test.mjs` |
| A | `extensions/ai-runner-v4/tests/codex-runtime-regression.test.mjs` |
| M | `extensions/setup-v2.ps1` |
| A | `extensions/setup/install-common.ps1` |
| M | `packaging/README-V4.md` |
| A | `packaging/ai-runtime-manifest.json` |
| M | `packaging/build-v4.ps1` |
| A | `packaging/dual-runtime.test.mjs` |
| M | `packaging/release-hygiene.test.mjs` |
| M | `packaging/setup-v4.ps1` |
| M | `packaging/stage-v4-source.mjs` |
| M | `packaging/stage-v4.mjs` |
| M | `packaging/test-v4.ps1` |
| A | `packaging/validate-ai-runtimes.mjs` |

`A`: added; `M`: modified; `D`: removed; `R`: moved with the recorded similarity. Production implementations moved out of PoC are retained in `lib/`. No PoC regression tests were removed.
