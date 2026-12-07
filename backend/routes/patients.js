const router = require('express').Router();
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  success,
  created,
  notFound,
  badRequest,
  paginated,
} = require('../utils/responseHelper');
const logger = require('../utils/logger');

// Staff access only: Receptionists and Admins
router.use(authenticate, authorize('admin', 'receptionist'));

/**
 * GET /api/patients
 * Search and list patients with pagination
 * Query: ?search= &page=1 &limit=20
 */
router.get('/', async (req, res, next) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
  const offset = (page - 1) * limit;
  const search = req.query.search ? req.query.search.trim() : '';

  try {
    let whereClause = '';
    let params = [];

    if (search) {
      whereClause = 'WHERE p.full_name LIKE ? OR p.contact_number LIKE ?';
      params.push(`%${search}%`, `%${search}%`);
    }

    // Count query
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM patients p ${whereClause}`,
      params
    );
    const total = parseInt(countRows[0].total, 10);
    const totalPages = Math.ceil(total / limit);

    // List query
    const [rows] = await pool.query(
      `SELECT
         p.id,
         p.full_name,
         p.age,
         p.gender,
         p.contact_number,
         p.address,
         p.created_by,
         u.name AS created_by_name,
         p.created_at,
         p.updated_at
       FROM patients p
       LEFT JOIN users u ON u.id = p.created_by
       ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return paginated(res, rows, { page, limit, total, totalPages }, 'Patients retrieved');
  } catch (err) {
    logger.error(`Error searching patients: ${err.message}`);
    return next(err);
  }
});

/**
 * POST /api/patients
 * Register a new patient
 * Body: { full_name, age, gender, contact_number, address? }
 */
router.post('/', async (req, res, next) => {
  const { full_name, age, gender, contact_number, address } = req.body;

  if (!full_name || age === undefined || !gender || !contact_number) {
    return badRequest(res, 'full_name, age, gender, and contact_number are required');
  }

  const ageNum = parseInt(age, 10);
  if (isNaN(ageNum) || ageNum < 0 || ageNum > 130) {
    return badRequest(res, 'Age must be a valid number between 0 and 130');
  }

  const normalizedGender = gender.toLowerCase().trim();
  if (!['male', 'female', 'other'].includes(normalizedGender)) {
    return badRequest(res, "Gender must be 'male', 'female', or 'other'");
  }

  const cleanedContact = contact_number.trim();
  if (cleanedContact.length < 7 || cleanedContact.length > 20) {
    return badRequest(res, 'Contact number must be between 7 and 20 characters');
  }

  try {
    // Check if patient with same name and contact number already exists
    const [existing] = await pool.query(
      `SELECT id, full_name, age, gender, contact_number FROM patients
       WHERE contact_number = ? AND LOWER(full_name) = ?`,
      [cleanedContact, full_name.toLowerCase().trim()]
    );

    if (existing.length > 0) {
      return success(
        res,
        existing[0],
        'Patient already registered with this name and contact number'
      );
    }

    const [result] = await pool.query(
      `INSERT INTO patients (full_name, age, gender, contact_number, address, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        full_name.trim(),
        ageNum,
        normalizedGender,
        cleanedContact,
        address ? address.trim() : null,
        req.user.id,
      ]
    );

    const [newPatient] = await pool.query(`SELECT * FROM patients WHERE id = ?`, [result.insertId]);

    return created(res, newPatient[0], 'Patient registered successfully');
  } catch (err) {
    logger.error(`Error registering patient: ${err.message}`);
    return next(err);
  }
});

/**
 * GET /api/patients/:id
 * Get patient details by ID with visit history
 */
router.get('/:id', async (req, res, next) => {
  const patientId = parseInt(req.params.id, 10);

  if (isNaN(patientId)) {
    return badRequest(res, 'Valid patient ID is required');
  }

  try {
    const [patientRows] = await pool.query(
      `SELECT
         p.id,
         p.full_name,
         p.age,
         p.gender,
         p.contact_number,
         p.address,
         p.created_by,
         u.name AS created_by_name,
         p.created_at,
         p.updated_at
       FROM patients p
       LEFT JOIN users u ON u.id = p.created_by
       WHERE p.id = ?`,
      [patientId]
    );

    if (!patientRows.length) {
      return notFound(res, 'Patient not found');
    }

    const patient = patientRows[0];

    // Retrieve recent queue tokens for this patient
    const [recentTokens] = await pool.query(
      `SELECT
         qt.id,
         qt.token_number,
         qt.token_date,
         qt.status,
         qt.priority,
         qt.priority_category,
         qt.created_at,
         qt.called_at,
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

    return success(
      res,
      {
        ...patient,
        recentTokens,
      },
      'Patient details retrieved successfully'
    );
  } catch (err) {
    logger.error(`Error retrieving patient: ${err.message}`);
    return next(err);
  }
});

module.exports = router;
