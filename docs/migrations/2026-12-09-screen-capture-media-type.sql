-- Adds a third media_type value for the new automatic screen-capture
-- feature (a snapshot of the presentation window, like a meeting
-- recording would) alongside the existing camera photo/video capture.
ALTER TABLE counselling_session_media MODIFY media_type ENUM('photo','video','screen') NOT NULL;
ALTER TABLE workshop_session_media MODIFY media_type ENUM('photo','video','screen') NOT NULL;
