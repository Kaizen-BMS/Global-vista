-- Backfills leads.stage from real historical counselling/workshop
-- activity for every lead whose stage is currently BEHIND what already
-- happened (e.g. stuck at NULL "Not Started" despite attended workshops
-- or completed Micro Group / Group Workshop 2 sessions on record). This
-- never moves a lead backward — only forward, to match the furthest
-- stage its own history already proves it reached. Run in ascending
-- order so a lead with history at multiple levels lands on the highest
-- one it actually qualifies for.

-- Level 1: on any workshop roster at all -> at least Introductory
UPDATE leads l
SET l.stage = 'Introductory', l.stage_completed_at = NULL
WHERE l.stage IS NULL AND l.is_deleted = 0
AND EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id);

-- Level 2: actually attended that workshop -> Micro Group Workshop
UPDATE leads l
SET l.stage = 'Micro Group Workshop', l.stage_completed_at = NULL
WHERE (l.stage IS NULL OR l.stage = 'Introductory') AND l.is_deleted = 0
AND EXISTS (SELECT 1 FROM workshop_attendance wa WHERE wa.lead_id = l.id AND wa.student_attended = 1);

-- Level 3: member of a COMPLETED Micro Group Workshop session -> Group Workshop 2
UPDATE leads l
SET l.stage = 'Group Workshop 2', l.stage_completed_at = NULL
WHERE (l.stage IS NULL OR l.stage IN ('Introductory','Micro Group Workshop')) AND l.is_deleted = 0
AND EXISTS (
  SELECT 1 FROM counselling_group_members cgm
  JOIN counselling_groups cg ON cg.id = cgm.group_id AND cg.stage_name = 'Micro Group Workshop'
  JOIN counselling_sessions cs ON cs.group_id = cg.id AND cs.status = 'completed'
  WHERE cgm.lead_id = l.id
);

-- Level 4: member of a COMPLETED Group Workshop 2 session, or already has
-- an Individual Counselling session on record -> 1 to 1 Counselling
UPDATE leads l
SET l.stage = '1 to 1 Counselling', l.stage_completed_at = NULL
WHERE (l.stage IS NULL OR l.stage IN ('Introductory','Micro Group Workshop','Group Workshop 2')) AND l.is_deleted = 0
AND (
  EXISTS (
    SELECT 1 FROM counselling_group_members cgm
    JOIN counselling_groups cg ON cg.id = cgm.group_id AND cg.stage_name = 'Group Workshop 2'
    JOIN counselling_sessions cs ON cs.group_id = cg.id AND cs.status = 'completed'
    WHERE cgm.lead_id = l.id
  )
  OR EXISTS (SELECT 1 FROM counselling_sessions cs2 WHERE cs2.lead_id = l.id AND cs2.session_type = 'individual')
);
