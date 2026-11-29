import express = require('express');
const router = express.Router();
import __module1 = require('../middleware/auth');
const { verifyToken, onlyAdmin } = __module1;
import jenisSampah = require('../controllers/jenisSampahController');

router.get('/', verifyToken, onlyAdmin, jenisSampah.list);

export = router;