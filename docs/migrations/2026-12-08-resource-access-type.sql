-- Resources split into two kinds: "printable" (meant to be printed and
-- handed to the student/parent) and "view_only" (reference material to
-- discuss on-screen) -- lets a counselling session's resource picker
-- offer only the kind that actually fits what that step is for, instead
-- of the same undifferentiated file list for both steps.
ALTER TABLE resource_files
  ADD COLUMN access_type ENUM('printable','view_only') NOT NULL DEFAULT 'view_only' AFTER file_type;
