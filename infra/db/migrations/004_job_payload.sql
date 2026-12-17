-- Cuplikin App - Simpan Payload Job agar Retry Mempertahankan Parameter Asli
ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}'::jsonb;
