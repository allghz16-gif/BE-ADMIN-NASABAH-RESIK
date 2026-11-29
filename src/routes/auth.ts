import express = require('express');
import rateLimit from 'express-rate-limit';
const router = express.Router();
import validate = require('../middleware/validate');
import __module1 = require('../middleware/auth');
const { verifyToken } = __module1;
import __module2 = require('../validators/authValidator');
const { loginSchema, forgotSchema, resetSchema } = __module2;
import auth = require('../controllers/authController');

const makeLimiter = (limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Terlalu banyak percobaan, coba lagi nanti' },
  });

const limiter = makeLimiter(30); // login dan reset
const forgotLimiter = makeLimiter(5); // lebih ketat supaya email tidak di-spam

router.post('/login', limiter, validate(loginSchema), auth.login);
router.post('/logout', auth.logout);
router.post('/forgot-password', forgotLimiter, validate(forgotSchema), auth.forgotPassword);
router.post('/reset-password', limiter, validate(resetSchema), auth.resetPassword);
router.get('/me', verifyToken, auth.me);

export = router;