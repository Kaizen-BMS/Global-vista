-- ============================================================================
-- Migration: Project milestones (Project UDAAN)
-- Database:  u111637957_gv_crm (Hostinger phpMyAdmin)
-- Verified against LIVE schema on 2026-12-01 immediately before writing this.
--
-- WHY: the Owner dashboard needs "school-wise progress against agreed
-- activities, deliverables and timelines" and the Principal dashboard needs
-- "progress against agreed Project UDAAN milestones" — no milestone/
-- deliverable concept existed anywhere in this schema before this. GVE
-- (Owner) authors a milestone once and it's instantiated as one row per
-- school (same "apply to all schools at once" pattern as pipeline-stage
-- renames — see renamePipelineStageForAllSchools, companySwitch.js);
-- template_key ties those per-school rows together so the Owner can still
-- edit/retitle "the same milestone" everywhere later even after a school's
-- own Principal has changed that row's status. A school can also add its own
-- ad hoc milestone (template_key NULL) with no Owner involvement.
-- ============================================================================

CREATE TABLE project_milestones (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_id INT UNSIGNED NOT NULL,
  template_key VARCHAR(64) NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  due_date DATE NULL,
  status ENUM('Pending','In Progress','Completed','Delayed') NOT NULL DEFAULT 'Pending',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NOT NULL,
  updated_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_company (company_id, is_deleted),
  KEY idx_template (template_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================================
-- EXISTING DATA AFFECTED: none — brand new, empty table.
--
-- ROLLBACK SQL:
-- DROP TABLE project_milestones;
--
-- VERIFICATION SQL:
-- SHOW TABLES LIKE 'project_milestones';
-- ============================================================================
