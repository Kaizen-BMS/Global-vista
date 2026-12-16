-- leads.stage was VARCHAR(50) NOT NULL DEFAULT 'New Lead' — true NULL
-- was never actually storable (silently coerced to '' under this DB's
-- non-strict sql_mode). Allow real NULL so "Not Started" (no Counselling
-- stage assigned yet) is an unambiguous, distinct value instead of an
-- empty string that every string check has to special-case.
ALTER TABLE leads MODIFY COLUMN stage VARCHAR(50) NULL DEFAULT NULL;

-- Every school's Counselling stage data so far came from test/demo
-- workshop sessions ("testing", "Test", "test 3", "Training Workshop"),
-- not real school usage. Resets every student back to "Not Started"
-- (stage = NULL) for a clean slate — going forward, a student only
-- enters "Introductory" once a school genuinely creates/invites them to
-- a real Introductory Workshop (see getWorkshopSessionDetail /
-- saveWorkshopAttendance in workshopAttendance.js).
UPDATE leads l
JOIN companies c ON c.id = l.company_id
SET l.stage = NULL, l.stage_completed_at = NULL
WHERE c.parent_company_id IS NOT NULL AND l.is_deleted = 0;
