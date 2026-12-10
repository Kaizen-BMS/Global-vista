-- Micro-Group sessions get a two-phase close: "Exit the session" ends the
-- live capture/attendance/resources phase without marking the session
-- complete; "Complete the session" is only allowed once every present
-- student has filled their 3 career choices AND been moved to their next
-- pipeline stage during THIS session. capture_ended_at records the first
-- phase; stage_moved_at (per attendee, per session) records the second.
ALTER TABLE counselling_sessions ADD COLUMN capture_ended_at TIMESTAMP NULL AFTER completed_at;
ALTER TABLE counselling_session_attendance ADD COLUMN stage_moved_at TIMESTAMP NULL AFTER attended;
