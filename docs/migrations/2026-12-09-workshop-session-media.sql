-- Camera-verified proof for Introductory Workshops, same rationale as
-- counselling_session_media (the counsellor's screen is occupied running
-- a presentation in another window, so there's no manual way to prove the
-- session happened) — but NOT fanned out per-attendee like counselling
-- sessions are: a workshop's roster can be the whole school, so one row
-- per capture is enough, no per-student shareable link needed here.
CREATE TABLE workshop_session_media (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT(10) UNSIGNED NOT NULL,
  workshop_session_id INT(10) UNSIGNED NOT NULL,
  media_type ENUM('photo','video') NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  captured_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by INT(10) UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_workshop_session (workshop_session_id),
  CONSTRAINT fk_workshop_media_session FOREIGN KEY (workshop_session_id) REFERENCES workshop_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
