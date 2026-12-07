const express = require('express');
const controller = require('../controllers/doctors');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const validators = require('../validators');

const router = express.Router();
router.use(requireAuth, allowRoles('admin', 'receptionist', 'doctor'));
router.get('/', controller.list);
router.get('/:doctorId/queue', validators.doctorId, validate, controller.getQueue);

module.exports = router;