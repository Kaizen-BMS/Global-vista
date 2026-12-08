-- Adds the "Final Outcome (Post-12th)" student custom field (Phase 6) to
-- the 5 existing schools — which option a student actually joined after
-- 12th results, filled in by the counsellor once results are out. A
-- controlled vocabulary (select, not free text) so the statistics
-- dashboard can bucket it reliably without parsing free text.

INSERT INTO lead_custom_fields
  (company_id, section, field_key, label, field_type, options_json,
   show_on_lead_form, show_on_lead_detail, show_on_query_form, is_required_on_lead_form, is_required_on_query_form,
   display_order, status, created_by, updated_by)
SELECT c.id, 'Student Information', 'final_outcome', 'Final Outcome (Post-12th)', 'select',
       '["Joined Higher Education","Did Not Join","Result Pending"]',
       1, 1, 0, 0, 0, 15, 'active', NULL, NULL
FROM companies c
WHERE c.id IN (28, 29, 30, 31, 32)
  AND NOT EXISTS (
    SELECT 1 FROM lead_custom_fields lcf WHERE lcf.company_id = c.id AND lcf.field_key = 'final_outcome'
  );
