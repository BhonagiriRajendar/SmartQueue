const express = require('express');
const { param } = require('express-validator');
const controller = require('../controllers/tracking');
const { publicLimiter } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.get('/:qrSecret', publicLimiter, param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }), validate, controller.getStatus);
router.put('/:qrSecret/notifications/:notificationId/read', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  param('notificationId').isInt({ min: 1 }).toInt(), validate, controller.readNotification);

module.exports = router;