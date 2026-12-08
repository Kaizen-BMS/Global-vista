-- Per-student attendance for a counselling session (Micro-Group: one row
-- per group member; Individual: one row for the session's own student).
-- Seeded as attended=1 when the session starts (the common case), toggled
-- off by the counsellor for anyone who didn't actually show up.
CREATE TABLE counselling_session_attendance (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id INT(10) UNSIGNED NOT NULL,
  lead_id INT(10) UNSIGNED NOT NULL,
  attended TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_session_lead (session_id, lead_id),
  KEY idx_session (session_id),
  CONSTRAINT fk_attendance_session FOREIGN KEY (session_id) REFERENCES counselling_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
