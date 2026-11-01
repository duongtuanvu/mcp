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
That script intentionally calls the **existing** `extensions/setup-v2.ps1`
for Windows Core, GUI Agent, device registration and automatic Monitor account
enrollment. These modules remain runtime dependencies despite historical names.
Signed PC Agent, SDK, CLI, Browser/Desktop bridge, skills, update and security
capabilities must all remain in the package.

The release tree excludes obsolete root setup launchers, Linux scripts, PoC CLI
experiments, development probes, and old documentation. The five imported
`spikes/lib/` modules required by `codex-provider.mjs` are retained and checked
by the build. The EXE carries `README.md` based on `USER-GUIDE.md`, not this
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
