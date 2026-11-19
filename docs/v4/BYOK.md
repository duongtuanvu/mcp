# LinSuMi BYOK (member-owned API keys)

## Deployment order (mandatory)

1. Back up Monitor D1. **Never** run this SQL on the provisioning database.
2. Apply `cloud-monitor/migration-ai-byok.sql` to the **Monitor D1** (adds encrypted per-member keys, selection and immutable job snapshots).
3. Generate a cryptographically secure 32-byte random secret; store its **64-character lowercase hex representation** in the **Cloud Monitor Worker's** secret binding `LINSUMI_BYOK_MASTER_KEY`. Never check it into git, put it in a file sent to users, or share it with the Agent. Retain the secret through Worker deployments.
4. Deploy the new Monitor Worker and React frontend. **Do not enable BYOK yet** until a compatible PC Agent is installed.
5. Build and roll out the updated PC Agent/EXE. Old Agents reject BYOK claims (fail visibly with `byok_agent_upgrade_required`) rather than use the app's credential.
6. Run `cd cloud-monitor && npm run test:byok`, regression tests and a real PC smoke test (OpenAI/Claude/Gemini as supported). Verify on a test member with **zero app credits**.
7. Confirm member ON/OFF, encrypted D1 storage, ten-model filtering, no cross-account access, no credit ledger row for BYOK, and normal credit charging for app mode. Only then promote to product.

## Credential handling

- BYOK is **OFF by default**. Admin model catalog and app credit behavior remain unchanged.
- Keys are encrypted with **AES-256-GCM** using a fresh random 96-bit IV and additional authenticated data (user ID, provider and key version). Database stores ciphertext, IV and version, not plaintext.
- A key is never returned to the browser after saving. Browser only sees whether each provider is configured and its capped model list.
- Cloud job stores immutable `api_source`, `ai_provider`, `ai_model`, `ai_runtime` and `byok_key_version`. **No key** is stored in job rows or local job JSON.
- PC Agent obtains plaintext over HTTPS **only** through the device-signed, session-verified `byok-key` request with a valid, current execution lease and matching job owner/device. Key is passed in memory to that job's SDK context, never put on WebSocket, in a prompt or global process environment.
- Replacing/deleting a key invalidates outstanding BYOK executions that have not fetched their credential. They fail visibly; they **never** fall back to the app's key.
- BYOK jobs bypass the minimum app-credit check, pricing requirement and credit ledger/settlement. Token usage reporting remains intact. Existing app-paid jobs remain unchanged.
- Prior job sessions are resumed only if provider, model, runtime, source **and key version** match.
- Provider model listing is capped at ten **compatible** entries. OpenAI's model `created` and Anthropic's `created_at` sort by reported date. Gemini does not expose reliable model creation dates in its list API, so version ordering is an approximation; do not advertise exact release dates for Gemini.

## Operational safeguards and risks

- **Never** rotate or lose `LINSUMI_BYOK_MASTER_KEY` without a separately designed migration/rotation procedure. Existing ciphertext becomes unreadable, and BYOK must fail closed.
- A provider's models API proves the key can list the returned models, not that every SDK/runtime can execute every listed model. Model/runtime errors must remain visible and **must not retry using app credentials**.
- Cloudflare Worker does not persist plaintext keys in caches, R2, logs or WS events. Restrict DB exports, diagnostics and secret-binding permissions accordingly.
- A Worker/code deploy before D1 migration breaks job queries using the new columns. Perform migration first; verify the environment binding and tests before activating.
- Replacing a key while an Agent job is already running does not interrupt its in-memory SDK context; new claims use the new version. Queued jobs on the previous version fail.
- Network outages during key fetch do **not** imply the app should pay. The job fails with `BYOK_CREDENTIAL_UNAVAILABLE`.
- No automatic supervisor/service changes or local source changes are part of BYOK.
