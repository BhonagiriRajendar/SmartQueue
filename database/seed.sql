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
-- 6. Token Sequences (Race-safe Counter Initialization for Today)
-- ----------------------------------------------------------------------------
INSERT INTO token_sequences (doctor_id, token_date, next_number) VALUES
(1, CURDATE(), 8),
(2, CURDATE(), 6),
(3, CURDATE(), 4);

-- ----------------------------------------------------------------------------
-- 7. Sample Patients (10 Patients registered by Receptionist)
-- ----------------------------------------------------------------------------
INSERT INTO patients (id, full_name, age, gender, contact_number, address, created_by) VALUES
(1,  'Venkatesh Rao',   72, 'male',   '+910000000000', NULL, 2),
(2,  'Sunita Devi',     34, 'female', '+910000000000', NULL, 2),
(3,  'Anjali Verma',    28, 'female', '+910000000000', NULL, 2),
(4,  'Mohammed Irfan',  45, 'male',   '+910000000000', NULL, 2),
(5,  'Lakshmi Narayan', 68, 'female', '+910000000000', NULL, 2),
(6,  'Rohan Mehta',      8, 'male',   '+910000000000', NULL, 2),
(7,  'Pooja Singh',     31, 'female', '+910000000000', NULL, 2),
(8,  'Karthik Reddy',   52, 'male',   '+910000000000', NULL, 2),
(9,  'Fatima Begum',    61, 'female', '+910000000000', NULL, 2),
(10, 'Arjun Nair',      39, 'male',   '+910000000000', NULL, 2);

-- ----------------------------------------------------------------------------
-- 8. Queue Tokens (15 Sample Tokens for CURDATE() with Varied Statuses)
-- Statuses: WAITING, APPROACHING, CALLED, IN_CONSULTATION, COMPLETED, SKIPPED, CANCELLED
-- ----------------------------------------------------------------------------
INSERT INTO queue_tokens (id, token_number, qr_secret, patient_id, doctor_id, department_id, status, priority, priority_category, token_date, called_at, created_at) VALUES
-- Doctor 1 (General Medicine): Tokens 1 to 7
(1,  1, 'eaa846205c3d6e40f2dc223e762ba581847db9bf91d9ab60b98b864c3334d580', 1, 1, 1, 'COMPLETED',       1, 'senior_citizen', CURDATE(), DATE_SUB(NOW(), INTERVAL 115 MINUTE), DATE_SUB(NOW(), INTERVAL 125 MINUTE)),
(2,  2, '239ce537888a661a98ee74bf44e452371f4f7be6cd5fca155d5177720534c7ce', 2, 1, 1, 'COMPLETED',       0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 95 MINUTE),  DATE_SUB(NOW(), INTERVAL 105 MINUTE)),
(3,  3, 'c3b3c66ec8021419d8b6644dbfc318f65b55e4f23e74cbde6ed23686adc5b42d', 3, 1, 1, 'IN_CONSULTATION', 0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 15 MINUTE),  DATE_SUB(NOW(), INTERVAL 80 MINUTE)),
(4,  4, '79087fc6175cb3348ffbbbb18b4efcf272b2e1af2130217f5a1de7effa286994', 4, 1, 1, 'CALLED',          0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 2 MINUTE),   DATE_SUB(NOW(), INTERVAL 65 MINUTE)),
(5,  5, '1be9ff2c7b75b1660214dffd2551351d70076f7c4f7a64c5a6c60a9bf9954c0e', 5, 1, 1, 'APPROACHING',     1, 'senior_citizen', CURDATE(), NULL,                              DATE_SUB(NOW(), INTERVAL 50 MINUTE)),
(6,  6, 'a360ffbe44fcb3ff6137c814daa71755bde3fbf68d0b097d6ec0e298c80ce7a2', 6, 1, 1, 'WAITING',         0, NULL,             CURDATE(), NULL,                              DATE_SUB(NOW(), INTERVAL 35 MINUTE)),
(7,  7, '6bb94337579d33f96d1911c11cffe760d60f5998788c88ae87030b004ad544ba', 7, 1, 1, 'SKIPPED',         0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 45 MINUTE),  DATE_SUB(NOW(), INTERVAL 90 MINUTE)),

