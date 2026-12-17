-- Cuplikin App - Dukungan Analisis Link YouTube Resmi via Gemini API
ALTER TABLE projects
  DROP CONSTRAINT IF EXISTS projects_source_type_check;

ALTER TABLE projects
  ADD CONSTRAINT projects_source_type_check
  CHECK (source_type IN ('upload', 'drive', 'youtube_analysis'));
