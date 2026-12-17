-- Cuplikin App - Skema Awal Database (Fase 0)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  device_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS user_ai_credentials (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'gemini',
  encrypted_key TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,
  device_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS styles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  config JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  niche TEXT NOT NULL,
  handles JSONB NOT NULL DEFAULT '{}'::jsonb,
  brand_kit JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_style_id UUID REFERENCES styles(id) ON DELETE SET NULL,
  default_hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES account_profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('upload', 'drive')),
  source_uri TEXT,
  proxy_uri TEXT,
  duration_sec NUMERIC(10, 2),
  language TEXT NOT NULL DEFAULT 'id-ID',
  status TEXT NOT NULL DEFAULT 'uploading',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '48 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transcripts (
  project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  words JSONB NOT NULL DEFAULT '[]'::jsonb,
  full_text TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS moments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  start_sec NUMERIC(10, 2) NOT NULL,
  end_sec NUMERIC(10, 2) NOT NULL,
  headline TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  viral_score INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  selected BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_sec > start_sec)
);

CREATE TABLE IF NOT EXISTS clips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moment_id UUID NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
  style_id UUID REFERENCES styles(id) ON DELETE SET NULL,
  framing TEXT NOT NULL DEFAULT 'blur',
  status TEXT NOT NULL DEFAULT 'queued',
  output_uri TEXT,
  duration_sec NUMERIC(10, 2),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '48 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  raw_file_uri TEXT NOT NULL,
  rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  check_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  text_version TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  error_code TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_expires_at ON projects(expires_at);
CREATE INDEX IF NOT EXISTS idx_moments_project_id ON moments(project_id);
CREATE INDEX IF NOT EXISTS idx_clips_moment_id ON clips(moment_id);
CREATE INDEX IF NOT EXISTS idx_clips_expires_at ON clips(expires_at);
CREATE INDEX IF NOT EXISTS idx_jobs_project_status ON jobs(project_id, status);

-- Seed 3 preset gaya bawaan (user_id NULL)
INSERT INTO styles (id, user_id, name, config)
VALUES
  (
    '00000000-0000-0000-0000-000000000001',
    NULL,
    'Karaoke Emas',
    '{"subtitleStyle":"karaoke_2_line","fontFamily":"Inter","fontSize":44,"primaryColor":"#FFFFFF","highlightColor":"#FACC15","backgroundColor":"#111827","subtitlePosition":"bottom","headlineMode":"intro_4s","emojiEnabled":false,"profanityFilterEnabled":false}'::jsonb
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    NULL,
    'Satu Kata Besar',
    '{"subtitleStyle":"big_word","fontFamily":"Montserrat","fontSize":64,"primaryColor":"#FFFFFF","highlightColor":"#38BDF8","backgroundColor":"#0B0F17","subtitlePosition":"middle","headlineMode":"intro_4s","emojiEnabled":true,"profanityFilterEnabled":false}'::jsonb
  ),
  (
    '00000000-0000-0000-0000-000000000003',
    NULL,
    'Kotak Sorot',
    '{"subtitleStyle":"box_highlight","fontFamily":"Plus Jakarta Sans","fontSize":40,"primaryColor":"#111827","highlightColor":"#22C55E","backgroundColor":"#FFFFFF","subtitlePosition":"bottom","headlineMode":"full_clip","emojiEnabled":false,"profanityFilterEnabled":false}'::jsonb
  )
ON CONFLICT (id) DO NOTHING;
