# LinSuMi V4 Windows package

V4 reuses the existing V2 installer source, Gateway, MCP aggregator, GUI Agent and Monitor. It adds the signed PC Agent, Local Runner and pinned `@openai/codex-sdk`/Windows CLI runtime 0.164.0. The ZIP contains no project API keys, device credentials, profiles or runtime data.

## Build and free acceptance test on Windows x64

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File packaging/build-v4.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File packaging/test-v4.ps1
```

The acceptance script checks the ZIP digest and private-path exclusions (including `runtime/bundled/python-win64` and `extensions/ai-runner-v4/runtime/**`), extracts to a new folder under `packaging/v4-acceptance`, validates the bundled CLI, runs V4 setup in mock mode without base provisioning, runs Capability Doctor `--check`, checks single-instance startup and child recovery, then disables V4 with the uninstall script. It does not modify `D:\mcp` or call OpenAI.

Setup writes `runtime/linsumi-version.json` and enables the PC Agent update loop (Admin-signed releases via Monitor; user does not run manual upgrades).

`build-v4.ps1` first runs `build-python-bundle.mjs` (download embeddable CPython 3.12.7 + offline wheels into `packaging/artifacts/python-win64`, gitignored). The staged ZIP includes that bundle under `runtime/bundled/python-win64`. End-user setup creates an isolated venv under `{installRoot}/runtime/library-runtime` without using global Python.

`build-v4.ps1 -BuildExe` compiles `MCP-Setup-V4.iss` when Inno Setup 6 is installed. The normal setup requires dedicated staging Monitor and provisioner URLs. It selects a separate V4 Core service and startup shortcut. Full setup, Windows login/reboot, staging migration and live Codex need separate acceptance before release.

`uninstall-v4.ps1` disables the V4 supervisor and preserves V2/user data. `-Rollback` restores the previous V4 config; `-Full` additionally removes the V4-owned Windows service and shortcuts after checking their paths. No path under `D:\mcp` is accepted.
