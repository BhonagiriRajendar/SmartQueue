const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  createToken,
  getTokenByQRSecret,
  lookupByTokenNumber,
  callNext,
  startConsultation,
  completeConsultation,
  skipToken,
  recallToken,
  pauseQueue,
  resumeQueue,
  assignPriority,
  getWaitingRoomDisplay,
  cancelToken,
} = require('../controllers/queueController');

// ─── Public Endpoints (No Auth Required) ─────────────────────────────────────
router.get('/token/:qrSecret', getTokenByQRSecret);
router.get('/display/:doctorId', getWaitingRoomDisplay);

// ─── Receptionist & Admin Endpoints ──────────────────────────────────────────
router.post('/token', authenticate, authorize('admin', 'receptionist'), createToken);
router.post('/priority', authenticate, authorize('admin', 'receptionist'), assignPriority);
router.post('/cancel/:tokenId', authenticate, authorize('admin', 'receptionist'), cancelToken);

// ─── Staff Lookup (Admin, Receptionist, Doctor) ──────────────────────────────
router.get(
  '/token/lookup/:tokenNumber',
  authenticate,
  authorize('admin', 'receptionist', 'doctor'),
  lookupByTokenNumber
);

// ─── Doctor & Admin Consultation Controls ────────────────────────────────────
router.post(
  '/call-next',
  authenticate,
  authorize('doctor', 'admin', 'receptionist'),
  callNext
);
router.post('/start', authenticate, authorize('doctor', 'admin'), startConsultation);
router.post('/complete', authenticate, authorize('doctor', 'admin'), completeConsultation);
router.post('/skip', authenticate, authorize('doctor', 'admin'), skipToken);
router.post(
  '/recall/:tokenId',
  authenticate,
  authorize('doctor', 'admin', 'receptionist'),
  recallToken
);
router.post('/pause', authenticate, authorize('doctor', 'admin'), pauseQueue);
router.post('/resume', authenticate, authorize('doctor', 'admin'), resumeQueue);

module.exports = router;
