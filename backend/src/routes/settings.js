const express = require('express');
const controller = require('../controllers/settings');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const validators = require('../validators');

const router = express.Router();
router.use(requireAuth, allowRoles('admin'));
router.get('/:doctorId', validators.doctorId, validate, controller.get);
router.put('/:doctorId', validators.doctorId, validators.queueSettings, validate, controller.update);

module.exports = router;