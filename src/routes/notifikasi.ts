import express = require('express');
import auth = require('../middleware/auth');
import notifikasi = require('../controllers/notifikasiController');

const router = express.Router();
router.use(auth.verifyToken, auth.onlyAdmin);
router.get('/', notifikasi.listAdmin);
router.patch('/baca-semua', notifikasi.markAllRead);
router.patch('/:id/baca', notifikasi.markRead);
router.delete('/:id', notifikasi.remove);

export = router;
