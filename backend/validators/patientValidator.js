const { body } = require('express-validator');

const createPatientValidator = [
  body('full_name').trim().isLength({ min: 2, max: 150 }).withMessage('Full name must be 2-150 characters'),
  body('age').isInt({ min: 0, max: 150 }).withMessage('Age must be between 0 and 150'),
  body('gender').isIn(['male', 'female', 'other']).withMessage('Gender must be male, female, or other'),
  body('contact_number').trim().matches(/^[6-9]\d{9}$/).withMessage('Valid 10-digit Indian mobile number required'),
  body('address').optional({ checkFalsy: true }).trim().isLength({ max: 500 }).withMessage('Address cannot exceed 500 characters'),
];

module.exports = { createPatientValidator };
