-- Additive D1 indexes for LinSuMi Dashboard, AI Logs and expired-job cleanup.
-- Apply explicitly to staging first; deploy source alone does not run migrations.
-- These indexes do not change job content, retention, or billing.
CREATE INDEX IF NOT EXISTS idx_ai_jobs_global_created
  ON ai_jobs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_jobs_terminal_finished
  ON ai_jobs(finished_at ASC)
  WHERE status IN ('completed','failed','cancelled','needs_review')
    AND finished_at IS NOT NULL;
