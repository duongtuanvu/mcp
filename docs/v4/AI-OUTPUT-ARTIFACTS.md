# LinSuMi AI Output Files — 72-hour private R2 delivery

Codex, Claude or Pi jobs save finished deliverables in their dedicated
workspace/outputs/jobId directory. The PC Agent only reads that directory,
never Documents, Downloads, input attachments or unrelated PC paths.

PC Agent signs each binary upload and sends it over HTTPS. The Worker verifies
device identity, session, completed job, checksum, format and quotas before
storing the bytes in the existing private AI_UPLOADS R2 bucket under outputs/.

Routes:
- POST /api/ai/agent/jobs/:jobId/artifacts — signed Agent upload
- GET /api/ai/jobs/:jobId/artifacts — owner metadata
- GET /api/ai/artifacts/:artifactId/download — private owner download

A Pi Excel job that completed model execution but cannot be independently
reconciled remains `needs_review` with `EXCEL_VERIFY_UNKNOWN`. Its dedicated
.xlsx output may be uploaded using an explicitly signed `provisional: true`
flag only after local workbook structure validation. The Worker additionally
checks `ai_runtime='pi'`, the exact review error, job ownership and lease,
and never changes the job to `completed`. Chat labels these downloads
“Chưa xác minh số liệu”. Hard verification FAIL, cancelled and failed jobs
cannot use this path. A finished eligible older Pi job is retried once from
local output while it is still within the same 72-hour retention window,
without rerunning the model.

Limits: 5 files, 20 MiB each, 50 MiB per Job.
File types: xlsx, docx, pptx, pdf, csv, txt, md, json, png, jpg, webp, gif.
The Job's completed timestamp starts an immutable 72-hour TTL, so a delayed
upload cannot extend retention. Listings/downloads stop
immediately at expiry; scheduled cleanup physically removes R2 objects and
metadata (hourly artifact cron deletes within approximately one hour of expiry).

From the cloud-monitor directory, the production migration command is:

    npx wrangler d1 execute linsumi-monitor-v2-db --remote --config wrangler.release.toml --file migration-ai-artifacts.sql

Apply migration-ai-artifacts.sql to the Cloud Monitor D1 BEFORE deploying
the new Worker. Then deploy Worker and update the PC Agent. No separate Files
screen or Files menu is added. Chat displays owner-scoped output download cards.

Unit tests and static build checks use fake R2 and mock Agent. No real AI API,
production Cloudflare write or real Windows EXE test is performed.
