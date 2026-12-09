-- Session date/time already comes from the server's own clock
-- (started_at's DEFAULT CURRENT_TIMESTAMP) — this adds the counsellor's
-- device location, fetched automatically from the browser's geolocation
-- API when a session/workshop is created, never typed in by hand.
ALTER TABLE counselling_sessions ADD COLUMN location_lat DECIMAL(10,7) NULL AFTER started_at;
ALTER TABLE counselling_sessions ADD COLUMN location_lng DECIMAL(10,7) NULL AFTER location_lat;
ALTER TABLE workshop_sessions ADD COLUMN location_lat DECIMAL(10,7) NULL AFTER scheduled_at;
ALTER TABLE workshop_sessions ADD COLUMN location_lng DECIMAL(10,7) NULL AFTER location_lat;
