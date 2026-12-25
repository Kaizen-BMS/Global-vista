-- The AI Career Comparison (generated during Individual/1-to-1 Counselling)
-- is now also rendered to a PDF and stored via StorageService, same as
-- ai_comparison_json/ai_share_token already live on this row. Storing the
-- key here (not a public URL) matches the lead_documents/employee_documents
-- convention: a real download URL is only ever minted on demand, signed,
-- short-lived.
ALTER TABLE counselling_sessions
  ADD COLUMN ai_comparison_pdf_key VARCHAR(500) NULL AFTER ai_share_token;
