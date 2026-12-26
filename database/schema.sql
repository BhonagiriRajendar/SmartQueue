-- ============================================================================
-- SmartQueue Hospital Queue Management System
-- Database Schema: MySQL 8.0+
-- Storage Engine: InnoDB
-- Character Set: utf8mb4 / utf8mb4_unicode_ci
-- ============================================================================

-- Bootstrap only. This file never drops an existing database or table.
CREATE DATABASE IF NOT EXISTS smartqueue CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE smartqueue;

-- Disable foreign key checks during table setup
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. users table (staff accounts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','receptionist','doctor') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_devices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id INT UNSIGNED NOT NULL,
  channel ENUM('web_push','fcm','sms') NOT NULL,
  endpoint_or_token TEXT NOT NULL,
  p256dh VARCHAR(255) NULL,
  auth VARCHAR(255) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE ON UPDATE CASCADE,
  UNIQUE KEY uq_notification_device (patient_id, channel, endpoint_or_token(180)),
  INDEX idx_notification_device_active (patient_id, channel, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS patient_language_preferences (
  patient_id INT UNSIGNED NOT NULL PRIMARY KEY,
  locale VARCHAR(10) NOT NULL DEFAULT 'en',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_preferences (
  patient_id INT UNSIGNED NOT NULL PRIMARY KEY,
  in_app BOOLEAN NOT NULL DEFAULT TRUE,
  web_push BOOLEAN NOT NULL DEFAULT FALSE,
  fcm BOOLEAN NOT NULL DEFAULT FALSE,
  sms BOOLEAN NOT NULL DEFAULT FALSE,
  phone_number VARCHAR(15) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS presence_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL,
  old_status VARCHAR(30) NULL,
  new_status VARCHAR(30) NOT NULL,
  changed_by INT UNSIGNED NULL,
  reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON UPDATE CASCADE,
  INDEX idx_presence_token_time (token_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS no_show_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL,
  action ENUM('SKIPPED','ABSENT','RECALLED','CANCELLED','RESTORED') NOT NULL,
  reason TEXT NULL,
  changed_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON UPDATE CASCADE,
  INDEX idx_no_show_token_time (token_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doctor_availability_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT UNSIGNED NOT NULL,
  old_status VARCHAR(30) NULL,
  new_status VARCHAR(30) NOT NULL,
  reason TEXT NULL,
  changed_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON UPDATE CASCADE,
  INDEX idx_availability_doctor_time (doctor_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doctor_schedules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT UNSIGNED NOT NULL,
  weekday TINYINT UNSIGNED NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE ON UPDATE CASCADE,
  UNIQUE KEY uq_doctor_schedule (doctor_id, weekday, start_time, end_time),
  INDEX idx_schedule_lookup (doctor_id, weekday, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doctor_reassignments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL,
  from_doctor_id INT UNSIGNED NOT NULL,
  to_doctor_id INT UNSIGNED NOT NULL,
  reason TEXT NOT NULL,
  approved_by INT UNSIGNED NOT NULL,
  patient_notified_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (from_doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE,
  FOREIGN KEY (to_doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON UPDATE CASCADE,
  INDEX idx_reassignment_token (token_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS queue_audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL,
  action VARCHAR(50) NOT NULL,
  old_status VARCHAR(30) NULL,
  new_status VARCHAR(30) NULL,
  changed_by INT UNSIGNED NOT NULL,
  reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON UPDATE CASCADE,
  INDEX idx_queue_audit_token (token_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Refresh sessions (opaque token hashes allow logout and rotation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  jti CHAR(36) NOT NULL UNIQUE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_refresh_user_active (user_id, revoked_at, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. patients table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS patients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  age TINYINT UNSIGNED NOT NULL,
  gender ENUM('male','female','other') NOT NULL,
  contact_number VARCHAR(15) NOT NULL,
  address TEXT NULL,
  created_by INT UNSIGNED NOT NULL COMMENT 'receptionist user id',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON UPDATE CASCADE,
  INDEX idx_patients_contact (contact_number),
  INDEX idx_patients_name (full_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. departments table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS departments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. doctors table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS doctors (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL UNIQUE COMMENT 'linked staff account',
  specialization VARCHAR(100) NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  availability_status ENUM('AVAILABLE','BUSY','ON_BREAK','UNAVAILABLE') NOT NULL DEFAULT 'AVAILABLE',
  availability_reason VARCHAR(255) NULL,
  availability_updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  queue_paused BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  INDEX idx_doctors_availability (availability_status, is_available)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. doctor_departments (many-to-many)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS doctor_departments (
  doctor_id INT UNSIGNED NOT NULL,
  department_id INT UNSIGNED NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (doctor_id, department_id),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. queue_settings (per doctor)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS queue_settings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT UNSIGNED NOT NULL UNIQUE,
  fallback_duration_minutes TINYINT UNSIGNED NOT NULL DEFAULT 10,
  daily_reset BOOLEAN NOT NULL DEFAULT TRUE,
  max_tokens_per_day SMALLINT UNSIGNED NOT NULL DEFAULT 50,
  recall_wait_minutes TINYINT UNSIGNED NOT NULL DEFAULT 5 COMMENT 'Minutes to wait before auto-skip recalled patient',
  grace_period_minutes TINYINT UNSIGNED NOT NULL DEFAULT 5,
  max_recall_count TINYINT UNSIGNED NOT NULL DEFAULT 2,
  mandatory_check_in BOOLEAN NOT NULL DEFAULT TRUE,
  priority_fairness_interval TINYINT UNSIGNED NOT NULL DEFAULT 4,
  priority_escalation_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. queue_tokens (core table)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS queue_tokens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_number SMALLINT UNSIGNED NOT NULL,
  qr_secret CHAR(64) NOT NULL UNIQUE COMMENT 'Opaque random hex, never contains PII',
  patient_id INT UNSIGNED NOT NULL,
  doctor_id INT UNSIGNED NOT NULL,
  department_id INT UNSIGNED NOT NULL,
  status ENUM('WAITING','APPROACHING','CALLED','IN_CONSULTATION','COMPLETED','SKIPPED','CANCELLED') NOT NULL DEFAULT 'WAITING',
  presence_status ENUM('NOT_CHECKED_IN','PRESENT','CALLED','IN_CONSULTATION','ABSENT','COMPLETED') NOT NULL DEFAULT 'NOT_CHECKED_IN',
  presence_updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checked_in_at DATETIME NULL,
  absent_at DATETIME NULL,
  recall_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  no_show_reason TEXT NULL,
  priority TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0=Normal, 1=Priority (senior/pregnant/disability)',
  priority_category VARCHAR(50) NULL COMMENT 'senior_citizen|pregnant|disability|other',
  token_date DATE NOT NULL,
  queue_order_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approaching_notified_at DATETIME NULL,
  called_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_token_doctor_date (doctor_id, token_number, token_date),
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON UPDATE CASCADE,
  INDEX idx_tokens_doctor_date (doctor_id, token_date),
  INDEX idx_tokens_qr (qr_secret),
  INDEX idx_tokens_status (status),
  INDEX idx_tokens_patient (patient_id),
  INDEX idx_tokens_presence (presence_status, presence_updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. token_sequences (for race-safe token number generation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS token_sequences (
  doctor_id INT UNSIGNED NOT NULL,
  token_date DATE NOT NULL,
  next_number SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (doctor_id, token_date),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. consultations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS consultations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL UNIQUE,
  doctor_id INT UNSIGNED NOT NULL,
  started_at DATETIME NOT NULL,
  ended_at DATETIME NULL,
  duration_seconds INT UNSIGNED NULL COMMENT 'Computed on completion',
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON UPDATE CASCADE,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE,
  INDEX idx_consult_doctor_date (doctor_id, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL,
  type ENUM('registered','joined','approaching','called','missed','skipped','recalled',
    'completed','doctor_unavailable','reassigned','presence','delayed','general') NOT NULL,
  channel ENUM('in_app','web_push','fcm','sms') NOT NULL DEFAULT 'in_app',
  delivery_status ENUM('queued','sending','delivered','failed','disabled') NOT NULL DEFAULT 'queued',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_error VARCHAR(255) NULL,
  dedupe_key VARCHAR(150) NULL,
  locale VARCHAR(10) NOT NULL DEFAULT 'en',
  delivered_at DATETIME NULL,
  next_retry_at DATETIME NULL,
  read_at DATETIME NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  push_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_notif_token (token_id),
  UNIQUE KEY uq_notification_dedupe (token_id, type, dedupe_key),
  INDEX idx_notification_retry (delivery_status, next_retry_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 11. priority_audit_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS priority_audit_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id INT UNSIGNED NOT NULL,
  changed_by INT UNSIGNED NOT NULL COMMENT 'staff user id',
  old_priority TINYINT UNSIGNED NOT NULL,
  new_priority TINYINT UNSIGNED NOT NULL,
  old_category VARCHAR(50) NULL,
  new_category VARCHAR(50) NULL,
  reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (token_id) REFERENCES queue_tokens(id) ON UPDATE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Re-enable foreign key checks
SET FOREIGN_KEY_CHECKS = 1;