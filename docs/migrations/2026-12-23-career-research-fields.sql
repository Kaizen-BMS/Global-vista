-- Two things this migration does, both for the UDAAN AI Career Research
-- generator (Individual Counselling):
--
-- 1. Company 33 (the demo school) was created before career_choice_1/2/3,
--    preferred_study_location, and final_outcome existed in the standard
--    new-school seed list (src/lib/platform/actions/provisioning.js), so
--    it never got them — backfilled here from company 28's own field
--    definitions (same labels/options/display_order).
--
-- 2. A brand-new field, predicted_percentage, is added for every existing
--    school (28-33) — a plain percentage figure distinct from the
--    existing predicted_grade band-select, specifically for the AI form's
--    "Predicted Class XII marks" input. Future schools get this
--    automatically via provisioning.js; this backfills the ones that
--    already exist.

INSERT INTO lead_custom_fields
  (company_id, section, field_key, label, help_text, placeholder, default_value, field_type, options_json,
   show_on_lead_form, show_on_lead_detail, show_on_query_form, is_required_on_lead_form, is_required_on_query_form,
   display_order, status, created_by, updated_by)
SELECT 33, f.section, f.field_key, f.label, f.help_text, f.placeholder, f.default_value, f.field_type, f.options_json,
       f.show_on_lead_form, f.show_on_lead_detail, f.show_on_query_form, f.is_required_on_lead_form, f.is_required_on_query_form,
       f.display_order, f.status, f.created_by, f.updated_by
FROM lead_custom_fields f
WHERE f.company_id = 28 AND f.is_deleted = 0
  AND f.field_key IN ('career_choice_1', 'career_choice_2', 'career_choice_3', 'preferred_study_location', 'final_outcome')
  AND NOT EXISTS (
    SELECT 1 FROM lead_custom_fields f2 WHERE f2.company_id = 33 AND f2.field_key = f.field_key AND f2.is_deleted = 0
  );

INSERT INTO lead_custom_fields
  (company_id, section, field_key, label, field_type, options_json,
   show_on_lead_form, show_on_lead_detail, show_on_query_form, is_required_on_lead_form, is_required_on_query_form,
   display_order, status, created_by, updated_by)
SELECT c.id, 'Student Information', 'predicted_percentage', 'Predicted Class XII Marks (%)', 'text', NULL,
       1, 1, 0, 0, 0, 10, 'active', NULL, NULL
FROM companies c
WHERE c.id IN (28, 29, 30, 31, 32, 33)
  AND NOT EXISTS (
    SELECT 1 FROM lead_custom_fields f WHERE f.company_id = c.id AND f.field_key = 'predicted_percentage' AND f.is_deleted = 0
  );
