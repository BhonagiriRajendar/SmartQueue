const express = require('express');
const controller = require('../controllers/analytics');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const validators = require('../validators');

const router = express.Router();
router.use(requireAuth, allowRoles('admin'));
router.get('/summary', validators.dateRange, validate, controller.summary);
router.get('/doctors', validators.dateRange, validate, controller.doctors);
router.get('/weekly', validators.dateRange, validate, controller.weekly);
router.get('/peak-hours', validators.dateRange, validate, controller.peakHours);

module.exports = router;