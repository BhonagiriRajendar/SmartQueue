const express = require('express');
const controller = require('../controllers/auth');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');
const { validate } = require('../middleware/validate');
const validators = require('../validators');

const router = express.Router();
router.post('/login', authLimiter, validators.login, validate, controller.login);
router.post('/refresh', authLimiter, controller.refresh);
router.post('/logout', requireAuth, controller.logout);
router.get('/me', requireAuth, controller.me);

module.exports = router;