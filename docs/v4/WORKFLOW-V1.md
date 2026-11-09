# LinSuMi V4 — User Workflows V1

Implemented on branch `v4` (2026-11-01).

## UX

- Settings → Workflow → Tạo mới, name, command slug, freeform multi-step description, enabled.
- Each user sees only workflows owned by that user.
- Chat starts with `@slug` and optional user parameters, e.g. `@kiem-tra-zalo nickname=AAA`.
- Typing `@` at the start of the composer lists enabled workflows; selection fills the command without sending.
- Admin sees **Workflow System Prompt** under Settings → Workflow; it can be edited/versioned.

## Runtime

- Cloudflare resolves the invocation using the authenticated user's ID, and captures workflow description and admin prompt versions in `ai_jobs.workflow_snapshot`.
- Original typed prompt remains in `ai_jobs.prompt` and Chat history.
- On signed PC Agent claim, Cloudflare composes task guidance from the immutable snapshot. No separate Step Engine, no new Agent protocol or local PC update.
- The mandatory failure-stop instruction cannot override tool permissions or security policies. Codex evaluates intermediate results best-effort; this is **not** a guarantee of independent verification of arbitrary user steps.
- Editing/deleting a Workflow does not change a previously accepted Job.
- Normal Chat without a leading `@slug` has the existing execution path.
- System prompts here are task guidance in the existing Codex SDK prompt, **not** a privileged system-role message.

## Production database migration (required before deploying the new Worker)

Use **Cloudflare Dashboard → D1 → production DB → Console**.
Run the complete content of `cloud-monitor/migration-workflows.sql` once after existing V4 AI jobs and model migrations. This creates:

- `ai_workflows`
- `ai_workflow_admin_policy`
- `ai_jobs.workflow_snapshot`

Do not rerun the `ALTER TABLE ai_jobs ADD COLUMN workflow_snapshot` statement once the column exists.

No Workflow-specific API secrets are required.

## API

- `GET /api/ai/workflows` — owner list
- `POST /api/ai/workflows` — owner create
- `PUT /api/ai/workflows/:id` — owner edit, requires latest `version`
- `DELETE /api/ai/workflows/:id` — owner soft-delete
- `GET /api/admin/workflow-prompt` — admin prompt
- `PUT /api/admin/workflow-prompt` — admin prompt edit

Every mutation requires the signed-in user's same-origin session and Worker Origin validation.

## Validation

- `node --test cloud-monitor/test/workflows.test.mjs` covers ownership, input validation, prompt changes, job snapshot, and deletion.
- `node cloud-monitor/test/ui-v4-browser-e2e.mjs` covers iPhone SE 375px editor and @-mention with the mock backend.
- `V4 AI Model Routing Regression` covers Cloudflare-to-PC model/job lifecycle with workflow schema.
- The older chat-history WebSocket mock test `ai-websocket.test.mjs` has an unrelated pending promise issue; not touched here.

## Chat PC permission propagation

The React composer snapshots its per-tab `remoteToolsEnabled` value before file uploads and sends it as `desktopBrowserEnabled` in the `POST /api/ai/jobs` payload. The Worker persists the resulting `tool_profile` (`remote_enabled_v1` or `remote_disabled_v1`) for that immutable Job and converts it back to `remoteToolsEnabled` when the signed PC Agent claims the Job. A missing policy fails closed to OFF. Normal Chat and `@workflow` share this contract.
