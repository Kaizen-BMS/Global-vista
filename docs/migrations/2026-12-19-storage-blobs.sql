-- Lets StorageService store file bytes directly in the app's own MySQL
-- database (STORAGE_DRIVER=db) instead of the host's local disk, which
-- Hostinger wipes on every redeploy. max_allowed_packet confirmed at 1GB
-- on this server, well above any single photo/video capture.
CREATE TABLE IF NOT EXISTS storage_blobs (
  storage_key VARCHAR(500) NOT NULL PRIMARY KEY,
  content LONGBLOB NOT NULL,
  mime_type VARCHAR(100) NULL,
  size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
