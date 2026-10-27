-- Apply to staging databases that already ran migration-ai-jobs.sql before V4 stabilization.
-- Do not apply to a fresh database after the revised base migration.
ALTER TABLE ai_jobs ADD COLUMN resume_requested INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_job_events ADD COLUMN source_seq INTEGER;
ALTER TABLE ai_job_approvals ADD COLUMN used_at INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_job_events_source ON ai_job_events(job_id, source_seq) WHERE source_seq IS NOT NULL;
