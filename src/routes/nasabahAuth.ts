import express = require('express');
import rateLimit from 'express-rate-limit';
const router = express.Router();
import validate = require('../middleware/validate');
import authNasabah = require('../middleware/authNasabah');
import __module1 = require('../validators/authValidator');
const { forgotSchema, resetSchema } = __module1;
import app = require('../controllers/appAuthController');
import auth = require('../controllers/authController');

const makeLimiter = (limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Terlalu banyak percobaan, coba lagi nanti' },
  });

router.post('/register', makeLimiter(30), app.register);
router.post('/login', makeLimiter(30), app.login);
router.post('/google', makeLimiter(10), app.googleLogin);
router.post('/logout', authNasabah, (req, res) => res.json({ success: true, message: 'Berhasil keluar' }));
router.post('/password-reset/request', makeLimiter(5), validate(forgotSchema), auth.forgotPassword);
router.post('/password-reset/complete', makeLimiter(10), validate(resetSchema), auth.resetPassword);

export = router;
