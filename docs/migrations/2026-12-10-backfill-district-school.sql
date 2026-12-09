-- District/School Name were added as per-student custom fields, but since
-- one company = exactly one physical school, every ALREADY-filled value
-- for a given company matches exactly one canonical answer (confirmed by
-- querying distinct existing values per company before writing this).
-- Most students never got a value at all (added after they were created,
-- never backfilled) — that's the "why does this never come prefilled"
-- report. This fills in only the missing/empty ones, per real company;
-- company 33 is the demo/test school and is skipped on purpose.

-- Company 28 — Ferozepur, Shahzada Sant Singh
INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 28, l.id, 23, 'Ferozpur' FROM leads l WHERE l.company_id = 28 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 28, l.id, 24, 'PSEB Adarsh SSS. Shahzada Sant Singh' FROM leads l WHERE l.company_id = 28 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

-- Company 29 — Muktsar Sahib, Kot Bhai
INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 29, l.id, 29, 'Shri Muktsar Sahib' FROM leads l WHERE l.company_id = 29 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 29, l.id, 30, 'PSEB Adarsh SSS. Kot Bhai' FROM leads l WHERE l.company_id = 29 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

-- Company 30 — Bathinda, Nandgarh
INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 30, l.id, 35, 'Bathinda' FROM leads l WHERE l.company_id = 30 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 30, l.id, 36, 'PSEB Adarsh SSS. Nandgarh' FROM leads l WHERE l.company_id = 30 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

-- Company 31 — Amritsar, Dhardeo Buttar
INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 31, l.id, 41, 'Amritsar' FROM leads l WHERE l.company_id = 31 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 31, l.id, 42, 'PSEB Adarsh SSS. Dhardeo Buttar' FROM leads l WHERE l.company_id = 31 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

-- Company 32 — SBS Nagar, Khatkar Kalan
INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 32, l.id, 47, 'SBS Nagar' FROM leads l WHERE l.company_id = 32 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);

INSERT INTO lead_custom_field_values (company_id, lead_id, custom_field_id, value)
SELECT 32, l.id, 48, 'PSEB Adarsh SSS. Khatkar Kalan' FROM leads l WHERE l.company_id = 32 AND l.is_deleted = 0
ON DUPLICATE KEY UPDATE value = IF(value = '' OR value IS NULL, VALUES(value), value);
