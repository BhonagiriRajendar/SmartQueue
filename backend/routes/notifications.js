const router = require('express').Router();
const {
  getNotifications,
  markRead,
  markAllRead,
  subscribeWebPush,
  getVapidKey,
} = require('../controllers/notificationController');

/**
 * Public notification routes used by patient tracking and waiting screens
 */
router.get('/', getNotifications);
router.put('/:id/read', markRead);
router.put('/mark-all-read', markAllRead);
router.post('/subscribe', subscribeWebPush);
router.get('/vapid-key', getVapidKey);

module.exports = router;
