const express = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/tracking');
const { publicLimiter } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.get('/:qrSecret', publicLimiter, param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }), validate, controller.getStatus);
router.put('/:qrSecret/notifications/:notificationId/read', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  param('notificationId').isInt({ min: 1 }).toInt(), validate, controller.readNotification);
router.put('/:qrSecret/language', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  body('locale').isIn(['en', 'te', 'hi']), validate, controller.setLanguage);
router.put('/:qrSecret/preferences', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  body('in_app').optional().isBoolean().toBoolean(),
  body('web_push').optional().isBoolean().toBoolean(),
  body('fcm').optional().isBoolean().toBoolean(),
  body('sms').optional().isBoolean().toBoolean(),
  body('phone_number').optional({ nullable: true }).isLength({ min: 7, max: 15 }),
  validate, controller.updatePreferences);
router.post('/:qrSecret/devices', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  body('channel').isIn(['web_push', 'fcm']),
  body('endpoint_or_token').trim().isLength({ min: 1, max: 4096 }),
  body('keys').optional().isObject(), validate, controller.subscribeDevice);
router.get('/:qrSecret/notifications', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  validate, controller.getNotifications);
router.get('/:qrSecret/vapid-key', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  validate, controller.getVapidKey);

module.exports = router;