import express = require('express');
import auth = require('../middleware/auth');
import payment = require('../controllers/paymentController');

const router = express.Router();

router.post('/notification', payment.notification);
router.post('/payout/:nasabahId', auth.verifyToken, auth.onlyAdmin, payment.createPayout);
router.get('/payout/status/:payoutId', auth.verifyToken, auth.onlyAdmin, payment.checkPayoutStatus);

export = router;
