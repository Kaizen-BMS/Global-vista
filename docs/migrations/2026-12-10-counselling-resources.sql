-- Resources Drive: a single shared folder/file tree owned by Global Vista
-- Educators (company_id = GVE's own id), read by every school. Schools
-- never get their own tree — there is exactly one, GVE stocks it, every
-- school reads the same material. workshop_type lets the UI filter to
-- "what's relevant for this kind of session" without separate trees.

CREATE TABLE resource_folders (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id INT(10) UNSIGNED NOT NULL,
  parent_folder_id INT(10) UNSIGNED NULL,
  name VARCHAR(150) NOT NULL,
  workshop_type ENUM('introductory','micro_group','individual','general') NULL,
  display_order INT(10) UNSIGNED NOT NULL DEFAULT 0,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT(10) UNSIGNED NULL,
  updated_by INT(10) UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_company (company_id),
  KEY idx_parent (parent_folder_id),
  CONSTRAINT fk_resource_folders_parent FOREIGN KEY (parent_folder_id) REFERENCES resource_folders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE TABLE resource_files (
  id INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  folder_id INT(10) UNSIGNED NOT NULL,
  company_id INT(10) UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  file_type ENUM('pdf','ppt','audio','video','image','other') NOT NULL,
  file_size INT(10) UNSIGNED NOT NULL,
  step_tag VARCHAR(100) NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT(10) UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_folder (folder_id),
  KEY idx_company (company_id),
  CONSTRAINT fk_resource_files_folder FOREIGN KEY (folder_id) REFERENCES resource_folders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
