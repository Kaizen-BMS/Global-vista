-- Micro-Group creation, the 3-step session procedure (Micro-Group &
-- Individual), and camera-verified session media. Built as one migration
-- since counselling_session_media.session_id genuinely depends on
-- counselling_sessions existing, and counselling_sessions.group_id depends
-- on counselling_groups existing — these three are one coherent feature,
-- not independently useful halves.

CREATE TABLE counselling_groups (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT(10) UNSIGNED NOT NULL,
  theme ENUM('medical','non_medical','commerce','arts') NOT NULL,
  sequence_number INT(10) UNSIGNED NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT(10) UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_company_theme (company_id, theme)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE TABLE counselling_group_members (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id INT(10) UNSIGNED NOT NULL,
  lead_id INT(10) UNSIGNED NOT NULL,
  added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_group_lead (group_id, lead_id),
  CONSTRAINT fk_group_members_group FOREIGN KEY (group_id) REFERENCES counselling_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE TABLE counselling_sessions (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT(10) UNSIGNED NOT NULL,
  session_type ENUM('micro_group','individual') NOT NULL,
  group_id INT(10) UNSIGNED NULL,
  lead_id INT(10) UNSIGNED NULL,
  counsellor_id INT(10) UNSIGNED NOT NULL,
  status ENUM('in_progress','completed') NOT NULL DEFAULT 'in_progress',
  step1_resource_file_id INT(10) UNSIGNED NULL,
  step1_notes TEXT NULL,
  step2_resource_file_id INT(10) UNSIGNED NULL,
  step2_notes TEXT NULL,
  step3_notes TEXT NULL,
  ai_comparison_json LONGTEXT NULL,
  ai_comparison_generated_at TIMESTAMP NULL,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  created_by INT(10) UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_company (company_id),
  KEY idx_group (group_id),
  KEY idx_lead (lead_id),
  CONSTRAINT fk_sessions_group FOREIGN KEY (group_id) REFERENCES counselling_groups(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE TABLE counselling_session_media (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT(10) UNSIGNED NOT NULL,
  session_id INT(10) UNSIGNED NOT NULL,
  lead_id INT(10) UNSIGNED NOT NULL,
  media_type ENUM('photo','video') NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  -- Set once, by this row's own INSERT (DEFAULT CURRENT_TIMESTAMP) — the
  -- server's own clock at the moment the upload actually arrived. No
  -- client-supplied timestamp column exists here on purpose: the counsellor's
  -- device clock is never trusted for "proof this session happened now."
  captured_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  share_token VARCHAR(16) NOT NULL,
  created_by INT(10) UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_share_token (share_token),
  KEY idx_session (session_id),
  KEY idx_lead (lead_id),
  CONSTRAINT fk_media_session FOREIGN KEY (session_id) REFERENCES counselling_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
