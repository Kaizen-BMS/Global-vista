-- Tracks which Resources files a counsellor actually opened/used during a
-- session, for the new "pick multiple resources, open them in their own
-- windows" step — session_kind distinguishes a counselling_sessions row
-- from a workshop_sessions row (Introductory Workshop) since both now use
-- this same step, and they're two separate tables.
CREATE TABLE session_resource_usage (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT(10) UNSIGNED NOT NULL,
  session_kind ENUM('counselling','workshop') NOT NULL,
  session_id INT(10) UNSIGNED NOT NULL,
  resource_file_id INT(10) UNSIGNED NOT NULL,
  opened_by INT(10) UNSIGNED NULL,
  opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_session_resource (session_kind, session_id, resource_file_id),
  KEY idx_session (session_kind, session_id),
  CONSTRAINT fk_sru_resource FOREIGN KEY (resource_file_id) REFERENCES resource_files(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
