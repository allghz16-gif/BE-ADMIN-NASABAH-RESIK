import express = require('express');
const router = express.Router();
import __module1 = require('../middleware/auth');
const { verifyToken, onlyAdmin } = __module1;
import c = require('../controllers/aktivitasController');

router.use(verifyToken, onlyAdmin);
router.get('/', c.list);

export = router;