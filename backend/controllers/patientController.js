const pool = require('../config/db');
const responseHelper = require('../utils/responseHelper');
const logger = require('../utils/logger');

/**
 * Register a new patient.
 * Sets created_by from the authenticated staff user (req.user.id).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function createPatient(req, res, next) {
  try {
    const { full_name, age, gender, contact_number, address } = req.body;

    // Basic validation
    if (!full_name || !full_name.trim()) {
      return responseHelper.badRequest(res, 'Patient full name is required');
    }

    if (age === undefined || age === null || isNaN(parseInt(age, 10)) || parseInt(age, 10) < 0 || parseInt(age, 10) > 150) {
      return responseHelper.badRequest(res, 'Age must be between 0 and 150');
    }

    if (!gender || !['male', 'female', 'other'].includes(gender)) {
      return responseHelper.badRequest(res, 'Gender must be male, female, or other');
    }

    const contactRegex = /^[6-9]\d{9}$/;
    if (!contact_number || !contactRegex.test(contact_number.trim())) {
      return responseHelper.badRequest(res, 'Valid 10-digit Indian mobile number is required');
    }

    const createdBy = req.user?.id || 1;

    const [result] = await pool.query(
      `INSERT INTO patients (full_name, age, gender, contact_number, address, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        full_name.trim(),
        parseInt(age, 10),
        gender,
        contact_number.trim(),
        address ? address.trim() : null,
        createdBy,
      ]
    );

    const [newPatient] = await pool.query(
      `SELECT id, full_name, age, gender, contact_number, address, created_by, created_at
       FROM patients WHERE id = ?`,
      [result.insertId]
    );

    logger.info(`Patient registered: ${full_name.trim()} (ID: ${result.insertId}) by User ID: ${createdBy}`);

    return responseHelper.created(res, newPatient[0], 'Patient registered successfully');
  } catch (err) {
    logger.error(`createPatient error: ${err.message}`);
    next(err);
  }
}

/**
 * List patients with pagination.
 * Supports ?search= (matches full_name or contact_number).
 * Max limit is 50 per page.
 * Returns: id, full_name, age, gender, contact_number, created_at.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getPatients(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;
    const search = req.query.search ? req.query.search.trim() : '';

    let whereClause = '';
    const params = [];

    if (search) {
      whereClause = 'WHERE full_name LIKE ? OR contact_number LIKE ?';
      const term = `%${search}%`;
      params.push(term, term);
    }

    // Get total count for pagination
    const [countResult] = await pool.query(
      `SELECT COUNT(*) AS total FROM patients ${whereClause}`,
      params
    );
    const total = parseInt(countResult[0]?.total || 0, 10);
    const totalPages = Math.ceil(total / limit) || 1;

    // Fetch patients
    const [patients] = await pool.query(
      `SELECT id, full_name, age, gender, contact_number, created_at
       FROM patients
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return responseHelper.paginated(
      res,
      patients,
      { page, limit, total, totalPages },
      'Patients retrieved successfully'
    );
  } catch (err) {
    logger.error(`getPatients error: ${err.message}`);
    next(err);
  }
}

/**
 * Get a single patient by ID with recent queue visit history.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getPatient(req, res, next) {
  try {
    const { id } = req.params;
    const patientId = parseInt(id, 10);

    if (isNaN(patientId)) {
      return responseHelper.badRequest(res, 'Invalid patient ID');
    }

    const [rows] = await pool.query(
      `SELECT id, full_name, age, gender, contact_number, address, created_by, created_at, updated_at
       FROM patients
       WHERE id = ?`,
      [patientId]
    );

    if (rows.length === 0) {
      return responseHelper.notFound(res, 'Patient not found');
    }

    const patient = rows[0];

    // Fetch recent tokens / consultation visits for this patient
    const [recentTokens] = await pool.query(
      `SELECT
         qt.id,
         qt.token_number,
         qt.token_date,
         qt.status,
         qt.priority,
         qt.priority_category,
         qt.called_at,
         qt.created_at,
         d.id AS doctor_id,
         u.name AS doctor_name,
         dept.name AS department_name
       FROM queue_tokens qt
       JOIN doctors d ON d.id = qt.doctor_id
       JOIN users u ON u.id = d.user_id
       JOIN departments dept ON dept.id = qt.department_id
       WHERE qt.patient_id = ?
       ORDER BY qt.token_date DESC, qt.created_at DESC
       LIMIT 10`,
      [patientId]
    );

    return responseHelper.success(
      res,
      {
        ...patient,
        recentTokens,
      },
      'Patient details retrieved successfully'
    );
  } catch (err) {
    logger.error(`getPatient error: ${err.message}`);
    next(err);
  }
}

/**
 * Search patients by name or contact number for quick lookup (receptionist search).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function searchPatients(req, res, next) {
  try {
    const query = (req.query.q || req.query.search || '').trim();

    if (!query) {
      return responseHelper.success(res, [], 'Empty search query');
    }

    const term = `%${query}%`;
    const [patients] = await pool.query(
      `SELECT id, full_name, age, gender, contact_number, address, created_at
       FROM patients
       WHERE full_name LIKE ? OR contact_number LIKE ?
       ORDER BY full_name ASC
       LIMIT 20`,
      [term, term]
    );

    return responseHelper.success(res, patients, 'Patients found');
  } catch (err) {
    logger.error(`searchPatients error: ${err.message}`);
    next(err);
  }
}

module.exports = {
  createPatient,
  getPatients,
  getPatient,
  searchPatients,
};
