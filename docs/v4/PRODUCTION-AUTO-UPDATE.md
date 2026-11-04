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

- Merge tested `develop` into `product`; the existing installer workflow builds the EXE and ZIP, with a monotonic `4.0.<github.run_number>` application version.
- The optional update step generates a **full** update ZIP compatible with `readUpdateArchive` and an unsigned manifest. The upload job writes the ZIP to immutable `linsumi-downloads/updates/stable/<releaseId>.zip` and checks checksum after upload.
- The signing job only then signs the manifest with the private key and publishes it through `/api/admin/releases/publish` to the Monitor. Never sign or publish if upload verification fails.
- Production update artifacts are served from `GET /updates/<releaseId>.zip` via the Worker and private R2, not from user-upload objects.
- The PC checks signed rollout state every 15 minutes (if Core started and connected). The update is applied only after signature/hash verification, staged with transaction journal, followed by Doctor and either commit or rollback.

## Validation and caveats

- Offline regression tests include signature downgrade rejection, ZIP path traversal/CRC limits, job/update maintenance gate, interrupted update recovery, rollback, Agent restart and EXE packaging.
- A clean Windows VM test must verify installer ACLs, LocalService signed update, Agent startup without `EPERM`, a running-job update deferral, post-update health and rollback.
- An already installed older EXE that crashes before connecting **cannot bootstrap these changes through its own updater**. It must be repaired once with the new EXE.
- GitHub Actions output is not automatically a production release until the signing key, trust configuration, R2 permissions, Worker routes and release rollout are configured.
