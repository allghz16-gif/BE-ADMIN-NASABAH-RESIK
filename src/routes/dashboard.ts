import express = require('express');
const router = express.Router();
import __module1 = require('../middleware/auth');
const { verifyToken, onlyAdmin } = __module1;
import c = require('../controllers/dashboardController');

router.use(verifyToken, onlyAdmin);
router.get('/ringkasan', c.ringkasan);
router.get('/setoran-terbaru', c.setoranTerbaru);
router.get('/grafik/setoran', c.grafikSetoran);
router.get('/grafik/nasabah', c.grafikNasabah);

export = router;