-- Introductory Workshops had attendance/resources/capture but no way to
-- mark the whole thing as finished (unlike Micro-Group/Individual
-- sessions, which already have a status + completed_at lifecycle).
ALTER TABLE workshop_sessions ADD COLUMN completed_at TIMESTAMP NULL AFTER notes;