-- Doctor 2 (Cardiology): Tokens 1 to 5
(8,  1, '1145153696ebda41e44bd77f343266bf7818a5e317166c11017e045290d8eef3', 8, 2, 2, 'COMPLETED',       0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 80 MINUTE),  DATE_SUB(NOW(), INTERVAL 100 MINUTE)),
(9,  2, '2ea562a4fd87c735e5e2e0022db606a4a2173dac52c8137fe0345fa3d80dfc3b', 9, 2, 2, 'COMPLETED',       1, 'senior_citizen', CURDATE(), DATE_SUB(NOW(), INTERVAL 50 MINUTE),  DATE_SUB(NOW(), INTERVAL 75 MINUTE)),
(10, 3, 'd99a28629fa41eab6075d5184491e36865c386fcbcdf54adce55ecd15593a73f', 10, 2, 2, 'IN_CONSULTATION', 0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 10 MINUTE),  DATE_SUB(NOW(), INTERVAL 60 MINUTE)),
(11, 4, '769fa64fd9c9c3c14c59cb5b0c97346d1487521b44a60ac3b52a7f64cbf9c7dc', 1, 2, 2, 'APPROACHING',     1, 'senior_citizen', CURDATE(), NULL,                              DATE_SUB(NOW(), INTERVAL 40 MINUTE)),
(12, 5, 'a5fd325010de4daa44691c0415ffe1064a350e7fa3921321a9b029547fe59971', 2, 2, 2, 'WAITING',         0, NULL,             CURDATE(), NULL,                              DATE_SUB(NOW(), INTERVAL 20 MINUTE)),

-- Doctor 3 (Pediatrics): Tokens 1 to 3
(13, 1, '0807fc6987721df3af424fc8c87969029daecc72c06a1353e9055d4bd90493bd', 6, 3, 5, 'COMPLETED',       0, NULL,             CURDATE(), DATE_SUB(NOW(), INTERVAL 60 MINUTE),  DATE_SUB(NOW(), INTERVAL 80 MINUTE)),
(14, 2, '314ad931e15d9d04d16446c48c13ba788fa5f9e1c553754384ccc8ee5279df31', 3, 3, 5, 'CALLED',          1, 'pregnant',       CURDATE(), DATE_SUB(NOW(), INTERVAL 3 MINUTE),   DATE_SUB(NOW(), INTERVAL 45 MINUTE)),
(15, 3, 'adc4da9d5ee4da417e167aacd960e7b135e9ab1898c01332c3c73862b1de724b', 4, 3, 5, 'CANCELLED',       0, NULL,             CURDATE(), NULL,                              DATE_SUB(NOW(), INTERVAL 30 MINUTE));

-- ----------------------------------------------------------------------------
-- 9. Sample Consultations (5 Finished/Active Consultations)
-- ----------------------------------------------------------------------------
INSERT INTO consultations (id, token_id, doctor_id, started_at, ended_at, duration_seconds, notes) VALUES
(1, 1, 1, DATE_SUB(NOW(), INTERVAL 115 MINUTE), DATE_SUB(NOW(), INTERVAL 100 MINUTE), 900,  NULL),
(2, 2, 1, DATE_SUB(NOW(), INTERVAL 95 MINUTE),  DATE_SUB(NOW(), INTERVAL 80 MINUTE),  900,  NULL),
(3, 3, 1, DATE_SUB(NOW(), INTERVAL 15 MINUTE),  NULL,                                  NULL, NULL),
(4, 8, 2, DATE_SUB(NOW(), INTERVAL 80 MINUTE),  DATE_SUB(NOW(), INTERVAL 62 MINUTE),  1080, NULL),
(5, 9, 2, DATE_SUB(NOW(), INTERVAL 50 MINUTE),  DATE_SUB(NOW(), INTERVAL 35 MINUTE),  900,  NULL);

-- ----------------------------------------------------------------------------
-- 10. Sample Notifications (Real-time updates sent to patients)
-- ----------------------------------------------------------------------------
INSERT INTO notifications (id, token_id, type, message, is_read, push_sent) VALUES
(1, 4,  'called',      'Token #4: Please proceed to Room 101 - Dr. Ramesh Sharma is ready for your consultation.', FALSE, TRUE),
(2, 5,  'approaching', 'Token #5: Your consultation is approaching soon (1 patient ahead). Please stay nearby.', FALSE, TRUE),
(3, 7,  'skipped',     'Token #7: You were called but absent. Please report to the reception desk to be re-queued.', TRUE, TRUE),
(4, 14, 'called',      'Token #2: Dr. Suresh Rao is ready to see you in Pediatric Room 103.', FALSE, TRUE);

-- ----------------------------------------------------------------------------
-- 11. Sample Priority Audit Logs
-- ----------------------------------------------------------------------------
INSERT INTO priority_audit_logs (id, token_id, changed_by, old_priority, new_priority, old_category, new_category, reason) VALUES
(1, 1,  2, 0, 1, NULL, 'senior_citizen', 'Patient is 72 years old; applied senior citizen priority policy at check-in.'),
(2, 5,  2, 0, 1, NULL, 'senior_citizen', 'Senior citizen verified by ID at registration.'),
(3, 9,  2, 0, 1, NULL, 'senior_citizen', 'Senior citizen priority granted by reception.'),
(4, 14, 2, 0, 1, NULL, 'pregnant',       'Maternity priority granted per clinic queue guidelines.');