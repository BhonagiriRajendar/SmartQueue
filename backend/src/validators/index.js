const { body, param, query } = require('express-validator');

const idParam = (name = 'id') => param(name).isInt({ min: 1 }).toInt();
const login = [
  body('email').isEmail().withMessage('A valid email is required').normalizeEmail(),
  body('password').isString().isLength({ min: 8, max: 128 }),
];
const patient = [
  body('full_name').trim().isLength({ min: 1, max: 150 }),
  body('age').isInt({ min: 0, max: 120 }).toInt(),
  body('gender').isIn(['male', 'female', 'other']),
  body('contact_number').trim().isLength({ min: 7, max: 15 }).matches(/^[+0-9 ()-]+$/),
  body('address').optional({ nullable: true }).trim().isLength({ max: 500 }),
];
const createToken = [
  body('patient_id').isInt({ min: 1 }).toInt(),
  body('doctor_id').isInt({ min: 1 }).toInt(),
  body('department_id').isInt({ min: 1 }).toInt(),
  body('priority_category')
    .optional({ nullable: true })
    .isIn(['senior_citizen', 'pregnant', 'disability', 'other']),
  body('priority_reason').optional({ nullable: true }).trim().isLength({ max: 500 }),
];
const doctorId = [param('doctorId').isInt({ min: 1 }).toInt()];
const tokenId = [body('token_id').isInt({ min: 1 }).toInt()];
const dateRange = [
  query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/).isISO8601({ strict: true }),
  query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/).isISO8601({ strict: true }),
];
const queueSettings = [
  body('fallback_duration_minutes').isInt({ min: 1, max: 60 }).toInt(),
  body('daily_reset').isBoolean().toBoolean(),
  body('max_tokens_per_day').isInt({ min: 1, max: 500 }).toInt(),
  body('recall_wait_minutes').isInt({ min: 1, max: 60 }).toInt(),
  body('grace_period_minutes').isInt({ min: 1, max: 60 }).toInt(),
  body('max_recall_count').isInt({ min: 0, max: 10 }).toInt(),
  body('mandatory_check_in').isBoolean().toBoolean(),
  body('priority_fairness_interval').isInt({ min: 1, max: 20 }).toInt(),
  body('priority_escalation_minutes').isInt({ min: 1, max: 1440 }).toInt(),
];

module.exports = {
  idParam, login, patient, createToken, doctorId, tokenId, dateRange, queueSettings, body, param, query,
};