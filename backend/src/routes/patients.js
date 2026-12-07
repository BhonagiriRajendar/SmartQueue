const express = require('express');
const controller = require('../controllers/patients');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const validators = require('../validators');

const router = express.Router();
router.use(requireAuth);
router.get('/', allowRoles('admin', 'receptionist', 'doctor'), controller.list);
router.post('/', allowRoles('admin', 'receptionist'), validators.patient, validate, controller.create);
router.get('/:id', allowRoles('admin', 'receptionist', 'doctor'), validators.idParam(), validate, controller.getById);

module.exports = router;