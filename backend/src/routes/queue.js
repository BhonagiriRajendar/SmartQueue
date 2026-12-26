const express = require('express');
const controller = require('../controllers/queue');
const { requireAuth } = require('../middleware/auth');
const { allowRoles } = require('../middleware/roles');
const { publicLimiter } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');
const { body, param } = require('express-validator');
const validators = require('../validators');

const router = express.Router();
router.get('/token/:qrSecret', publicLimiter, param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }), validate, require('../controllers/tracking').getStatus);
router.get('/display/:doctorId', publicLimiter, validators.doctorId, validate, controller.publicDisplay);
router.post('/check-in/:qrSecret', publicLimiter,
  param('qrSecret').isHexadecimal().isLength({ min: 64, max: 64 }),
  validate, controller.checkIn);

router.use(requireAuth);
router.post('/token', allowRoles('admin', 'receptionist'), validators.createToken, validate, controller.createToken);
router.post('/call-next', allowRoles('admin', 'doctor'), body('doctor_id').isInt({ min: 1 }).toInt(), validate, controller.callNext);
router.post('/start', allowRoles('admin', 'doctor'), validators.tokenId, validate, controller.start);
router.post('/complete', allowRoles('admin', 'doctor'), validators.tokenId, body('notes').optional().trim().isLength({ max: 2000 }), validate, controller.complete);
router.post('/skip', allowRoles('admin', 'doctor'), validators.tokenId,
  body('reason').optional().trim().isLength({ max: 500 }), validate, controller.skip);
router.post('/recall/:tokenId', allowRoles('admin', 'doctor'),
  param('tokenId').isInt({ min: 1 }).toInt(),
  body('reason').optional().trim().isLength({ max: 500 }),
  validate, controller.recall);
router.post('/cancel/:tokenId', allowRoles('admin', 'receptionist'),
  param('tokenId').isInt({ min: 1 }).toInt(),
  body('reason').optional().trim().isLength({ max: 500 }),
  validate, controller.cancel);
router.post('/priority', allowRoles('admin', 'receptionist'),
  body('token_id').isInt({ min: 1 }).toInt(),
  body('priority_category').optional({ nullable: true }).isIn(['senior_citizen', 'pregnant', 'disability', 'other']),
  body('reason').optional({ nullable: true }).trim().isLength({ max: 500 }),
  validate, controller.setPriority);
router.post('/pause', allowRoles('admin', 'doctor'), body('doctor_id').isInt({ min: 1 }).toInt(), validate, controller.pause);
router.post('/resume', allowRoles('admin', 'doctor'), body('doctor_id').isInt({ min: 1 }).toInt(), validate, controller.resume);
router.post('/presence', allowRoles('admin', 'receptionist', 'doctor'),
  body('token_id').isInt({ min: 1 }).toInt(),
  body('presence_status').isIn([
    'NOT_CHECKED_IN', 'PRESENT', 'CALLED', 'IN_CONSULTATION', 'ABSENT', 'COMPLETED',
  ]),
  body('reason').optional().trim().isLength({ max: 500 }),
  validate, controller.updatePresence);

module.exports = router;