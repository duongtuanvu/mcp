# LinSuMi V4 — AI Model Management: Cloudflare D1 migration

**Run SQL on Cloud Monitor D1 only, NOT the provisioning D1.**

## Deployment order

1. Back up Cloud Monitor D1 and check that earlier migrations (users, ai_jobs, monitor_devices) exist.
2. In Cloudflare Dashboard → D1 → Monitor database → Console, paste the COMPLETE content of [migration-ai-model-management.sql](../../cloud-monitor/migration-ai-model-management.sql) and execute ONCE. ALTER TABLE makes this migration non-rerunnable.
3. Run the admin role SQL below using the correct existing username, BEFORE deploying the new Worker.
4. Optionally configure Worker secrets OPENAI_MODELS_API_KEY, ANTHROPIC_MODELS_API_KEY and GEMINI_MODELS_API_KEY for official catalog discovery. Never expose these secrets to the frontend.
5. Deploy updated Cloud Monitor Worker and React frontend, then deploy the updated PC Agent. Old agents without modelPolicyV1 are rejected rather than running mismatched models.
6. Admin: Settings → Tùy chỉnh AI → Admin Dashboard. Sync from official APIs and choose ONE global default. Initial gpt-5.6-terra is a legacy seed; replace with a verified OpenAI model.
7. Send a new job and inspect ai_jobs.ai_provider and ai_jobs.ai_model.

## Admin promotion SQL (run on Cloudflare D1 Console)

```sql
SELECT id,username,role FROM users ORDER BY username;
UPDATE users SET role='admin',updated_at=unixepoch() WHERE username='YOUR_ADMIN_USERNAME';
SELECT id,username,role FROM users WHERE username='YOUR_ADMIN_USERNAME';
```

Replace YOUR_ADMIN_USERNAME with the actual account. User creation defaults to member.

## Migration verification SQL

```sql
PRAGMA table_info(users);
PRAGMA table_info(ai_jobs);
SELECT id,label,enabled,last_sync_at FROM ai_providers ORDER BY id;
SELECT singleton,provider,model FROM ai_global_default;
SELECT provider,model,enabled,verified_at FROM ai_models ORDER BY provider,model LIMIT 100;
SELECT username,role FROM users ORDER BY username;
SELECT id,owner_user_id,ai_provider,ai_model FROM ai_jobs ORDER BY created_at DESC LIMIT 10;
```

## Execution policy

Only OpenAI models execute through Codex SDK. Claude/Gemini model selection is saved, but execution is rejected as provider_runtime_unavailable until future runtimes are implemented. Admin-disabled models fail closed. No silent fallback. Production migration or deployment is NOT performed by these repository changes.
