const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  getSummary,
  getDoctorStats,
  getWeeklySummary,
  getPeakHours,
} = require('../controllers/analyticsController');

// All analytics routes are restricted to administrators
router.use(authenticate, authorize('admin'));

router.get('/summary', getSummary);
router.get('/doctors', getDoctorStats);
router.get('/weekly', getWeeklySummary);
router.get('/peak-hours', getPeakHours);

module.exports = router;
