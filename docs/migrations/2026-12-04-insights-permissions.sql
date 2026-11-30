-- ============================================================================
-- Migration: Permissions for the Owner/Principal Insights dashboard
-- Database:  u111637957_gv_crm (Hostinger phpMyAdmin)
-- Verified against LIVE schema on 2026-12-01 immediately before writing this.
--
-- WHY: the new /workspace/reports/insights page and the new /workspace/
-- workshops data-entry pages need their own permission slugs — nothing like
-- "reports.insights.view" or "workshops.manage" existed before. Backfilled
-- onto the 6 EXISTING schools' roles by anchoring off a permission each role
-- already holds (same technique as 2026-08-31-lead-calling.sql), so the
-- INSERT...SELECT needs no hardcoded role ids: reports.insights.view goes
-- wherever leads.delete is already granted (Principal + Career Counselling
-- Chair only, never a plain counsellor); workshops.manage goes wherever
-- leads.followups.manage is already granted (every school role, since every
-- counsellor runs workshops too). Schools provisioned AFTER this migration
-- get both automatically via src/lib/platform/actions/provisioning.js's
-- chairPerms/counsellorPerms arrays (updated in the same commit as this
-- file) — this migration only covers companies that already existed.
-- ============================================================================

INSERT INTO permissions (name, slug, module, module_slug, status) VALUES
  ('View Project UDAAN Insights', 'reports.insights.view', 'reports', 'crm', 'active'),
  ('Manage Workshops', 'workshops.manage', 'workshops', 'crm', 'active');

INSERT INTO role_permissions (role_id, permission_id)
SELECT rp.role_id, (SELECT id FROM permissions WHERE slug = 'reports.insights.view')
FROM role_permissions rp
JOIN permissions p ON p.id = rp.permission_id AND p.slug = 'leads.delete';

INSERT INTO role_permissions (role_id, permission_id)
SELECT rp.role_id, (SELECT id FROM permissions WHERE slug = 'workshops.manage')
FROM role_permissions rp
JOIN permissions p ON p.id = rp.permission_id AND p.slug = 'leads.followups.manage';

-- ============================================================================
-- EXISTING DATA AFFECTED: adds 2 new permissions rows, and one role_permissions
-- row per existing (role, new-permission) pair described above. No existing
-- row changed or removed.
--
-- ROLLBACK SQL:
-- DELETE rp FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE p.slug IN ('reports.insights.view','workshops.manage');
-- DELETE FROM permissions WHERE slug IN ('reports.insights.view','workshops.manage');
--
-- VERIFICATION SQL:
-- SELECT * FROM permissions WHERE slug IN ('reports.insights.view','workshops.manage');
-- SELECT r.company_id, r.name, p.slug FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id WHERE p.slug IN ('reports.insights.view','workshops.manage') ORDER BY r.company_id;
-- ============================================================================
