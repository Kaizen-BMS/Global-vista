-- Adds the student "career choices" + "preferred study location" custom
-- fields to the 5 existing schools (new schools get these automatically
-- via provisioning.js going forward). No new table/column — these are
-- plain lead_custom_fields rows, same as every other Student Information
-- field (stream, district, predicted_grade, ...).
--
-- display_order continues after the existing 11 fields (0-10), so these
-- land at the end of the Student Information section without disturbing
-- the existing fields' order.

INSERT INTO lead_custom_fields
  (company_id, section, field_key, label, field_type, options_json,
   show_on_lead_form, show_on_lead_detail, show_on_query_form, is_required_on_lead_form, is_required_on_query_form,
   display_order, status, created_by, updated_by)
SELECT c.id, 'Student Information', f.field_key, f.label, f.field_type, f.options_json,
       1, 1, 0, 0, 0, f.display_order, 'active', NULL, NULL
FROM companies c
CROSS JOIN (
  SELECT 'career_choice_1' AS field_key, 'Career Choice 1' AS label, 'text' AS field_type, NULL AS options_json, 11 AS display_order
  UNION ALL SELECT 'career_choice_2', 'Career Choice 2', 'text', NULL, 12
  UNION ALL SELECT 'career_choice_3', 'Career Choice 3', 'text', NULL, 13
  UNION ALL SELECT 'preferred_study_location', 'Preferred Study Location', 'select',
    '["Within District","Within Punjab","Outside Punjab (within India)","Abroad"]', 14
) f
WHERE c.id IN (28, 29, 30, 31, 32)
  AND NOT EXISTS (
    SELECT 1 FROM lead_custom_fields lcf WHERE lcf.company_id = c.id AND lcf.field_key = f.field_key
  );
