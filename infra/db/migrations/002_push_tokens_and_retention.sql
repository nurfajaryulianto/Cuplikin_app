-- Cuplikin App - Push Tokens & Retention Reminder Tracking (Fase 4)
CREATE TABLE IF NOT EXISTS push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expo_push_token TEXT NOT NULL,
  device_id TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, device_id)
);

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS retention_notified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_push_tokens_user_id ON push_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_retention_reminder
  ON projects(expires_at)
  WHERE retention_notified_at IS NULL;
