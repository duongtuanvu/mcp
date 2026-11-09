# LinSuMi — user-approved Windows delta updates

## Install and trust model

- The Windows EXE is installed once with Administrator confirmation (UAC). Later **OTA installs require a deliberate click in Monitor**; only version detection is automatic.
- On protected `Program Files` installs, **only** the existing `LinSuMiCore` Windows service (LocalService) owns update application. Interactive PC Agent does not modify installation code.
- The installer gives LocalService scoped Modify access to its own LinSuMi installation, plus creates `%ProgramData%\LinSuMi\MaintenanceLocks\<install-id>` and `%ProgramData%\LinSuMi\Updater\<install-id>` for cross-process state.
- AI jobs and the updater coordinate through the same maintenance lock. Cloudflare D1 additionally holds an atomic per-device manual-update gate, preventing new jobs between approval and post-restart verification. The user cannot approve while jobs are active. Crash-loop restarts back off to 60 seconds.
- **Do not grant Users/Everyone Modify over `Program Files` or run the interactive AI Agent as SYSTEM/Administrator.**

## One-time production setup (release administrator)

1. Generate a fresh Ed25519 keypair **outside** the repository and PC installers. Keep the private key in GitHub Actions secret `LINSUMI_STABLE_RELEASE_SIGNING_PRIVATE_PEM`; never add it to Git or the installed app.
2. Add the corresponding *public-only* JWK to `extensions/ai-runner-v4/runtime/trusted-release-keys.json` on the next signed EXE, with a distinct production ID, `channels: ["stable"]`. Do not include the staging/test key in `stable`.
3. Configure Cloudflare Worker secret `RELEASE_TRUSTED_PUBLIC_JWKS` containing the same ID/public JWK, plus `MONITOR_RELEASE_ADMIN_KEY`. Verify both channels reject the wrong signer.
4. Set GitHub Actions variable `LINSUMI_STABLE_SIGNING_KEY_ID` to that ID, and configure R2 credentials with access to `linsumi-downloads` (EXE and immutable signed update ZIP); the AI user-file bucket `linsumi-files` remains separate with its 3-day retention. Configure GitHub Actions secret `MONITOR_RELEASE_ADMIN_KEY` to match the Worker.
5. After validating release and rollback on a disposable PC, enable GitHub Actions variables `LINSUMI_SIGNED_UPDATE_ENABLED=true` and `LINSUMI_R2_PUBLISH_ENABLED=true`. The signing/publishing pipeline intentionally stays disabled until this setup is complete.

## Required production migration (do this first)

Before publishing the new Cloud Monitor Worker or merging to `product`, run the additive D1 SQL file `cloud-monitor/migration-manual-ota.sql` against the **production Monitor D1 database** (not the old V2 or provisioner D1). This table contains the owner-approved OTA request and the D1 triggers preventing any new AI job while installation is approved/in progress. Test on staging before applying it in production.

Deploy the Worker containing `/api/devices/:deviceId/update`, manual-only authorization for `/api/ai/agent/update/check`, and authenticated `/api/ai/agent/update/outcome`. Verify the authenticated admin release list advertises `signed-base-manual-v1`. The product release pipeline refuses to publish delta OTA artifacts until this protocol is present. **Never deploy the changed Worker before the database migration**, because missing tables would disrupt the existing signed updater's checks.

The Monitor banner is nonmodal, works on 375 px mobile and desktop, and only shows updates for the currently selected, owned PC. A running or approval-pending AI job disables the Update action. On click, the backend's SQLite triggers atomically arbitrate new job submission versus approval; frontend disabled buttons are only hints, not security.

## Product release workflow

