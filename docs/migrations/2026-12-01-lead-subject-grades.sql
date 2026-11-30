-- ============================================================================
-- Migration: Per-subject predicted grades
-- Database:  u111637957_gv_crm (Hostinger phpMyAdmin)
-- Verified against LIVE schema on 2026-12-01 immediately before writing this.
--
-- WHY: "Subjects" (a lead_custom_fields row, field_key='subjects') has always
-- been a single free-text string (e.g. "Physics, chemistry, biology") with no
-- way to grade a student per-subject — only one overall "Predicted Grade"
-- custom field exists. The Owner/Principal Insights dashboards need real
-- subject-wise academic performance, so each subject in that free-text list
-- gets its own gradeable row here. Rows are synced from the free-text field
-- (comma-split) whenever it's saved (see syncLeadSubjectsFromText,
-- src/lib/modules/crm/actions/leadSubjectGrades.js) — a subject removed from
-- the text later is soft-deactivated (is_active=0), never hard-deleted, so
-- grade history survives a typo-fix.
-- ============================================================================

CREATE TABLE lead_subject_grades (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_id INT UNSIGNED NOT NULL,
  lead_id INT UNSIGNED NOT NULL,
  subject_name VARCHAR(100) NOT NULL,
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  predicted_grade VARCHAR(40) NULL,
  previous_year_percentage VARCHAR(20) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  updated_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_lead_subject (lead_id, subject_name),
  KEY idx_company_lead (company_id, lead_id),
  CONSTRAINT fk_lsg_lead FOREIGN KEY (lead_id) REFERENCES leads(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================================
-- EXISTING DATA AFFECTED: none — brand new table, zero rows until a lead's
-- "subjects" field is next saved (lazy backfill on first read, see
-- listLeadSubjectGrades) or a counsellor opens the new Subject Grades panel.
--
-- ROLLBACK SQL:
-- DROP TABLE lead_subject_grades;
--
-- VERIFICATION SQL:
-- SHOW TABLES LIKE 'lead_subject_grades';
-- SHOW CREATE TABLE lead_subject_grades;
-- ============================================================================
