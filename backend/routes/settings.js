const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  getSettings,
  updateSettings,
} = require('../controllers/settingsController');

// All settings routes are restricted to administrators
router.use(authenticate, authorize('admin'));

router.get('/:doctorId', getSettings);
router.put('/:doctorId', updateSettings);

module.exports = router;
