const { body } = require('express-validator');

/**
 * Validator for creating a new queue token.
 * Requires doctor_id, patient_id, and department_id as positive integers.
 * Accepts optional priority, priority_category, and reason.
 */
const createTokenValidator = [
  body('doctor_id')
    .notEmpty()
    .withMessage('Doctor ID is required')
    .isInt({ min: 1 })
    .withMessage('Doctor ID must be a positive integer'),
  body('patient_id')
    .notEmpty()
    .withMessage('Patient ID is required')
    .isInt({ min: 1 })
    .withMessage('Patient ID must be a positive integer'),
  body('department_id')
    .notEmpty()
    .withMessage('Department ID is required')
    .isInt({ min: 1 })
    .withMessage('Department ID must be a positive integer'),
  body('priority')
    .optional()
    .isInt({ min: 0, max: 1 })
    .withMessage('Priority must be 0 (normal) or 1 (high priority)'),
  body('priority_category')
    .optional({ nullable: true, checkFalsy: true })
    .isIn(['senior_citizen', 'pregnant', 'disability', 'other'])
    .withMessage('Priority category must be one of: senior_citizen, pregnant, disability, other'),
  body('reason')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Reason cannot exceed 500 characters'),
];

/**
 * Validator for updating token priority status.
 * Requires priority (0 or 1).
 * Accepts optional priority_category and reason.
 */
const priorityValidator = [
  body('priority')
    .notEmpty()
    .withMessage('Priority is required')
    .isInt({ min: 0, max: 1 })
    .withMessage('Priority must be 0 (normal) or 1 (high priority)'),
  body('priority_category')
    .optional({ nullable: true, checkFalsy: true })
    .isIn(['senior_citizen', 'pregnant', 'disability', 'other'])
    .withMessage('Priority category must be one of: senior_citizen, pregnant, disability, other'),
  body('reason')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Reason cannot exceed 500 characters'),
];

/**
 * Validator for doctor queue settings.
 * Validates fallback duration, daily reset flag, max tokens per day, and recall wait minutes.
 */
const settingsValidator = [
  body('fallback_duration_minutes')
    .notEmpty()
    .withMessage('Fallback duration minutes is required')
    .isInt({ min: 1, max: 120 })
    .withMessage('Fallback duration must be between 1 and 120 minutes'),
  body('daily_reset')
    .notEmpty()
    .withMessage('Daily reset setting is required')
    .isBoolean()
    .withMessage('Daily reset must be a boolean value'),
  body('max_tokens_per_day')
    .notEmpty()
    .withMessage('Max tokens per day is required')
    .isInt({ min: 1, max: 200 })
    .withMessage('Max tokens per day must be between 1 and 200'),
  body('recall_wait_minutes')
    .notEmpty()
    .withMessage('Recall wait minutes is required')
    .isInt({ min: 1, max: 60 })
    .withMessage('Recall wait minutes must be between 1 and 60'),
];

module.exports = {
  createTokenValidator,
  priorityValidator,
  settingsValidator,
};
