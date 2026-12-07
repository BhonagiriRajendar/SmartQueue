const router = require('express').Router();
const { login, logout, getMe, refresh } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');
const { loginValidator } = require('../validators/authValidator');

router.post('/login', authLimiter, loginValidator, validate, login);
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getMe);
router.post('/refresh', refresh);

module.exports = router;