- Merge tested `develop` into `product`. The workflow first classifies the Git diff: FE/Worker-only changes rely on the separate Cloudflare deploy and **skip** the Windows installer/OTA job. PC/shared-runtime changes build a complete EXE/portable ZIP for new installations.
- For OTA, the workflow fetches immutable staged-file SHA-256 inventories from private R2 and hashes the current Windows stage. Missing legacy inventories for **full** releases (4.0.20/4.0.21) are reconstructed once from the old immutable ZIP, checking its R2 SHA-256 metadata. Subsequent versions keep inventories in `updates/inventories/stable/<version>.json`.
- For supported installed base versions, only added/changed runtime files and the explicit deletion list are packaged as **delta patch** ZIPs. Each patch gets a unique signed release manifest with its `rolloutPolicy.baseVersion` inside the existing signed schema. Signed base placement intentionally remains compatible with 4.0.20 clients. Patches are uploaded under immutable `linsumi-downloads/updates/stable/<releaseId>.zip`. No complete runtime OTA ZIP is uploaded.
- Production Worker must first expose `x-linsumi-delta-protocol: signed-base-manual-v1` on the authenticated `GET /api/admin/releases` response. The build fails closed before publishing patches if the Cloudflare deployment has not yet caught up. Rerun the same product workflow after the Worker deploy is complete.
- The signing job signs and publishes each version-specific patch through `/api/admin/releases/publish` only after every R2 upload is hash-verified. The Monitor selects a patch only for its exact signed base version. Supported PC versions without a valid inventory must not receive an invented delta; they can take an earlier compatible release or be manually repaired with the full EXE.
- Both initial installation and manual EXE upgrade now restart `LinSuMiCore` once configuration/provisioning succeeds, so a healthy *old* Gateway process cannot retain stale OTA code. Installation refuses restart if the maintenance lock is held; do not install during an active AI job. Successfully committed OTA updates already restart the Core via the existing WinSW recovery path.
- Production update artifacts are served from `GET /updates/<releaseId>.zip` via the Worker and private R2, not from user-upload objects.
- Current resumable updater writes a per-release `.zip.part` in the existing scoped ProgramData updater directory. If the connection breaks, it retries with a single `Range: bytes=<size>-` request and validates `206 Content-Range` before appending. The Worker reads the matching byte range from the same immutable release object in private R2. If an older Worker ignores the range, the updater safely restarts a full download.
- Download policy: 20-second connection timeout, 60-second no-data timeout, 5 retries with bounded backoff, **30-minute total deadline** including retries. Progress snapshots are coalesced and reported to Monitor without blocking file streaming. Partial data is never activated; final size and SHA-256 must match the signed manifest.
- **Bootstrap limitation:** the download code that runs is the code on the **currently installed** PC. Machines still on pre-resume versions (for example 4.0.30) retain their previous 120-second whole-transfer deadline until they have successfully installed a release containing the new downloader. If a large signed patch repeatedly times out on those machines, distribute a small trusted bridge release or repair once with the complete installer. Do not bypass signed release, base-version matching, Doctor or rollback safeguards.
- The new Core checks Cloud once per minute; even the older 4.0.20 Core must receive `updateAvailable:false` unless the owner explicitly approved a release in Monitor. The approved release is applied only after signature/hash verification, staged with transaction journal, followed by Doctor and either commit or rollback. Existing 4.0.20 clients may take up to 15 minutes to pick up an approval because their poll interval cannot be changed remotely before an upgrade.
- The signed update-check from the **restarted** Core reporting the target version closes a successful manual request. The Core reports a failed OTA with a signed outcome, releasing the D1 job gate. An expired request is treated as failed, allowing the owner to retry.

## Validation and caveats

- Offline regression tests include signature downgrade rejection, ZIP path traversal/CRC limits, job/update maintenance gate, interrupted update recovery, rollback, Agent restart and EXE packaging.
- A clean Windows VM test must verify installer ACLs, LocalService signed delta update from different base versions, Agent startup without `EPERM`, installer Core restart, a running-job update deferral, post-update health and rollback.
- An already installed older EXE that crashes before connecting **cannot bootstrap these changes through its own updater**. It must be repaired once with the new EXE.
- GitHub Actions output is not automatically a production release until the signing key, trust configuration, R2 permissions, Worker routes and release rollout are configured.
