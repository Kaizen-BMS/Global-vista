-- Adds a second round of group workshops ("Group Workshop 2") as its own
-- Counselling feature, reusing every Micro-Group mechanism as-is
-- (session running, camera capture, career-choice-gated advance) — only
-- group creation/candidate-picking needs to know which of the two
-- rounds a group belongs to. Existing groups are all round 1.
ALTER TABLE counselling_groups ADD COLUMN stage_name VARCHAR(100) NOT NULL DEFAULT 'Micro Group Workshop' AFTER theme;
UPDATE counselling_groups SET stage_name = 'Micro Group Workshop' WHERE stage_name = '' OR stage_name IS NULL;
