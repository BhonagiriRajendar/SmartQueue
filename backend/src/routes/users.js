const express = require('express');
const controller = require('../controllers/users');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { body, param, query } = require('express-validator');

const router = express.Router();
router.use(requireAuth, allowRoles('admin'));
router.get('/', query('search').optional().trim().isLength({ max: 100 }),
  query('role').optional().isIn(['admin', 'doctor', 'receptionist']),
  validate, controller.list);
router.post('/', body('name').trim().isLength({ min: 1, max: 100 }),
  body('email').isEmail().normalizeEmail(),
  body('password').isString().isLength({ min: 8, max: 128 }),
  body('role').isIn(['admin', 'doctor', 'receptionist']),
  validate, controller.create);
router.put('/:id', param('id').isInt({ min: 1 }).toInt(),
  body('name').optional().trim().isLength({ min: 1, max: 100 }),
  body('email').optional().isEmail().normalizeEmail(),
  body('role').optional().isIn(['admin', 'doctor', 'receptionist']),
  body('is_active').optional().isBoolean().toBoolean(),
  validate, controller.update);
router.delete('/:id', param('id').isInt({ min: 1 }).toInt(), validate, controller.deactivate);
router.post('/:id/reset-password', param('id').isInt({ min: 1 }).toInt(),
  body('password').isString().isLength({ min: 8, max: 128 }),
  validate, controller.resetPassword);

module.exports = router;