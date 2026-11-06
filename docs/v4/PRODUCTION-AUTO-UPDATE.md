# LinSuMi — Windows production unattended updates

## Install and trust model

- The Windows EXE is installed once with Administrator confirmation (UAC). Future application updates are intended to run unattended.
- On protected `Program Files` installs, **only** the existing `LinSuMiCore` Windows service (LocalService) owns update application. Interactive PC Agent does not modify installation code.
- The installer gives LocalService scoped Modify access to its own LinSuMi installation, plus creates `%ProgramData%\LinSuMi\MaintenanceLocks\<install-id>` and `%ProgramData%\LinSuMi\Updater\<install-id>` for cross-process state.
- AI jobs and the updater coordinate through the same maintenance lock. Updates are deferred while a job holds it; a successful update restarts the Core and, when idle, the Agent. Crash-loop restarts back off to 60 seconds.
- **Do not grant Users/Everyone Modify over `Program Files` or run the interactive AI Agent as SYSTEM/Administrator.**

## One-time production setup (release administrator)

1. Generate a fresh Ed25519 keypair **outside** the repository and PC installers. Keep the private key in GitHub Actions secret `LINSUMI_STABLE_RELEASE_SIGNING_PRIVATE_PEM`; never add it to Git or the installed app.
2. Add the corresponding *public-only* JWK to `extensions/ai-runner-v4/runtime/trusted-release-keys.json` on the next signed EXE, with a distinct production ID, `channels: ["stable"]`. Do not include the staging/test key in `stable`.
3. Configure Cloudflare Worker secret `RELEASE_TRUSTED_PUBLIC_JWKS` containing the same ID/public JWK, plus `MONITOR_RELEASE_ADMIN_KEY`. Verify both channels reject the wrong signer.
4. Set GitHub Actions variable `LINSUMI_STABLE_SIGNING_KEY_ID` to that ID, and configure R2 credentials with access to `linsumi-downloads` (EXE and immutable signed update ZIP); the AI user-file bucket `linsumi-files` remains separate with its 3-day retention. Configure GitHub Actions secret `MONITOR_RELEASE_ADMIN_KEY` to match the Worker.
5. After validating release and rollback on a disposable PC, enable GitHub Actions variables `LINSUMI_SIGNED_UPDATE_ENABLED=true` and `LINSUMI_R2_PUBLISH_ENABLED=true`. The signing/publishing pipeline intentionally stays disabled until this setup is complete.

## Product release workflow

- Merge tested `develop` into `product`. The workflow first classifies the Git diff: FE/Worker-only changes rely on the separate Cloudflare deploy and **skip** the Windows installer/OTA job. PC/shared-runtime changes build a complete EXE/portable ZIP for new installations.
- For OTA, the workflow fetches immutable staged-file SHA-256 inventories from private R2 and hashes the current Windows stage. Missing legacy inventories for **full** releases (4.0.20/4.0.21) are reconstructed once from the old immutable ZIP, checking its R2 SHA-256 metadata. Subsequent versions keep inventories in `updates/inventories/stable/<version>.json`.
- For supported installed base versions, only added/changed runtime files and the explicit deletion list are packaged as **delta patch** ZIPs. Each patch gets a unique signed release manifest with its `rolloutPolicy.baseVersion` inside the existing signed schema. Signed base placement intentionally remains compatible with 4.0.20 clients. Patches are uploaded under immutable `linsumi-downloads/updates/stable/<releaseId>.zip`. No complete runtime OTA ZIP is uploaded.
- Production Worker must first expose `x-linsumi-delta-protocol: signed-base-v1` on the authenticated `GET /api/admin/releases` response. The build fails closed before publishing patches if the Cloudflare deployment has not yet caught up. Rerun the same product workflow after the Worker deploy is complete.
- The signing job signs and publishes each version-specific patch through `/api/admin/releases/publish` only after every R2 upload is hash-verified. The Monitor selects a patch only for its exact signed base version. Supported PC versions without a valid inventory must not receive an invented delta; they can take an earlier compatible release or be manually repaired with the full EXE.
- Both initial installation and manual EXE upgrade now restart `LinSuMiCore` once configuration/provisioning succeeds, so a healthy *old* Gateway process cannot retain stale OTA code. Installation refuses restart if the maintenance lock is held; do not install during an active AI job. Successfully committed OTA updates already restart the Core via the existing WinSW recovery path.
- Production update artifacts are served from `GET /updates/<releaseId>.zip` via the Worker and private R2, not from user-upload objects.
- The PC checks signed rollout state every 15 minutes (if Core started and connected). The update is applied only after signature/hash verification, staged with transaction journal, followed by Doctor and either commit or rollback.

## Validation and caveats

- Offline regression tests include signature downgrade rejection, ZIP path traversal/CRC limits, job/update maintenance gate, interrupted update recovery, rollback, Agent restart and EXE packaging.
- A clean Windows VM test must verify installer ACLs, LocalService signed delta update from different base versions, Agent startup without `EPERM`, installer Core restart, a running-job update deferral, post-update health and rollback.
- An already installed older EXE that crashes before connecting **cannot bootstrap these changes through its own updater**. It must be repaired once with the new EXE.
- GitHub Actions output is not automatically a production release until the signing key, trust configuration, R2 permissions, Worker routes and release rollout are configured.
