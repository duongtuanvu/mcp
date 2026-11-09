# LinSuMi — Windows release packaging (development)

**End users install the official Windows EXE** built from `MCP-Setup-V4.iss`.
The app displayed to users is **LinSuMi**. The internal V4 directory name,
AppId and build artifact filename are kept stable for installation/upgrades.
Installer behavior is not reimplemented by the cleanup.

## EXE build path

1. Build the embedded Python/offline libraries and skill manifest.
2. Stage the validated Windows runtime with `stage-v4.mjs`.
3. Create the ZIP plus SHA256 (internal package/acceptance artifact).
4. When `-BuildExe` is passed, invoke Inno Setup 6 to create the user EXE.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File packaging/build-v4.ps1 -BuildExe
```

The EXE unpacks the staged files and runs `packaging/setup-v4.ps1`.
That script calls `extensions/setup/install-common.ps1` for the existing Core,
GUI Agent, device registration and Monitor enrollment flow. The legacy
`extensions/setup-v2.ps1` remains a compatibility entrypoint to the same code.
Signed PC Agent, SDK, CLI, Browser/Desktop bridge, skills, update and security
capabilities must all remain in the package.

The release tree excludes obsolete root setup launchers, Linux scripts, PoC CLI
experiments, development probes, and old documentation. Production runtime modules are under `lib/`; `spikes/` stays in source only.
The build stages the complete locked Windows x64 dependency closure of Codex SDK
and Claude Agent SDK, including both native binaries and SDK peers/chunks.
The EXE carries `README.md` based on `USER-GUIDE.md`, not this
development document.

## Validation

```powershell
node --test packaging/release-hygiene.test.mjs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File packaging/test-v4.ps1
```

`test-v4.ps1` validates the ZIP contents, embedded Codex runtime, skill
libraries, safe extraction, offline mock setup, Capability Doctor, and recovery
of the supervised PC Agent. It does **not** replace a real clean-Windows EXE
installation/UAC/enrollment test.

**No changes** to Core Service name, install directory, AppId, upgrade state,
D1/Cloudflare routing, or the user's saved credentials are authorized as part
of the repository cleanup. See `../docs/v4/` for internal architecture and
migration documents.

Static validation: `node --test packaging/release-hygiene.test.mjs packaging/dual-runtime.test.mjs`.
`node packaging/validate-ai-runtimes.mjs .` checks the real installed Windows dependency
closure without executing an AI CLI. See [dual runtime report](../docs/v4/DUAL-RUNTIME-IMPLEMENTATION.md).
