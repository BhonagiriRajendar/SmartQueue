const express = require('express');
const controller = require('../controllers/notifications');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { body, param, query } = require('express-validator');

const router = express.Router();
router.use(requireAuth);
router.get('/', allowRoles('admin', 'receptionist', 'doctor'),
  query('token_id').isInt({ min: 1 }).toInt(), validate, controller.getForToken);
router.put('/:id/read', allowRoles('admin', 'receptionist', 'doctor'),
  param('id').isInt({ min: 1 }).toInt(),
  body('token_id').isInt({ min: 1 }).toInt(), validate, controller.markRead);
router.post('/subscribe', allowRoles('admin', 'receptionist'),
  body('patient_id').isInt({ min: 1 }).toInt(),
  body('channel').isIn(['web_push', 'fcm']),
  body('endpoint_or_token').trim().isLength({ min: 1, max: 4096 }),
  body('keys').optional().isObject(),
  validate, controller.subscribe);
router.get('/vapid-key', controller.vapidKey);

module.exports = router;