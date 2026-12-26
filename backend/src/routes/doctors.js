const express = require('express');
const controller = require('../controllers/doctors');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const validators = require('../validators');
const { body, query } = require('express-validator');

const router = express.Router();
router.use(requireAuth, allowRoles('admin', 'receptionist', 'doctor'));
router.get('/', controller.list);
router.get('/workload', allowRoles('admin', 'receptionist'), query('department_id').optional().isInt({ min: 1 }).toInt(), validate, controller.workload);
router.get('/:doctorId/queue', validators.doctorId, validate, controller.getQueue);
router.post('/:doctorId/availability', allowRoles('admin', 'doctor'), validators.doctorId,
  body('status').isIn(['AVAILABLE', 'BUSY', 'ON_BREAK', 'UNAVAILABLE']),
  body('reason').optional().trim().isLength({ max: 255 }),
  validate, controller.setAvailability);
router.post('/:doctorId/schedule', allowRoles('admin'), validators.doctorId,
  body('schedules').isArray({ min: 1 }),
  body('schedules.*.weekday').isInt({ min: 0, max: 6 }).toInt(),
  body('schedules.*.start_time').matches(/^([01]\d|2[0-3]):[0-5]\d$/),
  body('schedules.*.end_time').matches(/^([01]\d|2[0-3]):[0-5]\d$/),
  validate, controller.setSchedule);
router.post('/reassign', allowRoles('admin', 'receptionist'),
  body('token_id').isInt({ min: 1 }).toInt(),
  body('target_doctor_id').isInt({ min: 1 }).toInt(),
  body('reason').trim().isLength({ min: 1, max: 500 }),
  validate, controller.reassign);

module.exports = router;