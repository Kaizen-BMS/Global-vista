-- A shareable, token-only link for a session's generated AI Career
-- Comparison (Phase 5), same pattern as counselling_session_media's own
-- share_token — minted once, on first generation, never a permanent key.
ALTER TABLE counselling_sessions
  ADD COLUMN ai_share_token VARCHAR(16) NULL UNIQUE AFTER ai_comparison_generated_at;
