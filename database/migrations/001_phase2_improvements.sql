-- SmartQueue Phase 2 migration
-- Apply to an existing MySQL 8 database after backing it up.
-- Existing queue and patient records remain untouched.

USE smartqueue;

ALTER TABLE queue_tokens
  ADD COLUMN presence_status ENUM(
    'NOT_CHECKED_IN','PRESENT','CALLED','IN_CONSULTATION','ABSENT','COMPLETED'
  ) NOT NULL DEFAULT 'NOT_CHECKED_IN' AFTER status,
  ADD COLUMN presence_updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER presence_status,
  ADD COLUMN checked_in_at DATETIME NULL AFTER presence_updated_at,
  ADD COLUMN absent_at DATETIME NULL AFTER checked_in_at,
  ADD COLUMN recall_count TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER absent_at,
  ADD COLUMN no_show_reason TEXT NULL AFTER recall_count,
  ADD INDEX idx_tokens_presence (presence_status, presence_updated_at);

ALTER TABLE queue_settings
  ADD COLUMN grace_period_minutes TINYINT UNSIGNED NOT NULL DEFAULT 5 AFTER recall_wait_minutes,
  ADD COLUMN max_recall_count TINYINT UNSIGNED NOT NULL DEFAULT 2 AFTER grace_period_minutes,
  ADD COLUMN mandatory_check_in BOOLEAN NOT NULL DEFAULT TRUE AFTER max_recall_count,
  ADD COLUMN priority_fairness_interval TINYINT UNSIGNED NOT NULL DEFAULT 4 AFTER mandatory_check_in,
  ADD COLUMN priority_escalation_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60 AFTER priority_fairness_interval;

ALTER TABLE doctors
  ADD COLUMN availability_status ENUM('AVAILABLE','BUSY','ON_BREAK','UNAVAILABLE')
    NOT NULL DEFAULT 'AVAILABLE' AFTER is_available,
  ADD COLUMN availability_reason VARCHAR(255) NULL AFTER availability_status,
  ADD COLUMN availability_updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    AFTER availability_reason,
  ADD INDEX idx_doctors_availability (availability_status, is_available);

ALTER TABLE notifications
  MODIFY COLUMN type ENUM(
    'registered','joined','approaching','called','missed','skipped','recalled',
    'completed','doctor_unavailable','reassigned','presence','delayed','general'
  ) NOT NULL,
  ADD COLUMN channel ENUM('in_app','web_push','fcm','sms') NOT NULL DEFAULT 'in_app' AFTER type,
  ADD COLUMN delivery_status ENUM('queued','sending','delivered','failed','disabled')
    NOT NULL DEFAULT 'queued' AFTER channel,
  ADD COLUMN attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER delivery_status,
  ADD COLUMN last_error VARCHAR(255) NULL AFTER attempts,
  ADD COLUMN dedupe_key VARCHAR(150) NULL AFTER last_error,
  ADD COLUMN locale VARCHAR(10) NOT NULL DEFAULT 'en' AFTER dedupe_key,
  ADD COLUMN delivered_at DATETIME NULL AFTER locale,
  ADD COLUMN next_retry_at DATETIME NULL AFTER delivered_at,
  ADD COLUMN read_at DATETIME NULL AFTER next_retry_at,
  ADD UNIQUE KEY uq_notification_dedupe (token_id, type, dedupe_key),
  ADD INDEX idx_notification_retry (delivery_status, next_retry_at);

CREATE TABLE patient_language_preferences (
  patient_id INT UNSIGNED NOT NULL PRIMARY KEY,
  locale VARCHAR(10) NOT NULL DEFAULT 'en',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification_preferences (
  patient_id INT UNSIGNED NOT NULL PRIMARY KEY,
  in_app BOOLEAN NOT NULL DEFAULT TRUE,
  web_push BOOLEAN NOT NULL DEFAULT FALSE,
  fcm BOOLEAN NOT NULL DEFAULT FALSE,
  sms BOOLEAN NOT NULL DEFAULT FALSE,
  phone_number VARCHAR(15) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification_devices (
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

CREATE TABLE presence_logs (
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

CREATE TABLE no_show_logs (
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

ALTER TABLE no_show_logs MODIFY COLUMN changed_by INT UNSIGNED NULL;

CREATE TABLE doctor_availability_logs (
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

CREATE TABLE doctor_schedules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT UNSIGNED NOT NULL,
  weekday TINYINT UNSIGNED NOT NULL COMMENT '0=Sunday, 6=Saturday',
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE ON UPDATE CASCADE,
  UNIQUE KEY uq_doctor_schedule (doctor_id, weekday, start_time, end_time),
  INDEX idx_schedule_lookup (doctor_id, weekday, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE doctor_reassignments (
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

CREATE TABLE queue_audit_logs (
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
