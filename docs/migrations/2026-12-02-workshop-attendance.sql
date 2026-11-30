-- ============================================================================
-- Migration: Workshop attendance (student + parent)
-- Database:  u111637957_gv_crm (Hostinger phpMyAdmin)
-- Verified against LIVE schema on 2026-12-01 immediately before writing this.
--
-- WHY: the client's Owner/Principal dashboards need "student and parent
-- attendance at group counselling workshops, as recorded by counsellors" —
-- no attendance concept of any kind existed anywhere in this schema before
-- this (leads.stage_completed_at is a single per-student flag for the
-- CURRENT pipeline stage as a whole, not a per-occurrence roll call, and has
-- no parent-attendance concept at all). workshop_sessions is one occurrence
-- of a group workshop (a counsellor creates it, optionally tied to a
-- lead_pipeline_stages name); workshop_attendance is one row per invited
-- student per session, with independent student/parent attendance flags.
-- Single-company only — GVE never creates these, it only reads aggregated
-- rollups across schools.
-- ============================================================================

CREATE TABLE workshop_sessions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_id INT UNSIGNED NOT NULL,
  title VARCHAR(150) NOT NULL,
  stage_name VARCHAR(100) NULL,
  scheduled_at DATETIME NOT NULL,
  notes TEXT NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NOT NULL,
  updated_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_company_scheduled (company_id, scheduled_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE workshop_attendance (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_id INT UNSIGNED NOT NULL,
  workshop_session_id INT UNSIGNED NOT NULL,
  lead_id INT UNSIGNED NOT NULL,
  student_attended TINYINT(1) NOT NULL DEFAULT 0,
  parent_attended TINYINT(1) NOT NULL DEFAULT 0,
  recorded_by INT UNSIGNED NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_session_lead (workshop_session_id, lead_id),
  KEY idx_company_lead (company_id, lead_id),
  CONSTRAINT fk_wa_session FOREIGN KEY (workshop_session_id) REFERENCES workshop_sessions(id),
  CONSTRAINT fk_wa_lead FOREIGN KEY (lead_id) REFERENCES leads(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================================
-- EXISTING DATA AFFECTED: none — both brand new, empty tables.
--
-- ROLLBACK SQL:
-- DROP TABLE workshop_attendance;
-- DROP TABLE workshop_sessions;
--
-- VERIFICATION SQL:
-- SHOW TABLES LIKE 'workshop_%';
-- ============================================================================
