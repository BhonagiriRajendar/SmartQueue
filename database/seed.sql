-- ============================================================================
-- SmartQueue Hospital Queue Management System
-- Initial Seed Data
-- ============================================================================
-- NOTE ON USER PASSWORDS:
-- The password hashes below are realistic bcrypt hashes for development setup.
-- Default login credentials for seeded accounts:
--   - Admin:        admin@smartqueue.com     / Admin@123
--   - Receptionist: reception@smartqueue.com / Reception@123
--   - Doctor 1:     dr.sharma@smartqueue.com / Doctor@123
--   - Doctor 2:     dr.patel@smartqueue.com  / Doctor@123
--   - Doctor 3:     dr.rao@smartqueue.com    / Doctor@123
--
-- To regenerate and write verified runtime bcrypt hashes directly into the
-- database, run the following helper script:
--   node backend/scripts/resetPasswords.js
--   (or: npm run seed:hash from the backend/ directory)
-- ============================================================================

USE smartqueue;

-- Disable foreign key checks for clean truncation and insertion
SET FOREIGN_KEY_CHECKS = 0;

TRUNCATE TABLE priority_audit_logs;
TRUNCATE TABLE queue_audit_logs;
TRUNCATE TABLE doctor_reassignments;
TRUNCATE TABLE doctor_availability_logs;
TRUNCATE TABLE no_show_logs;
TRUNCATE TABLE presence_logs;
TRUNCATE TABLE notification_devices;
TRUNCATE TABLE notification_preferences;
TRUNCATE TABLE patient_language_preferences;
TRUNCATE TABLE doctor_schedules;
TRUNCATE TABLE notifications;
TRUNCATE TABLE consultations;
TRUNCATE TABLE queue_tokens;
TRUNCATE TABLE refresh_tokens;
TRUNCATE TABLE token_sequences;
TRUNCATE TABLE queue_settings;
TRUNCATE TABLE doctor_departments;
TRUNCATE TABLE doctors;
TRUNCATE TABLE departments;
TRUNCATE TABLE patients;
TRUNCATE TABLE users;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- 1. Users (1 Admin, 1 Receptionist, 3 Doctors)
-- ----------------------------------------------------------------------------
INSERT INTO users (id, name, email, password_hash, role, is_active, last_login_at, created_at) VALUES
(1, 'System Administrator', 'admin@smartqueue.com',     '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQMNMNqMgEH4dXRQ0.DfKMGBvLPIm2', 'admin',        TRUE, NOW(), NOW()),
(2, 'Priya Sharma',         'reception@smartqueue.com', '$2b$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW', 'receptionist', TRUE, NOW(), NOW()),
(3, 'Dr. Ramesh Sharma',    'dr.sharma@smartqueue.com',  '$2b$10$K7L1RKqK3m6sZ6Fp2DoxxeN3b1GvUuK5QvR8yV1z6B1b6x5w4j9Ke', 'doctor',       TRUE, NOW(), NOW()),
(4, 'Dr. Ananya Patel',     'dr.patel@smartqueue.com',   '$2b$10$K7L1RKqK3m6sZ6Fp2DoxxeN3b1GvUuK5QvR8yV1z6B1b6x5w4j9Ke', 'doctor',       TRUE, NOW(), NOW()),
(5, 'Dr. Suresh Rao',       'dr.rao@smartqueue.com',     '$2b$10$K7L1RKqK3m6sZ6Fp2DoxxeN3b1GvUuK5QvR8yV1z6B1b6x5w4j9Ke', 'doctor',       TRUE, NOW(), NOW());

-- ----------------------------------------------------------------------------
-- 2. Departments (5 Specialty Departments)
-- ----------------------------------------------------------------------------
INSERT INTO departments (id, name, description, is_active) VALUES
(1, 'General Medicine', 'Primary care, preventive healthcare, and general diagnosis', TRUE),
(2, 'Cardiology',       'Comprehensive cardiovascular care, ECG, and heart health management', TRUE),
(3, 'Orthopedics',      'Bones, joints, ligaments, sports injuries, and spine conditions', TRUE),
(4, 'Gynecology',       'Women reproductive health, obstetrics, and prenatal care', TRUE),
(5, 'Pediatrics',       'Specialized newborn, infant, and child health and wellness care', TRUE);

-- ----------------------------------------------------------------------------
-- 3. Doctors (Linked to Staff Users)
-- ----------------------------------------------------------------------------
INSERT INTO doctors (id, user_id, specialization, is_available, queue_paused) VALUES
(1, 3, 'General Medicine', TRUE, FALSE),
(2, 4, 'Cardiology',       TRUE, FALSE),
(3, 5, 'Pediatrics',       TRUE, FALSE);

-- ----------------------------------------------------------------------------
-- 4. Doctor-Department Relationships
-- ----------------------------------------------------------------------------
INSERT INTO doctor_departments (doctor_id, department_id, is_primary) VALUES
(1, 1, TRUE),   -- Dr. Sharma -> General Medicine (Primary)
(2, 2, TRUE),   -- Dr. Patel  -> Cardiology (Primary)
(2, 1, FALSE),  -- Dr. Patel  -> General Medicine (Secondary)
(3, 5, TRUE),   -- Dr. Rao    -> Pediatrics (Primary)
(3, 3, FALSE);  -- Dr. Rao    -> Orthopedics (Secondary)

-- ----------------------------------------------------------------------------
-- 5. Queue Settings (Per Doctor Configuration)
-- ----------------------------------------------------------------------------
INSERT INTO queue_settings (id, doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day, recall_wait_minutes) VALUES
(1, 1, 10, TRUE, 50, 5),
(2, 2, 15, TRUE, 40, 5),
(3, 3, 12, TRUE, 45, 5);

-- ----------------------------------------------------------------------------
-- 6. Patient and queue activity are not seeded.
-- ----------------------------------------------------------------------------
